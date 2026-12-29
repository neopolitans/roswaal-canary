/**
 * A brush along a line already sketched. With a line's brush in hand, a
 * sketched line that a pen comes near lights up, with what the brush would
 * make of it; a tap makes that. Its details, the flags or the lanterns drawn
 * under a string, light with it and are used with it (`details.ts`).
 *
 * How a tap is told from one that sets a point: **by the light**. Where a line
 * is lit a tap follows it, and anywhere else it is what it always was. While
 * points are being set nothing lights. A drag is always the hand's own line,
 * even one that begins on a lit line.
 *
 * What was made along a line is known by where it is (`isAlong`), so it is
 * found again after Done and after a reload, and another brush takes its
 * place. That a line is used is the sketch's own (`SketchLine.used`), and goes
 * with the step that made the shape: one Undo takes back both.
 *
 * Thousands of lines are gone through while a pen hovers: each by the ball
 * round it first, and only what is under the pen by its points.
 */

import { onPlaceSteps, partsMadeBy, stepsMadeBy } from "../../../../app/placeHistory.js";
import { stepTime } from "../../../../app/stepOrder.js";
import {
	alongSketch,
	isAlong,
	pointsOf,
	type Upon,
	withCount,
} from "../../../../core/flow/alongSketch.js";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import type { FlowShape, PathShape, Vec } from "../../../../core/flow/recipe.js";
import { tidyShape } from "../../../../core/flow/transform.js";
import { boxOf, hangingFrom, mainsIn } from "../../../../core/sketches/details.js";
import { POINT } from "../../../../core/sketches/line.js";
import { type Sketch, type SketchLine, shownLines } from "../../../../core/sketches/sketch.js";
import type { SketchBook } from "../sketches/book.js";
import { afterUse } from "../sketches/used.js";
import { hangsDown } from "./air.js";
import { isLine } from "./brushHand.js";
import type { LineEnd } from "./lineEnds.js";
import type { Sculpture } from "./sculpture.js";
import { cross, dot, sub, unit, type V3 } from "./strokes.js";
import { type Points, setUses, usesOf, usesOfAll } from "./usedBy.js";

/** How near counts, in pixels: for a pen or a mouse, and for a finger, which hides what it is on. */
const NEAR = { pen: 15, finger: 26 };
/** How much further off a detail counts as being than its line is, in pixels. */
const DETAIL = 5;
/** So many of the lines under the pen are asked whether they are seen, the nearest first. */
const ASKED = 6;

/** What there is along a line already: one of the shapes in hand, or a line in the place. */
export type Had = { f: PathShape; end?: LineEnd };
/** A sketched line that a tap follows. */
export interface Lit {
	line: SketchLine;
	details: readonly SketchLine[];
	/** Where the pen is on it. */
	near: Vec;
	had: Had | null;
	/** What the brush in hand makes of it. */
	shape: PathShape;
}

export interface FollowHost {
	book(): SketchBook | null;
	eye(): V3;
	ray(x: number, y: number): readonly number[];
	/** Where a place is on the page; null behind the camera or off the view. */
	page(p: V3): readonly [number, number] | null;
	/** Something stands before it. */
	isHidden(p: V3): boolean;
	/** What it lies on, seen from `eye`: the way out of that; null in the air. */
	upon(eye: V3, p: Vec): Vec | null;
	brush(): { brush: AnyBrush; width: number; thick: number };
	/** A brush for the air hangs from things, unless lines are to lie on them. */
	hangs(): boolean;
	shapes(): readonly FlowShape[];
	/** The lines of the place that a brush made. */
	placed(): Iterable<LineEnd>;
}

interface Own {
	line: SketchLine;
	/** The line it is a detail of, or itself. */
	main: SketchLine;
}
/** All the writing in sight there. */
const written = new WeakMap<Sketch, readonly Own[]>();
const notesIn = (sketch: Sketch): readonly Own[] => {
	let own = written.get(sketch);
	if (!own) {
		own = sketch.pages.flatMap(({ paper, hidden, layers }) =>
			paper || hidden
				? []
				: layers.flatMap(({ lines, hidden: unseen }) =>
						unseen
							? []
							: shownLines(lines).flatMap((line) => (line.note ? [{ line, main: line }] : [])),
					),
		);
		written.set(sketch, own);
	}
	return own;
};
const lists = new WeakMap<Sketch, readonly Own[]>();
/** The lines of a sketch that may be followed: in the place itself, on layers that are seen and not locked, and no writing. */
export function followable(sketch: Sketch): readonly Own[] {
	let own = lists.get(sketch);
	if (!own) {
		own = sketch.pages.flatMap(({ paper, hidden, layers }) =>
			paper || hidden
				? []
				: layers.flatMap(({ lines: all, hidden: unseen, locked }) => {
						if (unseen || locked) return [];
						const lines = shownLines(all);
						const mains = mainsIn(lines);
						return lines.flatMap((line) =>
							line.note || !line.lies || (line.kind !== "pencil" && line.kind !== "ink")
								? []
								: [{ line, main: mains.get(line) ?? line }],
						);
					}),
		);
		lists.set(sketch, own);
	}
	return own;
}

const FOLLOW = "roswaal.shapes.followSketch";
const kept = (): boolean => {
	try {
		return localStorage.getItem(FOLLOW) !== "false";
	} catch {
		return true;
	}
};

export class SketchFollow {
	/** The line that a tap follows now. */
	lit: Lit | null = null;
	/** Taps follow sketched lines at all. */
	on = kept();
	private key = "";
	private byKey = false;
	private readonly since = stepTime();

	constructor(
		private readonly host: FollowHost,
		private readonly sculpture: Sculpture,
	) {
		sculpture.wentTo = (was, now) => {
			const book = host.book();
			const there = usesOfAll(now);
			book?.use(without(usesOfAll(was), there), false);
			book?.use(there, true);
		};
	}

	set(on: boolean): void {
		this.on = on;
		this.clear();
		try {
			localStorage.setItem(FOLLOW, String(on));
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
	}

	/** What the brush in hand would make, where a line is lit and that is not there yet: faint, to be seen through. */
	get preview(): PathShape | null {
		return this.lit && this.pale(this.lit.shape);
	}
	private faint: { of: PathShape; pale: PathShape } | null = null;
	private pale(of: PathShape): PathShape {
		if (this.faint?.of !== of)
			this.faint = { of, pale: { ...of, s: { ...of.s, transparency: 0.55 } } };
		return this.faint.pale;
	}

	/** Nothing is lit. Answers whether something was. */
	clear(): boolean {
		const was = this.lit !== null;
		this.lit = null;
		this.key = "";
		this.byKey = false;
		return was;
	}

	/** The pointer is there, or nowhere: answers whether another line is lit than was. */
	look(aim: { x: number; y: number } | null, finger = false): boolean {
		// One that was lit by a key stays until a pointer comes, or another is asked for.
		if (!aim) return this.byKey ? false : this.clear();
		const key = this.keyAt(aim, finger);
		if (key === this.key) return false;
		const was = this.lit;
		this.lit = this.at(aim.x, aim.y, finger);
		this.key = key;
		this.byKey = false;
		return (
			was?.line !== this.lit?.line || was?.shape !== this.lit?.shape || was?.near !== this.lit?.near
		);
	}
	private readonly ids = new WeakMap<object, number>();
	private last = 0;
	private idOf(one: object): number {
		let id = this.ids.get(one);
		if (id === undefined) {
			id = ++this.last;
			this.ids.set(one, id);
		}
		return id;
	}
	private keyAt({ x, y }: { x: number; y: number }, finger: boolean): string {
		const { host } = this;
		const { brush, width, thick } = host.brush();
		const sketch = host.book()?.sketch;
		return [x, y, finger, ...host.eye(), ...host.ray(x, y), width, thick, afterUse()]
			.concat([brush, sketch ?? this, host.shapes()].map((one) => this.idOf(one)))
			.join();
	}

	/** The line that a tap there would follow; null where it would do what it always does. */
	at(x: number, y: number, finger = false): Lit | null {
		const { host } = this;
		const book = host.book();
		if (!this.on || !book || book.hidden || !isLine(host.brush().brush)) return null;
		const own = followable(book.sketch);
		for (const { own: one, p } of this.under(own, x, y, finger).slice(0, ASKED)) {
			const lit = !host.isHidden(p) && (this.offer(one.main, own, p) ?? this.alone(one, p));
			if (lit) return lit;
		}
		return null;
	}

	/** A tap there is on a note, which a brush does not follow, by somebody who may think it does. */
	isNoteAt(x: number, y: number, finger = false): boolean {
		const { host } = this;
		const book = host.book();
		if (!this.on || !book || book.hidden || !isLine(host.brush().brush)) return false;
		return this.under(notesIn(book.sketch), x, y, finger).some(({ p }) => !host.isHidden(p));
	}

	/** Of those lines the ones under the pointer, the nearest first. */
	private under(own: readonly Own[], x: number, y: number, finger: boolean) {
		const near: { far: number; own: Own; p: Vec }[] = [];
		if (own.length === 0) return near;
		const { host } = this;
		const reach = finger ? NEAR.finger : NEAR.pen;
		const eye = host.eye();
		// The page about the pointer, as places are seen from the eye: across, and down.
		const to = unit(host.ray(x, y) as unknown as V3);
		const beside = unit(host.ray(x + 8, y) as unknown as V3);
		const off = sub(beside, to);
		const pixel = Math.hypot(...off) / 8;
		if (!(pixel > 0)) return near;
		const across = unit(
			sub(off, [to[0] * dot(off, to), to[1] * dot(off, to), to[2] * dot(off, to)]),
		);
		const down = cross(to, across);
		for (const one of own) {
			const { points, wide } = one.line;
			const { low, high, size } = boxOf(one.line);
			const c = [0, 1, 2].map((k) => (low[k] + high[k]) / 2 - eye[k]) as Vec;
			const deep = dot(c, to);
			const ball = size / 2 + wide;
			if (deep < -ball) continue;
			if (deep > ball * 1.5) {
				const far = Math.hypot(dot(c, across), dot(c, down));
				if (far - ball > (reach + 1) * pixel * (deep + ball)) continue;
			}
			const most = reach - (one.main === one.line ? 0 : DETAIL);
			const found = nearest(points, eye, [to, across, down], pixel, most);
			if (found)
				near.push({ ...found, far: found.far + (one.main === one.line ? 0 : DETAIL), own: one });
		}
		return near.sort((a, b) => a.far - b.far);
	}

	/** `line` with all its details, where a tap has something to do for it. */
	private offer(line: SketchLine, own: readonly Own[], near: Vec): Lit | null {
		const had = this.along(line);
		// Out of sight there is nothing to come near.
		if (line.used && !had && afterUse() === "goes") return null;
		const details = own.flatMap((one) => (one.main === line && one.line !== line ? one.line : []));
		const shape = this.make(line, details);
		if (!shape || (had && isSame(had.f, shape))) return null;
		return { line, details, near, had, shape };
	}
	/** A detail by itself, once there is nothing more to do for its line: a guess is never the last word. */
	private alone({ line, main }: Own, near: Vec): Lit | null {
		return line === main || (line.used && afterUse() === "goes")
			? null
			: this.offer(line, [], near);
	}

	/** Whether `f` is along a sketched line. */
	isAlong(f: PathShape): boolean {
		return this.sketched().some(({ line }) => isAlong(f, line));
	}
	private along(line: SketchLine): Had | null {
		for (const f of this.host.shapes())
			if (f.type === "path" && f.brush && isAlong(f, line)) return { f };
		for (const end of this.host.placed()) if (isAlong(end.f, line)) return { f: end.f, end };
		return null;
	}

	private made = new WeakMap<Float64Array, { key: string; shape: PathShape | null }>();
	/** What the brush in hand makes of `line`: worked out once, until that is another. */
	private make(line: SketchLine, details: readonly SketchLine[]): PathShape | null {
		const { host } = this;
		const { brush, width, thick } = host.brush();
		if (!isLine(brush)) return null;
		const hangs = host.hangs();
		const key = `${this.idOf(brush)},${width},${thick},${hangs},${details.length}`;
		const known = this.made.get(line.points);
		if (known?.key === key) return known.shape;
		const eye = line.lies?.eye ?? host.eye();
		const upon: Upon | undefined =
			!hangs && this.isUpon(line, eye)
				? (p) => host.upon(eye, p) ?? line.lies?.out ?? null
				: undefined;
		const made = alongSketch(brush, line, {
			width,
			thick,
			level: hangs && hangsDown(brush.s),
			upon,
		});
		// A lantern for each ring that was drawn.
		const counted = made && withCount(made, hangingFrom(line, details));
		const shape = counted && (tidyShape(counted) as PathShape);
		this.made.set(line.points, { key, shape });
		return shape;
	}
	/** Whether it was drawn on something: most of a few places along it are. */
	private isUpon(line: SketchLine, eye: V3): boolean {
		const points = pointsOf(line);
		const some = [0.05, 0.3, 0.5, 0.7, 0.95].map(
			(k) => points[Math.round(k * (points.length - 1))],
		);
		return some.filter((p) => this.host.upon(eye, p)).length >= 4;
	}

	/** `lit`, and every other line drawn as one thing with it that nothing was made along yet. */
	all(lit: Lit): Lit[] {
		const own = this.sketched();
		const group = lit.line.lies?.group;
		const others = own.flatMap(({ line, main }) => {
			if (line !== main || line === lit.line || line.used || line.lies?.group !== group) return [];
			const one = this.offer(line, own, pointsOf(line)[0]);
			return one && !one.had ? [one] : [];
		});
		return [lit, ...others];
	}
	private sketched(): readonly Own[] {
		const book = this.host.book();
		return book && !book.hidden ? followable(book.sketch) : [];
	}

	/** The next line in view that nothing was made along, from the left, lit by a key. Answers which it is, of how many; null for none. */
	next(): { nth: number; of: number } | null {
		const { host } = this;
		const own = this.sketched();
		if (!this.on || own.length === 0 || !isLine(host.brush().brush)) return null;
		const seen = own.flatMap(({ line, main }) => {
			if (line !== main || line.used) return [];
			const points = pointsOf(line);
			const p = points[points.length >> 1];
			const at = host.page(p);
			return at && !host.isHidden(p) ? [{ line, p, x: at[0] }] : [];
		});
		seen.sort((a, b) => a.x - b.x);
		const from = seen.findIndex(({ line }) => line === this.lit?.line);
		for (let i = 1; i <= seen.length; i++) {
			const nth = (from + i) % seen.length;
			const lit = this.offer(seen[nth].line, own, seen[nth].p);
			if (!lit) continue;
			this.lit = lit;
			this.byKey = true;
			this.key = "";
			return { nth: nth + 1, of: seen.length };
		}
		return null;
	}
	/** The line lit by a key, for Enter to follow. */
	get keyed(): Lit | null {
		return this.byKey ? this.lit : null;
	}

	// -- what goes with what was made ----------------------------------------------------------

	/** `f` was made along `lit`: the sketch there is used for as long as it stands, and an Undo takes back both. */
	used(f: FlowShape, { line, details }: Lit): void {
		const points = new Set([line, ...details].map((one) => one.points));
		setUses(f, points);
		this.host.book()?.use(points, true);
	}

	/** `shapes` were put in the place as `id`: from then on the sketch goes with that step of the place, wherever it is undone. */
	put(id: string, shapes: readonly FlowShape[]): void {
		const book = this.host.book();
		if (!book || !shapes.some(usesOf)) return;
		hear();
		puts.set(id, { book, shapes, sculpture: this.sculpture, there: shapes.length });
	}

	/** When the sketch's own step was done, or undone, that `which` would take; -1 for one from before this visit, or none. */
	steppedAt(which: "undo" | "redo"): number {
		const at = this.host.book()?.steppedAt(which) ?? -1;
		return at >= this.since ? at : -1;
	}
}

const without = (all: Points, some: Points): Set<Float64Array> =>
	new Set([...all].filter((one) => !some.has(one)));

/** What was put in the place along sketched lines, by the step that did it, and how many of its shapes stand there: they are undone one by one, the last first. */
const puts = new Map<
	string,
	{ book: SketchBook; shapes: readonly FlowShape[]; sculpture: Sculpture; there: number }
>();
let hears = false;
function hear(): void {
	if (hears) return;
	hears = true;
	onPlaceSteps(() => {
		for (const [id, one] of puts) {
			const { sculpture, book, shapes } = one;
			const now = stepsMadeBy(id);
			if (!now) continue;
			const there = partsMadeBy(id)?.there ?? (now === "undo" ? shapes.length : 0);
			if (there === one.there) continue;
			one.there = there;
			// Taken back in Sculpt: the shapes are in hand, and what is done to them says the rest.
			if (sculpture.placed !== id && sculpture.puts.has(id)) continue;
			const stand = usesOfAll(shapes.slice(0, there));
			book.use(without(usesOfAll(shapes), stand), false);
			book.use(stand, true);
		}
	});
}

/** Whether what is there is what would be made: the same brush, as it is now. */
const isSame = (a: PathShape, b: PathShape): boolean =>
	a.brush === b.brush && JSON.stringify({ ...a.s, lie: 0 }) === JSON.stringify({ ...b.s, lie: 0 });

/** The place of a line nearest to the middle of the page about the pointer, and how many pixels off that is; null for none within `most`. */
function nearest(
	points: Float64Array,
	eye: V3,
	[to, across, down]: readonly [V3, V3, V3],
	pixel: number,
	most: number,
): { far: number; p: Vec } | null {
	let best = most;
	let p: Vec | null = null;
	let was: { x: number; y: number; i: number } | null = null;
	for (let i = 0; i < points.length; i += POINT) {
		const d: Vec = [points[i] - eye[0], points[i + 1] - eye[1], points[i + 2] - eye[2]];
		const deep = dot(d, to);
		if (deep < 0.05) {
			was = null;
			continue;
		}
		const x = dot(d, across) / deep / pixel;
		const y = dot(d, down) / deep / pixel;
		const from = was ?? { x, y, i };
		const [u, v] = [x - from.x, y - from.y];
		const long = u * u + v * v;
		const t = long > 0 ? Math.min(1, Math.max(0, -(from.x * u + from.y * v) / long)) : 0;
		const far = Math.hypot(from.x + u * t, from.y + v * t);
		if (far < best) {
			best = far;
			p = [0, 1, 2].map(
				(k) => points[from.i + k] + (points[i + k] - points[from.i + k]) * t,
			) as Vec;
		}
		was = { x, y, i };
	}
	return p && { far: best, p };
}
