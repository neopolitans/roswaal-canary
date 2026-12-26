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
import { type Meant, tidyShape } from "../../../../core/flow/tidy/find.js";
import type { Spot } from "../../../../core/flow/tidy/plane.js";
import {
	type AlongClean,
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
} from "./strokes.js";

/** A place of the hand: in the world, on the page, and what the pen said there. */
export interface Place extends PenPoint {
	x: number;
	y: number;
	/** On something else, far off, that the hand chose to go to. */
	leap?: boolean;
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
	/** What it hangs from and what it is hung on, of a brush for the air. */
	hung: readonly [Vec, Vec | null] | null;
	/** The way into the view at a point of the page, as the camera is now, and where that is. */
	ray(x: number, y: number): V3;
	from(): V3;
	/** What is under the pointer, for the end of one that hangs. */
	under(x: number, y: number): Vec | null;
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

function flatOf(stroke: Stroke): Flat | null {
	const { places, on, sheet, floor, eye, back } = stroke;
	const own = places.filter((q) => !q.leap);
	const mean = (of: (q: Place) => V3): Vec =>
		scaled(
			own.reduce<Vec>((sum, q) => add(sum, of(q)), [0, 0, 0]),
			1 / own.length,
		);
	const o = mean((q) => q.p);
	if (floor !== null) o[1] = floor;
	let n: Vec = floor !== null ? [0, 1, 0] : on ? unit(back) : sheet;
	// Square to the way the camera looks, what is round on the page is round there, wherever on the page it is.
	let facing = dot(n, unit(back)) > 0.9999;
	if (on && floor === null && own.every((q) => q.n)) {
		const face = mean((q) => q.n as Vec);
		const way = unit(face);
		const wide = Math.max(...own.map((q) => length(sub(q.p, o))));
		const flat = own.every(
			(q) => Math.abs(dot(sub(q.p, o), way)) < Math.max(0.05, wide * FLAT.off),
		);
		if (length(face) > FLAT.faces && flat && dot(way, unit(sub(eye, o))) > EDGE_ON) {
			n = way;
			facing = false;
		}
	}
	const level = Math.abs(n[1]) > 0.999;
	const x: Vec = level ? [1, 0, 0] : unit(cross([0, 1, 0], n));
	const y = cross(n, x);
	const { x: px, y: py } = own[own.length >> 1];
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
		facing,
		to: (p) => {
			const d = sub(p, o);
			return [dot(d, x), dot(d, y)];
		},
		at: ([u, v]) => add(add(o, x, u), y, v),
	};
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
	private end: Vec | null;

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
		this.end = stroke.hung?.[1] ?? null;
	}

	/** What `stroke`, held still at `held` of the page, was meant to be; null for nothing clean. */
	static of(stroke: Stroke, held: { x: number; y: number }): Clean | null {
		if (stroke.places.length < 3) return null;
		const flat = flatOf(stroke);
		if (!flat) return null;
		const { eye } = stroke;
		const points = stroke.places.flatMap((q): Spot[] => {
			const seen = flat.facing || q.leap || stroke.floor !== null;
			const p = seen ? onPlane(eye, sub(q.p, eye), flat.o, flat.n) : q.p;
			return p ? [flat.to(p)] : [];
		});
		const found = tidyShape(points, { px: flat.px });
		const best = roundSeen(stroke, flat, points, found.best);
		if (!best) return null;
		const also = [...(found.best ? [found.best] : []), ...found.also];
		return new Clean(
			stroke,
			flat,
			best,
			also.filter((one) => one.name !== best.name),
			held,
		);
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
		if (this.stroke.hung) this.end = this.stroke.under(x, y);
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
		if (this.stroke.hung) this.end = null;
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
			if (this.stroke.hung) this.end = null;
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
		const ground = on ? stroke.ground() : null;
		const met = ground && this.cast(run, shut, ground);
		const picks = picked(run, shape, long, shut, APART * Math.min(1, reach / 30), !!met);
		const said = this.said();
		let pts = picks.map((i): PathPoint => {
			const { p, u, corner } = run[i];
			const place = met?.[i];
			const pen = said(u, shut);
			return {
				p: place ? place.p : flat.at(p),
				...(place?.n ? { n: place.n } : {}),
				...(corner ? { sharp: true } : {}),
				...penned(brush.pen, pen),
				pen,
			};
		});
		if (!met) this.hang(pts, shape);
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
		return stroke.made({
			type: "path",
			pts,
			...(shut ? { closed: true } : {}),
			...(parted && !shut ? { parted } : {}),
			face: pts[0].n ?? flat.n,
			seed,
			brush: brush.name,
			s: met ? s : { ...s, lie: undefined },
		});
	}

	/** What is there asked for where the shape is now, as far as it has to be: null for at once. */
	learn(): Promise<void> | null {
		const { stroke, flat } = this;
		if (!stroke.on) return null;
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

	/** The ends of a line for the air where it hangs from: a straight one goes from the one to the other. */
	private hang(pts: PathPoint[], shape: CleanShape): void {
		const { hung } = this.stroke;
		if (!hung || isClosed(shape)) return;
		const last = pts.length - 1;
		pts[0] = { ...pts[0], p: hung[0] };
		if (!this.end) return;
		pts[last] = { ...pts[last], p: this.end };
		if (shape.kind !== "line") return;
		const way = sub(this.end, hung[0]);
		for (let i = 1; i < last; i++) pts[i] = { ...pts[i], p: add(hung[0], way, i / last) };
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
		if (wide / high < 1.15 + (1 - steep)) return circle(own.c, Math.sqrt(wide * high), own.turn);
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
