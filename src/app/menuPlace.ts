/**
 * Where a menu goes, so that all of it is on screen.
 *
 * A menu opens one of two ways. A context menu opens with its corner at the
 * pointer; near the bottom of the window -- the last rows of the project tree,
 * Output's above all -- that puts its last entries below the edge,
 * and Delete is always last. So, as a native menu does, it opens on the other
 * side of the pointer when it does not fit. A dropdown hangs from the button
 * that opened it, below or above, lined up with one of its edges; it goes to
 * the other side of the button when there is no room, and slides along it to
 * stay inside the window.
 *
 * A submenu opens beside its row, on the right, or on the left where there is
 * no room; with room on neither side, a phone, it has no place beside and
 * takes the menu's own (`Menu.tsx`).
 *
 * The arithmetic is pure and tested on its own; the hook measures the menu
 * after it is laid out and before it is painted, so it never shows in the
 * wrong place first.
 */

import { type RefObject, useLayoutEffect, useState } from "react";

import { keyboardUp } from "./keyboardSettle.js";
import { LAYER } from "./layers.js";

export interface Point {
	x: number;
	y: number;
}

export interface Size {
	width: number;
	height: number;
}

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** A dropdown's button, and how the menu would like to hang from it. */
export interface ButtonAnchor {
	element: Element;
	/**
	 * Below the button unless said otherwise: above suits a button at the foot of
	 * something, and beside one in a column at a side, whose button stays in sight.
	 */
	side?: "below" | "above" | "beside";
	/** Which edges line up: `end` for a button at the right-hand end of a row. */
	align?: "start" | "end";
}

/** Where a menu is opened: at a point, or from a button. */
export type MenuAnchor = Point | ButtonAnchor;

/** Room kept between a menu and the window's edge. */
const MARGIN = 8;

/** The gap between a button and the menu hanging from it. */
const GAP = 4;

export function fitOnScreen(at: Point, size: Size, view: Size, margin = MARGIN): Point {
	const axis = (start: number, extent: number, room: number) => {
		if (start + extent <= room - margin) return start;
		// Flipped to the other side of the pointer, as a native menu does.
		// From a point past the edge, under the on-screen keyboard: up to the edge.
		if (start - extent >= margin) return Math.min(start, room - margin) - extent;
		// Neither side holds it: as near the pointer as keeps its far edge on
		// screen, and never past the near one.
		return Math.max(margin, room - margin - extent);
	};
	return { x: axis(at.x, size.width, view.width), y: axis(at.y, size.height, view.height) };
}

export function hangFrom(
	button: Box,
	size: Size,
	view: Size,
	{ side = "below", align = "start" }: Pick<ButtonAnchor, "side" | "align"> = {},
	margin = MARGIN,
): Point {
	const beside =
		side === "beside" &&
		besideRow(
			button,
			{ left: button.left - GAP * 2, right: button.right + GAP * 2 },
			size,
			view,
			margin,
		);
	if (beside) return beside;
	const below = button.bottom + GAP;
	const above = button.top - GAP - size.height;
	const fitsBelow = below + size.height <= view.height - margin;
	const fitsAbove = above >= margin;
	let y: number;
	if (side !== "above") y = fitsBelow || !fitsAbove ? below : above;
	else y = fitsAbove || !fitsBelow ? above : below;
	// Neither side holds it: inside the window, its top edge winning.
	y = Math.max(margin, Math.min(y, view.height - margin - size.height));

	const x = align === "start" ? button.left : button.right - size.width;
	return { x: Math.max(margin, Math.min(x, view.width - margin - size.width)), y };
}

/** A menu's border and padding: what puts a submenu's first entry level with its row. */
const INSET = 5;

/**
 * Where a submenu of `size` goes beside `row`, an entry of the menu whose box
 * is `menu`: level with the row, or as near as keeps all of it on screen.
 * Null with room on neither side.
 */
export function besideRow(
	row: Pick<Box, "top">,
	menu: Pick<Box, "left" | "right">,
	size: Size,
	view: Size,
	margin = MARGIN,
): Point | null {
	const left = menu.left - size.width;
	const x =
		menu.right + size.width <= view.width - margin ? menu.right : left >= margin ? left : null;
	if (x === null) return null;
	return { x, y: Math.max(margin, Math.min(row.top - INSET, view.height - margin - size.height)) };
}

/**
 * The layer of a menu opened from `element`: the menus' own, or the next one up
 * from the window the element is in. Settings and the dialogs lie over the
 * menus, so that one of theirs opened behind them, and its button seemed dead.
 */
export function menuLayer(
	element: Element | null,
	styleOf = (at: Element): CSSStyleDeclaration => getComputedStyle(at),
): number {
	// The outermost is what counts: all inside it is ordered within it.
	let window = 0;
	for (let at = element; at; at = at.parentElement) {
		const { position, zIndex } = styleOf(at);
		const layer = Number.parseInt(zIndex, 10);
		if (position !== "static" && !Number.isNaN(layer)) window = layer;
	}
	return window >= LAYER.menu ? window + 1 : LAYER.menu;
}

function isPoint(anchor: MenuAnchor): anchor is Point {
	return "x" in anchor;
}

/** How much of the window can be seen: down to the on-screen keyboard while it is up. */
export function seenHeight(
	whole: number,
	visible?: { height: number; offsetTop: number } | null,
): number {
	if (!visible || !keyboardUp(visible.height, whole)) return whole;
	return Math.min(whole, Math.round(visible.offsetTop + visible.height));
}

/** Where the menu goes before it has been measured: a first guess that the layout effect corrects. */
function roughly(anchor: MenuAnchor): Point {
	if (isPoint(anchor)) return anchor;
	const box = anchor.element.getBoundingClientRect();
	return { x: box.left, y: box.bottom + GAP };
}

/**
 * Where the menu in `ref` goes for `anchor`.
 *
 * Keyed by what the anchor says rather than by the object, so a caller may
 * write `at={{ x, y }}` inline without every render measuring again -- and a
 * second right-click at a new spot, a new menu, is measured afresh.
 */
export function usePlacement(ref: RefObject<HTMLElement | null>, anchor: MenuAnchor): Point {
	const key = isPoint(anchor)
		? `${anchor.x},${anchor.y}`
		: `${anchor.side ?? "below"},${anchor.align ?? "start"}`;
	const element = isPoint(anchor) ? null : anchor.element;
	const [placed, setPlaced] = useState<{ key: string; element: Element | null; at: Point } | null>(
		null,
	);
	// `anchor` is read through `key` and `element`, which are all it says; the
	// object itself is new on every render of an inline `at={{…}}`.
	// biome-ignore lint/correctness/useExhaustiveDependencies: anchor, by key and element
	useLayoutEffect(() => {
		const menu = ref.current;
		if (!menu) return;
		const place = () => {
			const view = {
				width: innerWidth,
				height: seenHeight(innerHeight, window.visualViewport),
			};
			// Shorter than the room above the keyboard, so its list scrolls instead.
			if (view.height < innerHeight) menu.style.maxHeight = `${view.height - MARGIN * 2}px`;
			else menu.style.removeProperty("max-height");
			const size = { width: menu.offsetWidth, height: menu.offsetHeight };
			const at = isPoint(anchor)
				? fitOnScreen(anchor, size, view)
				: hangFrom(anchor.element.getBoundingClientRect(), size, view, anchor);
			setPlaced((was) =>
				was?.key === key && was.element === element && was.at.x === at.x && was.at.y === at.y
					? was
					: { key, element, at },
			);
		};
		place();
		// The keyboard a field in the menu brings up. Some iPads send no resize
		// while it rises, so it is looked for every frame for a second too.
		const seen = window.visualViewport;
		let frame = 0;
		const rising = () => {
			cancelAnimationFrame(frame);
			const until = performance.now() + 1000;
			const step = () => {
				place();
				if (performance.now() < until) frame = requestAnimationFrame(step);
			};
			frame = requestAnimationFrame(step);
		};
		seen?.addEventListener("resize", place);
		seen?.addEventListener("scroll", place);
		menu.addEventListener("focusin", rising);
		if (menu.contains(document.activeElement)) rising();
		const letGo = () => {
			cancelAnimationFrame(frame);
			seen?.removeEventListener("resize", place);
			seen?.removeEventListener("scroll", place);
			menu.removeEventListener("focusin", rising);
		};
		// A menu opened at a point is placed again as its list grows or shrinks:
		// the palette, flipped above a wire dropped low in the window, came to
		// float well above the drop once a search had narrowed it to one entry.
		if (!isPoint(anchor) || typeof ResizeObserver === "undefined") return letGo;
		const watch = new ResizeObserver(place);
		watch.observe(menu);
		return () => {
			watch.disconnect();
			letGo();
		};
	}, [ref, key, element]);
	return placed?.key === key && placed.element === element ? placed.at : roughly(anchor);
}
