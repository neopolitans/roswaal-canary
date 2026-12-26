/**
 * A slider field's drag, worked out apart from the page so it can be tested:
 * how far a pointer's move takes the value, what Shift and Ctrl do, how a
 * finger dragged away from the row grows finer, and when a run of key presses
 * is one change.
 *
 * The field's full width covers the whole range. Shift makes a mouse drag ten
 * times finer and Ctrl holds it to round steps. A finger has neither, so it
 * is the distance from the row that refines it: nothing within 24 px, then
 * half as fast for every 72 px further, down to a sixteenth. The value moves
 * by each move times the speed then, so pressing or letting go of a key, or
 * moving the finger nearer, changes how fast it moves and never where it is.
 */

import {
	dragLimits,
	nudgeStep,
	restDecimals,
	restValue,
	type SliderRange,
	slidBy,
	snapStep,
} from "./sliderRange.js";

/** How far a finger may stray from the row before a drag grows finer. */
export const NEAR = 24;
/** How much further each halving of the speed takes. */
export const HALVING = 72;
/** The finest a finger's drag goes. */
export const FINEST = 1 / 16;
/** How far a pointer moves before a press is a drag: a finger wobbles more than a mouse. */
export const SLOP_FINGER = 8;
export const SLOP_MOUSE = 3;
/** Key presses on one field this close together are one change to undo. */
export const BURST_MS = 1200;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** `v` to `d` decimals, as a number. */
export function roundTo(v: number, d: number): number {
	const f = 10 ** d;
	return Math.round(v * f) / f;
}

/** A finger's speed `distance` px above or below the row it started on. */
export function fingerSpeed(distance: number): number {
	const d = Math.abs(distance);
	return d <= NEAR ? 1 : Math.max(FINEST, 0.5 ** ((d - NEAR) / HALVING));
}

/** Decimals shown at `speed`: one more at half speed, two more at an eighth. */
export function decimalsAt(
	range: SliderRange,
	speed: number,
	whole = false,
	at = range.min,
): number {
	if (whole) return 0;
	return restDecimals(range, at) + (speed <= 0.125 ? 2 : speed <= 0.5 ? 1 : 0);
}

/** "3.7× finer" for the readout, or nothing at full speed. */
export function fineWords(speed: number): string {
	return speed >= 0.995 ? "" : `${(1 / speed).toFixed(1).replace(/\.0$/, "")}× finer`;
}

/**
 * What a pointer that has moved (`dx`, `dy`) since it went down is doing: too
 * little yet to say, scrubbing, or, for a finger that set off more up or down
 * than sideways, scrolling the panel, which the field then leaves alone.
 */
export function gestureOf(dx: number, dy: number, finger: boolean): "wait" | "scrub" | "scroll" {
	if (Math.hypot(dx, dy) < (finger ? SLOP_FINGER : SLOP_MOUSE)) return "wait";
	return finger && Math.abs(dy) > Math.abs(dx) ? "scroll" : "scrub";
}

/**
 * Whether a finger's touch-move on a pressed slider field is refused to the
 * page: once it scrubs, and before that while it heads more sideways than up
 * or down. iPadOS Safari can start a scroll of the panel under a move it is
 * not refused, whatever the field's `touch-action`, and cancels the pointer
 * when it does: the drag ended there and the value went back. A move up or down is
 * left to scroll, as `gestureOf` leaves it.
 */
export function refusesTouchMove(dx: number, dy: number, scrubbing: boolean): boolean {
	return scrubbing || (dx !== 0 && Math.abs(dx) >= Math.abs(dy));
}

/** A drag under way: the value it started from, the one it has reached unrounded, and its ends. */
export interface Scrub {
	start: number;
	raw: number;
	lo: number;
	hi: number;
	/** The field's width, or its height standing up, which the whole range spans. */
	width: number;
	/** A finger or a pen, or any pointer in the touch layout: refined by distance, not keys. */
	finger: boolean;
	/** The middle of the row, or of a field that stands, which a finger's distance is measured from. */
	trackY: number;
	/** A whole-number property. */
	whole: boolean;
}

export function startScrub(
	range: SliderRange,
	start: number,
	field: { width: number; trackY: number },
	finger: boolean,
	whole = false,
): Scrub {
	const { lo, hi } = dragLimits(range, start);
	return {
		start,
		raw: start,
		lo,
		hi,
		width: Math.max(1, field.width),
		finger,
		trackY: field.trackY,
		whole,
	};
}

export interface ScrubStep {
	/** The unrounded value, which the next move carries on from. */
	raw: number;
	/** The value as shown and written. */
	value: number;
	decimals: number;
	speed: number;
	/** A word for the field while a key changes the drag: "fine" with Shift, "snap 0.1" with Ctrl. */
	mode: string;
}

/**
 * The drag after a move of `dx` px along the field, the pointer at `y` across
 * it, with Shift or Ctrl (or Cmd) held. Ctrl rounds what is shown and written, not `raw`, so
 * letting it go carries on from where the pointer is rather than the step.
 */
export function scrubStep(
	s: Scrub,
	range: SliderRange,
	move: { dx: number; y: number; shift: boolean; ctrl: boolean },
): ScrubStep {
	const speed = s.finger ? fingerSpeed(move.y - s.trackY) : move.shift ? 0.1 : 1;
	const raw = clamp(slidBy(range, s.raw, (move.dx * speed) / s.width), s.lo, s.hi);
	if (!s.finger && move.ctrl) {
		const snap = s.whole ? Math.max(1, snapStep(range, raw)) : snapStep(range, raw);
		const decimals = Math.max(0, -Math.floor(Math.log10(snap) + 1e-9));
		const value = clamp(roundTo(Math.round(raw / snap) * snap, decimals), s.lo, s.hi);
		return { raw, value, decimals, speed, mode: `snap ${snap}` };
	}
	const decimals = decimalsAt(range, speed, s.whole, raw);
	const rest = speed > 0.5 && range.times ? restValue(range, raw) : roundTo(raw, decimals);
	const value = clamp(s.whole ? Math.round(raw) : rest, s.lo, s.hi);
	return { raw, value, decimals, speed, mode: !s.finger && move.shift ? "fine" : "" };
}

/** A value moved by `by` from `from`, as an arrow key does: held to the drag's ends. */
export function nudged(range: SliderRange, from: number, by: number, whole = false): number {
	const { lo, hi } = dragLimits(range, from);
	const to = whole
		? Math.round(from + Math.sign(by) * Math.max(1, Math.abs(by)))
		: roundTo(from + by, restDecimals(range) + 2);
	return clamp(to, lo, hi);
}

/**
 * What a key does to a slider with the focus, its value at `from`: moves it
 * by so much, types over it, or nothing. The arrows nudge by the last decimal
 * shown, a tenth of that with Shift; Page Up and Page Down by a round step;
 * Home and End go to the range's ends; Enter and F2 type.
 */
export function keyAction(
	key: string,
	shift: boolean,
	range: SliderRange,
	from: number,
): { by: number } | "type" | null {
	const nudge = nudgeStep(range, from) * (shift ? 0.1 : 1);
	switch (key) {
		case "ArrowRight":
		case "ArrowUp":
			return { by: nudge };
		case "ArrowLeft":
		case "ArrowDown":
			return { by: -nudge };
		case "PageUp":
			return { by: snapStep(range, from) };
		case "PageDown":
			return { by: -snapStep(range, from) };
		case "Home":
			return { by: range.min - from };
		case "End":
			return { by: range.max - from };
		case "Enter":
		case "F2":
			return "type";
		default:
			return null;
	}
}

/** A value at rest, to as few decimals as it needs, as the rest of Properties shows numbers. */
export function restText(range: SliderRange, v: number): string {
	if (!Number.isFinite(v)) return String(v);
	const most = restDecimals(range) + 2;
	// A Float32's tail is not a digit anyone typed.
	const plain = Number(v.toPrecision(7));
	for (let d = 0; d <= most; d++)
		if (Math.abs(roundTo(plain, d) - plain) < 1e-9) return String(roundTo(plain, d));
	return String(roundTo(plain, most));
}

/**
 * Where the readout goes in a panel running from `top` to `bottom`: at its
 * top, or its foot when the finger is up there and would cover it.
 */
export function readoutTop(
	panel: { top: number; bottom: number },
	fingerY: number,
	height: number,
): number {
	const top = fingerY < panel.top + height + 60 ? panel.bottom - height - 10 : panel.top + 8;
	return Math.max(4, top);
}

/**
 * Where the readout goes for a field in no panel: over it, or beside one that
 * stands, on the side of it with the room. Its left is its middle.
 */
export function readoutBy(
	field: { left: number; right: number; top: number; bottom: number },
	size: { width: number; height: number },
	up: boolean,
	room: number,
): { left: number; top: number } {
	const middle = (field.left + field.right) / 2;
	const half = size.width / 2;
	if (up) {
		const left = middle < room / 2 ? field.right + 16 + half : field.left - 16 - half;
		return { left, top: Math.max(4, (field.top + field.bottom - size.height) / 2) };
	}
	return {
		left: Math.min(room - half - 4, Math.max(half + 4, middle)),
		top: Math.max(4, field.top - size.height - 14),
	};
}

/** The last key press written on a field: which, when, and the version of the place it left. */
export interface Press {
	key: string;
	at: number;
	stamp: string;
}

/**
 * Whether a key press on `key` at `at`, written against the place at `stamp`,
 * carries on the run `last` started: the same field, soon enough after, and
 * nothing else written in between.
 */
export function joinsBurst(last: Press | null, key: string, at: number, stamp: string): boolean {
	return carriesOn(last, key, at) && last?.stamp === stamp;
}

/**
 * Whether a key press on `key` at `at` is one to take for carrying on the
 * press before it, before either is written: the same field, soon enough
 * after. What `joinsBurst` then asks of the place is not known yet.
 */
export function carriesOn(
	last: Pick<Press, "key" | "at"> | null,
	key: string,
	at: number,
): boolean {
	return last !== null && last.key === key && at - last.at < BURST_MS;
}
