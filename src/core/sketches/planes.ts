/**
 * Where a line drawn in a place's own space lies. A pen gives a place on the
 * page and nothing of how far off it is, so the whole line is looked at, again
 * and again while it is drawn, and laid on the flat that makes the most sense
 * of it. Whichever that is, the line looks the same from where one stands: a
 * change of mind about it costs the hand nothing.
 *
 * Three rules make lines a thing one can walk round: a straight line drawn
 * along one of the ways of what is there runs that way; one from a line to
 * another joins the two; and after the view is turned, the side one looks at
 * is the one meant.
 *
 * Nothing here knows of a page or a renderer.
 */

import type { Vec } from "../flow/recipe.js";
import { type Built, ON_PLANE } from "./built.js";
import { JOINT, POINT } from "./line.js";
import { lineJoints, type Paper, type SketchLine } from "./sketch.js";
import {
	add,
	apart,
	between,
	cross,
	dot,
	long,
	scaled,
	sub,
	turned,
	unit,
	type V3,
} from "./ways.js";

/** The place as it is seen from one camera. Points of the page are in its pixels. */
export interface PlaceView {
	eye: Vec;
	/** From what is looked at back to the camera, 1 long. */
	back: Vec;
	/** How far off what one looks at is, studs. */
	readonly dist: number;
	/** Studs a pixel is across, one stud into the view. */
	pixel: number;
	left: number;
	top: number;
	width: number;
	height: number;
	/** The way into the view, 1 long along the way the camera looks. */
	ray(x: number, y: number): V3;
	/** Where a place is on the page, and how far into the view. */
	page(p: V3): readonly [number, number, number];
	/** What is seen there, and the way out of it. */
	seen(x: number, y: number): { p: Vec; n: Vec } | null;
	/** What is built, to begin and end on. */
	built(): Built | null;
}

/** A flat a line may lie on. It has no edge. */
export interface Plane {
	o: Vec;
	/** The way out of it, along it and up it. */
	n: Vec;
	x: Vec;
	y: Vec;
	/** The lines that belong together, by their number; 0 before there is one. */
	group: number;
	/** It stands on something, and is not only in the air. */
	held: boolean;
	/** Chosen by hand; and drawn on since, so that turning the view is an end to it. */
	chosen: boolean;
	used?: boolean;
	/** The camera it was last drawn on from. */
	from: PlaceView | null;
	/** It is a wall that is there; or, not flat at all, the line follows what is seen. */
	wall?: boolean;
	skin?: boolean;
	/** Chosen by hand, the ways there are to choose from, and which of them it is. */
	ways?: readonly Vec[];
	way?: number;
}

/** What a line begins or ends on. */
export interface Touch {
	p: Vec;
	/** The way out of what it is on. */
	n: Vec | null;
	/** Where that is on the page, and how far into the view. */
	at: readonly [number, number, number];
	/** Pixels off, less for what is likelier to be meant. */
	score: number;
	/** An end, or a corner; else anywhere along it. */
	end: boolean;
	line: SketchLine | null;
	built: "corner" | "middle" | "side" | "edge" | null;
}

export interface PagePoint {
	x: number;
	y: number;
	/** What is seen there, once it was asked. */
	hit?: Hit | null;
}
interface Hit {
	p: Vec;
	n: Vec;
	/** From the camera, studs. */
	far: number;
}

/** A line under way: what it began on, and the flat it lies on for now. */
export interface AirLine {
	raw: readonly PagePoint[];
	/** Pixels round the hand within which it touches a thing. */
	reach: number;
	/** Undefined until it was looked for. */
	start?: Touch | null;
	/** The flat it was put on by hand while it is drawn. */
	chosen?: Plane | null;
	/** The hand is on its way past what is there, and ends on none of it. */
	passing?: boolean;
	laid?: Laid;
	ended?: { x: number; y: number; plane: Plane; touch: Touch | null };
}

export interface Laid {
	plane: Plane;
	/** What it begins on, and ends on. */
	start: Touch | null;
	end: Touch | null;
	/** It belongs with the lines before it. */
	same: boolean;
	/** Those before it were in the air, and stand where this one touches the ground. */
	stands: boolean;
	/** It runs from one line to another, off every flat there is. */
	joins: boolean;
	/** The line before it, which is on this flat after all. */
	takes?: SketchLine;
	/** The flat is the one a clean shape was the most regular on. */
	suits?: boolean;
}

/** How a hand's line is on the page. */
interface Way {
	/** How long, and how far its ends are apart. */
	length: number;
	chord: number;
	dir: readonly [number, number];
	straight: boolean;
	shut: boolean;
}

const RAD = Math.PI / 180;
const UP: Vec = [0, 1, 0];
const level = (v: V3): Vec | null => {
	const flat: Vec = [v[0], 0, v[2]];
	return long(flat) > 1e-4 ? unit(flat) : null;
};
/** The world's level way nearest to `v`. */
const nearAxis = (v: V3): Vec =>
	Math.abs(v[0]) > Math.abs(v[2]) ? [Math.sign(v[0]) || 1, 0, 0] : [0, 0, Math.sign(v[2]) || 1];
const isLevel = (n: V3) => Math.abs(n[1]) > 0.95;

/** What speaks against each flat a shape may be on, beside the one it was laid on: see `flatsFor`. */
const SAID = {
	upright: 0.004,
	across: 0.006,
	ground: 0.011,
	level: 0.014,
	facing: 0.008,
	other: 0.002,
};

type Box = [number, number, number, number];
const NOWHERE = (): Box => [1e9, 1e9, -1e9, -1e9];
const joined = (a: Box, b: ArrayLike<number>, from = 0) => {
	a[0] = Math.min(a[0], b[from]);
	a[1] = Math.min(a[1], b[from + 1]);
	a[2] = Math.max(a[2], b[from + 2]);
	a[3] = Math.max(a[3], b[from + 3]);
};

export const planeName = ({ n, way }: Plane): string =>
	way === 3
		? "Facing you"
		: isLevel(n)
			? "Level"
			: Math.abs(n[1]) > 0.2
				? "Slope"
				: Math.abs(n[2]) > 0.97
					? "Front"
					: Math.abs(n[0]) > 0.97
						? "Side"
						: "Upright";

function wayOf(raw: readonly PagePoint[]): Way {
	const [a, b] = [raw[0], raw[raw.length - 1]];
	const chord = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
	let length = 0;
	let off = 0;
	for (let i = 1; i < raw.length; i++) {
		const q = raw[i];
		length += Math.hypot(q.x - raw[i - 1].x, q.y - raw[i - 1].y);
		off = Math.max(off, Math.abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / chord);
	}
	return {
		length,
		chord,
		dir: [(b.x - a.x) / chord, (b.y - a.y) / chord],
		straight: chord > 26 && off < chord * 0.085 && length < chord * 1.16,
		shut: length > 90 && chord < length * 0.12,
	};
}
/** A line that goes no way yet. */
const STILL: Way = { length: 0, chord: 1e-6, dir: [1, 0], straight: false, shut: false };
/** How near the middle of a line is met, of how near its ends are. */
const BESIDE = 0.45;
/** A line shorter than this, in pixels, ends on nothing yet. */
const ENDS = 34;

/** They are of two things: two lines, or two places of what is built. */
const differs = (a: Touch, b: Touch): boolean =>
	a.line || b.line ? a.line !== b.line : apart(a.p, b.p) > 1e-3;

const joint = (joints: Float32Array, i: number): Vec => [
	joints[i * JOINT],
	joints[i * JOINT + 1],
	joints[i * JOINT + 2],
];
const lastOf = (joints: Float32Array): number => joints.length / JOINT - 1;

/** What is worked out of the lines from one camera, until either is another. */
interface Known {
	screen?: { lines: SketchLine[]; boxes: Float32Array };
	groups: Map<number, Box>;
	within?: { plane: Plane; box: Box };
	closed?: { p: Vec; n: Vec; is: boolean };
}

export class Planes {
	/** The one drawn on, for the next line; null before there is one. */
	plane: Plane | null = null;
	private view!: PlaceView;
	private lines: readonly SketchLine[] = [];
	/** The one drawn last. */
	private last: SketchLine | undefined;
	private known: Known = { groups: new Map() };
	/** The flat the last line went off, by nothing but the way it was drawn. */
	private left: Plane | null = null;
	private readonly onPage = new WeakMap<
		SketchLine,
		{ view: PlaceView; at: Float32Array; box: Box }
	>();

	/** What it is asked of from here on: the camera, and the lines that lie in the place. */
	look(view: PlaceView, lines: readonly SketchLine[], last = lines[lines.length - 1]): void {
		this.last = last;
		if (this.view === view && this.lines === lines) return;
		this.view = view;
		this.lines = lines;
		this.known = { groups: new Map() };
		// All that was drawn on it has gone again.
		const { plane } = this;
		if (plane && !plane.chosen && !lines.some(({ lies }) => lies?.group === plane.group))
			this.plane = null;
	}
	/** A line begins. `reach`: how many pixels round the hand it touches a thing. */
	begin(reach: number): AirLine {
		const { plane } = this;
		if (plane?.chosen && plane.used && plane.from !== this.view) this.free();
		return { raw: [], reach };
	}

	// -- flats ---------------------------------------------------------------------------------

	private at(o: Vec, out: V3, more: Partial<Plane> = {}): Plane {
		const n = unit(out);
		const up = isLevel(n) ? nearAxis(scaled(this.view.back, -1)) : UP;
		const y = unit(add(up, n, -dot(up, n)));
		const own = { o, n, y, x: unit(cross(y, n)) };
		return { ...own, group: 0, held: false, chosen: false, from: null, ...more };
	}
	/** How squarely the camera looks at a flat through `p`. */
	private faces(n: V3, p: V3): number {
		return Math.abs(dot(n, unit(sub(this.view.eye, p))));
	}
	private get near(): number {
		return Math.max(0.06, this.view.dist * 0.005);
	}
	private on(plane: Plane, p: V3): boolean {
		return Math.abs(dot(sub(p, plane.o), plane.n)) < this.near;
	}
	/** Where a point of the page is on it. */
	under({ o, n }: Pick<Plane, "o" | "n">, x: number, y: number): Vec | null {
		const { eye } = this.view;
		const d = this.view.ray(x, y);
		const down = dot(d, n);
		if (Math.abs(down) < 1e-6) return null;
		const t = dot(sub(o, eye), n) / down;
		return t > 0.02 ? add(eye, d, t) : null;
	}
	private studs(p: V3): number {
		return -dot(sub(p, this.view.eye), this.view.back) * this.view.pixel;
	}
	private lies(plane: Plane, line: SketchLine): boolean {
		const joints = lineJoints(line);
		return this.on(plane, joint(joints, 0)) && this.on(plane, joint(joints, lastOf(joints)));
	}

	// -- the lines there are, on the page --------------------------------------------------------

	private shown(line: SketchLine) {
		const was = this.onPage.get(line);
		if (was?.view === this.view) return was;
		const joints = lineJoints(line);
		const n = joints.length / JOINT;
		const at = was?.at.length === n * 3 ? was.at : new Float32Array(n * 3);
		const box = NOWHERE();
		for (let i = 0; i < n; i++) {
			const [x, y, deep] = this.view.page(joint(joints, i));
			// Behind the camera: nowhere on the page.
			const there = deep > 0.2;
			at[i * 3] = there ? x : -1e6;
			at[i * 3 + 1] = there ? y : -1e6;
			at[i * 3 + 2] = there ? deep : 0.2;
			if (there) joined(box, [x, y, x, y]);
		}
		const now = { view: this.view, at, box };
		this.onPage.set(line, now);
		return now;
	}
	private screen() {
		const { known, lines } = this;
		if (!known.screen) {
			const boxes = new Float32Array(lines.length * 4);
			lines.forEach((line, i) => boxes.set(this.shown(line).box, i * 4));
			known.screen = { lines: [...lines], boxes };
		}
		return known.screen;
	}
	private groupBox(group: number): Box {
		let box = this.known.groups.get(group);
		if (!box) {
			box = NOWHERE();
			for (const line of this.lines)
				if (line.lies?.group === group) joined(box, this.shown(line).box);
			this.known.groups.set(group, box);
		}
		return box;
	}

	/** What a point of the page touches. One on `plane` comes before others, and an end before a middle. */
	touch(x: number, y: number, r: number, plane: Plane | null): Touch | null {
		let best: Touch | null = null;
		const { lines, boxes } = this.screen();
		const owned = (p: V3) => (plane && this.on(plane, p) ? ON_PLANE : 0);
		for (let l = 0; l < lines.length; l++) {
			const b = l * 4;
			if (x < boxes[b] - r || y < boxes[b + 1] - r || x > boxes[b + 2] + r || y > boxes[b + 3] + r)
				continue;
			const line = lines[l];
			const { at } = this.shown(line);
			const joints = lineJoints(line);
			const n = at.length / 3;
			const out = line.lies?.out ?? null;
			const better = (p: Vec, u: number, v: number, deep: number, score: number, end: boolean) => {
				if (score < (best?.score ?? r))
					best = { p, n: out, at: [u, v, deep], score, end, line, built: null };
			};
			for (let i = 0; i < n - 1; i++) {
				const a = i * 3;
				const [xa, ya, xb, yb] = [at[a], at[a + 1], at[a + 3], at[a + 4]];
				if (Math.max(xa, xb) < x - r || Math.min(xa, xb) > x + r) continue;
				if (Math.max(ya, yb) < y - r || Math.min(ya, yb) > y + r) continue;
				const [dx, dy] = [xb - xa, yb - ya];
				const t = between(((x - xa) * dx + (y - ya) * dy) / (dx * dx + dy * dy || 1), 0, 1);
				const [u, v] = [xa + dx * t, ya + dy * t];
				const d = Math.hypot(x - u, y - v);
				// Anywhere along a line it is met only close by: most of those a hand comes near it only passes.
				if (d > r * BESIDE) continue;
				const deep = 1 / ((1 - t) / at[a + 2] + t / at[a + 5]);
				const p0 = joint(joints, i);
				const p = add(p0, sub(joint(joints, i + 1), p0), (t / at[a + 5]) * deep);
				const end = (i === 0 && t < 0.02) || (i === n - 2 && t > 0.98);
				better(p, u, v, deep, d - (end ? 5 : 0) - owned(p), end);
			}
			for (const i of [0, n - 1]) {
				const d = Math.hypot(x - at[i * 3], y - at[i * 3 + 1]);
				if (d >= r) continue;
				const p = joint(joints, i);
				better(p, at[i * 3], at[i * 3 + 1], at[i * 3 + 2], d - 7 - owned(p), true);
			}
		}
		const found = best as Touch | null;
		const built = this.view.built()?.touch(x, y, r, plane && ((p) => this.on(plane, p)));
		return built && (!found || built.score + 2 < found.score) ? built : found;
	}

	/** Is a place on the page within what is drawn on `plane`? */
	private within(plane: Plane, x: number, y: number): boolean {
		const { known } = this;
		let was = known.within;
		if (!was || apart(was.plane.n, plane.n) > 1e-6 || !this.on(plane, was.plane.o)) {
			const box = NOWHERE();
			const { lines, boxes } = this.screen();
			lines.forEach((line, i) => {
				if (this.lies(plane, line)) joined(box, boxes, i * 4);
			});
			was = known.within = { plane, box };
		}
		const { box } = was;
		return x > box[0] && y > box[1] && x < box[2] && y < box[3];
	}
	/** A line seen through what is drawn on the plane in hand, further back, is not the one meant. */
	private behind(touch: Touch | null, x: number, y: number): boolean {
		const { plane, view } = this;
		if (!touch || touch.end || !plane || plane.from !== view || this.on(plane, touch.p))
			return false;
		if (!this.within(plane, x, y)) return false;
		const p = this.under(plane, x, y);
		return !!p && apart(p, view.eye) < apart(touch.p, view.eye) - this.near;
	}

	// -- which flat --------------------------------------------------------------------------------

	private hit(q: PagePoint): Hit | null {
		if (q.hit === undefined) {
			const spot = this.view.seen(q.x, q.y);
			q.hit = spot && { ...spot, far: apart(spot.p, this.view.eye) };
		}
		return q.hit;
	}

	/** How far the hand's way is from `u` as that is seen through `p`, in degrees, either way along it. */
	private askew(dir: Way["dir"], p: Vec, u: V3): number {
		const a = this.view.page(p);
		const b = this.view.page(add(p, u, this.studs(p) * 60));
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const l = Math.hypot(dx, dy);
		// It runs into the view: no way on the page is its own.
		if (l < 9 || b[2] < 0.2) return 90;
		return Math.acos(between(Math.abs(dx * dir[0] + dy * dir[1]) / l, 0, 1)) / RAD;
	}

	/** Two lines meet at `p` on that flat: one more from there is likelier to leave it. */
	private closed(plane: Plane, p: Vec): boolean {
		const was = this.known.closed;
		if (was && apart(was.p, p) < 1e-6 && Math.abs(dot(was.n, plane.n)) > 0.9999) return was.is;
		const r = this.near * 4.5;
		let meet = 0;
		for (const line of this.lines) {
			const joints = lineJoints(line);
			const ends = [0, lastOf(joints)].some((i) => apart(joint(joints, i), p) < r);
			if (ends && this.lies(plane, line)) meet++;
			if (meet > 1) break;
		}
		this.known.closed = { p, n: plane.n, is: meet > 1 };
		return meet > 1;
	}

	/**
	 * The flat through `p` for a line that starts there, which would lie on
	 * `plane` with nothing else to say so. `looked`: the view was turned since.
	 */
	private through(plane: Plane, p: Vec, way: Way, looked: boolean, loose = looked): Plane {
		const own = this.faces(plane.n, p);
		if (way.straight) {
			const [x, y, out] = [plane.x, plane.y, plane.n].map((u) => this.askew(way.dir, p, u));
			const along = Math.min(x, y);
			// Where two lines meet already, one more leaves their flat, also where both ways look alike.
			const clear = loose ? out + (this.closed(plane, p) ? (looked ? -3 : 1) : 4) : 12;
			if (out < (looked ? 10 : 6) && along > clear) {
				// Back from it: on the upright flat that goes that way, else the level one.
				const back = [plane.x, plane.y].map((n) => this.at(p, n));
				const good = (one: Plane) => this.faces(one.n, p) + (Math.abs(one.n[1]) < 0.2 ? 0.5 : 0);
				return good(back[0]) >= good(back[1]) ? back[0] : back[1];
			}
		}
		// Seen from another side, the one now looked at is the one meant.
		const others = [plane.x, plane.n, ...(own < 0.16 ? [plane.y] : [])].map((n) => this.at(p, n));
		const best = others.reduce((a, b) => (this.faces(b.n, p) > this.faces(a.n, p) ? b : a));
		if (own < 0.16 || (looked && this.faces(best.n, p) > own * 1.3)) return best;
		return { ...plane, o: this.on(plane, p) ? plane.o : p };
	}

	/** The upright flat at `p` that faces the way nearest to where one looks from. */
	private standing(p: Vec): Plane {
		return this.at(p, nearAxis(level(this.view.back) ?? [0, 0, 1]));
	}

	/** A tall line that ends below on something level stands there: a post, the corner of a wall. */
	private post(raw: readonly PagePoint[], way: Way): Vec | null {
		if (!way.straight || way.chord < this.view.height * 0.2) return null;
		const [a, b] = [raw[0], raw[raw.length - 1]];
		const h = this.hit(a.y > b.y ? a : b);
		if (!h || h.n[1] < 0.9 || h.far > this.view.dist * 2.3) return null;
		return this.askew(way.dir, h.p, UP) < 16 ? h.p : null;
	}

	/** Where there is nothing to go by yet but the place itself. */
	private first(raw: readonly PagePoint[], way: Way): Plane {
		const { view } = this;
		const { dist, back } = view;
		const post = this.post(raw, way);
		if (post) return { ...this.standing(post), held: true };
		const asked: (Hit | null)[] = [];
		let last: PagePoint | null = null;
		for (const q of raw)
			if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 6) {
				asked.push(this.hit(q));
				last = q;
			}
		const hits = asked.filter((h) => h !== null);
		const n = asked.length;
		// Most of it is on one flat side.
		const sides: { h: Hit; many: number }[] = [];
		for (const h of hits) {
			const own = sides.find(
				({ h: { p, n: out } }) =>
					dot(out, h.n) > 0.985 && Math.abs(dot(sub(h.p, p), out)) < Math.max(0.1, h.far * 0.006),
			);
			if (own) own.many++;
			else sides.push({ h, many: 1 });
		}
		const top = sides.reduce<(typeof sides)[number] | null>(
			(a, b) => (a && a.many >= b.many ? a : b),
			null,
		);
		const ground = !!top && top.h.n[1] > 0.9;
		const off = (h: Hit) => add(h.p, h.n, 0.02);
		// Nearly all one draws has the ground behind it. It is meant to lie there only where all of
		// it does, near, and where it would be no further from end to end than it is wide: a circle
		// in the air would be a long streak on the ground.
		if (
			ground &&
			hits.length === n &&
			top.many >= n * 0.97 &&
			hits.every((h) => h.far < dist * 1.7)
		) {
			const a = hits[0].p;
			const run = level(sub(hits[hits.length - 1].p, a));
			if (way.straight) {
				if (run) {
					// Along the ground: the foot of something that stands there.
					const axis = nearAxis(run);
					const along = Math.abs(dot(run, axis)) > 0.94 ? axis : run;
					const plane = this.at(a, cross(along, UP));
					if (this.faces(plane.n, a) > 0.4) return { ...plane, held: true };
				}
			} else {
				const ahead = level(back) ?? [0, 0, 1];
				const aside = cross(ahead, UP);
				const wide = (u: V3) => {
					const on = hits.map((h) => dot(h.p, u));
					return Math.max(...on) - Math.min(...on);
				};
				if (wide(ahead) < wide(aside) * 2) return this.at(off(top.h), top.h.n, { held: true });
			}
		}
		if (
			top &&
			!ground &&
			top.many >= n * 0.85 &&
			this.faces(top.h.n, top.h.p) > 0.12 &&
			top.h.far < dist * 2.2
		)
			return this.at(off(top.h), top.h.n, { held: true, wall: top.h.n[1] < 0.9 });
		// Round something: it follows it.
		const low = Math.min(...hits.map((h) => (h.n[1] > 0.9 ? h.p[1] : Number.POSITIVE_INFINITY)));
		const solid = hits.filter((h) => h.n[1] < 0.9 || h.p[1] > low + 0.5);
		if (solid.length >= n * 0.9 && !way.straight) {
			const leap = Math.max(1.6, dist * 0.05);
			if (solid.every((h, i) => i === 0 || Math.abs(h.far - solid[i - 1].far) < leap))
				return this.at(solid[0].p, back, { skin: true });
		}
		const ahead = add(view.eye, back, -dist);
		const middle =
			solid.length > 1
				? solid[solid.length >> 1].p
				: hits[0] && hits[0].far < dist * 1.4 && hits[0].n[1] < 0.9
					? hits[0].p
					: ahead;
		// In the air: upright, square to the world where one looks nearly along it, else to the
		// camera; and level from high above.
		if (Math.abs(back[1]) > Math.sin(1.05)) return this.at(middle, UP);
		const to = level(back) ?? [0, 0, 1];
		const axis = nearAxis(to);
		const out = dot(to, axis) > 0.8 ? axis : to;
		return this.over(this.at(middle, out), raw);
	}

	/** The ground where `raw` is lowest on the page; null for none that is near. */
	private foot(raw: readonly PagePoint[]): { p: Vec; low: PagePoint } | null {
		const low = raw.reduce((a, q) => (q.y > a.y ? q : a), raw[0]);
		const h = this.hit(low);
		return h && h.n[1] > 0.9 && h.far < this.view.dist * 2.3 ? { p: h.p, low } : null;
	}
	/** `plane` with none of `raw` under the ground it is seen before: else it stands there. */
	private over(plane: Plane, raw: readonly PagePoint[]): Plane {
		const foot = this.foot(raw);
		const at = foot && this.under(plane, foot.low.x, foot.low.y);
		return at && at[1] < foot.p[1] - 0.05 ? this.at(foot.p, plane.n) : plane;
	}

	/** What it ends on: asked again only once its end has moved a little, or the flat is another. */
	private end(line: AirLine, plane: Plane): Touch | null {
		if (line.passing) return null;
		const way = wayOf(line.raw);
		// One that comes round to its own start ends there.
		if (way.shut) return null;
		const touch = this.endOn(line, plane);
		// A curve runs across lines and beside them: only a straight one is drawn up to one.
		return touch && (touch.end || way.straight) ? touch : null;
	}
	private endOn(line: AirLine, plane: Plane): Touch | null {
		const { x, y } = line.raw[line.raw.length - 1];
		const was = line.ended;
		if (
			was &&
			Math.abs(was.x - x) + Math.abs(was.y - y) < 2.5 &&
			apart(was.plane.n, plane.n) < 1e-6 &&
			apart(was.plane.o, plane.o) < 1e-6
		)
			return was.touch;
		const touch = this.touch(x, y, line.reach, plane);
		line.ended = { x, y, plane, touch };
		return touch;
	}

	/** The plane in hand is still the one for a line that starts on nothing at `from`, or on `start` which may not be on it. */
	private stays(plane: Plane, line: AirLine, start: Touch | null, way: Way): boolean {
		const { raw } = line;
		const [from, to] = [raw[0], raw[raw.length - 1]];
		const looked = plane.from !== this.view;
		if (plane.chosen) return true;
		if (start) return !looked || this.on(plane, start.p);
		const box = this.groupBox(plane.group);
		if (looked) {
			const m = Math.max(110, 0.45 * Math.max(box[2] - box[0], box[3] - box[1]));
			if (from.x < box[0] - m || from.y < box[1] - m || from.x > box[2] + m || from.y > box[3] + m)
				return false;
			if (way.length > 30) {
				// A wall that is there, looked at more squarely than the plane is, is meant.
				const f = this.first(raw, way);
				if (f.wall && this.faces(f.n, f.o) > this.faces(plane.n, plane.o) * 1.25) return false;
			}
		} else if (
			way.length > 30 &&
			(to.x < box[0] - 60 || to.x > box[2] + 60 || to.y < box[1] - 60 || to.y > box[3] + 60)
		) {
			// All of it on a wall nearer than the plane, and away from the rest: something new.
			const f = this.first(raw, way);
			const p = f.wall && this.under(plane, from.x, from.y);
			const h = this.hit(from);
			if (p && h && apart(p, this.view.eye) > h.far + 1) return false;
		}
		// Closed round a piece of the ground, beside what is drawn: a plan of something, that lies there.
		return !(way.shut && !this.within(plane, from.x, from.y) && isLevel(this.first(raw, way).n));
	}

	/**
	 * Drawn from one side only, a line that goes up aslant may point where one
	 * that goes back would. The next one tells: two from beside each other on a
	 * flat that meet are both on it, as the two of a gable are.
	 */
	private gable(line: AirLine, start: Touch | null, way: Way) {
		const { left } = this;
		const { last } = this;
		if (!left || !last || !start || left.from !== this.view) return null;
		if (!way.straight || way.length <= ENDS || !this.on(left, start.p)) return null;
		const end = this.end(line, left);
		if (!end?.end || end.line !== last || start.line === last) return null;
		const beside = Math.abs(dot(sub(joint(lineJoints(last), 0), start.p), left.x));
		return beside > this.near * 4 ? { plane: left, end, takes: last } : null;
	}

	private decide(line: AirLine): Laid {
		const { raw } = line;
		const way = wayOf(raw);
		const from = raw[0];
		const own = this.plane;
		if (line.start === undefined) line.start = this.touch(from.x, from.y, line.reach, own);
		let start = line.start;
		if (start?.line && !start.end && way.length > ENDS && !way.straight) start = null;
		if (own && this.behind(start, from.x, from.y)) {
			const end = way.length > ENDS && this.end(line, own);
			if (!(way.straight && end && start && differs(end, start) && !this.on(own, end.p)))
				start = null;
		}
		const laid = { start, end: null, same: false, stands: false, joins: false };
		if (line.chosen) {
			const plane = { ...line.chosen, o: start?.p ?? line.chosen.o, group: own?.group ?? 0 };
			const end = way.length > ENDS ? this.end(line, plane) : null;
			return { ...laid, plane, same: true, end: end && this.on(plane, end.p) ? end : null };
		}

		const gable = this.gable(line, start, way);
		if (gable) return { ...laid, ...gable, same: true };
		const looked = !!own && own.from !== this.view;
		let plane: Plane | null = null;
		let same = false;
		if (own && this.stays(own, line, start, way)) {
			same = true;
			const off = start && !this.on(own, start.p);
			if (own.chosen) plane = off && start ? { ...own, o: start.p } : own;
			else if (off) plane = null;
			else if (start) {
				const end = !looked && way.length > ENDS ? this.end(line, own) : null;
				plane =
					end && differs(end, start) && this.on(own, end.p)
						? own
						: this.through(own, start.p, way, looked, looked || start.end);
			} else {
				const at = this.under(own, from.x, from.y);
				plane = this.faces(own.n, own.o) < 0.16 && at ? this.through(own, at, STILL, true) : own;
			}
		}
		if (!plane && start) {
			plane = this.through(this.at(start.p, start.n ?? this.view.back), start.p, way, true);
			plane = { ...plane, held: true, group: start.line?.lies?.group ?? 0 };
			same = !start.built;
		}
		let stands = false;
		if (!plane) {
			plane = this.first(raw, way);
			same = false;
		} else if (same && own && !own.held && !looked && !own.chosen) {
			const post = !start || start.line?.lies?.group === own.group ? this.post(raw, way) : null;
			if (post) {
				plane = this.at(post, own.n, { held: true, group: own.group });
				stands = true;
			}
		}
		if (same && !plane.group && own) plane = { ...plane, group: own.group };
		// It ends on another line: where that is on the flat, there; where it is not, a straight
		// line goes from the one to the other.
		const end = way.length > ENDS && !plane.skin ? this.end(line, plane) : null;
		if (end && this.on(plane, end.p)) return { ...laid, plane, end, same, stands };
		if (end && start && way.straight && differs(end, start) && !plane.chosen) {
			const off = [plane.x, plane.y].map((u) => this.askew(way.dir, start.p, u));
			if ((start.end && end.end) || Math.min(...off) > 4.5) {
				const run = unit(sub(end.p, start.p));
				const to = unit(sub(this.view.eye, start.p));
				const upright = cross(run, UP);
				const n =
					long(upright) > 0.25 && this.faces(unit(upright), start.p) > 0.15
						? upright
						: cross(cross(run, to), run);
				if (long(n) > 0.12) {
					const held = this.at(start.p, n, { held: true, group: plane.group || own?.group || 0 });
					return { ...laid, plane: held, end, same, joins: true };
				}
			}
		}
		return { ...laid, plane, same, stands };
	}

	// -- a line --------------------------------------------------------------------------------------

	/**
	 * Where each of its points lies: each pulled a little on the page towards
	 * what it starts and ends on, then put on the flat. Null for one that has
	 * no place on it.
	 */
	lay(line: AirLine): (Vec | null)[] {
		const laid = this.decide(line);
		line.laid = laid;
		const { raw } = line;
		const { plane, end, start } = laid;
		const n = raw.length;
		const far = [0];
		for (let i = 1; i < n; i++)
			far.push(far[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
		const whole = far[n - 1] || 1;
		const pull = (to: Touch | null | undefined, q: PagePoint) =>
			to ? [to.at[0] - q.x, to.at[1] - q.y] : [0, 0];
		const own = start && !plane.skin && (laid.stands || this.on(plane, start.p)) ? start : null;
		const a = pull(own, raw[0]);
		const b = pull(end, raw[n - 1]);
		const over = laid.joins ? 1 : between(60 / whole, 0.12, 1);
		const most = this.view.dist * 8;
		return raw.map((q, i) => {
			const u = far[i] / whole;
			const s = Math.max(0, 1 - u / over);
			const t = Math.max(0, 1 - (1 - u) / over);
			if (plane.skin) {
				const h = this.hit(q);
				return h && add(h.p, h.n, 0.02);
			}
			const p = this.under(plane, q.x + a[0] * s + b[0] * t, q.y + a[1] * s + b[1] * t);
			return p && apart(p, this.view.eye) < most ? p : null;
		});
	}

	/**
	 * A line put down almost along the ways of its flat, turned the last little
	 * bit as it is, so that a hand's line stays one: `points`, `POINT` numbers each.
	 */
	leant({ raw, laid }: AirLine, points: Float64Array): Float64Array {
		const n = points.length / POINT;
		if (!laid || laid.plane.skin || laid.joins || n < 2 || !wayOf(raw).straight) return points;
		const { plane, start, end } = laid;
		if (start?.end && end?.end && differs(start, end)) return points;
		const p = (i: number): Vec => [points[i * POINT], points[i * POINT + 1], points[i * POINT + 2]];
		const run = sub(p(n - 1), p(0));
		const [u, v] = [dot(run, plane.x), dot(run, plane.y)];
		const is = Math.atan2(v, u);
		const by = (Math.round(is / (Math.PI / 2)) * Math.PI) / 2 - is;
		if (Math.abs(by) > 3.4 * RAD) return points;
		if ((Math.abs(by) * Math.hypot(u, v)) / this.studs(p(0)) > 20) return points;
		const about = start ? p(0) : end ? p(n - 1) : scaled(add(p(0), p(n - 1)), 0.5);
		const out = points.slice();
		for (let i = 0; i < n; i++)
			out.set(add(about, turned(sub(p(i), about), plane.n, by)), i * POINT);
		return out;
	}

	/**
	 * The flats a closed line may be meant for, the one it lies on first, each
	 * with what speaks against it as a clean shape's score has it: small, for
	 * how regular the shape is there is to say. Only that one where it was
	 * chosen, or is a wall that is there.
	 */
	flatsFor({ raw, laid }: AirLine): { plane: Plane; said: number }[] {
		if (!laid) return [];
		const own = laid.plane;
		if (own.chosen || own.wall) return [{ plane: own, said: 0 }];
		const { start } = laid;
		const { back, dist } = this.view;
		const ground = this.foot(raw)?.p ?? null;
		const [xs, ys] = [raw.map(({ x }) => x), raw.map(({ y }) => y)];
		const mid = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;
		const middle = isLevel(own.n) ? ground : this.under(own, mid(xs), mid(ys));
		const through = start?.p ?? middle ?? this.hit(raw[raw.length >> 1])?.p ?? own.o;
		const out: { plane: Plane; said: number }[] = own.skin
			? []
			: [{ plane: own, said: isLevel(own.n) && !laid.same ? SAID.ground : 0 }];
		const add = (o: Vec, n: Vec, said: number, stands = true) => {
			// None of it is under the ground it is over.
			const plane = stands && !start ? this.over(this.at(o, n), raw) : this.at(o, n);
			if (this.faces(plane.n, plane.o) < 0.26) return;
			if (
				out.some(
					(one) => Math.abs(dot(one.plane.n, plane.n)) > 0.9995 && this.on(one.plane, plane.o),
				)
			)
				return;
			out.push({ plane, said: said + (laid.same ? SAID.other : 0) });
		};
		const to = level(back);
		if (to) {
			const axis = nearAxis(to);
			add(through, axis, SAID.upright);
			add(through, to, SAID.upright);
			add(through, cross(axis, UP), SAID.across);
		}
		const hits = raw.map((q) => this.hit(q));
		const flat =
			!!ground &&
			hits.every(
				(h) => h && h.n[1] > 0.9 && Math.abs(h.p[1] - ground[1]) < 0.3 && h.far < dist * 2.3,
			);
		if (flat && ground) add([ground[0], ground[1] + 0.02, ground[2]], UP, SAID.ground, false);
		else add(through, UP, SAID.level, false);
		add(through, back, SAID.facing);
		return out;
	}

	/** It is to lie on `plane`, of those `flatsFor` gave: where each of its points is there. */
	put(line: AirLine, plane: Plane): (Vec | null)[] {
		const was = line.laid;
		const alone = { start: was?.start ?? null, end: null, joins: false };
		line.laid =
			was?.plane === plane
				? { ...was, ...alone, takes: undefined }
				: { ...alone, plane, same: false, stands: false, suits: true };
		return line.raw.map((q) => this.under(plane, q.x, q.y));
	}

	/** It is done: its flat is the one in hand for the next. Answers what is kept with it, or null for one that lies on no flat. */
	done({ laid, chosen }: AirLine): NonNullable<SketchLine["lies"]> | null {
		if (!laid) return null;
		const { plane, same, joins, end, suits } = laid;
		const own = this.plane;
		const went = !!own && own.from === this.view && same && !joins && !end && !chosen;
		this.left = went && Math.abs(dot(own.n, plane.n)) < 0.999 ? own : null;
		if (plane.skin) return null;
		const most = this.lines.reduce((m, { lies }) => Math.max(m, lies?.group ?? 0), 0);
		const group = plane.group || most + 1;
		const was = this.plane;
		// One that joins two others is on no flat to go on with; nor is a shape on one of its own
		// where there are lines already, or on one that leans as the camera does.
		const upright = Math.abs(plane.n[1]) < 0.02 || isLevel(plane.n);
		if (suits && (was || !upright)) return { out: plane.n, eye: this.view.eye, group };
		if (!(joins && was))
			this.plane = {
				...plane,
				group,
				held: plane.held || (same && !!was?.held),
				from: this.view,
				chosen: !!chosen || plane.chosen,
				used: true,
			};
		else if (!was.group) this.plane = { ...was, group };
		return { out: plane.n, eye: this.view.eye, group };
	}

	/** The next flat through `at`, or the place in hand: the one across it, the level one, the one that faces you, and round again. */
	next(at: Vec | null): Plane {
		const own = this.plane;
		const { view } = this;
		const here = at ?? own?.o ?? add(view.eye, view.back, -view.dist);
		const base = own ?? this.standing(here);
		const ways = base.ways ?? [base.n, base.x, base.y];
		const all = [...ways].sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
		const you = level(view.back) ?? [0, 0, 1];
		const was = base.way ?? all.findIndex((n) => Math.abs(dot(n, base.n)) > 0.999);
		let way = own ? (was + 1) % 4 : 0;
		if (way === 3 && all.some((n) => Math.abs(dot(you, n)) > 0.985)) way = 0;
		const plane = this.at(here, way === 3 ? you : all[way], {
			ways: all,
			way,
			group: base.group,
			held: true,
			chosen: true,
			from: view,
		});
		this.plane = plane;
		return plane;
	}
	/** It is found by what is drawn again. */
	free(): void {
		if (this.plane)
			this.plane = { ...this.plane, chosen: false, used: false, ways: undefined, way: undefined };
	}

	/** The flat a pen held here would draw on, and what it would begin on: for the guide. */
	guess(x: number, y: number, reach: number): { plane: Plane | null; start: Touch | null } {
		const { plane, view } = this;
		let start = this.touch(x, y, reach, plane);
		if (this.behind(start, x, y)) start = null;
		if (start) {
			const { p, n } = start;
			const on = plane && this.on(plane, p);
			if (plane?.chosen) return { plane: { ...plane, o: p }, start };
			if (plane && on) return { plane: this.through(plane, p, STILL, plane.from !== view), start };
			return { plane: this.through(this.at(p, n ?? view.back), p, STILL, true), start };
		}
		if (plane) {
			if (plane.chosen || plane.from === view) return { plane, start };
			const box = this.groupBox(plane.group);
			const m = Math.max(110, 0.45 * Math.max(box[2] - box[0], box[3] - box[1]));
			if (x > box[0] - m && y > box[1] - m && x < box[2] + m && y < box[3] + m)
				return { plane, start };
		}
		const h = this.hit({ x, y });
		if (h && h.far < view.dist * 2.3)
			return { plane: h.n[1] > 0.9 ? this.standing(h.p) : this.at(h.p, h.n), start };
		return { plane: this.standing(add(view.eye, view.back, -view.dist)), start };
	}

	/** The one in hand as a sheet to look square at: as large as the lines on it. */
	sheet(): Paper | null {
		const { plane } = this;
		if (!plane) return null;
		const { o, x, y } = plane;
		const box = NOWHERE();
		for (const line of this.lines) {
			if (!this.lies(plane, line)) continue;
			const joints = lineJoints(line);
			for (let i = 0; i <= lastOf(joints); i++) {
				const d = sub(joint(joints, i), o);
				const [u, v] = [dot(d, x), dot(d, y)];
				joined(box, [u, v, u, v]);
			}
		}
		if (box[0] > box[2]) return { at: o, right: x, up: y, size: [16, 11], solid: 0 };
		return {
			at: add(add(o, x, (box[0] + box[2]) / 2), y, (box[1] + box[3]) / 2),
			right: x,
			up: y,
			size: [Math.max(5, (box[2] - box[0]) * 1.15), Math.max(4, (box[3] - box[1]) * 1.15)],
			solid: 0,
		};
	}

	/** Whether a line lies on the plane in hand, all but its middle asked. */
	isOn(line: SketchLine): boolean {
		return !!this.plane && this.lies(this.plane, line);
	}
}

/** `line` put on another flat, looking as it did from where it was drawn; itself where it has no place there. */
export function relaid(line: SketchLine, { o, n }: Pick<Plane, "o" | "n">): SketchLine {
	const { lies, points: from } = line;
	if (!lies) return line;
	const { eye } = lies;
	const points = from.slice();
	let first = 0;
	for (let i = 0; i < points.length; i += POINT) {
		const v = sub([from[i], from[i + 1], from[i + 2]], eye);
		const down = dot(v, n);
		if (Math.abs(down) < 1e-6) return line;
		const t = dot(sub(o, eye), n) / down;
		if (!(t > 0.02 && t < 30)) return line;
		first ||= t;
		points.set(add(eye, v, t), i);
	}
	return { ...line, points, wide: line.wide * first, lies: { ...lies, out: n } };
}
