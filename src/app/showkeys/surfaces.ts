/**
 * The places Show Keys can speak of. Each, while it is mounted, offers where
 * it is on the page and what its gestures are now; nothing is asked of any of
 * them while the setting is off.
 */

import type { Ask, Gesture, Hand } from "./gestures.js";

export interface KeySurface {
	/** What the pointer is over when it is over this. */
	element: () => Element | null;
	/** What works there now, the most useful first. */
	gestures: (ask: Ask) => readonly Gesture[];
	/** The pointer has hold of something here that a key changes. */
	doing?: () => boolean;
	/** Its first gestures are said while nothing is held either: a mode that is used now and then, or a pen, which has no wheel. */
	stays?: (hand: Hand) => boolean;
	/**
	 * Work the page is about, which speaks while the pointer is elsewhere: the
	 * canvas in front. DataModel is not, and speaks only under the pointer.
	 */
	main: boolean;
	/** Heard when what works may have changed by something other than a key or a press. */
	subscribe?: (changed: () => void) => () => void;
}

const offered = new Set<KeySurface>();
const listeners = new Set<() => void>();

/** Offers a surface until the returned function takes it back. */
export function offerKeySurface(surface: KeySurface): () => void {
	offered.add(surface);
	for (const l of listeners) l();
	return () => {
		offered.delete(surface);
		for (const l of listeners) l();
	};
}

export function onKeySurfaces(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export const keySurfaces = (): readonly KeySurface[] => [...offered];

/** The surface `target` is in, the innermost of them. */
export function surfaceAt(target: Element | null): KeySurface | null {
	let best: KeySurface | null = null;
	for (const s of offered) {
		const el = s.element();
		if (!el || !target || !el.contains(target)) continue;
		const than = best?.element();
		if (!than || than.contains(el)) best = s;
	}
	return best;
}

/** The page's own work: the canvas on screen, whichever has the most room. */
export function mainSurface(): KeySurface | null {
	let best: KeySurface | null = null;
	let most = 0;
	for (const s of offered) {
		const el = s.main ? s.element() : null;
		if (!el || el.closest("[inert]")) continue;
		const r = el.getBoundingClientRect();
		const shown = typeof el.checkVisibility === "function" ? el.checkVisibility() : true;
		if (shown && r.width * r.height > most) {
			most = r.width * r.height;
			best = s;
		}
	}
	return best;
}
