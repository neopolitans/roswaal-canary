/**
 * How large the 3D view's ball of axes is, between Settings and the view: kept
 * in this browser, and 1 for as large as it always was with a mouse. Small,
 * for Settings has it without the view.
 */

import { useSyncExternalStore } from "react";
import { MENU_TOUCH } from "../../app/menuRow.js";
import { useMedia } from "../../app/Popout.jsx";

const KEY = "roswaal.view.ball";
export const BALL = { min: 0.75, max: 2.5 } as const;
/**
 * Until it is chosen. Under a finger it has the size at which a fingertip
 * covers one of its ends and no other: looked at on tablets of 8 and of 11
 * inches, held both ways (2 Jan 2027).
 */
export const BALL_START = { mouse: 1, touch: 1.5 } as const;

/** What was kept, where that is a size it may have; null for none chosen. */
export function readBall(text: string | null): number | null {
	const v = text === null ? Number.NaN : Number.parseFloat(text);
	return v >= BALL.min && v <= BALL.max ? v : null;
}

let chosen: number | null | undefined;
const heard = new Set<() => void>();

function now(): number | null {
	if (chosen === undefined) {
		try {
			chosen = readBall(localStorage.getItem(KEY));
		} catch {
			// Storage that refuses: none was chosen.
			chosen = null;
		}
	}
	return chosen;
}

/** `to`: null for as it starts, by what points at it. */
export function setBall(to: number | null): void {
	chosen = to;
	try {
		if (to === null) localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, String(to));
	} catch {
		// It lasts as long as the page.
	}
	for (const hear of heard) hear();
}

const subscribe = (hear: () => void) => {
	heard.add(hear);
	return () => heard.delete(hear);
};

/** Its size, and whether that was chosen. */
export function useBall(): { size: number; chosen: boolean } {
	const own = useSyncExternalStore(subscribe, now, now);
	const touch = useMedia(MENU_TOUCH);
	return { size: own ?? BALL_START[touch ? "touch" : "mouse"], chosen: own !== null };
}
