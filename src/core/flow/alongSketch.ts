/**
 * A line of a brush made along one already sketched. The sketched points are
 * taken as they are: they were steadied as they were drawn, and a second time
 * would cut its bends. It faces whoever drew it, and hangs as deep as it was
 * drawn: the brush's own sag is left out.
 */

import { POINT } from "../sketches/line.js";
import type { SketchLine } from "../sketches/sketch.js";
import { type Brush, type Drawing, styleOf } from "./brush.js";
import { tipCopies } from "./paths.js";
import type { PathShape, Vec } from "./recipe.js";
import { outOf } from "./transform.js";

/** Where a point of the line is on something, and the way out of that. */
export type Upon = (p: Vec) => Vec | null;

const at = (points: Float64Array, i: number): Vec => [
	points[i * POINT],
	points[i * POINT + 1],
	points[i * POINT + 2],
];
export const pointsOf = ({ points }: Pick<SketchLine, "points">): Vec[] =>
	Array.from({ length: points.length / POINT }, (_, i) => at(points, i));

const away = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** So many points a line is made of at the least, where it is long enough for bends. */
const FINE = 56;
/** `styleOf` puts a point each 2.4 studs, seen from 30 or further. */
const REACH = 30 / 2.4;
/** A line whose ends are this near each other, of its length, is closed. */
const CLOSED = 0.04;

/** The way its pieces face: to the eye, across the line; level, for what hangs. */
function faceOf(line: readonly Vec[], eye: Vec, level: boolean): Vec {
	const [a, b] = [line[0], line[line.length - 1]];
	const mid = line[line.length >> 1];
	const to: Vec = [eye[0] - mid[0], level ? 0 : eye[1] - mid[1], eye[2] - mid[2]];
	const run: Vec = [b[0] - a[0], level ? 0 : b[1] - a[1], b[2] - a[2]];
	const long = run[0] ** 2 + run[1] ** 2 + run[2] ** 2;
	const k = long > 1e-9 ? (to[0] * run[0] + to[1] * run[1] + to[2] * run[2]) / long : 0;
	const out: Vec = [to[0] - run[0] * k, to[1] - run[1] * k, to[2] - run[2] * k];
	const l = Math.hypot(...out);
	// Looked at along itself: any way across it will do.
	if (l < 1e-6) return level ? [1, 0, 0] : [0, 1, 0];
	return [out[0] / l, out[1] / l, out[2] / l];
}

/**
 * The line `sketched` as `brush` makes it; null for one too short to be a
 * line. `level`: what it has hangs down, and faces ahead. `upon`: the line
 * lies on something, and its pieces with it.
 */
export function alongSketch(
	brush: Brush,
	sketched: Pick<SketchLine, "points" | "lies">,
	{ level, upon, ...size }: Pick<Drawing, "width" | "thick"> & { level: boolean; upon?: Upon },
): PathShape | null {
	const line = pointsOf(sketched);
	if (line.length < 2) return null;
	const long = line.reduce((n, p, i) => (i > 0 ? n + away(p, line[i - 1]) : 0), 0);
	if (!(long > 0)) return null;
	const eye = sketched.lies?.eye ?? ([line[0][0], line[0][1], line[0][2] + 1] as Vec);
	const closed = line.length > 8 && away(line[0], line[line.length - 1]) < long * CLOSED;
	const own: Brush = { ...brush, steady: { live: 0, end: 0 } };
	const out = upon && line.map(upon);
	const on = out?.every((n) => n !== null) ? (out as Vec[]) : null;
	const made = styleOf(
		own,
		{
			points: line.map((p, i) => ({ p, ...(on ? { n: on[i] } : {}) })),
			reach: Math.min(30, (long / FINE) * REACH),
			face: on ? on[0] : faceOf(line, eye, level),
			closed,
		},
		size,
	);
	if (!made) return null;
	// The dip it has is the one it was drawn with, and none where it was drawn straight.
	const { sag: _, ...s } = made.s;
	return { ...made, brush: brush.name, s: on ? { ...s, lie: "on" } : s };
}

/** As many as were drawn, where that is about as many as the brush would hang: of so few or so many times that it is only an idea of them. */
const ABOUT = [0.45, 1.7] as const;
/** The widest gap between two tips, of one's own length. */
const WIDEST = 8;

/** `f` with `count` of what hangs from it, where that is about how many it has: the gaps between them are made wider, or closer. */
export function withCount(f: PathShape, count: number): PathShape {
	const { also = [] } = f.s;
	const k = also.findIndex(({ tips }) => tips && !tips.fit);
	const of = k >= 0 ? also[k] : f.s.tips && !f.s.tips.fit ? f.s : null;
	if (!of?.tips || count < 2) return f;
	const { tips } = of;
	const counted = (gap: number) => tipCopies({ ...f, s: { ...of, tips: { ...tips, gap } } }).length;
	const own = counted(tips.gap ?? 0);
	if (own === count || count < own * ABOUT[0] || count > own * ABOUT[1]) return f;
	// Fewer the wider it is: halved until it is that many.
	let [least, most] = [0, WIDEST];
	for (let i = 0; i < 18; i++) {
		const gap = Math.round(((least + most) / 2) * 1000) / 1000;
		const n = counted(gap);
		if (n === count) {
			const s = { ...of, tips: { ...tips, gap } };
			return { ...f, s: k >= 0 ? { ...f.s, also: also.map((one, i) => (i === k ? s : one)) } : s };
		}
		if (n > count) least = gap;
		else most = gap;
	}
	return f;
}

/** How far what was made along a line may be from it at its ends, studs: a place keeps it rounded. */
const SAME = 0.06;
/** And of one that was laid on what is under it. */
const LAID = 0.6;
/** Whether `f` was made along `sketched`, and is there still: from the one end of it to the other, either way round. */
export function isAlong(f: PathShape, sketched: Pick<SketchLine, "points">): boolean {
	const n = sketched.points.length / POINT;
	const { pts } = f;
	if (n < 2 || pts.length < 2) return false;
	const [a, b] = [at(sketched.points, 0), at(sketched.points, n - 1)];
	const first = outOf(f, pts[0].p);
	const near = f.s.lie === "on" ? LAID : SAME;
	if (f.closed) {
		// It begins half way between the two ends it was drawn with.
		const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
		return away(first, mid) < near || away(first, a) < near;
	}
	const last = outOf(f, pts[pts.length - 1].p);
	return (
		(away(first, a) < near && away(last, b) < near) ||
		(away(first, b) < near && away(last, a) < near)
	);
}

/**
 * `f`, hung, by its ends alone. A line drawn under a roof is tied to that
 * between them too, and dips anew from each tie: one that was sketched has the
 * dips it was given.
 */
export function byItsEnds(f: PathShape): PathShape {
	if (!f.hung?.ties) return f;
	const { ties: _, ...hung } = f.hung;
	return { ...f, pts: f.pts.map(({ sharp: __, ...q }) => q), hung };
}
