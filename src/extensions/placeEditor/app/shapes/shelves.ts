/**
 * The brush library's shelves: the sets there are, some of them in parts, and
 * how they are laid out in the room there is. What the library shows of them
 * is `BrushLibrary.tsx`'s.
 */

import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import type { BrushHand } from "./brushHand.js";

/** What has the brushes used last and those that are liked together. */
export const YOURS = "Used and Liked";

export interface Part {
	name: string;
	brushes: readonly AnyBrush[];
}
/** A set as it is chosen. `parts`: the sets within it, where it has some; none for one that is a set by itself. */
export interface Shelf extends Part {
	parts: readonly Part[];
}

/** The sets as they are chosen: those `within` another are parts of it, where the first of them is. */
export function shelvesOf(sets: BrushHand["sets"]): Shelf[] {
	const shelves = new Map<string, Part[]>();
	for (const { name, within = name, brushes } of sets)
		shelves.set(within, [...(shelves.get(within) ?? []), { name, brushes }]);
	return [...shelves].map(([name, parts]) => ({
		name,
		parts: parts.length > 1 ? parts : [],
		brushes: parts.flatMap(({ brushes }) => brushes),
	}));
}

/** The brushes used last, then the favourites that are not among them. */
export function yours(hand: Pick<BrushHand, "recent" | "liked">): AnyBrush[] {
	const { recent, liked } = hand;
	return [...recent, ...liked.filter((one) => !recent.some(({ id }) => id === one.id))];
}
/** Of those as many as there is room for: a third of it is the favourites', where there are so many beside those used last. */
export function yoursFirst(hand: Pick<BrushHand, "recent" | "liked">, room: number): AnyBrush[] {
	const all = yours(hand);
	const { length } = hand.recent;
	const beside = Math.min(all.length - length, Math.floor(room / 3));
	const used = all.slice(0, Math.min(length, room - beside));
	return [...used, ...all.slice(length, length + room - used.length)];
}

/** Where the library was: the set, and the part of it; "" for all of it. */
export interface Place {
	shelf: string;
	part: string;
}
/** The set that is shown: the one it was, else the one `brush` is in. */
export function shelfAt(shelves: readonly Shelf[], { shelf, part }: Place, brush: string) {
	const at =
		shelves.find(({ name }) => name === shelf) ??
		shelves.find(({ brushes }) => brushes.some(({ id }) => id === brush)) ??
		shelves[0];
	return { at, part: at.parts.find(({ name }) => name === part) ?? null };
}

/** The sets down the side of the brushes, in rows over them, or one line that opens. */
export type Laid = "side" | "rows" | "line";
/** So much of the panel the brushes have at the least before the sets fold, in pixels: two rows of them and a bit. */
const LEAST = 200;
/** As wide as this there is room for the sets at the side, in pixels. */
export const SIDE_FROM = 420;

/**
 * How the sets are laid out in a panel `wide`, with `room` pixels under what is
 * always there: `count` of them, each a row `row` high, and `rows` high in all
 * where they are laid beside each other.
 */
export function laidOut(at: {
	wide: number;
	room: number;
	count: number;
	row: number;
	rows: number;
}): Laid {
	if (at.wide >= SIDE_FROM && at.room >= at.count * at.row) return "side";
	return at.room - at.rows >= LEAST ? "rows" : "line";
}
