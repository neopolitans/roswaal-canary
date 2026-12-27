/**
 * A drawn line as few smooth curves: cubic ones through its joints, each
 * beginning the way the last ended, so that it bends at a cut no more than it
 * did (Schneider's fitting). For what draws by curves and not by joints.
 */

import type { Vec } from "../flow/recipe.js";
import { add, apart, between, dot, long, scaled, sub, unit, type V3 } from "./ways.js";

/** A place a line goes through, half how wide it is there, and how strong. */
export interface Joint {
	p: Vec;
	half: number;
	strong: number;
}

/** One curve: its four points, and the first and the last of the joints it stands for. */
export interface Cubic {
	p: readonly [Vec, Vec, Vec, Vec];
	from: number;
	to: number;
}

export interface Fitting {
	/** How far off a joint a curve may be, as a share of how wide the line is there. */
	off: number;
	/** Its width and its strength are to run evenly along each curve: it is cut where they do not. */
	even?: boolean;
}

export function onCubic([a, b, c, d]: Cubic["p"], t: number): Vec {
	const s = 1 - t;
	const [w0, w1, w2, w3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
	return [0, 1, 2].map((k) => w0 * a[k] + w1 * b[k] + w2 * c[k] + w3 * d[k]) as Vec;
}
/** The way it goes at `t`, and how fast. */
export function alongCubic([a, b, c, d]: Cubic["p"], t: number): Vec {
	const s = 1 - t;
	return [0, 1, 2].map(
		(k) => 3 * s * s * (b[k] - a[k]) + 6 * s * t * (c[k] - b[k]) + 3 * t * t * (d[k] - c[k]),
	) as Vec;
}

/** Its parts are never cut finer than this many times over. */
const DEEPEST = 40;
/** The least a line is taken to be wide, studs. */
const LEAST = 1e-4;

/** The curves through `joints`, two or more. */
export function curvesThrough(joints: readonly Joint[], { off, even }: Fitting): Cubic[] {
	const out: Cubic[] = [];
	const last = joints.length - 1;
	const far = joints.map(({ half }) => Math.max(LEAST, off * 2 * half));
	const fit = (from: number, to: number, t0: Vec, t1: Vec, deep: number): void => {
		const [a, d] = [joints[from].p, joints[to].p];
		if (to - from === 1) {
			const third = apart(a, d) / 3;
			out.push({ p: [a, add(a, t0, third), add(d, t1, -third), d], from, to });
			return;
		}
		const { p, worst, at, along } = bestCurve(joints, from, to, t0, t1, far);
		let cut = worst > 1 ? at : -1;
		if (cut < 0 && even) cut = unevenAt(joints, from, to, along);
		if (cut < 0 || deep > DEEPEST) {
			out.push({ p, from, to });
			return;
		}
		const mid = between(cut, from + 1, to - 1);
		const way = unit(sub(joints[mid + 1].p, joints[mid - 1].p));
		fit(from, mid, t0, way, deep + 1);
		fit(mid, to, way, t1, deep + 1);
	};
	fit(
		0,
		last,
		unit(sub(joints[1].p, joints[0].p)),
		unit(sub(joints[last].p, joints[last - 1].p)),
		0,
	);
	return out;
}

/** The one curve from joint `from` to joint `to` that is nearest to all between, setting out along `t0` and coming in along `t1`. */
function bestCurve(
	joints: readonly Joint[],
	from: number,
	to: number,
	t0: Vec,
	t1: Vec,
	far: readonly number[],
): { p: Cubic["p"]; worst: number; at: number; along: number[] } {
	const n = to - from + 1;
	const [a, d] = [joints[from].p, joints[to].p];
	// How far along it each joint is, by the length of the line at first.
	const u = [0];
	for (let i = from + 1; i <= to; i++)
		u.push(u[u.length - 1] + apart(joints[i].p, joints[i - 1].p));
	const whole = u[n - 1] || 1e-9;
	for (let i = 0; i < n; i++) u[i] /= whole;
	let best: { p: Cubic["p"]; worst: number; at: number; along: number[] } | null = null;
	for (let round = 0; round < 4; round++) {
		// Least squares for how far out the two inner points stand.
		let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0];
		for (let i = 0; i < n; i++) {
			const t = u[i];
			const s = 1 - t;
			const [a1, a2] = [3 * s * s * t, 3 * s * t * t];
			const v1 = scaled(t0, a1);
			const v2 = scaled(t1, -a2);
			const rest = sub(joints[from + i].p, add(scaled(a, s * s * s + a1), d, a2 + t * t * t));
			c00 += dot(v1, v1);
			c01 += dot(v1, v2);
			c11 += dot(v2, v2);
			x0 += dot(v1, rest);
			x1 += dot(v2, rest);
		}
		const det = c00 * c11 - c01 * c01;
		let l0 = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0;
		let l1 = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
		if (l0 < whole * 1e-3 || l1 < whole * 1e-3) l0 = l1 = apart(a, d) / 3;
		const p: Cubic["p"] = [a, add(a, t0, l0), add(d, t1, -l1), d];
		let [worst, at] = [0, from + (n >> 1)];
		for (let i = 1; i < n - 1; i++) {
			const by = apart(onCubic(p, u[i]), joints[from + i].p) / far[from + i];
			if (by > worst) [worst, at] = [by, from + i];
		}
		if (!best || worst < best.worst) best = { p, worst, at, along: [...u] };
		if (worst <= 1) break;
		for (let i = 1; i < n - 1; i++) u[i] = nearer(p, u[i], joints[from + i].p);
	}
	return best!;
}

/** Where on the curve is nearer to `q` than at `t`: a step of Newton's. */
function nearer(p: Cubic["p"], t: number, q: V3): number {
	const s = 1 - t;
	const d1 = alongCubic(p, t);
	const d2 = [0, 1, 2].map(
		(k) => 6 * s * (p[2][k] - 2 * p[1][k] + p[0][k]) + 6 * t * (p[3][k] - 2 * p[2][k] + p[1][k]),
	);
	const by = sub(onCubic(p, t), q);
	const den = dot(d1, d1) + dot(by, d2);
	return Math.abs(den) > 1e-12 ? between(t - dot(by, d1) / den, 0, 1) : t;
}

/** The joint whose width or strength is furthest from an even run between the two ends, or -1 where all are near it. */
function unevenAt(
	joints: readonly Joint[],
	from: number,
	to: number,
	u: readonly number[],
): number {
	const [a, b] = [joints[from], joints[to]];
	let [most, at] = [1, -1];
	for (let i = from + 1; i < to; i++) {
		const t = u[i - from];
		const { half, strong } = joints[i];
		const by = Math.max(
			Math.abs(a.half + (b.half - a.half) * t - half) / (half * 0.3 || 1),
			Math.abs(a.strong + (b.strong - a.strong) * t - strong) / 0.2,
		);
		if (by > most) [most, at] = [by, i];
	}
	return at;
}

const angle = (a: V3, b: V3): number => {
	const by = long(a) * long(b);
	return by < 1e-12 ? 0 : Math.acos(between(dot(a, b) / by, -1, 1));
};
/** What a curve cut into straight pieces may be off the way it goes: at its ends, and from one piece to the next; radians. */
const END_OFF = 0.035;
const TURN_OFF = 0.1;
/**
 * How many straight pieces a curve is to be drawn in, `most` at the most. What
 * draws it so cuts its ends square to the first and the last of them, so those
 * are to go the way the curve does there: else two curves that go on from each
 * other show a nick between them.
 */
export function piecesOf(p: Cubic["p"], most: number): number {
	const [first, last] = [sub(p[1], p[0]), sub(p[3], p[2])];
	let n = 2;
	for (; n < most; n = Math.min(most, Math.ceil(n * 1.4))) {
		const at = Array.from({ length: n + 1 }, (_, i) => onCubic(p, i / n));
		const ways = at.slice(1).map((q, i) => sub(q, at[i]));
		if (angle(first, ways[0]) > END_OFF || angle(ways[n - 1], last) > END_OFF) continue;
		if (ways.every((way, i) => i === 0 || angle(ways[i - 1], way) <= TURN_OFF)) break;
	}
	return n;
}
