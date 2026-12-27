/**
 * Dabs: a brush of loose things, foam, leaves or puffs of cloud, put down by
 * taps is a small patch at each of them, and no line from one to the next. A
 * path that says `dabs` is a patch at each of its points; a patch is a short
 * bent line of the same brush, so that it looks as a stroke of that does.
 */

import { chance, RAD } from "./along.js";
import { luckOf } from "./locks.js";
import type { PathPoint, PathShape, PathStyle, Vec } from "./recipe.js";
import { holdTip, tipWidth } from "./tips.js";

/** Pieces, or copies, along a patch; and how far round it goes, degrees. */
const MANY = 5;
const ROUND = 260;
/** Points a patch is drawn through. */
const POINTS = 5;

/** How far apart pieces of `s` lie along a line, about. */
function apart(s: PathStyle): number {
	const { tips } = s;
	if (tips) {
		const long = tips.list.reduce((sum, tip) => sum + holdTip(tip, tips).box[2], 0);
		return (long / tips.list.length) * (1 + (tips.gap ?? 0)) * (s.w1 / tipWidth(tips));
	}
	return s.shape === "bead" ? s.w1 : s.piece * (1 - s.overlap);
}

/** How far out from where it was tapped a patch of `s` goes round. */
export const dabRadius = (s: PathStyle): number =>
	Math.max(s.w1 * 0.3, (apart(s) * MANY) / (ROUND * RAD));

const cross = (a: Vec, b: Vec): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec): Vec => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** The patch at point `i` of `f`: a line of its own. Each begins elsewhere round, and has chances of its own. */
export function dabAt(f: PathShape, i: number): PathShape {
	const { p, n = f.face, ...own } = f.pts[i];
	const seed = f.seed ?? 0;
	const out = unit(n);
	const x = unit(cross(Math.abs(out[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], out));
	const y = cross(out, x);
	// What is wide of itself needs less of a way round.
	const r = dabRadius(f.s) * (own.w ?? 1);
	const from = luckOf(seed, i, 61) * 2 * Math.PI;
	const goes = luckOf(seed, i, 62) < 0.5 ? -1 : 1;
	const pts = Array.from({ length: POINTS }, (_, k): PathPoint => {
		const a = from + (goes * ROUND * RAD * k) / (POINTS - 1);
		// Wound in a little, so that it is a patch and no ring.
		const far = r * (1 - (0.55 * k) / (POINTS - 1)) * (0.85 + 0.3 * luckOf(seed, i * 7 + k, 63));
		const at = (q: number) => p[q] + (x[q] * Math.cos(a) + y[q] * Math.sin(a)) * far;
		const { sharp: _s, put: _p, pen: _e, ...says } = own;
		return { ...says, p: [at(0), at(1), at(2)], n: out };
	});
	const { dabs: _d, parted: _t, hung: _h, on: _o, closed: _c, ...rest } = f;
	return { ...rest, face: out, pts, seed: Math.floor(chance(i, seed * 0.37 + 5) * 9973) };
}

/** `f` without the patches that lie on any of `gone`, two shares each of the way from the first to the last. */
export function dabsWithout(
	f: PathShape,
	gone: readonly (readonly [from: number, to: number])[],
): PathShape | null {
	const n = f.pts.length;
	const pts = f.pts.filter((_, i) => {
		const middle = (i + 0.5) / n;
		return !gone.some(([a, b]) => middle > a - 1e-6 && middle < b + 1e-6);
	});
	return pts.length > 0 ? { ...f, pts } : null;
}
