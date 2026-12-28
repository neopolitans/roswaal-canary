/**
 * A line of a sketch: from the hand's points, steadied and thinned, to the
 * joints it is drawn by, each with its own thickness and strength.
 *
 * Points are kept `POINT` numbers each in one array: x, y, z, how hard the pen
 * was pressed and how far it leant, both 0 to 1. On a paper x and y are the
 * paper's own, in studs from its middle, and z is 0.
 *
 * Nothing here knows of a page or a renderer. Lengths are found by square
 * roots, not `Math.hypot`, which is many times slower and is called here for
 * each point of the line in hand at each of its moves.
 */

import type { LineKind } from "./sketch.js";

/** Numbers a point: x, y, z, press, lean. */
export const POINT = 5;
/** Numbers a joint: x, y, z, half its thickness, strength, lean, and the length so far. */
export const JOINT = 7;

const between = (v: number, least: number, most: number): number =>
	Math.min(most, Math.max(least, v));
const far = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);

/**
 * Half of how wide a line `w` studs wide is: a pencil's a little wider pressed
 * harder and much wider laid down, ink from a hair to all of it, a
 * highlighter's nearly the same all along.
 */
export const halfOf = (kind: LineKind, w: number, press: number, lean: number): number => {
	const half = w / 2;
	if (kind === "ink") return half * (0.1 + 0.98 * press ** 1.25);
	if (kind === "highlight") return half * (0.88 + 0.16 * press);
	if (kind === "wash") return half * (0.55 + 0.55 * press);
	return half * (0.62 + 0.5 * press) * (1 + lean * 7);
};
const strengthOf = (kind: LineKind, press: number, lean: number): number => {
	if (kind === "wash") return 0.3 + 0.75 * press;
	if (kind !== "pencil") return 1;
	return between((0.14 + 0.98 * press ** 0.85) * (1 - 0.5 * lean), 0, 1);
};

/**
 * How hard a pencil is pressed, for one that leaves as much of the paper to be
 * seen as `grain` says, 0 to 1: at 0 the lightest touch covers it, at 1 it
 * shows through the hardest, and at a half it is as the hand pressed.
 */
export function grained(press: number, grain: number): number {
	const least = Math.max(0, 0.5 - grain) * 1.3;
	const most = 1 - Math.max(0, grain - 0.5) * 1.1;
	return least + (most - least) * press;
}

/** The most joints between two points. */
const FINE = 24;
/** And where they are to be no further apart than is asked. */
const LONGEST = 2000;

/** Each gap between the `n` points of `q`, two or more, and the way of the smooth curve at each. */
function waysOf(q: ArrayLike<number>, n: number): { gap: Float64Array; way: Float64Array } {
	const gap = new Float64Array(n);
	const way = new Float64Array(n * 3);
	for (let i = 0; i < n - 1; i++) {
		const a = i * POINT;
		const b = a + POINT;
		gap[i] = far(q[b] - q[a], q[b + 1] - q[a + 1], q[b + 2] - q[a + 2]) || 1e-9;
	}
	for (let i = 1; i < n - 1; i++) {
		const at = i * POINT;
		const [a, b] = [gap[i - 1], gap[i]];
		let turn = 0;
		for (let k = 0; k < 3; k++) {
			const u = (q[at + k] - q[at - POINT + k]) / a;
			const v = (q[at + POINT + k] - q[at + k]) / b;
			way[i * 3 + k] = (u * b + v * a) / (a + b);
			turn += u * v;
		}
		if (turn < 0.2) {
			const kept = between((turn + 1) / 1.2, 0, 1) ** 0.7;
			for (let k = 0; k < 3; k++) way[i * 3 + k] *= kept;
		}
	}
	const end = (n - 1) * POINT;
	for (let k = 0; k < 3; k++) {
		const a = (q[POINT + k] - q[k]) / gap[0];
		const b = (q[end + k] - q[end - POINT + k]) / gap[n - 2];
		way[k] = n > 2 ? 1.5 * a - 0.5 * way[3 + k] : a;
		way[(n - 1) * 3 + k] = n > 2 ? 1.5 * b - 0.5 * way[(n - 2) * 3 + k] : b;
	}
	return { gap, way };
}

/**
 * The smooth curve through `q`, a line `w` wide, its places given to `put` one
 * after another: cut as fine as its bends and its width ask, so that it stays
 * round from close by, and into stretches no longer than `most`. A sharp
 * corner stays one.
 */
function walk(
	q: ArrayLike<number>,
	w: number,
	kind: LineKind,
	most: number,
	put: (x: number, y: number, z: number, press: number, lean: number) => void,
): void {
	const n = Math.floor(q.length / POINT);
	const { gap, way } = waysOf(q, n);
	// How its press changes at each point.
	const more = new Float64Array(n);
	for (let i = 1; i < n - 1; i++) {
		const at = i * POINT;
		const [a, b] = [gap[i - 1], gap[i]];
		// The press runs smoothly too, and never past the presses either side of it.
		const u = (q[at + 3] - q[at - POINT + 3]) / a;
		const v = (q[at + POINT + 3] - q[at + 3]) / b;
		if (u * v > 0) {
			const mean = (Math.abs(u) * b + Math.abs(v) * a) / (a + b);
			more[i] = Math.sign(u) * Math.min(mean, 3 * Math.min(Math.abs(u), Math.abs(v)));
		}
	}
	const end = (n - 1) * POINT;
	more[0] = (q[POINT + 3] - q[3]) / gap[0];
	more[n - 1] = (q[end + 3] - q[end - POINT + 3]) / gap[n - 2];

	put(q[0], q[1], q[2], q[3], q[4]);
	for (let i = 0; i < n - 1; i++) {
		const a = i * POINT;
		const b = a + POINT;
		const u = i * 3;
		const v = u + 3;
		const h = gap[i];
		const [p0, p1, l0, l1] = [q[a + 3], q[b + 3], q[a + 4], q[b + 4]];
		const half = Math.max(1e-4, halfOf(kind, w, p0, l0), halfOf(kind, w, p1, l1));
		const bend = h * far(way[v] - way[u], way[v + 1] - way[u + 1], way[v + 2] - way[u + 2]);
		const strays = (k: number) => ((q[b + k] - q[a + k]) / h) * 2 - way[u + k] - way[v + k];
		const off = h * far(strays(0), strays(1), strays(2));
		const byBend = Math.sqrt((bend + 3 * off) / (8 * Math.min(half * 0.025, 0.02)));
		const eased =
			Math.abs(more[i + 1] - more[i]) * h +
			3 * Math.abs((p1 - p0) * 2 - (more[i] + more[i + 1]) * h);
		const byPress = Math.sqrt(eased * 4) + Math.abs(p1 - p0) * 5;
		const fine = between(Math.max(Math.ceil(byBend), Math.ceil(byPress)), 1, FINE);
		const cuts = Math.min(LONGEST, Math.max(fine, Math.ceil(h / most)));
		for (let s = 1; s <= cuts; s++) {
			const t = s / cuts;
			const t2 = t * t;
			const t3 = t2 * t;
			const e = 2 * t3 - 3 * t2 + 1;
			const f = (t3 - 2 * t2 + t) * h;
			const g = 3 * t2 - 2 * t3;
			const o = (t3 - t2) * h;
			put(
				e * q[a] + f * way[u] + g * q[b] + o * way[v],
				e * q[a + 1] + f * way[u + 1] + g * q[b + 1] + o * way[v + 1],
				e * q[a + 2] + f * way[u + 2] + g * q[b + 2] + o * way[v + 2],
				between(e * p0 + f * more[i] + g * p1 + o * more[i + 1], 0, 1),
				l0 + (l1 - l0) * t,
			);
		}
	}
}

/** The joints of a line `w` wide through `q`: see `walk`. None for no points. */
export function jointsOf(q: ArrayLike<number>, w: number, kind: LineKind = "pencil"): Float32Array {
	const n = Math.floor(q.length / POINT);
	if (n === 0) return new Float32Array(0);
	if (n === 1) {
		// A dot: two joints that all but meet.
		const r = halfOf(kind, w, Math.max(q[3], 0.25), q[4]);
		const s = strengthOf(kind, Math.max(q[3], 0.3), q[4]);
		const near = [q[0], q[1], q[2], r, s, q[4], 0];
		return new Float32Array([...near, q[0] + r * 0.02, q[1], q[2], r, s, q[4], r * 0.02]);
	}
	let out = new Float32Array(n * 3 * JOINT);
	let at = 0;
	let along = 0;
	const was = [q[0], q[1], q[2]];
	const put = (x: number, y: number, z: number, press: number, lean: number) => {
		along += far(x - was[0], y - was[1], z - was[2]);
		was[0] = x;
		was[1] = y;
		was[2] = z;
		if (at + JOINT > out.length) {
			const larger = new Float32Array(out.length * 2 + JOINT * FINE);
			larger.set(out);
			out = larger;
		}
		out[at] = x;
		out[at + 1] = y;
		out[at + 2] = z;
		out[at + 3] = halfOf(kind, w, press, lean);
		out[at + 4] = strengthOf(kind, press, lean);
		out[at + 5] = lean;
		out[at + 6] = along;
		at += JOINT;
	};
	walk(q, w, kind, Number.POSITIVE_INFINITY, put);
	return out.subarray(0, at);
}

/** The points of `q`, a line `w` wide, with more between them on its curve: none further than `most` from the next. */
export function finePoints(q: Float64Array, w: number, most: number): Float64Array {
	if (q.length < POINT * 2) return q;
	const out: number[] = [];
	walk(q, w, "pencil", most, (...point) => out.push(...point));
	return new Float64Array(out);
}

/** One place of the hand: on the page, in pixels; where that lies; and what the pen said. */
export interface HandPoint {
	x: number;
	y: number;
	p: readonly number[];
	press: number;
	lean: number;
}

/** Places nearer together than this say nothing more, in pixels, unless the press changed. */
const APART = 1.3;
/** How far each side the press is evened out over, in pixels. */
const PRESS_REACH = 16;
/** The most places looked at each side of one. */
const SIDE = 40;

/**
 * The hand's points steadied: each evened out with those within `reach`
 * pixels each side of it, as many on one side as on the other, so that the
 * line never trails behind the pen and a quick curve is not cut short.
 */
export function steadied(raw: readonly HandPoint[], reach: number): Float64Array {
	const n = raw.length;
	const out = new Float64Array(n * POINT);
	const at = new Float64Array(n);
	for (let i = 1; i < n; i++)
		at[i] = at[i - 1] + far(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y, 0);
	let kept = 0;
	let last = 0;
	for (let i = 0; i < n; i++) {
		const most = Math.min(i, n - 1 - i, SIDE);
		const within = (k: number, by: number) => at[i] - at[i - k] <= by && at[i + k] - at[i] <= by;
		let h = 0;
		while (h < most && within(h + 1, reach)) h++;
		let g = 0;
		while (g < most && (g < 2 || within(g + 1, PRESS_REACH))) g++;
		const o = kept * POINT;
		out.fill(0, o, o + POINT);
		let sum = 0;
		for (let k = -h; k <= h; k++) {
			const share = 1 - (k / (h + 1)) ** 2;
			const { p } = raw[i + k];
			for (let a = 0; a < 3; a++) out[o + a] += p[a] * share;
			sum += share;
		}
		for (let a = 0; a < 3; a++) out[o + a] /= sum;
		sum = 0;
		for (let k = -g; k <= g; k++) {
			const share = 1 - (k / (g + 1)) ** 2;
			out[o + 3] += raw[i + k].press * share;
			out[o + 4] += raw[i + k].lean * share;
			sum += share;
		}
		out[o + 3] /= sum;
		out[o + 4] /= sum;
		const ends = i === 0 || i === n - 1;
		if (ends || at[i] - last > APART || Math.abs(out[o + 3] - out[o - POINT + 3]) > 0.03) {
			kept++;
			last = at[i];
		}
	}
	return out.slice(0, kept * POINT);
}

/** The points of `q` that are kept. */
function chosen(q: Float64Array, keep: Uint8Array): Float64Array {
	const out: number[] = [];
	for (let i = 0; i < keep.length; i++)
		if (keep[i]) for (let k = 0; k < POINT; k++) out.push(q[i * POINT + k]);
	return new Float64Array(out);
}

/** How far the curve may swing out from the straight between two points, in `off`s: a bend's own does, by about one. */
const SWINGS = 2.5;

/**
 * Of the points left out, those the curve needs: it runs through what is kept,
 * and with a corner's neighbours gone it would swing wide round the corner.
 */
function held(q: Float64Array, keep: Uint8Array, off: number): void {
	for (let again = true; again; ) {
		again = false;
		const kept: number[] = [];
		for (let i = 0; i < keep.length; i++) if (keep[i]) kept.push(i);
		const { gap, way } = waysOf(chosen(q, keep), kept.length);
		for (let i = 0; i < kept.length - 1; i++) {
			const [from, to] = [kept[i], kept[i + 1]];
			if (to - from < 2) continue;
			// How far the curve's way at each end is from the straight one.
			const aside = (end: number) => {
				const [x, y, z] = [0, 1, 2].map(
					(k) => way[end * 3 + k] - (q[to * POINT + k] - q[from * POINT + k]) / gap[i],
				);
				return far(x, y, z);
			};
			const [a, b] = [aside(i), aside(i + 1)];
			// The most a cubic strays by its way at one end is 4/27 of the gap.
			if ((Math.max(a, b) * gap[i] * 4) / 27 <= off * SWINGS) continue;
			keep[a > b ? from + 1 : to - 1] = 1;
			again = true;
		}
	}
}

/** `q` without the points that add nothing: none is further than `off` studs, or a hair of pressure, from what is left. */
export function thinned(q: Float64Array, off: number): Float64Array {
	const n = q.length / POINT;
	if (n < 3) return q;
	const keep = new Uint8Array(n);
	keep[0] = keep[n - 1] = 1;
	const runs: [number, number][] = [[0, n - 1]];
	for (let run = runs.pop(); run; run = runs.pop()) {
		const [from, to] = run;
		if (to - from < 2) continue;
		const a = from * POINT;
		const b = to * POINT;
		const d = [q[b] - q[a], q[b + 1] - q[a + 1], q[b + 2] - q[a + 2]];
		const long = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-12;
		let worst = 1;
		let at = -1;
		for (let i = from + 1; i < to; i++) {
			const o = i * POINT;
			const v = [q[o] - q[a], q[o + 1] - q[a + 1], q[o + 2] - q[a + 2]];
			const t = between((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / long, 0, 1);
			const strays = Math.max(
				far(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t) / off,
				Math.abs(q[o + 3] - q[a + 3] - (q[b + 3] - q[a + 3]) * t) / 0.018,
				Math.abs(q[o + 4] - q[a + 4] - (q[b + 4] - q[a + 4]) * t) / 0.05,
			);
			if (strays > worst) {
				worst = strays;
				at = i;
			}
		}
		if (at < 0) continue;
		keep[at] = 1;
		runs.push([from, at], [at, to]);
	}
	held(q, keep, off);
	return chosen(q, keep);
}

/**
 * `q` with its ends drawn out thin, for a hand no pen speaks for, over `reach`
 * studs or less of a short line, to `least` of its press. A line of few points
 * is given some there.
 */
export function eased(q: Float64Array, reach: number, least = 0.35): Float64Array {
	const n = q.length / POINT;
	if (n < 3) return q;
	const at = [0];
	for (let i = 1; i < n; i++) {
		const o = i * POINT;
		const step = far(q[o] - q[o - POINT], q[o + 1] - q[o - 4], q[o + 2] - q[o - 3]);
		at.push(at[i - 1] + step);
	}
	const long = at[n - 1];
	const r = Math.min(long * 0.4, reach) || 1e-9;
	const out: number[] = [];
	for (let i = 0; i < n; i++) {
		const step = i > 0 ? at[i] - at[i - 1] : 0;
		const near = i > 0 && (at[i - 1] < r || long - at[i] < r);
		const cuts = near ? Math.min(5, Math.max(1, Math.ceil(step / (r * 0.25)))) : 1;
		for (let j = i > 0 ? 1 : cuts; j <= cuts; j++) {
			const t = i > 0 ? j / cuts : 1;
			const a = Math.max(0, i - 1) * POINT;
			const b = i * POINT;
			const d = i > 0 ? at[i - 1] + step * t : 0;
			const x = between(Math.min(d, long - d) / r, 0, 1);
			for (let k = 0; k < POINT; k++) {
				const v = q[a + k] + (q[b + k] - q[a + k]) * t;
				out.push(k === 3 ? v * (least + (1 - least) * x * (2 - x)) : v);
			}
		}
	}
	return new Float64Array(out);
}
