/**
 * A line held still at its end, as the clean shape it was meant to be
 * (`core/flow/tidy`): drawn by the same brush, sized and turned while the pen
 * is still down, and changed for another or by its points once it is up.
 *
 * It is worked out on a flat: the face the line was drawn on, where that is
 * one, so that a circle on a side wall is a circle there; the sheet a line in
 * the air is on; and else one through the line that faces the camera. From
 * there it is seen as the hand saw it and cast back on what is there, by the
 * same rules as the hand's own line.
 */

import { type Brush, type LinePoints, type PenPoint, penned } from "../../../../core/flow/brush.js";
import { drape, type Ground } from "../../../../core/flow/drape.js";
import {
	type FlowShape,
	type PathPoint,
	type PathShape,
	type PathStyle,
	RINGS_STYLE,
	type RingsShape,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { restOf } from "../../../../core/flow/taper.js";
import { type Meant, tidyShape } from "../../../../core/flow/tidy/find.js";
import type { Spot } from "../../../../core/flow/tidy/plane.js";
import {
	type AlongClean,
	arcAlong,
	type CleanEllipse,
	type CleanShape,
	cleanName,
	cleanPoints,
	followed,
	isClosed,
	leaned,
	perfected,
	pulled,
	traceClean,
} from "../../../../core/flow/tidy/shapes.js";
import { stoodBack } from "../../../../core/sketches/stood.js";
import { type Aired, type Seen, standOff } from "./air.js";
import {
	add,
	between,
	cross,
	dot,
	length,
	onPlane,
	roundTo,
	scaled,
	sub,
	unit,
	type V3,
	widest,
} from "./strokes.js";

/** A place of the hand: in the world, on the page, and what the pen said there. */
export interface Place extends PenPoint {
	x: number;
	y: number;
	/** On something else, far off, that the hand chose to go to. */
	leap?: boolean;
	/** What was behind the hand there, of a line for the air; left out where that was not asked. */
	seen?: Seen | null;
}

/** The stroke it is made from, and what it asks of it. */
export interface Stroke {
	/** The brush at the size it is drawn. */
	brush: Brush;
	style: PathStyle;
	places: readonly Place[];
	/** It lies on what is under it, by the rules of the hand's own line; and else the way the sheet it is on faces. */
	on: boolean;
	sheet: Vec;
	/** How high the floor it is on is; null for one that is on none. */
	floor: number | null;
	/** How far off it is, studs, and the camera it was drawn from. */
	reach: number;
	eye: V3;
	back: V3;
	seed: number;
	/** Where a line for the air goes among what is there; `own`: its ends are still where the hand's were. Null for any other. */
	air: ((pts: readonly PathPoint[], closed: boolean, own: boolean) => Aired<PathPoint>) | null;
	/** The way into the view at a point of the page, as the camera is now, and where that is. */
	ray(x: number, y: number): V3;
	from(): V3;
	/** The places a hand would have given going over `rays`, each with which of them it is of in `x`; none where nothing is met. */
	over(rays: readonly Vec[], ground: Ground): Place[];
	/** What is near, to be felt for many times over. */
	ground(): Ground;
	/** What it makes: the line itself, stood on the floor, or water along it. */
	made(f: PathShape): FlowShape | null;
	/** `laid` with none of it far from `drawn`. */
	near(laid: readonly PathPoint[], drawn: readonly PathPoint[]): PathPoint[];
	/** Terrain asked where `rays` meet it: `ground` knows of it from then on. Null in a place with none. */
	learn(rays: readonly Vec[]): Promise<void> | null;
}

/** Faces within this of the mean of them, and places within this share of its size of one flat, are one face. */
const FLAT = { faces: 0.985, off: 0.03 };
/** A face seen more edge on than this is no flat to draw on. */
const EDGE_ON = 0.15;
/** How far the pen goes from where it rested before the shape follows it, in pixels. */
const HOLDS = 6;
/** Studs between the points of a shape in the air, 30 off; and of one that lies on something, times this. */
const APART = 2.4;
const LAID = 0.8;
/** Places along a shape that what is under it is looked at in, and how far that may be, studs. */
const LOOKED = 160;
const SEES = 4000;
/** How far over a plane what is drawn on it is, studs. */
const CLEAR = 0.03;

/** What are one face of those a stroke went over: how alike they are turned, and how near to one plane, studs. How much of the stroke is on the one it began on, and how far from edge on it is, for that to be drawn on. */
const FACE = { turn: 0.94, off: 0.35, share: 0.12, seen: 0.2 };
/** A shape is laid on what is under it where that is within this of one plane, studs, or this share of the shape's size. */
const PLANE = { off: 0.4, share: 0.03 };
/** Or where it turns and rises no more than this from one place to the next, all but a few times. */
const GENTLE = { turn: 0.72, step: 0.3, rise: 0.5, few: 0.04 };
/** How much of it may be over nothing. */
const HOLES = { asked: 0.02, drawn: 0.12 };
/** What stands out of the plane a shape is drawn on is cleared up to this, studs, or this share of its size. */
const CLEARS = { studs: 2.5, share: 0.3, most: 8 };
const UP: Vec = [0, 1, 0];

interface Flat {
	o: Vec;
	x: Vec;
	y: Vec;
	n: Vec;
	/** How large a point of the screen is there. */
	px: number;
	/** It faces as the camera does: what is round there is round to the eye. */
	facing: boolean;
	to(p: V3): Spot;
	at(p: Spot): Vec;
}

type Plane = Pick<Flat, "o" | "n">;

/** The flat through `o` that faces the way `n`, its X level; null behind the camera. */
function flatOn(stroke: Stroke, { o, n }: Plane): Flat | null {
	const { places, eye, back } = stroke;
	const isLevel = Math.abs(n[1]) > 0.999;
	const x: Vec = isLevel ? [1, 0, 0] : unit(cross([0, 1, 0], n));
	const y = cross(n, x);
	const { x: px, y: py } = places[places.length >> 1];
	const [a, b] = [stroke.ray(px, py), stroke.ray(px + 1, py)].map((d) =>
		scaled(d, -1 / dot(d, back)),
	);
	const deep = -dot(sub(o, eye), back);
	if (deep < 1e-3) return null;
	return {
		o,
		x,
		y,
		n,
		px: Math.max(1e-4, length(sub(b, a)) * deep),
		// Square to the way the camera looks, what is round on the page is round there, wherever on the page it is.
		facing: dot(n, unit(back)) > 0.9999,
		to: (p) => {
			const d = sub(p, o);
			return [dot(d, x), dot(d, y)];
		},
		at: ([u, v]) => add(add(o, x, u), y, v),
	};
}

const meanOf = (all: readonly V3[]): Vec =>
	scaled(
		all.reduce<Vec>((sum, v) => add(sum, v), [0, 0, 0]),
		1 / all.length,
	);

/** The flat a stroke is worked out on: see above. */
function planeOf({ places, on, sheet, floor, eye, back }: Stroke): Plane {
	const own = places.filter((q) => !q.leap);
	const o = meanOf(own.map((q) => q.p));
	if (floor !== null) return { o: [o[0], floor, o[2]], n: UP };
	if (!on) return { o, n: sheet };
	if (own.every((q) => q.n)) {
		const face = meanOf(own.map((q) => q.n as Vec));
		const n = unit(face);
		const wide = Math.max(...own.map((q) => length(sub(q.p, o))));
		const most = Math.max(0.05, wide * FLAT.off);
		const flat = own.every((q) => Math.abs(dot(sub(q.p, o), n)) < most);
		if (length(face) > FLAT.faces && flat && dot(n, unit(sub(eye, o))) > EDGE_ON) return { o, n };
	}
	return { o, n: unit(back) };
}

/**
 * The face a stroke began on, of those it went over: the largest of them
 * where it was hardly on that, and where neither can be drawn on, one that
 * faces the camera as far off as it began.
 */
function beganOn({ places, eye, back }: Stroke): Plane {
	const own = places.filter((q) => q.n && !q.leap);
	const faces: { o: Vec; n: Vec; many: number }[] = [];
	for (const { p, n } of own as { p: Vec; n: Vec }[]) {
		const on = faces.find(
			(one) => dot(one.n, n) > FACE.turn && Math.abs(dot(sub(p, one.o), one.n)) < FACE.off,
		);
		if (on) on.many++;
		else faces.push({ o: p, n, many: 1 });
	}
	const seen = faces.filter(({ o, n }) => dot(n, unit(sub(eye, o))) > FACE.seen);
	const largest = seen.reduce<(typeof faces)[number] | null>(
		(best, one) => (best && best.many >= one.many ? best : one),
		null,
	);
	const first =
		seen[0] === faces[0] && seen[0]?.many >= own.length * FACE.share ? seen[0] : largest;
	return first ?? { o: places[0].p, n: unit(back) };
}

export class Clean {
	/** What else it may be. */
	readonly also: readonly Meant[];
	private shape: CleanShape;
	/** Shift, or a second finger: made even. */
	even = false;
	/** The pen has gone on from where it rested: it sizes the shape. */
	moved = false;
	/** As it was when the pen rested, and where that was. */
	private readonly base: CleanShape;
	private readonly from: Spot;
	/** What is under it is no ground to lie on: it keeps its form, on one plane. */
	private whole: boolean;

	private constructor(
		private readonly stroke: Stroke,
		private readonly flat: Flat,
		best: Meant,
		also: readonly Meant[],
		private readonly held: { x: number; y: number },
	) {
		this.also = [best, ...also];
		this.shape = this.base = best.shape;
		this.from = this.onFlat(held.x, held.y) ?? [0, 0];
		this.whole = stroke.on && !this.canLie(HOLES.drawn);
	}

	/** What `stroke`, held still at `held` of the page, was meant to be; null for nothing clean. */
	static of(stroke: Stroke, held: { x: number; y: number }): Clean | null {
		if (stroke.places.length < 3) return null;
		const flat = flatOn(stroke, planeOf(stroke));
		const clean = flat && Clean.on(stroke, flat, held);
		if (!clean?.whole || !flat?.facing) return clean;
		// It cannot lie there: what it was meant to be on the face it began on.
		const began = flatOn(stroke, beganOn(stroke));
		return (began && Clean.on(stroke, began, held)) ?? clean;
	}

	private static on(stroke: Stroke, flat: Flat, held: { x: number; y: number }): Clean | null {
		const { eye, places } = stroke;
		const points = places.flatMap((q): Spot[] => {
			// On the flat already, or as the eye saw it there.
			const off = Math.abs(dot(sub(q.p, flat.o), flat.n));
			const p = off < 1e-6 ? q.p : onPlane(eye, sub(q.p, eye), flat.o, flat.n);
			return p ? [flat.to(p)] : [];
		});
		const found = tidyShape(points, { px: flat.px });
		const meant = roundSeen(stroke, flat, points, found.best);
		if (!meant) return null;
		// Through the middle of a line that hung it is lower than what that is tied to: it goes from end to end.
		const best =
			stroke.air && meant.shape.kind === "line"
				? { ...meant, shape: leaned({ ...meant.shape, p: [points[0], points[points.length - 1]] }) }
				: meant;
		const also = [...(found.best ? [found.best] : []), ...found.also];
		return new Clean(
			stroke,
			flat,
			best,
			also.filter((one) => one.name !== best.name),
			held,
		);
	}

	/** Whether it can be laid on what is under it: that is near one plane, or changes gently. `holes`: how much of it may be over nothing. */
	private canLie(holes: number): boolean {
		const { stroke, flat } = this;
		const { eye } = stroke;
		const ground = stroke.ground();
		const shut = isClosed(this.now);
		const run = traceClean(this.now, 0, LOOKED);
		if (shut) run.pop();
		const from: Vec = [eye[0], eye[1], eye[2]];
		const hits = run.flatMap(
			({ p }) => ground(from, unit(sub(flat.at(p), eye)), SEES + stoodBack()) ?? [],
		);
		if (hits.length < run.length * (1 - holes)) return false;
		const o = meanOf(hits.map(({ p }) => p));
		const n = unit(meanOf(hits.map((one) => one.n)));
		const size = Math.max(...hits.map(({ p }) => length(sub(p, o)))) * 2;
		const most = Math.max(PLANE.off, size * PLANE.share);
		if (hits.every(({ p }) => Math.abs(dot(sub(p, o), n)) < most)) return true;
		let rough = 0;
		const all = shut ? [...hits, hits[0]] : hits;
		for (let i = 1; i < all.length; i++) {
			const [a, b] = [all[i - 1], all[i]];
			const way = sub(b.p, a.p);
			const rise = Math.max(Math.abs(dot(way, a.n)), Math.abs(dot(way, b.n)));
			if (rise > Math.max(GENTLE.step, length(way) * GENTLE.rise)) return false;
			if (dot(a.n, b.n) < GENTLE.turn) rough++;
		}
		return rough <= all.length * GENTLE.few;
	}

	/** Where the pen is on the flat. */
	private onFlat(x: number, y: number): Spot | null {
		const { stroke, flat } = this;
		const p = onPlane(stroke.from(), stroke.ray(x, y), flat.o, flat.n);
		return p && flat.to(p);
	}

	/** The pen, still down, is at `x`, `y` of the page: the shape is sized and turned after it. */
	follow(x: number, y: number): void {
		if (!this.moved && Math.hypot(x - this.held.x, y - this.held.y) < HOLDS) return;
		this.moved = true;
		const to = this.onFlat(x, y);
		if (to) this.shape = leaned(followed(this.base, this.from, to), undefined, 0.05);
	}

	/** The shape as it is now. */
	get now(): CleanShape {
		return this.even ? perfected(this.shape) : this.shape;
	}
	get name(): string {
		return cleanName(this.now);
	}
	get closed(): boolean {
		return isClosed(this.now);
	}
	/** Another in its place: one of `also`, by its name, or it made even. */
	become(name: string | null): void {
		const other = this.also.find((one) => one.name === name);
		this.shape = other ? other.shape : perfected(this.shape);
		this.even = false;
	}

	/** The points it is changed by, in the world. */
	points(): Vec[] {
		return cleanPoints(this.now).map(this.flat.at);
	}
	/** Holds the point `i` of those: what is answered moves it to a place of the page, `even` with the whole made even. */
	hold(i: number): (x: number, y: number, even: boolean) => void {
		const was = this.now;
		return (x, y, even) => {
			const to = this.onFlat(x, y);
			if (!to) return;
			const next = pulled(was, i, to);
			this.shape = even ? perfected(next) : next;
			this.even = false;
		};
	}

	/** How hard the pen pressed and how far it leant along the stroke, evened out: a closed shape has no seam in it. */
	private readonly said = (() => {
		let told: ((u: number, shut: boolean) => Vec) | null = null;
		return () => {
			told ??= penAlong(this.stroke.places);
			return told;
		};
	})();

	/** The last that was laid, and of what: letting go of one that is laid already is at once. */
	private laid: { shape: CleanShape; even: boolean; f: FlowShape | null } | null = null;
	/** It takes long to lay, as strands that part do: not until the hand lets go. */
	get slow(): boolean {
		return this.stroke.style.locks > 1;
	}

	/** It as the brush makes it. Not `done`, it is only cast on what is there, which is quick. */
	path(done: boolean): FlowShape | null {
		const { shape, even, laid } = this;
		if (!done) return this.made(false);
		if (laid?.shape === shape && laid.even === even) return laid.f;
		const f = this.made(true);
		this.laid = { shape, even, f };
		return f;
	}
	private made(done: boolean): FlowShape | null {
		const { stroke, flat } = this;
		const { style: s, brush, on, seed, reach } = stroke;
		const shape = this.now;
		const shut = isClosed(shape);
		const whole = traceClean(shape, 0, 64);
		const long = longOf(whole);
		if (long < Math.max(0.05, flat.px * 14)) return null;
		const run = traceClean(shape, done ? flat.px * 8 : Math.max(flat.px * 8, long / 48));
		// A closed run ends where it starts: once is enough.
		if (shut) run.pop();
		// Once all there is to know of what is under it is known, and not while it is sized.
		if (on && done) this.whole = !this.canLie(HOLES.asked);
		const ground = on && !this.whole ? stroke.ground() : null;
		const met = ground && this.cast(run, shut, ground);
		const clear = on && !met ? this.clear(run) : null;
		const picks = picked(run, shape, long, shut, APART * Math.min(1, reach / 30), !!met);
		const said = this.said();
		let pts = picks.map((i): PathPoint => {
			const { p, u, corner } = run[i];
			const place = met?.[i];
			const pen = said(u, shut);
			return {
				p: place ? place.p : clear ? clear.at(p) : flat.at(p),
				...(place?.n ? { n: place.n } : clear ? { n: clear.n } : {}),
				...(corner ? { sharp: true } : {}),
				...penned(brush.pen, pen),
				pen,
			};
		});
		const aired = stroke.air?.(pts, shut, !this.moved && this.shape === this.base);
		if (aired) pts = aired.points;
		let parted: PathShape["parted"];
		if (ground && met && done) {
			const drawn: LinePoints<PathPoint[]> = Object.assign(pts, { seed });
			const laid = drape(drawn, ground, s, shut);
			const near = laid.length > 1 ? stroke.near(laid, shut ? roundTo(pts) : pts) : [];
			if (near.length > (shut ? 2 : 1)) {
				pts = near;
				if (laid.parted) parted = { ...laid.parted, of: near.length };
			}
		} else if (met) {
			const off = s.thick * 0.6;
			pts = pts.map((q) => (q.n ? { ...q, p: add(q.p, q.n, off) } : q));
		}
		if (pts.length < (shut ? 3 : 2)) return null;
		const path: PathShape = {
			type: "path",
			pts,
			...(shut ? { closed: true } : {}),
			...(parted && !shut ? { parted } : {}),
			face: pts[0].n ?? flat.n,
			seed,
			brush: brush.name,
			s: met ? s : { ...s, lie: undefined },
		};
		return stroke.made(aired?.wall ? standOff(path, aired.wall) : path);
	}

	/** The plane it is drawn on whole, and its places there: clear of what stands out of that under it. */
	private clear(run: readonly AlongClean[]): { n: Vec; at: (p: Spot) => Vec } {
		const { stroke, flat } = this;
		const { eye, style } = stroke;
		const { o, n } = flat.facing ? beganOn(stroke) : flat;
		const on = (p: Spot): Vec => {
			const at = flat.at(p);
			return (flat.facing ? onPlane(eye, sub(at, eye), o, n) : at) ?? at;
		};
		const places = run.map(({ p }) => on(p));
		const mid = meanOf(places);
		const size = Math.max(...places.map((p) => length(sub(p, mid)))) * 2;
		const high = between(size * CLEARS.share, CLEARS.studs, CLEARS.most);
		const ground = stroke.ground();
		const down = scaled(n, -1);
		const half = widest(style) / 2;
		let out = 0;
		places.forEach((p, i) => {
			const across = unit(cross(n, sub(places[(i + 1) % places.length], p)));
			for (const aside of [-half, 0, half]) {
				const from = add(add(p, n, high), across, aside);
				const hit = ground(from, down, high);
				// What it begins inside of goes on up past any clearing.
				const up = hit ? high - length(sub(hit.p, from)) : 0;
				if (up < high - 1e-3) out = Math.max(out, up);
			}
		});
		const off = out + restOf(style) + CLEAR;
		return { n, at: (p) => add(on(p), n, off) };
	}

	/** What is there asked for where the shape is now, as far as it has to be: null for at once. */
	learn(): Promise<void> | null {
		const { stroke, flat } = this;
		if (!stroke.on && !stroke.air) return null;
		const asked = stroke.learn(
			traceClean(this.now, flat.px * 8).map(({ p }) => sub(flat.at(p), stroke.eye)),
		);
		// There may be more to lie on than there was.
		return asked && asked.then(() => void (this.laid = null));
	}

	/** Where each of `run` is on what is there, as the hand's own line would be; null where that is nowhere. */
	private cast(
		run: readonly AlongClean[],
		shut: boolean,
		ground: Ground,
	): (Place | undefined)[] | null {
		const { stroke, flat } = this;
		const rays = run.map(({ p }) => sub(flat.at(p), stroke.eye));
		const some = shut ? [...rays, rays[0]] : rays;
		const places = stroke.over(some, ground);
		if (places.length === 0) return null;
		const out: (Place | undefined)[] = [];
		for (const q of places) out[q.x] ??= q;
		// A place too near the last to be kept is that one.
		for (let i = 0; i < run.length; i++) out[i] ??= out[i - 1] ?? places[0];
		return out;
	}

	/** A closed one as the outline of a stack of rings that stands out of its flat; null for one that is too small. */
	rings(style: PathStyle): RingsShape | null {
		const { flat } = this;
		const shape = this.now;
		const edge: AlongClean[] =
			shape.kind === "polygon"
				? shape.p.map((p) => ({ p, u: 0, corner: true }))
				: traceClean(shape, 0, 24).slice(0, -1);
		const some = 1 / edge.length;
		const mid = edge.reduce<Spot>(
			(sum, { p }) => [sum[0] + p[0] * some, sum[1] + p[1] * some],
			[0, 0],
		);
		const r = Math.max(...edge.map(({ p }) => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
		if (r < 0.1) return null;
		const own = edge.map(({ p, corner }) => ({
			x: (p[0] - mid[0]) / r,
			z: -(p[1] - mid[1]) / r,
			...(corner ? { sharp: true } : {}),
		}));
		// No more points than an outline is easily changed by.
		const pts = own.length > 24 ? own.filter((q, i) => q.sharp || i % 2 === 0) : own;
		const ring = (y: number, wide: number) => ({
			y: y * r,
			rx: wide * r,
			rz: wide * r,
			x: 0,
			z: 0,
			o: { kind: "own" as const, pts, front: 0 },
		});
		const { colours } = style;
		return {
			type: "rings",
			rings: [ring(1.3, 0.7), ring(0.6, 0.85), ring(0, 1)],
			s: {
				...RINGS_STYLE,
				sides: between(pts.length, 6, 16),
				rows: 7,
				fold: 0,
				turn: 0,
				thick: Math.max(0.05, RINGS_STYLE.thick * (r / 4)),
				c1: colours ? colours[0].c : style.c1,
				c2: colours ? colours[colours.length - 1].c : style.c2,
				...(colours && colours.length > 2 ? { colours } : {}),
			},
			o: flat.at(mid),
			r: [flat.x, flat.n, scaled(flat.y, -1)],
		};
	}
}

const longOf = (run: readonly AlongClean[]): number => {
	let long = 0;
	for (let i = 1; i < run.length; i++)
		long += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
	return long;
};

/** Which of `run` are the line's points: its ends and corners, and between them no more than it takes. */
function picked(
	run: readonly AlongClean[],
	{ kind }: CleanShape,
	long: number,
	shut: boolean,
	apart: number,
	lies: boolean,
): number[] {
	const bends = kind === "ellipse" || kind === "arc" || kind === "curve";
	const step = lies ? apart * LAID : apart;
	const each = lies
		? Math.max(Math.min(step, long / (shut ? 20 : 8)), long / 70)
		: bends
			? long / between(Math.round(long / step), shut ? 10 : 4, 24)
			: Number.POSITIVE_INFINITY;
	const ends = run.flatMap(({ corner }, i) => (corner || i === 0 ? [i] : []));
	const last = shut ? run.length : run.length - 1;
	if (ends[ends.length - 1] !== last) ends.push(last);
	const far = (i: number) => (i === run.length ? 1 : run[i].u) * long;
	const out: number[] = [];
	for (let j = 0; j < ends.length - 1; j++) {
		const [a, b] = [ends[j], ends[j + 1]];
		out.push(a);
		const n = Math.floor((far(b) - far(a)) / each + 0.35);
		for (let q = 1, i = a; q < n; q++) {
			while (i < b && far(i) < far(a) + ((far(b) - far(a)) * q) / n) i++;
			if (i < b && i > out[out.length - 1]) out.push(i);
		}
	}
	if (!shut) out.push(last);
	return out;
}

/** What a pen said along a stroke, evened out: round a closed shape it is the same all the way. */
function penAlong(places: readonly Place[]): (u: number, shut: boolean) => Vec {
	const inner = places.slice(
		Math.floor(places.length * 0.12),
		Math.max(1, Math.ceil(places.length * 0.88)),
	);
	const mean = (of: "press" | "tilt") =>
		places.every((q) => q[of] !== undefined)
			? inner.reduce((sum, q) => sum + (q[of] ?? 0), 0) / inner.length
			: -1;
	const [press, tilt] = [mean("press"), mean("tilt")];
	const to = (v: number) => Math.round(v * 100) / 100;
	return (u, shut) => {
		const own = places[Math.min(places.length - 1, Math.round(u * (places.length - 1)))].press ?? 0;
		return [
			press < 0 ? -1 : to(shut ? press : between(press + (own - press) * 0.62, 0.02, 1)),
			tilt < 0 ? -1 : to(tilt),
			-1,
		];
	};
}

/**
 * On a face seen aslant a circle is round where it lies, whether it was drawn
 * as the eye would see it there or simply as a circle. The flatter it is
 * seen, the less a hand can judge it, and the more is taken for round.
 */
function roundSeen(
	stroke: Stroke,
	flat: Flat,
	points: readonly Spot[],
	best: Meant | null,
): Meant | null {
	if (flat.facing || best?.name === "Circle") return best;
	const { eye, places } = stroke;
	const circle = (c: Spot, r: number, turn: 1 | -1): Meant => {
		const from = Math.atan2(points[0][1] - c[1], points[0][0] - c[0]);
		const shape: CleanEllipse = { kind: "ellipse", c, rx: r, ry: r, rot: 0, from, turn };
		return { name: "Circle", shape, score: 0 };
	};
	const own = best?.shape;
	if (own?.kind === "ellipse") {
		const steep = Math.abs(dot(unit(sub(flat.at(own.c), eye)), flat.n));
		const [wide, high] = [Math.max(own.rx, own.ry), Math.min(own.rx, own.ry)];
		const r = Math.sqrt(wide * high);
		if (wide / high < 1.15 + (1 - steep))
			return own.sweep === undefined
				? circle(own.c, r, own.turn)
				: { name: "Arc", shape: arcAlong(own.c, r, points), score: 0 };
	}
	const seen = tidyShape(places.map(({ x, y }): Spot => [x, y])).best;
	if (seen?.name !== "Circle" || seen.shape.kind !== "ellipse") return best;
	const { c, rx, turn } = seen.shape;
	const [a, b] = [c[0] - rx, c[0] + rx].map((x) =>
		onPlane(eye, stroke.ray(x, c[1]), flat.o, flat.n),
	);
	if (!a || !b || length(sub(a, b)) > stroke.reach * 8) return best;
	return circle(flat.to(scaled(add(a, b), 0.5)), length(sub(a, b)) / 2, turn === 1 ? -1 : 1);
}
