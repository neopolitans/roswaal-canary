/**
 * Broken rings on the water, round a point or something standing in it, and
 * the wake a boat leaves: thin flat dashes, each coming to a point at both
 * ends, fewer and fainter the further out.
 */

import { chance, clamp, colourAt, Line, RAD } from "./along.js";
import { facet, ink, LEAST, roomy, skinThick, THICK, triangle } from "./cut.js";
import { BLOCK, type PieceWriter } from "./pieces.js";
import { finer, type RipplesShape, type RipplesStyle } from "./recipe.js";

const base = new Line();
const line = new Line();
let through = new Float64Array(0);
const P = new Float64Array(12);
const W = new Float64Array(9);
const row = new Float64Array(1);
/** Points a ring round one point is drawn through, and either side of a wake. */
const ROUND = 96;
const SIDE = 40;

/** The two edges of a dash `wide` at `s` studs along `line`, into `P` at `o`: one runs on to its point and the other comes to it. */
function edgesAt(s: number, wide: number, point: boolean, near: number, o: number): void {
	const L = line.length;
	line.at(s / L, W, 0);
	line.at((s - near) / L, W, 3);
	line.at((s + near) / L, W, 6);
	const x = W[6] - W[3];
	const z = W[8] - W[5];
	const l = Math.hypot(x, z) || 1;
	const w = point ? 0 : wide;
	P[o] = W[0] + (z / l) * (wide / 2);
	P[o + 1] = W[1];
	P[o + 2] = W[2] - (x / l) * (wide / 2);
	P[o + 3] = P[o] - (z / l) * w;
	P[o + 4] = W[1];
	P[o + 5] = P[o + 2] + (x / l) * w;
}

/** One dash of `line` from `from` to `to`, in studs along it: flat, in pieces about `piece` long, with a point at each end if it has `ends`. */
function dash(
	out: PieceWriter,
	from: number,
	to: number,
	wide: number,
	piece: number,
	ends: boolean,
): void {
	const n = Math.max(ends ? 3 : 4, Math.round((to - from) / piece));
	const near = Math.min(0.2, (to - from) / n / 4);
	edgesAt(from, wide, ends, near, 0);
	for (let i = 0; i < n; i++) {
		edgesAt(from + ((to - from) * (i + 1)) / n, wide, ends && i === n - 1, near, 6);
		if (ends && i === 0) triangle(out, P, 0, 6, 9, BLOCK);
		else if (ends && i === n - 1) triangle(out, P, 0, 3, 6, BLOCK);
		else facet(out, P, 0, 6, 9, 3, BLOCK);
		P.copyWithin(0, 6, 12);
	}
}

type Broken = Pick<RipplesStyle, "broken" | "vary" | "piece" | "detail">;

/** `line` in dashes, `broken` of it left out; `wide` at a share of the way along it. */
function dashes(
	out: PieceWriter,
	s: Broken,
	closed: boolean,
	wide: (t: number) => number,
	seed: number,
): void {
	const L = line.length;
	if (L < 0.2) return;
	if (s.broken <= 0 && closed) {
		dash(out, 0, L, wide(0), s.piece / finer(s), false);
		return;
	}
	const whole = clamp(Math.round(L / (s.piece * 6)), 1, 40);
	const start = closed ? chance(seed, 61) * L : 0;
	let from = 0;
	for (let i = 0; i < whole; i++) {
		// Their lengths are uneven, and what is left out of each is too.
		const share = 1 + (chance(seed + i, 62) - 0.5) * s.vary;
		const to = i === whole - 1 ? L : Math.min(L, from + (L / whole) * share);
		const gone = clamp(s.broken * (1 + (chance(seed + i, 63) - 0.5) * s.vary), 0, 1);
		const end = to - (to - from) * gone;
		const w = wide((from + end) / 2 / L);
		if (end - from > Math.max(w * 1.5, 0.3) && w > LEAST)
			dash(out, start + from, start + end, w, s.piece / finer(s), true);
		from = to;
	}
}

/** Which side of the closed line `base` is out of it: 1 the right of the way it goes, seen from above. */
function outOfBase(): 1 | -1 {
	let area = 0;
	for (let i = 0; i < 48; i++) {
		base.at(i / 48, W, 0);
		base.at((i + 1) / 48, W, 3);
		area += W[0] * W[5] - W[3] * W[2];
	}
	return area > 0 ? 1 : -1;
}

/** `line` as a ring round `p`, or round the closed line `base` with none: `off` from it, and as uneven as `vary` says. */
function ringAt(p: readonly number[] | undefined, off: number, vary: number, seed: number): void {
	const count = p ? ROUND : Math.max(ROUND, Math.ceil(base.length * 2));
	const points = line.room(count, true);
	const f1 = chance(seed, 64) * 7;
	const f2 = chance(seed, 65) * 7;
	const turn = p ? 1 : outOfBase();
	for (let i = 0; i <= count; i++) {
		const t = (i % count) / count;
		const a = t * 2 * Math.PI;
		const far = off * (1 + vary * 0.05 * (Math.sin(a * 2 + f1) + Math.sin(a * 3 + f2)));
		if (p) {
			points[i * 3] = p[0] + Math.sin(a) * far;
			points[i * 3 + 1] = p[1];
			points[i * 3 + 2] = p[2] + Math.cos(a) * far;
			continue;
		}
		base.at(t, W, 0);
		base.at(t - 0.02, W, 3);
		base.at(t + 0.02, W, 6);
		const x = W[6] - W[3];
		const z = W[8] - W[5];
		const l = Math.hypot(x, z) || 1;
		points[i * 3] = W[0] + (z / l) * far * turn;
		points[i * 3 + 1] = W[1];
		points[i * 3 + 2] = W[2] - (x / l) * far * turn;
	}
	line.measure();
}

/** `line` as one side of a wake: the way it opens out, from `behind` studs behind the boat, `side` of the way it came. */
function wakeAt(s: RipplesStyle, behind: number, side: 1 | -1): void {
	const L = base.length;
	const points = line.room(SIDE, false);
	const open = Math.tan(s.open * RAD);
	for (let i = 0; i <= SIDE; i++) {
		const back = behind + ((L - behind) * i) / SIDE;
		const t = 1 - back / L;
		base.at(t, W, 0);
		base.at(Math.max(0, t - 0.02), W, 3);
		base.at(Math.min(1, t + 0.02), W, 6);
		const x = W[6] - W[3];
		const z = W[8] - W[5];
		const l = Math.hypot(x, z) || 1;
		const far = (s.first / 2 + (back - behind) * open) * side;
		points[i * 3] = W[0] - (z / l) * far;
		points[i * 3 + 1] = W[1];
		points[i * 3 + 2] = W[2] + (x / l) * far;
	}
	line.measure();
}

/** What a boat churned up: down the middle of its wake, from side to side a little, thinning. */
function churn(s: RipplesStyle, out: PieceWriter): void {
	const points = line.room(SIDE, false);
	for (let i = 0; i <= SIDE; i++) {
		base.at(1 - (0.55 * i) / SIDE, points, i * 3);
		points[i * 3] += Math.sin(i * 0.7) * s.first * 0.12 * s.vary;
		points[i * 3 + 2] += Math.cos(i * 0.6) * s.first * 0.12 * s.vary;
	}
	line.measure();
	dashes(out, { ...s, broken: 0.3 }, false, (t) => s.first * 0.34 * (1 - 0.8 * t), 900);
}

/** The pieces of ripples or a wake, added to `out` in its own space. */
export function ripplePieces(f: RipplesShape, out: PieceWriter): void {
	const { s, pts } = f;
	if (!pts.length) return;
	const closed = !!f.closed && pts.length > 2;
	const wake = pts.length > 1 && !closed;
	if (pts.length > 1) {
		through = roomy(through, pts.length * 3);
		pts.forEach((q, i) => {
			through.set(q.p, i * 3);
		});
		base.smooth(through, pts.length, (i) => !!pts[i].sharp, closed);
		if (base.length < 0.2) return;
	}
	const colour = colourAt(s);
	const n = Math.round(s.rings);
	ink[THICK] = skinThick(s, s.thick);
	for (let i = 0; i < n; i++) {
		const k = n > 1 ? i / (n - 1) : 0;
		row[0] = k;
		colour(row, 0, ink);
		const wide = s.width * (1 - (1 - s.thin) * k);
		if (!wake) {
			const off = s.first + s.gap * i * (1 + (chance(i, 66) - 0.5) * 0.3 * s.vary);
			ringAt(closed ? undefined : pts[0].p, off, s.vary, i);
			const broken = s.broken <= 0 ? 0 : clamp(s.broken * (0.7 + 0.6 * k), 0, 0.95);
			dashes(out, { ...s, broken }, true, () => wide, i * 50);
			continue;
		}
		for (const side of [-1, 1] as const) {
			wakeAt(s, Math.min(s.gap * i, base.length * 0.8), side);
			// It thins as it goes, and each dash of it a little more than the last.
			dashes(out, s, false, (t) => wide * (1 - 0.65 * t), i * 50 + (side > 0 ? 25 : 0));
		}
	}
	if (!wake) return;
	row[0] = 0;
	colour(row, 0, ink);
	churn(s, out);
}
