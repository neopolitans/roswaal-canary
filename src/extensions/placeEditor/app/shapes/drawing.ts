/**
 * A line as it is drawn: where each place of the hand is in the world, and
 * the path that makes.
 *
 * It begins on what is under the hand, and lies on that and on whatever it
 * crosses (`core/flow/drape.ts`); with nothing there it is drawn on a sheet
 * that faces the camera. Off an edge it goes on in the air as far off as it
 * was, and does not drop to what is far behind: it lies down again where
 * something comes up to it, or where the hand rests over the far thing. How
 * it follows can be chosen too: always, or never.
 *
 * What the pen said is the brush's to answer, and so is how much a shaky hand
 * is steadied: `core/flow/brush.ts`, which has the steadied line laid.
 *
 * A brush that is for the air goes from what it begins on to what it ends on,
 * post to post, on an upright plane through the two.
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

import { type Brush, type LinePoints, sizedStyle, styleOf } from "../../../../core/flow/brush.js";
import { type Draper, draper, type Ground, grounds } from "../../../../core/flow/drape.js";
import {
	OFF,
	type PathPoint,
	type PathShape,
	type PathStyle,
	SEEDS,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { Rest } from "../../../../core/flow/tidy/rest.js";
import { Clean, type Place } from "./clean.js";
import { FLOOR, floorGround, floorHit, onFloor, stood, takesFloor } from "./floor.js";
import type { HandEvent } from "./hands.js";
import {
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
}
/** Terrain's, which is no row's. */
export const TERRAIN = 0xffffffff;

/** Whether a line lies on what is under it: where it begins on something, always, or never. */
export type Follow = "auto" | "on" | "off";
export const FOLLOWS: readonly Follow[] = ["auto", "on", "off"];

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
	/** The ground near `at`, to be felt for many times over. */
	beneath(at: V3, reach: number): Ground;
	/** How high Isolate's grid is; null without one. */
	grid(): number | null;
	/** A place to draw as far off as, with nothing under the hand. */
	through(): V3 | null;
	screen(p: V3): readonly [number, number] | null;
	/** Terrain has answered: the line has more in it. */
	redraw(): void;
	/** And it was ended while that was asked. */
	ended(): void;
}

/** Numbers a queued sample has: its place on the page, its pressure, its lean and when. */
const SAMPLE = 5;
/** How far Terrain is looked for, studs. */
const GROUND_REACH = 4000;
/** Down this steeply with nothing under the pen, a line lies flat. */
const STEEP = 1.1;
/** A step this deep is followed whatever it is: a stair's, or from a rail to the floor behind it. In studs, and as a share of how far off it is. */
const STEP = { studs: 2, share: 0.12 };
/** How much further a face is taken to go than it did, and the steepest one is taken to be. */
const SLOPE = 1.6;
const EDGE_ON = 0.12;
/** Something nearer than the line by more than this share of how far off it is, is passed behind. */
const NEARER = 0.15;
/** The hand at rest over something far: this long, in milliseconds, within so many pixels. */
const REST = { ms: 350, px: 6 };

/** What a mouse and a finger say of pressure is nothing: only a pen's is its own. */
export const pressureOf = (e: HandEvent): number =>
	e.pointerType === "pen" && Number.isFinite(e.pressure) ? e.pressure : 0;

/** The brush a line is drawn with, and how many times its own size. */
export interface Drawn {
	brush: Brush;
	width: number;
	thick: number;
}

export class Drawing {
	/** It is over, and is a path once Terrain has answered. */
	ended = false;
	/** Samples a pen gave. */
	heard = 0;
	private low = 2;
	private high = -1;
	private queue = new Float64Array(SAMPLE * 64);
	private queued = 0;
	private asking = false;
	/** It follows what is under it. */
	private on = false;
	/** It has gone off an edge, and is in the air. */
	private air = false;
	/** Where it is, how the face there looked, and the sheet it is drawn on in the air. */
	private at: Vec | null = null;
	/** The brush is for the air: where on something its line began, and where the hand is on something now. */
	private readonly hangs: boolean;
	private hung: Vec | null = null;
	private under: Vec | null = null;
	private seed: number | null = null;
	private faced: V3 = [0, 0, 1];
	private sheet: Vec = [0, 0, 1];
	/** The way the surface it began on faces, or the camera's; and how far off that is, studs. */
	private face: Vec = [0, 0, 1];
	private reach: number;
	/** How high the floor it was begun on is; null for one that lies on none. */
	private floor: number | null = null;
	private rest = { x: 0, y: 0, since: 0 };
	private laid: Draper | null = null;
	private readonly raw: Place[] = [];
	/** What it is held still for, and what it is then: null until that, and where nothing clean is like it. */
	private still: Rest | null = null;
	private tried: { x: number; y: number } | null = null;
	clean: Clean | null = null;
	/** The brush at the size it is drawn, and how far off what it lies on its middle is. */
	private readonly style: PathStyle;
	private readonly off: number;

	constructor(
		private readonly host: LineHost,
		private readonly drawn: Drawn,
		private readonly pen: () => PenChoice,
		private readonly follow: Follow,
		private readonly isPen: boolean,
		private readonly now: () => number = () => performance.now(),
	) {
		this.reach = host.look().dist;
		this.style = sizedStyle(drawn.brush.s, drawn.width, drawn.thick);
		this.off = lieOff(this.style);
		this.hangs = follow === "auto" && isForAir(drawn.brush);
		const { hold, wait } = pen();
		if (hold) this.still = new Rest(wait * 1000);
	}

	/** A pen whose pressure never moves from 0 or a half is not telling it. */
	get deaf(): boolean {
		return this.isPen && this.low === this.high && (this.high === 0 || this.high === 0.5);
	}

	/** Terrain has been asked, and has not answered. */
	get waiting(): boolean {
		return this.asking;
	}

	/** One more place of the hand. `lifted`: where it let go, whose pressure is none. */
	hear(e: HandEvent, lifted = false): void {
		if (!this.goesOn(e, lifted)) return;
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

	/** Whether the hand still draws the line, and does not hold the clean shape of it. */
	private goesOn(e: HandEvent, lifted: boolean): boolean {
		const { still, clean, tried } = this;
		const { clientX: x, clientY: y, timeStamp } = e;
		this.last.clientX = x;
		this.last.clientY = y;
		if (!still || lifted) return !clean;
		if (!tried) still.move(x, y, timeStamp);
		// A stop at a corner: the hand's own line goes on.
		else if (!clean?.moved && still.goesOn(x, y, timeStamp)) this.clean = this.tried = null;
		else if (clean) clean.follow(x, y);
		else if (Math.hypot(x - tried.x, y - tried.y) > REST.px) {
			this.tried = null;
			this.still = new Rest(this.pen().wait * 1000);
		}
		return !this.clean;
	}

	/** Where on the page it is. */
	readonly last = { clientX: 0, clientY: 0 };

	/** It may yet be kept still long enough: asked again in a while, though the hand says nothing. */
	get resting(): boolean {
		return this.still !== null && !this.tried && !this.ended;
	}

	/** How much of the ring that shows it is full, 0 to 1. Once it is, and there is a clean shape for the line, there is `clean`. */
	rested(): number {
		const { still } = this;
		if (!still || !this.resting) return 0;
		const now = this.now();
		if (still.at(now) < 1) return still.ring(now);
		if (this.asking || this.queued > 0) return 1;
		const last = this.raw[this.raw.length - 1];
		this.tried = last ? { x: last.x, y: last.y } : { x: 0, y: 0 };
		this.clean = last ? Clean.of(this.stroke(), last) : null;
		return 0;
	}

	/** The line as `clean.ts` takes it: the camera is as it is now, whatever it does later. */
	private stroke() {
		const { host, raw, on, style, seed, reach, drawn } = this;
		const look = host.look();
		const eye: V3 = [...look.eye];
		const back: V3 = [...look.back];
		const hanging = this.hanging(raw, eye, back);
		let ground: Ground | null = null;
		const lie = !on ? undefined : style.lie === "over" ? "over" : "on";
		return {
			brush: drawn.brush,
			style: { ...style, lie } as PathStyle,
			places: hanging?.points ?? raw,
			on,
			floor: this.floor,
			sheet: hanging?.face ?? this.sheet,
			reach,
			eye,
			back,
			seed: seed ?? seedAt(raw[0].p),
			hung: this.hung && ([this.hung, this.under] as const),
			ray: (x: number, y: number) => host.ray(x, y),
			from: () => host.look().eye,
			under: (x: number, y: number) => {
				const from = host.look().eye;
				const ray = host.ray(x, y);
				const met = host.ground(from, ray);
				const at = met && add(add(from, ray, met.t), unit(met.normal), TIED);
				const far = at && this.hung ? hangsAt(at, this.hung, eye, back) : 0;
				return far > HANGS[0] && far < HANGS[1] ? at : null;
			},
			over: (rays: readonly Vec[], at: Ground) => this.walked(rays, at, eye, back),
			ground: () => {
				ground ??= this.felt(raw[0].p);
				return ground;
			},
			stands: (f: PathShape) => this.stands(f),
			near: (laid: readonly PathPoint[], from: readonly PathPoint[]) =>
				nearTo(laid, from, strayOf(style), eye),
			learn: (rays: readonly Vec[]) => this.learn(rays, eye),
		};
	}

	/** The places a hand would have given going over `rays`, which of them each is of in its `x`: from the first that meets something, both ways. */
	private walked(rays: readonly Vec[], ground: Ground, eye: V3, back: V3): Place[] {
		const from: Vec = [eye[0], eye[1], eye[2]];
		const hits = rays.map((ray): Hit | null => {
			const way = unit(ray);
			const hit = ground(from, way, GROUND_REACH);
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
		const asked = rays.map((ray) => host.terrain(eye, unit(ray), GROUND_REACH));
		if (!asked.some((one) => one)) return null;
		return Promise.all(asked)
			.catch(() => [])
			.then((hits) => {
				hits.forEach((hit, i) => {
					if (hit) this.meet(add(eye, unit(rays[i]), hit.t), unit(hit.normal));
				});
			});
	}

	/** The hand let go. Answers whether the line is all there: `host.ended` says so once it is. */
	end(): boolean {
		this.ended = true;
		this.feed();
		const learnt = this.clean?.learn();
		if (!learnt) return !this.asking;
		this.asking = true;
		void learnt.then(() => {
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
		const met = this.follow === "off" ? null : host.ground(from, dir);
		const long = length(dir);
		const asked =
			this.follow === "off" || (this.at && !this.on && !this.hung)
				? null
				: host.terrain(from, unit(dir), met ? met.t * long : GROUND_REACH);
		if (!asked) {
			this.place(told, rays, from, facing, met);
			return true;
		}
		this.asking = true;
		void asked
			.catch(() => null)
			.then((hit) => {
				this.asking = false;
				const best = hit ? { t: hit.t / long, normal: hit.normal, id: TERRAIN } : met;
				this.place(told, rays, from, facing, best);
				if (this.ended && this.queued === 0) host.ended();
				else host.redraw();
			});
		return false;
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
		const grid = this.host.grid();
		if (grid !== null && !this.at && !met && takesFloor(this.drawn.brush, this.follow))
			if (floorHit(eye, last, grid, this.reach)) this.floor = grid;
		const { floor, reach: dist } = this;
		const floored = (dir: V3, on: Hit | null) =>
			floor === null
				? on
				: onFloor({ eye, dir, y: floor, dist }, on, this.at, this.follow === "on");
		met = floored(last, met);
		this.under = met && add(add(eye, last, met.t), unit(met.normal), TIED);
		if (!this.at && this.hangs && this.under) {
			this.at = this.hung = this.under;
			this.sheet = upright(back);
			this.face = this.sheet;
			this.reach = Math.max(0.05, Math.abs(depth(this.at)));
		}
		if (!this.at) {
			this.on = met !== null && !this.hangs;
			this.sheet = [back[0], back[1], back[2]];
			this.face = unit(met ? met.normal : back);
			this.faced = this.face;
			this.at = met ? this.onto(eye, last, met) : this.sheetAt(eye, rays[0]);
			this.reach = Math.max(0.05, Math.abs(depth(this.at)));
		}
		const was = this.at;
		const goes =
			this.on &&
			met &&
			(floor !== null || this.reaches(was, this.onto(eye, last, met), met, back, told));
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
			if (at) this.keep(at, told, i, hit, goes === "leaps" && i === 0);
		}
		this.at = end;
		if (hit) this.faced = hit.normal;
	}

	private keep(at: Vec, told: Float64Array, i: number, hit: Hit | null, leap: boolean): void {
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
			...(this.isPen && pen.tilt ? { tilt: lifted ? last?.tilt : leant } : {}),
			...(leap ? { leap } : {}),
		});
	}

	/**
	 * Whether the line goes on to `to`, on what `met` is, from where it was:
	 * not where that is far behind an edge it has come to, or far in front.
	 * "leaps": it does, though it is as far as that.
	 */
	private reaches(was: V3, to: V3, met: Hit, back: V3, told: Float64Array): boolean | "leaps" {
		const { reach } = this;
		const [x, y] = [told[told.length - SAMPLE], told[told.length - SAMPLE + 1]];
		const { rest } = this;
		if (Math.hypot(x - rest.x, y - rest.y) > REST.px) this.rest = { x, y, since: this.now() };
		const move = sub(to, was);
		// Above nothing, further from the camera.
		const further = -dot(move, back);
		const across = length(add(move, back, further));
		/** How much deeper a face goes for each stud across it. */
		const slope = (n: V3) => {
			const c = Math.max(EDGE_ON, Math.abs(dot(unit(n), back)));
			return Math.sqrt(1 - Math.min(1, c * c)) / c;
		};
		const step = Math.max(STEP.studs, reach * STEP.share);
		const goes = this.air ? 1 : Math.max(1, slope(met.normal), slope(this.faced));
		const behind = further > step + across * goes * SLOPE;
		if (!behind && further > -reach * NEARER - across * SLOPE) return true;
		// The hand is at rest over it: that is where the line is to go.
		const chosen = this.follow === "on" || (behind && this.now() - this.rest.since > REST.ms);
		return chosen && "leaps";
	}

	private onto(eye: V3, dir: V3, hit: Hit): Vec {
		return add(add(eye, dir, hit.t), unit(hit.normal), this.off);
	}

	/** Where a line with nothing under it begins, and the sheet it is drawn on: `sheet`, the way that faces. */
	private sheetAt(eye: V3, dir: V3): Vec {
		const { target, pitch, back, dist } = this.host.look();
		const flat = (through: V3): Vec | null => {
			const on = onPlane(eye, dir, through, [0, 1, 0]);
			if (on) this.sheet = [0, 1, 0];
			return on;
		};
		const grid = this.host.grid();
		if (grid !== null && pitch > STEEP) {
			const on = flat([0, grid + this.off, 0]);
			if (on) return on;
		}
		const near = this.host.through();
		const far = near ? -dot(sub(near, eye), back) : 0;
		const through = near && far > dist * 0.1 && far < dist * 4 ? near : target;
		return (
			(pitch > STEEP ? flat(through) : null) ??
			onPlane(eye, dir, through, back) ?? [through[0], through[1], through[2]]
		);
	}

	/** Terrain as the hand has met it: flat round each place that was on it. */
	private readonly earth: Ground = (from, way, far) => {
		const { met } = this;
		if (met.size === 0) return null;
		const { wide } = this;
		let best: ReturnType<Ground> = null;
		let least = far;
		this.cubes(from, add(from, way, far), 0, (key) => {
			for (const { p, n } of met.get(key) ?? []) {
				const down = dot(way, n);
				if (down > -0.05) continue;
				const t = dot(sub(p, from), n) / down;
				if (t < 0 || t > least) continue;
				const at = add(from, way, t);
				if (length(sub(at, p)) > wide) continue;
				least = t;
				best = { p: at, n };
			}
		});
		return best;
	};
	/** Those places, in every cube that one speaks for some of. */
	private readonly met = new Map<number, { p: Vec; n: Vec }[]>();
	/** How far round it such a place speaks for, studs: as it is when the first is met. */
	private get wide(): number {
		this.round ??= Math.max(widest(this.style), this.reach * 0.04);
		return this.round;
	}
	private round: number | null = null;
	private meet(p: Vec, n: Vec): void {
		this.cubes(p, p, this.wide, (key) => {
			const there = this.met.get(key);
			if (there) there.push({ p, n });
			else this.met.set(key, [{ p, n }]);
		});
	}
	/** Every cube, twice as wide as a place speaks for, of the box from `a` to `b` and `more` round it. */
	private cubes(a: V3, b: V3, more: number, to: (key: number) => void): void {
		const each = this.wide * 2;
		const low = [0, 1, 2].map((q) => Math.floor((Math.min(a[q], b[q]) - more) / each));
		const high = [0, 1, 2].map((q) => Math.floor((Math.max(a[q], b[q]) + more) / each));
		// Two cubes may have one name: that costs a look and no more.
		for (let i = low[0]; i <= high[0]; i++)
			for (let j = low[1]; j <= high[1]; j++)
				for (let k = low[2]; k <= high[2]; k++)
					to(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791));
	}

	/** A line for the air that began on something, on the upright plane through there and what is under the hand now. */
	private hanging(raw: readonly Place[], eye: V3, back: V3) {
		const { hung, under } = this;
		if (!hung) return null;
		// What is far behind, or right in front of the camera, is not what it is hung on.
		const far = under ? hangsAt(under, hung, eye, back) : 0;
		const way = under && far > HANGS[0] && far < HANGS[1] ? sub(under, hung) : null;
		const across = way && unit([way[2], 0, -way[0]]);
		// Seen edge on, a plane is no sheet to draw on.
		const faces = across ? dot(across, back) : 0;
		const plane = across && Math.abs(faces) > EDGE_ON ? scaled(across, Math.sign(faces)) : null;
		const face: Vec = plane ?? upright(back);
		const points = raw.flatMap((q, i): Place[] => {
			if (i === 0) return [{ ...q, p: hung }];
			if (i === raw.length - 1 && plane && under) return [{ ...q, p: under }];
			const p = onPlane(eye, this.host.ray(q.x, q.y), hung, face);
			return p ? [{ ...q, p }] : [];
		});
		return { points, face };
	}

	/** The path it makes so far; null while it is too short to be one. `done`: at its best, now that it is over. */
	path(done = false): PathShape | null {
		const { style: s, on, reach, face } = this;
		const { brush, width, thick } = this.drawn;
		const { eye, back } = this.host.look();
		const raw = unhooked(this.raw);
		if (raw.length < 2) return null;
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
				face: hanging?.face ?? face,
				seed: this.seed,
				...(closes(raw) ? { closed: true } : {}),
			},
			{ live: !done, width, thick, ...(on ? { lay } : {}) },
		);
		return path && this.stands(path);
	}

	/** What is near `at`, Terrain as the hand has met it, and the floor it is on, to be felt for. */
	private felt(at: Vec): Ground {
		const near = [this.host.beneath(at, this.reach), this.earth];
		return grounds(...near, ...(this.floor === null ? [] : [floorGround(this.floor)]));
	}

	/** `f` with none of it under the floor, unless it is to be drawn in the air whatever is there. */
	private stands(f: PathShape): PathShape {
		const grid = this.host.grid();
		return grid === null || this.follow === "off" ? f : stood(f, grid);
	}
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
/** How many times as far off as where it began a line may end on something. */
const HANGS = [0.4, 2.2] as const;
const hangsAt = (p: V3, hung: V3, eye: V3, back: V3): number =>
	dot(sub(p, eye), back) / dot(sub(hung, eye), back);

/** Whether a brush is for the air: its lines hang from what they begin and end on, and lie on nothing. */
export const isForAir = ({ s }: Pick<Brush, "s">): boolean => !s.lie || s.lie === "free";

/** The way an upright sheet faces, for a camera so far `back` from it. */
function upright(back: V3): Vec {
	// From straight above there is no such way that is seen.
	if (Math.hypot(back[0], back[2]) < EDGE_ON) return unit(back);
	return unit([back[0], 0, back[2]]);
}

/** Which of the ways its chances may fall a line has: by where it began, so that they stay as it is drawn. */
const seedAt = (p: V3): number => {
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
		let far = 0;
		let along = on;
		for (let i = from; i < raw.length && far < most * 8; i++) {
			const [a, b] = [raw[i - 1].p, raw[i].p];
			const way = sub(b, a);
			const k = between(dot(sub(q.p, a), way) / (dot(way, way) || 1), 0, 1);
			const at = add(a, way, k);
			const d = length(sub(q.p, at));
			far += length(way);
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
