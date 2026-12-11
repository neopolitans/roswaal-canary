/**
 * Add to selection, for a finger: what Shift and Ctrl do with a mouse. On, a
 * tap on a node or a comment adds it to the selection or takes it out, and a
 * marquee adds what it takes in, rather than starting again.
 *
 * A toggle, not a button held down: a finger holding it while another draws
 * the marquee would be two fingers, which the canvas reads as a pinch. On
 * the touch bar (`TouchBar.tsx`); read by `Canvas.tsx` as it reads Shift, at
 * the moment of the tap. The author asked for it to pick several nodes on an
 * iPad for Convert to Code Block and Convert to Expression (11 Dec 2026).
 */

import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();

export const selectAdding = {
	get: (): boolean => on,
	set(next: boolean): void {
		if (next === on) return;
		on = next;
		for (const listener of listeners) listener();
	},
	subscribe(listener: () => void): () => void {
		listeners.add(listener);
		return () => listeners.delete(listener);
	},
};

export function useSelectAdding(): boolean {
	return useSyncExternalStore(selectAdding.subscribe, selectAdding.get, selectAdding.get);
}
