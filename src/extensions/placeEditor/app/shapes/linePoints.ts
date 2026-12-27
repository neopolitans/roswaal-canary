/**
 * A point put on a line where somebody pressed it, and one taken away again.
 * Neither changes the line but by what the point itself is: one put there
 * leaves it going as it went, and one that is gone leaves it going past where
 * that was.
 */

import { keyPoints, sharesOf } from "../../../../core/flow/handles.js";
import { movePoints } from "../../../../core/flow/picked.js";
import {
	FLOW_COUNTS,
	type PathPoint,
	type PathShape,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { isClosed, LINE_STEPS, lineThrough, partPlaces, pointAdded } from "./picking.js";
import { add, dot, length, scaled, sub } from "./strokes.js";

/** How far a line may go from where it went, studs. */
const SAME = 0.05;
/** A point there is, so near to where one is put, in studs and of the way to the next, is the one. */
const THERE = { studs: 0.35, share: 1 / 8 };
/** So much further along than it was pressed one may be, studs, for a line of few points to need fewer more. */
const BESIDE = 0.2;
/** Into how many each stretch of a line is cut, till it goes as it went. */
const CUTS = [2, 3, 4, 6, 8, 12, LINE_STEPS];

function offWay(p: Vec, a: Vec, b: Vec): number {
	const way = sub(b, a);
	const from = sub(p, a);
	const t = Math.max(0, Math.min(1, dot(from, way) / (dot(way, way) || 1)));
	return length(sub(from, scaled(way, t)));
}
/** How far `a` is off `b` at the most. Both go the same way, so that no more of `b` is looked at than is near by. */
function off(a: readonly Vec[], b: readonly Vec[]): number {
	let most = 0;
	let at = 0;
	for (const p of a) {
		let best = Number.POSITIVE_INFINITY;
		let next = at;
		for (let i = Math.max(0, at - 4); i < b.length - 1; i++) {
			const d = offWay(p, b[i], b[i + 1]);
			if (d < best) [best, next] = [d, i];
			else if (d > best + 4 && i > next + LINE_STEPS) break;
		}
		at = next;
		most = Math.max(most, best);
	}
	return most;
}
/** How far apart two lines are that are all but the same. */
export function apart(f: PathShape, g: PathShape): number {
	const [a, b] = [lineThrough(f), lineThrough(g)];
	return Math.max(off(a, b), off(b, a));
}

/** `f` with other points for the same line: what its strands say is by how far along it they are. */
const withPoints = (f: PathShape, pts: PathPoint[]): PathShape => ({
	...f,
	pts,
	...(f.parted?.of === f.pts.length ? { parted: { ...f.parted, of: pts.length } } : {}),
});
const put = (f: PathShape, i: number): PathShape => ({
	...f,
	pts: f.pts.map((q, k) => (k === i ? { ...q, put: true } : q)),
});

/** Every stretch about the place `at`, from corner to corner, in `m` parts: a line through so many goes as it did through few. `own`: which of them each point of `f` is. */
function cut(f: PathShape, at: number, m: number): { shape: PathShape; own: number[] } {
	const n = f.pts.length;
	const spans = isClosed(f) ? n : n - 1;
	const span = Math.floor(at / LINE_STEPS);
	let [from, to] = [0, spans];
	f.pts.forEach(({ sharp }, i) => {
		if (!sharp) return;
		if (i <= span) from = i;
		else to = Math.min(to, i);
	});
	const keys = keyPoints(f);
	const pts: PathPoint[] = [];
	const own = f.pts.map((q, i) => {
		// One that a hand had to change it by, it has still.
		const isEnd = !isClosed(f) && (i === 0 || i === n - 1);
		const kept = keys.includes(i) && !q.sharp && !isEnd;
		const is = pts.push(kept ? { ...q, put: true } : q) - 1;
		for (let k = 1; k < m && i >= from && i < to; k++) {
			const { shape, part } = pointAdded(f, (i + k / m) * LINE_STEPS);
			pts.push((shape as PathShape).pts[part]);
		}
		return is;
	});
	return { shape: withPoints(f, pts), own };
}

/** `f` with a point to change it by at the place `at` of `lineThrough`, and which it is: one that is there, or one more. */
export function pointPut(f: PathShape, at: number): { shape: PathShape; part: number } {
	const line = lineThrough(f);
	const n = f.pts.length;
	const near = Math.round(at / LINE_STEPS);
	const there = near % n;
	if (
		Math.abs(at / LINE_STEPS - near) <= THERE.share &&
		length(sub(line[Math.round(at)], line[near * LINE_STEPS])) < THERE.studs
	)
		return { shape: keyPoints(f).includes(there) ? f : put(f, there), part: there };
	const { shape, part } = pointAdded(f, at);
	const one = put(withPoints(f, (shape as PathShape).pts), part);
	if (apart(f, one) <= SAME) return { shape: one, part };
	const span = Math.floor(at / LINE_STEPS);
	for (const m of CUTS) {
		const k = Math.min(m - 1, Math.max(1, Math.round((at / LINE_STEPS - span) * m)));
		const to = Math.round((span + k / m) * LINE_STEPS);
		if (length(sub(line[to], line[Math.round(at)])) > BESIDE && m < LINE_STEPS) continue;
		const { shape: all, own } = cut(f, at, m);
		if (all.pts.length > FLOW_COUNTS.points[1]) break;
		if (apart(f, all) <= SAME) return { shape: put(all, own[span] + k), part: own[span] + k };
	}
	return { shape: one, part };
}
/** `f` without the point `i` to change it by, or why that stays. */
export function pointTaken(f: PathShape, i: number): PathShape | string {
	const n = f.pts.length;
	const closed = isClosed(f);
	if (!closed && (i === 0 || i === n - 1))
		return "An end stays. Rub it out to make the line shorter";
	const bare = f.pts.map((q, k) => {
		if (k !== i) return q;
		const { put: _, sharp: __, ...rest } = q;
		return rest;
	});
	const { sharp } = f.pts[i];
	const without = { ...f, pts: bare };
	// It was put there and nothing else was done with it.
	if (!sharp && !keyPoints(without).includes(i)) return without;
	if (n <= (closed ? 3 : 2))
		return closed ? "A loop needs three points" : "A line needs two points";
	const gone = (g: PathShape) =>
		withPoints(
			g,
			g.pts.filter((_, k) => k !== i),
		);
	const keys = keyPoints(f);
	const at = keys.indexOf(i);
	if (at < 0) return gone(without);
	const [a, b] = [keys.at(at - 1) ?? 0, keys[(at + 1) % keys.length]];
	// What a hand drew on both sides of it goes along to where the line is without it.
	const between = (closed && b <= a ? b + n - a : b - a) - 2;
	if (between <= 0) return gone(without);
	const places = partPlaces(f);
	const way = sub(places[b], places[a]);
	const share = dot(sub(places[i], places[a]), way) / (dot(way, way) || 1);
	const to = add(places[a], way, Math.max(0, Math.min(1, share)));
	return gone(movePoints(without, sharesOf(f, [i], keys), sub(to, places[i])));
}
