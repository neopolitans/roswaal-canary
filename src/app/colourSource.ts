/**
 * Where the colour picker's dropper takes a colour from, and the colours a
 * place has already: the 3D view says so while there is one, and the picker
 * asks, each knowing only this.
 */

import { useSyncExternalStore } from "react";

import type { Rgb } from "./colourMath.js";

export interface ColourSource {
	/** Where the view is on the page. */
	box(): DOMRect;
	/** The colour of the part at a point of the page, and what the part is called; null where there is none. */
	at(x: number, y: number): { rgb: Rgb; of: string } | null;
	/** The place's own colours, the most used first. */
	used(most: number): Rgb[];
}

let current: ColourSource | null = null;
const listeners = new Set<() => void>();
const tell = () => {
	for (const listener of listeners) listener();
};

/** `source` is the one to ask, until the function answered is called. */
export function offerColours(source: ColourSource): () => void {
	current = source;
	tell();
	return () => {
		if (current !== source) return;
		current = null;
		tell();
	};
}

export const useColourSource = (): ColourSource | null =>
	useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		() => current,
		() => null,
	);
