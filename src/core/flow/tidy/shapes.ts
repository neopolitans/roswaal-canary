/**
 * The clean shapes a line drawn by hand may be meant as, as plain data: the
 * places along one, one sized and turned as the pen goes on, one made even,
 * and the points it is changed by.
 */

import {
	across,
	along,
	corner,
	far,
	lengths,
	middle,
	minus,
	mix,
	plus,
	RAD,
	round,
	type Spot,
	sides,
	spun,
	TURN,
	times,
	turned,
	way,
	within,
} from "./plane.js";

export interface CleanLine {
	kind: "line";
	/** Its two ends. */
	p: Spot[];
}
/** Straight pieces from corner to corner, open. */
export interface CleanPath {
	kind: "path";
	p: Spot[];
}
/** Straight pieces from corner to corner and back to the first. */
export interface CleanPolygon {
	kind: "polygon";
	p: Spot[];
}
/** Smooth through its points. */
export interface CleanCurve {
	kind: "curve";
	p: Spot[];
	shut?: boolean;
}
/** Angles are in radians: where it begins, and how far round it goes from there. */
export interface CleanArc {
	kind: "arc";
	c: Spot;
	r: number;
	from: number;
	sweep: number;
}
/**
 * Two half widths, how far it is turned, where the hand began on it and which
 * way round it went. `sweep`: it is open, and goes only so far round from
 * there, the way its sign says; as `from`, in the angles of the circle it would
 * be if it were as wide as it is high.
 */
export interface CleanEllipse {
	kind: "ellipse";
	c: Spot;
	rx: number;
	ry: number;
	rot: number;
	from: number;
	turn: 1 | -1;
	sweep?: number;
}
export type CleanShape =
	| CleanLine
	| CleanPath
	| CleanPolygon
	| CleanCurve
	| CleanArc
	| CleanEllipse;

/** The ways a line likes to run where nothing says: the axes. */
export const LIKES: readonly number[] = [0, Math.PI / 2];
const ACROSS = Math.PI / 2;

export const isClosed = (s: CleanShape): boolean =>
	(s.kind === "ellipse" && s.sweep === undefined) ||
	s.kind === "polygon" ||
	(s.kind === "curve" && !!s.shut);

/** How far round an open arc, of a circle or of an ellipse, goes; 0 for anything else. */
const sweepOf = (s: CleanShape): number =>
	s.kind === "arc" || s.kind === "ellipse" ? Math.abs(s.sweep ?? 0) : 0;
/** A ring that is open: more than half of a circle, or of an ellipse. It is a thing round a middle, as a closed one is. */
export const isOpenRing = (s: CleanShape): boolean => sweepOf(s) > 185 * RAD;

/** An open line that bends as part of a ring does, so far that it is round to the eye. */
export const isRoundPart = (s: CleanShape): boolean => sweepOf(s) > 100 * RAD;

/** And so much of one that it goes round something, as no arch does. */
export const isMostOfRing = (s: CleanShape): boolean => sweepOf(s) > 195 * RAD;

/** An open ring closed. Null for what is none. */
export function ringClosed(s: CleanShape): CleanEllipse | null {
	if (!isOpenRing(s)) return null;
	if (s.kind === "arc") {
		const { c, r, from, sweep } = s;
		return { kind: "ellipse", c, rx: r, ry: r, rot: 0, from, turn: sweep > 0 ? 1 : -1 };
	}
	if (s.kind !== "ellipse") return null;
	const { sweep: _, ...whole } = s;
	return whole;
}

/** A closed ring, circle or ellipse, with only as much of it as `run` goes along. */
export function ringOpened(s: CleanEllipse, run: readonly Spot[]): CleanArc | CleanEllipse {
	if (cleanName(s) === "Circle") return arcAlong(s.c, (s.rx + s.ry) / 2, run);
	const angles = run.map((p) => {
		const [x, y] = minus(spun(p, s.c, -s.rot), s.c);
		return Math.atan2(y / s.ry, x / s.rx);
	});
	const sweep = angles.slice(1).reduce((sum, a, i) => sum + turned(angles[i], a), 0);
	return { ...s, from: angles[0], sweep, turn: sweep > 0 ? 1 : -1 };
}

/** The part of the circle round `c` that `run` goes along, from where it begins to where it ends. */
export function arcAlong(c: Spot, r: number, run: readonly Spot[]): CleanArc {
	let sweep = 0;
	for (let i = 1; i < run.length; i++) sweep += turned(way(c, run[i - 1]), way(c, run[i]));
	return { kind: "arc", c, r, from: way(c, run[0]), sweep };
}
/** Whether four corners are each within `most` degrees of a right one. */
export const isBox = (p: readonly Spot[], most: number): boolean =>
	p.length === 4 &&
	p.every((b, i) => Math.abs(corner(p[(i + 3) % 4], b, p[(i + 1) % 4]) - 90) < most);

/** How often a line round some corners goes about itself: once round a triangle, twice round a star drawn in one go. */
export function windings(p: readonly Spot[]): number {
	const n = p.length;
	const sum = p.reduce(
		(all, q, i) => all + turned(way(p[(i + n - 1) % n], q), way(q, p[(i + 1) % n])),
		0,
	);
	return Math.abs(Math.round(sum / TURN));
}

/** Whether corners go out and in by turns, each inner one bent the other way: a star of four points or more. */
export function isStar(p: readonly Spot[]): boolean {
	const n = p.length;
	if (n < 8 || n % 2) return false;
	const turns = p.map((q, i) => turned(way(p[(i + n - 1) % n], q), way(q, p[(i + 1) % n])));
	const [even, odd] = [0, 1].map((k) => turns.filter((_, i) => i % 2 === k));
	const bent = (out: readonly number[], in_: readonly number[]) =>
		Math.min(...out) > 60 * RAD && Math.max(...in_) < -15 * RAD;
	const back = (list: readonly number[]) => list.map((v) => -v);
	return (
		bent(even, odd) || bent(odd, even) || bent(back(even), back(odd)) || bent(back(odd), back(even))
	);
}

/** A star with its points as long as each other and as far apart. */
function evenStar(s: CleanPolygon): CleanPolygon {
	const n = s.p.length;
	const m = middle(s.p);
	const area = s.p.reduce((sum, p, i) => sum + across(minus(p, m), minus(s.p[(i + 1) % n], m)), 0);
	const turn = area > 0 ? 1 : -1;
	const mean = [0, 1].map(
		(k) => s.p.reduce((sum, p, i) => sum + (i % 2 === k ? far(p, m) : 0), 0) / (n / 2),
	);
	let sin = 0;
	let cos = 0;
	s.p.forEach((p, i) => {
		const a = way(m, p) - (turn * i * TURN) / n;
		sin += Math.sin(a);
		cos += Math.cos(a);
	});
	const a = Math.atan2(sin, cos);
	return { ...s, p: s.p.map((_, i) => round(m, mean[i % 2], a + (turn * i * TURN) / n)) };
}

/** What a person calls it. */
export function cleanName(s: CleanShape): string {
	switch (s.kind) {
		case "line":
			return "Line";
		case "arc":
			return "Arc";
		case "path":
			return "Corners";
		case "curve":
			return "Curve";
		case "ellipse":
			if (s.sweep !== undefined) return "Open Ellipse";
			return Math.abs(s.rx - s.ry) < Math.max(s.rx, s.ry) * 0.02 ? "Circle" : "Ellipse";
	}
	const n = s.p.length;
	if (n === 4) {
		if (!isBox(s.p, 1)) return "Four sides";
		const [wide, high] = sides(s.p);
		return Math.abs(wide - high) < wide * 0.02 ? "Square" : "Rectangle";
	}
	if (isStar(s.p) || (n > 4 && windings(s.p) > 1)) return "Star";
	return n === 3 ? "Triangle" : n === 5 ? "Pentagon" : n === 6 ? "Hexagon" : "Polygon";
}

const ringAt = (s: CleanEllipse, a: number): Spot => {
	const x = Math.cos(a) * s.rx;
	const y = Math.sin(a) * s.ry;
	const cos = Math.cos(s.rot);
	const sin = Math.sin(s.rot);
	return [s.c[0] + x * cos - y * sin, s.c[1] + x * sin + y * cos];
};

/** A place along a clean shape, `u` of the way along it, 0 to 1. */
export interface AlongClean {
	p: Spot;
	u: number;
	corner?: true;
}

/** The places along straight pieces: some close by each corner, so that a smooth line through them all keeps it. */
function straights(p: readonly Spot[], loop: boolean, step: number, n: number): AlongClean[] {
	const out: AlongClean[] = [];
	const put = (at: Spot, isCorner = false) =>
		out.push({ p: at, u: 0, ...(isCorner ? { corner: true as const } : {}) });
	const run = loop ? [...p, p[0]] : p;
	const long = lengths(run)[run.length - 1];
	for (let i = 0; i < run.length - 1; i++) {
		const a = run[i];
		const b = run[i + 1];
		const own = far(a, b);
		const some = Math.max(1, Math.round(n ? (n * own) / long : own / step));
		const near = Math.min(0.08, (long * 0.0035) / (own || 1));
		put(a, loop || i > 0);
		if (i || loop) put(mix(a, b, near));
		for (let j = 1; j < some; j++) put(mix(a, b, j / some));
		if (i < run.length - 2 || loop) put(mix(a, b, 1 - near));
	}
	put(run[run.length - 1], loop);
	return out;
}

/** The place `t` along from `b` to `c`, smooth from `a` on to `d`: the knots stand as far apart as the root of their distance. */
function smoothAt(a: Spot, b: Spot, c: Spot, d: Spot, share: number): Spot {
	const t1 = Math.sqrt(far(a, b)) || 1e-6;
	const t2 = t1 + (Math.sqrt(far(b, c)) || 1e-6);
	const t3 = t2 + (Math.sqrt(far(c, d)) || 1e-6);
	const t = t1 + (t2 - t1) * share;
	const mid = (p: Spot, q: Spot, x: number, y: number): Spot =>
		plus(times(p, (y - t) / (y - x)), times(q, (t - x) / (y - x)));
	const ab = mid(a, b, 0, t1);
	const bc = mid(b, c, t1, t2);
	const cd = mid(c, d, t2, t3);
	return mid(mid(ab, bc, 0, t2), mid(bc, cd, t1, t3), t1, t2);
}

function smooth({ p, shut }: CleanCurve, n: number): AlongClean[] {
	const some = p.length;
	const spans = shut ? some : some - 1;
	const at = (i: number): Spot => {
		if (shut) return p[(i + some) % some];
		if (i < 0) return minus(times(p[0], 2), p[1]);
		return i >= some ? minus(times(p[some - 1], 2), p[some - 2]) : p[i];
	};
	const each = Math.max(6, Math.ceil((n || 48) / spans));
	const out: AlongClean[] = [];
	for (let i = 0; i < spans; i++)
		for (let j = 0; j < each; j++)
			out.push({ p: smoothAt(at(i - 1), at(i), at(i + 1), at(i + 2), j / each), u: 0 });
	out.push({ p: shut ? p[0] : p[some - 1], u: 0 });
	return out;
}

/**
 * The places along `s` from where the hand began, the way it went: about
 * `step` apart, or `n` of them. A closed one ends where it starts.
 */
export function traceClean(s: CleanShape, step: number, n = 0): AlongClean[] {
	const many = (long: number) => n || within(Math.ceil(long / step), 2, 400);
	const turns = (some: number, at: (share: number) => Spot): AlongClean[] =>
		Array.from({ length: some + 1 }, (_, i) => ({ p: at(i / some), u: 0 }));
	let out: AlongClean[];
	if (s.kind === "line" || s.kind === "path" || s.kind === "polygon")
		out = straights(s.p, s.kind === "polygon", step, n);
	else if (s.kind === "curve") out = smooth(s, n);
	else if (s.kind === "arc") {
		const round_ = Math.min(200, Math.ceil(Math.abs(s.sweep) / 0.13));
		out = turns(Math.max(n, round_, step ? many(Math.abs(s.sweep) * s.r) : 2), (share) =>
			round(s.c, s.r, s.from + s.sweep * share),
		);
	} else {
		const sweep = s.sweep ?? s.turn * TURN;
		const own = Math.ceil((48 * Math.abs(sweep)) / TURN);
		out = turns(Math.max(n, own, step ? many((Math.abs(sweep) * (s.rx + s.ry)) / 2) : 2), (share) =>
			ringAt(s, s.from + sweep * share),
		);
	}
	const at = lengths(out.map((q) => q.p));
	const long = at[at.length - 1] || 1;
	out.forEach((q, i) => {
		q.u = at[i] / long;
	});
	return out;
}

export const middleOf = (s: CleanShape): Spot => ("c" in s ? s.c : middle(s.p));

/** `s` turned by `a` and `k` times as large, its places moved by `to`. */
function moved(s: CleanShape, to: (p: Spot) => Spot, a: number, k: number): CleanShape {
	if (s.kind === "arc") return { ...s, c: to(s.c), r: s.r * k, from: s.from + a };
	if (s.kind === "ellipse") return { ...s, c: to(s.c), rx: s.rx * k, ry: s.ry * k, rot: s.rot + a };
	return { ...s, p: s.p.map(to) };
}

/**
 * `s` as the pen, still down, went from `was` to `to`: an open shape follows
 * it from its start, a ring from its middle, closed or not, and a line runs to it.
 */
export function followed(s: CleanShape, was: Spot, to: Spot): CleanShape {
	if (s.kind === "line") return { ...s, p: [s.p[0], plus(s.p[1], minus(to, was))] };
	const about = isClosed(s) || isOpenRing(s) ? middleOf(s) : traceClean(s, 0, 8)[0].p;
	const v = minus(was, about);
	const w = minus(to, about);
	const long = Math.hypot(...v);
	if (long < 1e-9 || Math.hypot(...w) < 1e-9) return s;
	const a = turned(Math.atan2(v[1], v[0]), Math.atan2(w[1], w[0]));
	const k = within(Math.hypot(...w) / long, 0.05, 20);
	return moved(s, (p) => spun(p, about, a, k), a, k);
}

/** A line as long as it was, run at the angle `a` from its start. */
const lineAt = (s: CleanLine, a: number): CleanLine => ({
	...s,
	p: [s.p[0], round(s.p[0], far(s.p[0], s.p[1]), a)],
});

/** The one of `ways`, either way along it, that `a` is nearest to and within `most` of. */
export function liked(a: number, ways: readonly number[], most: number): number | null {
	let best: number | null = null;
	let least = most;
	for (const one of ways)
		for (const b of [one, one + Math.PI]) {
			const off = Math.abs(turned(a, b));
			if (off < least) {
				least = off;
				best = b;
			}
		}
	return best;
}

/** A line that nearly runs one of `ways`, made to: `most` is how nearly, in radians. */
export function leaned(s: CleanShape, ways = LIKES, most = 4 * RAD): CleanShape {
	if (s.kind !== "line") return s;
	const a = liked(way(s.p[0], s.p[1]), ways, most);
	return a === null ? s : lineAt(s, a);
}

/** Every corner as far from the middle and as far round it as the next; it stands on a side if it nearly does. */
export function evenPolygon(s: CleanPolygon, ways = LIKES): CleanPolygon {
	const n = s.p.length;
	const m = middle(s.p);
	const r = s.p.reduce((sum, p) => sum + far(p, m), 0) / n;
	const area = s.p.reduce((sum, p, i) => sum + across(minus(p, m), minus(s.p[(i + 1) % n], m)), 0);
	const often = n > 4 ? Math.max(1, windings(s.p)) : 1;
	const turn = (area > 0 ? 1 : -1) * often;
	let sin = 0;
	let cos = 0;
	s.p.forEach((p, i) => {
		const a = way(m, p) - (turn * i * TURN) / n;
		sin += Math.sin(a);
		cos += Math.cos(a);
	});
	let a = Math.atan2(sin, cos);
	// One that crosses itself has no side to stand on.
	if (often > 1) return { ...s, p: s.p.map((_, i) => round(m, r, a + (turn * i * TURN) / n)) };
	const side = a + (turn * Math.PI) / n + ACROSS;
	let off = 9;
	for (const one of [...ways, ...ways.map((w) => w + ACROSS)])
		for (let i = 0; i < n; i++) {
			const by = turned(side, one + (i * TURN) / n);
			if (Math.abs(by) < Math.abs(off)) off = by;
		}
	if (Math.abs(off) < 12 * RAD) a += off;
	return { ...s, p: s.p.map((_, i) => round(m, r, a + (turn * i * TURN) / n)) };
}

/** `s` made even: a circle, a square, an even triangle, a line at steps of 15 degrees from the first of `ways`. */
export function perfected(s: CleanShape, ways = LIKES): CleanShape {
	const base = ways[0] ?? 0;
	const step = 15 * RAD;
	const stepped = (a: number) => base + Math.round((a - base) / step) * step;
	switch (s.kind) {
		case "line":
			return lineAt(s, stepped(way(s.p[0], s.p[1])));
		case "path": {
			const p = [s.p[0]];
			for (let i = 1; i < s.p.length; i++)
				p.push(round(p[i - 1], far(s.p[i], s.p[i - 1]), stepped(way(s.p[i - 1], s.p[i]))));
			return { ...s, p };
		}
		case "arc": {
			const eighth = Math.PI / 4;
			const eighths = within(Math.round(Math.abs(s.sweep) / eighth), 1, 7);
			const sweep = Math.sign(s.sweep) * eighths * eighth;
			return { ...s, sweep, from: stepped(s.from + s.sweep / 2 - sweep / 2) };
		}
		case "ellipse": {
			const r = (s.rx + s.ry) / 2;
			const from = s.from + s.rot;
			if (s.sweep !== undefined) return { kind: "arc", c: s.c, r, from, sweep: s.sweep };
			return { ...s, rx: r, ry: r, from, rot: 0 };
		}
		case "polygon":
			return isStar(s.p) ? evenStar(s) : evenPolygon(s, ways);
		case "curve":
			return s;
	}
}

/** Which of its four outermost places an ellipse has: all, or those that an open one goes over. */
const quartersOf = ({ from, sweep }: CleanEllipse): number[] =>
	[0, 1, 2, 3].filter((i) => {
		if (sweep === undefined) return true;
		const on = ((i * ACROSS - from) * Math.sign(sweep)) % TURN;
		return (on + TURN) % TURN < Math.abs(sweep);
	});

/** The points a shape is changed by: of an open ellipse its two ends first. */
export function cleanPoints(s: CleanShape): Spot[] {
	if (s.kind === "arc") return [0, 0.5, 1].map((t) => round(s.c, s.r, s.from + s.sweep * t));
	if (s.kind === "ellipse") {
		const ends = s.sweep === undefined ? [] : [s.from, s.from + s.sweep];
		return [...ends, ...quartersOf(s).map((i) => i * ACROSS)].map((a) => ringAt(s, a));
	}
	return s.p.map(([x, y]) => [x, y]);
}

/** The arc through three places, or none where they lie on a line. */
function arcThrough(s: CleanArc, [a, b, c]: Spot[]): CleanArc {
	const ab = minus(b, a);
	const ac = minus(c, a);
	const d = 2 * across(ab, ac);
	if (Math.abs(d) < far(a, c) ** 2 * 0.02) return s;
	const mid = plus(
		a,
		times(
			[
				ac[1] * along(ab, ab) - ab[1] * along(ac, ac),
				ab[0] * along(ac, ac) - ac[0] * along(ab, ab),
			],
			1 / d,
		),
	);
	const from = way(mid, a);
	const left = across(ab, minus(c, b)) > 0;
	let sweep = turned(from, way(mid, c));
	if (left && sweep < 0) sweep += TURN;
	if (!left && sweep > 0) sweep -= TURN;
	return { ...s, c: mid, r: far(mid, a), from, sweep };
}

/** An open ellipse with its start, or its end, brought round to where `to` is seen from its middle: more or less open. */
function openedTo(s: CleanEllipse, i: number, to: Spot): CleanEllipse {
	const { from, sweep = 0 } = s;
	const [x, y] = minus(spun(to, s.c, -s.rot), s.c);
	const at = Math.atan2(y / s.ry, x / s.rx);
	const by = turned(i ? from + sweep : from, at);
	const next = i ? sweep + by : sweep - by;
	const sign = Math.sign(sweep) || 1;
	const kept = sign * within(next * sign, 10 * RAD, 355 * RAD);
	return { ...s, from: i ? from : from + sweep - kept, sweep: kept };
}

/** `s` with its point `i` of `cleanPoints` moved to `to`. A rectangle stays one, the corner across from it where it is. */
export function pulled(s: CleanShape, i: number, to: Spot): CleanShape {
	if (s.kind === "arc") {
		const p = cleanPoints(s);
		p[i] = to;
		return arcThrough(s, p);
	}
	if (s.kind === "ellipse") {
		if (s.sweep !== undefined && i < 2) return openedTo(s, i, to);
		const k = s.sweep === undefined ? i : quartersOf(s)[i - 2];
		const d = minus(to, s.c);
		const long = Math.max(Math.hypot(...d), 1e-6);
		const rot = Math.atan2(d[1], d[0]) - k * ACROSS;
		return k % 2 ? { ...s, ry: long, rot } : { ...s, rx: long, rot };
	}
	const p = s.p.slice();
	p[i] = to;
	if (s.kind === "polygon" && isBox(s.p, 1)) {
		const still = s.p[(i + 2) % 4];
		const a = way(still, s.p[(i + 1) % 4]);
		const v = minus(to, still);
		const wide: Spot = [Math.cos(a), Math.sin(a)];
		const high: Spot = [-wide[1], wide[0]];
		p[(i + 1) % 4] = plus(still, times(wide, along(v, wide)));
		p[(i + 3) % 4] = plus(still, times(high, along(v, high)));
	}
	return { ...s, p };
}
