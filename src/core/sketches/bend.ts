/**
 * A line of a sketch changed by a few of its points. A hand's line has
 * hundreds, too many to take hold of: those it is changed by are its ends, its
 * corners, and as few more as say how it goes (`keysOf`). As one is pulled,
 * what is between it and the next each side goes along, less and less, so that
 * a hand's line stays a hand's line and nothing beyond those two stirs.
 *
 * Places are `POINT` numbers each, as a line has them, in the world or on a
 * paper: nothing here asks which.
 */

import { finePoints, POINT, thinned } from "./line.js";
import { keptLine, SKETCH_MOST, type SketchLine } from "./sketch.js";
import { between, type V3 } from "./ways.js";

/** A line as it is while it is changed: its places close together, and which of them it is changed by, in order. */
export interface Bendable {
	readonly q: Float64Array;
	readonly keys: readonly number[];
	/** It ends where it begins: its first and its last are one. */
	readonly shut: boolean;
	/** The places of those a hand has put there. */
	readonly put?: readonly number[];
}

/** A line is cut into so many stretches at least, for it to bend smoothly. */
const CUTS = 160;
/** The most points it is changed by to begin with, and how far off the straight between two of them it may go, as a share of how large it is. */
const KEYS = { most: 10, off: 0.08 };
/** Places left out as it is kept are no further off it than this share of its width. */
const OFF = 0.02;
/** The line turns more than this at a corner, as a cosine, looked at over this share of its length each side. */
const CORNER = { turn: Math.cos((48 * Math.PI) / 180), over: 0.015 };
/** A point put this near to one that was found, as a share of the way between those beside it, takes its place: pulled between two so near, the line would only have a spike. */
const REPLACES = 0.36;

const countOf = (q: ArrayLike<number>): number => Math.floor(q.length / POINT);
const at = (q: ArrayLike<number>, i: number): V3 => [
	q[i * POINT],
	q[i * POINT + 1],
	q[i * POINT + 2],
];
const gap = (a: V3, b: V3): number => {
	const [x, y, z] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
	return Math.sqrt(x * x + y * y + z * z);
};
/** Where a place of it is. */
export const placeAt = at;

/** How far along it each place is. */
function alongOf(q: ArrayLike<number>): Float64Array {
	const out = new Float64Array(countOf(q));
	for (let i = 1; i < out.length; i++) out[i] = out[i - 1] + gap(at(q, i), at(q, i - 1));
	return out;
}
/** How large it is, from corner to corner of the box round it. */
function sizeOf(q: ArrayLike<number>): number {
	const [low, high] = [
		[1e12, 1e12, 1e12],
		[-1e12, -1e12, -1e12],
	];
	for (let i = 0; i < countOf(q); i++)
		for (let k = 0; k < 3; k++) {
			low[k] = Math.min(low[k], q[i * POINT + k]);
			high[k] = Math.max(high[k], q[i * POINT + k]);
		}
	return Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
}

/** How far `p` is from the straight between two places. */
function offWay(p: V3, a: V3, b: V3): number {
	const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
	const long = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-18;
	const t = between((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / long, 0, 1);
	return Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
}

/**
 * How sharply it turns at the place `i`, as a cosine, looked at over the same
 * way each side; its two ends are looked at together where it is shut.
 */
function turnAt(q: ArrayLike<number>, along: Float64Array, i: number, seam: boolean): number {
	const last = along.length - 1;
	const reach = along[last] * CORNER.over;
	let [a, b] = seam ? [last, 0] : [i, i];
	const [from, to] = [along[a], along[b]];
	while (a > 0 && from - along[a] < reach) a--;
	while (b < last && along[b] - to < reach) b++;
	const [p, u, v] = [at(q, i), at(q, a), at(q, b)];
	const size = gap(p, u) * gap(v, p);
	let turn = 0;
	for (let k = 0; k < 3; k++) turn += (p[k] - u[k]) * (v[k] - p[k]);
	return size > 1e-12 ? turn / size : 1;
}
/** Its corners, the sharpest first: none beside a sharper one. */
function cornersOf(q: ArrayLike<number>, along: Float64Array): number[] {
	const last = along.length - 1;
	const reach = along[last] * CORNER.over;
	const sharp: { i: number; turn: number }[] = [];
	for (let i = 1; i < last; i++) {
		// So near an end there is not enough of it to say.
		if (along[i] < reach || along[last] - along[i] < reach) continue;
		const turn = turnAt(q, along, i, false);
		if (turn < CORNER.turn) sharp.push({ i, turn });
	}
	const out: number[] = [];
	for (const { i } of sharp.sort((a, b) => a.turn - b.turn))
		if (out.every((j) => Math.abs(along[i] - along[j]) > reach * 2)) out.push(i);
	return out;
}

/** The few it is changed by: its ends, its corners, and then always the furthest off the line through those there are, till none is far. */
function keysOf(q: ArrayLike<number>, along: Float64Array): number[] {
	const last = countOf(q) - 1;
	const corners = cornersOf(q, along).slice(0, KEYS.most - 2);
	const keys = [0, ...corners, last].sort((a, b) => a - b);
	const most = sizeOf(q) * KEYS.off;
	while (keys.length < KEYS.most) {
		let [worst, best, next] = [most, -1, 0];
		for (let k = 1; k < keys.length; k++) {
			const [a, b] = [at(q, keys[k - 1]), at(q, keys[k])];
			for (let i = keys[k - 1] + 1; i < keys[k]; i++) {
				const off = offWay(at(q, i), a, b);
				if (off > worst) [worst, best, next] = [off, i, k];
			}
		}
		if (best < 0) break;
		keys.splice(next, 0, best);
	}
	return keys;
}

/** `line` to be changed. Its own places are all among those there are now, so that it goes as it went. */
export function bendable(line: SketchLine): Bendable {
	let own = made.get(line);
	if (!own) {
		own = madeOf(line);
		made.set(line, own);
	}
	return own;
}
const made = new WeakMap<SketchLine, Bendable>();
function madeOf({ points, wide }: SketchLine): Bendable {
	const long = alongOf(points).at(-1) ?? 0;
	const fine = finePoints(points, wide, Math.max(long / CUTS, 1e-6));
	const q = countOf(fine) > 1 ? fine : points;
	const last = countOf(q) - 1;
	const shut = last > 2 && gap(at(q, 0), at(q, last)) < Math.max(wide * 0.1, long * 1e-3);
	return { q, keys: last > 0 ? keysOf(q, alongOf(q)) : [0], shut };
}

/** `line` as it is kept with the places it has now. */
export function bentLine(line: SketchLine, { q }: Pick<Bendable, "q">): SketchLine {
	let off = line.wide * OFF;
	let points = thinned(q as Float64Array, off);
	while (countOf(points) > SKETCH_MOST.points) {
		off *= 2;
		points = thinned(q as Float64Array, off);
	}
	return keptLine({ ...line, points });
}

/** Whether it turns sharply at the place `i`. An end is no corner, but where the two are one. */
export function isCorner({ q, shut }: Bendable, i: number, along = alongOf(q)): boolean {
	const seam = i === 0 || i === along.length - 1;
	return (!seam || shut) && turnAt(q, along, i, seam) < CORNER.turn;
}

/** How much of a pull what is `t` of the way to the one pulled goes along: it leaves the far one, and comes to this one, as it went, unless it is free to turn there. */
function share(t: number, freeFar: boolean, freeHere: boolean): number {
	if (freeFar && freeHere) return t;
	if (freeFar) return Math.sin((Math.PI / 2) * t);
	if (freeHere) return 1 - Math.cos((Math.PI / 2) * t);
	return t * t * (3 - 2 * t);
}

/** How far each place goes along as the key `k` is pulled, 0 to 1. */
export function sharesOf(own: Bendable, k: number): Float64Array {
	const { q, keys, shut } = own;
	const n = countOf(q);
	const out = new Float64Array(n);
	const along = alongOf(q);
	const isFree = (key: number) => {
		const i = keys[key];
		return (!shut && (i === 0 || i === n - 1)) || isCorner(own, i, along);
	};
	const side = (from: number, to: number) => {
		const [a, b] = [keys[from], keys[to]];
		const long = Math.abs(along[b] - along[a]) || 1;
		const [far, here] = [isFree(from), isFree(to)];
		for (let i = Math.min(a, b); i <= Math.max(a, b); i++)
			out[i] = Math.max(out[i], share(Math.abs(along[i] - along[a]) / long, far, here));
	};
	const last = keys.length - 1;
	const seam = shut && (k === 0 || k === last);
	if (last === 0) out.fill(1);
	else if (seam && last === 1) out.fill(1);
	else {
		if (k > 0 || seam) side(seam ? last - 1 : k - 1, seam ? last : k);
		if (k < last || seam) side(seam ? 1 : k + 1, seam ? 0 : k);
	}
	return out;
}

/** The places of it, each moved by its share of `by`. */
export function pulled(q: Float64Array, shares: Float64Array, by: V3): Float64Array {
	const out = q.slice();
	for (let i = 0; i < shares.length; i++)
		if (shares[i] > 0) for (let k = 0; k < 3; k++) out[i * POINT + k] += by[k] * shares[i];
	return out;
}

/** With the place `i` as one more to change it by, or in the place of one that was found close beside it, and which of them that is. */
export function withKey(own: Bendable, i: number): { own: Bendable; key: number } {
	const { q, keys, put = [] } = own;
	const there = keys.indexOf(i);
	if (there >= 0) return { own, key: there };
	const along = alongOf(q);
	const last = keys.length - 1;
	const next = keys.findIndex((k) => k > i);
	const isFound = (k: number) =>
		k > 0 && k < last && !put.includes(keys[k]) && !isCorner(own, keys[k], along);
	const far = (k: number) => Math.abs(along[keys[k]] - along[i]);
	const near = far(next - 1) < far(next) ? next - 1 : next;
	const way = along[keys[next]] - along[keys[next - 1]];
	const goes = isFound(near) && far(near) < way * REPLACES ? near : -1;
	const all = [...keys.filter((_, k) => k !== goes), i].sort((a, b) => a - b);
	return { own: { ...own, keys: all, put: [...put, i] }, key: all.indexOf(i) };
}

/**
 * Without the key `k`: the line goes from the one before to the one after it as
 * it left and comes to them, past where that was. Null for an end, which stays.
 */
export function withoutKey(own: Bendable, k: number): Bendable | null {
	const { q, keys } = own;
	const last = keys.length - 1;
	if (k <= 0 || k >= last) return null;
	const [a, b] = [keys[k - 1], keys[k + 1]];
	const [p, r] = [at(q, a), at(q, b)];
	const along = alongOf(q);
	const long = along[b] - along[a] || 1;
	const chord = gap(p, r);
	/** The way of the line at one of the two, from beside what is made anew; the straight one where it turns there or ends. */
	const wayAt = (key: number, i: number, step: 1 | -1): V3 => {
		const straight: V3 = [
			(r[0] - p[0]) / (chord || 1),
			(r[1] - p[1]) / (chord || 1),
			(r[2] - p[2]) / (chord || 1),
		];
		if (key === 0 || key === last || isCorner(own, i)) return straight;
		let j = i;
		while (j + step >= 0 && j + step < countOf(q) && Math.abs(along[j] - along[i]) < long * 0.05)
			j += step;
		const d = gap(at(q, i), at(q, j)) || 1;
		const [u, v] = step < 0 ? [at(q, j), at(q, i)] : [at(q, i), at(q, j)];
		return [(v[0] - u[0]) / d, (v[1] - u[1]) / d, (v[2] - u[2]) / d];
	};
	const [u, v] = [wayAt(k - 1, a, -1), wayAt(k + 1, b, 1)];
	// As long at each end as an arc's that turns as much.
	const turn = Math.acos(between(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1));
	const pace = chord / Math.cos(Math.min(turn, 3) / 4) ** 2;
	const out = q.slice();
	for (let i = a + 1; i < b; i++) {
		const t = (along[i] - along[a]) / long;
		const [t2, t3] = [t * t, t * t * t];
		const [e, f, g, h] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2];
		for (let c = 0; c < 3; c++)
			out[i * POINT + c] = e * p[c] + f * u[c] * pace + g * r[c] + h * v[c] * pace;
	}
	return { ...own, q: out, keys: keys.filter((_, i) => i !== k) };
}
