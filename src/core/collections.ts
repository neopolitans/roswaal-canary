/**
 * Collections: `CollectionService:CreateCollection(query, root)` and the
 * callbacks assigned on what it gives back.
 *
 * A Collection is a live group of the instances matching a query, and code is
 * attached to it by assigning a function under a name:
 *
 * ```lua
 * function killBricks.OnTouched(brick, otherPart) end
 * function killBricks.OnPropertyChanged.Color(brick) end
 * ```
 *
 * The engine catalogue lists the datatype's properties and methods, and the
 * method that makes one. It has no list of the callbacks: Roblox's
 * documentation gives those as prose. So the names, what each is handed and
 * which may not yield are written here by hand, in `COLLECTION_CALLBACKS`,
 * from the rules on the Creator Documentation's `Collection` page
 * (`content/en-us/reference/engine/datatypes/Collection.yaml` in
 * https://github.com/Roblox/creator-docs). That table is the one place they
 * are stated; the node's pins, the emitter, the checks and the importer all
 * read it.
 *
 * Nothing here reads a graph, so the node definitions can import it. What a
 * Collection Callback's wires say about it is in `collectionLookup.ts`.
 */

import { pinTypeOf } from "./nodes/variables.js";
import { ENGINE } from "./robloxEngine.js";
import type { NodeConfig, PinDef } from "./schema.js";

/** The node ids, named because the emitter, the checks and the editor test for them. */
export const COLLECTION_CALLBACK = "collection.callback";
export const COLLECTION_FOR_EACH = "collection.forEach";

/** The service and method that make a Collection. */
export const COLLECTION_SERVICE = "CollectionService";
export const CREATE_COLLECTION = "CreateCollection";

/** The pin type a Collection travels as: the datatype's own name. */
export const COLLECTION_TYPE = "Collection";

/**
 * What a Service Function's result is called when nothing names it: a
 * Collection is `collection`, which `function collection.OnAdded()` reads
 * better for than `result`. Every other call's is `result`.
 */
export function serviceResultName(config: NodeConfig | undefined): string {
	return config?.service === COLLECTION_SERVICE && config?.method === CREATE_COLLECTION
		? "collection"
		: "result";
}

export type CallbackKind =
	| "added"
	| "removed"
	| "heartbeat"
	| "preRender"
	| "preAnimation"
	| "preSimulation"
	| "postSimulation"
	| "event"
	| "property"
	| "attribute";

/** One parameter of a callback, as a signature holds it. */
export interface CallbackParam {
	name: string;
	type?: string;
}

/** One kind of callback a Collection takes. */
export interface CallbackRule {
	kind: CallbackKind;
	/** What the Inspector calls it. */
	label: string;
	/**
	 * What is written after the collection. The whole name for a fixed
	 * callback (`OnAdded`), and what the chosen name follows for the rest:
	 * `On` + an event, `OnPropertyChanged.` + a property.
	 */
	luau: string;
	/** What the callback is named for, where it is: the name is chosen on the node. */
	names?: "event" | "property" | "attribute";
	/** What it is handed after the instance. An event's own arguments are the engine's. */
	args: readonly CallbackParam[];
	/** The callback cannot yield. */
	noYield?: true;
	summary: string;
}

const STEP: readonly CallbackParam[] = [{ name: "deltaTime", type: "number" }];

/**
 * Every callback a Collection takes, as the Creator Documentation's
 * `Collection` page gives them (see the top of this file):
 *
 * - `OnAdded(instance)` and `OnRemoved(instance)`;
 * - the five RunService callbacks, each `(instance, deltaTime)`, none of
 *   which can yield;
 * - `OnX(instance, ...)` for an event `X` of the members' class;
 * - `OnPropertyChanged.X(instance)` and `OnAttributeChanged.X(instance)`.
 *
 * Each can be assigned once per collection.
 */
export const COLLECTION_CALLBACKS: readonly CallbackRule[] = [
	{
		kind: "added",
		label: "Added",
		luau: "OnAdded",
		args: [],
		summary: "An instance starts matching. Runs at once for every instance already in.",
	},
	{
		kind: "removed",
		label: "Removed",
		luau: "OnRemoved",
		args: [],
		summary: "An instance stops matching, is destroyed, or the collection is.",
	},
	{
		kind: "heartbeat",
		label: "Heartbeat",
		luau: "OnHeartbeat",
		args: STEP,
		noYield: true,
		summary: "Each RunService.Heartbeat, once per member. Cannot yield.",
	},
	{
		kind: "preRender",
		label: "Pre Render",
		luau: "OnPreRender",
		args: STEP,
		noYield: true,
		summary: "Each RunService.PreRender, once per member. Cannot yield.",
	},
	{
		kind: "preAnimation",
		label: "Pre Animation",
		luau: "OnPreAnimation",
		args: STEP,
		noYield: true,
		summary: "Each RunService.PreAnimation, once per member. Cannot yield.",
	},
	{
		kind: "preSimulation",
		label: "Pre Simulation",
		luau: "OnPreSimulation",
		args: STEP,
		noYield: true,
		summary: "Each RunService.PreSimulation, once per member. Cannot yield.",
	},
	{
		kind: "postSimulation",
		label: "Post Simulation",
		luau: "OnPostSimulation",
		args: STEP,
		noYield: true,
		summary: "Each RunService.PostSimulation, once per member. Cannot yield.",
	},
	{
		kind: "event",
		label: "Event",
		luau: "On",
		names: "event",
		args: [],
		summary: "An event of a member fires. Handed the member, then the event's arguments.",
	},
	{
		kind: "property",
		label: "Property Changed",
		luau: "OnPropertyChanged.",
		names: "property",
		args: [],
		summary: "A property of a member changes.",
	},
	{
		kind: "attribute",
		label: "Attribute Changed",
		luau: "OnAttributeChanged.",
		names: "attribute",
		args: [],
		summary: "An attribute of a member changes.",
	},
];

const BY_KIND = new Map(COLLECTION_CALLBACKS.map((rule) => [rule.kind, rule]));

/** The rule for the callback a node is set to: Added, for one that has not said. */
export function callbackRuleOf(config: NodeConfig | undefined): CallbackRule {
	const kind = config?.callback;
	return (typeof kind === "string" && BY_KIND.get(kind as CallbackKind)) || COLLECTION_CALLBACKS[0];
}

/** The rule for a kind by name. */
export function callbackRule(kind: CallbackKind): CallbackRule {
	return BY_KIND.get(kind) ?? COLLECTION_CALLBACKS[0];
}

/** The event, property or attribute a callback is named for, trimmed; empty when none is. */
export function callbackMemberOf(config: NodeConfig | undefined): string {
	const member = config?.member;
	return typeof member === "string" ? member.trim() : "";
}

/**
 * What a callback is assigned as, after the collection and its dot:
 * `OnAdded`, `OnTouched`, `OnPropertyChanged.Color`. Undefined for a callback
 * that takes a name and has none yet.
 */
export function callbackName(config: NodeConfig | undefined): string | undefined {
	const rule = callbackRuleOf(config);
	if (!rule.names) return rule.luau;
	const member = callbackMemberOf(config);
	return member === "" ? undefined : `${rule.luau}${member}`;
}

/**
 * The callback a function's name assigns, from the names after the
 * collection: `["OnTouched"]`, `["OnPropertyChanged", "Color"]`. Undefined
 * for a name that is not a callback's, which is any that does not start `On`.
 */
export function callbackFromPath(
	path: readonly string[],
): { callback: CallbackKind; member?: string } | undefined {
	if (path.length === 1) {
		const name = path[0];
		const fixed = COLLECTION_CALLBACKS.find((rule) => !rule.names && rule.luau === name);
		if (fixed) return { callback: fixed.kind };
		if (name === "OnPropertyChanged" || name === "OnAttributeChanged") return undefined;
		return /^On[A-Za-z_]/.test(name) ? { callback: "event", member: name.slice(2) } : undefined;
	}
	if (path.length !== 2) return undefined;
	if (path[0] === "OnPropertyChanged") return { callback: "property", member: path[1] };
	if (path[0] === "OnAttributeChanged") return { callback: "attribute", member: path[1] };
	return undefined;
}

/**
 * What a callback is handed, when the node is new or its callback is picked:
 * the instance, typed as the class the query names or `Instance`, then what
 * the rule says follows. An event's own arguments are the caller's to give,
 * since they are the engine's.
 */
export function callbackParams(
	kind: CallbackKind,
	className: string | undefined,
	eventArgs: readonly CallbackParam[] = [],
): CallbackParam[] {
	const rule = callbackRule(kind);
	return [
		{ name: "instance", type: className ?? "Instance" },
		...(rule.names === "event" ? eventArgs : rule.args).map((p) => ({ ...p })),
	];
}

/**
 * A node's parameters as it holds them. One that holds none yet, a bare
 * definition on a documentation page, has its callback's own.
 */
export function callbackParamsOf(config: NodeConfig | undefined): CallbackParam[] {
	const raw = config?.params;
	if (!Array.isArray(raw)) return callbackParams(callbackRuleOf(config).kind, undefined);
	return raw
		.filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
		.map((p) => ({
			name: typeof p.name === "string" ? p.name : "",
			...(typeof p.type === "string" ? { type: p.type } : {}),
		}));
}

/**
 * The pins of a Collection Callback: the collection in, the Body the
 * callback runs, and a pin for each thing it is handed. `p0` is the instance,
 * the ids a handler's parameters have, so Get Parameter reads them the same.
 */
export function callbackPins(config: NodeConfig | undefined): {
	inputs: PinDef[];
	outputs: PinDef[];
} {
	return {
		inputs: [
			{ id: "in", name: "", kind: "exec" },
			{ id: "collection", name: "Collection", kind: "data", type: COLLECTION_TYPE },
		],
		outputs: [
			{ id: "then", name: "", kind: "exec" },
			{ id: "body", name: "Body", kind: "exec" },
			...callbackParamsOf(config).map(
				(p, i): PinDef => ({
					id: `p${i}`,
					name: p.name || `arg${i + 1}`,
					kind: "data",
					type: pinTypeOf(p.type),
				}),
			),
		],
	};
}

/**
 * The class a query's members are, or undefined when it names none.
 *
 * The matched instance is the last selector of a chain, so `Folder > Part`
 * gives `Part`, and its class comes first in that selector: `Part.KillBrick`,
 * `BasePart#Name[Anchored = true]`. A query of several selectors separated by
 * commas names a class only when they all name the same one. A name the
 * catalogue has no class for is not one.
 */
export function queryClass(query: string): string | undefined {
	let found: string | undefined;
	for (const selector of splitOutside(query, ",")) {
		const chain = splitOutside(selector.replaceAll(">>", ">"), ">");
		const last = chain[chain.length - 1].trim();
		const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(last)?.[0];
		if (name === undefined || !Object.hasOwn(ENGINE.classes, name)) return undefined;
		if (found !== undefined && found !== name) return undefined;
		found = name;
	}
	return found;
}

/** A query cut at a separator, where it is not inside brackets or a string. */
function splitOutside(text: string, separator: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote = "";
	let from = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quote !== "") {
			if (ch === "\\") i++;
			else if (ch === quote) quote = "";
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
		else if (ch === separator && depth === 0) {
			parts.push(text.slice(from, i));
			from = i + 1;
		}
	}
	parts.push(text.slice(from));
	return parts;
}
