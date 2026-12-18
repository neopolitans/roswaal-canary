/**
 * Naming conventions: the case a project writes each kind of name in.
 *
 * GitHub issue #1, and syncback phase 3. The author's decisions (9 Dec 2026):
 *
 * - Seven categories, each with its own style: Constants, Services, Module
 *   requires, Variables, Functions (18 Dec), and Parameters and Loop
 *   variables, which follow Variables unless they are given a style of
 *   their own.
 * - Constants are the file's constants. A const local inside a flow follows
 *   Variables unless `flowConstants` says it is a constant too.
 * - Five styles. As typed is the default and changes nothing, so a project
 *   that never opens the setting compiles byte for byte as it did. No
 *   kebab-case (not a Luau name), no flatcase or UPPERFLATCASE (they lose the
 *   word breaks a later conversion needs), and no Hungarian notation.
 * - A name is converted when it is entered -- typed, added, renamed, or made
 *   a constant -- never only when compiling, so the graph and the file it
 *   writes say the same thing, which syncback depends on. An imported graph
 *   (`asWritten`) keeps every name as the Luau had it.
 * - A conversion that would make a name some other name already is, or a
 *   Luau keyword, is refused with a message. Never renumbered.
 *
 * Pure: words, conversions, validity and the config's reading. Where names
 * are converted on entry is `app/enteredNames.ts`; the compiler's own derived
 * names (a service's local) use `serviceLocal` here.
 */

import { RESERVED_WORDS } from "./luau/lexer.js";

/** The styles a category can be written in, As typed first. */
export const NAME_STYLES = [
	"asTyped",
	"PascalCase",
	"camelCase",
	"snake_case",
	"SCREAMING_SNAKE_CASE",
] as const;

export type NameStyle = (typeof NAME_STYLES)[number];

/** What Parameters and Loop variables hold when they follow Variables. */
export const SAME_AS_VARIABLES = "sameAsVariables";

export type NameCategory =
	| "constants"
	| "services"
	| "modules"
	| "variables"
	| "functions"
	| "parameters"
	| "loopVariables";

/** The categories with a style of their own, and the two that may follow Variables. */
export const OWN_STYLE_CATEGORIES = [
	"constants",
	"services",
	"modules",
	"variables",
	"functions",
] as const;
export const FOLLOWING_CATEGORIES = ["parameters", "loopVariables"] as const;

/**
 * `roswaal.json`'s `naming`: each category's style. A category left out is As
 * typed, and Parameters and Loop variables left out follow Variables.
 */
export interface NamingConfig {
	constants?: NameStyle;
	services?: NameStyle;
	modules?: NameStyle;
	variables?: NameStyle;
	functions?: NameStyle;
	parameters?: NameStyle | typeof SAME_AS_VARIABLES;
	loopVariables?: NameStyle | typeof SAME_AS_VARIABLES;
	/** A const local inside a flow is a constant too. Off: it follows Variables. */
	flowConstants?: boolean;
}

/** What each style is called in Settings: the style's own spelling. */
export const NAME_STYLE_LABELS: Readonly<Record<NameStyle, string>> = {
	asTyped: "As typed",
	PascalCase: "PascalCase",
	camelCase: "camelCase",
	snake_case: "snake_case",
	SCREAMING_SNAKE_CASE: "SCREAMING_SNAKE_CASE",
};

function isStyle(value: unknown): value is NameStyle {
	return typeof value === "string" && (NAME_STYLES as readonly string[]).includes(value);
}

/** The style a category is written in, under a project's config. */
export function styleFor(naming: NamingConfig | undefined, category: NameCategory): NameStyle {
	const own = naming?.[category];
	if (category === "parameters" || category === "loopVariables") {
		return isStyle(own) ? own : styleFor(naming, "variables");
	}
	return isStyle(own) ? own : "asTyped";
}

/**
 * A local declared inside a flow: a constant only where the project says flow
 * constants are, else a variable like any other local.
 */
export function localCategory(
	naming: NamingConfig | undefined,
	isConst: boolean,
): "constants" | "variables" {
	return isConst && naming?.flowConstants === true ? "constants" : "variables";
}

/** Whether every category is As typed: nothing is ever converted. */
export function isAsTyped(naming: NamingConfig | undefined): boolean {
	return [...OWN_STYLE_CATEGORIES, ...FOLLOWING_CATEGORIES].every(
		(category) => styleFor(naming, category) === "asTyped",
	);
}

/**
 * Why a `naming` value is not one, as `parseConfig` words it, or null for one
 * that is. Keys it does not know are kept, as the rest of the file's are.
 */
export function namingProblem(value: unknown): string | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return "an object of styles";
	}
	const given = value as Record<string, unknown>;
	const styles = NAME_STYLES.join(", ");
	for (const key of OWN_STYLE_CATEGORIES) {
		if (given[key] !== undefined && !isStyle(given[key])) return `${key}: one of ${styles}`;
	}
	for (const key of FOLLOWING_CATEGORIES) {
		const v = given[key];
		if (v !== undefined && v !== SAME_AS_VARIABLES && !isStyle(v)) {
			return `${key}: ${SAME_AS_VARIABLES} or one of ${styles}`;
		}
	}
	if (given.flowConstants !== undefined && typeof given.flowConstants !== "boolean") {
		return "flowConstants: true or false";
	}
	return null;
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** A name in parts: its words, and the underscores it starts and ends with. */
export interface NameWords {
	/** Leading underscores, kept: `_unused` says it is not read, `__index` is a metamethod. */
	lead: string;
	words: string[];
	/** Trailing underscores, kept: `end_` is how a keyword is borrowed. */
	trail: string;
}

const isUpper = (c: string) => c >= "A" && c <= "Z";
const isLower = (c: string) => c >= "a" && c <= "z";
const isDigit = (c: string) => c >= "0" && c <= "9";

/** One run of letters and digits, split where its case changes. */
function splitChunk(chunk: string): string[] {
	const words: string[] = [];
	let start = 0;
	for (let i = 1; i < chunk.length; i++) {
		const prev = chunk[i - 1];
		const c = chunk[i];
		const next = chunk[i + 1] ?? "";
		// `playerScore`, `player2Score`: a capital after a small letter or a digit.
		const afterWord = isUpper(c) && (isLower(prev) || isDigit(prev));
		// `HTTPService`: the last capital of a run, when a small letter follows.
		const endsAcronym = isUpper(c) && isUpper(prev) && isLower(next);
		if (afterWord || endsAcronym) {
			words.push(chunk.slice(start, i));
			start = i;
		}
	}
	words.push(chunk.slice(start));
	return words;
}

/**
 * The words of a name: `HTTPService` is HTTP and Service, `player2Score` is
 * player2 and Score, `MAX_HP` is MAX and HP. A digit stays with the word
 * before it. Anything that is not a letter, digit or underscore -- a space, a
 * hyphen -- separates words, as an underscore does.
 */
export function splitWords(name: string): NameWords {
	const trimmed = name.trim();
	const lead = /^_*/.exec(trimmed)?.[0] ?? "";
	const rest = trimmed.slice(lead.length);
	const trail = /_*$/.exec(rest)?.[0] ?? "";
	const body = rest.slice(0, rest.length - trail.length);
	const words = body
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.flatMap(splitChunk);
	return { lead, words, trail };
}

/** All capitals, with two letters or more: an acronym in a mixed-case name. */
function isAcronym(word: string): boolean {
	const letters = word.replace(/[0-9]/g, "");
	return letters.length >= 2 && letters === letters.toUpperCase();
}

function capitalised(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * A name in a style. As typed returns it untouched. A name with no letters or
 * digits is returned as it is.
 *
 * An acronym in a mixed-case name stays one in PascalCase and in camelCase
 * after the first word: `HTTPService` stays `HTTPService`, and is
 * `httpService` in camelCase. A name in capitals throughout, `MAX_HP`, is
 * words rather than acronyms. Converting twice gives what converting once
 * did.
 */
export function convertName(name: string, style: NameStyle): string {
	if (style === "asTyped") return name;
	const { lead, words, trail } = splitWords(name);
	if (words.length === 0) return name;
	const shouting = words.length > 1 && !/[a-z]/.test(words.join(""));
	const keepsCase = (word: string) => !shouting && isAcronym(word);
	const pascal = (word: string) => (keepsCase(word) ? word : capitalised(word));
	let body: string;
	switch (style) {
		case "PascalCase":
			body = words.map(pascal).join("");
			break;
		case "camelCase":
			body = words.map((word, i) => (i === 0 ? word.toLowerCase() : pascal(word))).join("");
			break;
		case "snake_case":
			body = words.map((word) => word.toLowerCase()).join("_");
			break;
		case "SCREAMING_SNAKE_CASE":
			body = words.map((word) => word.toUpperCase()).join("_");
			break;
	}
	return lead + body + trail;
}

/**
 * The same words whatever their case: `newVariable` and `new_variable` are
 * one. For choosing a fresh default name that no style will turn into one
 * already taken.
 */
export function looseKey(name: string): string {
	const { lead, words, trail } = splitWords(name);
	if (words.length === 0) return name;
	return lead + words.map((word) => word.toLowerCase()).join("_") + trail;
}

// ---------------------------------------------------------------------------
// Validity and collisions
// ---------------------------------------------------------------------------

/** One of Luau's keywords: `end`, `local`, `nil`. Not `type` or `continue`, which are names too. */
export function isLuauKeyword(name: string): boolean {
	return RESERVED_WORDS.has(name);
}

/** A name Luau accepts for a local: letters, digits and underscores, no leading digit, no keyword. */
export function isLuauIdentifier(name: string): boolean {
	return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !isLuauKeyword(name);
}

/** A conversion that was refused, and why. */
export interface NameRefusal {
	/** The name as it was entered. */
	typed: string;
	/** What the style would have made it. */
	converted: string;
	reason: "keyword" | "taken";
}

/**
 * Whether converting `typed` to `converted` is refused: it became a Luau
 * keyword, or a name already among `taken` (the other names it shares a
 * scope with). A name the style left alone is never refused here: what was
 * typed is what it was before conventions existed, and the rest of Roswaal
 * answers for it.
 */
export function refusal(
	typed: string,
	converted: string,
	taken: Iterable<string>,
): NameRefusal | null {
	if (converted === typed) return null;
	if (isLuauKeyword(converted)) return { typed, converted, reason: "keyword" };
	for (const other of taken) {
		if (other === converted) return { typed, converted, reason: "taken" };
	}
	return null;
}

/**
 * A rename that was refused because its scope has the name already: a
 * variable renamed to another's exact name. Not a conversion, so
 * `converted` is what was typed.
 */
export function clash(typed: string): NameRefusal {
	return { typed, converted: typed, reason: "taken" };
}

/** What a refused name says, in a line. */
export function refusalMessage(r: NameRefusal): string {
	if (r.reason === "keyword") return `"${r.typed}" would be "${r.converted}", a Luau keyword.`;
	return r.converted === r.typed
		? `"${r.typed}" is taken.`
		: `"${r.typed}" would be "${r.converted}", which is taken.`;
}

// ---------------------------------------------------------------------------
// Derived names
// ---------------------------------------------------------------------------

/**
 * The local the compiler binds a service to when the graph names none:
 * `local Players = game:GetService("Players")`, in the Services style. A
 * name the graph gives (`serviceNames`) is the graph's and is not touched.
 */
export function serviceLocal(service: string, style: NameStyle | undefined): string {
	if (!style || style === "asTyped") return service;
	const converted = convertName(service, style);
	return isLuauIdentifier(converted) ? converted : service;
}
