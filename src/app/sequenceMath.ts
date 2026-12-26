/**
 * The sums the gradient and curve editors run on, apart from anything drawn:
 * a value between two keypoints, a keypoint added, moved, deleted, and the
 * whole turned round, spread out or made flat.
 *
 * Every change here gives keypoints Roblox takes (`sequenceRules.ts`): 2 to
 * 20 of them, the ends at 0 and 1, in order of time. A keypoint a change
 * does not name is handed on as it came, to the last digit: only what is
 * moved is rounded.
 */

import type { ColorKeypoint, NumberKeypoint } from "../core/rbx/dom.js";
import { LEAST_KEYS, MOST_KEYS } from "../core/rbx/sequenceRules.js";

export type Key = NumberKeypoint | ColorKeypoint;

/** Keypoints after a change, and which of them the change was to. */
export interface Changed<K extends Key> {
	keys: K[];
	at: number;
}

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** `n` to `decimals` places, never -0. */
export function rounded(n: number, decimals: number): number {
	const r = Number(n.toFixed(clamp(decimals, 0, 20)));
	return r === 0 ? 0 : r;
}

/** The two keypoints round time `t`, and how far it is from the first to the second. */
function around<K extends Key>(keys: readonly K[], t: number): { a: K; b: K; k: number } {
	const first = keys[0];
	if (t <= first[0]) return { a: first, b: first, k: 0 };
	for (let i = 1; i < keys.length; i++) {
		const b = keys[i];
		if (t > b[0]) continue;
		const a = keys[i - 1];
		const span = b[0] - a[0];
		return { a, b, k: span > 0 ? (t - a[0]) / span : 1 };
	}
	const last = keys[keys.length - 1];
	return { a: last, b: last, k: 0 };
}

/** The sequence at time `t`: every number but the time in straight lines, colours in RGB. */
export function keyAt<K extends Key>(keys: readonly K[], t: number): K {
	const { a, b, k } = around(keys, t);
	return a.map((n, i) => (i === 0 ? t : n + (b[i] - n) * k)) as K;
}

/** Whether a keypoint is one of the two ends, which stay at 0 and 1. */
export const isEnd = (keys: readonly Key[], i: number): boolean => i === 0 || i === keys.length - 1;

/** `key` put among `rest` by its time, always between the ends: after one it ties with. */
function put<K extends Key>(rest: readonly K[], key: K): Changed<K> {
	let at = 1;
	while (at < rest.length - 1 && rest[at][0] <= key[0]) at++;
	return { keys: [...rest.slice(0, at), key, ...rest.slice(at)], at };
}

/** `key` added; null where there are 20 already. */
export function added<K extends Key>(keys: readonly K[], key: K): Changed<K> | null {
	return keys.length >= MOST_KEYS ? null : put(keys, key);
}

/** One added in the widest gap beside keypoint `beside`, on the line there; null with 20 already. */
export function addedBeside<K extends Key>(keys: readonly K[], beside: number): Changed<K> | null {
	const gap = (i: number) => (keys[i] && keys[i + 1] ? keys[i + 1][0] - keys[i][0] : -1);
	let from = gap(beside) >= gap(beside - 1) ? beside : beside - 1;
	// No room by it, two at one time: the widest gap there is.
	if (gap(from) <= 0) for (let i = 0; i < keys.length - 1; i++) if (gap(i) > gap(from)) from = i;
	const t = rounded((keys[from][0] + keys[from + 1][0]) / 2, 4);
	return added(keys, keyAt(keys, t));
}

/**
 * Keypoint `i` as `key`. One in the middle goes where its time puts it, past
 * its neighbours if need be; an end keeps its time.
 */
export function moved<K extends Key>(keys: readonly K[], i: number, key: K): Changed<K> {
	if (isEnd(keys, i)) {
		const held = [keys[i][0], ...key.slice(1)] as K;
		return { keys: keys.map((k, j) => (j === i ? held : k)), at: i };
	}
	const t = clamp(key[0], 0, 1);
	const timed = [t, ...key.slice(1)] as K;
	// Still between its neighbours: left where it is, so two at one time do not swap.
	if (t >= keys[i - 1][0] && t <= keys[i + 1][0])
		return { keys: keys.map((k, j) => (j === i ? timed : k)), at: i };
	return put(
		keys.filter((_, j) => j !== i),
		timed,
	);
}

/** Keypoint `i` gone; null for an end, which stays. */
export function removed<K extends Key>(keys: readonly K[], i: number): Changed<K> | null {
	if (isEnd(keys, i) || keys.length <= LEAST_KEYS) return null;
	const next = keys.filter((_, j) => j !== i);
	// The one that took its place is picked next; the last in the middle gives way to the one before.
	return { keys: next, at: i < next.length - 1 ? i : i - 1 };
}

/** Back to front: each time as far from 1 as it was from 0. */
export function reversed<K extends Key>(keys: readonly K[]): K[] {
	return [...keys].reverse().map((k) => [1 - k[0], ...k.slice(1)] as K);
}

/** The same keypoints, as far apart as each other. */
export function spread<K extends Key>(keys: readonly K[]): K[] {
	const last = keys.length - 1;
	return keys.map((k, i) => [i / last, ...k.slice(1)] as K);
}

/** One value the whole way: keypoint `i`'s, envelope and all. */
export function flat(keys: readonly NumberKeypoint[], i: number): NumberKeypoint[] {
	const [, value, envelope] = keys[i];
	return [
		[0, value, envelope],
		[1, value, envelope],
	];
}

/** Whether two are the same keypoints, number for number. */
export const sameKeys = (a: readonly Key[], b: readonly Key[]): boolean =>
	a.length === b.length && a.every((k, i) => k.every((n, j) => n === b[i][j]));

/**
 * The keypoint nearest `x` and within `reach` of it, by where each is in
 * pixels; undefined with none. Of several at one place, the one picked keeps
 * the press, so a drag takes hold of what is highlighted.
 */
export function nearest(
	places: readonly { x: number; y: number }[],
	to: { x: number; y: number },
	reach: number,
	picked: number,
): number | undefined {
	const far = places.map((p) => Math.hypot(p.x - to.x, p.y - to.y));
	const least = Math.min(...far);
	if (least > reach) return undefined;
	// Within half a pixel is the same place; the last of them is drawn on top.
	if (far[picked] <= least + 0.5) return picked;
	return far.reduce((best, d, i) => (d <= least + 0.5 ? i : best), 0);
}

/** What `i` shares its place with, for a second tap there to go to the next. */
export function nextAtSamePlace(places: readonly { x: number; y: number }[], i: number): number {
	const at = places[i];
	const here = places.flatMap((p, j) => (Math.hypot(p.x - at.x, p.y - at.y) <= 2 ? [j] : []));
	return here[(here.indexOf(i) + 1) % here.length];
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

/** A keypoint's colour as three whole numbers from 0 to 255, for the picker. */
export const rgbOfKey = (key: readonly number[]): [number, number, number] => {
	const c = (n: number) => clamp(Math.round(n * 255), 0, 255);
	return [c(key[1]), c(key[2]), c(key[3])];
};

/**
 * The gradient as CSS: straight lines between the stops in RGB, which is how
 * the engine blends them. Two stops at one time are a hard edge.
 */
export function gradientCss(keys: readonly ColorKeypoint[], direction = "to right"): string {
	const stops = keys.map(([t, r, g, b]) => {
		const c = [r, g, b].map((n) => +(clamp(n, 0, 1) * 255).toFixed(2)).join(" ");
		return `rgb(${c}) ${+(t * 100).toFixed(3)}%`;
	});
	return `linear-gradient(${direction}, ${stops.join(", ")})`;
}

// ---------------------------------------------------------------------------
// Curves
// ---------------------------------------------------------------------------

/** What a curve's value, with its envelope either way, is held to: none past an end left out. */
export interface CurveLimits {
	min?: number;
	max?: number;
}

/** The most envelope a value can have and stay inside the limits. */
export function mostEnvelope(value: number, limits: CurveLimits): number {
	const below = limits.min === undefined ? Number.POSITIVE_INFINITY : value - limits.min;
	const above = limits.max === undefined ? Number.POSITIVE_INFINITY : limits.max - value;
	return Math.max(0, Math.min(below, above));
}

/** A value inside the limits. */
export const limited = (value: number, limits: CurveLimits): number =>
	clamp(value, limits.min ?? Number.NEGATIVE_INFINITY, limits.max ?? Number.POSITIVE_INFINITY);

/**
 * `key` with the value `v`, as near as the limits let it, and as much of its
 * envelope as fits there. Not moved, it is not mended: a value past the
 * limits, or its envelope, stays as it came.
 */
export function valued(key: NumberKeypoint, v: number, limits: CurveLimits): NumberKeypoint {
	if (v === key[1]) return [...key];
	const next = limited(v, limits);
	return [key[0], next, Math.min(key[2], mostEnvelope(next, limits))];
}

/** The next round number from `n` up: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10 and their tens. */
export function roundUp(n: number): number {
	if (!(n > 0)) return 0;
	const ten = 10 ** Math.floor(Math.log10(n));
	const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * ten >= n * (1 - 1e-9)) ?? 10;
	return Number((step * ten).toPrecision(3));
}

/**
 * The values the graph shows for `keys`: the limits where there are two,
 * else round numbers with room to drag into past the curve and its envelope.
 */
export function fittedRange(
	keys: readonly NumberKeypoint[],
	limits: CurveLimits,
): [number, number] {
	// An envelope past a limit runs off the graph; a value past one is still in sight.
	const reach = (k: NumberKeypoint, limit: number | undefined) => (limit === undefined ? k[2] : 0);
	const low = Math.min(...keys.map((k) => k[1] - reach(k, limits.min)));
	const high = Math.max(...keys.map((k) => k[1] + reach(k, limits.max)));
	if (limits.min !== undefined && limits.max !== undefined)
		return [
			low < limits.min ? -roundUp(-low) : limits.min,
			high > limits.max ? roundUp(high) : limits.max,
		];
	const top = high > 0 ? roundUp(high * 1.25) : 0;
	const bottom = low < 0 ? -roundUp(-low * 1.25) : 0;
	if (top === 0 && bottom === 0) return limits.min === 0 ? [0, 1] : [-1, 1];
	return [bottom, top];
}

/** Decimals a dragged value is kept to: a step finer than a pixel of the graph. */
export function decimalsFor(range: readonly [number, number]): number {
	const span = Math.abs(range[1] - range[0]);
	return span > 0 ? clamp(3 - Math.ceil(Math.log10(span) - 1e-9), 0, 9) : 3;
}

/** A number as a field shows it: 4 decimals, or 4 digits where that would hide it. */
export function shortNumber(n: number): string {
	if (n !== 0 && Math.abs(n) < 0.001) return String(Number(n.toPrecision(4)));
	return String(rounded(n, 4));
}

/** What each sequence property is held to, by name: Transparency's 0 to 1, a size's 0 and up. */
const LIMITS: Readonly<Record<string, CurveLimits>> = {
	Transparency: { min: 0, max: 1 },
	Size: { min: 0 },
	WidthScale: { min: 0 },
};

export function curveLimits(property: string): CurveLimits {
	return Object.hasOwn(LIMITS, property) ? LIMITS[property] : {};
}
