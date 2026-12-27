/**
 * A line changed by drawing over it: the stretch between where the hand left
 * it and where it came back to it is the hand's from then on, met smoothly at
 * both ends. Where the hand does not come back, the line goes where it went,
 * and what it had beyond on that side is gone; from an end, that is a line
 * drawn on. Its width, its colours and its brush stay as they are along it.
 */

import { Bend } from "./along.js";
import { FLOW_COUNTS, type PathPoint, type PathShape, type Vec } from "./recipe.js";

/** Where the hand left the line and where it is back on it, counted in its points: 2.5 is half way from the third to the fourth. */
export interface DrawnOver {
	from: number;
	/** Null while it is not on it. */
	to: number | null;
}

type V = readonly number[];
const add = (a: V, b: V, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const apart = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const soft = (t: number) => t * t * (3 - 2 * t);

/** So much of what was drawn is drawn in to where it leaves the line, and to where it comes back. */
const MEETS = 0.3;
/** Over so little of a line, in its points, it begins at the end of it. */
const AT_END = 0.35;

/** What a point has besides its place and the way it faces, and what it is without. */
const SAYS = { w: 1, thick: 1, piece: 1, roll: 0, lean: 0, hue: 0.5 } as const;

/** `f` with `own`, a line in its space that was drawn over it, in the place of what that was drawn over. */
export function drawnOver(
	f: PathShape,
	own: readonly PathPoint[],
	{ from, to }: DrawnOver,
	/** How much higher the line itself is at such a place of it than where it was seen: one that hangs is drawn over as it hangs. */
	lift?: (u: number) => Vec,
): PathShape {
	if (lift && f.s.sag && (f.made ?? 1) > 1) return drawnOver(...asSeen(f, { from, to }, own, lift));
	return overDrawn(f, own, { from, to }, lift ?? (() => [0, 0, 0]));
}

/** With fewer points than this a line that hangs is not where they are between them. */
const FEW = 9;
/**
 * One that hangs no further than it is drawn to: through where it is seen, so
 * that what is drawn over it stays where the hand put it.
 */
function asSeen(
	f: PathShape,
	{ from, to }: DrawnOver,
	own: readonly PathPoint[],
	lift: (u: number) => Vec,
): Parameters<typeof drawnOver> {
	const n = f.pts.length;
	const loop = !!f.closed && n > 2;
	const top = loop ? n : n - 1;
	const by = n < FEW ? 4 : 1;
	const bend = new Bend();
	const count = loop ? top * by : top * by + 1;
	const pts = Array.from({ length: count }, (_, i): PathPoint => {
		const u = i / by;
		const { a, b, c, d, wa, wb, wc, wd } = bend.at(n, u / top, (k) => !!f.pts[k].sharp, loop);
		const p = [0, 1, 2].map(
			(q) => f.pts[a].p[q] * wa + f.pts[b].p[q] * wb + f.pts[c].p[q] * wc + f.pts[d].p[q] * wd,
		) as Vec;
		const { sharp, put, pen, ...near } = f.pts[Math.round(u) % n];
		const itself = i % by === 0;
		return {
			...near,
			...(itself && sharp ? { sharp } : {}),
			...(itself && put ? { put } : {}),
			...(itself && pen ? { pen } : {}),
			p: add(p, lift(u), -1),
		};
	});
	return [{ ...f, pts }, own, { from: from * by, to: to === null ? null : to * by }];
}

function overDrawn(
	f: PathShape,
	own: readonly PathPoint[],
	{ from, to }: DrawnOver,
	lift: (u: number) => Vec,
): PathShape {
	const { pts } = f;
	const n = pts.length;
	if (own.length < 2 || n < 2) return f;
	const loop = !!f.closed && n > 2;
	const top = loop ? n : n - 1;
	const bend = new Bend();
	const sharp = (i: number) => !!pts[i].sharp;
	const place = (u: number): Vec => {
		const { a, b, c, d, wa, wb, wc, wd } = bend.at(n, u / top, sharp, loop);
		return [0, 1, 2].map(
			(q) => pts[a].p[q] * wa + pts[b].p[q] * wb + pts[c].p[q] * wc + pts[d].p[q] * wd,
		) as Vec;
	};
	/** What the line says there of its width and the rest. */
	const says = (u: number): Partial<PathPoint> => {
		const x = loop ? ((u % n) + n) % n : Math.min(top, Math.max(0, u));
		const i = Math.min(Math.floor(x), n - 1);
		const [a, b] = [pts[i], pts[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]];
		const out: Partial<Record<keyof typeof SAYS, number>> = {};
		for (const key of Object.keys(SAYS) as (keyof typeof SAYS)[])
			if (a[key] !== undefined || b[key] !== undefined) {
				const was = a[key] ?? SAYS[key];
				out[key] = was + ((b[key] ?? SAYS[key]) - was) * (x - i);
			}
		return out;
	};

	const end = own[own.length - 1].p;
	let back = to;
	if (back === null && loop) {
		// Round one there is no end to run out at: it comes back where it is nearest.
		back = 0;
		for (let u = 0; u < top; u += 0.25)
			if (apart(place(u), end) < apart(place(back), end)) back = u;
	}
	let free = 0;
	if (back === null) {
		const ends = from < AT_END ? -1 : from > top - AT_END ? 1 : 0;
		free = ends || (apart(end, pts[n - 1].p) <= apart(end, pts[0].p) ? 1 : -1);
		back = free > 0 ? top : 0;
	}
	let ahead = free ? free > 0 : back >= from;
	if (loop) {
		// Which way round it went: where the hand's places are the nearer to what they are in place of.
		const off = (goes: number) => {
			let sum = 0;
			for (let k = 1; k < 8; k++) {
				const p = own[Math.round(((own.length - 1) * k) / 8)].p;
				let least = Number.POSITIVE_INFINITY;
				for (let j = 0; j <= 12; j++)
					least = Math.min(least, apart(p, place(from + (goes * j) / 12)));
				sum += least;
			}
			return sum;
		};
		const on = (((back - from) % n) + n) % n;
		ahead = off(on) <= off(on - n);
		back = ahead ? from + on : from + on - n;
	}
	const [lo, hi] = ahead ? [from, back] : [back, from];
	const taken = ahead ? [...own] : [...own].reverse();
	const [meetsLow, meetsHigh] = [free >= 0, free <= 0];
	const drawn = taken.map((q, i) => ({
		...q,
		p: add(q.p, lift(lo + ((hi - lo) * i) / (taken.length - 1))),
	}));

	const far = [0];
	for (let i = 1; i < drawn.length; i++) far.push(far[i - 1] + apart(drawn[i].p, drawn[i - 1].p));
	const whole = far[far.length - 1] || 1;
	const last = drawn.length - 1;
	const atLow = meetsLow ? add(place(lo), drawn[0].p, -1) : null;
	const atHigh = meetsHigh ? add(place(hi), drawn[last].p, -1) : null;
	const mid = drawn.map((q, i): PathPoint => {
		const t = far[i] / whole;
		let { p } = q;
		if (atLow) p = add(p, atLow, soft(Math.max(0, 1 - t / MEETS)));
		if (atHigh) p = add(p, atHigh, soft(Math.max(0, 1 - (1 - t) / MEETS)));
		return { p, ...(q.n ? { n: q.n } : {}), ...says(lo + (hi - lo) * t) };
	});

	// Points right beside where it meets would make a kink of it.
	const gap = (whole / Math.max(1, last)) * 0.5;
	const clear = (i: number, at: Vec | null) => !at || apart(pts[((i % n) + n) % n].p, at) > gap;
	const [low, high] = [meetsLow ? mid[0].p : null, meetsHigh ? mid[last].p : null];
	const kept: PathPoint[] = [];
	const after: PathPoint[] = [];
	if (loop) {
		// All the way round from where it is back on it to where it left it.
		for (let i = Math.ceil(hi); i <= Math.floor(lo + n); i++)
			if (clear(i, low) && clear(i, high)) after.push(pts[i % n]);
	} else {
		if (meetsLow) for (let i = 0; i < lo; i++) if (i === 0 || clear(i, low)) kept.push(pts[i]);
		if (meetsHigh)
			for (let i = Math.floor(hi) + 1; i < n; i++)
				if (i === n - 1 || clear(i, high)) after.push(pts[i]);
		// It was left at the very end of it, or is back on that.
		if (low && kept.length === 1 && apart(kept[0].p, low) < gap) kept.pop();
		if (high && after.length === 1 && apart(after[0].p, high) < gap) after.pop();
	}
	const room = FLOW_COUNTS.points[1] - kept.length - after.length;
	const each = Math.max(1, last / Math.max(1, room - 1));
	const less: PathPoint[] = [];
	for (let k = 0; k <= last + 1e-6; k += each) less.push(mid[Math.round(k)]);
	const { parted: _, hung: __, ...rest } = f;
	return { ...rest, pts: [...kept, ...less, ...after] };
}
