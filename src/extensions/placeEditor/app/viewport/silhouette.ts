/**
 * Outline Silhouette (Settings › Place Editor › Editing › Outline shape): a line
 * round what is picked as it shows on the screen, following meshes and
 * slopes rather than a box.
 *
 * Both renderers draw it the same way. The picked parts go into a mask of
 * their own, with Highlights' vertices (vsMask): tested against the place's
 * depth where Hidden edges is off, so only what is seen is in it; drawn
 * whole where it is on. Then one draw over the finished frame, kept to the
 * selection's rectangle, lays the line in each pixel outside the mask that
 * has some of it within the outline's width, looked for along SILHOUETTE_TAPS.
 * A Model's parts are one mask, so only its outer edge is lined.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import type { GizmoRgb } from "../../gizmoColours.js";
import { BOX_FLOATS } from "./highlightRect.js";

/** What Outline Silhouette lines, as the controller tells a view. */
export interface Silhouette {
	/** Every drawn part in what is picked, by its row's id. */
	picked: ReadonlySet<number>;
	/** Every drawn part in what the pointer is over, lined fainter. */
	hover: ReadonlySet<number>;
	/** Boxes round each, BOX_FLOATS apiece, for the rectangle the passes keep to. */
	bounds: Float32Array;
	/** The line's colour, 0 to 1. */
	colour: GizmoRgb;
	/** Its alpha round what is picked and round what the pointer is over, 0 to 1. */
	alpha: readonly [number, number];
}

/** A pixel of the mask: a picked part's, the pointer's, or none (0). */
export const MASK_PICKED = 1;
export const MASK_HOVER = 2;

/**
 * The mask's slot for each row id, as vsMask reads Highlights' (`hlRows`):
 * a picked part's MASK_PICKED, one the pointer is over MASK_HOVER. Picked
 * wins where a part is both.
 */
export function silhouetteRows(s: Pick<Silhouette, "picked" | "hover">): Uint32Array {
	let top = 0;
	for (const id of s.picked) top = Math.max(top, id);
	for (const id of s.hover) top = Math.max(top, id);
	const rows = new Uint32Array(top + 1);
	for (const id of s.hover) rows[id] = MASK_HOVER;
	for (const id of s.picked) rows[id] = MASK_PICKED;
	return rows;
}

/**
 * Where the line looks for the mask from a pixel, in outline widths: 16
 * ways at the whole width, 8 at half and 4 at a quarter, 28 reads. A solid
 * shape is found by the outer ring alone, the line's edge as true as the
 * ring is round (within 4% at 16 ways); the inner rings catch what is too
 * thin to meet the outer one between its ways. Highlights' rows took two
 * passes for the same; this is one.
 */
export const SILHOUETTE_TAPS: readonly (readonly [number, number])[] = [
	[1, 16],
	[0.5, 8],
	[0.25, 4],
].flatMap(([at, ways]) =>
	Array.from({ length: ways }, (_, k) => {
		// Each ring turned half a step from the last, so their ways fall between.
		const a = ((k + (ways === 16 ? 0 : 0.5)) / ways) * 2 * Math.PI;
		return [at * Math.cos(a), at * Math.sin(a)] as const;
	}),
);

/** The outer ring's ways, first in the list: looked along again, a little further out, for the line's dark edge. */
export const SILHOUETTE_RING = 16;

/** The taps as a shader's list, each made by `vec` (`vec2f`, `vec2`). */
export function silhouetteTapList(vec: string): string {
	return SILHOUETTE_TAPS.map(([x, y]) => `${vec}(${x.toFixed(5)}, ${y.toFixed(5)})`).join(", ");
}

/**
 * Scene rows, `SCENE_STRIDE` floats apart, as boxes for highlightRect's
 * screenRect: each one's three axes, then its middle.
 */
export function boundsOf(rows: Float32Array): Float32Array {
	const n = Math.floor(rows.length / SCENE_STRIDE);
	const out = new Float32Array(n * BOX_FLOATS);
	for (let i = 0; i < n; i++)
		out.set(rows.subarray(i * SCENE_STRIDE, i * SCENE_STRIDE + BOX_FLOATS), i * BOX_FLOATS);
	return out;
}
