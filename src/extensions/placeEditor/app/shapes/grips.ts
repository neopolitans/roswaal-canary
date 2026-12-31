/**
 * The handles of what is picked in a sculpture, the same whatever that is: a
 * shape, rings of it, points of a line or of a ring's outline (`picking.ts`).
 * They are the tools' own shapes and colours (`viewport/handleDrag.ts`), at
 * its pivot, those alone that mean something for it. A drag is always worked
 * out from how the shape was when the handle was taken, so nothing adds up.
 */

import { sharesOf } from "../../../../core/flow/handles.js";
import { movePicked, movePoints, scalePicked, turnPicked } from "../../../../core/flow/picked.js";
import type { FlowShape, Vec } from "../../../../core/flow/recipe.js";
import { shapeFoot } from "../../../../core/flow/shape.js";
import {
	into,
	moveShape,
	outOf,
	shapeMiddle,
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
	ringPlane,
	screenAngle,
	snapAngle,
	snapStep,
	unwrapAngle,
} from "../viewport/handleDrag.js";
import { BALL_WIDE, HANDLE_THICK, type HandleBuilder } from "../viewport/handles.js";
import { screenPoint, type ViewShot } from "../viewport/marquee.js";
import {
	drawnDip,
	drawnRing,
	hangsBy,
	isLined,
	lineThrough,
	lowsOf,
	type Mark,
	partPlaces,
	sagsBy,
	seenPlaces,
	type Target,
} from "./picking.js";
import type { ArrangeMode } from "./sculpture.js";
import { add, between, dot, length, onPlane, scaled, sub, unit, type V3 } from "./strokes.js";

/** One of the tools' handles; the middle, which goes any way across the view; or a mark on the shape. */
export type Grip =
	| HandleHit
	| { kind: "middle" }
	| { kind: "mark"; mark: Mark }
	/** A ring's width or its depth, at its edge. */
	| { kind: "edge"; ring: number; axis: 0 | 2 }
	/** How far off what is not picked follows. */
	| { kind: "reach" }
	/** The plus beyond an end of a line, `before` its start: the line goes on from there. */
	| { kind: "more"; before: boolean }
	/** The line itself, at a place of `lineThrough`: pulled, it has a point there. */
	| { kind: "line"; at: number }
	/** A line that hangs, at such a place of it: pulled up or down it hangs less, or more. */
	| { kind: "sag"; at: number };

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
/** A part's handles, times a shape's. */
const PART = 0.72;
const NONE = [0, 0, 0];
const DOWN: Vec = [0, -1, 0];

/** Where the handles of `target` stand. */
export function gripFrame(target: Target, mode: ArrangeMode, view: GripView): HandleFrame {
	const centre = [...target.at];
	const { level, axes, own } = target;
	// Points of an outline keep to their ring's plane, and a scale is along its own axes: along others it would lean.
	const world = view.world && mode !== "size" && level !== "dot";
	const small = level === "shape" ? 1 : PART;
	return {
		centre,
		axes: (world ? WORLD : mode === "turn" || mode === "size" ? own : axes).map((v) => [...v]),
		half: NONE,
		k: length(sub(view.eye, centre)) * 0.016 * view.scale * small,
	};
}

/** The handles there are: no arrow or ring that would do nothing. */
function shapesOf(target: Target, frame: HandleFrame, mode: ArrangeMode): HandleShapes {
	const all = handleShapes(frame, {
		arrows: mode === "turn" ? null : mode === "size" ? "ball" : "cone",
		rings: mode === "turn",
		ringRadius: frame.k * RING,
	});
	const { moves, turns, sizes } = target;
	const ways = mode === "size" ? sizes : moves;
	return {
		...all,
		arrows: all.arrows.filter(({ axis }) => ways[axis]),
		rings: all.rings.filter(({ axis }) => turns[axis]),
	};
}
const hasMiddle = (target: Target, mode: ArrangeMode) =>
	mode !== "turn" && (mode !== "size" || target.sizes.some(Boolean));

/** The handle within `reach` of a point of the view, in CSS pixels from its corner. */
export function gripAt(
	target: Target,
	mode: ArrangeMode,
	view: GripView,
	[x, y]: readonly [number, number],
	reach: number,
): Grip | null {
	if (mode === "pick") return null;
	const frame = gripFrame(target, mode, view);
	const hit = handleAt(view.shot, frame, shapesOf(target, frame, mode), x, y, reach);
	if (!hasMiddle(target, mode)) return hit;
	const at = screenPoint(view.shot, frame.centre);
	// The middle first where a press is nearest it: the arrows begin beside it.
	if (at && Math.hypot(at[0] - x, at[1] - y) < reach * 0.7) return { kind: "middle" };
	return hit;
}

/** The mark a grip is, or null. */
export const markOf = (grip: Grip): Mark | null => (grip.kind === "mark" ? grip.mark : null);

export function sameGrip(a: Grip | null, b: Grip | null): boolean {
	return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Draws them, the one `hot` standing out, and the others beside it less while it is `held`. */
export function drawGrips(
	built: HandleBuilder,
	target: Target,
	mode: ArrangeMode,
	view: GripView,
	{ hot, held }: { hot: Grip | null; held: boolean },
): void {
	const frame = gripFrame(target, mode, view);
	const { k, centre, axes } = frame;
	const palette = shownGizmos();
	const colours = axisColours();
	const colour = (grip: Grip, own: readonly number[]) => {
		const mine = hot !== null && hot.kind === grip.kind && sameGrip(grip, hot);
		built.state = mine ? "hot" : held ? "aside" : "rest";
		return [...(mine && held ? palette.held : own)];
	};
	const shapes = shapesOf(target, frame, mode);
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
	if (hasMiddle(target, mode)) {
		const own = mode === "pivot" ? palette.second : palette.first;
		built.ball(centre, k * MIDDLE, colour({ kind: "middle" }, own));
	}
	built.state = "rest";
}

export interface GripLine {
	readonly at: readonly V3[];
	/** Across, in studs, as it is drawn. */
	readonly wide: number;
	/** A cone, this wide at the first of the two and a point at the other. */
	readonly cone?: boolean;
}
/** The same as lines in the world, and how thick each is in studs: for what is drawn over the view to leave them free. */
export function gripLines(
	target: Target,
	mode: ArrangeMode,
	view: GripView,
	{ hot, held }: { hot: Grip | null; held: boolean } = { hot: null, held: false },
): GripLine[] {
	const frame = gripFrame(target, mode, view);
	const { k, axes } = frame;
	const centre = frame.centre as V3;
	const shapes = shapesOf(target, frame, mode);
	const out: GripLine[] = [];
	const state = (grip: Grip) => (hot && sameGrip(grip, hot) ? "hot" : held ? "aside" : "rest");
	const thick = (grip: Grip) => k * HANDLE_THICK[state(grip)];
	const ball = (grip: Grip) => k * BALL_WIDE[state(grip)];
	for (const { axis, radius } of shapes.rings) {
		const [u, v] = ringPlane(axes[axis]) as [V3, V3];
		const at = Array.from({ length: 73 }, (_, i) => {
			const t = (i / 72) * Math.PI * 2;
			return add(add(centre, u, radius * Math.cos(t)), v, radius * Math.sin(t));
		});
		out.push({ at, wide: 0.36 * thick({ kind: "ring", axis }) });
	}
	for (const { axis, sign, from, to, end } of shapes.arrows) {
		const [a, b, c] = [from, to, end] as V3[];
		const own: Grip = { kind: "arrow", axis, sign };
		out.push({ at: [a, b], wide: 0.36 * thick(own) });
		out.push(
			shapes.tips === "cone"
				? { at: [b, c], wide: 1.6 * thick(own), cone: true }
				: { at: [c, c], wide: 2.1 * ball(own) },
		);
	}
	if (hasMiddle(target, mode))
		out.push({ at: [centre, centre], wide: MIDDLE * ball({ kind: "middle" }) });
	return out;
}

/** What a drag of a handle comes to: another shape, another place for the pivot of a part, or another reach. */
export interface Dragged {
	shape?: FlowShape;
	/** The handles', in the shape's own space: kept by the session, as the shape has a pivot of its own alone. */
	spot?: Vec;
	reach?: number;
	/** What it has done so far, in words. */
	said: string;
}

/** What a grip is taken hold of. */
export interface Taken {
	shape: FlowShape;
	target: Target;
	mode: ArrangeMode;
	/** What is within it follows, in studs; 0 for none. */
	reach: number;
	/** The points of a line that stay where they are but for those picked: the others go along. */
	keys?: readonly number[];
}

/** What the hand is at while it drags. */
export interface HandAt {
	x: number;
	y: number;
	ray: V3;
}

/** How near a point of the shape, in pixels, the pivot goes to it. */
const NEAR = 16;
/** A scale's step while snapping, and the least and most it goes to. */
const SIZE_STEP = 0.1;
const SIZES: readonly [number, number] = [0.05, 20];
const REACHES: readonly [number, number] = [0.05, 1000];
/** A ring's plane seen more edge on than this is dragged across the view. */
const FACES = 0.12;

/** A handle held: made where it is taken, then asked for each place the hand goes. */
export class GripDrag {
	private readonly frame: HandleFrame;
	private readonly dir: V3;
	private from: number | null = null;
	private last = 0;
	private readonly facing: number;
	private readonly onScreen: boolean;
	/** Where what is held was, and the way the sheet it is moved across faces. */
	private readonly origin: V3;
	private readonly sheet: V3;
	private readonly start: Vec | null;

	constructor(
		readonly grip: Grip,
		private readonly was: Taken,
		private readonly view: GripView,
		private readonly at: HandAt,
	) {
		const { target, mode, shape } = was;
		const frame = gripFrame(target, mode, view);
		this.frame = frame;
		const { eye, back } = view;
		const turns = grip.kind === "ring";
		this.dir =
			grip.kind === "sag"
				? DOWN
				: grip.kind === "arrow"
					? scaled(frame.axes[grip.axis], grip.sign)
					: turns
						? frame.axes[grip.axis]
						: back;
		this.facing = turns ? ringFacing(eye, frame.centre, this.dir) : 1;
		this.onScreen = Math.abs(this.facing) < EDGE_ON;
		this.origin =
			grip.kind === "mark"
				? markPlace(shape, grip.mark)
				: grip.kind === "sag" && isLined(shape)
					? lineThrough(shape)[grip.at]
					: frame.centre;
		const flat = target.flat && Math.abs(dot(back, target.axes[1])) > FACES;
		this.sheet = flat ? target.axes[1] : back;
		this.start = onPlane(eye, at.ray, this.origin, this.sheet);
		this.from = this.read(at);
		this.last = this.from ?? 0;
	}

	private read({ x, y, ray }: HandAt): number | null {
		const { eye, shot } = this.view;
		const { centre } = this.frame;
		if (this.grip.kind === "sag") return alongAxis(eye, ray, [...this.origin], this.dir);
		if (this.grip.kind === "arrow") return alongAxis(eye, ray, centre, this.dir);
		if (this.grip.kind !== "ring") return null;
		if (!this.onScreen) return ringAngle(eye, ray, centre, this.dir);
		const mid = screenPoint(shot, centre);
		return mid ? screenAngle(x, y, mid[0], mid[1], this.facing) : null;
	}

	/** What it comes to with the hand at `to`. `step`: the snaps, 0 for none. `one`: a ring's width without its depth. */
	to(to: HandAt, step: { move: number; rotate: number }, one = false): Dragged | null {
		const { grip } = this;
		const { mode } = this.was;
		switch (grip.kind) {
			case "ring":
				return this.turnedTo(to, step.rotate);
			case "arrow":
				return this.slidTo(to, step.move, grip.axis);
			case "edge":
				return this.widened(to, step.move, grip, one);
			case "reach":
				return this.reached(to);
			case "line":
			case "more":
				return null;
			case "sag":
				return this.sagged(to, step.move, grip.at);
			case "middle":
				if (mode === "size") {
					const by = sized(Math.exp((to.x - this.at.x + (this.at.y - to.y)) * 0.006), step.move);
					return this.scaledBy([by, by, by], true);
				}
				return this.across(to, step.move);
			default:
				return this.across(to, step.move);
		}
	}

	/** A line that hangs, pulled lower or higher where it was taken hold of. */
	private sagged(to: HandAt, step: number, at: number): Dragged | null {
		const { shape } = this.was;
		const now = this.read(to);
		if (now === null || shape.type !== "path") return null;
		this.from ??= now;
		const deep = sagsBy(shape, at);
		if (deep < 1e-3) return null;
		// One drawn hanging is taken from there: no tauter than it was drawn, and lower at once.
		const was = hangsBy(shape, at);
		const sag = between(was + snapStep(now - this.from, step) / deep, 0, 1);
		return {
			shape: { ...shape, s: { ...shape.s, sag } },
			said: `Hangs ${studs(Math.max(...lowsOf(shape).map((low) => Math.max(sag, drawnDip(shape, ...low.over)) * low.deep)))} studs`,
		};
	}

	private turnedTo(to: HandAt, step: number): Dragged | null {
		const now = this.read(to);
		if (now === null) return null;
		this.last = unwrapAngle(this.last, now);
		this.from ??= this.last;
		const degrees = (snapAngle(this.last - this.from, step) * 180) / Math.PI;
		const { shape, target, reach } = this.was;
		const { centre } = this.frame;
		return {
			shape: target.picked
				? turnPicked(shape, target.picked, this.dir, degrees, centre, reach)
				: spinShape(shape, this.dir, degrees, centre),
			said: `Turned ${Math.round(degrees * 10) / 10}°`,
		};
	}

	private slidTo(to: HandAt, step: number, axis: number): Dragged | null {
		const now = this.read(to);
		if (now === null) return null;
		this.from ??= now;
		const moved = now - this.from;
		if (this.was.mode === "size") {
			const by: Vec = [1, 1, 1];
			by[axis] = sized(1 + moved / (this.frame.k * 7.3), step);
			return this.scaledBy(by, false, axis);
		}
		return this.movedBy(scaled(this.dir, snapStep(moved, step)));
	}

	/** Any way across the view, or across the ring for a point of its outline, by whole steps along the axes. */
	private across(to: HandAt, step: number): Dragged | null {
		const { view, start, origin } = this;
		const at = onPlane(view.eye, to.ray, origin, this.sheet);
		if (!at || !start) return null;
		const off = sub(at, start);
		const { axes, moves } = this.was.target;
		// Along the axes it may be moved along, for an outline's point seen edge on to stay in its ring.
		const by = axes.reduce<Vec>(
			(sum, axis, i) => (moves[i] ? add(sum, axis, snapStep(dot(off, axis), step)) : sum),
			[0, 0, 0],
		);
		if (this.was.mode === "pivot" && this.grip.kind === "middle") {
			const near = this.nearPoint(to);
			if (near) return this.pivotAt(near);
		}
		return this.movedBy(by);
	}

	private movedBy(by: Vec): Dragged {
		const { shape, target, mode, reach, keys } = this.was;
		if (mode === "pivot" && this.grip.kind !== "mark") return this.pivotAt(add(target.at, by));
		const { picked } = target;
		const goAlong = keys && !reach && picked?.of === "points" && shape.type === "path";
		return {
			shape: goAlong
				? movePoints(shape, sharesOf(shape, picked.at, keys), by)
				: picked
					? movePicked(shape, picked, by, reach)
					: moveShape(shape, by),
			said: `Moved ${target.axes.map((axis) => studs(dot(by, axis))).join(", ")}`,
		};
	}

	private pivotAt(at: V3): Dragged {
		const { shape, target } = this.was;
		const spot = into(shape, at);
		return target.picked
			? { spot, said: "Pivot" }
			: { shape: { ...shape, piv: spot }, said: "Pivot" };
	}

	/** The point of the shape the pivot is dragged to, where it is near one on the screen. */
	private nearPoint({ x, y }: HandAt): V3 | null {
		const { shape, target } = this.was;
		const whole = target.picked ? [] : [shapeMiddle(shape), shapeFoot(shape)];
		let best: V3 | null = null;
		let near = NEAR;
		for (const p of [...whole.map((q) => outOf(shape, q)), ...partPlaces(shape)]) {
			const seen = screenPoint(this.view.shot, p);
			const far = seen ? Math.hypot(seen[0] - x, seen[1] - y) : near;
			if (far < near) {
				near = far;
				best = p;
			}
		}
		return best;
	}

	private scaledBy(by: Vec, all: boolean, axis = 0): Dragged {
		const { shape, target, reach } = this.was;
		const { picked } = target;
		const share = `${Math.round((all ? by[0] : by[axis]) * 100)}%`;
		if (!picked) return { shape: sizeShape(shape, by, target.at), said: `Size ${share}` };
		if (picked.of !== "points")
			return { shape: scalePicked(shape, picked, by, target.at, { reach }), said: `Size ${share}` };
		// The ends of several points' handles set them apart; the middle makes the line wider and thicker there.
		if (picked.at.length > 1 && !all && isLined(shape)) {
			const apart = scalePicked(shape, picked, by, target.at, { reach, places: true });
			if (isLined(apart))
				return {
					shape: {
						...shape,
						pts: shape.pts.map((q, i) => ({ ...q, p: apart.pts[i].p })),
					} as FlowShape,
					said: `Apart ${share}`,
				};
		}
		const what = all ? "Width and thickness" : axis === 1 ? "Thickness" : "Width";
		return {
			shape: scalePicked(shape, picked, by, target.at, { reach }),
			said: `${what} ${share}`,
		};
	}

	/** A ring's width or depth by its edge, the other with it unless `one`. */
	private widened(
		to: HandAt,
		step: number,
		{ ring, axis }: Extract<Grip, { kind: "edge" }>,
		one: boolean,
	): Dragged | null {
		const { shape } = this.was;
		if (shape.type !== "rings") return null;
		const { middle, axes } = drawnRing(shape, ring);
		const { eye, back } = this.view;
		const flat = Math.abs(dot(back, axes[1])) > 0.25 ? axes[1] : back;
		const at = onPlane(eye, to.ray, middle, flat);
		const start = onPlane(eye, this.at.ray, middle, flat);
		if (!at || !start) return null;
		const way = scaled(axes[axis], dot(sub(start, middle), axes[axis]) < 0 ? -1 : 1);
		const had = dot(sub(start, middle), way);
		if (had < 1e-4) return null;
		const [key, other] = axis === 0 ? (["rx", "rz"] as const) : (["rz", "rx"] as const);
		const was = shape.rings[ring];
		// Its middle is where it is dragged from, so that a ring drawn wider by its curve follows the hand.
		const wide = snapStep((was[key] * Math.max(0.01, dot(sub(at, middle), way))) / had, step / 2);
		const v = between(wide, 0.01, 1000);
		const next = {
			...was,
			[key]: v,
			[other]: one ? was[other] : between((was[other] * v) / (was[key] || 1), 0.01, 1000),
		};
		return {
			shape: { ...shape, rings: shape.rings.map((r, i) => (i === ring ? next : r)) },
			said: `Width ${studs(next.rx * 2)}, depth ${studs(next.rz * 2)}`,
		};
	}

	private reached(to: HandAt): Dragged | null {
		const at = onPlane(this.view.eye, to.ray, this.frame.centre, this.view.back);
		if (!at) return null;
		const reach = between(length(sub(at, this.frame.centre)), ...REACHES);
		return { reach, said: `Reaches ${studs(reach)} studs` };
	}
}

const studs = (v: number) => `${Math.round(v * 100) / 100 || 0}`;
const sized = (by: number, snaps: number) =>
	between(snaps > 0 ? Math.round(by / SIZE_STEP) * SIZE_STEP : by, ...SIZES);

/** Where a mark is, in the world. */
export function markPlace(f: FlowShape, mark: Mark): V3 {
	if (mark.k === "dot") return f.type === "rings" ? drawnRing(f, mark.i).spots[mark.j] : [0, 0, 0];
	if (mark.k === "ring" && f.type === "rings") return drawnRing(f, mark.i).middle;
	return seenPlaces(f)[mark.i];
}

/** Where a ring's edge is taken hold of: on the side towards the eye, and a little off it where the ring has its points out. */
export function edgePlace(
	f: Extract<FlowShape, { type: "rings" }>,
	ring: number,
	axis: 0 | 2,
	back: V3,
	off: number,
): Vec {
	const { middle, axes, wide, deep } = drawnRing(f, ring);
	const way = unit(scaled(axes[axis], dot(back, axes[axis]) < 0 ? -1 : 1));
	return add(middle, way, (axis === 0 ? wide : deep) + off);
}
