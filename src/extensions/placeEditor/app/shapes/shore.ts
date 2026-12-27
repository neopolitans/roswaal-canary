/**
 * What foam lies against: the shore, the wall or the post beside where it was
 * drawn. It is looked for once, as the pen is lifted, with rays level over the
 * water.
 */

import type { Vec } from "../../../../core/flow/recipe.js";
import { add, dot, length, scaled, sub, unit, type V3 } from "./strokes.js";

/** Where a ray from `from` along the unit `way` first meets something that is not water, and how that faces; null for nothing within `most`. */
export type Feel = (from: V3, way: V3, most: number) => { t: number; n: V3 } | null;

/** So far over the water, studs: over the waves of it, and over foam that lies there. */
const OVER = 0.45;
/** Rays along one stroke, either side. */
const MOST = 32;
const over = (p: V3): Vec => [p[0], p[1] + OVER, p[2]];
/** `n` made level; null for what faces up or down. */
const level = (n: V3): Vec | null => {
	const l = Math.hypot(n[0], n[2]);
	return l > 0.15 ? [n[0] / l, 0, n[2] / l] : null;
};

/**
 * A line drawn beside something, laid along that: its points on its edge, and
 * the side of the line the water is on. Null where nothing is near most of it.
 */
export function alongShore(
	pts: readonly V3[],
	reach: number,
	feel: Feel,
): { pts: Vec[]; side: "left" | "right" } | null {
	const n = Math.min(pts.length, MOST);
	if (n < 2) return null;
	const some = Array.from(
		{ length: n },
		(_, i) => pts[Math.round((i * (pts.length - 1)) / (n - 1))],
	);
	const ways = some.map((_, i) => {
		const w = level(sub(some[Math.min(n - 1, i + 1)], some[Math.max(0, i - 1)]));
		// To the right of the way it goes, from above.
		return w && ([-w[2], 0, w[0]] as Vec);
	});
	const looked = ([1, -1] as const).map((to) => {
		const far = some.map((p, i) => {
			const w = ways[i];
			return w ? (feel(over(p), scaled(w, to), reach)?.t ?? null) : null;
		});
		return { to, far, met: far.filter((t) => t !== null).length };
	});
	const [a, b] = looked;
	const sum = (far: (number | null)[]) => far.reduce<number>((s, t) => s + (t ?? reach), 0);
	const near = a.met === b.met ? (sum(a.far) <= sum(b.far) ? a : b) : a.met > b.met ? a : b;
	if (near.met < n / 2) return null;
	/** How far off its edge is at each, as those beside it say where it met nothing itself. */
	const off = near.far.map((t, i) => {
		if (t !== null) return t;
		for (let k = 1; k < n; k++) {
			const [before, after] = [near.far[i - k] ?? null, near.far[i + k] ?? null];
			if (before !== null && after !== null) return (before + after) / 2;
			if (before !== null || after !== null) return (before ?? after) as number;
		}
		return 0;
	});
	return {
		pts: some.map((p, i) => add(p, scaled(ways[i] ?? [0, 0, 0], near.to), off[i]) as Vec),
		side: near.to === 1 ? "left" : "right",
	};
}

/** How what is beside a line climbs, on its `side`: how much for each stud in, and how far over the line it is where it begins. Looked at `far` in and much nearer; null where nothing is there. */
export function climbs(
	pts: readonly V3[],
	side: "left" | "right",
	far: number,
	feel: Feel,
): { rise: number; up: number } | null {
	const to = side === "left" ? -1 : 1;
	const near = far * 0.2;
	const all = [0.2, 0.35, 0.5, 0.65, 0.8].flatMap((t) => {
		const i = Math.max(1, Math.min(pts.length - 1, Math.round(t * (pts.length - 1))));
		const way = level(sub(pts[i], pts[i - 1]));
		if (!way) return [];
		const [low, high] = [near, far].map((off) => {
			const at = add(add(pts[i], [-way[2] * to, 0, way[0] * to], off), [0, 1, 0], far);
			const hit = feel(at, [0, -1, 0], far);
			return hit ? far - hit.t : null;
		});
		if (high === null) return [];
		const rise = Math.max(0, high - (low ?? 0)) / (low === null ? far : far - near);
		return [{ rise, up: Math.max(0, high - rise * far) }];
	});
	return all.length > 0 ? all.sort((a, b) => a.rise - b.rise)[all.length >> 1] : null;
}

/** Rays round a place. */
const ROUND = 20;
const roundFrom = (p: V3, reach: number, feel: Feel) =>
	Array.from({ length: ROUND }, (_, i) => {
		const a = (i / ROUND) * 2 * Math.PI;
		const way: Vec = [Math.cos(a), 0, Math.sin(a)];
		const hit = feel(over(p), way, reach);
		const n = hit && level(hit.n);
		return hit && n ? [{ t: hit.t, n, at: add(p, way, hit.t) as Vec }] : [];
	})
		.flat()
		.sort((a, b) => a.t - b.t);

/** What stands in the water by `p`: its middle, and how far it is from there to its side. Null where nothing does, or it is no post but a wall. */
export function postBy(p: V3, reach: number, feel: Feel): { p: Vec; r: number } | null {
	const [near] = roundFrom(p, reach, feel);
	if (!near) return null;
	/** From one side to the other along `way`, through `at`: from well outside it on both. */
	const across = (at: V3, way: V3): [V3, number] | null => {
		const far = reach * 2;
		const ends = [1, -1].map((to) => {
			const back = feel(over(add(at, scaled(way, to), far)), scaled(way, -to), far * 2);
			return back && add(add(at, scaled(way, to), far), scaled(way, to), -back.t);
		});
		if (!ends[0] || !ends[1]) return null;
		const l = dot(sub(ends[0], ends[1]), way);
		return l > 0.05 && l < far ? [scaled(add(ends[0], ends[1]), 0.5), l] : null;
	};
	const one = across(add(near.at, near.n, -0.05), near.n);
	if (!one) return null;
	const two = across(one[0], [-near.n[2], 0, near.n[0]]);
	if (!two) return null;
	const [m, l] = two;
	return { p: [m[0], p[1], m[2]], r: Math.max(one[1], l) / 2 };
}

/** The corner two walls by `p` make, and the way out of it; null where there are not two. */
export function cornerBy(p: V3, reach: number, feel: Feel): { p: Vec; way: Vec } | null {
	const all = roundFrom(p, reach, feel);
	const [a] = all;
	const b = a && all.find((one) => dot(one.n, a.n) < 0.5);
	if (!b) return null;
	// Where the two lines on the water cross.
	const by = a.n[0] * b.n[2] - a.n[2] * b.n[0];
	if (Math.abs(by) < 0.3) return null;
	const [c, d] = [dot(a.at, [a.n[0], 0, a.n[2]]), dot(b.at, [b.n[0], 0, b.n[2]])];
	const at: Vec = [(c * b.n[2] - d * a.n[2]) / by, p[1], (a.n[0] * d - b.n[0] * c) / by];
	if (length(sub(at, p)) > reach * 1.5) return null;
	return { p: at, way: unit(add(a.n, b.n)) as Vec };
}
