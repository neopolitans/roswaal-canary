/**
 * What a hand and a pen say of a line, and what is worked out of places and
 * ways in the world. Pure, so it is tested without a page.
 */

import type { PathStyle, Vec } from "../../../../core/flow/recipe.js";
import { REST_TIME } from "../../../../core/flow/tidy/rest.js";

export type V3 = readonly number[];
export const add = (a: V3, b: V3, k = 1): Vec => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
export const sub = (a: V3, b: V3): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scaled = (a: V3, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): Vec => scaled(a, 1 / (length(a) || 1));
export const between = (v: number, least: number, most: number): number =>
	Math.min(most, Math.max(least, v));

/** What one hand has of its own, a pen's or a finger's: Settings' Pencil Settings. */
export interface HandChoice {
	/** Pressed harder, wider. */
	press: boolean;
	/** -1 for a light hand to 1 for a heavy one. */
	soft: number;
	/** A sketch's line begun with the pen at rest starts as hard as that was pressed when it left, and not as it first touched. */
	firmStart: boolean;
	/** How much it counts that it is laid down, 0 for nothing to 2: its pieces lift, and a pencil shades. */
	lean: number;
	/** How much of the paper a pencil's line leaves to be seen, 0 to 1. */
	grain: number;
	/** How far what it draws comes after it: a level of `core/sketches/steady.ts`. */
	steady: number;
	/** How near the end of a line in a note another begins to go on from it, in pixels: 0 for never, or `JOIN.least` to `JOIN.most`. */
	join: number;
}
export const JOIN = { least: 4, most: 64 };
export const HAND: HandChoice = {
	press: true,
	soft: 0,
	firmStart: false,
	lean: 1,
	grain: 0.5,
	steady: 0,
	join: 16,
};

/** What of a pen is used, kept in this browser. */
export interface PenChoice extends HandChoice {
	/** Kept still at the end of a line, it makes the shape clean; and for how long, in seconds: one of `REST_TIMES`. */
	hold: boolean;
	wait: number;
	/** What is shown under it before it draws, and under a mouse. */
	before: BeforeShown;
}
/** Nothing, how wide it would draw, or that and a little of what. */
export const BEFORE = ["off", "size", "brush"] as const;
export type BeforeShown = (typeof BEFORE)[number];
export const PEN: PenChoice = {
	...HAND,
	hold: true,
	wait: REST_TIME,
	before: "brush",
};

/** A pen's pressure, for a hand as light or as heavy as `soft` says. */
export const pressureShaped = (pressure: number, { soft }: PenChoice): number =>
	soft ? pressure ** (2.4 ** soft) : pressure;

/** The part of a pointer event a sample is read from. */
export type PenEvent = Pick<PointerEvent, "pointerType" | "pressure" | "tiltX" | "tiltY"> & {
	altitudeAngle?: number;
};

/**
 * How far a pen leans, 0 to 1: nothing until it is some way off upright, as a
 * hand holds it. One that reports no lean, or upright all the time, is 0.
 */
export function lean(e: PenEvent, pen: PenChoice): number {
	if (e.pointerType !== "pen" || !pen.lean) return 0;
	const flat = !(e.tiltX || e.tiltY);
	const tilted = Math.min(1.2, (Math.hypot(e.tiltX || 0, e.tiltY || 0) * Math.PI) / 180);
	const told = e.altitudeAngle;
	// A pen with neither says 0 for all three, which as an altitude is one lying down.
	const off =
		typeof told === "number" && Number.isFinite(told) && !(flat && told === 0)
			? Math.PI / 2 - told
			: tilted;
	return between((off / 1.1 - 0.35) * pen.lean, 0, 1);
}

/** How near its start, in pixels, a line ends to be closed; and how far it must have gone. */
const CLOSES = 28;
const WENT = 60;

/** Whether a line ends on its own start, as the hand saw it: its places on the page. */
export function closes(raw: readonly { x: number; y: number }[]): boolean {
	if (raw.length < 9) return false;
	const [from, to] = [raw[0], raw[raw.length - 1]];
	let far = 0;
	for (const { x, y } of raw) far = Math.max(far, Math.hypot(x - from.x, y - from.y));
	return far > WENT && Math.hypot(to.x - from.x, to.y - from.y) < Math.min(CLOSES, far * 0.3);
}

/**
 * `raw` without what lies within a few pixels of either end: where a hand
 * comes down and where it lets go it dwells, and hooks.
 */
export function unhooked<Q extends { x: number; y: number }>(raw: readonly Q[]): readonly Q[] {
	const last = raw.length - 1;
	if (last < 2) return raw;
	const off = (i: number, end: number) => Math.hypot(raw[i].x - raw[end].x, raw[i].y - raw[end].y);
	let a = 1;
	let b = last - 1;
	while (a < b && off(a, 0) < HOOK.down) a++;
	while (b > a && off(b, last) < HOOK.up) b--;
	return [raw[0], ...raw.slice(a, b + 1), raw[last]];
}
const HOOK = { down: 4, up: 7 };

/** How wide a line of it is where it is widest, all its strands beside each other. */
export const acrossOf = (s: PathStyle): number => (s.locks > 1 ? s.spread : 0) + widest(s);

/** The widest a style's pieces are, studs. */
export const widest = (s: PathStyle): number =>
	s.curves?.width ? Math.max(...s.curves.width.map((q) => q.v)) : Math.max(s.w0, s.w1, s.w2);

/** And the thickest. */
export const thickest = (s: PathStyle): number =>
	s.curves?.thick
		? Math.max(...s.curves.thick.map((q) => q.v))
		: Math.max(s.thick, s.thick0 ?? 0, s.thick2 ?? 0);

/** How far off what it lies on the middle of a path is: flat pieces lie on it, a rope beside it. */
export function lieOff(s: PathStyle): number {
	if ((s.strands ?? 1) < 2) {
		if (s.shape === "fin") return 0.05;
		if (s.shape === "plate" || s.shape === "scale") return s.thick / 2 + 0.03;
	}
	return widest(s) / 2;
}

/** The points of a loop from the one before its first to the one after it again: a laid line may begin a little either side of that. */
export const roundTo = <Q>(pts: readonly Q[]): Q[] => [
	pts[pts.length - 1],
	...pts,
	...pts.slice(0, 2),
];

/** Where a ray from `eye` along `dir` meets the plane through `at` that faces `normal`; null where it does not. */
export function onPlane(eye: V3, dir: V3, at: V3, normal: V3): Vec | null {
	const k = dot(dir, normal);
	if (Math.abs(k) < 1e-4 * length(dir)) return null;
	const t = dot(sub(at, eye), normal) / k;
	return t > 0 ? add(eye, dir, t) : null;
}
