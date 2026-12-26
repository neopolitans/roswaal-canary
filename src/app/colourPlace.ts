/**
 * Where the colour picker stands: beside the panel its colour is in, under or
 * over it, or as a sheet. All of it is here, so a panel laid out another way
 * is a change to `PANELS` and no more.
 */

import { useEffect, useState } from "react";

export interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}
export interface Size {
	width: number;
	height: number;
}
const GAP = 8;
export const MARGIN = 8;

/**
 * What the picker stands beside: the row it was opened from, as wide as the
 * panel the row is in, so that it covers neither.
 */
export function besideFrom(anchor: HTMLElement): Box {
	const own = anchor.getBoundingClientRect();
	const panel = anchor.closest(PANELS)?.getBoundingClientRect() ?? own;
	return { left: panel.left, right: panel.right, top: own.top, bottom: own.bottom };
}
const PANELS =
	".card, .drawer, .place-properties, .seq-card, .shapes-card, .shapes-drawer, .shapes-hand";

/** A place along the window, moved to where all of the picker is in it. */
const held = (n: number, size: number, room: number): number =>
	Math.min(Math.max(MARGIN, n), Math.max(MARGIN, room - size - MARGIN));
export const heldIn = (at: { left: number; top: number }, picker: Size, view: Size) => ({
	left: held(at.left, picker.width, view.width),
	top: held(at.top, picker.height, view.height),
});

/**
 * Where the picker stands: beside what opened it, on the side with more room,
 * its top level with it; under it or over it where neither side has room; and
 * always inside the window. Null with no room beside, under or over: it would
 * lie on what it belongs to, and is a sheet instead.
 */
export function placeBeside(
	of: Box,
	picker: Size,
	view: Size,
): { left: number; top: number } | null {
	const roomLeft = of.left - GAP - MARGIN;
	const roomRight = view.width - of.right - GAP - MARGIN;
	const top = held(of.top - 12, picker.height, view.height);
	if (Math.max(roomLeft, roomRight) >= picker.width)
		return {
			left: roomLeft > roomRight ? of.left - GAP - picker.width : of.right + GAP,
			top,
		};
	const left = held(of.left, picker.width, view.width);
	const under = of.bottom + GAP;
	if (under + picker.height <= view.height - MARGIN) return { left, top: under };
	const over = of.top - GAP - picker.height;
	return over >= MARGIN ? { left, top: over } : null;
}

/** A window with no room for a card beside anything: a phone, either way up. */
export const SMALL = "(max-width: 699px), (max-height: 479px)";

/** How much of the window is seen above an on-screen keyboard, and how much that covers. */
const look = (): Size & { foot: number } => {
	const seen = typeof window === "undefined" ? null : window.visualViewport;
	const [width, height] =
		typeof window === "undefined" ? [0, 0] : [window.innerWidth, window.innerHeight];
	// Pinched in, the smaller part seen is not a keyboard's doing.
	const foot = seen && seen.scale < 1.05 ? Math.max(0, height - seen.height - seen.offsetTop) : 0;
	return { width, height: height - foot, foot };
};

export function useSeen(): Size & { foot: number } {
	const [seen, setSeen] = useState(look);
	useEffect(() => {
		const again = () =>
			setSeen((was) => {
				const now = look();
				return was.width === now.width && was.height === now.height ? was : now;
			});
		window.addEventListener("resize", again);
		window.visualViewport?.addEventListener("resize", again);
		window.visualViewport?.addEventListener("scroll", again);
		return () => {
			window.removeEventListener("resize", again);
			window.visualViewport?.removeEventListener("resize", again);
			window.visualViewport?.removeEventListener("scroll", again);
		};
	}, []);
	return seen;
}
