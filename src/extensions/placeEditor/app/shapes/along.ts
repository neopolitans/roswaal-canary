/**
 * What lies on a shape goes along with it as that is changed: a ribbon on a
 * skirt keeps to its folds, and a lantern drawn on a rope stays where on the
 * rope it was. Each thing keeps the spot it had on the surface as the change
 * began (`core/flow/surface.ts`), however often that is worked out anew.
 */

import type { FlowShape, PathShape, Vec } from "../../../../core/flow/recipe.js";
import { shapeFoot } from "../../../../core/flow/shape.js";
import { type Carried, carrier, type Frame } from "../../../../core/flow/surface.js";
import { into, outOf, shapeAxes, tidyShape } from "../../../../core/flow/transform.js";
import { add, cross, dot, length, lieOff, sub, unit, type V3 } from "./strokes.js";

/** How much further off than it lies itself something still lies on a surface, studs; and how far the foot of something that stands may be. */
const NEAR = 0.6;
const STANDS = 1.2;
/** The share of a line's points that are on a surface, for it to lie there. */
const MOST = 0.5;

/** `s` as it is on `after`, or `s` itself where nothing of it has moved. */
type Goes = (after: FlowShape) => FlowShape;

/** A frame with its Y the way `y`. */
function standing(o: Vec, y: V3): Frame {
	const up = unit(y);
	const x = unit(cross(Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], up));
	return { o, r: [x, up, cross(x, up)] };
}
const still = (was: Frame, now: Frame): boolean =>
	length(sub(was.o, now.o)) < 1e-3 && was.r.every((axis, i) => dot(axis, now.r[i]) > 1 - 1e-7);

/** A line that lies on `before`: the points of it that do go with their spots, and the rest stay. */
function lineOn(line: PathShape, before: FlowShape): Goes | null {
	const axes = shapeAxes(line);
	const turned = (n: V3) => axes.reduce<Vec>((sum, axis, i) => add(sum, axis, n[i]), [0, 0, 0]);
	const frames = line.pts.map(({ p, n }) => standing(outOf(line, p), turned(n ?? line.face)));
	const to = carrier(before, frames, lieOff(line.s) + NEAR);
	const on = to(before).map((one) => !one.loose);
	if (on.filter(Boolean).length < Math.max(2, frames.length * MOST)) return null;
	return (after) => {
		const now = to(after);
		if (now.every((one, i) => !on[i] || still(frames[i], one))) return line;
		const pts = line.pts.map((q, i) => {
			if (!on[i]) return q;
			const { o, r } = now[i];
			return {
				...q,
				p: into(line, o),
				...(q.n ? { n: axes.map((axis) => dot(axis, r[1])) as Vec } : {}),
			};
		});
		// Where its strands part was worked out for where it lay.
		const { parted: _, ...rest } = line;
		return tidyShape({ ...rest, pts });
	};
}

/** Anything else that stands on `before`, by its foot: it goes as a whole. */
function thingOn(thing: FlowShape, before: FlowShape): Goes | null {
	const axes = shapeAxes(thing);
	const foot = outOf(thing, shapeFoot(thing));
	const frame: Frame = { o: foot, r: axes };
	const to = carrier(before, [frame], STANDS);
	if (to(before)[0].loose) return null;
	const from = sub(thing.o ?? [0, 0, 0], foot);
	const own = axes.map((axis) => dot(axis, from));
	return (after) => {
		const [now]: Carried[] = to(after);
		if (still(frame, now)) return thing;
		const o = now.r.reduce<Vec>((sum, axis, i) => add(sum, axis, own[i]), now.o);
		return tidyShape({ ...thing, o, r: now.r });
	};
}

/** What of `shapes` lies on the one at `i` as it now is, by its number, and where it goes as that is changed. */
export function lyingOn(shapes: readonly FlowShape[], i: number): Map<number, Goes> {
	const out = new Map<number, Goes>();
	const before = shapes[i];
	shapes.forEach((one, j) => {
		// Of two lines that cross, and of two things that touch, the later one is on the other.
		const line = one.type === "path" ? one : null;
		if (j === i || (j < i && (!line || before.type === "path"))) return;
		const goes = line ? lineOn(line, before) : thingOn(one, before);
		if (goes) out.set(j, goes);
	});
	return out;
}
