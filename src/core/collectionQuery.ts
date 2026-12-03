/**
 * A Collection's query, read: `Part.KillBrick`, `Model#Wall > Part[Anchored = true]`.
 *
 * `CollectionService:CreateCollection` and `Instance:QueryDescendants` take
 * the same selector string, and nothing checks it until the script runs. This
 * reads one as the engine does, so a mistake is said on the node, and so what
 * the collection will hold is known before it does: its members' classes, and
 * with them the events and properties a callback can be named for.
 *
 * The grammar is the one Roblox's Creator Documentation gives, on the
 * `Collection` datatype's page ("Query Syntax") and under
 * `Instance:QueryDescendants`, which that page defers to
 * (`content/en-us/reference/engine/datatypes/Collection.yaml` and
 * `.../classes/Instance.yaml` in https://github.com/Roblox/creator-docs):
 *
 * ```
 * query      = selector { "," selector }
 * selector   = [ combinator ] compound { combinator compound }
 * combinator = ">" | ">>"
 * compound   = ClassName { filter } | filter { filter }
 * filter     = "." Tag | "#" Name
 *            | "[" Property op value "]"
 *            | "[" "$" Attribute [ op value ] "]"
 *            | ":not(" query ")" | ":has(" query ")"
 *            | ":in-radius(" number "," query ")"
 * op         = "=" | ">" | "<" | ">=" | "<="
 * value      = letters, digits, "_", "-" and "." unquoted, or a quoted string
 * ```
 *
 * The last compound of a selector is the instance matched, so `Folder > Part`
 * holds parts. A selector may open with a combinator (`> Part.Apple`), which
 * the documentation shows at the top of a query and inside `:has`.
 *
 * Where the documentation is silent this is strict, and says so in the
 * problem: two compounds with only a space between them, a property filter
 * with no value, a pseudo-class it does not list. A warning for something the
 * engine turns out to accept costs a glance; silence about something it
 * refuses costs a run.
 */

import { classChain } from "./roblox.js";
import { ENGINE } from "./robloxEngine.js";
import { eventsOf, type InstanceEvent } from "./robloxEvents.js";
import { type ClassProperty, propertiesOf } from "./robloxProperties.js";

/** A stretch of the query, in characters: `end` is one past the last. */
export interface QuerySpan {
	start: number;
	end: number;
}

/** Something wrong with a query, and where. */
export interface QueryProblem extends QuerySpan {
	/** Short, and says what to do. */
	message: string;
}

export type QueryFilter = QuerySpan &
	(
		| { kind: "tag"; name: string }
		| { kind: "name"; name: string }
		| { kind: "property"; name: string; op?: string; value?: string }
		| { kind: "attribute"; name: string; op?: string; value?: string }
		| { kind: "pseudo"; name: string; studs?: number; selectors: QuerySelector[] }
	);

/** One instance's worth of conditions: `Part.KillBrick[Anchored = true]`. */
export interface QueryCompound extends QuerySpan {
	className?: string;
	/** Where the class is written, when one is. */
	classSpan?: QuerySpan;
	filters: QueryFilter[];
}

export interface QueryStep {
	/** How this compound relates to the one before it; a selector's first may have none. */
	combinator?: ">" | ">>";
	compound: QueryCompound;
}

/** One branch of a query: a chain of compounds, the last of which is matched. */
export interface QuerySelector extends QuerySpan {
	steps: QueryStep[];
}

export interface ParsedQuery {
	selectors: QuerySelector[];
	problems: QueryProblem[];
}

/** The pseudo-classes the documentation lists. */
export const QUERY_PSEUDO_CLASSES: readonly string[] = ["not", "has", "in-radius"];

const CLASS_NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const NAME = /[A-Za-z0-9_-]+/y;
const PSEUDO = /[A-Za-z][A-Za-z0-9_-]*/y;
const OPERATOR = />=|<=|=|>|</y;
const OTHER_OPERATOR = /[!~=<>]+/y;
const BARE_VALUE = /[A-Za-z0-9_.+-]+/y;
const NUMBER = /[0-9]+(?:\.[0-9]+)?|\.[0-9]+/y;
/** How deep `:not(:has(:not(…)))` is followed. No query anybody writes comes near it. */
const MAX_DEPTH = 24;

class Parser {
	at = 0;
	readonly problems: QueryProblem[] = [];
	constructor(readonly src: string) {}

	problem(message: string, start: number, end: number): void {
		// Said once: an empty query is also a query with nothing after its comma.
		if (this.problems.some((p) => p.start === start && p.message === message)) return;
		this.problems.push({ message, start, end: Math.max(end, start) });
	}

	peek(): string {
		return this.src[this.at] ?? "";
	}

	space(): void {
		while (/\s/.test(this.peek())) this.at++;
	}

	take(pattern: RegExp): string | undefined {
		pattern.lastIndex = this.at;
		const found = pattern.exec(this.src)?.[0];
		if (found !== undefined) this.at += found.length;
		return found;
	}

	/** `selector, selector`, up to the end or the bracket that closes `inside`. */
	list(inside: boolean, depth: number): QuerySelector[] {
		const out: QuerySelector[] = [];
		let comma = -1;
		for (;;) {
			this.space();
			const ch = this.peek();
			if (ch === "" || (ch === ")" && inside) || ch === ",") {
				// Nothing where a selector goes.
				if (comma >= 0 || ch === ",") {
					const where = ch === "," ? this.at : comma;
					this.problem(
						"Nothing is on one side of this comma. Add a selector there, or remove the comma.",
						where,
						where + 1,
					);
				} else {
					this.problem(
						inside
							? "These brackets are empty. Put a selector in them, such as .Tag."
							: "The query is empty. Type one, such as Part.KillBrick.",
						Math.max(0, this.at - (inside ? 1 : 0)),
						this.at + (inside ? 1 : 0),
					);
				}
			} else {
				out.push(this.selector(inside, depth));
				this.space();
			}
			if (this.peek() !== ",") return out;
			comma = this.at;
			this.at++;
		}
	}

	selector(inside: boolean, depth: number): QuerySelector {
		const start = this.at;
		const steps: QueryStep[] = [];
		let combinator = this.combinator();
		let end = this.at;
		for (;;) {
			this.space();
			const ch = this.peek();
			if (ch === "" || ch === "," || (ch === ")" && inside)) {
				if (combinator) {
					this.problem(
						`Nothing follows this ${combinator.text}. Add a selector after it, or remove it.`,
						combinator.start,
						combinator.start + combinator.text.length,
					);
				}
				break;
			}
			if (ch === ">") {
				// Only reached with a combinator already in hand.
				const second = this.combinator();
				if (second) {
					this.problem(
						"Two combinators are together. Remove one, or put a selector between them.",
						second.start,
						second.start + second.text.length,
					);
				}
				continue;
			}
			if (ch === ")" || ch === "]") {
				this.problem(`This ${ch} closes nothing. Remove it.`, this.at, this.at + 1);
				this.at++;
				continue;
			}
			const compound = this.compound(depth);
			if (!compound) continue;
			if (steps.length > 0 && !combinator) {
				this.problem(
					"Two selectors are side by side. Put > between them for a child, or >> for a descendant.",
					end,
					compound.start,
				);
			}
			steps.push({
				...(combinator ? { combinator: combinator.text } : {}),
				compound,
			});
			end = this.at;
			this.space();
			combinator = this.combinator();
		}
		return { steps, start, end: Math.max(end, start) };
	}

	combinator(): { text: ">" | ">>"; start: number } | undefined {
		this.space();
		if (this.peek() !== ">") return undefined;
		const start = this.at;
		const text = this.src.startsWith(">>", start) ? ">>" : ">";
		this.at += text.length;
		return { text, start };
	}

	/** A class and its filters, or undefined after reporting what stood there instead. */
	compound(depth: number): QueryCompound | undefined {
		const start = this.at;
		const className = this.take(CLASS_NAME);
		const filters: QueryFilter[] = [];
		for (;;) {
			const ch = this.peek();
			const filter =
				ch === "." || ch === "#"
					? this.named(ch)
					: ch === "["
						? this.bracket()
						: ch === ":"
							? this.pseudo(depth)
							: undefined;
			if (ch !== "." && ch !== "#" && ch !== "[" && ch !== ":") break;
			if (filter) filters.push(filter);
		}
		if (className === undefined && this.at === start) {
			const ch = this.peek();
			this.problem(`"${ch}" does not belong in a query. Remove it.`, start, start + 1);
			this.at++;
			return undefined;
		}
		return {
			...(className !== undefined
				? { className, classSpan: { start, end: start + className.length } }
				: {}),
			filters,
			start,
			end: this.at,
		};
	}

	/** `.Tag` and `#Name`. */
	named(mark: string): QueryFilter | undefined {
		const start = this.at;
		this.at++;
		const name = this.take(NAME);
		if (name === undefined) {
			this.problem(
				mark === "." ? "A tag follows the dot: .KillBrick." : "A name follows the hash: #Door.",
				start,
				start + 1,
			);
			return undefined;
		}
		return { kind: mark === "." ? "tag" : "name", name, start, end: this.at };
	}

	/** `[Property = value]`, `[$Attribute]` and `[$Attribute = value]`. */
	bracket(): QueryFilter | undefined {
		const start = this.at;
		this.at++;
		this.space();
		const attribute = this.peek() === "$";
		if (attribute) this.at++;
		const name = this.take(NAME);
		let op: string | undefined;
		let value: string | undefined;
		if (name === undefined) {
			this.problem(
				"A property or an $attribute goes in these brackets: [Anchored = true], [$Health].",
				start,
				start + 1,
			);
		} else {
			this.space();
			if (this.peek() !== "]" && this.peek() !== "") {
				const opAt = this.at;
				op = this.take(OPERATOR);
				// `==`, `!=`, `~=`: taken whole, so one problem names all of it.
				OTHER_OPERATOR.lastIndex = opAt;
				const written = OTHER_OPERATOR.exec(this.src)?.[0] ?? "";
				if (op === undefined || written.length > op.length) {
					this.problem(
						`"${written || this.peek()}" is not a comparison a query has. Use =, >, <, >= or <=.`,
						opAt,
						opAt + Math.max(written.length, 1),
					);
					this.at = opAt + written.length;
					op = undefined;
				}
				this.space();
				const valueAt = this.at;
				value = this.value();
				if (value === undefined && this.peek() !== "" && this.problems.at(-1)?.start !== valueAt) {
					this.problem(
						`A value follows the ${op ?? "comparison"}: a number, true or false, or text.`,
						opAt,
						valueAt + 1,
					);
				}
			} else if (!attribute) {
				this.problem(
					`"${name}" needs a value to match: [${name} = value]. For an attribute, write [$${name}].`,
					start,
					this.at,
				);
			}
		}
		// Up to the bracket that closes it, or as far as the query goes.
		const close = this.closing("]");
		if (close < 0) {
			this.problem("This [ is never closed. Add ] after the filter.", start, start + 1);
			this.at = this.src.length;
		} else {
			if (name !== undefined && this.src.slice(this.at, close).trim() !== "") {
				this.problem(
					`Text with spaces or symbols needs quotes: [${name} = "some text"].`,
					this.at,
					close,
				);
			}
			this.at = close + 1;
		}
		if (name === undefined) return undefined;
		return {
			kind: attribute ? "attribute" : "property",
			name,
			...(op !== undefined ? { op } : {}),
			...(value !== undefined ? { value } : {}),
			start,
			end: this.at,
		};
	}

	/** A filter's value: quoted, or the characters that need no quotes. */
	value(): string | undefined {
		const quote = this.peek();
		if (quote !== '"' && quote !== "'") return this.take(BARE_VALUE);
		const start = this.at;
		let text = "";
		for (let i = start + 1; i < this.src.length; i++) {
			const ch = this.src[i];
			if (ch === "\\" && i + 1 < this.src.length) {
				text += this.src[++i];
			} else if (ch === quote) {
				this.at = i + 1;
				return text;
			} else text += ch;
		}
		this.problem(`This ${quote} is never closed. Add another after the text.`, start, start + 1);
		this.at = this.src.length;
		return undefined;
	}

	/** Where the next `closer` is, past any quoted text, or -1. */
	closing(closer: string): number {
		let quote = "";
		for (let i = this.at; i < this.src.length; i++) {
			const ch = this.src[i];
			if (quote !== "") {
				if (ch === "\\") i++;
				else if (ch === quote) quote = "";
			} else if (ch === '"' || ch === "'") quote = ch;
			else if (ch === closer) return i;
		}
		return -1;
	}

	/** `:not(...)`, `:has(...)` and `:in-radius(studs, ...)`. */
	pseudo(depth: number): QueryFilter | undefined {
		const start = this.at;
		this.at++;
		const name = this.take(PSEUDO);
		if (name === undefined) {
			this.problem("A pseudo-class follows the colon: :not, :has or :in-radius.", start, start + 1);
			return undefined;
		}
		const known = QUERY_PSEUDO_CLASSES.includes(name);
		if (!known) {
			this.problem(
				`":${name}" is not a pseudo-class a query has. Use :not, :has or :in-radius.`,
				start,
				this.at,
			);
		}
		if (this.peek() !== "(") {
			if (known) {
				this.problem(
					name === "in-radius"
						? ":in-radius needs a distance and a selector: :in-radius(10, Part)."
						: `:${name} needs a selector in brackets: :${name}(.Tag).`,
					start,
					this.at,
				);
			}
			return undefined;
		}
		const open = this.at;
		this.at++;
		let studs: number | undefined;
		let selectors: QuerySelector[] = [];
		if (!known || depth >= MAX_DEPTH) {
			// Not read: only stepped over, so what follows is still checked.
			if (known) this.problem("This is nested too deep to check.", start, open);
			this.skipBalanced();
		} else {
			if (name === "in-radius") {
				this.space();
				const numberAt = this.at;
				const written = this.take(NUMBER);
				this.space();
				if (written === undefined || this.peek() !== ",") {
					this.problem(
						":in-radius starts with a number of studs, then a comma: :in-radius(10, Part).",
						numberAt,
						Math.max(this.at, numberAt + 1),
					);
				} else {
					studs = Number(written);
					this.at++;
				}
			}
			selectors = this.list(true, depth + 1);
		}
		if (this.peek() === ")") this.at++;
		else this.problem("This ( is never closed. Add ) after the selector.", open, open + 1);
		return {
			kind: "pseudo",
			name,
			...(studs !== undefined ? { studs } : {}),
			selectors,
			start,
			end: this.at,
		};
	}

	/** Past everything up to the `)` that closes the one just opened, left for the caller. */
	skipBalanced(): void {
		let depth = 0;
		let quote = "";
		for (; this.at < this.src.length; this.at++) {
			const ch = this.src[this.at];
			if (quote !== "") {
				if (ch === "\\") this.at++;
				else if (ch === quote) quote = "";
			} else if (ch === '"' || ch === "'") quote = ch;
			else if (ch === "(") depth++;
			else if (ch === ")") {
				if (depth === 0) return;
				depth--;
			}
		}
	}
}

/** A query as written: its selectors, and what is wrong with how it is written. */
export function parseQuery(query: string): ParsedQuery {
	const parser = new Parser(query);
	const selectors = parser.list(false, 0);
	return { selectors, problems: parser.problems };
}

/** Whether the catalogue has a class by this name. */
function isClass(name: string): boolean {
	return Object.hasOwn(ENGINE.classes, name);
}

let subclassIndex: Map<string, string[]> | undefined;
/** The classes directly under each class, made once. */
function subclasses(): Map<string, string[]> {
	if (subclassIndex) return subclassIndex;
	subclassIndex = new Map();
	for (const [name, entry] of Object.entries(ENGINE.classes)) {
		if (!entry.superclass) continue;
		const list = subclassIndex.get(entry.superclass);
		if (list) list.push(name);
		else subclassIndex.set(entry.superclass, [name]);
	}
	return subclassIndex;
}

/** Whether `className` declares a property by this name itself. */
function declares(className: string, property: string): boolean {
	return ENGINE.classes[className].properties.some((p) => p.name === property);
}

/**
 * Whether an instance matched as a `className` can have this property: the
 * class's own, one it inherits, or one a class under it adds, since a class
 * in a query matches everything that is one.
 */
function canHaveProperty(className: string, property: string): boolean {
	for (
		let cls: string | undefined = className, steps = 0;
		cls !== undefined && isClass(cls) && steps < 32;
		cls = ENGINE.classes[cls].superclass, steps++
	) {
		if (declares(cls, property)) return true;
	}
	const below = [...(subclasses().get(className) ?? [])];
	const seen = new Set<string>();
	while (below.length > 0) {
		const cls = below.pop();
		if (cls === undefined || seen.has(cls)) continue;
		seen.add(cls);
		if (declares(cls, property)) return true;
		below.push(...(subclasses().get(cls) ?? []));
	}
	return false;
}

/** The classes and properties a query names that the catalogue has not got. */
function nameProblems(selectors: readonly QuerySelector[], out: QueryProblem[]): void {
	for (const selector of selectors) {
		for (const { compound } of selector.steps) {
			const named = compound.className;
			const known = named !== undefined && isClass(named);
			if (named !== undefined && compound.classSpan && !known) {
				out.push({
					message: `No class is called "${named}". For a tag write .${named}, for a name #${named}.`,
					...compound.classSpan,
				});
			}
			for (const filter of compound.filters) {
				if (filter.kind === "pseudo") nameProblems(filter.selectors, out);
				if (filter.kind !== "property") continue;
				// With no class, or one nobody knows, any class's property will do.
				if (canHaveProperty(known && named ? named : "Instance", filter.name)) continue;
				out.push({
					message: known
						? `${named} has no property "${filter.name}". Check the name, or write [$${filter.name}] for an attribute.`
						: `No class has a property "${filter.name}". Check the name, or write [$${filter.name}] for an attribute.`,
					start: filter.start,
					end: filter.end,
				});
			}
		}
	}
}

/** An event or a property of what a query matches, and which of its classes have it. */
export interface QueryMember<T> {
	name: string;
	/** As the first class that has it describes it. */
	member: T;
	/** Every class the query matches has it. */
	shared: boolean;
	/** The matched classes that have it, in the order the query names them. */
	classes: string[];
	deprecated?: true;
	deprecatedNote?: string;
}

/** What a query says: how it is written, what is wrong, and what it will hold. */
export interface QueryAnalysis extends ParsedQuery {
	/**
	 * The classes the collection can hold, one per selector, each once: the
	 * class its last compound names, or `Instance` where it names none, or
	 * none the catalogue has.
	 */
	classes: string[];
	/** Every selector names a class the catalogue has, so `classes` is the whole answer. */
	everyClassKnown: boolean;
	/**
	 * What every member is: the one class, or for several the nearest class
	 * they all derive from. Undefined when that is `Instance`.
	 */
	className?: string;
	/** Their events: the ones every class has first, then the rest. */
	events: QueryMember<InstanceEvent>[];
	/** Their properties, in the same order. */
	properties: QueryMember<ClassProperty>[];
}

/** The nearest class every one of these derives from. */
function commonClass(classes: readonly string[]): string {
	if (classes.length === 0) return "Instance";
	let chain = classChain(classes[0]);
	for (const name of classes.slice(1)) {
		const other = new Set(classChain(name));
		chain = chain.filter((cls) => other.has(cls));
	}
	return chain[0] ?? "Instance";
}

/** The members of several classes by name, the shared ones first. */
function gather<T extends { name: string; deprecated?: true; deprecatedNote?: string }>(
	classes: readonly string[],
	of: (className: string) => readonly T[],
): QueryMember<T>[] {
	const found = new Map<string, QueryMember<T>>();
	for (const className of classes) {
		for (const member of of(className)) {
			const had = found.get(member.name);
			if (had) had.classes.push(className);
			else {
				found.set(member.name, {
					name: member.name,
					member,
					shared: false,
					classes: [className],
					...(member.deprecated ? { deprecated: true as const } : {}),
					...(member.deprecated && member.deprecatedNote
						? { deprecatedNote: member.deprecatedNote }
						: {}),
				});
			}
		}
	}
	const all = [...found.values()];
	for (const member of all) member.shared = member.classes.length === classes.length;
	return [...all.filter((m) => m.shared), ...all.filter((m) => !m.shared)];
}

const analysed = new Map<string, QueryAnalysis>();

/**
 * A query, read and looked up in the engine catalogue.
 *
 * Remembered by its text: the compiler, the Inspector and the palette all ask
 * about the same few queries, once an edit each.
 */
export function analyseQuery(query: string): QueryAnalysis {
	const had = analysed.get(query);
	if (had) return had;

	const parsed = parseQuery(query);
	const problems = [...parsed.problems];
	nameProblems(parsed.selectors, problems);
	problems.sort((a, b) => a.start - b.start || a.end - b.end);

	const classes: string[] = [];
	let everyClassKnown = parsed.selectors.length > 0;
	for (const selector of parsed.selectors) {
		const named = selector.steps.at(-1)?.compound.className;
		const known = named !== undefined && isClass(named);
		if (!known) everyClassKnown = false;
		const className = known ? named : "Instance";
		if (!classes.includes(className)) classes.push(className);
	}
	if (classes.length === 0) classes.push("Instance");

	const common = commonClass(classes);
	const result: QueryAnalysis = {
		selectors: parsed.selectors,
		problems,
		classes,
		everyClassKnown,
		...(common !== "Instance" ? { className: common } : {}),
		events: gather(classes, eventsOf),
		properties: gather(classes, propertiesOf),
	};
	// A few dozen queries is a large project; this is only so it cannot grow for ever.
	if (analysed.size > 256) analysed.clear();
	analysed.set(query, result);
	return result;
}

/**
 * The class a query's members are, or undefined when that is no nearer than
 * `Instance`: the class its matched selector names, or for a query of several
 * selectors the nearest class they all derive from.
 */
export function queryClass(query: string): string | undefined {
	return analyseQuery(query).className;
}
