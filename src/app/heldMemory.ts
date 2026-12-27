/**
 * Who holds memory in the page, and how much: each holder gives its name and a
 * function that says its size now, by the memory bar's parts
 * (`src/core/heldMemory.ts`). Asked every two seconds while a bar is in sight,
 * and not otherwise, so a size is one kept as things change, or worked out
 * from a few counts; never by going through a place.
 */

import { addHeld, type HeldMemory } from "../core/heldMemory.js";
import { runningCode } from "./runningCode.js";

const holders = new Map<object, { name: string; read: () => HeldMemory }>();

/** Counts what `read` says in until the answer is called. */
export function holdsMemory(name: string, read: () => HeldMemory): () => void {
	const key = {};
	holders.set(key, { name, read });
	return () => {
		holders.delete(key);
	};
}

/** Each holder and what it holds now. */
export const heldBy = (): { name: string; held: HeldMemory }[] =>
	[...holders.values()].map(({ name, read }) => ({ name, held: read() }));

/** What the page holds now, by part. */
export const heldHere = (): HeldMemory =>
	heldBy().reduce<HeldMemory>((all, { held }) => addHeld(all, held), {});

holdsMemory("the page's code", () => ({ own: runningCode() }));
