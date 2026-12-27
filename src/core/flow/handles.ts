/**
 * Which points of a line a hand is given to change it by. A line that was
 * drawn has as many as it takes to be the one the hand drew, a dozen or more
 * for a string between two posts. What matters of it is where it begins and
 * ends, its corners, the places it bends round, and any that somebody put
 * there: the rest go along with those that are moved, less the nearer they are
 * to one that is not.
 */

import type { PathShape, Vec } from "./recipe.js";

/** The most there are of those that are no corner; and how far off the line through the others one is, of how large it all is, to be one. */
const MOST = 7;
const BENDS = 0.09;

type V = readonly number[];
const sub = (a: V, b: V): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: V) => Math.hypot(a[0], a[1], a[2]);

/** How far `p` is from the way from `a` to `b`. */
function offWay(p: V, a: V, b: V): number {
	const way = sub(b, a);
	const from = sub(p, a);
	const l = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
	const t = l
		? Math.min(1, Math.max(0, (from[0] * way[0] + from[1] * way[1] + from[2] * way[2]) / l))
		: 0;
	return Math.hypot(from[0] - way[0] * t, from[1] - way[1] * t, from[2] - way[2] * t);
}

/** Those points of `f`, by their places in it, in order. */
export function keyPoints(f: Pick<PathShape, "pts" | "closed">): number[] {
	const { pts } = f;
	const n = pts.length;
	const loop = !!f.closed && n > 2;
	const at = (i: number): V => pts[i % n].p;
	const low = [0, 1, 2].map((q) => Math.min(...pts.map(({ p }) => p[q])));
	const high = [0, 1, 2].map((q) => Math.max(...pts.map(({ p }) => p[q])));
	const large = long(sub(high, low));
	const keys = new Set(pts.flatMap(({ sharp, put }, i) => (sharp || put ? [i] : [])));
	const corners = keys.size;
	if (loop) {
		// Round one there is no end to begin at: the point furthest from another, and that.
		const from = keys.size > 0 ? [...keys][0] : 0;
		keys.add(from);
		let far = from;
		for (let i = 0; i < n; i++)
			if (long(sub(at(i), at(from))) > long(sub(at(far), at(from)))) far = i;
		keys.add(far);
	} else {
		keys.add(0);
		keys.add(n - 1);
	}
	// The furthest off the way between those there are, one after another.
	while (keys.size < MOST + corners) {
		const all = [...keys].sort((a, b) => a - b);
		if (loop) all.push(all[0] + n);
		let best = -1;
		let most = large * BENDS;
		for (let k = 1; k < all.length; k++)
			for (let i = all[k - 1] + 1; i < all[k]; i++) {
				const off = offWay(at(i), at(all[k - 1]), at(all[k]));
				if (off > most) [best, most] = [i, off];
			}
		if (best < 0) break;
		keys.add(best % n);
	}
	return [...keys].sort((a, b) => a - b);
}

/** How much each point of `f` goes along as `moved` of its points are moved and the others of `keys` stay. */
export function sharesOf(
	f: Pick<PathShape, "pts" | "closed">,
	moved: readonly number[],
	keys: readonly number[],
): number[] {
	const n = f.pts.length;
	const loop = !!f.closed && n > 2;
	const stops = [...new Set([...keys, ...moved])].sort((a, b) => a - b);
	const share = new Array<number>(n).fill(0);
	const value = (i: number) => (moved.includes(i % n) ? 1 : 0);
	for (const i of stops) share[i] = value(i);
	if (stops.length === 0) return share;
	if (loop) stops.push(stops[0] + n);
	for (let k = 1; k < stops.length; k++) {
		const [a, b] = [stops[k - 1], stops[k]];
		const far = [0];
		for (let i = a + 1; i <= b; i++)
			far.push(far[far.length - 1] + long(sub(f.pts[i % n].p, f.pts[(i - 1) % n].p)));
		for (let i = a + 1; i < b; i++) {
			const t = far[i - a] / (far[far.length - 1] || 1);
			share[i % n] = value(a) + (value(b) - value(a)) * t * t * (3 - 2 * t);
		}
	}
	return share;
}
