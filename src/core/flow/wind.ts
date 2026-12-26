/**
 * A line wound round something that stands or lies there: a post, a beam, a
 * branch, the neck of a vase. A hand sees one side of it only. What it draws
 * across the front lies there; where it goes off the edge and comes back, the
 * way back goes behind; and so on along the thing, half a turn each time.
 *
 * What it goes round is cut across, all along: the line lies against the
 * least shape with no hollows that holds each cut, as a ribbon pulled tight
 * would, and goes round its corners in small arcs. Strands that would part
 * lie side by side there, and part again once they have left it.
 */

import { lockLuck, lockOut, lockSide } from "./locks.js";
import { lineFrames } from "./paths.js";
import type { Parted, PathPoint, PathShape, PathStyle, Vec } from "./recipe.js";
import { cutAt, type Flat, hullOf, type Standing } from "./tie.js";

type V = readonly number[];
const TURN = Math.PI * 2;
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const more = (a: V, b: V, k: number): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const long = (a: V) => Math.sqrt(dot(a, a));
const unit = (a: V): Vec => {
	const l = long(a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const between = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));
const soft = (t: number) => {
	const x = between(t, 0, 1);
	return x * x * (3 - 2 * x);
};

/** What a line goes round: its pieces, the way it goes, and pieces beside it that are in the line's way. */
export interface Thing {
	pieces: readonly Standing[];
	axis: Vec;
	beside?: readonly Standing[];
}

/** One cut across it: its corners in order, seen from the end of its axis, and its middle. */
interface Cut {
	round: Flat[];
	middle: Flat;
}
/** Cuts are taken so far apart along it, studs. */
const EACH = 0.25;
/** How far one stretch of an arc round a corner turns. */
const ARC = 0.42;

/** Something a line goes round, cut across wherever that is asked. */
export class Post {
	/** Its axis and two ways across, and the place they are counted from. */
	readonly a: Vec;
	private readonly x: Vec;
	private readonly z: Vec;
	private readonly o: Vec;
	/** From where to where along the axis there is any of it. */
	readonly low: number;
	readonly high: number;
	private readonly pieces: Standing[];
	private readonly beside: Standing[];
	private readonly cuts = new Map<number, Cut | null>();

	/** `gap`: how far off it the line is; `band`: how wide a line is that lies against it, studs. */
	constructor(
		{ pieces, axis, beside = [] }: Thing,
		private readonly gap: number,
		private readonly band: number,
	) {
		this.a = unit(axis);
		this.x = unit(cross(Math.abs(this.a[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], this.a));
		this.z = cross(this.x, this.a);
		this.o = pieces.reduce<Vec>((sum, q) => more(sum, q.p, 1 / pieces.length), [0, 0, 0]);
		const turned = (v: V): Vec => [dot(v, this.x), dot(v, this.a), dot(v, this.z)];
		const own = (q: Standing): Standing => ({
			...q,
			p: turned(sub(q.p, this.o)),
			x: turned(q.x),
			y: turned(q.y),
			z: turned(q.z),
		});
		this.pieces = pieces.map(own);
		this.beside = beside.map(own);
		let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
		for (const { p, x, y, z, s } of this.pieces) {
			const half = (Math.abs(x[1]) * s[0] + Math.abs(y[1]) * s[1] + Math.abs(z[1]) * s[2]) / 2;
			low = Math.min(low, p[1] - half);
			high = Math.max(high, p[1] + half);
		}
		this.low = low;
		this.high = high;
	}

	/** Where a place of the world is: across it, along it, across it. */
	own(p: V): Vec {
		return this.way(sub(p, this.o));
	}
	way(v: V): Vec {
		return [dot(v, this.x), dot(v, this.a), dot(v, this.z)];
	}
	world([u, h, v]: V): Vec {
		return more(more(more(this.o, this.x, u), this.a, h), this.z, v);
	}
	/** A way of its own as one of the world. */
	outward([u, h, v]: V): Vec {
		return more(more(more([0, 0, 0], this.x, u), this.a, h), this.z, v);
	}

	/** No further along than the line can lie on it whole. */
	private along(h: number): number {
		const half = Math.min(this.band / 2, (this.high - this.low) / 2);
		return between(h, this.low + half, this.high - half);
	}

	/** Cut across at `h`, by as much of it as the line is wide there; null where there is nothing. */
	cut(h: number): Cut | null {
		const k = Math.round(this.along(h) / EACH);
		let cut = this.cuts.get(k);
		if (cut !== undefined) return cut;
		const at = this.along(k * EACH);
		const found: Flat[] = [];
		for (const by of [-0.48, 0, 0.48])
			for (const q of this.pieces) cutAt(q, at + this.band * by, found);
		const hull = hullOf(found);
		cut = null;
		if (hull.length > 2) {
			const round = roundedOut(hull, this.gap);
			// The middle of its box, which a corner more or fewer does not move.
			const [xs, zs] = [round.map(([x]) => x), round.map(([, z]) => z)];
			const mid = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;
			cut = { round, middle: [mid(xs), mid(zs)] };
		}
		this.cuts.set(k, cut);
		return cut;
	}

	/** Where the line is at the turn `a` about its axis and `h` along it, `off` further out, and the way out of it there. */
	at(a: number, h: number, off = 0): { p: Vec; n: Vec } | null {
		const cut = this.cut(h);
		if (!cut) return null;
		const { round, middle } = cut;
		const [dx, dz] = [Math.cos(a), Math.sin(a)];
		for (let i = 0; i < round.length; i++) {
			const [p, q] = [round[i], round[(i + 1) % round.length]];
			const [ex, ez] = [q[0] - p[0], q[1] - p[1]];
			const [px, pz] = [p[0] - middle[0], p[1] - middle[1]];
			const by = dx * ez - dz * ex;
			if (Math.abs(by) < 1e-12) continue;
			const t = (px * ez - pz * ex) / by;
			const s = (px * dz - pz * dx) / by;
			if (t <= 0 || s < -1e-9 || s > 1 + 1e-9) continue;
			const l = Math.hypot(ex, ez) || 1;
			let n: Vec = [ez / l, 0, -ex / l];
			if (n[0] * dx + n[2] * dz < 0) n = [-n[0], 0, -n[2]];
			const place: Vec = [middle[0] + dx * t + n[0] * off, h, middle[1] + dz * t + n[2] * off];
			return { p: this.world(place), n: this.outward(n) };
		}
		return null;
	}

	/** The way out for `p`, a place of the world that is within the line that goes round it there, and as far as it is; null for one outside. */
	outOf(p: V): Vec | null {
		const [u, h, v] = this.own(p);
		if (h < this.low || h > this.high) return null;
		const cut = this.cut(h);
		if (!cut) return null;
		const { round } = cut;
		let least = Number.POSITIVE_INFINITY;
		let way: Vec = [0, 0, 0];
		for (let i = 0; i < round.length; i++) {
			const [a, b] = [round[i], round[(i + 1) % round.length]];
			const [x, z] = [b[0] - a[0], b[1] - a[1]];
			const l = Math.hypot(x, z) || 1;
			const deep = ((v - a[1]) * x - (u - a[0]) * z) / l;
			if (deep <= 0.005) return null;
			if (deep >= least) continue;
			least = deep;
			way = [(z / l) * deep, 0, (-x / l) * deep];
		}
		return this.outward(way);
	}

	/** The turns at which the cut at `h` has a corner. */
	corners(h: number): number[] {
		const cut = this.cut(h);
		if (!cut) return [];
		return cut.round.map(([x, z]) => Math.atan2(z - cut.middle[1], x - cut.middle[0]));
	}
	/** The turn about its axis that `p`, a place of the world, is at, and how far along. */
	turnAt(p: V): { a: number; h: number } | null {
		const [u, h, v] = this.own(p);
		const cut = this.cut(h);
		return cut && { a: Math.atan2(v - cut.middle[1], u - cut.middle[0]), h };
	}
	/** How far round it is there, studs. */
	around(h: number): number {
		const { round } = this.cut(h) ?? { round: [] };
		return round.reduce((sum, [x, z], i) => {
			const next = round[(i + 1) % round.length];
			return sum + Math.hypot(next[0] - x, next[1] - z);
		}, 0);
	}

	/** Whether a line at `p`, a place of the world, would go through something that stands beside it. */
	blocked(p: V): boolean {
		const own = this.own(p);
		return this.beside.some(({ p: q, x, y, z, s }) => {
			const d = sub(own, q);
			return [x, y, z].every((way, i) => {
				const over = (this.band / 2) * Math.abs(way[1]) + this.gap;
				return Math.abs(dot(d, way)) < s[i] / 2 + over;
			});
		});
	}
}

/** `hull` moved out by `gap`, going round its corners in arcs. */
function roundedOut(hull: readonly Flat[], gap: number): Flat[] {
	const out: Flat[] = [];
	const n = hull.length;
	hull.forEach((p, i) => {
		const [a, b] = [hull[(i + n - 1) % n], hull[(i + 1) % n]];
		const from = Math.atan2(a[0] - p[0], p[1] - a[1]);
		let by = Math.atan2(p[0] - b[0], b[1] - p[1]) - from;
		while (by < 0) by += TURN;
		while (by >= TURN) by -= TURN;
		// A side of something round is no corner: one place for it.
		if (by < 0.3) {
			const mid = from + by / 2;
			const far = gap / Math.cos(by / 2);
			out.push([p[0] + Math.cos(mid) * far, p[1] + Math.sin(mid) * far]);
			return;
		}
		const steps = Math.max(1, Math.ceil(by / ARC));
		for (let k = 0; k <= steps; k++) {
			const at = from + (by * k) / steps;
			out.push([p[0] + Math.cos(at) * gap, p[1] + Math.sin(at) * gap]);
		}
	});
	return out;
}

/** Where a hand's line is, as the thing it goes by has it. */
interface Pass {
	/** How far across it, as seen: -1 and 1 are its edges. */
	u: number;
	h: number;
	/** The turn about it in front there, and behind. */
	front: number;
	back: number;
	/** How far off its edge the hand is, studs; 0 on it. */
	off: number;
	/** How far off it is from the eye. */
	deep: number;
}

/** What is looked from. */
export interface From {
	eye: V;
	back: V;
}

/** `p`, a place somewhere along a ray from the eye, by `post`; null where that is seen from its end, or there is none of it. */
function passAt(post: Post, p: V, { eye, back }: From): Pass | null {
	const e = post.own(eye);
	const d = post.way(sub(p, eye));
	const flat = Math.hypot(d[0], d[2]);
	if (flat < 0.25 * long(d)) return null;
	// Nearest to the axis, which may bend: found twice.
	let middle: Flat = [0, 0];
	let t = 0;
	for (let k = 0; k < 2; k++) {
		t = ((middle[0] - e[0]) * d[0] + (middle[1] - e[2]) * d[2]) / flat ** 2;
		const cut = post.cut(e[1] + d[1] * t);
		if (!cut) return null;
		middle = cut.middle;
	}
	if (t <= 0) return null;
	const h = e[1] + d[1] * t;
	const cut = post.cut(h);
	if (!cut) return null;
	// The way to the right as it is seen, and the way to the eye.
	const f = [-d[0] / flat, -d[2] / flat];
	const r = [f[1], -f[0]];
	const v = (e[0] + d[0] * t - middle[0]) * r[0] + (e[2] + d[2] * t - middle[1]) * r[1];
	let [low, high] = [0, 0];
	for (const [x, z] of cut.round) {
		const w = (x - middle[0]) * r[0] + (z - middle[1]) * r[1];
		low = Math.min(low, w);
		high = Math.max(high, w);
	}
	const on = between(v, low * 0.999, high * 0.999);
	let [near, far] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
	cut.round.forEach(([x, z], i) => {
		const [x2, z2] = cut.round[(i + 1) % cut.round.length];
		const [a, b] = [
			(x - middle[0]) * r[0] + (z - middle[1]) * r[1],
			(x2 - middle[0]) * r[0] + (z2 - middle[1]) * r[1],
		];
		if ((a - on) * (b - on) > 0) return;
		const k = Math.abs(b - a) < 1e-9 ? 0 : (on - a) / (b - a);
		const g = (px: number, pz: number) => (px - middle[0]) * f[0] + (pz - middle[1]) * f[1];
		const at = g(x, z) * (1 - k) + g(x2, z2) * k;
		near = Math.max(near, at);
		far = Math.min(far, at);
	});
	const turn = (g: number) => Math.atan2(r[1] * on + f[1] * g, r[0] * on + f[0] * g);
	const at = post.world([middle[0], h, middle[1]]);
	return {
		u: v > 0 ? v / (high || 1) : v / (-low || 1),
		h,
		front: turn(near),
		back: turn(far),
		off: Math.max(0, v - high, low - v),
		deep: -dot(sub(at, eye), back),
	};
}

/** How a hand's line goes by a thing: which of its places are on it, and where it turns back at an edge. */
export interface Course {
	passes: (Pass | null)[];
	/** The first place on it and the last, and those where it turned back. */
	from: number;
	to: number;
	turns: number[];
	/** The edge it comes over first, or begins nearer to, -1 or 1. */
	side: number;
}

/** So far across it a hand has to have been for it to have gone over it, and past its edge for it to come back behind. */
const OVER = 0.35;
/** No further on along it in one turn than so many times as wide as it is. */
const STEEP = 1.6;
/** How far off its edge a hand may turn, of how wide the thing is, or studs for each stud it is from the eye. */
const TURNS = { wide: 1.6, seen: 0.11 };

/** How the line through `places` goes by `post`; null where it does not go over it. */
export function courseOf(post: Post, places: readonly V[], from: From): Course | null {
	const passes = places.map((p) => passAt(post, p, from));
	const wide = (p: Pass) => {
		const cut = post.cut(p.h);
		if (!cut) return 0;
		return Math.max(...cut.round.map(([x, z]) => Math.hypot(x - cut.middle[0], z - cut.middle[1])));
	};
	/** Each time it is off an edge, where furthest, having been over the thing before. */
	const turns: number[] = [];
	let first = -1;
	let last = -1;
	let side = 0;
	/** The furthest it went to the side it goes to, since it was last in the middle. */
	let edge = -1;
	let crossed = false;
	/** How far along the thing it was when it last left the middle, and how far to either side it has been since it last turned. */
	let left = 0;
	let been = [0, 0];
	for (let i = 0; i < passes.length; i++) {
		const q = passes[i];
		if (!q) {
			// Off its end, or away from it: what is wound so far stays.
			if (turns.length > 0) break;
			first = -1;
			edge = -1;
			crossed = false;
			continue;
		}
		const now = Math.abs(q.u) <= 1;
		if (first < 0 && now) {
			first = i;
			side = Math.sign(q.u) || -1;
		}
		if (first < 0) continue;
		if (now) last = i;
		been = [Math.min(been[0], q.u), Math.max(been[1], q.u)];
		if (Math.abs(q.u) < OVER) {
			if (edge >= 0 && crossed) {
				const to = passes[edge]?.u ?? 0;
				// Across it, and not along it with a bow over its edge; from the other side, or from where it began on it.
				const across = Math.abs(q.h - left) < wide(q) * 2 * STEEP;
				const came = first === 0 && turns.length === 0 ? true : (to > 0 ? -been[0] : been[1]) > 0.5;
				if (across && came) {
					turns.push(edge);
					been = [Math.min(0, to), Math.max(0, to)];
				} else if (turns.length > 0) break;
			}
			crossed = true;
			left = q.h;
			edge = -1;
			continue;
		}
		if (!crossed || Math.abs(q.u) < 1.03) continue;
		const was = edge < 0 ? null : passes[edge];
		if (!was || Math.abs(q.u) > Math.abs(was.u)) edge = i;
		// Too far off to be on its way round it.
		if (q.off > Math.max(wide(q) * 2 * TURNS.wide, q.deep * TURNS.seen)) break;
	}
	if (first < 0 || !crossed) return null;
	// What it does after it went off for good is no more of it.
	if (turns.length > 0) {
		const back = passes.findIndex(
			(q, i) => i > turns[turns.length - 1] && (!q || Math.abs(q.u) <= 1),
		);
		for (last = Math.max(back, turns[turns.length - 1]); last + 1 < passes.length; last++) {
			const next = passes[last + 1];
			if (!next || Math.abs(next.u) > 1) break;
		}
	}
	return { passes, from: first, to: last, turns, side };
}

/** One place of a wound line on what it goes round. */
interface Knot {
	a: number;
	h: number;
	/** How far along the hand's line it is, in its places. */
	i: number;
}

/** `a` as near as whole turns bring it to `to`. */
const nearTurn = (a: number, to: number) => a + Math.round((to - a) / TURN) * TURN;

/** The way round as the hand had it: over the front, back behind, over the front again. */
function knotsOf({ passes, from, to, turns }: Course): Knot[] {
	const knots: Knot[] = [];
	const marks = [...turns, to + 1];
	let k = 0;
	let way = 0;
	for (let i = from; i <= to; i++) {
		while (i > marks[k]) k++;
		const q = passes[i];
		if (!q) continue;
		const a = k % 2 === 0 ? q.front : q.back;
		const was = knots[knots.length - 1];
		if (!was) {
			knots.push({ a, h: q.h, i });
			continue;
		}
		let next = nearTurn(a, was.a);
		if (way === 0 && Math.abs(next - was.a) > 0.25) way = Math.sign(next - was.a);
		// Always on the same way round: a shake of the hand is no way back.
		if (way !== 0 && (next - was.a) * way < 0) {
			if (Math.abs(next - was.a) > Math.PI * 0.75) next += way * TURN;
			else next = was.a;
		}
		knots.push({ a: next, h: q.h, i });
	}
	return knots;
}

/** The ways one line over a thing may go by it. */
export type Way = "over" | "behind" | "once" | "twice";

/** From where it comes over an edge to where it goes off the other: behind it, or round it so many times first. */
function plannedKnots({ passes, from, to }: Course, way: Way): Knot[] {
	const [p, q] = [passes[from], passes[to]];
	if (!p || !q) return [];
	const [a, b] = [p.front, q.front];
	const front = nearTurn(b, a);
	// The front way from the one edge to the other is the one that goes by the front of the middle.
	const mid = passes[(from + to) >> 1];
	const by = mid ? nearTurn(mid.front, a) - a : front - a;
	const over = (Math.sign(by || 1) * ((((b - a) * Math.sign(by || 1)) % TURN) + TURN)) % TURN;
	const turn = Math.sign(over) * TURN;
	const whole = { over, behind: over - turn, once: over + turn, twice: over + turn * 2 }[way];
	const n = Math.max(8, Math.ceil(Math.abs(whole) / 0.3));
	return Array.from({ length: n + 1 }, (_, j) => {
		const t = j / n;
		return { a: a + whole * t, h: p.h + (q.h - p.h) * t, i: from + (to - from) * t };
	});
}

/** A line as it goes round, and which of its points are on the thing. */
export interface Wound {
	pts: PathPoint[];
	zones: [from: number, to: number][];
}

/** So many studs from what it goes round it is still as it was there; and after so many more its strands have parted. */
const LEAVES = 0.3;
const PARTS = 3;
/** How a piece's length is chosen round it: studs. */
const PIECE = { least: 0.18, around: 18 };

/**
 * `pts`, a hand's line somewhere before the eye, wound round `post`: what of
 * it is before and after that goes on in the air, as far off as where it
 * leaves. `start`: how far off it began, where that was on something.
 */
export function woundOn(
	post: Post,
	pts: readonly PathPoint[],
	course: Course,
	look: From & { start?: number | null; way?: Way },
	s: PathStyle,
): Wound | null {
	const { eye, back, start, way } = look;
	const drawn = way ? plannedKnots(course, way) : knotsOf(course);
	if (drawn.length < 2) return null;
	const goes = Math.sign(drawn[drawn.length - 1].a - drawn[0].a) || 1;
	const knots = evenedOut(drawn, goes);
	const places: { a: number; h: number; i: number; off: number }[] = [];
	const end = knots[knots.length - 1].a;
	/** Where it is along the hand's line, and along the thing, at the turn `a`. */
	let k = 0;
	const at = (a: number) => {
		while (k < knots.length - 2 && (knots[k + 1].a - a) * goes < 0) k++;
		const [p, q] = [knots[k], knots[k + 1]];
		const t = between((a - p.a) / (q.a - p.a || 1), 0, 1);
		return { h: p.h + (q.h - p.h) * t, i: p.i + (q.i - p.i) * t };
	};
	const thick = s.thick * 1.15;
	const band = bandOf(s);
	/** How many turns before it lies where it does, and so under it. */
	const under = (a: number, h: number): number => {
		let n = 0;
		for (let b = a - goes * TURN; (b - knots[0].a) * goes >= 0; b -= goes * TURN) {
			const was = knots.find((q) => (q.a - b) * goes >= 0);
			if (was && Math.abs(was.h - h) < band * 0.98) n++;
		}
		return n;
	};
	// Every corner there is on the way, and no further apart than an arc is seen to be one.
	for (let a = knots[0].a; ; ) {
		const { h, i } = at(a);
		places.push({ a, h, i, off: under(a, h) * thick });
		if (a === end) break;
		let next = a + goes * 0.45;
		for (const c of post.corners(h)) {
			let to = nearTurn(c, a);
			if ((to - a) * goes < 0.015) to += goes * TURN;
			if ((to - a) * goes > 0.015 && (next - to) * goes > 0) next = to;
		}
		a = (end - next) * goes < 0.02 ? end : next;
	}
	clearOf(post, places);
	const around = post.around(places[0].h);
	const each = Math.max(0.12, s.piece * (1 - s.overlap));
	const wound: PathPoint[] = places.flatMap(({ a, h, i, off }) => {
		const there = post.at(a, h, off);
		if (!there) return [];
		const lies = { p: there.p, n: there.n };
		const piece = s.tips ? {} : { piece: between(pieceAt(around) / each, 0.05, 1) };
		return [{ ...saidAt(pts, i), ...lies, ...piece }];
	});
	if (wound.length < 2) return null;
	const deepOf = (p: V) => -dot(sub(p, eye), back);
	const [near, far] = [deepOf(wound[0].p), deepOf(wound[wound.length - 1].p)];
	const [i0, i1] = [knots[0].i, knots[knots.length - 1].i];
	/** On in the air, so far off. */
	const free = (q: PathPoint, deep: number): PathPoint => {
		const d = sub(q.p, eye);
		const { n: _, ...rest } = q;
		return { ...rest, p: more(eye, d, deep / -dot(d, back)) };
	};
	/** Its pieces grow long again only once they are clear of what it left. */
	const grown = (list: PathPoint[], from: V): PathPoint[] => {
		if (s.tips) return list;
		const least = between(pieceAt(around) / each, 0.05, 1);
		let [far, was] = [0, from];
		return list.map((q) => {
			far += long(sub(q.p, was));
			was = q.p;
			const much = least + (1 - least) * soft((far - LEAVES) / PARTS);
			return much > 0.995 ? q : { ...q, piece: (q.piece ?? 1) * much };
		});
	};
	const before = pts.slice(0, Math.max(0, Math.ceil(i0 - 1e-6))).map((q, i, all) => {
		const t = (i + 1) / (all.length + 1);
		// Evenly nearer as it is seen, which is by one over how far off it is.
		return free(q, start ? 1 / ((1 - t) / start + t / near) : near);
	});
	const after = pts.slice(Math.floor(i1 + 1e-6) + 1).map((q) => free(q, far));
	return {
		pts: [
			...grown(before.reverse(), wound[0].p).reverse(),
			...wound,
			...grown(after, wound[wound.length - 1].p),
		],
		zones: [[before.length, before.length + wound.length - 1]],
	};
}

/** How long a piece may be for a line round something `around` studs round to go with it. */
const pieceAt = (around: number) => Math.max(PIECE.least, around / PIECE.around);

/** How wide all of a line is, its strands side by side, studs. */
export const bandOf = (s: PathStyle): number => {
	const wide = Math.max(s.w0, s.w1, s.w2);
	return wide * (1 + (Math.max(1, Math.round(s.locks)) - 1) * SIDE);
};
/** Strands side by side are so far apart, of how wide one is. */
const SIDE = 1.04;

/** What a line's points say, but for where they are, at `i` of them. */
function saidAt(pts: readonly PathPoint[], i: number): Partial<PathPoint> {
	const { p: _, n: __, sharp: ___, ...says } = pts[between(Math.round(i), 0, pts.length - 1)];
	return says;
}

/** `knots` a little way apart each, how far along the thing each is made even over most of a turn: the hand's own waver is not wound. */
function evenedOut(knots: readonly Knot[], goes: number): Knot[] {
	const [first, last] = [knots[0].a, knots[knots.length - 1].a];
	const n = Math.max(2, Math.ceil(Math.abs(last - first) / 0.12));
	let k = 0;
	const even = Array.from({ length: n + 1 }, (_, j): Knot => {
		const a = first + ((last - first) * j) / n;
		while (k < knots.length - 2 && (knots[k + 1].a - a) * goes < 0) k++;
		const [p, q] = [knots[k], knots[k + 1]];
		const t = between((a - p.a) / (q.a - p.a || 1), 0, 1);
		return { a, h: p.h + (q.h - p.h) * t, i: p.i + (q.i - p.i) * t };
	});
	for (let pass = 0; pass < 2; pass++) {
		const was = even.map(({ h }) => h);
		even.forEach((knot, j) => {
			// As many to either side, so that its ends stay.
			const r = Math.min(10, j, n - j);
			let sum = 0;
			for (let m = j - r; m <= j + r; m++) sum += was[m];
			knot.h = sum / (r * 2 + 1);
		});
	}
	return even;
}

/** A line that goes on so far past what is in its way, to both sides of that, goes by it, studs. */
const PAST = 1;
/** Moves what would go through something beside the thing along it, to the nearer side of that. */
function clearOf(post: Post, places: { a: number; h: number; off: number }[]): void {
	const isBlocked = (a: number, h: number, off: number) => {
		const there = post.at(a, h, off);
		return !!there && post.blocked(there.p);
	};
	const step = 0.12;
	const every = places.filter(({ a, h, off }) => isBlocked(a, h, off));
	if (every.length === 0) return;
	const [low, high] = [every, places]
		.map((list) => list.map(({ h }) => h))
		.map((list, i) => (i ? Math.max(...list) : Math.min(...list)));
	const [least, most] = [
		Math.min(...places.map(({ h }) => h)),
		Math.max(...every.map(({ h }) => h)),
	];
	// It goes on past that to both sides; else all of it is to one side, close up against it.
	const passes = low - least > PAST && high - most > PAST;
	if (!passes) {
		const beside = (way: number) => {
			for (let to = way > 0 ? least : high; to > post.low && to < post.high; to += way * step) {
				const moved = places.map(({ h }) => (way > 0 ? Math.max(h, to) : Math.min(h, to)));
				if (places.some(({ a, off }, i) => isBlocked(a, moved[i], off))) continue;
				return { moved, far: moved.reduce((sum, h, i) => sum + Math.abs(h - places[i].h), 0) };
			}
			return null;
		};
		const [up, down] = [beside(1), beside(-1)];
		const best = up && down ? (up.far <= down.far ? up : down) : (up ?? down);
		if (best)
			places.forEach((q, i) => {
				q.h = best.moved[i];
			});
		return;
	}
	for (let i = 0; i < places.length; i++) {
		if (!isBlocked(places[i].a, places[i].h, places[i].off)) continue;
		let to = i;
		while (
			to + 1 < places.length &&
			isBlocked(places[to + 1].a, places[to + 1].h, places[to + 1].off)
		)
			to++;
		const run = places.slice(i, to + 1);
		/** How far this way all of them have to go to be clear. */
		const need = (way: number) => {
			for (let by = step; by < 14; by += step) {
				const clear = run.every(({ a, h, off }) => {
					const moved = h + way * by;
					return moved > post.low && moved < post.high && !isBlocked(a, moved, off);
				});
				if (clear) return by;
			}
			return Number.POSITIVE_INFINITY;
		};
		const [up, down] = [need(1), need(-1)];
		const by = up <= down ? up : -down;
		if (!Number.isFinite(by)) return;
		// Those either side lead to it and from it.
		places.forEach((q, j) => {
			const gap = j < i ? Math.abs(places[i].a - q.a) : j > to ? Math.abs(q.a - places[to].a) : 0;
			q.h += by * soft(1 - gap / 1.5);
		});
		i = to;
	}
}

/** How much of a line its strands may stop short of its end by, where its style does not say. */
const ENDS = 0.34;
/** `s` for a line through `pts`: none of its strands stops short of what it goes round, within `zones`. */
export function reaching(
	s: PathStyle,
	pts: readonly PathPoint[],
	zones: Wound["zones"],
): PathStyle {
	const last = zones[zones.length - 1]?.[1] ?? 0;
	if (Math.round(s.locks) < 2 || last === 0) return s;
	let [far, whole] = [0, 0];
	for (let i = 1; i < pts.length; i++) {
		whole += long(sub(pts[i].p, pts[i - 1].p));
		if (i === last) far = whole;
	}
	const most = 0.85 * (1 - far / (whole || 1));
	const ends = s.strays?.ends ?? (s.abreast ? 0 : ENDS);
	if (ends <= most) return s;
	return { ...s, strays: { ...s.strays, ends: Math.floor(most * 1000) / 1000 } };
}

/** Places of one strand at most: a recipe keeps no more than a few hundred numbers for each. */
const PLACES = 150;

/**
 * Where the strands of `f` lie, side by side within `zones` of its points and
 * parting as they do elsewhere, none of them in `post`, which it goes round.
 * None for a line of one strand.
 */
export function strandsOf(f: PathShape, zones: Wound["zones"], post?: Post): Parted | undefined {
	const { s, pts } = f;
	const locks = Math.max(1, Math.round(s.locks));
	if (locks < 2 || pts.length < 2 || f.closed) return undefined;
	const far = [0];
	for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + long(sub(pts[i].p, pts[i - 1].p)));
	const whole = far[far.length - 1] || 1;
	/** How much of a zone is had there: 1 on it, and less and less off it. */
	const tied = (at: number) =>
		zones.reduce((most, [a, b]) => {
			const x = at * whole;
			return Math.max(most, soft(1 - (Math.max(far[a] - x, x - far[b]) - LEAVES) / PARTS));
		}, 0);
	const wide = Math.max(s.w0, s.w1, s.w2) * SIDE;
	const own = pts.flatMap((_, i) =>
		zones.some(([a, b]) => i >= a && i <= b) ? [far[i] / whole] : [],
	);
	const steps = Math.min(50, Math.max(6, Math.ceil(whole / 1.2)));
	// Closer together where it leaves, which it does round a corner.
	const near = zones.flatMap(([a, b]) =>
		[0.25, 0.5, 0.8, 1.2, 1.8].flatMap((by) => [(far[a] - by) / whole, (far[b] + by) / whole]),
	);
	const free = [...near, ...Array.from({ length: steps + 1 }, (_, i) => i / steps)].filter(
		(at) =>
			at >= 0 && at <= 1 && !zones.some(([a, b]) => at * whole > far[a] && at * whole < far[b]),
	);
	const most = Math.max(8, PLACES - free.length);
	const step = Math.ceil(own.length / most);
	const every = [...own.filter((_, i) => i % step === 0 || i === own.length - 1), ...free].sort(
		(a, b) => a - b,
	);
	const frames = new Map(lineFrames(f, every).map((frame) => [frame.at, frame]));
	const [frame] = frames.values();
	if (!frame) return undefined;
	const strands = Array.from({ length: locks }, (_, k) => {
		const { u, j, short } = lockLuck(f.seed ?? 0, k, s);
		const places = every.filter((at, i) => at <= short && (i === 0 || at - every[i - 1] > 1e-4));
		if (short - places[places.length - 1] > 1e-4) places.push(short);
		return places.flatMap((at) => {
			const t = tied(at);
			let side = wide * (locks - 1) * u * t + lockSide(s, k, u, j, at) * (1 - t);
			let out = lockOut(s, j, at, at / short, 0) * (1 - t);
			const there = frames.get(at);
			// Where the line leaves at a slant, one at its side may still be over the thing.
			for (let pass = 0; post && there && pass < 4; pass++) {
				const way = post.outOf(more(more(there.o, there.across, side), there.out, out));
				if (!way) break;
				side += dot(way, there.across);
				out += dot(way, there.out);
			}
			// Flat on it there, whatever its style turns it by along its way, and leans it by chance.
			const flat = (-turnedBy(f, k, at / short) * t) % 360 || 0;
			return [at, side, out, 0, flat].map((v, q) => Number(v.toFixed(q ? 3 : 5)) || 0);
		});
	});
	return { of: pts.length, long: Number(frame.length.toFixed(3)), strands };
}

/** Degrees each point of a line of one strand is turned by to lie flat within `zones`, whatever its style turns it by. */
export function flatIn(f: PathShape, zones: Wound["zones"]): PathPoint[] {
	const { s, pts } = f;
	if (Math.round(s.locks) > 1 || !s.twist || s.shape === "rope" || s.tips) return [...pts];
	const far = [0];
	for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + long(sub(pts[i].p, pts[i - 1].p)));
	const whole = far[far.length - 1] || 1;
	return pts.map((q, i) => {
		if (!zones.some(([a, b]) => i >= a && i <= b)) return q;
		const at = far[i] / whole;
		const by = s.twist * (s.wavy ? Math.sin(at * 9) * 0.35 : at);
		return { ...q, roll: (q.roll ?? 0) - by };
	});
}

/** A loop tied round `post` at `h`, its knot at the turn `a`: closed, or with `tails` its ends hanging from the knot, so long. */
export function tiedOn(
	post: Post,
	{ a, h }: { a: number; h: number },
	tails: number,
	s: PathStyle,
): Wound | null {
	const stops = post
		.corners(h)
		.map((c) => (((c - a) % TURN) + TURN) % TURN)
		.sort((p, q) => p - q);
	const every = [0];
	for (const to of [...stops, TURN]) {
		const from = every[every.length - 1];
		if (to - from < 0.015) continue;
		const n = Math.ceil((to - from) / 0.45);
		for (let k = 1; k <= n; k++) every.push(from + ((to - from) * k) / n);
	}
	const each = Math.max(0.12, s.piece * (1 - s.overlap));
	const piece = s.tips ? {} : { piece: between(pieceAt(post.around(h)) / each, 0.05, 1) };
	const round = every.flatMap((by, i): PathPoint[] => {
		// The end lies over the beginning.
		const there = post.at(a + by, h, tails > 0 && i === every.length - 1 ? s.thick * 1.15 : 0);
		return there ? [{ ...there, ...piece }] : [];
	});
	if (round.length < 4) return null;
	if (tails <= 0) return { pts: round.slice(0, -1), zones: [[0, round.length - 2]] };
	const tail = (from: PathPoint, way: number): PathPoint[] => {
		const n = from.n ?? [0, 0, 1];
		// Down, and off to its own side; along the thing for one that stands.
		const aside = unit(cross([0, 1, 0], Math.abs(n[1]) > 0.9 ? post.a : n));
		return [0.12, 0.3, 0.55, 0.8, 1].map((t) => {
			const out = 0.1 + 0.28 * Math.sin(t * 2.6);
			const side = way * (0.12 + 0.3 * t) * tails;
			const p = more(more(from.p, n, out), aside, side);
			return { p: [p[0], p[1] - tails * t * (0.62 + 0.3 * t), p[2]], n };
		});
	};
	const [one, two] = [tail(round[0], -1).reverse(), tail(round[round.length - 1], 1)];
	return {
		pts: [...one, ...round, ...two],
		zones: [[one.length, one.length + round.length - 1]],
	};
}

/** Degrees the style of a line turns a strand of it by, `x` of the way along that; and the strand's own lean, by chance. */
function turnedBy({ s, seed = 0 }: Pick<PathShape, "s" | "seed">, k: number, x: number): number {
	const { j } = lockLuck(seed, k, s);
	return s.twist * (s.wavy ? Math.sin(x * 9) * 0.35 : x) + j * 30;
}

/** A place of a strand by the line it is of: how far along, across, out and on, and how it is turned in all. */
type StrandPlace = [at: number, side: number, out: number, on: number, turn: number];

/** Where strand `k` of `f` lies; `back`: of the line from its other end. */
function strandPlaces(f: PathShape, words: readonly number[], k: number, back: boolean) {
	const { short } = lockLuck(f.seed ?? 0, k, f.s);
	const all: StrandPlace[] = [];
	for (let i = 0; i < words.length; i += 5) {
		const [at, side, out, on, turn] = words.slice(i, i + 5);
		const whole = turn + turnedBy(f, k, at / short);
		// To the other side of a line that goes the other way.
		all.push(back ? [1 - at, -side, out, -on, -whole] : [at, side, out, on, whole]);
	}
	return back ? all.reverse() : all;
}

/**
 * `f` with `next`, a line drawn on from its end, as one line: from its start
 * where `before`. Each of its strands goes on where it was. `round`: `next`
 * goes round something, and that holds the line there.
 */
export function joinedOn(
	own: PathShape,
	next: PathShape,
	before: boolean,
	round = false,
): PathShape {
	const { hang, ...bare } = own.s;
	const f =
		round && hang
			? { ...own, s: before ? bare : { ...bare, hang: { ...hang, by: "start" as const } } }
			: own;
	const [a, b] = before ? [next, f] : [f, next];
	const first = before ? [...a.pts].reverse() : a.pts;
	const pts = [...first, ...b.pts.slice(1)];
	const { parted: _, on: __, hung: ___, ...rest } = f;
	const locks = Math.round(f.s.locks);
	if (locks < 2) return { ...rest, pts };
	const [one, two] = [a, b].map((g) => ({
		long: lineFrames(g, [0])[0]?.length ?? 0,
		strands: (g.parted ?? strandsOf(g, []))?.strands,
	}));
	const share = one.long / (one.long + two.long || 1);
	// As far along as they reached: round what either of the two goes round.
	const ends = Math.min(
		...[f, next].map(({ s }) => s.strays?.ends ?? (s.abreast ? 0 : ENDS)),
		(b.s.strays?.ends ?? 1) * (1 - share),
	);
	const s =
		ends < (f.s.strays?.ends ?? (f.s.abreast ? 0 : ENDS))
			? { ...f.s, strays: { ...f.s.strays, ends: Math.floor(ends * 1000) / 1000 } }
			: f.s;
	const made: PathShape = { ...rest, pts, s };
	const whole = lineFrames(made, [0])[0]?.length;
	if (!whole || !one.strands || !two.strands) return made;
	const wide = Math.max(f.s.w0, f.s.w1, f.s.w2) * SIDE;
	const studs = [0];
	for (let i = 1; i < pts.length; i++) studs.push(studs[i - 1] + long(sub(pts[i].p, pts[i - 1].p)));
	const far = studs.map((v) => v / studs[studs.length - 1]);
	const strands = Array.from({ length: locks }, (_, k) => {
		// Seen from a line that goes the other way the last strand is the first.
		const mine = before ? locks - 1 - k : k;
		const start = strandPlaces(a, one.strands?.[mine] ?? [], mine, before);
		const goes = strandPlaces(b, two.strands?.[k] ?? [], k, false);
		const list: StrandPlace[] = [];
		const put = (places: readonly StrandPlace[], to: (at: number) => number) => {
			for (const [at, ...says] of places) {
				const is = to(at);
				if (is > (list[list.length - 1]?.[0] ?? -1) + 1e-4) list.push([is, ...says]);
			}
		};
		/** On from where a strand stopped short to `to`, beside the line as it was there. */
		const fill = (to: number) => {
			const end = list[list.length - 1];
			if (!end) return;
			for (const at of far)
				if (at > end[0] + 1e-3 && at < to - 1e-3) list.push([at, end[1], end[2], end[3], end[4]]);
		};
		put(start, (at) => at * share);
		fill(share);
		const met = list.length;
		put(goes, (at) => share + at * (1 - share));
		fill(1);
		// Where the second begins beside where the first left off it comes to its own by degrees, and is side by side with the others as soon as they are round something.
		const was = list[met - 1] ?? [0, 0, 0, 0, 0];
		const now = goes[0] ?? [0, 0, 0, 0, 0];
		const tight = wide * (k - (locks - 1) / 2);
		const on = list.findIndex((q, i) => i > met && Math.abs(q[1] - tight) < 0.01 && !q[2]);
		const within = on < 0 ? PARTS : Math.min(PARTS, (list[on][0] - share) * whole * 0.9);
		for (let i = met; i < list.length; i++) {
			const by = 1 - soft(((list[i][0] - share) * whole) / Math.max(0.3, within));
			for (const q of [1, 2, 3] as const) list[i][q] += (was[q] - now[q]) * by;
		}
		return laidOut(made, k, list);
	});
	return { ...made, parted: { of: pts.length, long: Number(whole.toFixed(3)), strands } };
}

/** `list` as strand `k` of `f` keeps it: from its start to as far as chance has that strand go. */
function laidOut(f: PathShape, k: number, list: readonly StrandPlace[]): number[] {
	const { short } = lockLuck(f.seed ?? 0, k, f.s);
	const own = list.filter(([at]) => at > 1e-4 && at < short - 1e-4);
	const [first, last] = [list[0], list[list.length - 1]];
	const after = list.find(([at]) => at >= short) ?? last;
	own.unshift([0, first[1], first[2], first[3], first[4]]);
	const before = own[own.length - 1];
	const t = between((short - before[0]) / (after[0] - before[0] || 1), 0, 1);
	const mix = (q: 1 | 2 | 3 | 4) => before[q] + (after[q] - before[q]) * t;
	own.push([short, mix(1), mix(2), mix(3), mix(4)]);
	const step = Math.ceil(own.length / PLACES);
	return own
		.filter((_, i) => i % step === 0 || i === own.length - 1)
		.flatMap(([at, side, out, on, turn]) => [
			Number(at.toFixed(5)),
			...[side, out, on, (turn - turnedBy(f, k, at / short)) % 360].map(
				(v) => Number(v.toFixed(3)) || 0,
			),
		]);
}
