/**
 * The copies a tiling would make, drawn before they are: rows of the scene
 * after the place's own, so either renderer draws them as the parts they are
 * with the pipeline, the culling and the row writes a drag uses.
 *
 * They are solid, in the selection's colour over the part's own, and all
 * SmoothPlastic: nothing to sort for the view, and no Neon to glow. The rows
 * have room for more copies than are shown, the spare ones of no size, so a
 * handle dragged writes rows where they are, and the scene is given whole
 * only when the room runs out.
 *
 * None of them is in the controller's own copy of the place, so a press does
 * not meet them and nothing picks one.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE, type SceneKind } from "../../core/scene.js";
import { type GizmoRgb, STANDARD_GIZMOS } from "../../gizmoColours.js";
import { type Rigid, rowMoved } from "./drag.js";
import { meshFor } from "./geometry.js";

/** A row that is no instance's: the handles' too. */
const NO_ID = 0xfffffffe;
/** SmoothPlastic's row in `MATERIALS`. */
const SMOOTH = 1;
/** How much of the selection's colour is over a part's own, and how much of that is a light grey. */
const OVER = 0.62;
const GREY = 0.4;
/** The ghosts' colour, 0 to 255, from the selection's: softer than its outline. */
const tint = (selection: GizmoRgb) => selection.map((c) => (c * (1 - GREY) + 0.85 * GREY) * 255);
/** The least copies there is room for. */
const ROOM = 16;

/**
 * Triangles past which each copy is drawn as its box: 500 of a mesh of 1,000
 * each. Blocks and wedges are far under it at every count, and 500 copies of
 * those added nothing to a frame measured on a desktop (24 Dec 2026).
 */
export const GHOST_TRIANGLES = 500_000;

/** One copy's rows of one kind: the scene words of each, as the ghosts are painted. */
type Piece = { kind: SceneKind; data: Float32Array; count: number }[];

function painted(rows: Float32Array, selection: GizmoRgb): Float32Array {
	const over = tint(selection);
	const out = rows.slice();
	const words = new Uint32Array(out.buffer);
	for (let i = 0; i < words.length; i += SCENE_STRIDE) {
		const was = words[i + 12];
		let colour = 0xff000000;
		for (let c = 0; c < 3; c++) {
			const own = (was >>> (c * 8)) & 255;
			colour |= Math.round(own + (over[c] - own) * OVER) << (c * 8);
		}
		words[i + 12] = colour >>> 0;
		words[i + 13] = NO_ID;
		words[i + 14] = ((words[i + 14] & 0xffff0000) | SMOOTH) >>> 0;
	}
	return out;
}

/** The rows of `scene` whose id is in `ids`, as one copy of them is drawn. */
export function ghostPiece(
	scene: PlaceScene,
	ids: ReadonlySet<number>,
	selection: GizmoRgb = STANDARD_GIZMOS.selection,
): Piece {
	const out: Piece = [];
	for (const kind of SCENE_KINDS) {
		const found: Float32Array[] = [];
		for (const set of [scene.kinds, scene.translucent]) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			for (let i = 0; i < count; i++)
				if (ids.has(words[i * SCENE_STRIDE + 13]))
					found.push(data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE));
		}
		if (found.length === 0) continue;
		const data = new Float32Array(found.length * SCENE_STRIDE);
		found.forEach((row, i) => {
			data.set(row, i * SCENE_STRIDE);
		});
		out.push({ kind, data: painted(data, selection), count: found.length });
	}
	return out;
}

/** The triangles in one copy, `meshTriangles` answering for a mesh by its place in the scene's meshes. */
export function pieceTriangles(piece: Piece, meshTriangles: (slot: number) => number): number {
	let n = 0;
	for (const { kind, data, count } of piece) {
		if (kind !== "mesh") {
			n += (count * meshFor(kind).indices.length) / 3;
			continue;
		}
		const words = new Uint32Array(data.buffer);
		for (let i = 0; i < count; i++)
			n += meshTriangles(((words[i * SCENE_STRIDE + 14] >>> 16) & 0x7fff) - 1);
	}
	return n;
}

/** One copy as a box: `box`, a scene row. */
export function boxPiece(
	box: Float32Array,
	selection: GizmoRgb = STANDARD_GIZMOS.selection,
): Piece {
	const row = box.slice(0, SCENE_STRIDE);
	const words = new Uint32Array(row.buffer);
	words[12] = 0xffffffff;
	words[14] = 0;
	return [{ kind: "block", data: painted(row, selection), count: 1 }];
}

/** The scene with room for `room` ghosts of `piece`: see the head of this file. */
export class GhostScene {
	readonly scene: PlaceScene;
	/** What a view follows the ghosts by, from one move to the next (`moveRows`). */
	readonly ids: ReadonlySet<number> = new Set([NO_ID]);
	private shown = 0;
	private readonly parts: { from: Float32Array; to: Float32Array; at: number; count: number }[];

	constructor(
		readonly base: PlaceScene,
		readonly piece: Piece,
		readonly room: number,
	) {
		const kinds = { ...base.kinds };
		this.parts = piece.map(({ kind, data, count }) => {
			const own = base.kinds[kind];
			const start = own.count * SCENE_STRIDE;
			const to = new Float32Array(start + data.length * room);
			to.set(own.data.subarray(0, start));
			for (let c = 0; c < room; c++) {
				to.set(data, start + c * data.length);
			}
			kinds[kind] = { data: to, count: own.count + count * room };
			return { from: data, to, at: start, count };
		});
		this.scene = { ...base, kinds };
		this.shown = room;
		this.show([]);
	}

	/** Room for `copies` as it is grown: twice what is asked, and never past `most`. */
	static roomFor(copies: number, most: number): number {
		return Math.max(copies, Math.min(most, Math.max(ROOM, copies * 2)));
	}

	/** A ghost at each of `moves`, and no others. */
	show(moves: readonly Rigid[]): PlaceScene {
		const n = Math.min(moves.length, this.room);
		for (const { from, to, at, count } of this.parts) {
			for (let c = 0; c < n; c++)
				for (let i = 0; i < count; i++)
					rowMoved(from, i * SCENE_STRIDE, to, at + (c * count + i) * SCENE_STRIDE, moves[c]);
			// Those shown before and not now: no size, where the piece is.
			for (let i = n * count; i < this.shown * count; i++) {
				const o = at + i * SCENE_STRIDE;
				const f = (i % count) * SCENE_STRIDE;
				to.fill(0, o, o + 9);
				for (let a = 9; a < 12; a++) to[o + a] = from[f + a];
			}
		}
		this.shown = n;
		return this.scene;
	}
}
