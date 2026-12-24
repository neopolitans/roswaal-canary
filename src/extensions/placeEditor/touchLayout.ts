/**
 * The touch controls' arrangement, between Settings and the 3D view: what is
 * saved in this browser, whether it is being changed now, and whether a view
 * is there to change it on. Small, for Settings has it without the view.
 */

import { type Arrangements, readArrangements } from "./app/viewport/touchPlace.js";

const KEY = "roswaal.view.touch";

export interface TouchLayoutState {
	saved: Arrangements;
	/** The view is in its arranging mode. */
	arranging: boolean;
	/** The 3D view's touch controls: on screen, put away by the view, or no view open. */
	controls: "shown" | "away" | "none";
}

let state: TouchLayoutState | null = null;
const heard = new Set<() => void>();

function set(patch: Partial<TouchLayoutState>): void {
	state = { ...touchLayout(), ...patch };
	for (const hear of heard) hear();
}

export function touchLayout(): TouchLayoutState {
	if (!state) {
		let text: string | null = null;
		try {
			text = localStorage.getItem(KEY);
		} catch {
			// Storage that refuses: the default.
		}
		state = { saved: readArrangements(text), arranging: false, controls: "none" };
	}
	return state;
}

export function onTouchLayout(hear: () => void): () => void {
	heard.add(hear);
	return () => heard.delete(hear);
}

/** Keeps `saved` and leaves the arranging mode. With neither shape arranged, nothing is stored. */
export function saveArrangements(saved: Arrangements): void {
	set({ saved, arranging: false });
	try {
		if (saved.upright || saved.sideways) localStorage.setItem(KEY, JSON.stringify(saved));
		else localStorage.removeItem(KEY);
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

export function setArranging(arranging: boolean): void {
	if (touchLayout().arranging !== arranging) set({ arranging });
}

export function setTouchControls(controls: TouchLayoutState["controls"]): void {
	if (touchLayout().controls !== controls) set({ controls });
}
