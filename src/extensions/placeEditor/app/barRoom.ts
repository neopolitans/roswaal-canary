/**
 * Puts the 3D view's bars, chips and cards in the room the panels leave
 * (`src/app/room.ts`): measured, and set as custom properties that theme.css
 * and shapes.css place them by. The bar and its row first, in the middle for
 * as long as that is clear; then the bars at the sides, a mode's card beside
 * those, and the View chip beside that card. Show Keys comes last of all, and
 * goes round every one of them.
 *
 * Where the bar has not the room, its tiles stand closer, then are glyphs
 * alone, as a finger's are; and where not even those fit, it is a small
 * screen's, with the rest in More. The row goes the same way by itself, and
 * last onto a second line.
 */

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import {
	across,
	type Box,
	GAP,
	middleOf,
	onRoomChanged,
	type Side,
	type Standing,
	type Stood,
	stand,
	underHand,
} from "../../../app/room.js";

/** How each is drawn, the roomiest first: `data-room` and `data-row` on the dock, for theme.css. */
const ROOMS = ["full", "snug", "glyphs"] as const;

/** Less than this is no room for the bar: a window over the view is let over it rather than that. */
const LEAST = 360;
/** The bar stays where it was for so few pixels. */
const STAYS = 12;

/**
 * How far from the middle of `view` something so `wide` stands, to be clear
 * of what is at its sides: `left` and `right` are how much of each is taken.
 * With no room for it at all, in the middle of what there is.
 */
export function barShift(wide: number, view: number, left: number, right: number, was = 0): number {
	const from = left + wide / 2 - view / 2;
	const to = view / 2 - right - wide / 2;
	if (from > to) return (from + to) / 2;
	const best = Math.min(to, Math.max(from, 0)) + 0;
	return was >= from && was <= to && Math.abs(was - best) < STAYS ? was : best;
}

/** How wide what is in the row is, side by side: in the middle of it, what is over does not scroll. */
function rowWidth(row: Element): number {
	const wide = [...row.children].map((one) => one.getBoundingClientRect().width).filter(Boolean);
	const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
	return Math.floor(wide.reduce((all, one) => all + one, 0) + gap * Math.max(0, wide.length - 1));
}

/** Where `el` is laid out in `root`, whatever it is moved by meanwhile. */
function boxIn(el: HTMLElement, root: HTMLElement): Box {
	let x = 0;
	let y = 0;
	let at: Element | null = el;
	while (at instanceof HTMLElement && at !== root) {
		x += at.offsetLeft;
		y += at.offsetTop;
		at = at.offsetParent;
		if (at instanceof HTMLElement && at !== root) {
			x += at.clientLeft;
			y += at.clientTop;
		}
	}
	return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The panels, folded to a title or not, and those dragged out as windows. */
const CARDS = ".dock:not(.drawer) > .card";
const WINDOWS = ".float-layer > .card";

const px = (value: number) => `${Math.round(value)}px`;

/** Where each thing was put last, so that it stays; and whether it may, or goes along with the view. */
interface Kept {
	size: string;
	shift: number;
	stood: WeakMap<Element, Stood>;
}

/** Everything of a view in its place, once. */
class Placing {
	private readonly size: { w: number; h: number };
	private readonly cards: Box[];
	private readonly windows: Box[];
	/** The view is as large as it was: things may stay. In another size of it all go along. */
	private readonly same: boolean;
	private readonly writes: (() => void)[] = [];

	constructor(
		private readonly view: HTMLElement,
		workspace: HTMLElement,
		private readonly kept: Kept,
	) {
		this.size = { w: view.clientWidth, h: view.clientHeight };
		const size = `${this.size.w} ${this.size.h}`;
		this.same = kept.size === size;
		kept.size = size;
		const from = boxIn(view, workspace);
		const boxes = (which: string) =>
			[...workspace.querySelectorAll<HTMLElement>(which)]
				.filter((el) => !el.closest(".motion-gone") && el.offsetWidth > 0)
				.map((el) => boxIn(el, workspace))
				.map((box) => ({ ...box, x: box.x - from.x, y: box.y - from.y }));
		this.cards = boxes(CARDS);
		this.windows = boxes(WINDOWS);
	}

	/**
	 * All that was found, written at once: a thing leaves here and is there, and
	 * is never seen to pass over what is between.
	 */
	done(): void {
		for (const write of this.writes) write();
	}

	private set(el: HTMLElement, vars: Record<string, string>): void {
		for (const [name, to] of Object.entries(vars))
			if (el.style.getPropertyValue(name) !== to)
				this.writes.push(() => el.style.setProperty(name, to));
	}

	private all(which: string): HTMLElement[] {
		return [...this.view.querySelectorAll<HTMLElement>(which)].filter(
			(el) => !el.closest(".motion-gone"),
		);
	}

	/** Under the app's top row, where all that hangs from it begins. */
	private get top(): number {
		return this.all(".vp-view")[0]?.offsetTop ?? 58;
	}

	/** The room across the view for the bar, whose top is at `top`: how much of each side is taken. */
	private beside(top: number): [left: number, right: number] {
		const { w, h } = this.size;
		const gap = (covers: Box[]) => middleOf(across(w, covers, top, h), w, LEAST);
		let room = gap([...this.cards, ...this.windows]);
		if (this.windows.length > 0 && (!room || room[1] - room[0] < LEAST)) room = gap(this.cards);
		const [from, to] = room ?? [GAP, w - GAP];
		return [from, w - to];
	}

	/** The bar and its row, where they are to be `fitted`. Answers how wide the bar would be, and its room. */
	bar(dock: HTMLElement, fitted: boolean): { tiles: number; free: number; stands: Box[] } {
		const bar = dock.querySelector<HTMLElement>(":scope > .vp-bar");
		const row = dock.querySelector<HTMLElement>(":scope > .vp-row");
		const { w } = this.size;
		let [left, right] = [0, 0];
		let free = w;
		let tiles = bar?.offsetWidth ?? 0;
		let chips = row ? rowWidth(row) : 0;
		// Again where the row, on its lines, has come to reach as high as something else.
		for (let pass = 0; fitted && pass < 2; pass++) {
			const top = dock.offsetTop + (row ?? bar ?? dock).offsetTop;
			const was = free;
			[left, right] = this.beside(top);
			free = Math.max(0, w - left - right);
			if (pass > 0 && free === was) break;
			dock.style.setProperty("--vp-free", px(free));
			for (const room of bar ? ROOMS : []) {
				dock.dataset.room = room;
				tiles = bar?.scrollWidth ?? 0;
				if (tiles <= free) break;
			}
			for (const room of row ? [...ROOMS, "lines"] : []) {
				dock.dataset.row = room;
				chips = row && room !== "lines" ? rowWidth(row) : free;
				if (chips <= free) break;
			}
		}
		const wide = Math.min(Math.max(tiles, chips), free);
		const { kept, same } = this;
		const shift = fitted ? barShift(wide, w, left, right, same ? kept.shift : undefined) : 0;
		if (fitted) this.set(dock, { "--vp-shift": px(shift) });
		kept.shift = shift;
		const box = (el: HTMLElement | null, across: number): Box[] => {
			if (!el) return [];
			const least = Math.min(across, free);
			const y = dock.offsetTop + el.offsetTop;
			return [{ x: w / 2 + shift - least / 2, y, w: least, h: el.offsetHeight }];
		};
		return { tiles, free, stands: [...box(bar, tiles), ...box(row, chips)] };
	}

	/** Stands `el` at a side, clear of the panels and of `beside`. */
	private stand(el: HTMLElement, how: Standing, beside: readonly Box[]): Box {
		const { size, cards, windows, kept } = this;
		const was = this.same ? (kept.stood.get(el) ?? null) : null;
		let to = stand(size, [...cards, ...windows, ...beside], how, was);
		// A window over the view goes over it, rather than what is there being cut short.
		if (to.h < how.h && windows.length > 0) to = stand(size, [...cards, ...beside], how, was);
		this.set(el, { "--stand-off": px(to.off), "--stand-y": px(to.y), "--stand-h": px(to.h) });
		kept.stood.set(el, to);
		const x = how.side === "left" ? to.off : size.w - to.off - how.w;
		return { x, y: to.y, w: how.w, h: to.h };
	}

	/** The bars at the sides, a mode's cards beside them, and what hangs at the top. */
	sides(beside: readonly Box[]): void {
		const { size, top } = this;
		const finger = this.all(".shapes-mode--finger").length > 0;
		const bars: Box[] = [];
		for (const el of this.all(".vp-side")) {
			const inside = el.querySelector(".vp-side-bar");
			if (!inside) continue;
			// All that is in it, however much of that it shows now, and its border.
			const h = inside.scrollHeight + 2;
			const from = top + 56;
			// A finger's stops above the sticks, which a phone held upright has higher.
			const foot = finger ? (size.w < 700 ? 262 : 204) : 76;
			const to = Math.max(from + 60, size.h - foot);
			const side: Side = el.classList.contains("vp-side--left") ? "left" : "right";
			const wish = finger ? from : Math.max(from, (from + to - h) / 2);
			bars.push(this.stand(el, { side, w: el.offsetWidth, h, from, to, wish }, beside));
		}
		const open = this.all(".mode-panel.shapes-drawer").map((el) => {
			// As tall as it may ever be: another tab of it is no other place.
			const h = Math.max(120, size.h - top - 128);
			const side: Side = el.classList.contains("mode-panel--left") ? "left" : "right";
			const how = { side, w: el.offsetWidth, h, from: top, to: top + h, wish: top };
			return this.stand(el, how, bars);
		});
		const w = 44;
		const chip = this.all(".vp-view-button")[0]?.offsetHeight ?? w;
		const clear = (side: Side) =>
			stand(size, [...this.cards, ...open], {
				...{ side, w, h: w, from: top, to: top + w, wish: top },
			}).off;
		const [left, right] = [clear("left"), clear("right")];
		this.set(this.view, { "--clear-left": px(left), "--clear-right": px(right) });
		// Under the View chip, what is kept of its card or all of it: off a bar or a card that begins there.
		const [card] = this.all(".vp-view-card");
		if (card && card.offsetHeight > 0) {
			const from = top + chip + 8;
			const how = { w: card.offsetWidth, h: card.offsetHeight, from, wish: from };
			const { off } = stand(size, [...this.cards, ...open, ...bars], {
				...{ ...how, side: "right", to: from + how.h },
			});
			this.set(this.view, { "--card-off": px(Math.max(0, off - right)) });
		}
		// What is isolated has its bar there, between a panel and the View chip.
		const [alone] = this.all(".vp-isolate");
		const row = alone?.querySelector(".vp-isolate-row");
		if (!alone || !row) return;
		const beyond = right + w + GAP;
		const free = Math.max(0, size.w - left - beyond);
		const shift = barShift(Math.min(rowWidth(row), free), size.w, left, beyond);
		this.set(alone, { "--top-free": px(free), "--top-shift": px(shift) });
	}
}

/** Hears of all that changes the room of one view: its size, its bar's, and each panel's there is. */
class Watching {
	private readonly seen = new Set<Element>();
	private readonly sizes: ResizeObserver | null;
	private readonly deaf: () => void;

	constructor(
		readonly dock: HTMLElement,
		private readonly view: HTMLElement,
		private readonly workspace: HTMLElement,
		run: () => void,
	) {
		this.sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(run);
		this.deaf = onRoomChanged(run);
	}

	/** Those there are now, each once: one seen again would be told of again. */
	look(): void {
		const { seen, sizes, workspace } = this;
		const now = [this.view, this.dock, ...workspace.querySelectorAll(`${CARDS}, ${WINDOWS}`)];
		for (const one of now) if (!seen.has(one)) sizes?.observe(one);
		for (const one of seen) if (!one.isConnected) sizes?.unobserve(one);
		seen.clear();
		for (const one of now) seen.add(one);
	}

	stop(): void {
		this.deaf();
		this.sizes?.disconnect();
		for (const name of ["--clear-left", "--clear-right", "--card-off"])
			this.view.style.removeProperty(name);
	}
}

/**
 * Keeps the bar in `dock`, and all else that stands in its view, in the room
 * there is. `fits`: the bar is drawn as there is room for it. Answers whether
 * there is too little for the whole of it, even as glyphs.
 */
export function useBarRoom(dock: RefObject<HTMLElement | null>, fits: boolean): boolean {
	const [few, setFew] = useState(false);
	/** How wide the whole bar was, the last time it did not fit. */
	const whole = useRef(0);
	const kept = useRef<Kept>({ size: "", shift: 0, stood: new WeakMap() });
	const settle = useRef<() => void>(() => undefined);
	const watched = useRef<Watching | null>(null);
	useLayoutEffect(() => {
		const el = dock.current;
		const view = el?.offsetParent;
		const workspace = el?.closest<HTMLElement>(".workspace");
		if (!el || !(view instanceof HTMLElement) || !workspace) return;
		settle.current = () => {
			// Hidden, it has no size; and nothing moves under a hand: once that is
			// let go of, this is asked again.
			if (view.clientWidth === 0 || (kept.current.size !== "" && underHand())) return;
			watched.current?.look();
			const placing = new Placing(view, workspace, kept.current);
			const { tiles, free, stands } = placing.bar(el, fits);
			placing.sides(stands);
			placing.done();
			if (!fits) return;
			if (!few && tiles > free) {
				whole.current = tiles;
				setFew(true);
			} else if (few && whole.current <= free) setFew(false);
		};
		if (watched.current?.dock !== el) {
			watched.current?.stop();
			watched.current = new Watching(el, view, workspace, () => settle.current());
		}
		settle.current();
		// Each time it is drawn: a tool put out changes the row.
	});
	useLayoutEffect(
		() => () => {
			watched.current?.stop();
			watched.current = null;
		},
		[],
	);
	return fits && few;
}
