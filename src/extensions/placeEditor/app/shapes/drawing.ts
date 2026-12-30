/**
 * A line as it is drawn: where each place of the hand is in the world, and
 * the path that makes.
 *
 * It begins on what is under the hand, and lies on that and on whatever it
 * crosses (`core/flow/drape.ts`); with nothing there it is drawn on a sheet
 * that faces the camera. How it follows can be chosen too: always, or never.
 *
 * Off an edge it goes on in the air, as far off as it was, and stays there
 * until what is under the hand is no further off than the line itself. Nothing
 * further back takes it, be that a mountain or the next row of posts. What it
 * is on is felt for a little way round the tip (`feel.ts`): a gap that the tip
 * passes over is no edge.
 *
 * What the pen said is the brush's to answer, and so is how much a shaky hand
 * is steadied: `core/flow/brush.ts`, which has the steadied line laid.
 *
 * A brush that is for the air goes from what it begins on to what it ends on,
 * post to post, and round or along what is between: see `air.ts`.
 *
 * Where a grid is shown it is the floor: see `floor.ts`.
 *
 * Kept still at its end, it is the clean shape it was meant to be: see
 * `clean.ts`.
 *
 * One ray is asked a frame, for the newest place; those before it lie between
 * the last one's and its. Terrain is the host's, and answers a moment later:
 * the line waits for it.
 */

import { type Hanged, hangPath } from "../../../../core/flow/above.js";
import { type Brush, type LinePoints, sizedStyle, styleOf } from "../../../../core/flow/brush.js";
import { type Draper, draper, type Ground, grounds } from "../../../../core/flow/drape.js";
import { thrownOver } from "../../../../core/flow/over.js";
import {
	OFF,
	type PathPoint,
	type PathShape,
	type PathStyle,
	SEEDS,
	type Vec,
} from "../../../../core/flow/recipe.js";
import {
	bandOf,
	type Course,
	courseOf,
	type From,
	flatIn,
	Post,
	reaching,
	strandsOf,
	type Thing,
	type Way,
	woundOn,
} from "../../../../core/flow/wind.js";
import { aheadOf, offOf, shareOf, stoodBack } from "../../../../core/sketches/stood.js";
import { type Aired, aired, clearOf, hangsDown, type Seen, standOff } from "./air.js";
import { Clean, type Place } from "./clean.js";
import {
	feltRound,
	type Gaps,
	isParted,
	isPlace,
	ROUND,
	SPOTS,
	spotsRound,
	startsOn,
	stepAt,
	under,
} from "./feel.js";
import { beginsOnFloor, FLOOR, floorGround, onFloor, stood, takesFloor } from "./floor.js";
import type { HandEvent } from "./hands.js";
import { Held } from "./held.js";
import { Patches } from "./patches.js";
import {
	acrossOf,
	add,
	between,
	closes,
	dot,
	lean,
	length,
	lieOff,
	onPlane,
	type PenChoice,
	pressureShaped,
	scaled,
	sub,
	unhooked,
	unit,
	type V3,
	widest,
} from "./strokes.js";

/** Where a ray meets something: how many of its own lengths along it, the way the face there looks, and whose row it is. */
export interface Hit {
	t: number;
	normal: readonly number[];
	id: number;
	/** It is Terrain's own, or the water's surface. */
	is?: "land" | "water";
}
/** Terrain's, which is no row's. */
export const TERRAIN = 0xffffffff;

/** Whether a line lies on what is under it: where it begins on something, always, or never. */
export type Follow = "auto" | "on" | "off";

/** The camera: from what it looks at back to it, how far, and how far down it looks. */
export interface Eye {
	eye: V3;
	back: V3;
	target: V3;
	dist: number;
	pitch: number;
}

/** What a line asks of the view it is drawn in. */
export interface LineHost {
	look(): Eye;
	ray(x: number, y: number): number[];
	/** What a ray meets first of the parts and the shapes. */
	ground(eye: V3, dir: V3): Hit | null;
	/** What it meets of Terrain within `most` lengths of the unit `dir`; null in a place with none. */
	terrain(eye: V3, dir: V3, most: number): Promise<Pick<Hit, "t" | "normal"> | null> | null;
	/** What each of `dirs`, which are close together, meets first; left out, one ray alone is gone by. */
	feel?(eye: V3, dirs: readonly V3[]): (Hit | null)[];
	/** The same of Terrain as it is drawn, and its water, answered at once: `terrain` has nothing to say then. */
	land?(eye: V3, dir: V3, most: number): Pick<Hit, "t" | "normal"> | null;
	/** The ground near `at`, to be felt for many times over. */
	beneath(at: V3, reach: number): Ground;
	/** The colour of the water here; null in a place with none. */
	waterColour?(): string | null;
	/** How high Isolate's grid is; null without one. */
	grid(): number | null;
	/** Where the last line comes nearest to a place of the page, and how many pixels off that is. */
	last?(x: number, y: number): { p: V3; off: number } | null;
	/** A place to draw as far off as, with nothing under the hand. */
	through(): V3 | null;
	/** What a line can be wound round of which the row `id` is, near `at`; null for a wall, a floor and the like. */
	thing?(id: number, at: V3): Thing | null;
	/** The end of a line that this one goes on from; null for a line of its own. */
	from?(): V3 | null;
	/** The sheet that was put there by hand to be drawn on, whatever else is there; null for none. */
	sheet?(): Sheet | null;
	screen(p: V3): readonly [number, number] | null;
	/** Terrain has answered: the line has more in it. */
	redraw(): void;
	/** And it was ended while that was asked. */
	ended(): void;
}

/** A flat with no edge: a place on it, and the way it faces, 1 long. */
export interface Sheet {
	p: Vec;
	n: Vec;
}

/** A hand that went over more things than this was not on its way round one. */
const PASSED = 40;

/** Numbers a queued sample has: its place on the page, its pressure, its lean and when. */
const SAMPLE = 5;
/** How far Terrain is looked for, studs. */
const GROUND_REACH = 4000;
const reached = () => GROUND_REACH + stoodBack();
/** Down this steeply with nothing under the pen, a line lies flat. */
const STEEP = 1.1;
/** Out in the air, what is no further behind the line than this is come to again: likewise. */
const LANDS = { studs: 1, share: 0.012 };
/** So much of what is round the tip has to be as far off, for a line to end on what is behind it: on the next post, no more than so many times as far off, and on what is behind that. */
const PLAIN = { next: 0.45, behind: 0.8 };
const NEXT = 1.25;
/** One face leads to another that is no further off its flat than this, studs, and a share of how far the hand went. */
const LED = { studs: 0.3, share: 0.5 };
/** How much further a face is taken to go than it did, and the steepest one is taken to be. */
const SLOPE = 1.6;
const EDGE_ON = 0.12;
/** Something nearer than the line by more than this share of how far off it is, is passed behind. */
const NEARER = 0.15;
/** What a mouse and a finger say of pressure is nothing: only a pen's is its own. */
export const pressureOf = (e: HandEvent): number =>
	e.pointerType === "pen" && Number.isFinite(e.pressure) ? e.pressure : 0;

/** The brush a line is drawn with, and how many times its own size. */
export interface Drawn {
	brush: Brush;
	width: number;
	thick: number;
}

/** What a line is drawn with, as far as where it goes depends on it. */
export interface Drawer {
	brush: Brush;
	/** The brush at the size it is drawn. */
	style: PathStyle;
	follow: Follow;
}

/** Where a line begins, and what it goes on: see `begun`. */
export interface Begun {
	/** Where its middle is, off what it lies on by its own thickness. */
	at: Vec;
	/** What it is on, and follows; null in the air. */
	on: Hit | null;
	/** What it hangs from, or will: where a line for the air begins on something. */
	tied: Vec | null;
	/** Its sheet in the air, and the one the brush faces along. */
	sheet: Vec;
	face: Vec;
	/** It hangs from what is there. */
	hangs: boolean;
	/** It keeps to a sheet put there by hand. */
	put: boolean;
	floor: number | null;
}

/** How a sheet there is seen: facing the eye. */
const facing = ({ p, n }: Sheet, eye: V3): Vec => (dot(sub(eye, p), n) < 0 ? scaled(n, -1) : n);

/**
 * Where a line begun along `dir` begins, and the sheet it is on: what the
 * line itself asks (`Drawing.place`), and the grid that shows it before
 * there is one. `met`: what the ray meets first. Null where a sheet put there
 * by hand is not seen along it.
 */
export function begun(
	host: LineHost,
	{ brush, style, follow }: Drawer,
	{ eye, back, dir, met }: { eye: V3; back: V3; dir: V3; met: Hit | null },
): Begun | null {
	const put = host.sheet?.() ?? null;
	if (put) {
		const at = onPlane(eye, dir, put.p, put.n);
		const n = facing(put, eye);
		const none = { on: null, tied: null, hangs: false, floor: null };
		return at && { ...none, at, sheet: n, face: n, put: true };
	}
	const { dist } = host.look();
	const grid = host.grid();
	const floor =
		grid !== null && takesFloor(brush, follow) && beginsOnFloor(eye, dir, grid, dist, met)
			? grid
			: null;
	const on =
		floor === null ? met : onFloor({ eye, dir, y: floor, dist }, met, null, follow === "on");
	const facesYou: Vec = [back[0], back[1], back[2]];
	const own = { floor, put: false };
	const hangs = follow === "auto" && isForAir(brush);
	const end = host.from?.() ?? null;
	const far = on && end && length(sub(add(eye, dir, on.t), end));
	if (end && !(on && !hangs && far !== null && far < Math.max(1, dist * 0.06))) {
		// As far off as the end it goes on from, whatever is seen behind that.
		const at = onPlane(eye, dir, end, back) ?? [end[0], end[1], end[2]];
		const face = unit(back);
		return { ...own, at, on: null, tied: at, sheet: facesYou, face, hangs };
	}
	if (hangs) {
		const tied = on && add(add(eye, dir, on.t), unit(on.normal), TIED);
		const free = tied ? { at: tied, sheet: facesYou } : inAir(host, eye, dir, lieOff(style));
		const upon = free.sheet[1] !== 1 && hangsDown(style) ? upright(back) : free.sheet;
		return { ...own, at: free.at, on: null, tied, sheet: upon, face: upon, hangs: true };
	}
	if (on) {
		const n = unit(on.normal);
		const at = add(add(eye, dir, on.t), n, lieOff(style));
		return { ...own, at, on, tied: null, sheet: facesYou, face: n, hangs: false };
	}
	const free = inAir(host, eye, dir, lieOff(style));
	return { ...own, ...free, on: null, tied: null, face: unit(back), hangs: false };
}

/** Where a line with nothing under it begins, and the way the sheet it is drawn on faces. `off`: how far over a floor its middle is. */
function inAir(host: LineHost, eye: V3, dir: V3, off: number): { at: Vec; sheet: Vec } {
	const { target, pitch, back, dist } = host.look();
	const flat = (through: V3) => {
		const at = onPlane(eye, dir, through, [0, 1, 0]);
		return at && { at, sheet: [0, 1, 0] as Vec };
	};
	const sheet: Vec = [back[0], back[1], back[2]];
	const grid = host.grid();
	if (grid !== null && pitch > STEEP) {
		const on = flat([0, grid + off, 0]);
		if (on) return on;
	}
	const near = host.through();
	const far = near ? aheadOf(-dot(sub(near, eye), back)) : 0;
	const through = near && far > dist * 0.1 && far < dist * 4 ? near : target;
	return (
		(pitch > STEEP ? flat(through) : null) ?? {
			at: onPlane(eye, dir, through, back) ?? [through[0], through[1], through[2]],
			sheet,
		}
	);
}

export class Drawing extends Held {
	private low = 2;
	private high = -1;
	private queue = new Float64Array(SAMPLE * 64);
	private queued = 0;
	private asking = false;
	/** It follows what is under it. */
	private on = false;
	/** It has gone off an edge, and is in the air. */
	private air = false;
	/** Where on the page it was when that was last looked at. */
	private tip: readonly [number, number] = [0, 0];
	/** Where it is, how the face there looked, and the sheet it is drawn on in the air. */
	private at: Vec | null = null;
	/** The brush is for the air. */
	private hangs: boolean;
	private readonly gaps: Gaps;
	/** It keeps to a sheet put there by hand. */
	private put = false;
	private seed: number | null = null;
	private faced: V3 = [0, 0, 1];
	private sheet: Vec = [0, 0, 1];
	/** The way the surface it began on faces, or the camera's; and how far off that is, studs. */
	private face: Vec = [0, 0, 1];
	private reach: number;
	/** For the air: how far off what it last went along is. */
	private held = 0;
	/** How high the floor it was begun on is; null for one that lies on none. */
	private floor: number | null = null;
	private laid: Draper | null = null;
	private readonly raw: Place[] = [];
	/** The brush at the size it is drawn, and how far off what it lies on its middle is. */
	private readonly style: PathStyle;
	private readonly off: number;

	constructor(
		private readonly host: LineHost,
		private readonly drawn: Drawn,
		pen: () => PenChoice,
		private readonly follow: Follow,
		private readonly isPen: boolean,
		now: () => number = () => performance.now(),
		/** It is felt for as far round as a finger is wide. */
		private readonly finger = false,
	) {
		super(pen, now, true);
		this.reach = host.look().dist;
		this.style = sizedStyle(drawn.brush.s, drawn.width, drawn.thick);
		this.off = lieOff(this.style);
		this.hangs = follow === "auto" && isForAir(drawn.brush);
		this.gaps = gapsOf(drawn.brush);
	}

	/** A pen whose pressure never moves from 0 or a half is not telling it. */
	get deaf(): boolean {
		return this.isPen && this.low === this.high && (this.high === 0 || this.high === 0.5);
	}

	/** It has all the pieces one shape has: the hand goes on, and it does not. */
	full = false;
	/** The last of it taken away again, a little at a time, and nothing more heard. False once there is no more to take. */
	shorter(): boolean {
		this.full = true;
		this.queued = 0;
		const { raw } = this;
		if (raw.length < 4) return false;
		raw.length = Math.floor(raw.length * 0.96);
		this.at = raw[raw.length - 1].p;
		this.laid = null;
		return true;
	}

	/** One more place of the hand. `lifted`: where it let go, whose pressure is none. */
	hear(e: HandEvent, lifted = false): void {
		if (this.full || !this.goesOn(e, lifted)) return;
		const o = this.queued * SAMPLE;
		if (o + SAMPLE > this.queue.length) {
			const more = new Float64Array(this.queue.length * 2);
			more.set(this.queue);
			this.queue = more;
		}
		if (!lifted && this.isPen) {
			this.low = Math.min(this.low, pressureOf(e));
			this.high = Math.max(this.high, pressureOf(e));
			this.heard++;
		}
		this.queue[o] = e.clientX;
		this.queue[o + 1] = e.clientY;
		this.queue[o + 2] = lifted ? -1 : pressureOf(e);
		this.queue[o + 3] = lean(e, this.pen());
		this.queue[o + 4] = e.timeStamp;
		this.queued++;
	}

	protected get settled(): boolean {
		return !this.asking && this.queued === 0;
	}
	protected cleaned(held: { x: number; y: number }): Clean | null {
		return this.raw.length > 0 && !this.wound ? Clean.of(this.stroke(), held) : null;
	}

	/** The line as `clean.ts` takes it: the camera is as it is now, whatever it does later. */
	private stroke() {
		const { host, raw, on, style, seed, reach, drawn } = this;
		const look = host.look();
		const eye: V3 = [...look.eye];
		const back: V3 = [...look.back];
		let ground: Ground | null = null;
		const lie = !on ? undefined : style.lie === "over" ? "over" : "on";
		return {
			brush: drawn.brush,
			style: { ...style, lie } as PathStyle,
			places: raw,
			on,
			floor: this.floor,
			sheet: this.sheet,
			reach,
			eye,
			back,
			seed: seed ?? seedAt(raw[0].p),
			ray: (x: number, y: number) => host.ray(x, y),
			from: () => host.look().eye,
			air: this.airs
				? (pts: readonly PathPoint[], closed: boolean, own: boolean) => {
						const known = raw.flatMap(({ seen }) => (seen === undefined ? [] : [seen]));
						const ends = own && known.length > 0 && [known[0], known[known.length - 1]];
						const out = aired(pts, {
							eye,
							back,
							clear: clearOf(style),
							closed,
							bends: true,
							seen: (place, share) =>
								// What the hand tied it to, and not what is seen past that from where it is now.
								(ends && share === 0 ? ends[0] : ends && share === 1 ? ends[1] : null) ??
								this.behind(sub(place, eye), eye),
						});
						// Made level or upright on the page it is a little off what it was drawn to.
						const { points } = out;
						const last = points.length - 1;
						if (ends && !closed)
							for (const [i, one] of [
								[0, ends[0]],
								[last, ends[1]],
							] as const)
								if (one && length(sub(one.p, points[i].p)) < widest(style) * 2 + reach * 0.03)
									points[i] = { ...points[i], p: [...one.p] as Vec };
						return out;
					}
				: null,
			over: (rays: readonly Vec[], at: Ground) => this.walked(rays, at, eye, back),
			ground: () => {
				ground ??= this.felt(raw[0].p);
				return ground;
			},
			made: (f: PathShape) => this.stands(f, { eye: [eye[0], eye[1], eye[2]] }),
			near: (laid: readonly PathPoint[], from: readonly PathPoint[]) =>
				nearTo(laid, from, strayOf(style), eye),
			learn: (rays: readonly Vec[]) => this.learn(rays, eye),
		};
	}

	// -- round something: see core/flow/wind.ts ----------------------------------------------------

	/** What the hand has been over, each where it was met; and what of that a line can be wound round. */
	private readonly passed = new Map<number, Vec>();
	private readonly posts = new Map<number, Post | null>();
	private wound = false;
	/** It goes round something. */
	get isRound(): boolean {
		return this.wound;
	}
	/** It began on something. */
	private begins = false;

	private postOf(id: number, at: Vec): Post | null {
		let post = this.posts.get(id);
		if (post === undefined) {
			const thing = this.host.thing?.(id, at) ?? null;
			post = thing && new Post(thing, lieOff(this.style) + 0.02, bandOf(this.style));
			this.posts.set(id, post);
		}
		return post;
	}
	/** Whether a line of this brush goes round things at all. */
	private get goesRound(): boolean {
		return (
			!!this.host.thing &&
			this.follow !== "off" &&
			!this.put &&
			this.style.lie !== "over" &&
			!this.drawn.brush.ground &&
			this.passed.size > 0 &&
			this.passed.size <= PASSED
		);
	}
	/** The hand's line by what it goes over: the thing it goes round most often, or the nearest one it goes over once, where that is the only one so near. */
	private course(places: readonly Vec[], from: From): { post: Post; course: Course } | null {
		const all = [...this.passed].flatMap(([id, at]) => {
			const post = this.postOf(id, at);
			const course = post && courseOf(post, places, from);
			if (!post || !course) return [];
			return [{ post, course, deep: course.passes[course.from]?.deep ?? 0 }];
		});
		const most = Math.max(...all.map(({ course }) => course.turns.length), 0);
		if (most === 0) all.sort((a, b) => a.deep - b.deep);
		const best = all.find(({ course }) => course.turns.length === most);
		if (!best || most > 0) return best ?? null;
		// One after another, as the posts of a fence: none of them is the one that is meant.
		const other = all.some(
			({ course: { from: first, to: last }, deep }) =>
				deep < best.deep * 1.25 && (first > best.course.to + 1 || last < best.course.from - 1),
		);
		return other ? null : best;
	}
	/** The hand's line on a flat before the camera, steadied, and what it goes by. */
	private roundabout(live: boolean) {
		const { host, raw, drawn, reach } = this;
		if (!this.goesRound || raw.length < 4) return null;
		const { eye, back } = host.look();
		const from: From = { eye: [...eye], back: [...back] };
		const places = raw.map(
			({ x, y }): Vec =>
				add(eye, host.ray(x, y), (reach + stoodBack()) / -dot(host.ray(x, y), back)),
		);
		const seen = this.course(places, from);
		if (!seen) return null;
		const { brush, width, thick } = drawn;
		this.seed ??= seedAt(raw[0].p);
		const f = styleOf(
			{ ...brush, s: { ...brush.s, lie: undefined } },
			{
				points: raw.map(({ n: _, ...q }, i) => ({ ...q, p: places[i] })),
				reach,
				face: unit(back),
				seed: this.seed,
			},
			{ live, width, thick },
		);
		if (!f) return null;
		// Its brush would have it in long even stretches, which are no turns round a post: only what the pen says is taken from that.
		const { h } = seen.course.passes[seen.course.from] ?? { h: 0 };
		const apart = seen.post.around(h) / 30;
		const pts = said(evened(places), f.pts, apart);
		const course = courseOf(
			seen.post,
			pts.map(({ p }) => p),
			from,
		);
		return course ? { f: { ...f, pts }, course, post: seen.post, from } : null;
	}
	/** The line round what it goes to and fro over; null for one that goes round nothing. */
	private winding(done: boolean): PathShape | null {
		const found = this.roundabout(!done);
		this.wound = !!found && found.course.turns.length > 0;
		if (!found || !this.wound) return null;
		return this.roundIt(found);
	}
	private roundIt(
		{ f, course, post, from }: NonNullable<ReturnType<Drawing["roundabout"]>>,
		way?: Way,
	): PathShape | null {
		const start = this.begins ? -dot(sub(this.raw[0].p, from.eye), from.back) : null;
		const wound = woundOn(post, f.pts, course, { ...from, start, way }, f.s);
		if (!wound) return null;
		const face = wound.pts[0].n ?? f.face;
		const s = heldBy(reaching(f.s, wound.pts, wound.zones), this.begins);
		const flat = { ...f, face, pts: wound.pts, s };
		const pts = flatIn(flat, wound.zones);
		const parted = strandsOf({ ...flat, pts }, wound.zones, post);
		return this.stands({ ...flat, pts, ...(parted ? { parted } : {}) }, { eye: from.eye as Vec });
	}
	/** Where it goes over one thing, in at one side and on at the other: that line as it may go by it instead. */
	crossing(): ((way: Way) => PathShape | null) | null {
		if (this.wound || this.clean) return null;
		const found = this.roundabout(false);
		if (!found) return null;
		const { passes, from, to, turns } = found.course;
		const [a, b] = [passes[from - 1], passes[to + 1]];
		if (turns.length > 0 || !a || !b || a.u * b.u >= 0) return null;
		return (way) => this.roundIt(found, way);
	}
	override get resting(): boolean {
		return super.resting && !this.wound && !this.full;
	}

	/** The flat the hand is on now: that of the face it follows, or its own in the air. Null before it is on any. */
	get sheetNow(): (Sheet & { on: boolean }) | null {
		const { at, on, air, off, sheet } = this;
		if (!at) return null;
		const n = unit(this.faced);
		return on && !air ? { p: add(at, n, -off), n, on: true } : { p: at, n: sheet, on: false };
	}

	/** It is for the air, and on a sheet before the camera, not the level one it has from above with nothing there. */
	private get airs(): boolean {
		return this.hangs && this.sheet[1] !== 1;
	}

	/** What a ray from `eye` meets, with Terrain as far as it has been met; null for nothing. */
	private behind(ray: V3, eye: V3): Seen | null {
		const way = unit(ray);
		const met = this.host.ground(eye, way);
		const earth = this.earth([...eye] as Vec, way, met?.t ?? reached());
		if (earth) return tiedTo(earth.p, earth.n);
		return met && tiedTo(add(eye, way, met.t), unit(met.normal));
	}

	/** The places a hand would have given going over `rays`, which of them each is of in its `x`: from the first that meets something, both ways. */
	private walked(rays: readonly Vec[], ground: Ground, eye: V3, back: V3): Place[] {
		const from: Vec = [eye[0], eye[1], eye[2]];
		const hits = rays.map((ray): Hit | null => {
			const way = unit(ray);
			const hit = ground(from, way, reached());
			return hit && { t: dot(sub(hit.p, from), way) / length(ray), normal: hit.n, id: -1 };
		});
		const first = hits.findIndex((hit) => hit !== null);
		if (first < 0) return [];
		const { host, drawn, follow } = this;
		const pen = { ...this.pen(), hold: false };
		const told = new Float64Array(SAMPLE);
		const go = (to: number) => {
			const hand = new Drawing(
				host,
				drawn,
				() => pen,
				follow,
				false,
				() => 0,
			);
			hand.floor = this.floor;
			const step = Math.sign(to - first) || 1;
			for (let i = first; i !== to + step; i += step) {
				told[0] = i;
				hand.place(told, [rays[i]], from, back, hits[i]);
			}
			return hand.raw;
		};
		const before = first > 0 ? go(0).reverse().slice(0, -1) : [];
		return levelled([...before, ...go(rays.length - 1)], eye, back, widest(this.style) * 2);
	}

	/** Terrain asked where each of `rays` meets it, for `earth` to know of; null in a place with none. */
	private learn(rays: readonly Vec[], eye: V3): Promise<void> | null {
		const { host } = this;
		if (host.land) {
			for (const ray of rays) {
				const way = unit(ray);
				const hit = host.land(eye, way, reached());
				if (hit) this.meet(add(eye, way, hit.t), unit(hit.normal));
			}
			return null;
		}
		const asked = rays.map((ray) => host.terrain(eye, unit(ray), reached()));
		if (!asked.some((one) => one)) return null;
		return Promise.all(asked)
			.catch(() => [])
			.then((hits) => {
				hits.forEach((hit, i) => {
					if (hit) this.meet(add(eye, unit(rays[i]), hit.t), unit(hit.normal));
				});
			});
	}

	/** Terrain asked for under the ends of a line that may be on posts: the hand was never over that. */
	private learnUnder(): Promise<void> | null {
		const { raw, host } = this;
		const { hang } = this.style;
		if (!hang?.posts || raw.length < 2) return null;
		const down: Vec = [0, -1, 0];
		const asked = [raw[0], raw[raw.length - 1]].flatMap(({ p }) => {
			const there = host.land?.(p, down, hang.reach);
			if (there) this.meet(add(p, down, there.t), unit(there.normal));
			if (host.land) return [];
			const one = host.terrain(p, down, hang.reach);
			return one
				? [one.then((hit) => hit && this.meet(add(p, down, hit.t), unit(hit.normal)))]
				: [];
		});
		if (asked.length === 0) return null;
		return Promise.all(asked).then(
			() => undefined,
			() => undefined,
		);
	}

	/** The hand let go. Answers whether the line is all there: `host.ended` says so once it is. */
	end(): boolean {
		this.ended = true;
		this.feed();
		const learnt = [this.clean?.learn(), this.learnUnder()].filter((one) => !!one);
		if (learnt.length === 0) return !this.asking;
		this.asking = true;
		void Promise.all(learnt).then(() => {
			this.asking = false;
			this.host.ended();
		});
		return false;
	}

	/** What the hand did since the last time into the line. Answers whether it is another now. */
	feed(): boolean {
		if (this.asking || this.queued === 0) return false;
		const { host } = this;
		const { eye, back } = host.look();
		const n = this.queued;
		// The samples and their rays as the camera is now, while Terrain is asked.
		const told = this.queue.slice(0, n * SAMPLE);
		const rays: number[][] = [];
		for (let i = 0; i < n; i++) rays.push(host.ray(told[i * SAMPLE], told[i * SAMPLE + 1]));
		this.queued = 0;
		const dir = rays[n - 1];
		const from: V3 = [...eye];
		const facing: V3 = [...back];
		const free = this.follow === "off" || this.put || !!(!this.at && host.sheet?.());
		const met = free ? null : host.ground(from, dir);
		// A quick hand is over a post and off it again between two frames.
		if (n > 2 && !free && host.thing) {
			const mid = rays[n >> 1];
			const by = host.ground(from, mid);
			if (by && !this.passed.has(by.id)) this.passed.set(by.id, add(from, mid, by.t));
		}
		const [x, y] = told.subarray((n - 1) * SAMPLE);
		const { finger } = this;
		const felt =
			free || this.at || this.follow === "on"
				? null
				: feltRound(host, { x, y, finger, wide: acrossOf(this.style), gaps: this.gaps });
		const near = free || !this.at ? [] : this.beside(from, x, y);
		const was = this.tip;
		this.tip = [x, y];
		const on = (best: Hit | null) =>
			this.at ? this.onWhat(best, near, from, dir, facing, [was, [x, y]]) : startsOn(felt, best);
		const long = length(dir);
		const asked =
			free || (this.at && !this.on && !this.hangs)
				? null
				: host.terrain(from, unit(dir), met ? met.t * long : reached());
		if (!asked) {
			this.place(told, rays, from, facing, on(met));
			return true;
		}
		this.asking = true;
		void asked
			.catch(() => null)
			.then((hit) => {
				this.asking = false;
				const best = hit ? { t: hit.t / long, normal: hit.normal, id: TERRAIN } : met;
				this.place(told, rays, from, facing, on(best));
				if (this.ended && this.queued === 0) host.ended();
				else host.redraw();
			});
		return false;
	}

	/** What is met a little way round the tip, each with the way there. */
	private beside(eye: V3, x: number, y: number): { hit: Hit; dir: V3 }[] {
		const { host } = this;
		if (!host.feel) return [];
		const dirs = spotsRound(x, y, this.finger ? ROUND.finger : ROUND.pen).map(([u, v]) =>
			host.ray(u, v),
		);
		return host.feel(eye, dirs).flatMap((hit, i) => (hit ? [{ hit, dir: dirs[i] }] : []));
	}
	/**
	 * What the hand is on: what is right under it, but for where that is behind
	 * something it is beside. One that is on something, or is to end on
	 * something, goes by what is as far off as it is. In the air only what is
	 * right under the tip has a say. Null: nothing it would go on to, as a quick
	 * hand is through a gap and on what is behind it from one frame to the next.
	 */
	private onWhat(
		met: Hit | null,
		near: readonly { hit: Hit; dir: V3 }[],
		eye: V3,
		dir: V3,
		back: V3,
		[from, to]: readonly (readonly [number, number])[],
	): Hit | null {
		if (!this.at || this.follow === "on") return met;
		const own = met?.t ?? Number.POSITIVE_INFINITY;
		const deep = (t: number) => t * -dot(dir, back);
		const all = near.map(({ hit, dir: way }) => under(hit, way, dir));
		if (this.air || !(this.on || this.hangs)) return met;
		const was = this.hangs ? this.held : -dot(sub(this.at, eye), back);
		const off = (one: Hit) => Math.abs(deep(one.t) - was);
		const goesOn = (one: Hit) => {
			this.held = deep(one.t);
			return one;
		};
		if (met && off(met) <= stepAt(was)) return goesOn(met);
		// Up into a hollow between beams, and not kept to the beam beside it.
		const place = !this.hangs && isPlace(this.host, this.gaps, eye, dir, met);
		if (place && this.gaps === "hollows") return met;
		const best = all.length > 0 && all.reduce((a, b) => (off(b) < off(a) ? b : a));
		if (best && off(best) <= stepAt(was)) return goesOn(best);
		if (!met || deep(own) < was) return met;
		// Terrain that answers later cannot be asked what is between.
		if (!this.hangs) {
			if (met.id === TERRAIN || place) return met;
			if (!isParted(this.farAt(eye, back), from, to)) return met;
			// The hand was over it all the same: a line may be on its way round that.
			if (met.id < FLOOR && !this.passed.has(met.id)) this.passed.set(met.id, add(eye, dir, met.t));
			return null;
		}
		if (all.length === 0) return met;
		// Seen through what is before it, and hardly there: nothing to hang a line on.
		const same = all.filter((one) => Math.abs(deep(one.t) - deep(own)) < stepAt(deep(own))).length;
		const most = deep(own) < shareOf(was, NEXT) ? PLAIN.next : PLAIN.behind;
		return same >= SPOTS * most ? met : null;
	}

	/** How far off what is seen at a place of the page is, along the view. */
	private farAt(eye: V3, back: V3) {
		return (x: number, y: number) => {
			const dir = this.host.ray(x, y);
			const hit = this.host.ground(eye, dir);
			return hit && { far: hit.t * -dot(dir, back), n: hit.normal, p: add(eye, dir, hit.t) };
		};
	}

	/** Each of the samples in `told` where it is in the world. */
	private place(
		told: Float64Array,
		rays: readonly number[][],
		eye: V3,
		back: V3,
		met: Hit | null,
	): void {
		const n = rays.length;
		const last = rays[n - 1];
		const depth = (p: V3) => -dot(sub(p, eye), back);
		const tiedAt = (p: V3 | null) => p && depth(p);
		if (!this.at) {
			const { brush } = this.drawn;
			const { style, follow, host } = this;
			const how = { eye, back, dir: last, met };
			const first = begun(host, { brush, style, follow }, how);
			// Not on the sheet it is to keep to yet.
			if (!first) return;
			const { on, sheet, face, hangs, put, floor } = first;
			this.begins = on !== null || first.tied !== null;
			Object.assign(this, { on: on !== null, sheet, face, hangs, put, floor });
			this.faced = face;
			this.at = first.at;
			const far = Math.max(0.05, Math.abs(depth(this.at)));
			this.reach = offOf(far);
			this.held = tiedAt(first.tied) ?? far;
		}
		if (met && met.id < FLOOR && !this.passed.has(met.id))
			this.passed.set(met.id, add(eye, last, met.t));
		const { floor, reach: dist } = this;
		const floored = (dir: V3, on: Hit | null) =>
			floor === null
				? on
				: onFloor({ eye, dir, y: floor, dist }, on, this.at, this.follow === "on");
		met = floored(last, met);
		const was = this.at;
		const goes =
			this.on && met && (floor !== null || this.reaches(was, this.onto(eye, last, met), met, back));
		const hit = goes ? met : null;
		if (this.on) this.air = hit === null;
		const end = hit ? this.onto(eye, last, hit) : onPlane(eye, last, was, this.sheet);
		if (!end) return;
		const b = depth(end);
		const a = goes === "leaps" ? b : depth(was);
		for (let i = 0; i < n; i++) {
			let at: Vec | null = end;
			// As far off as between the last place and this one, on something; on its sheet in the air.
			const level = hit?.id === FLOOR && i < n - 1 ? floored(rays[i], null) : null;
			if (level) at = this.onto(eye, rays[i], level);
			else if (i < n - 1)
				at = hit
					? add(eye, rays[i], (a + ((b - a) * (i + 1)) / n) / -dot(rays[i], back))
					: onPlane(eye, rays[i], was, this.sheet);
			if (!at) continue;
			// One ray is asked for all of them: what is behind the last alone is known.
			const seen =
				!this.hangs || i < n - 1
					? undefined
					: met && tiedTo(add(eye, last, met.t), unit(met.normal));
			this.keep(at, told, i, hit, { leap: goes === "leaps" && i === 0, seen });
		}
		this.at = end;
		if (hit) this.faced = hit.normal;
	}

	private keep(
		at: Vec,
		told: Float64Array,
		i: number,
		hit: Hit | null,
		{ leap, seen }: { leap: boolean; seen: Seen | null | undefined },
	): void {
		const { raw } = this;
		const [x, y, pressure, leant, ms] = told.subarray(i * SAMPLE, (i + 1) * SAMPLE);
		const lifted = pressure < 0;
		const last = raw[raw.length - 1];
		// As the hand had it: on the face itself, not off it by the line's own thickness.
		const p = this.on && hit ? add(at, hit.normal, -this.off) : at;
		if (last && length(sub(p, last.p)) <= (lifted ? 0.0005 : this.reach * 0.004)) return;
		// Terrain is not among what a line can feel for: it is kept as it is met.
		if (this.on && hit?.id === TERRAIN) this.meet(p, unit(hit.normal));
		const pen = this.pen();
		const firm = pressureShaped(pressure, pen);
		raw.push({
			p,
			x,
			y,
			ms,
			...(this.on && hit ? { n: unit(hit.normal) } : {}),
			// Where it lifts a pen says nothing more of itself.
			...(this.isPen && pen.press ? { press: lifted ? last?.press : firm } : {}),
			...(this.isPen && pen.lean ? { tilt: lifted ? last?.tilt : leant } : {}),
			...(leap ? { leap } : {}),
			...(seen === undefined ? {} : { seen }),
		});
	}

	/**
	 * Whether the line goes on to `to`, on what `met` is, from where it was:
	 * not where that is behind an edge it has come to, or far in front. In the
	 * air it is only on something again that is no further off than the line.
	 * "leaps": it does, though it is as far as that, as it is told to lie on all.
	 */
	private reaches(was: V3, to: V3, met: Hit, back: V3): boolean | "leaps" {
		const { reach } = this;
		const always = this.follow === "on" && "leaps";
		const move = sub(to, was);
		// Above nothing, further from the camera.
		const further = -dot(move, back);
		const across = length(add(move, back, further));
		if (further <= -reach * NEARER - across * SLOPE) return always;
		if (this.air) return further <= Math.max(LANDS.studs, reach * LANDS.share) || always;
		// A stair's step, or from a post to the brace on it: followed whatever it is.
		const step = stepAt(reach);
		// As it comes, without a word of its faces: what is a slope or a curve is met a little at a time.
		if (further <= step + across * SLOPE) return true;
		/** How much deeper a face goes for each stud across it. */
		const slope = (n: V3) => {
			const c = Math.max(EDGE_ON, Math.abs(dot(unit(n), back)));
			return Math.sqrt(1 - Math.min(1, c * c)) / c;
		};
		const led = [met.normal, this.faced].some(
			(n) => Math.abs(dot(move, unit(n))) < LED.studs + across * LED.share,
		);
		const goes = Math.max(1, slope(met.normal), slope(this.faced));
		return (led && further <= step + across * goes * SLOPE) || always;
	}

	private onto(eye: V3, dir: V3, hit: Hit): Vec {
		return add(add(eye, dir, hit.t), unit(hit.normal), this.off);
	}

	/** Terrain as the hand has met it. */
	private readonly patches = new Patches(() => Math.max(widest(this.style), this.reach * 0.04));
	private readonly earth: Ground = this.patches.ground;
	private meet(p: Vec, n: Vec): void {
		this.patches.meet(p, n);
	}

	/** A line for the air as it goes among what is there, by what was behind the hand at each place. */
	private hanging(raw: readonly Place[], eye: V3, back: V3): Aired<Place> | null {
		if (!this.airs) return null;
		const known = raw.flatMap((q, i) => (q.seen === undefined ? [] : [i]));
		const far = [0];
		for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + length(sub(raw[i].p, raw[i - 1].p)));
		const whole = far[far.length - 1];
		let k = 0;
		return aired(raw, {
			eye,
			back,
			clear: clearOf(this.style),
			closed: closes(raw),
			// Asked from the first place on: the nearest to each that is known is a little after the last one's.
			seen: (_, share) => {
				const at = share * whole;
				const off = (j: number) => Math.abs(far[known[j]] - at);
				while (k < known.length - 1 && off(k + 1) <= off(k)) k++;
				return raw[known[k]]?.seen ?? null;
			},
		});
	}

	/** The path it makes so far; null while it is too short to be one. `done`: at its best, now that it is over. */
	path(done = false): PathShape | null {
		const { style: s, on, reach, face } = this;
		const { brush, width, thick } = this.drawn;
		const { eye, back } = this.host.look();
		const raw = unhooked(this.raw);
		if (raw.length < 2) return null;
		const winding = this.winding(done);
		if (winding) return winding;
		this.seed ??= seedAt(raw[0].p);
		const hanging = this.hanging(raw, eye, back);
		const lie = !on ? undefined : s.lie === "over" ? "over" : "on";
		const lay = (points: LinePoints<readonly PathPoint[]>) => {
			this.laid ??= draper(this.felt(raw[0].p), { ...s, lie });
			if (done) {
				const laid = this.laid.done(points);
				return kept(laid, nearTo(laid, points, strayOf(s), eye));
			}
			// Where it goes does not change as it is drawn on, but how a pen's words are spread
			// along it does: it is laid without them, so that only its end is laid anew.
			const bare = points.map(({ p, n }) => (n ? { p, n } : { p }));
			const laid = this.laid.lay(Object.assign(bare, { seed: points.seed }));
			return kept(laid, wordsOn(nearTo(laid, bare, strayOf(s), eye), points));
		};
		const path = styleOf(
			{ ...brush, s: { ...brush.s, lie } },
			{
				points: hanging?.points ?? (on ? levelled(raw, eye, back, widest(s) * 2) : raw),
				reach,
				face,
				seed: this.seed,
				...(closes(raw) ? { closed: true } : {}),
			},
			{ live: !done, width, thick, ...(on ? { lay } : {}) },
		);
		const wall = hanging?.wall;
		return (
			path &&
			this.stands(wall ? standOff(path, wall) : path, {
				eye: [eye[0], eye[1], eye[2]],
				seen: raw.map(({ p }) => p),
				quick: !done,
			})
		);
	}

	/** What is near `at`, Terrain as the hand has met it, and the floor it is on, to be felt for. */
	private felt(at: Vec): Ground {
		const near = [this.host.beneath(at, this.reach), this.earth];
		return grounds(...near, ...(this.floor === null ? [] : [floorGround(this.floor)]));
	}

	/** `f` with none of it under the floor, unless it is to be drawn in the air whatever is there; and hung from what is there, where it hangs. */
	private stands(own: PathShape, seen: Hanged = {}): PathShape {
		const grid = this.host.grid();
		const free = grid === null || this.put || this.follow === "off";
		if (this.drawn.brush.folds && !this.put && this.follow !== "off") {
			this.around ??= this.felt(this.raw[0].p);
			const over = thrownOver(own, this.around);
			if (over) return over;
		}
		const f = free ? own : stood(own, grid);
		if (!f.s.hang) return f;
		this.around ??= this.felt(this.raw[0].p);
		const near = grid === null ? this.around : grounds(this.around, floorGround(grid));
		// On a sheet put there by hand it is where it was drawn: only what holds it is looked for.
		const hung = hangPath(this.put ? { ...f, hung: {} } : f, near, seen);
		if (free) return hung;
		// Level, some of it may be lower than it was drawn.
		const up = stood(hung, grid);
		return up === hung ? hung : hangPath(up, near);
	}
	private around: Ground | null = null;
}

/** `s` for a line that goes round something: that holds it, and where it began on something its start is held as well. */
function heldBy({ hang, ...s }: PathStyle, begins: boolean): PathStyle {
	return hang && begins ? { ...s, hang: { ...hang, by: "start" } } : s;
}

/** `places` with a hand's small shakes out of them. */
function evened(places: readonly Vec[]): Vec[] {
	let now = [...places];
	for (let pass = 0; pass < 2; pass++) {
		const was = now;
		now = was.map((p, i) => {
			const r = Math.min(2, i, was.length - 1 - i);
			let sum: Vec = [0, 0, 0];
			for (let j = i - r; j <= i + r; j++) sum = add(sum, was[j]);
			return r ? scaled(sum, 1 / (r * 2 + 1)) : p;
		});
	}
	return now;
}
/** `places` at least `apart` from each other, with what the points of `from`, the same line, say by how far along each is. */
function said(places: readonly Vec[], from: readonly PathPoint[], apart: number): PathPoint[] {
	const along = (list: readonly V3[]) => {
		const far = [0];
		for (let i = 1; i < list.length; i++) far.push(far[i - 1] + length(sub(list[i], list[i - 1])));
		return far.map((v) => v / (far[far.length - 1] || 1));
	};
	const [here, there] = [along(places), along(from.map(({ p }) => p))];
	let j = 0;
	let last: Vec | null = null;
	return places.flatMap((p, i) => {
		if (last && i < places.length - 1 && length(sub(p, last)) < apart) return [];
		last = p;
		while (j < from.length - 1 && there[j + 1] <= here[i]) j++;
		return [{ ...from[j], p }];
	});
}

/** What a point has besides its place, in numbers that go evenly from one to the next, and what it is without. */
const SAID = { w: 1, thick: 1, piece: 1, roll: 0, lean: 0, hue: 0.5 } as const;
type Said = keyof typeof SAID;

/** `pts` with what the points of `from`, the same line, say of its width and the rest: by how far along each is. */
function wordsOn(pts: PathPoint[], from: readonly PathPoint[]): PathPoint[] {
	const said = (Object.keys(SAID) as Said[]).filter((key) => from.some((q) => key in q));
	if (said.length === 0) return pts;
	let i = 1;
	return pts.map((q) => {
		const far = (k: number) => {
			const [a, b] = [from[k - 1].p, from[k].p];
			const way = sub(b, a);
			const t = between(dot(sub(q.p, a), way) / (dot(way, way) || 1), 0, 1);
			return { t, d: length(sub(q.p, add(a, way, t))) };
		};
		let best = far(i);
		// A little way on from the last: the line may cross itself.
		for (let k = i + 1; k < Math.min(from.length, i + 4); k++) {
			const next = far(k);
			if (next.d < best.d) [best, i] = [next, k];
		}
		const [a, b] = [from[i - 1], from[i]];
		const words: Partial<Record<Said, number>> = {};
		for (const key of said) {
			const was = a[key] ?? SAID[key];
			words[key] = was + ((b[key] ?? SAID[key]) - was) * best.t;
		}
		return { ...q, ...words };
	});
}

/** `pts` in place of `was`, a line that has been laid: the strands of it that part go by how many points it has. */
export function kept(
	was: LinePoints<readonly PathPoint[]>,
	pts: PathPoint[],
): LinePoints<PathPoint[]> {
	const { parted } = was;
	return parted ? Object.assign(pts, { parted: { ...parted, of: pts.length } }) : pts;
}

/** How far off what it is hung on a line's end is, studs. */
const TIED = 0.05;
const tiedTo = (p: Vec, n: Vec): Seen => ({ p: add(p, n, TIED), n });

/** Whether a brush is for the air: its lines hang from what they begin and end on, and lie on nothing. */
export const isForAir = ({ s }: Pick<Brush, "s">): boolean => !s.lie || s.lie === "free";
/** What a gap is to a brush: see feel.ts. */
export const gapsOf = (brush: Pick<Brush, "s" | "dabs">): Gaps =>
	brush.dabs ? "none" : brush.s.hang || isForAir(brush) ? "hollows" : "hold";

/** The way an upright sheet faces, for a camera so far `back` from it. */
function upright(back: V3): Vec {
	// From straight above there is no such way that is seen.
	if (Math.hypot(back[0], back[2]) < 0.6) return unit(back);
	return unit([back[0], 0, back[2]]);
}

/** Which of the ways its chances may fall a line has: by where it began, so that they stay as it is drawn. */
export const seedAt = (p: V3): number => {
	const v = Math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453;
	return Math.floor((v - Math.floor(v)) * SEEDS) % SEEDS;
};

/** How far what is under a line may move it from where it was drawn, in studs. */
export const strayOf = (s: PathStyle): number =>
	widest(s) * 0.4 + s.thick * 1.5 + (s.lie === "over" ? (s.off ?? OFF) : 0);

/** How much further off a line goes for each stud across the view, in the air. */
const FALL = 0.8;

/**
 * `raw` as a line can lie: never further off than the hand saw, and coming
 * nearer and going further off no more steeply than the faces it is on, or
 * than `FALL`, but for one that leaps. Drawn over rails, a stair or an edge the hand's places leap
 * from what is in front to what is behind it, and a line through them would
 * point at the camera. Those moved are in the air. Faces that differ within
 * `wide` of each other are met half way.
 */
export function levelled<Q extends { p: Vec; n?: Vec; leap?: boolean }>(
	raw: readonly Q[],
	eye: V3,
	back: V3,
	wide: number,
): Q[] {
	const n = raw.length;
	const off = raw.map(({ p }) => Math.max(1e-3, -dot(sub(p, eye), back)));
	const steep = raw.map(({ n: face }) => {
		if (!face) return 0;
		const c = Math.max(EDGE_ON, Math.abs(dot(face, back)));
		return Math.sqrt(Math.max(0, 1 - c * c)) / c;
	});
	const way = raw.map(({ p }, i) => scaled(sub(p, eye), 1 / off[i]));
	const across = way.map((d, i) => (i ? length(sub(d, way[i - 1])) : 0));
	const near = [...off];
	const reach = (i: number, j: number, step: number) => {
		const most = across[step] * near[j] * Math.max(FALL, Math.min(steep[i], steep[j]) * 1.15);
		if (!raw[step].leap && near[i] > near[j] + most) near[i] = near[j] + most;
	};
	for (let i = 1; i < n; i++) reach(i, i - 1, i);
	for (let i = n - 2; i >= 0; i--) reach(i, i + 1, i + 1);
	return raw.map((q, i) => {
		const moved = off[i] - near[i] > 0.02 * wide;
		let face: V3 = [0, 0, 0];
		if (q.n && !moved)
			for (const step of [-1, 1])
				for (let j = i, far = 0; j >= 0 && j < n; j += step) {
					if (j !== i) far += across[Math.max(j, j - step)] * near[j];
					if (far > wide) break;
					const each = raw[j].n;
					if (each) face = add(face, each, 1 - far / wide);
				}
		// In the air it faces the camera, as a line begun there does.
		if (moved || !q.n) return { ...q, p: add(eye, way[i], near[i]), n: unit(back) };
		return length(face) > 0.3 ? { ...q, n: unit(face) } : q;
	});
}

/**
 * `pts`, a line laid on what is under `raw`, with none of it further than
 * `most` from that: among posts and rails there is ground every way, and it
 * would be thrown off the hand's own. One further on is drawn in, and half
 * as far as seen from `eye`, where the hand drew it.
 */
export function nearTo(
	pts: readonly PathPoint[],
	raw: readonly PathPoint[],
	most: number,
	eye: V3,
): PathPoint[] {
	/** Where along `raw` the last one was: one before it is a curl the hand did not make, and goes. */
	let from = 1;
	let on = -1;
	const drawn: boolean[] = [];
	const out = pts.flatMap((q, j): PathPoint[] => {
		let least = Number.POSITIVE_INFINITY;
		let nearest: Vec = q.p;
		// How far past the stretch the last was on: the hand's places may lie further apart than that.
		let far = 0;
		let along = on;
		const reach = most * 8 + (j ? length(sub(q.p, pts[j - 1].p)) * 2 : 0);
		for (let i = from; i < raw.length && far < reach; i++) {
			const [a, b] = [raw[i - 1].p, raw[i].p];
			const way = sub(b, a);
			const k = between(dot(sub(q.p, a), way) / (dot(way, way) || 1), 0, 1);
			const at = add(a, way, k);
			const d = length(sub(q.p, at));
			if (i > from) far += length(way);
			if (d >= least) continue;
			[least, nearest, from, along] = [d, at, i, i + k];
		}
		if (along <= on && j < pts.length - 1) return [];
		on = along;
		const off = sub(q.p, nearest);
		const way = unit(sub(nearest, eye));
		const deep = dot(off, way);
		const side = add(off, way, -deep);
		const aside = length(side);
		if (least <= most && aside <= most / 2) {
			drawn.push(false);
			return [q];
		}
		drawn.push(true);
		const p = add(nearest, side, Math.min(1, most / 2 / (aside || 1)));
		return [{ ...q, p: add(p, way, deep * Math.min(1, most / (Math.abs(deep) || 1))) }];
	});
	// And evened out there, for the corners that leaves.
	for (let pass = 0; pass < 3; pass++)
		for (let j = 1; j < out.length - 1; j++) {
			if (!(drawn[j - 1] || drawn[j] || drawn[j + 1])) continue;
			const mid = scaled(add(out[j - 1].p, out[j + 1].p), 0.5);
			out[j] = { ...out[j], p: add(scaled(out[j].p, 0.5), mid, 0.5) };
		}
	return out;
}
