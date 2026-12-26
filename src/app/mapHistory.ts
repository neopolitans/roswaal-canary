/** A node map's undo and redo: the maps before this one, and those undone. */

import type { NodeMap } from "../core/nodemap.js";

const LIMIT = 50;

export interface MapHistory {
	readonly past: readonly NodeMap[];
	/** Undone, the last one undone at the end; a change lets go of them. */
	readonly undone: readonly NodeMap[];
}

export const NO_HISTORY: MapHistory = { past: [], undone: [] };

/** After a change to `was`. */
export const changed = ({ past }: MapHistory, was: NodeMap): MapHistory => ({
	past: [...past.slice(1 - LIMIT), was],
	undone: [],
});

/** One step back or forward from `now`: the map to show, or null with none. */
export function step(
	{ past, undone }: MapHistory,
	now: NodeMap,
	way: "undo" | "redo",
): { history: MapHistory; map: NodeMap } | null {
	const from = way === "undo" ? past : undone;
	const map = from[from.length - 1];
	if (!map) return null;
	const rest = from.slice(0, -1);
	return {
		map,
		history:
			way === "undo"
				? { past: rest, undone: [...undone, now] }
				: { past: [...past, now], undone: rest },
	};
}
