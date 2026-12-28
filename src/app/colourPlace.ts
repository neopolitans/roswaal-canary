/**
 * Where the colour picker stands: beside the panel its colour is in, under or
 * over it, over the row of tools it was opened from, or as a sheet. All of it is here, so a panel laid out another way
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
	const panel = anchor.closest(PANELS)?.getBoundingClientRect() ?? columnOf(anchor) ?? own;
	return { left: panel.left, right: panel.right, top: own.top, bottom: own.bottom };
}
const PANELS =
	".card, .drawer, .place-properties, .seq-card, .shapes-card, .shapes-drawer, .shapes-hand";

/** A column of tools over the 3D view, and the ball and the columns that stand at that side with it: none is covered. */
function columnOf(anchor: HTMLElement): Pick<Box, "left" | "right"> | null {
	const column = anchor.closest(STAND);
	if (!column) return null;
	const all = [...document.querySelectorAll(STAND)].map((one) => one.getBoundingClientRect());
	return alongside(column.getBoundingClientRect(), all);
}
const STAND = ".vp-col, .vp-view--ball";
/** Two that are no further apart are beside each other: nothing goes between them. */
const NEXT = 24;

/** From the first to the last of what stands with `own`, one beside the other. */
export function alongside(
	own: Pick<Box, "left" | "right">,
	all: readonly Pick<Box, "left" | "right">[],
): Pick<Box, "left" | "right"> {
	let { left, right } = own;
	for (let more = true; more; ) {
		const next = all.filter(
			(one) =>
				one.right > one.left &&
				one.left < right + NEXT &&
				one.right > left - NEXT &&
				(one.left < left || one.right > right),
		);
		more = next.length > 0;
		left = Math.min(left, ...next.map((one) => one.left));
		right = Math.max(right, ...next.map((one) => one.right));
	}
	return { left, right };
}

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

/** What is drawn in the view, for the picker to stand beside and not on: the mode's to say, while it is there. */
let drawnNow: () => Box | null = () => null;
export function keepClearOf(drawn: () => Box | null): () => void {
	drawnNow = drawn;
	return () => {
		if (drawnNow === drawn) drawnNow = () => null;
	};
}

/**
 * Opened from the row at the foot of the view: over the row, as near to what
 * was pressed as it can be without lying on what is drawn. Nowhere clear, it
 * is at the side with more room. `room`: how far it may go to the left and the
 * right. Null where there is no room over the row.
 */
export function placeOverRow(
	{ row, chip, drawn, room }: { row: Box; chip: Box; drawn: Box | null; room: [number, number] },
	{ width, height }: Size,
): { left: number; top: number } | null {
	const top = row.top - GAP - height;
	if (top < MARGIN) return null;
	const least = room[0] + MARGIN;
	const most = Math.max(least, room[1] - MARGIN - width);
	const near = Math.min(most, Math.max(least, (chip.left + chip.right - width) / 2));
	if (!drawn || top >= drawn.bottom || top + height <= drawn.top) return { left: near, top };
	const before = drawn.left - CLEAR - width;
	const after = drawn.right + CLEAR;
	const clear = [near, before, after]
		.filter((x) => x >= least && x <= most && (x <= before || x >= after))
		.sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
	const roomier = drawn.left - least > room[1] - drawn.right ? least : most;
	return { left: clear[0] ?? roomier, top };
}
/** How far it stays off what is drawn. */
const CLEAR = 16;

/** What lies along the foot of the view. */
const ROWS = ".vp-row, .vp-shelf";
/** The least height the picker is of use at, over a row: its page scrolls. */
const LEAST = 380;
/** How tall the picker may be for what opened it: from the row up, or the window. */
export const heightFor = (anchor: HTMLElement | null | undefined, view: Size): number => {
	const tall = footFor(anchor, view) - MARGIN * 2;
	// Over a row it stops under the bar at the top, where that leaves enough of it.
	const roof = anchor?.closest(ROWS) ? (ballNow()?.top ?? 0) - MARGIN : 0;
	return roof > 0 && tall - roof >= LEAST ? tall - roof : tall;
};
/** The view's ball with all that is under it, which hangs from the bar at the top; null for none. */
function ballNow(): DOMRect | null {
	const box = document.querySelector(".vp-view--ball")?.getBoundingClientRect();
	return box && box.width > 0 ? box : null;
}
/** `room` across, but for the ball where the picker would reach as high as that. */
export function roomBeside(
	room: [number, number],
	ball: Box | null,
	top: number,
	width: number,
): [number, number] {
	if (!ball || ball.bottom <= top) return room;
	const [from, to] = room;
	return ball.left + ball.right < width
		? [Math.max(from, ball.right), to]
		: [from, Math.min(to, ball.left)];
}
/** How far down it may go: a mode's row and bar are not covered from the row, nor from a panel over it. */
function footFor(anchor: HTMLElement | null | undefined, view: Size): number {
	const row =
		anchor?.closest(ROWS) ??
		(anchor?.closest(".mode-panel") ? document.querySelector(`.vp-dock :is(${ROWS})`) : null);
	const box = row?.getBoundingClientRect();
	const foot = box && box.height > 0 ? Math.floor(box.top) : 0;
	return foot >= LEAST ? foot : view.height;
}

/** Where the picker goes for what opened it; null for a sheet. */
export function placeFrom(
	anchor: HTMLElement,
	picker: Size,
	view: Size,
): { left: number; top: number } | null {
	const row = anchor.closest(ROWS)?.getBoundingClientRect();
	if (row) {
		const room: [number, number] = [0, view.width];
		for (const dock of document.querySelectorAll(".workspace > .dock")) {
			const { left, right, width } = dock.getBoundingClientRect();
			if (width === 0) continue;
			if (left + right < view.width) room[0] = Math.max(room[0], right);
			else room[1] = Math.min(room[1], left);
		}
		const chip = anchor.getBoundingClientRect();
		const clear = roomBeside(room, ballNow(), row.top - GAP - picker.height, view.width);
		const over = placeOverRow({ row, chip, drawn: drawnNow(), room: clear }, picker);
		if (over) return over;
	}
	const { width } = view;
	return placeBeside(besideFrom(anchor), picker, { width, height: footFor(anchor, view) });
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
