/**
 * The handles of what is picked in the sculpture: the tools' own shapes and
 * colours (`viewport/handleDrag.ts`), at its pivot, and what dragging one
 * does to it. A drag is always worked out from how the shape was when the
 * handle was taken, so nothing adds up.
 */

import type { FlowShape, Vec } from "../../../../core/flow/recipe.js";
import {
	into,
	moveShape,
	outOf,
	shapeAxes,
	shapeFoot,
	shapeMiddle,
	shapePivot,
	sizeShape,
	spinShape,
} from "../../../../core/flow/transform.js";
import { shownGizmos } from "../../gizmoColours.js";
import { axisColours } from "../viewport/axisColours.js";
import {
	alongAxis,
	EDGE_ON,
	type HandleFrame,
	type HandleHit,
	type HandleShapes,
	handleAt,
	handleShapes,
	ringAngle,
	ringFacing,
	screenAngle,
	snapAngle,
	snapStep,
	unwrapAngle,
} from "../viewport/handleDrag.js";
import type { HandleBuilder } from "../viewport/handles.js";
import { screenPoint, type ViewShot } from "../viewport/marquee.js";
import type { ArrangeMode } from "./sculpture.js";
import { add, between, length, onPlane, sub, type V3 } from "./strokes.js";

/** One of the tools' handles, or the middle, which goes any way across the view. */
export type Grip = HandleHit | { kind: "middle" };

/** The view as the handles are placed and pressed in it. */
export interface GripView {
	eye: V3;
	/** From what the camera looks at back to it. */
	back: V3;
	shot: ViewShot;
	/** The handles' size, times their usual one. */
	scale: number;
	/** Square to the world, and not to the shape. */
	world: boolean;
}

const WORLD: Vec[] = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];
/** Handle units: how far a ring is from the middle, and a middle ball's width. */
const RING = 11;
const MIDDLE = 2.6;
const NONE = [0, 0, 0];

/** Where the handles stand for `f`. */
export function gripFrame(f: FlowShape, mode: ArrangeMode, view: GripView): HandleFrame {
	const centre = shapePivot(f);
	return {
		centre,
		// Scaled along its own axes: along others it would lean.
		axes: view.world && mode !== "size" ? WORLD : shapeAxes(f),
		half: NONE,
		k: length(sub(view.eye, centre)) * 0.016 * view.scale,
	};
}

const shapesOf = (frame: HandleFrame, mode: ArrangeMode): HandleShapes =>
	handleShapes(frame, {
		arrows: mode === "turn" ? null : mode === "size" ? "ball" : "cone",
		rings: mode === "turn",
		ringRadius: frame.k * RING,
	});

/** The handle within `reach` of a point of the view, in CSS pixels from its corner. */
export function gripAt(
	f: FlowShape,
	mode: ArrangeMode,
	view: GripView,
	[x, y]: readonly [number, number],
	reach: number,
): Grip | null {
	const frame = gripFrame(f, mode, view);
	const hit = handleAt(view.shot, frame, shapesOf(frame, mode), x, y, reach);
	if (mode === "turn") return hit;
	const at = screenPoint(view.shot, frame.centre);
	// The middle first where a press is nearest it: the arrows begin beside it.
	if (at && Math.hypot(at[0] - x, at[1] - y) < reach * 0.7) return { kind: "middle" };
	return hit;
}

export const sameGrip = (a: Grip | null, b: Grip | null): boolean =>
	a === b ||
	(!!a &&
		!!b &&
		a.kind === b.kind &&
		(a.kind === "middle" ||
			(b.kind !== "middle" &&
				a.axis === b.axis &&
				(a.kind === "ring" || (b.kind === "arrow" && a.sign === b.sign)))));

/** Draws them, the one `hot` standing out, and the others beside it less while it is `held`. */
export function drawGrips(
	built: HandleBuilder,
	f: FlowShape,
	mode: ArrangeMode,
	view: GripView,
	{ hot, held }: { hot: Grip | null; held: boolean },
): void {
	const frame = gripFrame(f, mode, view);
	const { k, centre, axes } = frame;
	const palette = shownGizmos();
	const colours = axisColours();
	const colour = (grip: Grip, own: readonly number[]) => {
		const mine = sameGrip(grip, hot);
		built.state = mine ? "hot" : held ? "aside" : "rest";
		return [...(mine && held ? palette.held : own)];
	};
	const shapes = shapesOf(frame, mode);
	for (const { axis, radius } of shapes.rings) {
		const col = colour({ kind: "ring", axis }, colours[axis]);
		built.ring(centre, axes[axis], radius, k * 0.36, col);
	}
	for (const arrow of shapes.arrows) {
		const { axis, sign } = arrow;
		const col = colour({ kind: "arrow", axis, sign }, colours[axis]);
		built.along("cylinder", arrow.from, arrow.to, k * 0.36, col);
		if (shapes.tips === "cone") built.along("cone", arrow.to, arrow.end, k * 1.6, col);
		else built.ball(arrow.end, k * 2.1, col);
	}
	if (mode !== "turn") {
		const own = mode === "pivot" ? palette.second : palette.first;
		built.ball(centre, k * MIDDLE, colour({ kind: "middle" }, own));
	}
	built.state = "rest";
}

/** What a drag of a handle comes to. */
export interface Dragged {
	shape: FlowShape;
	/** What it has done so far, in words. */
	said: string;
}

/** How near a point of the shape, in pixels, the pivot goes to it. */
const NEAR = 16;
/** A scale's step while snapping, and the least and most it goes to. */
const SIZE_STEP = 0.1;
const SIZES: readonly [number, number] = [0.05, 20];

/** A handle held: made where it is taken, then asked for each place the pointer goes. */
export class GripDrag {
	private readonly frame: HandleFrame;
	private readonly dir: V3;
	private from: number | null = null;
	private last = 0;
	private readonly facing: number;
	private readonly onScreen: boolean;
	private readonly start: Vec | null;

	/** `at`: the press, from the view's corner, and its ray into the view. */
	constructor(
		readonly grip: Grip,
		private readonly was: FlowShape,
		private readonly mode: ArrangeMode,
		private readonly view: GripView,
		private readonly at: { x: number; y: number; ray: V3 },
	) {
		const frame = gripFrame(was, mode, view);
		this.frame = frame;
		const { eye, back } = view;
		this.dir =
			grip.kind === "middle"
				? back
				: grip.kind === "arrow"
					? frame.axes[grip.axis].map((v) => v * grip.sign)
					: frame.axes[grip.axis];
		this.facing = grip.kind === "ring" ? ringFacing(eye, frame.centre, this.dir) : 1;
		this.onScreen = Math.abs(this.facing) < EDGE_ON;
		this.start = grip.kind === "middle" ? onPlane(eye, at.ray, frame.centre, back) : null;
		this.from = this.read(at.x, at.y, at.ray);
		this.last = this.from ?? 0;
	}

	private read(x: number, y: number, ray: V3): number | null {
		const { eye, shot } = this.view;
		const { centre } = this.frame;
		if (this.grip.kind === "arrow") return alongAxis(eye, ray, centre, this.dir);
		if (this.grip.kind !== "ring") return null;
		if (!this.onScreen) return ringAngle(eye, ray, centre, this.dir);
		const mid = screenPoint(shot, centre);
		return mid ? screenAngle(x, y, mid[0], mid[1], this.facing) : null;
	}

	/** The shape with the pointer at `x`, `y`, whose ray is `ray`. `step`: the snaps, 0 for none. */
	to(x: number, y: number, ray: V3, step: { move: number; rotate: number }): Dragged | null {
		const { was, mode, frame, dir } = this;
		const { centre } = frame;
		if (this.grip.kind === "middle") return this.across(x, y, ray, step.move);
		const now = this.read(x, y, ray);
		if (now === null) return null;
		if (this.grip.kind === "ring") {
			this.last = unwrapAngle(this.last, now);
			this.from ??= this.last;
			const angle = snapAngle(this.last - this.from, step.rotate);
			const degrees = (angle * 180) / Math.PI;
			return {
				shape: spinShape(was, dir, degrees, centre),
				said: `Turned ${Math.round(degrees * 10) / 10}°`,
			};
		}
		this.from ??= now;
		const moved = now - this.from;
		if (mode === "size") {
			const by = sized(1 + moved / (frame.k * 7.3), step.move);
			const all: Vec = [1, 1, 1];
			all[this.grip.axis] = by;
			return { shape: sizeShape(was, all, centre), said: sizeSaid(by) };
		}
		const slid = snapStep(moved, step.move);
		const off = dir.map((v) => v * slid);
		return {
			shape: mode === "pivot" ? pivoted(was, add(centre, off)) : moveShape(was, off),
			said: `${mode === "pivot" ? "Pivot" : "Moved"} ${studs(slid)}`,
		};
	}

	private across(x: number, y: number, ray: V3, step: number): Dragged | null {
		const { was, mode, view, start } = this;
		const { centre } = this.frame;
		if (mode === "size") {
			const by = sized(Math.exp((x - this.at.x + (this.at.y - y)) * 0.006), step);
			return { shape: sizeShape(was, [by, by, by], centre), said: sizeSaid(by) };
		}
		const to = onPlane(view.eye, ray, centre, view.back);
		if (!to || !start) return null;
		const off = sub(to, start).map((v) => snapStep(v, step)) as Vec;
		if (mode !== "pivot")
			return { shape: moveShape(was, off), said: `Moved ${studs(length(off))}` };
		let at = add(centre, off);
		let near = NEAR;
		for (const p of [shapeMiddle(was), shapeFoot(was), ...pointsOf(was)]) {
			const spot = outOf(was, p);
			const seen = screenPoint(view.shot, spot);
			const far = seen ? Math.hypot(seen[0] - x, seen[1] - y) : near;
			if (far < near) {
				near = far;
				at = spot;
			}
		}
		return { shape: pivoted(was, at), said: "Pivot" };
	}
}

const studs = (v: number) => `${Math.round(v * 100) / 100}`;
const sizeSaid = (by: number) => `Size ${Math.round(by * 100)}%`;
const sized = (by: number, snaps: number) =>
	between(snaps > 0 ? Math.round(by / SIZE_STEP) * SIZE_STEP : by, ...SIZES);

const pivoted = (f: FlowShape, at: V3): FlowShape => ({ ...f, piv: into(f, at) });

/** What a pivot is put on: the points a shape is drawn from, in its own space. */
function pointsOf(f: FlowShape): readonly Vec[] {
	if (f.type === "path") return f.pts.map((q) => q.p);
	if (f.type === "rings") return f.rings.map((ring) => [ring.x, ring.y, ring.z]);
	return [];
}
