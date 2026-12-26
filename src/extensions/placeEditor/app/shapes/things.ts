/**
 * What a line can be wound round, of which a hand is over one part: that post,
 * beam or rail, with what clasps it, and no more of the place; the line or the
 * stack of rings a shape is; and a Model built of many small parts as a whole.
 */

import type { FlowShape, Vec } from "../../../../core/flow/recipe.js";
import type { Standing } from "../../../../core/flow/tie.js";
import { outOf, shapeAxes } from "../../../../core/flow/transform.js";
import type { Thing } from "../../../../core/flow/wind.js";
import { add, cross, dot, length, sub, unit, type V3, widest } from "./strokes.js";

const UP: Vec = [0, 1, 0];
/** A part at least so many times as long as it is wide goes one way. */
const GOES = 1.4;
/** What clasps a part reaches no further than so many times as far out as it does, and a little, studs. */
const CLASPS = { times: 1.55, studs: 0.3 };
/** What stands this near to it, studs, is in a line's way. */
const NEAR = 0.35;
/** The most that is looked at as in the way. */
const MOST = 80;

/** How far `q` reaches either way along `way`, studs. */
const half = ({ x, y, z, s }: Standing, way: V3): number =>
	(Math.abs(dot(x, way)) * s[0] + Math.abs(dot(y, way)) * s[1] + Math.abs(dot(z, way)) * s[2]) / 2;

/** The way a part goes, where it goes one way more than another; null for a cube, a tile or a ball. */
function wayOf({ x, y, z, s, g }: Standing): Vec | null {
	if (g === 3) return null;
	// A cylinder's is along its middle, unless it is a disc.
	if (g === 2) return s[0] > s[1] * 0.8 ? x : null;
	const ways = [x, y, z].map((way, i) => ({ way, long: s[i] })).sort((a, b) => b.long - a.long);
	return ways[0].long > ways[1].long * GOES ? ways[0].way : null;
}

/** `own`, one part, with those of `near` that clasp it; and those that stand in the way of a line round it. Null for one that goes no way. */
export function partThing(own: Standing, near: readonly Standing[]): Thing | null {
	const axis = wayOf(own);
	if (!axis) return null;
	const x = unit(cross(Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : UP, axis));
	const ways = [x, cross(x, axis)] as const;
	const pieces = [own];
	const beside: Standing[] = [];
	const long = half(own, axis);
	for (const q of near) {
		if (length(sub(q.p, own.p)) < 1e-4 && q.s.every((v, i) => Math.abs(v - own.s[i]) < 1e-4))
			continue;
		const d = sub(q.p, own.p);
		const touches = [axis, ...ways].every(
			(way) => Math.abs(dot(d, way)) < half(own, way) + half(q, way) + NEAR,
		);
		if (!touches) continue;
		const clasps = ways.every(
			(way) => Math.abs(dot(d, way)) + half(q, way) < half(own, way) * CLASPS.times + CLASPS.studs,
		);
		// One that goes on from its end is more of it.
		if (clasps && Math.abs(dot(d, axis)) - half(q, axis) < long + 0.05) pieces.push(q);
		else if (beside.length < MOST) beside.push(q);
	}
	return { pieces, axis, beside };
}

/** Many small parts as one thing that stands. */
export const heapThing = (pieces: readonly Standing[]): Thing | null =>
	pieces.length > 0 ? { pieces, axis: UP } : null;

/** The shape `f`, of `pieces`, near `at`: a line as it goes there, rings by the way they are stacked. */
export function shapeThing(f: FlowShape, pieces: readonly Standing[], at: V3): Thing | null {
	if (f.type === "rings") return { pieces, axis: shapeAxes(f)[1] };
	if (f.type !== "path") return null;
	const pts = f.pts.map(({ p }) => outOf(f, p));
	let near = 0;
	pts.forEach((p, i) => {
		if (length(sub(p, at)) < length(sub(pts[near], at))) near = i;
	});
	const [a, b] = [pts[Math.max(0, near - 1)], pts[Math.min(pts.length - 1, near + 1)]];
	const run = sub(b, a);
	if (length(run) < 1e-6) return null;
	const axis = unit(run);
	const reach = Math.max(4, widest(f.s) * 5);
	const middle = add(pts[near], [0, 0, 0]);
	const own = pieces.filter((q) => length(sub(q.p, middle)) < reach + half(q, axis));
	return own.length > 0 ? { pieces: own, axis } : null;
}
