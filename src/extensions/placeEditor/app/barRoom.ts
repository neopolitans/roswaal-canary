/**
 * The view's bar and the row over it, in the room between the panels: nothing
 * of either is ever under one. Where the bar has not the room, its tiles stand
 * closer, then are glyphs alone, as a finger's are; and where not even those
 * fit, it is a small screen's, with the rest in More. The row goes the same
 * way by itself, and last onto a second line. Both are in the middle of the
 * view for as long as that is clear of both sides.
 */

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** How each is drawn, the roomiest first: `data-room` and `data-row` on the dock, for theme.css. */
const ROOMS = ["full", "snug", "glyphs"] as const;

/** Between the bar and a panel, or the window's edge, in pixels. */
const GAP = 10;

/**
 * How far from the middle of `view` something so `wide` stands, to be clear
 * of the panels at its sides. With no room for it at all, in the middle of
 * what there is.
 */
export function barShift(wide: number, view: number, left: number, right: number): number {
	const from = left + wide / 2 - view / 2;
	const to = view / 2 - right - wide / 2;
	if (from > to) return (from + to) / 2;
	return Math.min(to, Math.max(from, 0)) + 0;
}

/** How much of a side a panel of `size` takes, with the gaps beside it. */
export const sideTaken = (size: number): number => (size > 0 ? size + GAP * 2 : GAP);

/** How wide what is in the row is, side by side: in the middle of it, what is over does not scroll. */
function rowWidth(row: Element): number {
	const wide = [...row.children].map((one) => one.getBoundingClientRect().width).filter(Boolean);
	const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
	return Math.floor(wide.reduce((all, one) => all + one, 0) + gap * Math.max(0, wide.length - 1));
}

/** Keeps the dock in its room. Whether there is too little for the whole bar, even as glyphs. */
export function useBarRoom(dock: RefObject<HTMLElement | null>, on: boolean): boolean {
	const [few, setFew] = useState(false);
	/** How wide the whole bar was, the last time it did not fit. */
	const whole = useRef(0);
	useLayoutEffect(() => {
		const el = dock.current;
		const view = el?.offsetParent;
		const workspace = el?.closest<HTMLElement>(".workspace");
		if (!el || !view || !workspace || !on) return;
		const settle = () => {
			const panels = getComputedStyle(workspace);
			const side = (name: string) =>
				sideTaken(Number.parseFloat(panels.getPropertyValue(name)) || 0);
			const [left, right] = [side("--left-w"), side("--right-w")];
			const width = view.clientWidth;
			const free = Math.max(0, width - left - right);
			el.style.setProperty("--vp-free", `${free}px`);
			const bar = el.querySelector(":scope > .vp-bar");
			let tiles = 0;
			for (const room of bar ? ROOMS : []) {
				el.dataset.room = room;
				tiles = bar?.scrollWidth ?? 0;
				if (tiles <= free) break;
			}
			const row = el.querySelector(":scope > .vp-row");
			let chips = 0;
			for (const room of row ? [...ROOMS, "lines"] : []) {
				el.dataset.row = room;
				chips = row && room !== "lines" ? rowWidth(row) : free;
				if (chips <= free) break;
			}
			if (!few && tiles > free) {
				whole.current = tiles;
				setFew(true);
			} else if (few && whole.current <= free) setFew(false);
			const wide = Math.min(Math.max(tiles, chips), free);
			el.style.setProperty("--vp-shift", `${barShift(wide, width, left, right)}px`);
		};
		settle();
		if (typeof ResizeObserver === "undefined") return;
		const sized = new ResizeObserver(settle);
		sized.observe(view);
		// The panels' widths are on the workspace, as it lays them out.
		const laid = new MutationObserver(settle);
		laid.observe(workspace, { attributes: true, attributeFilter: ["style", "class"] });
		return () => {
			sized.disconnect();
			laid.disconnect();
		};
		// Each time it is drawn: a tool put out changes the row.
	});
	return on && few;
}
