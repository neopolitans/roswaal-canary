/**
 * A Roswaal class named where a Roblox class is meant, in a graph or in
 * hand-written Luau.
 *
 * A Roswaal object is a Folder in the place, tagged and given attributes
 * (`rbx/roswaalObjects.ts`). The editor lists it as an SSREffect, and a game
 * has no such class: `Instance.new("SSREffect")` throws, `x:IsA("SSREffect")`
 * is never true, and `local fx: SSREffect` is a type Luau does not have. Each
 * reads as right to somebody who has just added one in the editor, so each is
 * said, with what works instead.
 *
 * The names are `ROSWAAL_CLASSES`' own, and any others the caller has read as
 * a `RoswaalClass` attribute: a place made by a newer Roswaal holds classes
 * this one does not know, and they are Folders just the same. A name Roblox
 * has a class for is Roblox's, whatever Roswaal calls its own.
 */

import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_CLASSES, ROSWAAL_TAG } from "../rbx/roswaalObjects.js";
import { isInstanceClass } from "../roblox.js";
import type { Block, Expr, Span } from "./ast.js";
import { stringValue } from "./infer.js";
import { parseType } from "./parser.js";
import { visitBlock, visitType } from "./visit.js";

/**
 * How a Roswaal class was used: made with `Instance.new`, looked for by class
 * (`IsA`, `FindFirstChildOfClass`, a `ClassName` compared), or written as a type.
 */
export type RoswaalUse = "make" | "lookup" | "type";

/**
 * Whether `name` is one of Roswaal's own classes: one this build knows, or
 * one of `also`, the names a place's `RoswaalClass` attributes gave.
 */
export function isRoswaalClassName(name: string, also?: ReadonlySet<string>): boolean {
	return (
		(Object.hasOwn(ROSWAAL_CLASSES, name) || also?.has(name) === true) && !isInstanceClass(name)
	);
}

/** What is said for each use, the same in a graph and in code. */
export function roswaalClassMessage(name: string, use: RoswaalUse): string {
	if (use === "make")
		return (
			`Instance.new cannot make a ${name}: it is one of Roswaal's own objects, not a Roblox ` +
			`class. In a game it is a Folder tagged ${ROSWAAL_TAG}: make a Folder, tag it, and set ` +
			`its ${ROSWAAL_CLASS_ATTRIBUTE} attribute to "${name}".`
		);
	if (use === "lookup")
		return (
			`${name} is one of Roswaal's own objects, not a Roblox class, so this never matches: in ` +
			`a game it is a Folder tagged ${ROSWAAL_TAG}. Find it by its tag and check ` +
			`GetAttribute("${ROSWAAL_CLASS_ATTRIBUTE}").`
		);
	return (
		`${name} is one of Roswaal's own objects, not a Roblox type: in a game it is a Folder ` +
		`tagged ${ROSWAAL_TAG}. Type it as a Folder, and read its settings with GetAttribute.`
	);
}

/**
 * Methods that look an instance up by its class, and never find a Roswaal
 * object by its Roswaal class. `GetService` is left out: a name that is no
 * service is its own mistake.
 */
const CLASS_LOOKUPS: ReadonlySet<string> = new Set([
	"IsA",
	"FindFirstChildOfClass",
	"FindFirstChildWhichIsA",
	"FindFirstAncestorOfClass",
	"FindFirstAncestorWhichIsA",
]);

export interface RoswaalClassOptions {
	/** Names read as a `RoswaalClass` attribute, besides the classes this build knows. */
	classes?: ReadonlySet<string>;
	/** Types declared outside the code read, which a name there means instead: a graph's Declare Types. */
	types?: ReadonlySet<string>;
}

export interface RoswaalClassProblem extends Span {
	message: string;
	use: RoswaalUse;
}

const isInstanceNew = (callee: Expr) =>
	callee.kind === "index" &&
	callee.object.kind === "name" &&
	callee.object.name === "Instance" &&
	callee.name.name === "new";

const isClassNameRead = (expr: Expr) => expr.kind === "index" && expr.name.name === "ClassName";

/**
 * Each use of a Roswaal class as a Roblox one in `block`, in source order,
 * with the span of the name itself. A type the code declares under the same
 * name is the code's own, and nothing is said of it.
 */
export function roswaalClassProblems(
	block: Block,
	options: RoswaalClassOptions = {},
): RoswaalClassProblem[] {
	const declared = new Set(options.types);
	visitBlock(block, {
		stat(stat) {
			if (stat.kind === "typeAlias" || stat.kind === "typeFunction") declared.add(stat.name.name);
		},
	});
	const out: RoswaalClassProblem[] = [];
	const named = (arg: Expr | undefined, use: RoswaalUse) => {
		const name = stringValue(arg);
		if (!arg || name === undefined || !isRoswaalClassName(name, options.classes)) return;
		out.push({ message: roswaalClassMessage(name, use), use, start: arg.start, end: arg.end });
	};
	visitBlock(block, {
		expr(expr) {
			if (expr.kind === "call" && isInstanceNew(expr.callee)) named(expr.args[0], "make");
			else if (expr.kind === "methodCall" && CLASS_LOOKUPS.has(expr.method.name))
				named(expr.args[0], "lookup");
			else if (expr.kind === "binary" && (expr.op === "==" || expr.op === "~=")) {
				// `x.ClassName == "SSREffect"`: the class there is "Folder".
				if (isClassNameRead(expr.left)) named(expr.right, "lookup");
				else if (isClassNameRead(expr.right)) named(expr.left, "lookup");
			}
		},
		type(type) {
			if (
				type.kind !== "reference" ||
				type.prefix !== undefined ||
				declared.has(type.name) ||
				!isRoswaalClassName(type.name, options.classes)
			)
				return;
			out.push({
				message: roswaalClassMessage(type.name, "type"),
				use: "type",
				start: type.start,
				// The name alone, not the arguments a generic would carry.
				end: type.start + type.name.length,
			});
		},
	});
	return out.sort((a, b) => a.start - b.start);
}

/**
 * The Roswaal classes a type names, as a graph keeps one: `SSREffect?`,
 * `{ SSREffect }`. Nothing for text that is not a type, which is said elsewhere.
 */
export function roswaalClassesInType(text: string, options: RoswaalClassOptions = {}): string[] {
	const { value: type, errors } = parseType(text);
	if (!type || errors.length > 0) return [];
	const out = new Set<string>();
	visitType(type, {
		type(found) {
			if (
				found.kind === "reference" &&
				found.prefix === undefined &&
				!options.types?.has(found.name) &&
				isRoswaalClassName(found.name, options.classes)
			)
				out.add(found.name);
		},
	});
	return [...out];
}
