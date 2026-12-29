/**
 * A recipe as short text, for a place to keep: every attribute of a place goes
 * to everybody who plays it. Text begins with how it is written, `r2:`, in
 * plain sight: an `r`, a whole number and a colon.
 *
 * Every way there has been has a reader of its own, in `recipes/`, that is
 * never changed and never taken out. The mark says which one reads a text, and
 * what it read is then brought up a step at a time to what the newest would
 * have read. Only the newest writes. The first of all had no mark: plain JSON,
 * which counts as 0.
 */

import { readR1, writeR1 } from "./recipes/r1.js";
import { fieldsOfR2, readR2, writeR2 } from "./recipes/r2.js";

export type Held = Record<string, unknown>;

/** One way of writing recipes. */
export interface Encoding {
	mark: number;
	/** What the text after the mark says; null where it is not whole. Never throws. */
	read: (letters: string) => Held | null;
	/** Null for a shape it has no words for. */
	write: (held: object) => string | null;
	/** What the way before this one read, as this one has it. */
	up: (held: Held) => Held;
}

/** Every one, the oldest first. One is only ever added, at the end. */
const ENCODINGS: readonly Encoding[] = [
	// The JSON had the same fields.
	{ mark: 1, read: readR1, write: writeR1, up: (held) => held },
	// What r1 kept as JSON is in its tables, under the same names.
	{ mark: 2, read: readR2, write: writeR2, up: (held) => held },
];

const MARKED = /^r([1-9]\d*):/;
/** The number a text begins with, or null where it has no such mark. */
export function markOf(text: string): number | null {
	const mark = MARKED.exec(text)?.[1];
	return mark === undefined ? null : Number(mark);
}
export const isPacked = (text: string): boolean => markOf(text) !== null;

/** What is said of a recipe that a later Roswaal wrote, however that is seen. */
export const NEWER = "It was made by a newer Roswaal than this one";
/** And of one that is damaged. */
export const NOT_WHOLE = "The recipe is not whole";

function jsonIn(text: string): Held | null {
	try {
		const held = JSON.parse(text);
		return typeof held === "object" && !Array.isArray(held) ? held : null;
	} catch {
		return null;
	}
}

/**
 * What `text` holds, in whatever way it is written, as the newest has it; or
 * the problem with it.
 *
 * A text whose mark is there is read by that one alone: where its sum is
 * wrong, no other is asked. Where the mark is missing or damaged each is
 * tried, the newest first, and one is believed whose sum is right and that
 * `valid` finds nothing wrong with.
 */
export function readText(
	text: string,
	valid: (held: Held) => boolean,
	encodings: readonly Encoding[] = ENCODINGS,
): { held: Held; problem?: undefined } | { held?: undefined; problem: string } {
	const newest = encodings[encodings.length - 1].mark;
	/** Brought up from the way it was written in to the newest. */
	const up = (held: Held, from: number): Held =>
		encodings.reduce((now, one) => (one.mark > from ? one.up(now) : now), held);
	const mark = markOf(text);
	if (mark !== null) {
		if (mark > newest) return { problem: NEWER };
		const held = encodings.find((one) => one.mark === mark)?.read(text.replace(MARKED, ""));
		return held ? { held: up(held, mark) } : { problem: NOT_WHOLE };
	}
	const plain = jsonIn(text);
	if (plain) return { held: up(plain, 0) };
	// What is after what may have been a mark, or all of it.
	const letters = text.trim();
	const tries = new Set([letters.replace(/^[^:]*:/, ""), letters.replace(/^[rR]\d+/, ""), letters]);
	for (const one of [...encodings].reverse())
		for (const some of tries) {
			const held = one.read(some);
			const now = held && up(held, one.mark);
			if (now && valid(now)) return { held: now };
		}
	return { problem: NOT_WHOLE };
}

/** `held`, a recipe with what a Model keeps beside it, as short text; null for a shape there are no words for. */
export function packRecipe(held: object): string | null {
	const { mark, write } = ENCODINGS[ENCODINGS.length - 1];
	const letters = write(held);
	return letters === null ? null : `r${mark}:${letters}`;
}

/** What packed text holds; null where it is not whole, or not packed, or by a later Roswaal. */
export const unpackRecipe = (text: string): Held | null =>
	isPacked(text) ? (readText(text, () => false).held ?? null) : null;

/** Known, and not in the newest table, so that what was packed before them reads as it did. */
const SINCE = ["hung", "seen"];
/** The same, in a style. A Roswaal from before them keeps them as they are, and draws without them. */
const SINCE_STYLE = ["follow"];

/** The fields a recipe of the kind `type` is known to have, or its style. */
export const knownFields = (type: unknown, of?: "s"): ReadonlySet<string> =>
	new Set([...(of ? SINCE_STYLE : SINCE), ...fieldsOfR2(type, of)]);
