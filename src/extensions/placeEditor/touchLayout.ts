/**
 * The touch controls' arrangement, between Settings and the 3D view: what is
 * saved in this browser, whether it is being changed now, and whether a view
 * is there to change it on. Small, for Settings has it without the view.
 */

import { type Arrangements, readArrangements } from "./app/viewport/touchPlace.js";

const KEY = "roswaal.view.touch";

export interface TouchLayoutState {
	saved: Arrangements;
	/** What the arranging mode has come to, not saved yet; null out of the mode. */
	draft: Arrangements | null;
	/** A 3D view is open, with touch controls to arrange. */
	open: boolean;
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
		state = { saved: readArrangements(text), draft: null, open: false };
	}
	return state;
}

export function onTouchLayout(hear: () => void): () => void {
	heard.add(hear);
	return () => heard.delete(hear);
}

/** Keeps the draft and leaves the arranging mode. With all at the default, nothing is stored. */
export function saveArrangements(): void {
	const { draft: saved } = touchLayout();
	if (!saved) return;
	set({ saved, draft: null });
	try {
		if (saved.upright || saved.sideways || saved.rails)
			localStorage.setItem(KEY, JSON.stringify(saved));
		else localStorage.removeItem(KEY);
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

/** Into the arranging mode, from what is saved; or out of it, with nothing kept. */
export function setArranging(on: boolean): void {
	const { saved, draft } = touchLayout();
	if ((draft !== null) !== on) set({ draft: on ? saved : null });
}

/** Changes the draft, while there is one. */
export function draftArrangement(patch: Arrangements): void {
	const { draft } = touchLayout();
	if (draft) set({ draft: { ...draft, ...patch } });
}

export function setTouchOpen(open: boolean): void {
	if (touchLayout().open !== open) set({ open });
}
