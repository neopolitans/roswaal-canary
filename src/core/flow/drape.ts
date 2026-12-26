/**
 * A line lying on what is under it: over a skirt, up on to a ribbon and down
 * off it, round the corner of a box and up a wall, over its own earlier part.
 *
 * The line is taken at close, even steps. A smooth way is drawn through it,
 * and at each step the ground is felt for under the whole width a piece has
 * there. How far off that way the piece must be to lie on the ground, and how
 * it must lean to lie along it, is then smoothed: it climbs before what it
 * goes over and comes down after it in arcs its pieces can follow, bridges
 * what is too narrow for them, and is never lower than the ground. Points
 * enough to draw that are picked out of the steps.
 *
 * What touches the ground is a piece's underside. The line itself is over
 * that by the same everywhere (`restOf`), however wide or thick a piece is
 * there: the geometry lets thin ones down by the difference.
 *
 * Steps far enough behind the pen are settled and not worked out again.
 */

import { clamp, RAD } from "./along.js";
import { lockReach, onArc } from "./locks.js";
import { enters, faced } from "./meet.js";
import { type FlowPiece, PIECE_STRIDE, PieceWriter } from "./pieces.js";
import {
	OFF,
	type PathPoint,
	type PathShape,
	type PathStyle,
	type Tips,
	type Vec,
} from "./recipe.js";
import { shapePieces } from "./shape.js";
import { restOf, Tapers } from "./taper.js";
import { holdTip } from "./tips.js";
import { into, outOf, shapeAxes } from "./transform.js";

/** What lies beneath, in the world: the first thing a ray meets within `far` studs, and which way that faces. */
export type Ground = (from: Vec, way: Vec, far: number) => { p: Vec; n: Vec } | null;

/** A point as the pen gave it, in the world. `n` is the way the surface faces where it hit one; none in the air. What else it has goes along with it. */
export type DrawnPoint = PathPoint;

type V = readonly number[];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const more = (a: V, b: V, k: number): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const long = (a: V) => Math.sqrt(dot(a, a));
function unit(a: V): Vec | null {
	const l = long(a);
	return l < 1e-9 ? null : [a[0] / l, a[1] / l, a[2] / l];
}
const lerp = (a: V, b: V, t: number): Vec => more(a, sub(b, a), t);
/** Each of `list` the mean of itself and `r` either side, fewer near its ends, so that those stay. */
function blur(list: readonly number[], r: number): number[] {
	return list.map((_, i) => {
		const k = Math.min(r, i, list.length - 1 - i);
		let sum = 0;
		for (let j = i - k; j <= i + k; j++) sum += list[j];
		return sum / (k * 2 + 1);
	});
}

// ---------------------------------------------------------------------------
// The ground
// ---------------------------------------------------------------------------

type Piece = Pick<FlowPiece, "p" | "x" | "y" | "z" | "s" | "g">;

/** Pieces found by where they are: in a grid, but for those too large for that. */
class PieceGrid {
	private readonly out = new PieceWriter(256);
	private readonly cells = new Map<number, number[]>();
	private readonly wide: number[] = [];
	/** When each was last looked at, so that none is twice for one ray. */
	private readonly seen: number[] = [];
	private turn = 0;
	private readonly row = new Float64Array(15);
	private readonly ink = new Float64Array(3);

	constructor(private readonly cell: number) {}

	add({ p, x, y, z, s, g }: Piece): void {
		const k = this.out.count;
		[p, x, y, z, s].forEach((v, i) => {
			this.row.set(v, i * 3);
		});
		this.out.add(this.row, 0, this.ink, g);
		this.seen.push(0);
		const half = [0, 1, 2].map(
			(q) => (Math.abs(x[q]) * s[0] + Math.abs(y[q]) * s[1] + Math.abs(z[q]) * s[2]) / 2,
		);
		const near = this.each(
			p.map((v, q) => v - half[q]),
			p.map((v, q) => v + half[q]),
			200,
			(key) => {
				const list = this.cells.get(key);
				if (list) list.push(k);
				else this.cells.set(key, [k]);
			},
		);
		if (!near) this.wide.push(k);
	}

	/** Every cell of a box; false, and none, where there are more than `most`. Two cells may have one name: that costs a look and no more. */
	private each(low: V, high: V, most: number, to: (key: number) => void): boolean {
		const a = low.map((v) => Math.floor(v / this.cell));
		const b = high.map((v) => Math.floor(v / this.cell));
		if ((b[0] - a[0] + 1) * (b[1] - a[1] + 1) * (b[2] - a[2] + 1) > most) return false;
		for (let i = a[0]; i <= b[0]; i++)
			for (let j = a[1]; j <= b[1]; j++)
				for (let k = a[2]; k <= b[2]; k++)
					to(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791));
		return true;
	}

	readonly cast: Ground = (from, way, far) => {
		const back: Vec = [-way[0], -way[1], -way[2]];
		const turn = ++this.turn;
		const d = this.out.data;
		let best = far;
		let n: Vec | null = null;
		const look = (k: number) => {
			if (this.seen[k] === turn) return;
			this.seen[k] = turn;
			const o = k * PIECE_STRIDE;
			// Whether it is near the line at all is the quickest to see.
			const x = d[o + 9] - from[0];
			const y = d[o + 10] - from[1];
			const z = d[o + 11] - from[2];
			const on = clamp(x * way[0] + y * way[1] + z * way[2], 0, far);
			const off = (x - way[0] * on) ** 2 + (y - way[1] * on) ** 2 + (z - way[2] * on) ** 2;
			if (off > (d[o + 12] ** 2 + d[o + 13] ** 2 + d[o + 14] ** 2) / 4 + 1e-6) return;
			const t = enters(this.out, k, from, back);
			if (t < 0 || t > best) return;
			best = t;
			n = [faced[0], faced[1], faced[2]];
		};
		for (const k of this.wide) look(k);
		const to = more(from, way, far);
		const some = this.each(
			from.map((v, q) => Math.min(v, to[q])),
			from.map((v, q) => Math.max(v, to[q])),
			400,
			(key) => {
				for (const k of this.cells.get(key) ?? []) look(k);
			},
		);
		if (!some) for (let k = 0; k < this.out.count; k++) look(k);
		return n ? { p: more(from, way, best), n } : null;
	};
}

/** Pieces as ground to lie on: built once, for as long as they stay as they are, and quick to ask of. */
export function groundOf(pieces: Iterable<Piece>): Ground {
	const all = [...pieces];
	const sizes = all.map(({ s }) => Math.max(s[0], s[1], s[2])).sort((a, b) => a - b);
	const grid = new PieceGrid(clamp((sizes[sizes.length >> 1] ?? 2) * 1.5, 1, 16));
	for (const piece of all) grid.add(piece);
	return grid.cast;
}

/** The nearest of several. */
export const grounds =
	(...list: readonly Ground[]): Ground =>
	(from, way, far) => {
		let best: ReturnType<Ground> = null;
		let least = far;
		for (const ground of list) {
			const hit = ground(from, way, least);
			if (!hit) continue;
			best = hit;
			least = dot(sub(hit.p, from), way);
		}
		return best;
	};

// ---------------------------------------------------------------------------
// Sizes
// ---------------------------------------------------------------------------

const isRound = (s: PathStyle) => !s.tips && (s.shape === "round" || s.shape === "bead");

const mostOf = (own: readonly number[], stops: readonly { v: number; e?: number }[] | undefined) =>
	stops ? Math.max(...stops.map(({ v, e }) => v + (e ?? 0))) : Math.max(...own);

/** How long the longest of its tips is along the line, as large as it is along the middle. */
const tipLong = ({ tips, w1 }: PathStyle): number =>
	Math.max(
		0.12,
		...(tips?.list ?? []).map((tip) => {
			const { box } = holdTip(tip, tips as Tips);
			return (box[2] * w1) / box[0];
		}),
	);

/** What of a style says how a line lies: in studs, and as they are at their most. */
function sizesOf(s: PathStyle) {
	const wide = mostOf([s.w0, s.w1, s.w2], s.curves?.width);
	const thick = mostOf([s.thick, s.thick0 ?? 0, s.thick2 ?? 0], s.curves?.thick);
	const each = s.tips
		? tipLong(s)
		: s.shape === "bead"
			? wide
			: Math.max(0.12, s.piece * (1 - s.overlap));
	// Pieces reach past their joints by as much as they overlap.
	const whole = s.tips || s.shape === "bead" || s.shape === "round" ? each : each / (1 - s.overlap);
	const step = clamp(Math.min(each, wide) / 3, 0.12, 0.6);
	// A round line folds into itself in an arc tighter than it is wide.
	const least = isRound(s) || (s.strands ?? 1) > 1 ? wide * 1.4 : 0;
	const bend = clamp(Math.max((whole * whole) / (3 * thick), least), each, 8);
	return {
		wide,
		thick,
		whole,
		step,
		rest: restOf(s) + (s.lie === "over" ? (s.off ?? OFF) : 0),
		/** How far either way of a step has a say in where the smooth way goes. */
		smooth: Math.max(each, wide * 0.6, step * 4),
		/** How round an arc over something is, and how far off that is begun. */
		bend,
		climb: Math.min(8, Math.sqrt(2 * bend * Math.max(1, thick * 4))),
	};
}

// ---------------------------------------------------------------------------
// One line
// ---------------------------------------------------------------------------

/** Where across a piece the ground is felt for, of half the most it is wide. */
const FEEL = [-1, -0.5, 0, 0.5, 1];
/** The steepest a piece leans to one side to lie on what is there, as a slope. */
const LEANS = 1;
/** The furthest a ribbon's edges come down to lie round something, of its width. */
const MOST_BOW = 0.4;
/** Points of a line at most: a recipe holds no more. */
const POINTS = 250;
/** Two facings nearer than this are one, as a cosine: about six degrees. */
const FACING = 0.994;
/** What a point has where it does not say. */
const PLAIN: Readonly<Record<string, number>> = {
	w: 1,
	t: 0,
	roll: 0,
	lean: 0,
	thick: 1,
	piece: 1,
};

/** A step along the line. */
interface Step {
	/** As drawn: between two points, and how far on the way from the one to the other. */
	p: Vec;
	from: DrawnPoint;
	to: DrawnPoint;
	t: number;
	/** The way the ground faced there, if there was any, and whether the line turns a corner here. */
	n: Vec | null;
	sharp: boolean;
	w: number;
	lean: number;
	/** The smooth way there, and the ways along it, out of the ground and across. */
	b: Vec;
	along: Vec;
	up: Vec;
	across: Vec;
	/** How high its underside must be, off that way, to lie on the ground, and how it leans across; null over nothing. */
	touch: number | null;
	slope: number;
	/** How far the edges of a ribbon may come down there, of its width, to lie round what is under its middle. */
	bow: number;
	/** What is under strands that part there; null until it is asked for. */
	beside: Vec | null;
	/** What a look at those strands found them still to be too low by, to the left and to the right. */
	raised: [number, number];
	/** What a look at the finished pieces found it still to be too low by. */
	extra: number;
	/** How high it is and how it leans, once those either side have had their say; where that is; and the way its pieces face. */
	high: number;
	leans: number;
	bows: number;
	q: Vec;
	out: Vec;
}

export class Draper {
	private readonly size: ReturnType<typeof sizesOf>;
	private readonly tapers: Tapers | null;
	/** It is a ribbon that can bend across: flat, one, and not turned about its line. */
	private readonly bends: boolean;
	private steps: Step[] = [];
	/** Steps before this are settled. */
	private settled = 0;
	/** The last of the steps is where the pen is, and goes when it moves on. */
	private loose = false;
	/** The raw points used up; for each how many steps there were by then, and how far past the last of those it is. */
	private raw: DrawnPoint[] = [];
	private marks: { steps: number; over: number }[] = [];
	private over = 0;
	/** The steps that are points of the line, and how much less closely than usual they need draw it. */
	private knots: number[] = [0];
	private loosely = 1;
	/** The line's own earlier part, and how many steps of it are in there. */
	private own: PieceGrid;
	private laid = 0;
	/** How far behind the pen what is drawn there has no more say, in steps. */
	private readonly behind: number;

	/** `crosses`: its own earlier part is ground to it. */
	constructor(
		private readonly ground: Ground,
		private readonly style: PathStyle,
		private readonly crosses = true,
	) {
		this.size = sizesOf(style);
		this.tapers = style.taper ? new Tapers(style) : null;
		this.bends =
			!style.tips &&
			style.shape === "plate" &&
			(style.strands ?? 1) < 2 &&
			style.locks < 2 &&
			!style.twist &&
			!style.curves?.twist;
		this.own = new PieceGrid(Math.max(1, this.size.wide));
		this.behind = Math.ceil((this.size.smooth * 2.2 + this.size.climb * 1.5) / this.size.step);
	}

	/** Every raw point so far, in; the line lying on the ground, out. */
	lay = (points: readonly DrawnPoint[]): PathPoint[] => {
		this.take(points);
		return this.points();
	};

	/** The line once it is done: its pieces looked at one by one, and it lifted where one still cuts in. With the points again, where they were steadied anew. */
	done = (points?: readonly DrawnPoint[]): PathPoint[] => {
		if (points) this.take(points);
		// How far strands part is of the whole line, which is only now known.
		for (const one of this.steps) one.beside = null;
		let line = this.points();
		const most = this.steps.length > 600 ? 2 : 4;
		for (let pass = 0; pass < most && this.lift(line); pass++) {
			this.again();
			line = this.points();
		}
		return line;
	};

	// ---- the steps

	private take(points: readonly DrawnPoint[]): void {
		if (this.loose) this.steps.pop();
		this.loose = false;
		this.backTo(points);
		const { step } = this.size;
		for (let i = this.raw.length; i < points.length; i++) {
			const next = points[i];
			const from = this.raw[i - 1];
			if (!from) this.push(next, next, 0);
			else {
				const far = long(sub(next.p, from.p));
				let at = step - this.over;
				for (; at < far; at += step) this.push(from, next, at / far);
				this.over = far - (at - step);
				if (next.sharp) {
					this.push(from, next, 1);
					this.over = 0;
				}
			}
			this.raw.push(next);
			this.marks.push({ steps: this.steps.length, over: this.over });
			// No further ahead of what is settled than it must be, as that is what the line may cross.
			if (this.steps.length - this.settled > this.behind * 2) this.work();
		}
		const last = this.raw[this.raw.length - 1];
		if (last && this.over > 1e-6) {
			this.push(last, last, 0);
			this.loose = true;
		}
		this.work();
	}

	/** Goes back to the last of the points used up that is still as it was: steadied, the last few of a line may move each time. */
	private backTo(points: readonly DrawnPoint[]): void {
		const { raw } = this;
		let same = 0;
		while (same < Math.min(raw.length, points.length) && alike(raw[same], points[same])) same++;
		if (same === raw.length) return;
		const mark = this.marks[same - 1];
		if (!mark || mark.steps <= this.settled) {
			this.clear();
			return;
		}
		this.steps.length = mark.steps;
		this.over = mark.over;
		raw.length = same;
		this.marks.length = same;
		while (this.knots.length > 1 && this.knots[this.knots.length - 1] >= mark.steps)
			this.knots.pop();
	}

	private clear(): void {
		this.steps = [];
		this.settled = 0;
		this.raw = [];
		this.marks = [];
		this.over = 0;
		this.loose = false;
		this.knots = [0];
		this.own = new PieceGrid(Math.max(1, this.size.wide));
		this.laid = 0;
	}

	private push(from: DrawnPoint, to: DrawnPoint, t: number): void {
		const p = lerp(from.p, to.p, t);
		// Half way over an edge it is the nearer side of that which counts.
		const n = t < 0.5 ? from.n : to.n;
		const mix = (a = 0, b = 0) => a + (b - a) * t;
		this.steps.push({
			p,
			from,
			to,
			t,
			n: (n && unit(n)) ?? null,
			sharp: t === 1 && !!to.sharp,
			w: mix(from.w ?? 1, to.w ?? 1),
			lean: mix(from.t, to.t) * 35 + mix(from.lean, to.lean),
			b: p,
			along: [0, 0, 1],
			up: [0, 1, 0],
			across: [1, 0, 0],
			touch: null,
			slope: 0,
			bow: 0,
			beside: null,
			raised: [0, 0],
			extra: 0,
			high: 0,
			leans: 0,
			bows: 0,
			q: p,
			out: [0, 1, 0],
		});
	}

	/** Works out what is not settled of the first `n` steps, and settles what is far enough behind the last of them. */
	private work(n = this.steps.length): void {
		this.settle(this.settled, n);
		this.settled = Math.max(this.settled, n - 1 - this.behind);
		this.keepOwn(n);
	}

	/** All of it anew, a stretch at a time as it was drawn: what comes later is not under what came before. */
	private again(): void {
		this.settled = 0;
		this.laid = 0;
		this.own = new PieceGrid(Math.max(1, this.size.wide));
		this.knots = [0];
		const all = this.steps.length;
		for (let n = this.behind * 2; n < all; n += this.behind) this.work(n);
		this.work();
	}

	/** Works out the steps from `from` to `n`, by those either side of them. */
	private settle(from: number, n: number): void {
		const { steps } = this;
		const m = Math.round(this.size.smooth / this.size.step);
		this.drawWay(from, n, m);
		for (let i = from; i < n; i++) this.feel(i, n, m);
		this.climb(from, n, m);
		for (let i = from; i < n; i++) {
			steps[i].q = more(steps[i].b, steps[i].up, steps[i].high);
			steps[i].beside = null;
		}
		for (let i = from; i < n; i++) {
			const one = steps[i];
			const along = this.wayAt(i);
			const out = more(one.up, one.across, -one.leans);
			one.out = unit(more(out, along, -dot(out, along))) ?? one.up;
		}
	}

	/** The way the line goes at step `i`. */
	private wayAt(i: number): Vec {
		const { steps } = this;
		const [a, b] = [steps[Math.max(0, i - 1)], steps[Math.min(steps.length - 1, i + 1)]];
		return unit(sub(b.q, a.q)) ?? steps[i].along;
	}

	/** The smooth way: each step a mean of those near it, as many either side, so that its ends and its corners stay where they are. */
	private drawWay(from: number, n: number, m: number): void {
		const { steps } = this;
		for (let i = from; i < n; i++) {
			let r = Math.min(m, i, n - 1 - i);
			for (let k = 0; k < r; k++) if (steps[i - k].sharp || steps[i + k].sharp) r = k;
			let b: Vec = [0, 0, 0];
			let all = 0;
			for (let j = i - r; j <= i + r; j++) {
				const k = r + 1 - Math.abs(j - i);
				b = more(b, steps[j].p, k);
				all += k;
			}
			steps[i].b = [b[0] / all, b[1] / all, b[2] / all];
			let up: Vec = [0, 0, 0];
			for (let j = Math.max(0, i - m); j <= Math.min(n - 1, i + m); j++) {
				const facing = steps[j].n;
				if (facing) up = more(up, facing, m + 1 - Math.abs(j - i));
			}
			// In the air it faces as it did when it left the ground.
			steps[i].up = (long(up) > 0.2 && unit(up)) || (i > 0 ? steps[i - 1].up : [0, 1, 0]);
		}
		for (let i = from; i < n; i++) {
			const one = steps[i];
			const way = unit(sub(steps[Math.min(n - 1, i + 1)].b, steps[Math.max(0, i - 1)].b));
			one.along = way ?? (i > 0 ? steps[i - 1].along : [0, 0, 1]);
			const side: Vec = Math.abs(one.along[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
			one.up =
				unit(more(one.up, one.along, -dot(one.up, one.along))) ??
				unit(more(side, one.along, -dot(side, one.along))) ??
				one.up;
			one.across = cross(one.along, one.up);
		}
	}

	/** How wide a piece is at step `i`. */
	private widthAt(i: number): number {
		const { w0, w1, w2, curves } = this.style;
		const at = i / Math.max(1, this.steps.length - 1);
		let wide = this.size.wide;
		if (this.tapers) {
			this.tapers.over(Math.max(1e-3, this.steps.length * this.size.step));
			wide = (curves?.width ? wide : w1) * this.tapers.times(at, w0 / w1, w2 / w1);
		} else if (!curves?.width) {
			const list = [w0, w1, w1 * 0.92 + w2 * 0.08, w2];
			const k = Math.min(2, Math.floor(at * 3));
			wide = list[k] + (list[k + 1] - list[k]) * (at * 3 - k);
		}
		return Math.max(0.06, wide * this.steps[i].w);
	}

	/** Feels for the ground under step `i` as wide as a piece is there, from a little over the highest the pen was near it. */
	private feel(i: number, n: number, m: number): void {
		const { thick, smooth, rest } = this.size;
		const one = this.steps[i];
		const w = this.widthAt(i);
		let top = 0;
		for (let j = Math.max(0, i - m); j <= Math.min(n - 1, i + m); j++)
			top = Math.max(top, dot(sub(this.steps[j].p, one.b), one.up));
		top += Math.max(thick * 3, w * 0.3, 0.4);
		const deep = smooth * 1.2 + thick * 2 + rest;
		const down: Vec = [-one.up[0], -one.up[1], -one.up[2]];
		// Its own earlier part may lie in many layers: that is looked for from further up.
		const layers = this.crosses && this.laid > 0 ? (restOf(this.style) * 2 + thick) * 8 : 0;
		const xs: number[] = [];
		const ys: number[] = [];
		for (const x of FEEL) {
			const place = more(one.b, one.across, (x * w) / 2);
			let high = Number.NEGATIVE_INFINITY;
			const hit = this.ground(more(place, one.up, top), down, top + deep);
			if (hit) high = dot(sub(hit.p, one.b), one.up);
			const mine =
				layers && this.own.cast(more(place, one.up, top + layers), down, layers + top + deep);
			if (mine) high = Math.max(high, dot(sub(mine.p, one.b), one.up));
			if (high === Number.NEGATIVE_INFINITY) continue;
			xs.push((x * w) / 2);
			// A round piece is higher over the ground the further from its middle.
			ys.push(high - (isRound(this.style) ? (w / 2) * (1 - Math.sqrt(1 - x * x)) : 0));
		}
		this.rest(one, xs, ys);
	}

	/** How high step `one` must be, and how it leans, to rest on what is under it, `ys` high at `xs` across: as a flat thing would, on the highest either side of its middle. */
	private rest(one: Step, xs: readonly number[], ys: readonly number[]): void {
		one.touch = null;
		one.slope = 0;
		one.bow = 0;
		if (xs.length === 0) return;
		if (!isRound(this.style)) one.slope = clamp(slopeOf(xs, ys), -LEANS, LEANS);
		let touch = Number.NEGATIVE_INFINITY;
		xs.forEach((x, k) => {
			touch = Math.max(touch, ys[k] - one.slope * x);
		});
		const half = -xs[0];
		if (this.bends && xs.length === FEEL.length && half > 0) {
			// As round as what is under it allows: no further down anywhere than that is.
			let down = MOST_BOW * 2 * half;
			xs.forEach((x, k) => {
				if (x) down = Math.min(down, (touch + one.slope * x - ys[k]) / (x / half) ** 2);
			});
			down = Math.max(0, down);
			// Bent further than that by its style, its edges are down first and its middle over it.
			const own = (this.style.bow ?? 0) * 2 * half;
			if (own > down) {
				touch = Number.NEGATIVE_INFINITY;
				xs.forEach((x, k) => {
					touch = Math.max(touch, ys[k] - one.slope * x + own * (x / half) ** 2);
				});
			}
			one.bow = down / (2 * half);
		}
		// Tipped, one end of a piece is lower than its middle.
		const tip = isRound(this.style) ? 0 : Math.min(80, Math.abs(this.style.tip + one.lean)) * RAD;
		one.touch = touch + (this.size.whole / 2) * Math.sin(tip) + one.extra;
	}

	/** One smooth climb and descent of how high the steps must be: over the top in an arc pieces can lie along, and into it softly. */
	private climb(from: number, n: number, m: number): void {
		const { steps } = this;
		const { step, bend, climb, rest } = this.size;
		const reach = Math.ceil(climb / step);
		const start = Math.max(0, from - reach - m);
		const part = steps.slice(start, n);
		const last = part.length - 1;
		// Over nothing it goes as it was drawn, and is asked to be nowhere.
		const least = part.map(({ touch }) =>
			touch === null ? Number.NEGATIVE_INFINITY : touch + rest,
		);
		let high = part.map(({ touch }, i) => {
			let h = touch === null ? 0 : least[i];
			for (let j = Math.max(0, i - reach); j <= Math.min(last, i + reach); j++)
				h = Math.max(h, least[j] - ((j - i) * step) ** 2 / (2 * bend));
			return h;
		});
		const r = Math.max(1, Math.round(m / 2));
		for (let pass = 0; pass < 3; pass++) high = blur(high, r).map((h, i) => Math.max(h, least[i]));
		high = blur(high, Math.max(1, r >> 1));
		// Whatever that left too low is made up for softly, either side of it too.
		const low = high.map((h, i) => Math.max(0, least[i] - h));
		const leans = blur(
			blur(
				part.map((one) => one.slope),
				r,
			),
			r,
		);
		const bows =
			this.bends &&
			blur(
				blur(
					part.map(({ bow }) => bow),
					r,
				),
				r,
			);
		for (let i = from; i < n; i++) {
			const k = i - start;
			let up = 0;
			for (let j = Math.max(0, k - m); j <= Math.min(last, k + m); j++)
				up = Math.max(up, low[j] * (1 - ((j - k) / (m + 1)) ** 2));
			steps[i].high = high[k] + up;
			steps[i].leans = leans[k];
			// What its style bends it by is not to be had twice; one whose edges go up keeps them so.
			const own = this.style.bow ?? 0;
			steps[i].bows = bows && own >= 0 ? Math.max(0, bows[k] - own) : 0;
		}
	}

	/** Puts what is settled, and far enough behind the pen, where the line can find it. */
	private keepOwn(n: number): void {
		if (!this.crosses) return;
		const { step, whole, thick, wide } = this.size;
		const each = Math.max(1, Math.round(whole / 2 / step));
		const skip = Math.max(this.behind, Math.ceil((wide * 2) / step));
		// Clear of the steps still to be worked out: what is right behind one is not under it.
		const clear = Math.ceil((wide + whole + thick) / step);
		while (this.laid + each < Math.min(this.settled - clear, n - skip)) {
			const [a, b] = [this.steps[this.laid], this.steps[this.laid + each]];
			const w = this.widthAt(this.laid);
			const far = long(sub(b.q, a.q));
			const along = unit(sub(b.q, a.q));
			this.laid += each;
			if (!along) continue;
			const out = unit(more(a.out, along, -dot(a.out, along))) ?? a.up;
			const across = cross(along, out);
			const p = lerp(a.q, b.q, 0.5);
			const s: Vec = [w, far + thick, thick];
			if (isRound(this.style))
				this.own.add({ p, x: along, y: out, z: across, s: [far + thick, w, w], g: 2 });
			else this.own.add({ p, x: across, y: along, z: out, s, g: 0 });
		}
	}

	// ---- the points that draw it

	private points(): PathPoint[] {
		if (this.steps.length === 0) return [];
		// Points well behind the pen are kept, so that nothing there moves.
		const { knots } = this;
		while (knots.length > 1 && knots[knots.length - 1] > this.settled - 8) knots.pop();
		this.choose(knots);
		// A very long line has them further apart, and from then on.
		for (let pass = 0; this.knots.length > POINTS && pass < 6; pass++) {
			this.loosely *= 1.7;
			this.knots = [0];
			this.choose(this.knots);
		}
		while (this.knots.length > POINTS) {
			const last = this.knots.length - 1;
			this.knots = this.knots.filter((k, i) => i % 2 === 0 || i === last || this.steps[k].sharp);
			if (this.knots.length > last / 1.5) break;
		}
		const points = this.knots.map((i) => pointAt(this.steps[i]));
		if (this.style.locks > 1) this.lookBeside(points);
		return points;
	}

	/** What is under strands that part, to either side of each point. */
	private lookBeside(points: PathPoint[]): void {
		const last = Math.max(1, this.steps.length - 1);
		const found = this.knots.map((i) => {
			const one = this.steps[i];
			one.beside ??= this.besideOf(one, i, lockReach(this.style, i / last));
			return one.beside;
		});
		// Each by its neighbours too, so that no strand is thrown about.
		const evened = [0, 1, 2].map((q) =>
			blur(
				blur(
					found.map((all) => all[q]),
					1,
				),
				1,
			),
		);
		points.forEach((point, k) => {
			// What is as good as flat is left out.
			const [turn, left, right] = evened.map((list, q) =>
				Math.abs(list[k]) < (q ? 0.05 : 0.3) ? 0 : Math.round(list[k] * 100) / 100,
			);
			if (turn || left || right) point.beside = [turn, left, right];
		});
	}

	/** Goes `reach` over the ground to either side of a step: how much that turns away, as one arc, and how much higher than the arc it is at its ends. */
	private besideOf(one: Step, i: number, reach: number): Vec {
		const { rest, thick } = this.size;
		const along = this.wayAt(i);
		const across = cross(along, one.out);
		const paces = clamp(Math.ceil(reach / 0.4), 2, 8);
		const each = reach / paces;
		let turned = 0;
		let gone = 0;
		for (const side of [-1, 1]) {
			let p = one.q;
			let n = one.out;
			for (let k = 0; k < paces; k++) {
				const way = unit(more(across, n, -dot(across, n))) ?? across;
				const over = more(more(p, way, side * each), n, each + thick);
				const hit = this.ground(over, [-n[0], -n[1], -n[2]], each * 3 + thick + rest);
				// Off an edge, or up against a wall, is not round.
				if (!hit || dot(hit.n, n) < 0.3) break;
				const flat = unit(more(hit.n, along, -dot(hit.n, along)));
				if (!flat) break;
				turned += Math.atan2(dot(flat, way) * side, dot(flat, n));
				gone += each;
				p = more(hit.p, flat, rest);
				n = flat;
			}
		}
		const turn = gone > 0 ? clamp(turned / gone, -3, 3) : 0;
		const off = [-reach, reach].map((side) => {
			const [x, y, a] = onArc(turn, side);
			const at = more(more(one.q, across, x), one.out, y);
			const up = more([0, 0, 0], across, Math.sin(a));
			const n = more(up, one.out, Math.cos(a));
			const hit = this.ground(more(at, n, reach), [-n[0], -n[1], -n[2]], reach * 2 + rest);
			return (hit ? dot(sub(hit.p, at), n) + rest : 0) + one.raised[side < 0 ? 0 : 1];
		});
		return [turn / RAD, off[0], off[1]];
	}

	/** Goes on from the last of `knots`: each next one as far along as a smooth line between the two is `near` the steps it passes. */
	private choose(knots: number[]): void {
		const near = clamp(this.size.thick * 0.12, 0.015, 0.08) * this.loosely;
		const { step, whole } = this.size;
		const end = this.steps.length - 1;
		const most = Math.max(2, Math.round((Math.max(whole * 3, 4) * this.loosely) / step));
		const kept = knots.length;
		while (knots[knots.length - 1] < end) {
			const from = knots[knots.length - 1];
			const was = knots.length > 1 ? from - knots[knots.length - 2] : most;
			// A smooth line overshoots where one stretch of it is much longer than the last.
			const far = Math.min(end, from + clamp(Math.round(was * 1.8), 3, most));
			let to = from + 1;
			while (to < far && !this.steps[to].sharp && this.follows(from, to + 1, near)) to++;
			knots.push(to);
		}
		// As it is really drawn, by those either side as well: where that strays, one more between.
		for (let pass = 0; pass < 3; pass++) {
			const before = knots.length;
			for (let k = Math.max(0, kept - 2); k + 1 < knots.length; k++) {
				const [a, b] = [knots[k], knots[k + 1]];
				if (b - a < 2 || this.strays(knots, k) <= near * 1.6) continue;
				knots.splice(k + 1, 0, (a + b) >> 1);
				k++;
			}
			if (knots.length === before) break;
		}
	}

	/** Whether a smooth line from step `from` to `to`, going as the steps do at both, passes `near` those between, and faces as they do. */
	private follows(from: number, to: number, near: number): boolean {
		const { steps } = this;
		const [a, b] = [steps[from], steps[to]];
		if (dot(a.out, b.out) < (this.loosely > 1 ? 0.7 : 0.9)) return false;
		const l = long(sub(b.q, a.q));
		const [s, e] = [this.wayAt(from), this.wayAt(to)];
		for (let i = from + 1; i < to; i++) {
			const t = (i - from) / (to - from);
			const [t2, t3] = [t * t, t * t * t];
			let p = more([0, 0, 0], a.q, 2 * t3 - 3 * t2 + 1);
			p = more(p, b.q, 3 * t2 - 2 * t3);
			p = more(more(p, s, l * (t3 - 2 * t2 + t)), e, l * (t3 - t2));
			if (long(sub(p, steps[i].q)) > near) return false;
			const facing = unit(lerp(a.out, b.out, t));
			if (!facing || 1 - dot(facing, steps[i].out) > (1 - FACING) * this.loosely ** 2) return false;
		}
		return true;
	}

	/** How far to one side of the steps between knot `k` and the next the line through `knots` goes, at the most. */
	private strays(knots: readonly number[], k: number): number {
		const at = (i: number) => this.steps[knots[clamp(i, 0, knots.length - 1)]];
		const [b, c] = [at(k), at(k + 1)];
		const a = b.sharp ? b.q : at(k - 1).q;
		const d = c.sharp ? c.q : at(k + 2).q;
		const way = unit(sub(c.q, b.q)) ?? b.along;
		let most = 0;
		for (let i = knots[k] + 1; i < knots[k + 1]; i++) {
			const t = (i - knots[k]) / (knots[k + 1] - knots[k]);
			const off = [0, 1, 2].map(
				(q) =>
					0.5 *
						(2 * b.q[q] +
							(c.q[q] - a[q]) * t +
							(2 * a[q] - 5 * b.q[q] + 4 * c.q[q] - d[q]) * t * t +
							(3 * b.q[q] - a[q] - 3 * c.q[q] + d[q]) * t * t * t) -
					this.steps[i].q[q],
			);
			most = Math.max(most, long(more(off, way, -dot(off, way))));
		}
		return most;
	}

	/** Notes how much too low each step is, by the pieces `points` really make. False where none cuts in. */
	private lift(points: PathPoint[]): boolean {
		// A tip may be any shape: it stands where the ground was felt to be.
		if (points.length < 2 || this.style.tips) return false;
		const { steps } = this;
		const { step, whole, thick } = this.size;
		const r = Math.ceil(whole / 2 / step) + 1;
		const ahead = Math.ceil((whole * 4) / step) + 2;
		let found = false;
		let at = 0;
		for (const piece of shapePieces({
			type: "path",
			pts: points,
			face: [0, 1, 0],
			// The line itself is where one strand along it lies; those that part are seen to by `raise`.
			s: this.style.locks > 1 ? { ...this.style, locks: 1 } : this.style,
		})) {
			// A fin is a wedge too, but stands on the ground by its edge.
			if (piece.lining || (piece.g === 1 && this.style.shape !== "plate")) continue;
			const up = piece.g === 1 ? steps[Math.min(at, steps.length - 1)].out : undefined;
			const deep = Math.min(thick + 0.5, Math.max(...cutsInto(piece, this.ground, up)));
			// The step it is over: pieces come in order, so it is a little after the last one's, but for a new strand's first.
			let least = Number.POSITIVE_INFINITY;
			const seek = (from: number, to: number) => {
				for (let i = from; i < Math.min(steps.length, to); i++) {
					const d = long(sub(steps[i].q, piece.p));
					if (d >= least) continue;
					least = d;
					at = i;
				}
			};
			seek(at, at + ahead);
			if (least > whole * 2) seek(0, steps.length);
			if (deep < 0.02) continue;
			found = true;
			for (let i = Math.max(0, at - r); i <= Math.min(steps.length - 1, at + r); i++)
				steps[i].extra = Math.max(steps[i].extra, deep + steps[at].extra * 0.5);
		}
		if (this.style.locks > 1 && this.raise(points)) found = true;
		return found;
	}

	/** Notes how much too low the strands that part are beside each step. False where none cuts in. */
	private raise(points: PathPoint[]): boolean {
		const { steps } = this;
		const { step, whole, thick } = this.size;
		const last = Math.max(1, steps.length - 1);
		const r = Math.ceil(whole / step) + 1;
		let found = false;
		const f: PathShape = { type: "path", pts: points, face: [0, 1, 0], s: this.style };
		for (const piece of shapePieces(f)) {
			if (piece.lining || piece.g === 1) continue;
			const deep = Math.min(thick + 0.5, Math.max(...cutsInto(piece, this.ground)));
			if (deep < 0.02) continue;
			let at = 0;
			let least = Number.POSITIVE_INFINITY;
			for (let i = 0; i < steps.length; i++) {
				const d = long(sub(steps[i].q, piece.p));
				if (d >= least) continue;
				least = d;
				at = i;
			}
			const one = steps[at];
			const side = dot(sub(piece.p, one.q), cross(this.wayAt(at), one.out));
			const share = Math.abs(side) / lockReach(this.style, at / last);
			// One near the middle is not to be raised by raising the furthest.
			if (share < 0.15) continue;
			found = true;
			const k = side < 0 ? 0 : 1;
			const by = one.raised[k] + deep / clamp(share, 0.5, 1);
			for (let i = Math.max(0, at - r); i <= Math.min(last, at + r); i++)
				steps[i].raised[k] = Math.max(steps[i].raised[k], by * (1 - Math.abs(i - at) / (r * 2)));
		}
		return found;
	}
}

/** The slope a flat thing takes, lying on what is `ys` high at `xs` across: from the highest one side of the middle to the highest the other. On a hump under its middle, half way between how that falls off to either side. */
function slopeOf(xs: readonly number[], ys: readonly number[]): number {
	const mid = xs.indexOf(0);
	let high = mid < 0 ? Number.NEGATIVE_INFINITY : ys[mid];
	let slope: number | null = null;
	const sides: number[] = [];
	let left = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	for (let a = 0; a < xs.length; a++) {
		if (mid >= 0 && xs[a] < 0) left = Math.min(left, (ys[mid] - ys[a]) / -xs[a]);
		if (mid >= 0 && xs[a] > 0) right = Math.max(right, (ys[a] - ys[mid]) / xs[a]);
		if (xs[a] >= 0) continue;
		for (let b = a + 1; b < xs.length; b++) {
			if (xs[b] <= 0) continue;
			const by = (ys[b] - ys[a]) / (xs[b] - xs[a]);
			const h = ys[a] - by * xs[a];
			if (h <= high + 1e-6) continue;
			high = h;
			slope = by;
		}
	}
	if (slope !== null) return slope;
	if (Number.isFinite(left)) sides.push(left);
	if (Number.isFinite(right)) sides.push(right);
	return sides.length ? sides.reduce((sum, v) => sum + v, 0) / sides.length : 0;
}

/** A step as a point of the line, with whatever numbers the points it was drawn between had, straight from one to the other. */
function pointAt({ q, out, from, to, t, sharp, bows }: Step): PathPoint {
	const bow = Math.round(bows * 1000) / 1000;
	const point: Record<string, unknown> = {
		p: q,
		n: out,
		...(sharp ? { sharp } : {}),
		...(bow > 0.004 ? { bow } : {}),
	};
	const [a, b] = [from, to] as unknown as Record<string, unknown>[];
	const mix = (x: number, y: number) => Math.round((x + (y - x) * t) * 1e4) / 1e4;
	for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
		if (key === "p" || key === "n" || key === "sharp" || key === "bow" || key === "beside")
			continue;
		const [x, y] = [a[key] ?? PLAIN[key] ?? b[key], b[key] ?? PLAIN[key] ?? a[key]];
		if (typeof x === "number" && typeof y === "number") point[key] = mix(x, y);
		else if (Array.isArray(x) && Array.isArray(y) && x.length === y.length)
			point[key] = x.map((v, i) => mix(v, y[i]));
	}
	return point as unknown as PathPoint;
}

/** Whether two points say the same: where, which way and by how much. */
function alike(a: DrawnPoint, b: DrawnPoint): boolean {
	if (a === b) return true;
	const [x, y] = [a, b] as unknown as Record<string, unknown>[];
	const keys = Object.keys(x);
	if (keys.length !== Object.keys(y).length) return false;
	return keys.every((key) => {
		const [v, w] = [x[key], y[key]];
		return Array.isArray(v) && Array.isArray(w) ? v.every((one, i) => one === w[i]) : v === w;
	});
}

/** Places on a piece's underside, across it and along it, of half its size. */
const UNDER = [-0.96, 0, 0.96].flatMap((x) => [-0.96, 0, 0.96].map((y) => [x, y] as const));

/** The same on a triangle, of half its height and its length: its right angle, its corners, and between them. */
const CORNERS = [
	[-0.9, 0.9],
	[-0.9, -0.8],
	[0.8, 0.9],
	[-0.9, 0],
	[0, 0.9],
	[-0.1, 0.1],
	[-0.5, 0.5],
] as const;

/** How far the ground comes up through each of some places of a piece's underside: nought where it does not. `up` says which side of a triangle that is. */
export function cutsInto(piece: FlowPiece, ground: Ground, up?: V): number[] {
	const { p, s, g } = piece;
	if (g === 1) {
		const z: Vec = up && dot(up, piece.x) < 0 ? [-piece.x[0], -piece.x[1], -piece.x[2]] : piece.x;
		const over = s[0] + 1;
		return CORNERS.map(([a, b]) => {
			const at = more(
				more(more(p, piece.y, (a * s[1]) / 2), piece.z, (b * s[2]) / 2),
				z,
				-s[0] / 2,
			);
			const hit = ground(more(at, z, over), [-z[0], -z[1], -z[2]], over);
			return hit ? Math.max(0, dot(sub(hit.p, at), z)) : 0;
		});
	}
	// What is round has one line of an underside: that away from the way it faces.
	const [x, y, z] =
		g === 2
			? [piece.z, piece.x, piece.y]
			: g === 3
				? [piece.z, piece.x, piece.y]
				: [piece.x, piece.y, piece.z];
	const [w, l, t] = g === 2 ? [0, s[0], s[1]] : g === 3 ? [0, 0, s[0]] : s;
	const over = t + 1;
	return UNDER.map(([a, b]) => {
		const at = more(more(more(p, x, (a * w) / 2), y, (b * l) / 2), z, -t / 2);
		const hit = ground(more(at, z, over), [-z[0], -z[1], -z[2]], over);
		return hit ? Math.max(0, dot(sub(hit.p, at), z)) : 0;
	});
}

/** A line laid as it is drawn: one for each stroke. */
export const draper = (ground: Ground, style: PathStyle): Draper => new Draper(ground, style);

/** `points` laid on `ground` all at once. A `closed` line comes round to where it began. */
export function drape(
	points: readonly DrawnPoint[],
	ground: Ground,
	style: PathStyle,
	closed = false,
): PathPoint[] {
	if (points.length < 2) return [...points];
	if (!closed || points.length < 3) return new Draper(ground, style).done(points);
	// Twice round, begun half way: the middle of that knows of what is either side of it all along.
	const n = points.length;
	const half = n >> 1;
	const twice = Array.from({ length: n * 2 + 1 }, (_, i) => points[(i + half) % n]);
	const marked = twice.map((q, i) =>
		i === n - half || i === n * 2 - half ? { ...q, sharp: true } : q,
	);
	const all = new Draper(ground, style, false).done(marked);
	const corners = all.flatMap((q, i) => (q.sharp ? [i] : []));
	const start = nearestTo(all, points[0].p, corners[0] ?? 0, all.length >> 1);
	const end = nearestTo(all, points[0].p, start + 3, all.length);
	return all
		.slice(start, end)
		.map((q, i) => (i === 0 && !points[0].sharp ? { ...q, sharp: undefined } : q));
}

function nearestTo(all: readonly PathPoint[], p: V, from: number, to: number): number {
	let at = from;
	for (let i = from; i < Math.min(to, all.length); i++)
		if (long(sub(all[i].p, p)) < long(sub(all[at].p, p))) at = i;
	return at;
}

/** A finished path laid on `ground`, in its own space. As it is, where its style has it lie free. */
export function drapePath(path: PathShape, ground: Ground): PathShape {
	const { s } = path;
	if (!s.lie || s.lie === "free") return path;
	const [x, y, z] = shapeAxes(path);
	const out = (v: V): Vec => more(more(more([0, 0, 0], x, v[0]), y, v[1]), z, v[2]);
	const points = path.pts.map((q) => ({
		...q,
		p: outOf(path, q.p),
		...(q.n ? { n: out(q.n) } : {}),
	}));
	const pts = drape(points, ground, s, path.closed).map((q) => ({
		...q,
		p: into(path, q.p),
		...(q.n ? { n: [dot(x, q.n), dot(y, q.n), dot(z, q.n)] as Vec } : {}),
	}));
	return { ...path, pts };
}
