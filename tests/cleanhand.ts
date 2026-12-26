/** Shapes drawn in the air by an unsteady hand and kept still at their end, for the tests of what they are made. */

import type { Vec } from "../src/core/flow/recipe.js";
import { JOINT } from "../src/core/sketches/line.js";
import { type PlaceView, Planes } from "../src/core/sketches/planes.js";
import { lineJoints, type SketchLine } from "../src/core/sketches/sketch.js";
import { PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { namesOf, SketchStroke } from "../src/extensions/placeEditor/app/sketches/stroke.js";
import type { DeepShot } from "../src/extensions/placeEditor/app/viewport/deepShot.js";
import { LineRows } from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { clock, event } from "./shapeshand.js";

export type Spot = readonly [number, number];
const TURN = Math.PI * 2;
/** Corner by corner round the middle, 1 from it at most. */
const ring = (n: number, from = -Math.PI / 2, r: (i: number) => number = () => 1): Spot[] =>
	Array.from({ length: n }, (_, i): Spot => {
		const a = from + (i / n) * TURN;
		return [Math.cos(a) * r(i), Math.sin(a) * r(i)];
	});
/** What a person means, y down as on the page, and what that may be called. */
export const MEANT: Record<string, { p: Spot[]; as: string[] }> = {
	circle: { p: ring(72), as: ["Circle"] },
	square: { p: ring(4, (-3 * Math.PI) / 4), as: ["Square", "Rectangle"] },
	rectangle: {
		p: [
			[-1, -0.55],
			[1, -0.55],
			[1, 0.55],
			[-1, 0.55],
		],
		as: ["Rectangle"],
	},
	triangle: { p: ring(3), as: ["Triangle"] },
	star: { p: ring(10, -Math.PI / 2, (i) => (i % 2 ? 0.42 : 1)), as: ["Star"] },
	// In one go, each line from a point to the next but one.
	pentagram: { p: [0, 2, 4, 1, 3].map((i) => ring(5)[i]), as: ["Star"] },
};

/** `p` closed, `size` pixels about `at`, as a hand draws it: it trembles, it wanders, and it does not quite come round. */
export function byHand(
	p: readonly Spot[],
	at: Spot,
	size: number,
	chance: () => number,
	steady = 0,
	over = 0,
): Spot[] {
	const some = () => chance() * 2 - 1;
	const loop = [...p, p[0]];
	const out: Spot[] = [];
	const [u, v, w, z] = [some(), some(), some(), some()].map((x) => x * Math.PI);
	const wander = size * 0.022 * (1 - steady);
	const corners = loop.map(([x, y], i): Spot => {
		const off = p.length > 12 || i === 0 ? 0 : size * 0.035 * (1 - steady);
		return [at[0] + x * size + some() * off, at[1] + y * size + some() * off];
	});
	let far = 0;
	const ways = over > 0 ? [...corners, corners[1]] : corners;
	for (let i = 1; i < ways.length; i++) {
		const [a, b] = [ways[i - 1], ways[i]];
		const last = over > 0 && i === ways.length - 1;
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]) * (last ? over : 1);
		const whole = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		for (let d = 0; d < long; d += 6) {
			const t = d / whole;
			const s = (far + d) / size;
			out.push([
				a[0] +
					(b[0] - a[0]) * t +
					Math.sin(s * 1.7 + u) * wander +
					Math.sin(s * 3.1 + w) * wander * 0.5 +
					some() * 0.8,
				a[1] +
					(b[1] - a[1]) * t +
					Math.sin(s * 1.5 + v) * wander +
					Math.sin(s * 2.9 + z) * wander * 0.5 +
					some() * 0.8,
			]);
		}
		far += long;
	}
	return out;
}

export interface Made {
	/** What it was made; null where it was left as it was drawn. */
	name: string | null;
	/** How far the made line is from the drawn one on the page, and that from it: the furthest, in pixels. */
	off: number;
	line: SketchLine;
	out: Vec | null;
}

const offLine = ([x, y]: Spot, run: readonly Spot[]): number => {
	let least = Number.POSITIVE_INFINITY;
	for (let i = 1; i < run.length; i++) {
		const [a, b] = [run[i - 1], run[i]];
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const t = Math.min(
			1,
			Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)),
		);
		least = Math.min(least, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
	}
	return least;
};

const strokeOn = (view: PlaceView, planes: Planes, at = 0, note = false) =>
	new SketchStroke(
		{
			eye: view.eye,
			back: view.back,
			ray: view.ray,
			pixel: view.pixel,
			deep: () => ({}) as DeepShot,
			page: (p) => {
				const [x, y] = view.page(p);
				return [x, y];
			},
			corner: (x, y) => [x, y],
		},
		null,
		{ kind: "pencil", colour: "#23282f", size: 4, strong: 1 },
		PEN,
		false,
		{ planes, reach: 17, at, note },
	);

function madeOf(view: PlaceView, stroke: SketchStroke, hand: readonly Spot[]): Made {
	const [own] = stroke.lines();
	const clean = stroke.cleaned();
	const line = clean ? clean.line(clean.shape) : own;
	const joints = lineJoints(line);
	const page: Spot[] = [];
	for (let i = 0; i < joints.length; i += JOINT) {
		const [x, y] = view.page([joints[i], joints[i + 1], joints[i + 2]]);
		page.push([x, y]);
	}
	const off = Math.max(...page.map((q) => offLine(q, hand)), ...hand.map((q) => offLine(q, page)));
	return {
		name: clean ? namesOf(clean, clean.shape).name : null,
		off,
		line,
		out: line.lies?.out ?? null,
	};
}

/** `hand` drawn in `view` with `planes` for what is there, kept still, and let go. */
export function drawnClean(
	view: PlaceView,
	planes: Planes,
	lines: readonly SketchLine[],
	hand: readonly Spot[],
): Made {
	planes.look(view, lines);
	const stroke = strokeOn(view, planes);
	for (const [x, y] of hand) {
		clock.now += 9;
		stroke.hear(event(x, y));
	}
	for (let i = 0; i < 60 && !stroke.isClean && stroke.resting; i++) {
		clock.now += 16;
		stroke.rested(clock.now);
	}
	return madeOf(view, stroke, hand);
}

/** `hand` drawn and let go at once, over what is there: how far what is kept is from it at the most, in pixels, and how its flat faces. */
export function drawnOpen(
	view: PlaceView,
	planes: Planes,
	lines: readonly SketchLine[],
	hand: readonly Spot[],
	each = 9,
): Made {
	planes.look(view, lines);
	const stroke = strokeOn(view, planes);
	for (const [x, y] of hand) {
		clock.now += each;
		stroke.hear(event(x, y));
		stroke.feed(new LineRows());
	}
	stroke.hear(event(...(hand[hand.length - 1] as [number, number]), { type: "pointerup" }), true);
	return madeOf(view, stroke, hand);
}

/** A hand that draws one line after another in one place, each where it was on the page and when. */
export class PageHand {
	readonly planes = new Planes();
	lines: SketchLine[] = [];

	constructor(private view: PlaceView) {}
	from(view: PlaceView): this {
		this.view = view;
		return this;
	}

	/** `rests`: kept still at its end for longer than it takes to be made clean. */
	draw(at: readonly (readonly [number, number, number])[], { rests = false, note = false } = {}) {
		const { planes, view } = this;
		planes.look(view, this.lines);
		const stroke = strokeOn(view, planes, at[0][2], note);
		for (const [x, y, ms] of at) {
			clock.now = ms;
			stroke.hear(event(x, y));
			stroke.feed(new LineRows());
		}
		const [x, y, end] = at[at.length - 1];
		for (let i = 0; rests && i < 60 && !stroke.isClean && stroke.resting; i++) {
			clock.now = end + 16 * (i + 1);
			stroke.rested(clock.now);
		}
		const { isClean } = stroke;
		if (!isClean) stroke.hear(event(x, y, { type: "pointerup" }), true);
		const [own] = stroke.lines();
		if (!own) throw new Error("nothing was drawn");
		const clean = stroke.cleaned();
		const line = clean ? clean.line(clean.shape) : own;
		this.lines = [...this.lines.map((one) => stroke.moved(one)), line];
		return { line, isClean };
	}
}
