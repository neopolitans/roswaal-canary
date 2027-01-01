/**
 * What is picked in a sculpture, from the outside in: a shape, some of its
 * rings or of its line's points, or some points of one ring's outline. A tap
 * goes one step in and a tap beside it one step out; the same handles stand
 * at whatever that comes to, and the same numbers are typed for it.
 *
 * The geometry is `core/flow/picked.ts`'s. Nothing here knows of a page.
 */

import { Bend, dipOf } from "../../../../core/flow/along.js";
import { keyPoints } from "../../../../core/flow/handles.js";
import { outlineAt } from "../../../../core/flow/outline.js";
import {
	frameOf,
	movePicked,
	outlineSpots,
	ownOutline,
	type Picked,
	ringLine,
} from "../../../../core/flow/picked.js";
import {
	type FlowShape,
	isMadeOld,
	madeNew,
	type Outline,
	type OutlineKind,
	type PathPoint,
	type Ring,
	type RingsShape,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { shapePieces } from "../../../../core/flow/shape.js";
import { into, moveShape, outOf, shapeAxes, shapePivot } from "../../../../core/flow/transform.js";
import { add, between, dot, length, scaled, sub, unit, type V3 } from "./strokes.js";

/** What of a shape is picked: its rings or its points, by their places in it, and of one ring its outline's points. */
export interface Parts {
	readonly parts: readonly number[];
	readonly dots: readonly number[];
}
export const WHOLE: Parts = { parts: [], dots: [] };

export type Level = "shape" | "part" | "dot";
export const levelOf = ({ parts, dots }: Parts): Level =>
	dots.length > 0 ? "dot" : parts.length > 0 ? "part" : "shape";

/** A shape drawn along a line of points. */
export type Lined = Extract<FlowShape, { pts: unknown }>;
export const isLined = (f: FlowShape): f is Lined => "pts" in f;
export const isClosed = (f: FlowShape): boolean =>
	isLined(f) && "closed" in f && !!f.closed && f.pts.length > 2;

/** A patch at each of its points, and no line between them. */
export const isDabs = (f: FlowShape): boolean => f.type === "path" && !!f.dabs;

/** How many rings or points there are to pick from. */
export const partCount = (f: FlowShape | undefined): number =>
	!f ? 0 : isLined(f) ? f.pts.length : f.type === "rings" ? f.rings.length : 0;
const dotCount = (f: RingsShape, ring: number) => ownOutline(f.rings[ring]?.o).pts?.length ?? 0;

/** `at` with only what `f` has of it. */
export function partsIn(f: FlowShape | undefined, at: Parts): Parts {
	const count = partCount(f);
	const parts = at.parts.filter((i) => i < count);
	const most = f?.type === "rings" && parts.length === 1 ? dotCount(f, parts[0]) : 0;
	const dots = at.dots.filter((i) => i < most);
	return parts.length === at.parts.length && dots.length === at.dots.length ? at : { parts, dots };
}

/** What is picked as the geometry has it; null for the whole shape. */
export function pickedOf(f: FlowShape, { parts, dots }: Parts): Picked | null {
	if (parts.length === 0) return null;
	if (isLined(f)) return { of: "points", at: parts };
	if (f.type !== "rings") return null;
	return dots.length > 0 ? { of: "outline", ring: parts[0], at: dots } : { of: "rings", at: parts };
}

/** `i` added to `list`, or taken out of it. */
const flipped = (list: readonly number[], i: number) =>
	list.includes(i) ? list.filter((k) => k !== i) : [...list, i];
export const joined = (a: readonly number[], b: readonly number[]): number[] => [
	...new Set([...a, ...b]),
];

/** One step out: from an outline's points to their ring, from rings or points to the shape. Null from there. */
export function outwards(at: Parts): Parts | null {
	if (at.dots.length > 0) return { parts: at.parts, dots: [] };
	return at.parts.length > 0 ? WHOLE : null;
}

/** A mark drawn on the shape that can be pressed: a point, a ring's middle, or a point of a ring's outline. */
export type Mark =
	| { k: "point"; i: number }
	| { k: "ring"; i: number }
	| { k: "dot"; i: number; j: number };

/** What a tap on `mark` leaves picked; `more` adds it or takes it out. */
export function tapMark(at: Parts, mark: Mark, more: boolean): Parts {
	if (mark.k === "dot")
		return { parts: [mark.i], dots: more ? flipped(at.dots, mark.j) : [mark.j] };
	return {
		parts: more ? flipped(at.dots.length > 0 ? [] : at.parts, mark.i) : [mark.i],
		dots: [],
	};
}

/** What taking hold of `mark` leaves picked: itself, unless it is one of several that are, or is to be added to them. */
export function holdMark(at: Parts, mark: Mark, more: boolean): Parts {
	if (mark.k === "dot")
		return at.dots.includes(mark.j) || more ? at : { parts: [mark.i], dots: [mark.j] };
	const has = at.parts.includes(mark.i) && at.dots.length === 0;
	return has || more ? at : { parts: [mark.i], dots: [] };
}

/** And as it is dragged with `more`: itself with the others. */
export function dragMark(at: Parts, mark: Mark, more: boolean): Parts {
	if (!more) return at;
	if (mark.k === "dot") return { parts: [mark.i], dots: joined(at.dots, [mark.j]) };
	return { parts: joined(at.parts, [mark.i]), dots: [] };
}

type Screen = (p: V3) => readonly [number, number] | null;

/** The nearest of `places` to a point of the screen, and how far off it is. */
function nearestOf(places: readonly V3[], screen: Screen, x: number, y: number): [number, number] {
	let best = -1;
	let near = Number.POSITIVE_INFINITY;
	places.forEach((p, i) => {
		const at = screen(p);
		const d = at ? Math.hypot(at[0] - x, at[1] - y) : near;
		if (d < near) {
			near = d;
			best = i;
		}
	});
	return [best, near];
}

/** How near a tap on a ring is to one of its outline's points for it to go to that, in pixels. */
const DOT_NEAR = 70;

/** What a tap on the shape's own pieces leaves picked, at the point `spot` of the world: a ring or a point there, then the ring's own point. */
export function tapInside(
	f: FlowShape,
	at: Parts,
	spot: V3,
	screen: Screen,
	{ x, y, more, every = true }: { x: number; y: number; more: boolean; every?: boolean },
): Parts {
	if (partCount(f) === 0) return at;
	if (isLined(f)) {
		const shown = shownPoints(f, every, at.parts);
		const places = seenPlaces(f);
		const [k] = nearestOf(
			shown.map((i) => places[i]),
			screen,
			x,
			y,
		);
		if (k < 0) return at;
		const i = shown[k];
		return { parts: more ? flipped(at.parts, i) : [i], dots: [] };
	}
	if (f.type !== "rings") return at;
	let ring = 0;
	let least = Number.POSITIVE_INFINITY;
	f.rings.forEach((_, i) => {
		for (const p of drawnRing(f, i).line) {
			const d = length(sub(p, spot));
			if (d < least) {
				least = d;
				ring = i;
			}
		}
	});
	if (!more && at.parts.length === 1 && at.parts[0] === ring) {
		const [j, d] = nearestOf(drawnRing(f, ring).spots, screen, x, y);
		return d < DOT_NEAR ? { parts: [ring], dots: [j] } : { parts: [ring], dots: [] };
	}
	return { parts: more ? flipped(at.parts, ring) : [ring], dots: [] };
}

/** Whether a point of the screen is inside a line drawn round. */
export function inside(
	line: readonly (readonly [number, number])[],
	x: number,
	y: number,
): boolean {
	let within = false;
	for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
		const [a, b] = line[i];
		const [u, v] = line[j];
		if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) within = !within;
	}
	return within;
}

/** What a line drawn round it leaves picked: the points of the ring picked where there are any inside, else the rings or points that are. */
export function tapRound(
	f: FlowShape,
	at: Parts,
	line: readonly (readonly [number, number])[],
	screen: Screen,
	more: boolean,
): Parts {
	if (line.length < 3) return at;
	const within = (places: readonly V3[]) =>
		places.flatMap((p, i) => {
			const s = screen(p);
			return s && inside(line, s[0], s[1]) ? [i] : [];
		});
	if (f.type === "rings" && at.parts.length === 1) {
		const dots = within(drawnRing(f, at.parts[0]).spots);
		if (dots.length > 0) return { parts: at.parts, dots: more ? joined(at.dots, dots) : dots };
	}
	const parts = within(seenPlaces(f));
	return parts.length > 0 ? { parts: more ? joined(at.parts, parts) : parts, dots: [] } : at;
}

// -- as they are drawn ------------------------------------------------------------------

/** A ring as it is drawn, in the world. */
export interface DrawnRing {
	line: readonly Vec[];
	/** Its outline's points. */
	spots: readonly Vec[];
	middle: Vec;
	/** Across it, out of it, and across it the other way. */
	axes: readonly Vec[];
	/** How far its line is from its middle along the first and the last of those. */
	wide: number;
	deep: number;
}

/** What is worked out of a shape once, for as long as it is the same one. */
interface Drawn {
	rings: (DrawnRing | undefined)[];
	places?: Vec[];
	line?: Vec[];
	/** The same with no hanging between its ends. */
	taut?: Vec[];
	lines?: readonly (readonly Vec[])[];
	seen?: readonly Vec[];
	keys?: readonly number[];
	lows?: readonly Low[];
}
const drawn = new WeakMap<FlowShape, Drawn>();
const drawnOf = (f: FlowShape): Drawn => {
	let has = drawn.get(f);
	if (!has) {
		has = { rings: [] };
		drawn.set(f, has);
	}
	return has;
};

export function drawnRing(f: RingsShape, i: number): DrawnRing {
	const has = drawnOf(f);
	const was = has.rings[i];
	if (was) return was;
	const frame = frameOf(f, { of: "rings", at: [i] });
	const middle = frame?.o ?? partPlaces(f)[i];
	const axes = frame?.r ?? shapeAxes(f);
	const line = ringLine(f, i);
	const reach = (axis: V3) => Math.max(...line.map((p) => dot(sub(p, middle), axis)));
	const made: DrawnRing = {
		line,
		spots: outlineSpots(f, i),
		middle,
		axes,
		wide: reach(axes[0]),
		deep: reach(axes[2]),
	};
	has.rings[i] = made;
	return made;
}

/** The middles of the rings, or the points of the line, in the world. */
export function partPlaces(f: FlowShape): readonly Vec[] {
	const has = drawnOf(f);
	has.places ??= isLined(f)
		? f.pts.map((q) => outOf(f, q.p))
		: f.type === "rings"
			? f.rings.map((ring) => outOf(f, [ring.x, ring.y, ring.z]))
			: [];
	return has.places;
}

/** The same as they are seen: a point of a line that hangs is on the line as it hangs, and not where the hand drew it over that. */
export function seenPlaces(f: FlowShape): readonly Vec[] {
	if (f.type !== "path" || !f.s.sag || f.pts.length < 2) return partPlaces(f);
	const has = drawnOf(f);
	if (!has.seen) {
		const line = lineThrough(f);
		has.seen = f.pts.map((_, i) => line[i * LINE_STEPS]);
	}
	return has.seen;
}

/** The points of a line it is changed by: `handles.ts`'s, or `every` one of them; and those picked. */
export function shownPoints(
	f: Lined,
	every: boolean,
	picked: readonly number[],
): readonly number[] {
	const has = drawnOf(f);
	const all = f.type !== "path" || every || !!f.dabs;
	const keys = all ? f.pts.map((_, i) => i) : (has.keys ??= keyPoints(f));
	const more = picked.filter((i) => i < f.pts.length && !keys.includes(i));
	return more.length > 0 ? [...keys, ...more].sort((a, b) => a - b) : keys;
}

/** Where a stretch of a line that hangs is lowest between what holds it: at the place `at` of `lineThrough`. */
export interface Low {
	at: number;
	p: Vec;
	/** How far down it goes there for all the sag there is, studs. */
	deep: number;
	/** The places it hangs between. */
	over: readonly [number, number];
}
export function lowsOf(f: FlowShape): readonly Low[] {
	if (f.type !== "path" || f.s.sag === undefined || f.pts.length < 2) return [];
	const has = drawnOf(f);
	has.lows ??= stretches(f, tautLine(f)).map(([a, b]) => {
		const at = Math.round((a + b) / 2);
		return { at, p: lineThrough(f)[at], deep: sagsBy(f, at), over: [a, b] };
	});
	return has.lows;
}

/** From where to where each stretch of `line` hangs: between its ends and its corners. */
function stretches(f: Lined, line: readonly Vec[]): [number, number][] {
	const last = line.length - 1;
	const inner = f.pts.flatMap((q, i) => {
		const at = i * LINE_STEPS;
		return "sharp" in q && q.sharp && at > 0 && at < last ? [at] : [];
	});
	const marks = [0, ...inner, last];
	return marks.slice(1).map((b, k) => [marks[k], b]);
}
/** The least any stretch of `f` was drawn hanging: that far all of it hangs whatever its style says. */
export const drawnLeast = (f: Lined): number => Math.min(...drawnDips(f));
const drawnDips = (f: Lined): number[] =>
	f.pts.length < 2 ? [0] : stretches(f, tautLine(f)).map(([a, b]) => drawnDip(f, a, b));
/** Whether `f` was made an older way, and would be seen to be another the newest way. */
export const canUpdate = (f: Lined): boolean =>
	isMadeOld(f) && (f.type !== "path" || Math.max(...drawnDips(madeNew(f))) > 0.005);
/** The stretch of a line that hangs which the place `at` of it is in. */
const stretchAt = (f: Lined, line: readonly Vec[], at: number): [number, number] =>
	stretches(f, line).find(([, to]) => at <= to) ?? [0, line.length - 1];
/** How far it hangs there by now, of how far apart what holds it is: by its style, or as it was drawn where that is further. */
export function hangsBy(f: Lined, at: number): number {
	const by = f.type === "path" ? (f.s.sag ?? 0) : 0;
	return Math.max(by, drawnDip(f, ...stretchAt(f, tautLine(f), at)));
}
/** How far down a line that hangs goes at the place `at` of it, studs, where its sag is 1. */
export function sagsBy(f: Lined, at: number): number {
	const line = tautLine(f);
	const [a, b] = stretchAt(f, line, at);
	const far = [0];
	for (let i = a + 1; i <= b; i++)
		far.push(far[far.length - 1] + length(sub(line[i], line[i - 1])));
	const whole = far[far.length - 1] || 1;
	const t = far[Math.min(b, Math.max(a, Math.round(at))) - a] / whole;
	return 4 * t * (1 - t) * Math.max(length(sub(line[b], line[a])), isClosed(f) ? whole / 2 : 0);
}

/**
 * The lines that say where `f` is, each a run of places in the world: the
 * line through it, its rings, or the box round what it is made of.
 */
export function linesOf(f: FlowShape): readonly (readonly Vec[])[] {
	const has = drawnOf(f);
	if (has.lines) return has.lines;
	const round = (ring: readonly Vec[]) => [...ring, ring[0]];
	if (isLined(f) && f.pts.length > 1 && !isDabs(f)) has.lines = [lineThrough(f)];
	else if (f.type === "rings") has.lines = f.rings.map((_, i) => round(drawnRing(f, i).line));
	else {
		const [low, high] = [
			[1e9, 1e9, 1e9],
			[-1e9, -1e9, -1e9],
		];
		for (const { p, x, y, z, s } of shapePieces(f))
			for (let q = 0; q < 3; q++) {
				const r = (Math.abs(x[q]) * s[0] + Math.abs(y[q]) * s[1] + Math.abs(z[q]) * s[2]) / 2;
				low[q] = Math.min(low[q], p[q] - r);
				high[q] = Math.max(high[q], p[q] + r);
			}
		const at = (i: number, y: number): Vec => [
			i === 0 || i === 3 ? low[0] : high[0],
			y,
			i < 2 ? low[2] : high[2],
		];
		const four = [0, 1, 2, 3];
		has.lines =
			low[0] > high[0]
				? []
				: [
						round(four.map((i) => at(i, low[1]))),
						round(four.map((i) => at(i, high[1]))),
						...four.map((i) => [at(i, low[1]), at(i, high[1])]),
					];
	}
	return has.lines;
}

/** Places of a line drawn between two of its points. */
export const LINE_STEPS = 16;

/** The smooth line through a path's points as it is drawn: `LINE_STEPS` from each to the next. */
export function lineThrough(f: Lined): readonly Vec[] {
	const has = drawnOf(f);
	// Rings round one point, or a fall from it, have none.
	has.line ??= f.pts.length < 2 ? [...partPlaces(f)] : hung(f, tautLine(f));
	return has.line;
}

/** How far `f` hangs between the places `a` and `b` of its line as that was drawn, of how far apart they are; none where that makes no difference to how it is made. */
export function drawnDip(f: Lined, a: number, b: number): number {
	const line = tautLine(f);
	return f.type === "path" && (f.made ?? 1) > 1 ? dipOf((i, q) => line[i][q], a, b, [0, -1, 0]) : 0;
}

/** `line` hanging down between its ends and its corners, as `Line.sag` (`core/flow/along.ts`) has it. */
function hung(f: Lined, line: readonly Vec[]): Vec[] {
	const by = f.type === "path" ? (f.s.sag ?? 0) : 0;
	const out = line.map((p): Vec => [...p]);
	if (f.type !== "path" || !by) return out;
	for (const [a, b] of stretches(f, line)) {
		const sag = Math.max(0, by - drawnDip(f, a, b));
		const far = [0];
		for (let i = a + 1; i <= b; i++)
			far.push(far[far.length - 1] + length(sub(line[i], line[i - 1])));
		const long = far[far.length - 1] || 1;
		const deep = Math.max(length(sub(line[b], line[a])), isClosed(f) ? long / 2 : 0) * sag;
		for (let i = a; i <= b; i++) {
			const t = far[i - a] / long;
			out[i][1] -= 4 * t * (1 - t) * deep;
		}
	}
	return out;
}

/** The line itself, before it hangs: what a point put on it is on. */
export function tautLine(f: Lined): readonly Vec[] {
	const has = drawnOf(f);
	if (has.taut) return has.taut;
	const places = partPlaces(f);
	const loop = isClosed(f);
	const count = places.length;
	const spans = loop ? count : count - 1;
	const bend = new Bend();
	const sharp = (i: number) => "sharp" in f.pts[i] && !!f.pts[i].sharp;
	has.taut = Array.from({ length: spans * LINE_STEPS + 1 }, (_, i) => {
		const { a, b, c, d, wa, wb, wc, wd } = bend.at(count, i / (spans * LINE_STEPS), sharp, loop);
		return [0, 1, 2].map(
			(q) => places[a][q] * wa + places[b][q] * wb + places[c][q] * wc + places[d][q] * wd,
		) as Vec;
	});
	return has.taut;
}

// -- where the handles stand -------------------------------------------------------------

/** Where the handles of what is picked stand, how they are turned, and which of them mean something. */
export interface Target {
	level: Level;
	picked: Picked | null;
	at: V3;
	/** The ways it is moved along, and those it is turned about and scaled along. */
	axes: readonly V3[];
	own: readonly V3[];
	moves: readonly boolean[];
	turns: readonly boolean[];
	sizes: readonly boolean[];
	/** It stays in a plane: a ring's, for the points of its outline. */
	flat: boolean;
}

const ALL = [true, true, true];

/** `spot`: where the handles were put, in the shape's own space, for anything but the whole of it. */
export function targetOf(f: FlowShape, at: Parts, spot: V3 | null = null): Target {
	const axes = shapeAxes(f);
	const picked = pickedOf(f, at);
	const frame = picked && frameOf(f, picked);
	if (!picked || !frame)
		return {
			level: "shape",
			picked: null,
			at: shapePivot(f),
			axes,
			own: axes,
			moves: ALL,
			turns: ALL,
			sizes: ALL,
			flat: false,
		};
	const one = picked.at.length === 1;
	const base = { picked, at: spot ? outOf(f, spot) : frame.o, own: frame.r };
	if (picked.of === "outline")
		return {
			...base,
			level: "dot",
			axes: frame.r,
			moves: [true, false, true],
			turns: [false, !one, false],
			sizes: [!one, false, !one],
			flat: true,
		};
	const line = picked.of === "points";
	if (line && !spot) {
		// On the line as it is seen, where that hangs.
		const [seen, own] = [seenPlaces(f), partPlaces(f)];
		for (const i of picked.at)
			if (seen[i]) base.at = add(base.at, sub(seen[i], own[i]), 1 / picked.at.length);
	}
	return {
		...base,
		level: "part",
		axes,
		moves: ALL,
		// About the way across it a line leans, and about its own it rolls; about the third it would only bend.
		turns: line && one ? [true, false, true] : ALL,
		sizes: line ? [true, true, !one] : [true, !one, true],
		flat: false,
	};
}

// -- changes to what is picked --------------------------------------------------------------

/** Every ring or point picked, changed by `to`. */
function withParts(
	f: FlowShape,
	parts: readonly number[],
	to: { point?: (q: PathPoint) => PathPoint; ring?: (ring: Ring) => Ring },
): FlowShape {
	if (f.type === "path" && to.point) {
		const { point } = to;
		return { ...f, pts: f.pts.map((q, i) => (parts.includes(i) ? point(q) : q)) };
	}
	if (f.type === "rings" && to.ring) {
		const { ring } = to;
		return { ...f, rings: f.rings.map((one, i) => (parts.includes(i) ? ring(one) : one)) };
	}
	return f;
}

/** Whether every point, ring or outline's point picked is a sharp one. */
export function areSharp(f: FlowShape, at: Parts): boolean {
	const level = levelOf(at);
	const all = (list: readonly { sharp?: boolean }[], of: readonly number[]) =>
		of.length > 0 && of.every((i) => !!list[i]?.sharp);
	if (level === "shape") return false;
	if (f.type === "rings")
		return level === "dot"
			? all(ownOutline(f.rings[at.parts[0]].o).pts ?? [], at.dots)
			: all(f.rings, at.parts);
	return isLined(f) && all(f.pts, at.parts);
}

const sharpened = <T extends { sharp?: boolean }>(one: T, on: boolean): T => {
	const { sharp: _, ...rest } = one;
	return (on ? { ...rest, sharp: true } : rest) as T;
};

/** What is picked made sharp, or smooth. */
export function makeSharp(f: FlowShape, at: Parts, on: boolean): FlowShape {
	if (levelOf(at) !== "dot")
		return withParts(f, at.parts, {
			point: (q) => sharpened(q, on),
			ring: (ring) => sharpened(ring, on),
		});
	return withOutline(f, at.parts, (o) => ({
		...ownOutline(o),
		pts: ownOutline(o).pts?.map((q, i) => (at.dots.includes(i) ? sharpened(q, on) : q)),
	}));
}

/** The outline of each ring in `parts` changed by `to`. */
export const withOutline = (
	f: FlowShape,
	parts: readonly number[],
	to: (o: Outline) => Outline,
): FlowShape =>
	withParts(f, parts, { ring: (ring) => ({ ...ring, o: to(ring.o ?? { kind: "round" }) }) });

/** Another ready-made outline in place of `o`, as it is turned, or its own points to move about. */
export const outlineAs = (o: Outline, kind: OutlineKind): Outline =>
	kind === "own" ? ownOutline(o) : { ...o, kind, pts: undefined, front: undefined };

/** Why what is picked cannot all go, or the shape without it; null where the whole shape is what is picked. */
export function withoutPicked(f: FlowShape, at: Parts): FlowShape | string | null {
	const level = levelOf(at);
	if (level === "shape") return null;
	const kept = <T>(list: readonly T[], gone: readonly number[]) =>
		list.filter((_, i) => !gone.includes(i));
	if (level === "dot" && f.type === "rings") {
		const o = ownOutline(f.rings[at.parts[0]].o);
		const pts = kept(o.pts ?? [], at.dots);
		if (pts.length < 3) return "An outline needs three points.";
		// Which of its points is its front moves down past those that went before it.
		const front =
			o.front === undefined
				? {}
				: {
						front:
							Math.max(0, o.front - at.dots.filter((i) => i < (o.front ?? 0)).length) % pts.length,
					};
		return withOutline(f, at.parts, () => ({ ...o, pts, ...front }));
	}
	if (f.type === "rings") {
		const rings = kept(f.rings, at.parts);
		return rings.length < 2 ? "Rings need two at least." : { ...f, rings };
	}
	if (f.type !== "path") return null;
	const pts = kept(f.pts, at.parts);
	const least = isClosed(f) ? 3 : 2;
	if (pts.length < least)
		return least === 3 ? "A loop needs three points." : "A line needs two points.";
	return { ...f, pts };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The number `key` between two that may leave it out, or nothing where both do. */
function mixed<K extends string>(
	a: { [P in K]?: number },
	b: { [P in K]?: number },
	key: K,
	otherwise: number,
	k: number,
): { [P in K]?: number } {
	if (a[key] === undefined && b[key] === undefined) return {};
	return { [key]: mix(a[key] ?? otherwise, b[key] ?? otherwise, k) } as { [P in K]?: number };
}

/** `f` with a point more on its line, at the place `at` of `lineThrough`, and which it is. */
export function pointAdded(f: Lined, at: number): { shape: FlowShape; part: number } {
	if (f.type !== "path") return { shape: f, part: 0 };
	const n = f.pts.length;
	const i = Math.min(Math.floor(at / LINE_STEPS), isClosed(f) ? n - 1 : n - 2);
	const k = at / LINE_STEPS - i;
	const [a, b] = [f.pts[i], f.pts[(i + 1) % n]];
	const point: PathPoint = {
		p: into(f, placeOn(tautLine(f), at)),
		...mixed(a, b, "w", 1, k),
		...mixed(a, b, "t", 0, k),
		...mixed(a, b, "roll", 0, k),
		...mixed(a, b, "lean", 0, k),
		...mixed(a, b, "thick", 1, k),
		...(a.n && b.n ? { n: unit(add(scaled(a.n, 1 - k), b.n, k)) } : {}),
	};
	return {
		shape: { ...f, pts: [...f.pts.slice(0, i + 1), point, ...f.pts.slice(i + 1)] },
		part: i + 1,
	};
}

/** The place `at` of a line's own, between two of them too. */
function placeOn(line: readonly Vec[], at: number): Vec {
	const i = Math.min(Math.floor(at), line.length - 1);
	return i === at ? line[i] : add(scaled(line[i], 1 - at + i), line[i + 1], at - i);
}

/** `f` with a ring more, half way between the two furthest apart; and which it is. */
export function ringAdded(f: RingsShape): { shape: RingsShape; part: number } {
	const rings = [...f.rings].sort((a, b) => b.y - a.y);
	let at = 1;
	for (let i = 2; i < rings.length; i++)
		if (rings[i - 1].y - rings[i].y > rings[at - 1].y - rings[at].y) at = i;
	const [a, b] = [rings[at - 1], rings[at]];
	const half = (key: "x" | "y" | "z" | "rx" | "rz") => (a[key] + b[key]) / 2;
	const tilt = [0, 1].map((i) => ((a.tilt?.[i] ?? 0) + (b.tilt?.[i] ?? 0)) / 2) as [number, number];
	rings.splice(at, 0, {
		x: half("x"),
		y: half("y"),
		z: half("z"),
		rx: half("rx"),
		rz: half("rz"),
		...mixed(a, b, "turn", 0, 0.5),
		...(a.tilt || b.tilt ? { tilt } : {}),
		...(b.o ? { o: b.o } : {}),
	});
	return { shape: { ...f, rings }, part: at };
}

/** `f` with a point more on the outline of its ring `i`, `u` of the way round, and which it is. */
export function dotAdded(f: RingsShape, i: number, u: number): { shape: FlowShape; dot: number } {
	let dot_ = 0;
	const shape = withOutline(f, [i], (o) => {
		const own = ownOutline(o);
		const pts = own.pts ?? [];
		const spot = [0, 0];
		outlineAt(pts, u, spot);
		const at = Math.floor(u * pts.length) % pts.length;
		dot_ = at + 1;
		const sharp = !!pts[at].sharp && !!pts[(at + 1) % pts.length].sharp;
		const { front } = own;
		return {
			...own,
			pts: [
				...pts.slice(0, dot_),
				{ x: spot[0], z: spot[1], ...(sharp ? { sharp } : {}) },
				...pts.slice(dot_),
			],
			...(front !== undefined && front > at ? { front: front + 1 } : {}),
		};
	});
	return { shape, dot: dot_ };
}

// -- numbers ---------------------------------------------------------------------------------

/** One number of what is picked: read from it, and typed. */
export interface PickedNumber {
	label: string;
	/** How much one more is: half a stud, or five of a degree or a hundredth. */
	unit: "" | "%" | "°";
	value: number;
	/** The shape with `v` for it. */
	set: (v: number) => FlowShape;
}

/** The numbers there are for what is picked: its place, and of a point or a ring its width, its turn and its tilt. */
export function numbersOf(f: FlowShape, at: Parts): PickedNumber[] {
	const target = targetOf(f, at);
	const { level, picked } = target;
	const place = (move: (by: Vec) => FlowShape): PickedNumber[] =>
		(["X", "Y", "Z"] as const).map((label, i) => ({
			label,
			unit: "" as const,
			value: target.at[i],
			set: (v) => {
				const by: Vec = [0, 0, 0];
				by[i] = v - target.at[i];
				return move(by);
			},
		}));
	if (!picked || level === "shape") return place((by) => moveShape(f, by));
	if (level === "dot" && f.type === "rings") {
		const { middle, axes } = drawnRing(f, at.parts[0]);
		return (
			[
				["Across", 0],
				["Deep", 2],
			] as const
		).map(([label, a]) => {
			const value = dot(sub(target.at, middle), axes[a]);
			return {
				label,
				unit: "" as const,
				value,
				set: (v: number) => movePicked(f, picked, scaled(axes[a], v - value)),
			};
		});
	}
	const all = place((by) => movePicked(f, picked, by));
	const [first] = at.parts;
	if (f.type === "path") {
		const q = f.pts[first];
		const put = (
			label: string,
			unit_: "%" | "°",
			value: number,
			to: (v: number) => Partial<PathPoint>,
		) =>
			all.push({
				label,
				unit: unit_,
				value,
				// Set by hand, it no longer goes by what the pen said there.
				set: (v) =>
					withParts(f, at.parts, { point: ({ pen: _, ...one }) => ({ ...one, ...to(v) }) }),
			});
		put("Width", "%", (q.w ?? 1) * 100, (v) => ({ w: between(v / 100, 0.01, 10) }));
		put("Thickness", "%", (q.thick ?? 1) * 100, (v) => ({ thick: between(v / 100, 0.05, 20) }));
		put("Turn", "°", q.roll ?? 0, (v) => ({ roll: between(v, -3600, 3600) }));
		put("Tilt", "°", q.lean ?? 0, (v) => ({ lean: between(v, -80, 80) }));
	}
	if (f.type === "rings") {
		const ring = f.rings[first];
		const put = (
			label: string,
			unit_: "" | "°",
			value: number,
			to: (v: number, was: Ring) => Partial<Ring>,
		) =>
			all.push({
				label,
				unit: unit_,
				value,
				set: (v) => withParts(f, at.parts, { ring: (one) => ({ ...one, ...to(v, one) }) }),
			});
		put("Width", "", ring.rx * 2, (v) => ({ rx: between(v / 2, 0.01, 1000) }));
		put("Depth", "", ring.rz * 2, (v) => ({ rz: between(v / 2, 0.01, 1000) }));
		put("Turn", "°", ring.turn ?? 0, (turn) => ({ turn }));
		put("Tilt X", "°", ring.tilt?.[0] ?? 0, (v, was) => ({
			tilt: [between(v, -80, 80), was.tilt?.[1] ?? 0],
		}));
		put("Tilt Z", "°", ring.tilt?.[1] ?? 0, (v, was) => ({
			tilt: [was.tilt?.[0] ?? 0, between(v, -80, 80)],
		}));
	}
	return all;
}

/** What is picked, in words: "Ring 2 of 4". */
export function partsSaid(f: FlowShape, at: Parts, whole: string): string {
	const { parts, dots } = at;
	const level = levelOf(at);
	if (level === "shape") return whole;
	if (level === "dot")
		return dots.length > 1
			? `${dots.length} points of ring ${parts[0] + 1}`
			: `Point ${dots[0] + 1} of ring ${parts[0] + 1}`;
	const [one, many] = f.type === "rings" ? ["Ring", "rings"] : ["Point", "points"];
	return parts.length > 1 ? `${parts.length} ${many}` : `${one} ${parts[0] + 1} of ${partCount(f)}`;
}
