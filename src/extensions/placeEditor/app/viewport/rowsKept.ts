/**
 * Rows of the scene kept as they were, to be put back at once: what shows the
 * undo or redo of a drag in the 3D view before the place has answered.
 *
 * A drag's undo puts every frame back exactly as it was, so the scene after
 * it holds the rows the scene before the drag held, to the bit. Those rows
 * are kept when the drag is let go, beside the step that undoes it, and an
 * undo writes them where the view has the same parts now. What it writes
 * over is kept in turn, for the redo. Nothing is worked out, so nothing is
 * rounded: where the rows kept were the host's, the picture before the answer
 * is the picture after it.
 *
 * Rows are found again by their instance's id, in the scene's order, since
 * a scene patched after an edit lists the rows it changed last
 * (`applyScenePatch`). The parts a union is drawn as share its id and keep
 * their order among themselves. A scene that does not hold the same parts
 * any more -- another count, colour or shape -- takes none of them. The
 * parts are then moved from where they are by the drag's own move turned
 * round (`ViewKept.by`), as a drag moves them: right to within a float's
 * rounding, until the place's scene comes.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { type Rigid, sceneMoved, undone } from "./drag.js";
import { MOVED_FLOATS } from "./rowMoves.js";

type RowSets = PlaceScene["kinds"];

const SETS = ["kinds", "translucent"] as const;

/** Some instances' rows as a scene had them: each set's and kind's, in the scene's order. */
export interface KeptRows {
	/** Every instance whose rows these are. */
	ids: ReadonlySet<number>;
	kinds: RowSets;
	translucent: RowSets;
}

/**
 * What shows a step that moves parts, kept beside the step: the instances it
 * moves, the move, and what the view held of them where the step puts them.
 */
export interface ViewKept {
	/** Every row that moves: the items and what is in them. */
	ids: ReadonlySet<number>;
	/** The move the step makes, from where the parts are when it is taken. */
	by: Rigid;
	/**
	 * The view as it was where the step puts the parts: their rows, each
	 * one's own row as the controller outlines and picks it by, and each
	 * one's pivot where it has one (`PlaceScene.pivots`). Null where the view
	 * was not showing that: a step made while another, not shown, was waiting.
	 */
	held: {
		rows: KeptRows;
		words: ReadonlyMap<number, Float32Array>;
		pivots: ReadonlyMap<number, number[]>;
	} | null;
}

/** What shows the way back from a step that was not shown: its move turned round, and nothing held. */
export function wayBack(kept: ViewKept): ViewKept {
	return { ids: kept.ids, by: undone(kept.by), held: null };
}

const wordsOf = (rows: { data: Float32Array; count: number }) =>
	new Uint32Array(rows.data.buffer, rows.data.byteOffset, rows.count * SCENE_STRIDE);

/** The rows of `scene` whose id is in `ids`, copied. */
export function keepRows(scene: PlaceScene, ids: ReadonlySet<number>): KeptRows {
	const each = (sets: RowSets): RowSets => {
		const out = {} as RowSets;
		for (const kind of SCENE_KINDS) {
			const { data, count } = sets[kind];
			const words = wordsOf(sets[kind]);
			const at: number[] = [];
			for (let row = 0; row < count; row++)
				if (ids.has(words[row * SCENE_STRIDE + 13])) at.push(row);
			const kept = new Float32Array(at.length * SCENE_STRIDE);
			at.forEach((row, i) => {
				kept.set(data.subarray(row * SCENE_STRIDE, (row + 1) * SCENE_STRIDE), i * SCENE_STRIDE);
			});
			out[kind] = { data: kept, count: at.length };
		}
		return out;
	};
	return { ids, kinds: each(scene.kinds), translucent: each(scene.translucent) };
}

/**
 * `scene` with the rows kept written where its own rows of those instances
 * are: their axes and middles, each row staying where it is in its set, as
 * `ViewRenderer.moveRows` asks. Null when the scene's rows of those instances
 * are not the ones kept moved -- as many of each kind, each with the id,
 * colour and look it had -- and nothing can be said of where they belong.
 */
export function withKept(scene: PlaceScene, kept: KeptRows): PlaceScene | null {
	const out = { kinds: { ...scene.kinds }, translucent: { ...scene.translucent } };
	for (const set of SETS)
		for (const kind of SCENE_KINDS) {
			const now = scene[set][kind];
			const was = kept[set][kind];
			const words = wordsOf(now);
			const keptWords = wordsOf(was);
			let copy: Float32Array | null = null;
			let k = 0;
			for (let row = 0; row < now.count; row++) {
				const at = row * SCENE_STRIDE;
				if (!kept.ids.has(words[at + 13])) continue;
				if (k >= was.count) return null;
				const from = k * SCENE_STRIDE;
				for (let w = MOVED_FLOATS; w < SCENE_STRIDE; w++)
					if (words[at + w] !== keptWords[from + w]) return null;
				copy ??= now.data.slice();
				copy.set(was.data.subarray(from, from + MOVED_FLOATS), at);
				k++;
			}
			if (k !== was.count) return null;
			if (copy) out[set][kind] = { data: copy, count: now.count };
		}
	return { ...scene, kinds: out.kinds, translucent: out.translucent };
}

/**
 * `scene` with a step shown: its parts where the view held them, to the bit
 * (`exact`), where the scene still holds the same parts; else moved by the
 * step's own move from where they are. Either way each row stays where it
 * is in its set.
 */
export function stepShown(
	scene: PlaceScene,
	kept: ViewKept,
): { scene: PlaceScene; exact: boolean } {
	const exact = kept.held ? withKept(scene, kept.held.rows) : null;
	if (exact) return { scene: exact, exact: true };
	return { scene: sceneMoved(scene, kept.ids, kept.by), exact: false };
}

/** Whether two sets of ids hold the same ones. */
export function sameIds(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
	if (a === b) return true;
	if (a.size !== b.size) return false;
	for (const id of a) if (!b.has(id)) return false;
	return true;
}
