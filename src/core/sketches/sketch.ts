/**
 * Sketches: lines drawn in a place's own space, to say what words and parts
 * are too slow for. They are kept with the project (`sketchFile.ts`) and are
 * never part of the place: not in its file, and never in a game.
 *
 * Nothing in one is changed once it is made. A change makes a sketch that
 * shares all it did not touch, so a step to undo is no more than the one
 * before it, kept.
 */

import type { Vec } from "../flow/recipe.js";
import { JOINT, jointsOf, POINT } from "./line.js";

/** What draws a line. Their order is what the shaders know them by. */
export type LineKind = "pencil" | "ink" | "highlight" | "wash";
export const LINE_KINDS: readonly LineKind[] = ["pencil", "ink", "highlight", "wash"];
/** Fine enough to begin and end other lines on; the others are laid over things. */
export const isFine = (kind: LineKind): boolean => kind === "pencil" || kind === "ink";

export interface SketchLine {
	kind: LineKind;
	/** "#rrggbb". */
	colour: string;
	/** Studs across, at a middling press. */
	wide: number;
	/** How much of it shows, 0 to 1. */
	strong: number;
	/** Its points, `POINT` numbers each: see `line.ts`. */
	points: Float64Array;
	/** One drawn in the place's own space: the way out of the flat it lies on, where it was drawn from, and the lines it belongs with, by their number (`planes.ts`). */
	lies?: { out: Vec; eye: Vec; group: number };
	/** Writing: it shows whole, whatever of the place is before it. */
	note?: boolean;
	/** Something was made along it, or along the line it is a detail of: it has done its work, and may stand back. */
	used?: true;
	/** The camera it was drawn from, to go back there. */
	view?: DrawnFrom;
	/** What the note or the drawing it is of was called: all its lines at the time have it. */
	name?: string;
	/** Not shown, though its layer is. */
	hidden?: true;
}

/** A camera a line was drawn from: where it was, its turn round the world's up and its tilt in degrees, how far off what it turns about was, and how much it saw from top to bottom, in degrees. */
export interface DrawnFrom {
	readonly eye: Vec;
	readonly yaw: number;
	readonly pitch: number;
	readonly dist: number;
	readonly fov: number;
}

export interface SketchLayer {
	/** Its own while the page is open, and not kept. */
	id: number;
	name: string;
	/** How much of it shows, 0 to 1. */
	strong: number;
	hidden: boolean;
	/** Nothing is drawn on it or taken from it. */
	locked: boolean;
	lines: readonly SketchLine[];
}

/** A flat sheet standing in the place. */
export interface Paper {
	/** Its middle, and its ways: to the right on it, and up it. */
	at: Vec;
	right: Vec;
	up: Vec;
	/** Studs across and up. */
	size: readonly [number, number];
	/** How solid it is, 0 to 1. */
	solid: number;
}

/** One paper with what is drawn on it; or, with no paper, the lines that lie in the place itself. */
export interface SketchPage {
	/** Its own while the page is open, and not kept. */
	id: number;
	name: string;
	hidden: boolean;
	paper: Paper | null;
	layers: readonly SketchLayer[];
}

export interface Sketch {
	pages: readonly SketchPage[];
}

const seen = new WeakMap<readonly SketchLine[], readonly SketchLine[]>();
/** Those of `lines` that are shown: the same list where all are. */
export function shownLines(lines: readonly SketchLine[]): readonly SketchLine[] {
	let shown = seen.get(lines);
	if (!shown) {
		shown = lines.some(({ hidden }) => hidden) ? lines.filter(({ hidden }) => !hidden) : lines;
		seen.set(lines, shown);
	}
	return shown;
}

/** How much of a used line shows as it stands back. */
export const FADED = 0.22;

export const EMPTY_SKETCH: Sketch = { pages: [] };

/** The most there may be of each: past it a line is not added, and a file is not read. */
export const SKETCH_MOST = { pages: 64, layers: 64, lines: 20_000, points: 8000 };

let ids = 0;
export const pageId = (): number => ++ids;
/** The ids made from here on are of a range of their own: for a second hand on another device, whose pages and layers join those of the first. */
export function ownIds(): void {
	ids = (1 + Math.floor(Math.random() * 2 ** 26)) * 2 ** 24;
}

export const newLayer = (lines: readonly SketchLine[] = []): SketchLayer => ({
	id: pageId(),
	name: "Lines",
	strong: 1,
	hidden: false,
	locked: false,
	lines,
});

/** The way out of a paper, to whoever reads it. */
export const outOf = ({ right: r, up: u }: Paper): Vec => [
	r[1] * u[2] - r[2] * u[1],
	r[2] * u[0] - r[0] * u[2],
	r[0] * u[1] - r[1] * u[0],
];

/** Where a place on a paper is in the world. */
export const onPaper = ({ at, right, up }: Paper, x: number, y: number): Vec => [
	at[0] + right[0] * x + up[0] * y,
	at[1] + right[1] * x + up[1] * y,
	at[2] + right[2] * x + up[2] * y,
];

export const lineCount = (sketch: Sketch): number =>
	sketch.pages.reduce((n, { layers }) => n + layers.reduce((m, l) => m + l.lines.length, 0), 0);

export const withPage = (sketch: Sketch, page: SketchPage): Sketch => ({
	pages: [...sketch.pages, page],
});
export const withoutPage = (sketch: Sketch, id: number): Sketch => ({
	pages: sketch.pages.filter((page) => page.id !== id),
});
export const changedPage = (
	sketch: Sketch,
	id: number,
	change: (page: SketchPage) => SketchPage,
): Sketch => ({ pages: sketch.pages.map((page) => (page.id === id ? change(page) : page)) });

/** The lines of `a` that are not in `b`, each with the page it is on. */
export function linesGone(a: Sketch, b: Sketch): { page: SketchPage; line: SketchLine }[] {
	const still = new Set<SketchLine>();
	for (const { layers } of b.pages)
		for (const { lines } of layers) for (const line of lines) still.add(line);
	return a.pages.flatMap((page) =>
		page.layers.flatMap(({ lines }) =>
			lines.filter((line) => !still.has(line)).map((line) => ({ page, line })),
		),
	);
}

/** How fine a line's places are kept, studs: far finer than it is wide. */
export const stepOf = (wide: number): number => Number((wide / 50).toPrecision(2));
/** And its first place; and its press and lean, as shares of 1. */
export const FIRST_STEP = 1e4;
export const PRESS_STEP = 100;
/** And the way out of its flat, and where it was drawn from. */
const OUT_STEP = 1e6;
const EYE_STEP = 1e3;
/** And of the camera it is gone back to: its places, and its angles in degrees. */
const VIEW_STEP = { place: 1e4, turn: 1e5 };

/**
 * The line as it is kept: its points on the grid the file has, so that what is
 * drawn now is what is drawn when it is read again.
 */
export function keptLine(line: SketchLine): SketchLine {
	const wide = Number(line.wide.toPrecision(4));
	const step = stepOf(wide);
	const { points: from } = line;
	const points = new Float64Array(from.length);
	const first = [0, 1, 2].map((k) => Math.round(from[k] * FIRST_STEP) / FIRST_STEP);
	for (let i = 0; i < from.length; i++) {
		const k = i % POINT;
		points[i] =
			k < 3
				? first[k] + Math.round((from[i] - first[k]) / step) * step
				: Math.round(Math.min(1, Math.max(0, from[i])) * PRESS_STEP) / PRESS_STEP;
	}
	const { lies, view } = line;
	const one = (x: number, to: number) => Math.round(x * to) / to || 0;
	const near = (v: Vec, to: number) => v.map((x) => one(x, to)) as Vec;
	return {
		...line,
		wide,
		strong: Number(line.strong.toFixed(2)),
		points,
		...(lies
			? { lies: { ...lies, out: near(lies.out, OUT_STEP), eye: near(lies.eye, EYE_STEP) } }
			: {}),
		...(view
			? {
					view: {
						eye: near(view.eye, VIEW_STEP.place),
						yaw: one(view.yaw, VIEW_STEP.turn),
						pitch: one(view.pitch, VIEW_STEP.turn),
						dist: one(view.dist, VIEW_STEP.place),
						fov: one(view.fov, VIEW_STEP.turn),
					},
				}
			: {}),
	};
}

const joints = new WeakMap<SketchLine, Float32Array>();
/** The joints it is drawn by, worked out once. */
export function lineJoints(line: SketchLine): Float32Array {
	let made = joints.get(line);
	if (!made) {
		made = jointsOf(line.points, line.wide, line.kind);
		joints.set(line, made);
	}
	return made;
}

/** The least and the most of the places of `joints`, and half of the thickest: seven numbers. */
export function boxOf(joints: Float32Array): Float32Array {
	const box = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]);
	for (let i = 0; i < joints.length; i += JOINT) {
		for (let a = 0; a < 3; a++) {
			const v = joints[i + a];
			if (v < box[a]) box[a] = v;
			if (v > box[a + 3]) box[a + 3] = v;
		}
		if (joints[i + 3] > box[6]) box[6] = joints[i + 3];
	}
	return box;
}
const boxes = new WeakMap<SketchLine, Float32Array>();
/** The box of a line's joints, on its page, worked out once. */
export function lineBox(line: SketchLine): Float32Array {
	let box = boxes.get(line);
	if (!box) {
		box = boxOf(lineJoints(line));
		boxes.set(line, box);
	}
	return box;
}
