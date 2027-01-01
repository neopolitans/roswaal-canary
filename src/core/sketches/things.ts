/**
 * What there is in a sketch as a person knows it: a note, a drawing, a paper;
 * and the camera each was begun from, to go on with it there.
 *
 * A note that is gone on with later has lines further on in its layer: they
 * are its own by the number they share, wherever they stand.
 */

import type { Vec } from "../flow/recipe.js";
import { JOINT, POINT } from "./line.js";
import {
	type DrawnFrom,
	isFine,
	lineBox,
	lineJoints,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
} from "./sketch.js";
import { add, between, cross, dot, long, sub, unit, type V3 } from "./ways.js";

export type ThingKind = "note" | "drawing" | "dot";
export interface SketchThing {
	/** The same for as long as the page is open. */
	id: string;
	name: string;
	kind: ThingKind;
	page: SketchPage;
	layer: SketchLayer;
	/** In the order they were drawn. */
	lines: readonly SketchLine[];
	/** The place of the last of them in its layer: the higher, the later it was drawn on. */
	last: number;
	/** By itself, whatever its layer is. */
	hidden: boolean;
}

/** One no larger than this many times as wide as its line is a dot: most are a press by accident. */
const DOT = 1.5;

/** Lines drawn as one thing, each such list in the order it was begun; those of no flat by where they stand. */
export function wholeThings(lines: readonly SketchLine[]): readonly (readonly SketchLine[])[] {
	let out = wholes.get(lines);
	if (!out) {
		out = gathered(lines);
		wholes.set(lines, out);
	}
	return out;
}
const wholes = new WeakMap<readonly SketchLine[], readonly (readonly SketchLine[])[]>();
function gathered(lines: readonly SketchLine[]): SketchLine[][] {
	const out: SketchLine[][] = [];
	const known = new Map<string, SketchLine[]>();
	let loose: SketchLine[] | null = null;
	for (const line of lines) {
		const { lies, note, kind, view } = line;
		if (!lies) {
			// On what is seen, or on a paper: one after another from the same place.
			if (loose && `${loose[0].view?.eye}` === `${view?.eye}`) loose.push(line);
			else {
				loose = [line];
				out.push(loose);
			}
			continue;
		}
		loose = null;
		const key = `${lies.group}/${!!note}/${isFine(kind)}`;
		const own = known.get(key);
		if (own) own.push(line);
		else {
			const made = [line];
			known.set(key, made);
			out.push(made);
		}
	}
	return out;
}

/** The least and the most of the places of `lines`, and how wide the widest is. */
export function boxOf(lines: readonly SketchLine[]) {
	const low: Vec = [Infinity, Infinity, Infinity];
	const high: Vec = [-Infinity, -Infinity, -Infinity];
	let wide = 0;
	for (const line of lines) {
		const box = lineBox(line);
		for (let k = 0; k < 3; k++) {
			low[k] = Math.min(low[k], box[k]);
			high[k] = Math.max(high[k], box[k + 3]);
		}
		wide = Math.max(wide, box[6] * 2);
	}
	const middle = low.map((v, k) => (v + high[k]) / 2) as Vec;
	return { low, high, middle, size: long(sub(high, low)), wide };
}

export const kindOf = (lines: readonly SketchLine[]): ThingKind => {
	const { size, wide } = boxOf(lines);
	return size <= wide * DOT ? "dot" : lines[0].note ? "note" : "drawing";
};

/** Which of its kind a thing is, by its lines' places: it keeps that while the page is open, though others go. */
const numbers: Record<ThingKind, WeakMap<Float64Array, number>> = {
	note: new WeakMap(),
	drawing: new WeakMap(),
	dot: new WeakMap(),
};

const NAMES: Record<ThingKind, string> = { note: "Note", drawing: "Drawing", dot: "Dot" };
const known = new WeakMap<Sketch, readonly SketchThing[]>();

/** All there is in a sketch, by page and layer, in the order it was begun; worked out once for each. */
export function thingsOf(sketch: Sketch): readonly SketchThing[] {
	let all = known.get(sketch);
	if (all) return all;
	const counts: Record<ThingKind, number> = { note: 0, drawing: 0, dot: 0 };
	const numberOf = (lines: readonly SketchLine[], kind: ThingKind) => {
		for (const { points } of lines) {
			const own = numbers[kind].get(points);
			if (own !== undefined) return own;
		}
		return undefined;
	};
	/** The next of its kind, past all there are. */
	const numbered = (lines: readonly SketchLine[], kind: ThingKind): number => {
		const own = numberOf(lines, kind) ?? counts[kind] + 1;
		counts[kind] = Math.max(counts[kind], own);
		for (const { points } of lines) numbers[kind].set(points, own);
		return own;
	};
	// Those known already first, so that a new one is past them all, wherever it stands.
	for (const { layers } of sketch.pages)
		for (const { lines } of layers)
			for (const own of wholeThings(lines)) {
				const kind = kindOf(own);
				const known = numberOf(own, kind);
				if (known !== undefined) counts[kind] = Math.max(counts[kind], known);
			}
	all = sketch.pages.flatMap((page) =>
		page.layers.flatMap((layer) => {
			const at = new Map(layer.lines.map((line, i) => [line, i]));
			// A paper's lines are one drawing.
			const whole = page.paper && layer.lines.length > 0;
			return (whole ? [[...layer.lines]] : wholeThings(layer.lines)).map(
				(lines, i): SketchThing => {
					const kind = kindOf(lines);
					const { lies, note } = lines[0];
					const own = lies ? `${lies.group}${note ? "n" : ""}${isFine(lines[0].kind)}` : `at${i}`;
					const which = numbered(lines, kind);
					const name = lines.find((one) => one.name)?.name ?? `${NAMES[kind]} ${which}`;
					const hidden = lines.every((one) => one.hidden);
					const last = at.get(lines[lines.length - 1]) ?? 0;
					return { id: `${layer.id}/${own}`, name, kind, page, layer, lines, last, hidden };
				},
			);
		}),
	);
	known.set(sketch, all);
	return all;
}
export const thingById = (sketch: Sketch, id: string): SketchThing | undefined =>
	thingsOf(sketch).find((one) => one.id === id);

/**
 * `lines` of the sketch again, `by` from where they are, each after the last of
 * its layer: notes and drawings of their own, by what they are called when they
 * have no name. On a paper `by` is along its own ways.
 */
export function copied(
	sketch: Sketch,
	lines: readonly SketchLine[],
	by: V3,
): { sketch: Sketch; lines: readonly SketchLine[] } {
	const own = new Set(lines);
	const made = new Map<SketchLine, SketchLine>();
	const groups = new Map<number, number>();
	let last = 0;
	for (const { layers } of sketch.pages)
		for (const layer of layers)
			for (const { lies } of layer.lines) last = Math.max(last, lies?.group ?? 0);
	const pages = sketch.pages.map((page) => {
		const way: Vec = page.paper
			? [dot(by, page.paper.right), dot(by, page.paper.up), 0]
			: [by[0], by[1], by[2]];
		const layers = page.layers.map((layer) => {
			const copies = layer.lines.flatMap((line): SketchLine[] => {
				if (!own.has(line)) return [];
				const points = line.points.slice();
				for (let i = 0; i < points.length; i += POINT)
					for (let k = 0; k < 3; k++) points[i + k] += way[k];
				const { name: _, lies, view, ...rest } = line;
				if (lies && !groups.has(lies.group)) groups.set(lies.group, ++last);
				const copy: SketchLine = {
					...{ ...rest, points },
					...(lies
						? {
								lies: {
									...lies,
									eye: add(lies.eye, by, 1),
									group: groups.get(lies.group) ?? lies.group,
								},
							}
						: {}),
					...(view ? { view: { ...view, eye: add(view.eye, by, 1) } } : {}),
				};
				made.set(line, copy);
				return [copy];
			});
			return copies.length > 0 ? { ...layer, lines: [...layer.lines, ...copies] } : layer;
		});
		return layers.some((layer, i) => layer !== page.layers[i]) ? { ...page, layers } : page;
	});
	return { sketch: { ...sketch, pages }, lines: lines.flatMap((line) => made.get(line) ?? []) };
}

const DEG = 180 / Math.PI;
/** A camera at `eye` with `back` the way from what it looks at to it. */
export const seenFrom = (eye: Vec, back: V3, dist: number): Omit<DrawnFrom, "fov"> => ({
	eye,
	yaw: Math.atan2(back[0], back[2]) * DEG,
	pitch: Math.asin(between(back[1], -1, 1)) * DEG,
	dist: Math.max(0.1, dist),
});

/**
 * The camera a thing was begun from. One drawn before that was kept has where
 * the eye was: a note faces that, and at a drawing it looks. Null for one that
 * has neither.
 */
export function begunFrom(lines: readonly SketchLine[]): Omit<DrawnFrom, "fov"> | null {
	const [{ view, lies, note, points }] = lines;
	if (view) return view;
	if (!lies) return null;
	const { eye, out } = lies;
	if (note) {
		const from = sub([points[0], points[1], points[2]], eye);
		const back = dot(out, from) > 0 ? (out.map((v) => -v) as Vec) : out;
		return seenFrom(eye, unit(back), Math.abs(dot(from, out)));
	}
	const same = lines.filter(({ lies: own }) => own && own.eye.every((v, k) => v === eye[k]));
	const to = sub(eye, boxOf(same).middle);
	const far = long(to);
	return far > 1e-3 ? seenFrom(eye, unit(to), far) : null;
}

/** So much of the view is filled by one that is only framed. */
const FRAMED = 0.6;
/** A thing seen whole from the side one is on: `back`, and `tan`, half of how much the view sees. */
export function framed(
	lines: readonly SketchLine[],
	back: V3,
	tan: number,
): Omit<DrawnFrom, "fov"> {
	const { middle, size } = boxOf(lines);
	const dist = Math.max(2, size / 2 / tan / FRAMED);
	return seenFrom(add(middle, back, dist), back, dist);
}

/** How wide and how high it is, studs, as it is looked at from where it was drawn; on a paper, as it lies there. */
export function sizeOfThing({ lines, page }: SketchThing): [number, number] {
	const { wide, tall, high } = pictureOf(lines, page.paper !== null);
	return [wide * tall, high];
}

/** One of a thing's lines as `[x, y]` numbers in a box 1 high, for a small picture of it: as it is read from where it was drawn. */
export interface ThingPicture {
	/** How many times as wide as it is high. */
	wide: number;
	/** How high the box is, and what is in it, studs. */
	tall: number;
	high: number;
	lines: readonly (readonly (readonly [number, number])[])[];
}
const pictures = new WeakMap<SketchLine, { of: readonly SketchLine[]; made: ThingPicture }>();
/** The most places of one, however long it is. */
const PLACES = 400;
export function pictureOf(lines: readonly SketchLine[], onPaper: boolean): ThingPicture {
	const last = lines[lines.length - 1];
	const was = pictures.get(last);
	if (was && was.of.length === lines.length && was.of[0] === lines[0]) return was.made;
	const from = onPaper ? null : begunFrom(lines);
	const [yaw, pitch] = [(from?.yaw ?? 0) / DEG, (from?.pitch ?? 0) / DEG];
	const back: Vec = [
		Math.cos(pitch) * Math.sin(yaw),
		Math.sin(pitch),
		Math.cos(pitch) * Math.cos(yaw),
	];
	const right: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
	const up = cross(back, right);
	const joints = lines.map(lineJoints);
	const many = joints.reduce((n, one) => n + one.length / JOINT, 0);
	const step = Math.max(1, Math.ceil(many / PLACES));
	const [low, high] = [
		[Infinity, Infinity],
		[-Infinity, -Infinity],
	];
	const flat = joints.map((one) => {
		const out: [number, number][] = [];
		const n = one.length / JOINT;
		for (let i = 0; i < n; i = i === n - 1 ? n : Math.min(n - 1, i + step)) {
			const p: V3 = [one[i * JOINT], one[i * JOINT + 1], one[i * JOINT + 2]];
			const at: [number, number] = [dot(p, right), -dot(p, up)];
			for (let k = 0; k < 2; k++) {
				low[k] = Math.min(low[k], at[k]);
				high[k] = Math.max(high[k], at[k]);
			}
			out.push(at);
		}
		return out;
	});
	const [w, h] = [high[0] - low[0], high[1] - low[1]];
	// One that is long and low is no higher than its share of that.
	const tall = Math.max(h, w / 6, 1e-6);
	const made = {
		wide: Math.max(w / tall, 1e-3),
		tall,
		high: h,
		lines: flat.map((one) =>
			one.map(([x, y]) => [(x - low[0]) / tall, (y - low[1] + (tall - h) / 2) / tall] as const),
		),
	};
	pictures.set(last, { of: lines, made });
	return made;
}

const heads = new WeakMap<ThingPicture, ThingPicture>();
/**
 * The first line of what is written, for a picture as low as a row, where all
 * of a long note would be too small to read. One that is one line, or is no
 * writing, is itself.
 */
export function firstLine(picture: ThingPicture): ThingPicture {
	let made = heads.get(picture);
	if (made) return made;
	const boxes = picture.lines.map((one) => {
		const ys = one.map(([, y]) => y);
		return { top: Math.min(...ys), foot: Math.max(...ys) };
	});
	const tall = boxes.map(({ top, foot }) => foot - top).sort((a, b) => a - b);
	// As high as most of its letters are; dots and commas say nothing of that.
	const letter = tall[Math.floor(tall.length * 0.8)] ?? 1;
	const band = letter * 1.35;
	made = picture;
	if (letter > 0 && band < 0.6) {
		const middles = boxes.map(({ top, foot }) => (top + foot) / 2);
		/** What stands on the line that begins with `i`. */
		const on = (i: number) =>
			middles.filter((v) => v >= middles[i] - letter / 2 && v < middles[i] - letter / 2 + band);
		const many = middles.map((_, i) => on(i).length);
		const most = Math.max(...many);
		// The first that is a line, and no stray stroke over it.
		const first = middles
			.map((v, i) => [v, i])
			.sort(([a], [b]) => a - b)
			.find(([, i]) => many[i] * 2 >= most)?.[1];
		const its = new Set(first === undefined ? [] : on(first));
		const own = picture.lines.filter((_, i) => its.has(middles[i]));
		const top = Math.min(...own.flat().map(([, y]) => y));
		const all = own.flat();
		const [left, right] = [Math.min, Math.max].map((of) => of(...all.map(([x]) => x)));
		const foot = Math.max(...all.map(([, y]) => y));
		const by = 1 / Math.max(foot - top, 1e-6);
		if (own.length > 0)
			made = {
				wide: Math.max((right - left) * by, 1e-3),
				tall: picture.tall / by,
				high: picture.tall / by,
				lines: own.map((one) => one.map(([x, y]) => [(x - left) * by, (y - top) * by] as const)),
			};
	}
	heads.set(picture, made);
	return made;
}

/** The thing a press is on: the nearest within `reach` pixels, of two as near the one drawn last. `page`: where a place is on the page and how far into the view; `before`: how far off something solid is there, which hides all but notes. */
export function thingAt(
	things: readonly SketchThing[],
	page: (thing: SketchThing, x: number, y: number, z: number) => readonly [number, number, number],
	x: number,
	y: number,
	reach: number,
	before = Infinity,
): SketchThing | null {
	let best: SketchThing | null = null;
	let least = reach;
	for (const thing of things) {
		if (thing.page.hidden || thing.layer.hidden || thing.hidden) continue;
		for (const line of thing.lines) {
			const { points } = line;
			let was: readonly [number, number, number] | null = null;
			for (let i = 0; i < points.length; i += POINT) {
				const now = page(thing, points[i], points[i + 1], points[i + 2]);
				const from = was ?? now;
				was = now;
				if (now[2] <= 0.1 || from[2] <= 0.1) continue;
				const [dx, dy] = [now[0] - from[0], now[1] - from[1]];
				const t = between(
					((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy || 1),
					0,
					1,
				);
				const off = Math.hypot(from[0] + dx * t - x, from[1] + dy * t - y);
				if (off > least) continue;
				if (!line.note && from[2] + (now[2] - from[2]) * t > before * 1.01) continue;
				[best, least] = [thing, off];
			}
		}
	}
	return best;
}
