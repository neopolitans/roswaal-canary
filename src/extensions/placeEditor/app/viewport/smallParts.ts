/**
 * Parts smaller than a pixel left out of the camera's passes. What such a
 * part draws is a pixel here and there, a different one as the camera moves,
 * and it costs a GPU as much to set up as a part that fills the view: in a
 * large place seen whole, more than half of the parts were that small.
 *
 * Left out a chunk at a time, where culling already decides what is drawn:
 * with this on, a chunk holds parts of one size class (chunkRows), so a wall
 * does not keep the nails in it, and goes once its largest is under
 * SMALL_PIXELS at the depth of its nearest corner. Only the camera's passes:
 * the parts still cast their shadows, are lit, picked and dragged, and a
 * selected one keeps its outline. Neon and CrackedLava stay whatever their
 * size, as a lamp far off is seen.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import type { Chunk } from "./culling.js";
import { rowGlows } from "./geometry.js";

/** A part whose longest side is under this many pixels is left out. */
export const SMALL_PIXELS = 1;

/** Each row's longest side, studs, for chunkRows; Infinity for one never left out. */
export function rowSizes(data: Float32Array): (row: number) => number {
	const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
	return (row) => {
		if (rowGlows(words, row)) return Number.POSITIVE_INFINITY;
		const o = row * SCENE_STRIDE;
		return Math.max(
			Math.hypot(data[o], data[o + 1], data[o + 2]),
			Math.hypot(data[o + 3], data[o + 4], data[o + 5]),
			Math.hypot(data[o + 6], data[o + 7], data[o + 8]),
		);
	};
}

/**
 * How deep into the view the box's nearest corner is, studs, by the view's
 * own depth (its matrix's last row), which is what a size on screen goes by.
 */
function boxDepth(
	viewProj: ArrayLike<number>,
	min: readonly number[],
	max: readonly number[],
): number {
	const x = viewProj[3];
	const y = viewProj[7];
	const z = viewProj[11];
	return (
		x * (x < 0 ? max[0] : min[0]) +
		y * (y < 0 ? max[1] : min[1]) +
		z * (z < 0 ? max[2] : min[2]) +
		viewProj[15]
	);
}

/**
 * Whether every part of `chunk` is under SMALL_PIXELS in the view of
 * `viewProj`, `scale` the pixels a stud covers one stud deep into it. Never
 * for a chunk made without sizes, or one the eye is in or beside.
 */
export function chunkSmall(chunk: Chunk, viewProj: ArrayLike<number>, scale: number): boolean {
	if (chunk.size === undefined) return false;
	return chunk.size * scale < SMALL_PIXELS * boxDepth(viewProj, chunk.min, chunk.max);
}
