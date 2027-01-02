/**
 * Puts the 3D view's bars, chips and cards in the room the panels leave
 * (`src/app/room.ts`): measured, and set as custom properties that theme.css
 * and shapes.css place them by. The bar and its row first, in the middle for
 * as long as that is clear; then the view's ball at the top right, the bars at
 * the sides under and beside it, and a mode's card beside those. Show Keys
 * comes last of all, and goes round every one of them.
 *
 * Where the bar has not the room, its tiles stand closer, then are glyphs
 * alone, as a finger's are; and where not even those fit, it is a small
 * screen's, with the rest in More. The row goes the same way by itself, and
 * last onto a second line.
 */

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { placeOf, travel } from "../../../app/motion.js";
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
/** A slider of a column: as long as it gets, long enough to be drawn at with a hand, and the least. */
const LONG = 170;
const LONG_ENOUGH = 100;
const LOW = 80;
const SHORT = 56;
/** How a column is drawn, the roomiest first: rooms.css, `data-fit`. */
const FITS = 5;
/** Between two boxes of a column, and two columns over each other: rooms.css. */
const BOXES = 8;
/** So wide a view, a shelf has its tools' names. */
const NAMED = 1560;
/** What the touch sticks have of the foot, where they stand over a bar. */
const STICKS = 204;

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

/** The panels, folded to a title or not, and those dragged out as windows. */
const CARDS = ".dock:not(.drawer) > .card";
const WINDOWS = ".float-layer > .card";
/** Each of the touch controls. */
const STICK = ".vp-touch :is(.vp-stick, .vp-rise)";

/** What is seen to go to its new place, each one surface: the bar and its row go together, chip by chip. */
const GOES = [
	".vp-col-in",
	".vp-dock--next > :is(.vp-bar, .vp-shelf)",
	".vp-dock--next > .vp-row > *",
	".mode-panel",
	".vp-view--ball > .vp-gizmo",
	".vp-view--ball > .vp-view-box",
	".vp-flat > .vp-chip",
	".vp-isolate-row > *",
].join(", ");

const px = (value: number) => `${Math.round(value)}px`;

/** Where each thing was put last, so that it stays; and whether it may, or goes along with the view. */
interface Kept {
	size: string;
	shift: number;
	stood: WeakMap<Element, Stood>;
	/** What a column was fitted to, and how it came out: see `fitted`. */
	fit: WeakMap<Element, { room: number; many: number; tall: number }>;
	/** What is at the thumb, as tall as it was at the most: with less in it for a while, nothing over it comes down. */
	thumb: number;
	/** And its sliders as long as they were at the least. */
	long: number;
	/** In so much room between the top and the stick. */
	high: number;
	least: WeakMap<Element, { many: number; tall: number }>;
}

/** The least the drafting tools stand off the foot: over Show Keys. */
const FOOT = 62;
/** They want so much between the touch sticks, or lie over those. */
const DRAFTS = 560;
/** And are so wide over them: three lines of them. */
const DRAFTS_OVER = 440;

/** Everything of a view in its place, once. */
class Placing {
	private readonly size: { w: number; h: number };
	private readonly cards: Box[];
	private readonly windows: Box[];
	/** The touch sticks, and Up and Down, where a room is drawn in round them: the tools give way to each. None on a phone. */
	private readonly sticks: Box[];
	/** The view is as large as it was: things may stay. In another size of it all go along. */
	private readonly same: boolean;
	private readonly writes: (() => void)[] = [];
	/** It is placed for the first time: it comes, and does not go there from anywhere. */
	private readonly fresh = new Set<Element>();
	private readonly first: boolean;

	constructor(
		private readonly view: HTMLElement,
		workspace: HTMLElement,
		private readonly kept: Kept,
	) {
		this.size = { w: view.clientWidth, h: view.clientHeight };
		const size = `${this.size.w} ${this.size.h}`;
		this.first = kept.size === "";
		this.same = kept.size === size;
		kept.size = size;
		// Where each is laid out, whatever it is on its way from.
		const { left, top } = view.getBoundingClientRect();
		const boxes = (which: string, within: Element = workspace) =>
			[...within.querySelectorAll<HTMLElement>(which)]
				.filter((el) => !el.closest(".motion-gone") && el.offsetWidth > 0)
				.map(placeOf)
				.map((at) => ({
					x: at.left - left,
					y: at.top - top,
					w: at.right - at.left,
					h: at.bottom - at.top,
				}));
		this.cards = boxes(CARDS);
		this.windows = boxes(WINDOWS);
		this.sticks = view.querySelector(".vp-room--touch") ? boxes(STICK, view) : [];
	}

	/**
	 * All that was found, written at once, and each seen to go to its place: past
	 * nothing, which is `travel`'s to know. In another size of the view they are
	 * there with it.
	 */
	done(): void {
		if (this.writes.length === 0) return;
		const going =
			this.same && !this.first
				? this.all(GOES)
						.filter((el) => !this.fresh.has(el.closest(".vp-col") ?? el) && el.offsetWidth > 0)
						.map((el) => ({ el, from: placeOf(el) }))
				: [];
		for (const write of this.writes) write();
		travel(going.map(({ el, from }) => ({ el, from, to: placeOf(el) })));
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
		const { cards, windows, sticks } = this;
		let room = gap([...cards, ...windows, ...sticks]);
		if (windows.length > 0 && (!room || room[1] - room[0] < LEAST))
			room = gap([...cards, ...sticks]);
		const [from, to] = room ?? [GAP, w - GAP];
		return [from, w - to];
	}

	/** The bar and its row, where they are to be `fitted`. Answers how wide the bar would be, and its room. */
	bar(dock: HTMLElement, fitted: boolean): { tiles: number; free: number; stands: Box[] } {
		const bar = dock.querySelector<HTMLElement>(":scope > :is(.vp-bar, .vp-shelf)");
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
			// The shelf has a name under each tool where there is the width for them all.
			dock.toggleAttribute("data-names", free >= NAMED);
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
		if (!kept.stood.has(el)) this.fresh.add(el);
		const was = this.same ? (kept.stood.get(el) ?? null) : null;
		let to = stand(size, [...cards, ...windows, ...beside], how, was);
		// A window over the view goes over it, rather than what is there being cut short.
		if (to.h < how.h && windows.length > 0) to = stand(size, [...cards, ...beside], how, was);
		this.set(el, { "--stand-off": px(to.off), "--stand-y": px(to.y), "--stand-h": px(to.h) });
		kept.stood.set(el, to);
		const x = how.side === "left" ? to.off : size.w - to.off - how.w;
		return { x, y: to.y, w: how.w, h: to.h };
	}

	/**
	 * As much of a column as there is room for: first its sliders give way, then
	 * the names under its tools, and last its boxes stand side by side
	 * (rooms.css, `data-fit`). Answers how tall it is then.
	 */
	private fitted(el: HTMLElement, room: number, longest = LONG, enough = LONG_ENOUGH): number {
		const inside = el.firstElementChild as HTMLElement;
		// Tried out it is laid out several times over, and this is asked at every
		// frame as the view turns: with the same room and the same in it, it stands.
		const many = el.getElementsByTagName("*").length;
		const was = this.kept.fit.get(el);
		if (was?.room === room && was.many === many && was.tall === inside.offsetHeight)
			return Math.min(was.tall, room);
		const long = (px: number) => el.style.setProperty("--long", `${Math.round(px)}px`);
		// Two sliders beside each other give way together.
		const tops = new Set(
			[...el.querySelectorAll<HTMLElement>(".vp-tall")].map((one) => one.offsetTop),
		);
		el.style.setProperty("--most", `${Math.max(0, Math.floor(room))}px`);
		for (let fit = 0; fit < FITS; fit++) {
			el.dataset.fit = `${fit}`;
			long(longest);
			const over = inside.offsetHeight - room;
			if (over <= 0) break;
			if (tops.size === 0) continue;
			const left = longest - Math.ceil(over / tops.size);
			long(Math.max(SHORT, left));
			if (left >= (fit < 2 ? enough : fit < 3 ? Math.min(enough, LOW) : SHORT)) break;
		}
		const tall = inside.offsetHeight;
		this.kept.fit.set(el, { room, many, tall });
		return Math.min(tall, room);
	}

	/** As high as there is room between `covers`, where a column so `wide` stands at `side`: the longest stretch. */
	private stretch(side: Side, wide: number, covers: readonly Box[]): [number, number] {
		const { size, top } = this;
		const [a, b] = side === "left" ? [0, GAP * 2 + wide] : [size.w - GAP * 2 - wide, size.w];
		const ends = [
			...covers.filter(({ x, w }) => x < b && x + w > a).sort((one, other) => one.y - other.y),
			{ y: size.h, h: 0 },
		];
		let best: [number, number] = [top, top];
		let from = top;
		for (const { y, h } of ends) {
			if (y - GAP - from > best[1] - best[0]) best = [from, y - GAP];
			from = Math.max(from, y + h + GAP);
		}
		return best;
	}

	/**
	 * The columns of a room with touch sticks. What is at the thumb is right over
	 * the stick, in every room; the rest is over that, from the top down.
	 */
	private overSticks(covers: readonly Box[], round: Box): Box[] {
		const { kept } = this;
		const columns = this.all(".vp-col");
		const [thumb] = columns.filter((el) => el.dataset.thumb !== undefined);
		const upper = columns.filter((el) => el !== thumb);
		const sideOf = (el: HTMLElement): Side =>
			el.classList.contains("vp-col--left") ? "left" : "right";
		const wide = Math.max(0, ...columns.map((el) => el.offsetWidth));
		const [from, to] = this.stretch(columns[0] ? sideOf(columns[0]) : "left", wide, covers);
		// The sticks went elsewhere, as they do on the way in from Build: other room, and nothing to keep to.
		if (kept.high !== to - from) Object.assign(kept, { high: to - from, thumb: 0, long: LONG });
		const place = (el: HTMLElement, tall: number, end: number, wish: number) => {
			const how = { side: sideOf(el), w: el.offsetWidth, h: tall, from, to: end, wish };
			return this.stand(el, how, [round]);
		};
		// The tools first, over the least that the thumb's can do with: the sliders have the rest.
		const least = thumb ? this.least(thumb) + BOXES : 0;
		const [over] = upper;
		let high = over ? this.fitted(over, to - from - least) + BOXES : 0;
		// A stick that somebody put half way up leaves too little over or under it: the tools stand beside both.
		const aside = over?.dataset.fit === `${FITS - 1}`;
		if (aside) high = 0;
		const bars: Box[] = [];
		if (thumb) {
			const tall = this.fitted(thumb, to - from - high, kept.long, LOW);
			// As long as they came out with the most beside them, whatever tool is in hand.
			if (thumb.querySelector(".vp-tall"))
				kept.long = Number.parseFloat(thumb.style.getPropertyValue("--long")) || kept.long;
			bars.push(place(thumb, tall, to, to - tall));
			kept.thumb = Math.min(Math.max(kept.thumb, tall), to - from - high);
		}
		if (over && aside) {
			const [top, end] = [this.top, this.size.h - GAP];
			const tall = this.fitted(over, end - top);
			const how = {
				side: sideOf(over),
				w: over.offsetWidth,
				h: tall,
				from: top,
				to: end,
				wish: top,
			};
			bars.push(this.stand(over, how, [round, ...covers, ...bars]));
		} else if (over) {
			const end = thumb ? to - kept.thumb - BOXES : to;
			const tall = high - BOXES;
			bars.push(place(over, tall, end, over.dataset.low === undefined ? from : end - tall));
		}
		return bars;
	}

	/** How low a column with sliders can be, its names kept: asked once for what is in it. */
	private least(el: HTMLElement): number {
		const many = el.getElementsByTagName("*").length;
		const was = this.kept.least.get(el);
		if (was?.many === many && this.same) return was.tall;
		el.dataset.fit = "0";
		el.style.setProperty("--long", `${LOW}px`);
		const tall = (el.firstElementChild as HTMLElement).offsetHeight;
		this.kept.least.set(el, { many, tall });
		this.kept.fit.delete(el);
		return tall;
	}

	/** Where the drafting tools lie, over what begins at `lowest`: between the sticks, or where that is too narrow over them, beside the columns. */
	private draftTools(lowest: number, columns: readonly Box[]): Record<string, string> {
		const { size, sticks } = this;
		const over = Math.min(...sticks.map(({ y }) => y));
		const between = middleOf(across(size.w, sticks, over, size.h), size.w, DRAFTS);
		const fits = between !== null && between[1] - between[0] >= DRAFTS;
		const beside = middleOf(across(size.w, columns, over - GAP * 2, over), size.w, LEAST);
		const [from, to] = (fits ? between : beside) ?? [GAP, size.w - GAP];
		return {
			"--draft-foot": px(size.h - (fits ? lowest : Math.min(lowest, over)) + GAP),
			"--draft-mid": px((from + to) / 2),
			"--draft-most": px(fits ? to - from : Math.min(DRAFTS_OVER, to - from)),
		};
	}

	/** The ball, the columns at the sides, a mode's cards beside them, and what hangs at the top. */
	sides(foot: readonly Box[]): void {
		const { size, top } = this;
		const clear = (side: Side, w: number, h: number, covers: readonly Box[]) =>
			stand(size, covers, { side, w, h, from: top, to: top + h, wish: top }).off;
		// The ball first, as nothing takes its place: at the edge, or beside a panel there.
		const [ball] = this.all(".vp-view");
		const [w, h] = [ball?.offsetWidth ?? 0, ball?.offsetHeight ?? 0];
		const by: Side = ball?.classList.contains("vp-view--left") ? "left" : "right";
		const off = clear(by, w, h, this.cards);
		const round: Box = { x: by === "left" ? off : size.w - off - w, y: top, w, h };
		const bars: Box[] = [];
		const sticks = this.all(".vp-touch").some((el) => el.offsetHeight > 0);
		const over =
			this.sticks.length > 0 ? size.h - Math.min(...this.sticks.map(({ y }) => y)) + GAP : STICKS;
		if (this.all(".vp-room--touch").length > 0)
			bars.push(...this.overSticks([...this.sticks, ...foot], round));
		else
			for (const el of this.all(".vp-col")) {
				const side: Side = el.classList.contains("vp-col--left") ? "left" : "right";
				const to = size.h - (sticks ? over : GAP);
				const tall = this.fitted(el, to - top);
				const wish = el.dataset.middle === undefined ? top : (size.h - tall) / 2;
				const how = { side, w: el.offsetWidth, h: tall, from: top, to, wish };
				bars.push(this.stand(el, how, [...foot, round, ...bars]));
			}
		const open = this.all(".mode-panel.shapes-drawer").map((el) => {
			// As tall as it may ever be: another tab of it is no other place.
			// Clear of the bar, and of the touch sticks.
			const at = this.sticks.length > 0 ? foot : foot.slice(0, 1);
			const under = Math.min(
				size.h,
				...at.map(({ y }) => y),
				sticks ? size.h - over + GAP : size.h,
			);
			const h = Math.max(120, under - top - GAP);
			this.set(el, { "--panel-most": px(h) });
			const side: Side = el.classList.contains("mode-panel--left") ? "left" : "right";
			const how = { side, w: el.offsetWidth, h, from: top, to: top + h, wish: top };
			return this.stand(el, how, [...bars, round]);
		});
		// What is laid over the foot stands on what is there already: the drafting tools (rooms.css).
		const lowest = Math.min(size.h, ...foot.map(({ y }) => y));
		const touched = this.sticks.length > 0;
		for (const tray of this.all(".draft-tray")) tray.toggleAttribute("data-between", touched);
		if (touched) this.set(this.view, this.draftTools(lowest, bars));
		else this.set(this.view, { "--draft-foot": px(Math.max(FOOT, size.h - lowest + GAP)) });
		const left = clear("left", 44, 44, [...this.cards, ...open]);
		// The plane that is drawn on is said at the top, beside the ball or a card that is open.
		const flat = clear("right", 200, 44, [...this.cards, ...open, ...bars, round]);
		this.set(this.view, {
			"--clear-left": px(left),
			"--ball-off": px(off),
			"--clear-right": px(by === "right" ? off : clear("right", 44, 44, [...this.cards, ...bars])),
			"--flat-right": px(flat),
		});
		// What is isolated has its bar there, between a panel and the ball.
		const [alone] = this.all(".vp-isolate");
		const row = alone?.querySelector(".vp-isolate-row");
		if (!alone || !row) return;
		const beyond = off + w + GAP;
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
		for (const name of [
			"--clear-left",
			"--clear-right",
			"--ball-off",
			"--flat-right",
			"--draft-foot",
		])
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
	const kept = useRef<Kept>({
		...{ size: "", shift: 0, thumb: 0, long: LONG, high: 0 },
		...{ stood: new WeakMap(), fit: new WeakMap(), least: new WeakMap() },
	});
	const settle = useRef<() => void>(() => undefined);
	const watched = useRef<Watching | null>(null);
	useLayoutEffect(() => {
		const el = dock.current;
		const view = el?.offsetParent;
		if (!el || !(view instanceof HTMLElement)) return;
		// A second view is all there is of its window: no panels stand over it but its own.
		const workspace = el.closest<HTMLElement>(".workspace") ?? view;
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
