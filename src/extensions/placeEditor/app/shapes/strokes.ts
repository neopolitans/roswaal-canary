/**
 * A hand's line made into a path: samples where a pointer went, evened out,
 * then a point at every few studs with the pen's pressure and lean at it.
 *
 * Pure, so it is tested without a page.
 */

import type { PathPoint, PathShape, PathStyle, Vec } from "../../../../core/flow/recipe.js";

export type V3 = readonly number[];
export const add = (a: V3, b: V3, k = 1): Vec => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
export const sub = (a: V3, b: V3): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scaled = (a: V3, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): Vec => scaled(a, 1 / (length(a) || 1));
export const between = (v: number, least: number, most: number): number =>
	Math.min(most, Math.max(least, v));

/** What of a pen is used, kept in this browser. */
export interface PenChoice {
	/** Pressed harder, wider. */
	press: boolean;
	/** Leant, its pieces lift. */
	tilt: boolean;
	/** -1 for a light hand to 1 for a heavy one. */
	soft: number;
}
export const PEN: PenChoice = { press: true, tilt: true, soft: 0 };

/** The part of a pointer event a sample is read from. */
export type PenEvent = Pick<PointerEvent, "pointerType" | "pressure" | "tiltX" | "tiltY"> & {
	altitudeAngle?: number;
};

/**
 * How far a pen leans, 0 to 1: nothing until it is some way off upright, as a
 * hand holds it. One that reports no lean, or upright all the time, is 0.
 */
export function lean(e: PenEvent, pen: PenChoice): number {
	if (e.pointerType !== "pen" || !pen.tilt) return 0;
	const flat = !(e.tiltX || e.tiltY);
	const tilted = Math.min(1.2, (Math.hypot(e.tiltX || 0, e.tiltY || 0) * Math.PI) / 180);
	const told = e.altitudeAngle;
	// A pen with neither says 0 for all three, which as an altitude is one lying down.
	const off =
		typeof told === "number" && Number.isFinite(told) && !(flat && told === 0)
			? Math.PI / 2 - told
			: tilted;
	return between(off / 1.1 - 0.35, 0, 1);
}

/** Words a sample: where it is, its pressure and its lean. */
const WORDS = 5;
/** The most points a line of the hand's is given. */
const POINTS: readonly [number, number] = [3, 48];

/** What a sample lies on: the way that faces there, and whose row it is, or null for nothing. */
export interface Under {
	normal: V3;
	id: number;
}
/** And as they are kept, for each sample: the normal, then the row, or `NO_ROW`. */
const UNDER = 4;
const NO_ROW = -1;

/** A line being drawn. */
export class Stroke {
	/** What each sample lies on: see `under`. */
	private below = new Float64Array(UNDER * 512);
	/** The samples, `WORDS` each, in an array that grows by doubling. */
	private raw = new Float64Array(WORDS * 512);
	count = 0;
	private low = 2;
	private high = -1;
	/** Samples a pen gave, kept or not. */
	heard = 0;
	/** The way the surface it began on faces, or the camera's. */
	face: Vec = [0, 0, 1];

	constructor(
		readonly pen: boolean,
		/** How far off the camera it is drawn, studs. */
		public reach: number,
	) {}

	/** What a pen says of itself, for every sample it sends. */
	hear(pressure: number): void {
		if (!this.pen) return;
		this.low = Math.min(this.low, pressure);
		this.high = Math.max(this.high, pressure);
		this.heard++;
	}

	/** A pen whose pressure never moves from 0 or a half is not telling it. */
	get deaf(): boolean {
		return this.pen && this.low === this.high && (this.high === 0 || this.high === 0.5);
	}

	/** The width and the lean the sample `i` gives a line, as `pen` has them used. */
	pressed(i: number, pen: PenChoice): { w: number; t: number } {
		const w = this.raw[i * WORDS + 3];
		const flat = !this.pen || !pen.press || this.deaf;
		return { w: flat ? 1 : 0.3 + 1.5 * w ** (2.4 ** pen.soft), t: this.raw[i * WORDS + 4] };
	}

	/** Where the sample `i` is, and what is under it. */
	sample(i: number): { at: Vec; under: Under | null } {
		const [o, u] = [i * WORDS, i * UNDER];
		const id = this.below[u + 3];
		return {
			at: [this.raw[o], this.raw[o + 1], this.raw[o + 2]],
			under:
				id === NO_ROW
					? null
					: { normal: [this.below[u], this.below[u + 1], this.below[u + 2]], id },
		};
	}

	/**
	 * A sample `at`, where it is `apart` or more from the last. `like`: with
	 * the last one's pressure and lean, for a pen lifting.
	 */
	add(
		at: V3,
		pressure: number,
		leant: number,
		apart: number,
		like = false,
		under: Under | null = null,
	): void {
		const { count } = this;
		const o = (count - 1) * WORDS;
		if (count > 0) {
			const r = this.raw;
			if (Math.hypot(at[0] - r[o], at[1] - r[o + 1], at[2] - r[o + 2]) <= apart) return;
		}
		if ((count + 1) * WORDS > this.raw.length) {
			const more = new Float64Array(this.raw.length * 2);
			more.set(this.raw);
			this.raw = more;
			const below = new Float64Array((more.length / WORDS) * UNDER);
			below.set(this.below);
			this.below = below;
		}
		const to = count * WORDS;
		this.raw.set(at, to);
		this.raw[to + 3] = like && count > 0 ? this.raw[o + 3] : pressure;
		this.raw[to + 4] = like && count > 0 ? this.raw[o + 4] : leant;
		const u = count * UNDER;
		if (under) this.below.set(under.normal, u);
		this.below[u + 3] = under ? under.id : NO_ROW;
		this.count++;
	}

	/**
	 * The points of the line as it is so far; null while it is too short to be
	 * one. Evened out three times, then a point every 2.4 studs, closer for
	 * one drawn from near.
	 */
	points(pen: PenChoice): PathPoint[] | null {
		const n = this.count;
		if (n < 2) return null;
		const words = n * WORDS;
		const room = roomFor(words);
		let from = room.a;
		let to = room.b;
		const flat = !this.pen || !pen.press || this.deaf;
		const firm = 2.4 ** pen.soft;
		for (let i = 0; i < words; i += WORDS) {
			for (let k = 0; k < WORDS; k++) from[i + k] = this.raw[i + k];
			const w = this.raw[i + 3];
			from[i + 3] = flat ? 1 : 0.3 + 1.5 * (pen.soft ? w ** firm : w);
		}
		for (let pass = 0; pass < 3; pass++) {
			for (let i = 0; i < words; i++)
				to[i] =
					i < WORDS || i >= words - WORDS
						? from[i]
						: from[i] * 0.5 + (from[i - WORDS] + from[i + WORDS]) * 0.25;
			[from, to] = [to, from];
		}
		const far = room.far;
		far[0] = 0;
		for (let i = 1; i < n; i++) {
			const o = i * WORDS;
			far[i] =
				far[i - 1] +
				Math.hypot(from[o] - from[o - 5], from[o + 1] - from[o - 4], from[o + 2] - from[o - 3]);
		}
		const whole = far[n - 1];
		if (whole < between(this.reach * 0.012, 0.002, 0.6)) return null;
		const gap = 2.4 * Math.min(1, this.reach / 30);
		const most = between(Math.round(whole / gap), POINTS[0], POINTS[1]);
		const out: PathPoint[] = [];
		let j = 1;
		for (let i = 0; i <= most; i++) {
			const d = (whole * i) / most;
			while (j < n - 1 && far[j] < d) j++;
			const k = (d - far[j - 1]) / (far[j] - far[j - 1] || 1);
			const a = (j - 1) * WORDS;
			const at = (w: number) => from[a + w] + (from[a + WORDS + w] - from[a + w]) * k;
			out.push({ p: [at(0), at(1), at(2)], w: at(3), t: at(4) });
		}
		return out;
	}
}

let spare = { a: new Float64Array(0), b: new Float64Array(0), far: new Float64Array(0) };
function roomFor(words: number): typeof spare {
	if (spare.a.length < words) {
		const n = Math.max(2560, words * 2);
		spare = { a: new Float64Array(n), b: new Float64Array(n), far: new Float64Array(n / WORDS) };
	}
	return spare;
}

/** How near its start, in pixels, a line ends to be closed; and how far it must have gone. */
const CLOSES = 28;
const WENT = 60;

type Screen = (p: V3) => readonly [number, number] | null;

/** Whether a line ends on its own start, as it is seen. `screen` answers null for a point behind the camera. */
export function closes(pts: readonly PathPoint[], screen: Screen): boolean {
	const from = screen(pts[0].p);
	const to = screen(pts[pts.length - 1].p);
	if (pts.length < 5 || !from || !to) return false;
	let far = 0;
	for (const { p } of pts) {
		const at = screen(p);
		if (at) far = Math.max(far, Math.hypot(at[0] - from[0], at[1] - from[1]));
	}
	return far > WENT && Math.hypot(to[0] - from[0], to[1] - from[1]) < Math.min(CLOSES, far * 0.3);
}

/** A line's last point taken into its first, half way between the two. */
export const joinEnds = (pts: readonly PathPoint[]): PathPoint[] => [
	{ ...pts[0], p: scaled(add(pts[0].p, pts[pts.length - 1].p), 0.5) },
	...pts.slice(1, -1),
];

/** The path of a line: closed where it ends on its own start. */
export function pathOf(
	stroke: Stroke,
	style: PathStyle,
	pen: PenChoice,
	screen: Screen,
): PathShape | null {
	const pts = stroke.points(pen);
	if (!pts) return null;
	const closed = closes(pts, screen);
	return {
		type: "path",
		pts: closed ? joinEnds(pts) : pts,
		face: stroke.face,
		s: style,
		...(closed ? { closed: true } : {}),
	};
}

/** The widest a style's pieces are, studs. */
export const widest = (s: PathStyle): number =>
	s.curves?.width ? Math.max(...s.curves.width.map((q) => q.v)) : Math.max(s.w0, s.w1, s.w2);

/** How far off what it lies on the middle of a path is: flat pieces lie on it, a rope beside it. */
export function lieOff(s: PathStyle): number {
	if ((s.strands ?? 1) < 2) {
		if (s.shape === "fin") return 0.05;
		if (s.shape === "plate" || s.shape === "scale") return s.thick / 2 + 0.03;
	}
	return widest(s) / 2;
}

/** Where a ray from `eye` along `dir` meets the plane through `at` that faces `normal`; null where it does not. */
export function onPlane(eye: V3, dir: V3, at: V3, normal: V3): Vec | null {
	const k = dot(dir, normal);
	if (Math.abs(k) < 1e-4 * length(dir)) return null;
	const t = dot(sub(at, eye), normal) / k;
	return t > 0 ? add(eye, dir, t) : null;
}
