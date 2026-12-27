/**
 * A brush: everything about a line but where it goes. `styleOf` draws with
 * one, from what the pen said to a path; `restyled` gives a finished line
 * another.
 *
 * The same stroke with the same brush is always the same path. The order is:
 * the hand's line steadied, what the pen said evened out, that turned into
 * each point's own width, tip and so on as the brush has it, and then the
 * line laid on what is under it. What a taper, a curve and a point come to
 * together is in `taper.ts`.
 */

import { chance, clamp, valueAt } from "./along.js";
import {
	type CurveStop,
	madeNew,
	type Parted,
	type PathPoint,
	type PathShape,
	type PathStyle,
	SEEDS,
	type Vec,
} from "./recipe.js";
import { taperShares } from "./taper.js";
import { hangSized } from "./transform.js";

/** What of a point a pen changes: times its width, its thickness and its pieces' length; degrees of tip and of turning; how far along the colours it is. */
export const PEN_CHANGES = ["width", "thick", "piece", "tip", "turn", "hue"] as const;
export type PenChange = (typeof PEN_CHANGES)[number];
/** What a pen says: how hard it is pressed, how far it leans and how fast it goes. */
export const PEN_SAYS = ["press", "tilt", "speed"] as const;
export type PenSays = (typeof PEN_SAYS)[number];

/** What something is at the least of what a pen says and at the most, and the way between, straight where there is no curve. */
export interface Answer {
	from: number;
	to: number;
	/** From 0 to 1, along and up. */
	curve?: CurveStop[];
}

export type PenAnswers = { [S in PenSays]?: { [C in PenChange]?: Answer } };

export interface Brush {
	/** Short, and its own among those it is kept with. */
	id: string;
	name: string;
	/** Only a brush that makes water has one: `waterBrush.ts`. */
	kind?: undefined;
	note?: string;
	by?: string;
	/** Words it is found by beside its name. */
	tags?: string[];
	/** Begun on the floor, it lies on the floor: a path, a fence, fallen leaves. */
	ground?: boolean;
	/** It is cloth: drawn down over a rail it is thrown over that (`over.ts`). */
	folds?: boolean;
	/** It is of loose things: a tap is a patch of them (`dabs.ts`), and no point of a line. */
	dabs?: boolean;
	s: PathStyle;
	pen: PenAnswers;
	/** The pen counts in a taper too; else a line ends as softly however the pen left it. */
	penEnds: boolean;
	/** How much a shaky line is steadied as it is drawn, and how much more once it is, 0 to 1. */
	steady: { live: number; end: number };
	/** The parts and Models its tips are, as a model file (.rbxm) in base64: for what plain parts do not say. */
	model?: string;
	/** What its file had that this Roswaal does not know, as it was there. */
	extra?: Record<string, unknown>;
}

/** One place a pen was. What it did not say is left out. */
export interface PenPoint {
	p: Vec;
	/** The way the surface faces there, where it was on one. */
	n?: Vec;
	press?: number;
	/** 0 for as a hand holds it, 1 for lying down. */
	tilt?: number;
	/** Milliseconds, from any start. */
	ms?: number;
}

export interface Stroke {
	points: readonly PenPoint[];
	/** How far off the eye was, studs: a hand is as shaky and as fast from near as from afar. */
	reach: number;
	/** The way its pieces face as it starts, where its points do not say. */
	face?: Vec;
	/** It ends on its own start. */
	closed?: boolean;
	seed?: number;
}

/** The points of a line, with the seed of its chances; and once laid, with where its strands that part lie. */
export type LinePoints<P> = P & { seed?: number; parted?: Parted };
/** Puts a line on what is under it: a `draper`'s own `lay` or `done`. */
export type Lay = (points: LinePoints<readonly PathPoint[]>) => LinePoints<PathPoint[]> | null;

export interface Drawing {
	/** It is still being drawn. */
	live?: boolean;
	lay?: Lay;
	/** Times the brush's width, its pieces' length with it, and times its thickness. */
	width?: number;
	thick?: number;
}

/** Studs between a line's points, seen from `NEAR` or further, and the most points there are. */
const GAP = 2.4;
const NEAR = 30;
const POINTS_MOST = 96;
/** What is between two places looked at as a line is steadied, and how far to either side the most steadying looks: of how far off the eye is. */
const FINE = 0.008;
const WIDE = 0.16;
/** How far to either side what the pen said is evened out. */
const EVEN = 0.03;
/** The least a line goes, of how far off the eye is, and in studs at most. */
const LEAST = 0.012;
/** As fast as speed is told: how often its own distance from the eye a pen goes in a second. */
const FAST = 2.5;
const LOOKS_MOST = 1500;

/** Three numbers a place for where it is and three for the way it faces, then what the pen said and the time. */
const WORDS = 9;

/** `list`, `words` a place, each evened out over `reach` places to either side, fewer near an end so that the ends stay. */
function evened(list: Float64Array, count: number, from: number, words: number, reach: number) {
	const r = Math.floor(reach);
	if (r < 1) return;
	const sums = new Float64Array(count + 1);
	// Twice: once leaves corners where the reach begins and ends.
	for (let pass = 0; pass < 2; pass++)
		for (let w = from; w < from + words; w++) {
			for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + list[i * WORDS + w];
			for (let i = 0; i < count; i++) {
				const k = Math.min(r, i, count - 1 - i);
				list[i * WORDS + w] = (sums[i + k + 1] - sums[i - k]) / (2 * k + 1);
			}
		}
}

/** The stroke at even steps, steadied, `WORDS` a place; null where it is too short to be one. */
function hand(brush: Brush, stroke: Stroke, live: boolean) {
	const { points, reach } = stroke;
	const near = Math.max(reach, 0.01);
	const far: number[] = [0];
	const kept: PenPoint[] = [];
	for (const q of points) {
		const was = kept[kept.length - 1];
		if (was) {
			const d = Math.sqrt(
				(q.p[0] - was.p[0]) ** 2 + (q.p[1] - was.p[1]) ** 2 + (q.p[2] - was.p[2]) ** 2,
			);
			if (!(d > near * 1e-5)) continue;
			far.push(far[far.length - 1] + d);
		}
		kept.push(q);
	}
	const whole = far[far.length - 1];
	if (kept.length < 2 || whole < clamp(near * LEAST, 0.002, 0.6)) return null;
	// While it is drawn the places are the same distance apart however long it gets, and
	// only its last ones differ from the time before: what lays it need not begin again.
	const fine = near * FINE;
	const grows = live && whole / fine >= 8 && whole / fine < LOOKS_MOST;
	const count = grows
		? Math.ceil(whole / fine) + 1
		: clamp(Math.round(whole / fine), 8, LOOKS_MOST) + 1;
	const step = grows ? fine : whole / (count - 1);
	const list = new Float64Array(count * WORDS);
	const faced = kept.some((q) => q.n);
	// A pen whose pressure never moves from 0 or a half is not telling it.
	const first = kept[0].press;
	const deaf = (first === 0 || first === 0.5) && kept.every((q) => q.press === first);
	const says = {
		press: !deaf && kept.every((q) => q.press !== undefined),
		tilt: kept.every((q) => q.tilt !== undefined),
		speed: kept.every((q) => q.ms !== undefined),
	};
	const words = ({ p, n, press = 0, tilt = 0, ms = 0 }: PenPoint) => [
		...p,
		...(n ?? [0, 0, 0]),
		press,
		tilt,
		ms,
	];
	let j = 1;
	let a = words(kept[0]);
	let b = words(kept[1]);
	for (let i = 0; i < count; i++) {
		const d = Math.min(i * step, whole);
		while (j < kept.length - 1 && far[j] < d) {
			j++;
			a = b;
			b = words(kept[j]);
		}
		const k = clamp((d - far[j - 1]) / (far[j] - far[j - 1]), 0, 1);
		for (let w = 0; w < WORDS; w++) list[i * WORDS + w] = a[w] + (b[w] - a[w]) * k;
	}
	// The pen's own words, and how fast it went in place of when.
	const span = Math.max(1, Math.round((near * EVEN) / step));
	if (says.speed) {
		const times = Float64Array.from({ length: count }, (_, i) => list[i * WORDS + 8]);
		for (let i = 0; i < count; i++) {
			const from = Math.max(0, i - span);
			const to = Math.min(count - 1, i + span);
			const seconds = (times[to] - times[from]) / 1000;
			const fast = seconds > 0 ? ((to - from) * step) / near / seconds : FAST;
			list[i * WORDS + 8] = clamp(fast / FAST, 0, 1);
		}
	}
	evened(list, count, 6, 3, span);
	// Its places last, and only along the surface each was on.
	const { live: now, end } = brush.steady;
	const steady = live ? now : Math.sqrt(now * now + end * end);
	const was = faced ? list.slice() : null;
	evened(list, count, 0, 6, (steady * steady * near * WIDE) / step);
	if (was)
		for (let o = 0; o < count * WORDS; o += WORDS) {
			const l = Math.sqrt(was[o + 3] ** 2 + was[o + 4] ** 2 + was[o + 5] ** 2);
			if (l < 1e-6) continue;
			let off = 0;
			for (let q = 0; q < 3; q++) off += ((list[o + q] - was[o + q]) * was[o + 3 + q]) / l;
			for (let q = 0; q < 3; q++) list[o + q] -= (off * was[o + 3 + q]) / l;
		}
	return { list, count, step, whole, says, faced };
}

/** What an answer comes to at `x`, what the pen said; half way where it did not say. */
function answered({ from, to, curve }: Answer, x: number): number {
	const k = x < 0 ? 0.5 : curve ? valueAt(curve, x, 0.5) : x;
	return from + (to - from) * k;
}

/** What a point has of its own where the pen said `pen`: times for times, and degrees added. */
export function penned(answers: PenAnswers, pen: Vec): Partial<PathPoint> {
	const times = { width: 1, thick: 1, piece: 1 };
	const added = { tip: 0, turn: 0, hue: 0 };
	let coloured = false;
	PEN_SAYS.forEach((says, i) => {
		const own = answers[says];
		if (!own) return;
		// A size is as the brush has it where the pen says nothing.
		for (const key of ["width", "thick", "piece"] as const) {
			const answer = own[key];
			if (answer && pen[i] >= 0) times[key] *= answered(answer, pen[i]);
		}
		for (const key of ["tip", "turn", "hue"] as const) {
			const answer = own[key];
			if (!answer || (pen[i] < 0 && key !== "hue")) continue;
			added[key] += answered(answer, pen[i]);
			if (key === "hue") coloured = true;
		}
	});
	return {
		...(times.width === 1 ? {} : { w: Math.max(0.01, times.width) }),
		...(times.thick === 1 ? {} : { thick: Math.max(0.05, times.thick) }),
		...(times.piece === 1 ? {} : { piece: Math.max(0.25, times.piece) }),
		...(added.tip ? { lean: clamp(added.tip, -80, 80) } : {}),
		...(added.turn ? { roll: added.turn } : {}),
		...(coloured ? { hue: clamp(added.hue, 0, 1) } : {}),
	};
}

const timesAll = (stops: CurveStop[], by: number): CurveStop[] =>
	stops.map((q) => ({ ...q, v: q.v * by, ...(q.e ? { e: q.e * by } : {}) }));

/** A style `width` times as wide, its pieces as much longer so that it looks as it did, and `thick` times as thick. */
export function sizedStyle(s: PathStyle, width = 1, thick = 1): PathStyle {
	if (width === 1 && thick === 1) return s;
	const { curves } = s;
	return {
		...s,
		piece: s.piece * width,
		w0: s.w0 * width,
		w1: s.w1 * width,
		w2: s.w2 * width,
		spread: s.spread * width,
		thick: s.thick * thick,
		...(s.thick0 ? { thick0: s.thick0 * thick } : {}),
		...(s.thick2 ? { thick2: s.thick2 * thick } : {}),
		...((s.strands ?? 1) > 1 || s.coil ? { wind: (s.wind ?? 2) / width } : {}),
		...(s.shift ? { shift: [s.shift[0] * width, s.shift[1] * width] } : {}),
		...(s.tips?.rise ? { tips: { ...s.tips, rise: s.tips.rise * width } } : {}),
		...(s.hang ? { hang: hangSized(s.hang, width) } : {}),
		...(s.also ? { also: s.also.map((one) => sizedStyle(one, width, thick)) } : {}),
		...(curves
			? {
					curves: {
						...curves,
						...(curves.width ? { width: timesAll(curves.width, width) } : {}),
						...(curves.thick ? { thick: timesAll(curves.thick, thick) } : {}),
					},
				}
			: {}),
	};
}

/** How far along a line each of its points is: evenly, and while it is drawn at places that stay as it grows. */
function placesAlong(whole: number, gap: number, live: boolean): number[] {
	const most = clamp(Math.round(whole / gap), 3, POINTS_MOST);
	if (!live || whole / gap < 3)
		return Array.from({ length: most + 1 }, (_, i) => (i / most) * whole);
	// Twice as far apart each time there would be too many.
	const each = gap * 2 ** Math.max(0, Math.ceil(Math.log2(whole / gap / POINTS_MOST)));
	const out: number[] = [];
	for (let d = 0; d < whole - each * 0.4; d += each) out.push(d);
	out.push(whole);
	return out;
}

/** Which chances a stroke has: from where it began, so that they stay as it is drawn on. */
function seedOf({ points: [first] }: Stroke): number {
	const [x, y, z] = first.p.map((v) => Math.round(v * 1000) % 100_003);
	return Math.floor(chance(x + y * 0.37, z * 0.61 + 3) * SEEDS) % SEEDS;
}

/** What `stroke` drawn with `brush` is; null while it is too short to be a line. */
export function styleOf(brush: Brush, stroke: Stroke, drawing: Drawing = {}): PathShape | null {
	const { live = false, lay, width, thick } = drawing;
	const drawn = hand(brush, stroke, live);
	if (!drawn) return null;
	const { list, count, step, whole, says, faced } = drawn;
	const s = sizedStyle(brush.s, width, thick);
	// Where a taper is over, along the line: what the pen says there holds to the end.
	const [from, to] =
		brush.penEnds || !s.taper || stroke.closed ? [0, 0] : taperShares(s.taper, whole);
	const gap = GAP * Math.min(1, stroke.reach / NEAR);
	const places = placesAlong(whole, gap, live);
	/** What the word `w` is `d` studs along. */
	const at = (d: number, w: number) => {
		const i = Math.min(count - 2, Math.floor(d / step));
		const long = Math.min(step, whole - i * step);
		const a = list[i * WORDS + w];
		const k = long > 0 ? Math.min(1, (d - i * step) / long) : 0;
		return a + (list[(i + 1) * WORDS + w] - a) * k;
	};
	const pts = places.map((x): PathPoint => {
		const held = clamp(x, from * whole, (1 - to) * whole);
		const pen = PEN_SAYS.map((key, k) =>
			says[key] ? Math.round(clamp(at(held, 6 + k), 0, 1) * 100) / 100 : -1,
		) as Vec;
		return {
			p: [at(x, 0), at(x, 1), at(x, 2)],
			...(faced ? { n: turned([at(x, 3), at(x, 4), at(x, 5)]) } : {}),
			...penned(brush.pen, pen),
			pen,
		};
	});
	const seed = stroke.seed ?? seedOf(stroke);
	const laid = lay ? lay(Object.assign(pts, { seed })) : (pts as LinePoints<PathPoint[]>);
	if (!laid || laid.length < 2) return null;
	if (stroke.closed && laid.length > 3) {
		const last = laid.pop() as PathPoint;
		laid[0] = { ...laid[0], p: laid[0].p.map((v, k) => (v + last.p[k]) / 2) as Vec };
	}
	return madeNew<PathShape>({
		type: "path",
		pts: [...laid],
		...(laid.parted && !stroke.closed ? { parted: laid.parted } : {}),
		...(stroke.closed ? { closed: true } : {}),
		face: stroke.face ?? pts[0].n ?? [0, 0, 1],
		seed,
		brush: brush.name,
		s,
	});
}

/** A way out one long, or the one a line has that says none. */
function turned([x, y, z]: Vec): Vec {
	const l = Math.sqrt(x * x + y * y + z * z);
	return l > 1e-6 ? [x / l, y / l, z / l] : [0, 0, 1];
}

/**
 * A finished line with another brush. Each of its points goes by what the pen
 * said there; one that no longer has that, as a hand changed it since, stays
 * as it is.
 */
export function restyled(
	path: PathShape,
	brush: Brush,
	{ width, thick }: Pick<Drawing, "width" | "thick"> = {},
): PathShape {
	return madeNew({
		...path,
		pts: path.pts.map((q) => {
			if (!q.pen) return q;
			const { p, n, sharp, pen, bow } = q;
			return {
				p,
				...(n ? { n } : {}),
				...(sharp ? { sharp } : {}),
				...(bow ? { bow } : {}),
				...penned(brush.pen, pen),
				pen,
			};
		}),
		brush: brush.name,
		s: sizedStyle(brush.s, width, thick),
	});
}
