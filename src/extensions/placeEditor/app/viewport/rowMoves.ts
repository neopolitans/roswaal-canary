/**
 * A scene's rows as both renderers upload them, and those rows moved where
 * they are, for a drag.
 *
 * `partGroups` lays a scene's parts out in the lists the renderers draw: by
 * shape, the solid parts sorted into chunks for culling, the see-through ones
 * as the scene has them, see-through Glass apart, and what glows in a list of
 * its own where a renderer asks. Each list keeps the rows it uploaded and
 * which row of the scene each one was.
 *
 * A drag moves a model's parts on every frame. Giving the renderer the scene
 * again made every list, sorted every chunk and replaced every buffer for a
 * few hundred rows that had moved: on a place of 17,000 parts about 7 ms of
 * a desktop's CPU a frame, and a tablet's frame rate with it. `listMove`
 * finds the rows a drag moves once, and `moveList` writes just those into the
 * list's copy, from where the renderer uploads the runs that hold them. A
 * moved row keeps its place in its list. The chunks holding one are cut so
 * that the moved rows have chunks of their own (cutChunks), whose boxes
 * follow them: culling goes on as it does at rest, for the parts dragged and
 * for those they were among. The scene given whole, when the drag is let go,
 * sorts them all again.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE, type SceneKind } from "../../core/scene.js";
import { boxChunk, CHUNK_CELL, CHUNK_MOST, type Chunk, chunkRows, cutChunks } from "./culling.js";
import { boxShaped, glowBox, type glowPlaces, glowRows, glowSphere } from "./geometry.js";
import { BOX_FLOATS, type BoxRows, highlightBox, type highlightPlaces } from "./highlightRect.js";
import { rowSizes } from "./smallParts.js";
import { seeThroughSets, splitByMesh } from "./view.js";

/** The floats of a row a move changes: its three axes, then its middle. */
export const MOVED_FLOATS = 12;

/**
 * Rows this many or fewer apart are uploaded as one run, the rows between
 * them with them: a model's parts lie near each other in a list, and a
 * write for each would be hundreds a frame.
 */
export const MOVE_GAP = 16;

/** Which of a scene's sets a list's rows are from, and each one's row there: none, the set's own rows in order. */
export interface RowsFrom {
	set: "kinds" | "translucent";
	kind: SceneKind;
	rows?: Uint32Array;
}

/** Rows taken (`inner`) from rows taken (`outer`) from a set, as rows of the set; none, all of them in order. */
export function rowsThrough(
	outer: Uint32Array | undefined,
	inner: Uint32Array | undefined,
): Uint32Array | undefined {
	if (!inner) return outer;
	if (!outer) return inner;
	return inner.map((i) => outer[i]);
}

/** One list of rows as a renderer uploads it. */
export interface RowList {
	/** The rows uploaded, the list's own copy: a move is written into it. */
	data: Float32Array;
	count: number;
	/** The solid parts' and Glass's chunks, their rows sorted into them: see culling.ts. */
	chunks?: Chunk[];
	from: RowsFrom;
}

type Rows = { data: Float32Array; count: number; rows?: Uint32Array };

/** The parts one shape draws. */
export interface PartGroup {
	kind: SceneKind;
	/** The mesh that draws them, by its place in the scene's meshes; null, the kind's own shape (a MeshPart's box while its mesh is not here). */
	slot: number | null;
	/** Drawn as the unit box: see boxShaped. */
	box: boolean;
	/** The rows as they were before any were sorted, for the Highlights' boxes: solid, see-through, Glass. */
	sets: BoxRows[];
	/** Sorted into chunks. */
	solid: RowList | null;
	/** In the scene's order: drawn back to front, sorted for each view. */
	clear: RowList | null;
	/** See-through Glass, sorted into chunks. */
	glass: RowList | null;
	/** The solid rows that glow, where asked for: see glowRows. */
	glow: RowList | null;
}

/**
 * The scene's parts in the groups and lists the renderers draw, in the order
 * they draw them: each kind's own shape, then the MeshParts whose mesh is
 * not here as boxes, then each mesh in `slots`. `glassHides` as
 * seeThroughSets takes it; `glow` for the lists of what glows; `bySize` for
 * the solid parts' chunks each of one size class (smallParts.ts).
 */
export function partGroups(
	scene: PlaceScene,
	options: { glassHides: boolean; slots: Iterable<number>; glow: boolean; bySize?: boolean },
): PartGroup[] {
	const sets = seeThroughSets(scene, options.glassHides);
	const out: PartGroup[] = [];
	const group = (
		kind: SceneKind,
		slot: number | null,
		solid: Rows,
		clear: Rows,
		glass: Rows,
	): void => {
		const box = slot === null && boxShaped(kind);
		const sorted = (set: RowsFrom["set"], part: Rows): RowList | null => {
			if (part.count === 0) return null;
			const sizeOf = options.bySize && set === "kinds" ? rowSizes(part.data) : undefined;
			const chunked = chunkRows(part.data, part.count, CHUNK_CELL, CHUNK_MOST, sizeOf);
			return {
				data: chunked.data,
				count: part.count,
				chunks: chunked.chunks,
				from: { set, kind, rows: rowsThrough(part.rows, chunked.order) },
			};
		};
		let glow: RowList | null = null;
		if (options.glow && solid.count > 0) {
			const glows = glowRows(solid.data, solid.count, box);
			if (glows.count > 0)
				glow = {
					data: glows.data,
					count: glows.count,
					from: { set: "kinds", kind, rows: rowsThrough(solid.rows, glows.rows) },
				};
		}
		out.push({
			kind,
			slot,
			box,
			sets: (
				[
					["kinds", solid],
					["translucent", clear],
					["translucent", glass],
				] as const
			)
				.filter(([, part]) => part.count > 0)
				.map(([set, part]) => ({
					data: part.data,
					count: part.count,
					from: { set, kind, rows: part.rows },
				})),
			solid: sorted("kinds", solid),
			clear:
				clear.count > 0
					? {
							// With no row left out these are the scene's own: a copy, to write a move into.
							data: clear.rows ? clear.data : clear.data.slice(),
							count: clear.count,
							from: { set: "translucent", kind, rows: clear.rows },
						}
					: null,
			glass: sorted("translucent", glass),
			glow,
		});
	};
	const none: Rows = { data: new Float32Array(0), count: 0 };
	const slots = [...options.slots];
	const ready = new Set(slots);
	for (const kind of SCENE_KINDS) {
		if (kind !== "mesh") {
			group(kind, null, scene.kinds[kind], sets.clear[kind], sets.glass[kind]);
			continue;
		}
		// A MeshPart or FileMesh whose mesh is here draws it; the rest, their box.
		const split = (from: Rows) => {
			const parts = splitByMesh(from, (slot) => ready.has(slot));
			// A part's rows are places in `from`, whose own are places in the scene.
			const through = (part: Rows): Rows =>
				part === from ? from : { ...part, rows: rowsThrough(from.rows, part.rows) };
			return {
				rest: through(parts.rest),
				of: (slot: number) => through(parts.meshes.get(slot) ?? none),
			};
		};
		const solid = split(scene.kinds.mesh);
		const clear = split(sets.clear.mesh);
		const glass = split(sets.glass.mesh);
		group("mesh", null, solid.rest, clear.rest, glass.rest);
		for (const slot of slots) group("mesh", slot, solid.of(slot), clear.of(slot), glass.of(slot));
	}
	return out;
}

/** The rows of a list a drag moves, found once for the drag. */
export interface ListMove {
	list: RowList;
	/** Each moved row's place in the list, in order. */
	at: Uint32Array;
	/** Each one's row in the scene's set. */
	row: Uint32Array;
	/** The moved rows' own chunks, and each one's place in the list's; none without chunks. */
	own: { chunk: Chunk; at: number }[];
	/** The rows to upload again after a move: a first row and a count, by turns. */
	runs: number[];
	/** Those of a change to some rows alone (`Touched`), kept to be written again. */
	some: number[];
}

/** The scene's rows a change was to, by kind: from a first one to before an end. */
type TouchedOf = Partial<Record<SceneKind, [first: number, end: number]>>;
export type Touched = TouchedOf & { translucent?: TouchedOf };

/**
 * The rows of `list` whose id is in `ids`, to move; null with none. A list in
 * chunks has those holding one cut (cutChunks), its `chunks` another array:
 * what was kept by the old one is to be found again.
 */
export function listMove(
	list: RowList,
	ids: ReadonlySet<number>,
	gap: number = MOVE_GAP,
): ListMove | null {
	const { data, count, from } = list;
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	const at: number[] = [];
	const runs: number[] = [];
	// A row's id: its 14th word (see scene.ts).
	for (let i = 0; i < count; i++) {
		if (!ids.has(words[i * SCENE_STRIDE + 13])) continue;
		at.push(i);
		const n = runs.length;
		if (n > 0 && i - (runs[n - 2] + runs[n - 1]) <= gap) runs[n - 1] = i + 1 - runs[n - 2];
		else runs.push(i, 1);
	}
	if (at.length === 0) return null;
	let own: ListMove["own"] = [];
	if (list.chunks) {
		const marked = new Uint8Array(count);
		for (const i of at) marked[i] = 1;
		const cut = cutChunks(list.chunks, data, marked);
		list.chunks = cut.chunks;
		const mine = new Set(cut.own);
		own = cut.chunks.flatMap((chunk, n) => (mine.has(chunk) ? [{ chunk, at: n }] : []));
	}
	return {
		list,
		at: Uint32Array.from(at),
		row: Uint32Array.from(at, (i) => (from.rows ? from.rows[i] : i)),
		own,
		runs,
		some: [],
	};
}

/**
 * The move's rows written into its list from `scene`, where each now is:
 * their axes and middles, the rest of a row being as it was. Their chunks'
 * boxes follow them. Answers the runs to upload.
 *
 * With `touched`, just those rows, and whole: the shapes being drawn
 * (`shapes/liveRows.ts`) change size and colour as they go.
 */
export function moveList(move: ListMove, scene: PlaceScene, touched?: Touched): readonly number[] {
	if (touched) return writeSome(move, scene, touched);
	const { list, at, row, own } = move;
	const to = list.data;
	const source = scene[list.from.set][list.from.kind].data;
	for (let k = 0; k < at.length; k++) {
		const o = at[k] * SCENE_STRIDE;
		const s = row[k] * SCENE_STRIDE;
		for (let a = 0; a < MOVED_FLOATS; a++) to[o + a] = source[s + a];
	}
	for (const { chunk } of own) boxChunk(chunk, to);
	return move.runs;
}

function writeSome(move: ListMove, scene: PlaceScene, touched: Touched): readonly number[] {
	const { list, at, row, own, some } = move;
	some.length = 0;
	const range = (list.from.set === "kinds" ? touched : touched.translucent)?.[list.from.kind];
	if (!range) return some;
	const [first, end] = range;
	const source = scene[list.from.set][list.from.kind].data;
	const from = new Uint32Array(source.buffer, source.byteOffset, source.length);
	const to = new Uint32Array(list.data.buffer, list.data.byteOffset, list.data.length);
	let c = 0;
	let boxed = -1;
	for (let k = 0; k < at.length; k++) {
		const r = row[k];
		if (r < first || r >= end) continue;
		const i = at[k];
		const o = i * SCENE_STRIDE;
		const s = r * SCENE_STRIDE;
		// As words: a colour that reads as a NaN float would be changed on the way.
		for (let a = 0; a < SCENE_STRIDE; a++) to[o + a] = from[s + a];
		const n = some.length;
		if (n > 0 && i - (some[n - 2] + some[n - 1]) <= MOVE_GAP) some[n - 1] = i + 1 - some[n - 2];
		else some.push(i, 1);
		// The chunks are in the order of the rows, so the one a row is in is found going on.
		while (c < own.length && i >= own[c].chunk.first + own[c].chunk.count) c++;
		if (c < own.length && boxed !== c) {
			boxed = c;
			changed.push(own[c].chunk);
		}
	}
	for (const chunk of changed) {
		boxChunk(chunk, list.data);
		// Its largest part is another now: never left out as too small.
		chunk.size = undefined;
	}
	changed.length = 0;
	return some;
}
const changed: Chunk[] = [];

/** Whether `scene` has `was`'s rows, each where it was: every set as long, and all else the same thing. */
export function sameRows(was: PlaceScene, scene: PlaceScene): boolean {
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS)
			if (was[set][kind].count !== scene[set][kind].count) return false;
	return (
		was.meshes === scene.meshes &&
		was.images === scene.images &&
		was.lights === scene.lights &&
		was.effects === scene.effects &&
		was.highlights === scene.highlights &&
		was.sketchIgnore === scene.sketchIgnore &&
		was.sketchStyles === scene.sketchStyles &&
		was.ghosts === scene.ghosts &&
		was.unions === scene.unions
	);
}

/** The Highlights' boxes of the rows a drag moves: see highlightPlaces. */
export type BoxMove = NonNullable<ReturnType<typeof highlightPlaces>>;

/** The moved rows' boxes written into highlightBoxes' list `out` from `scene`. */
export function moveBoxes(move: BoxMove, out: Float32Array, scene: PlaceScene): void {
	for (const { place, k, from, row } of move)
		highlightBox(scene[from.set][from.kind].data, row * SCENE_STRIDE, k, out, place * BOX_FLOATS);
}

/** The glowing rows a drag moves, by their places in glowSpheres' and glowBoxes' lists. */
export type GlowMove = ReturnType<typeof glowPlaces>;

/** The moved rows written into glowSpheres' and glowBoxes' lists from `scene`. */
export function moveGlow(
	move: GlowMove,
	spheres: { neon: Float32Array; lava: Float32Array },
	boxes: { neon: Float32Array; lava: Float32Array },
	scene: PlaceScene,
): void {
	for (const { lava, place, set, kind, row } of move) {
		const data = scene[set][kind].data;
		const mesh = kind === "mesh";
		glowSphere(data, row * SCENE_STRIDE, mesh, lava ? spheres.lava : spheres.neon, place * 4);
		glowBox(data, row * SCENE_STRIDE, mesh, lava ? boxes.lava : boxes.neon, place * BOX_FLOATS);
	}
}
