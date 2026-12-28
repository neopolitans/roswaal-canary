/**
 * The grid a shape is drawn over, as a floor: only where it is shown, which
 * is where nothing else is. What belongs on the ground is laid on it when it
 * is begun there, and so is any brush set to lie on things by hand; nothing
 * else goes under it.
 */

import type { Brush } from "../../../../core/flow/brush.js";
import type { Ground } from "../../../../core/flow/drape.js";
import type { FlowShape, Vec } from "../../../../core/flow/recipe.js";
import { shapePieces } from "../../../../core/flow/shape.js";
import { moveShape } from "../../../../core/flow/transform.js";
import { aheadOf } from "../../../../core/sketches/stood.js";
import type { Follow, Hit } from "./drawing.js";
import { add, length, type V3 } from "./strokes.js";

/** Its row, which is none. */
export const FLOOR = 0xfffffffe;
const UP: Vec = [0, 1, 0];
/** Further off than this, studs, and than so many times what the camera looks at, it is no more than the horizon. */
const FAR = { studs: 120, times: 5 };
/** The highest step a line on it goes up of itself, studs. */
const STEP = 2.5;

/** Whether a line with `brush` begun on the floor lies on it. */
export const takesFloor = (brush: Pick<Brush, "ground">, follow: Follow): boolean =>
	follow === "on" || (follow === "auto" && brush.ground === true);

/** Where a ray meets the floor at the height `y`, `dist` from what the camera looks at; null where it does not. */
export function floorHit(eye: V3, dir: V3, y: number, dist: number): Hit | null {
	const t = (y - eye[1]) / dir[1];
	if (!(dir[1] < 0) || !(t > 0) || aheadOf(t * length(dir)) > Math.max(FAR.studs, dist * FAR.times))
		return null;
	return { t, normal: UP, id: FLOOR };
}

/**
 * What a line on the floor at `y` is on along that ray: the floor, or a step
 * that is on it. Not the side of what stands in its way, unless it `climbs`.
 */
export function onFloor(
	{ eye, dir, y, dist }: { eye: V3; dir: V3; y: number; dist: number },
	met: Hit | null,
	was: V3 | null,
	climbs: boolean,
): Hit | null {
	const floor = floorHit(eye, dir, y, dist);
	if (!met || (floor && floor.t <= met.t)) return floor;
	const up = met.normal[1] / length(met.normal);
	const high = eye[1] + dir[1] * met.t;
	return climbs || (up > 0.5 && Math.abs(high - (was?.[1] ?? y)) < STEP) ? met : floor;
}

/** Whether a line begun on `met` is on the floor at `y`: on that itself, or on a low step on it. */
export function beginsOnFloor(eye: V3, dir: V3, y: number, dist: number, met: Hit | null): boolean {
	if (!met) return floorHit(eye, dir, y, dist) !== null;
	return met.normal[1] / length(met.normal) > 0.9 && eye[1] + dir[1] * met.t - y < STEP;
}

/** It as ground to be felt for. */
export const floorGround =
	(y: number): Ground =>
	(from, way, far) => {
		const t = (y - from[1]) / way[1];
		return way[1] < 0 && t >= 0 && t <= far ? { p: add(from, way, t), n: UP } : null;
	};

/** `f` lifted until its lowest piece stands on the floor at `y`. */
export function stood<F extends FlowShape>(f: F, y: number): F {
	let low = y;
	for (const { p, x, y: long, z, s } of shapePieces(f))
		low = Math.min(
			low,
			p[1] - (Math.abs(x[1]) * s[0] + Math.abs(long[1]) * s[1] + Math.abs(z[1]) * s[2]) / 2,
		);
	return y - low < 0.01 ? f : (moveShape(f, [0, y - low, 0]) as F);
}
