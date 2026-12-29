/**
 * Where a grid's water is, voxel by voxel, small enough for the page to hold:
 * what says whether the eye is in it.
 *
 * The water's mesh (terrainWater.ts) cannot say that alone. It has no faces
 * where water meets solid ground, so from below the map, from inside a hill
 * and from an empty cave the nearest of its surfaces overhead is a lake's
 * top, as it is from the lake. The grid itself is the terrain worker's, too
 * far off to be asked in the frame the eye moves.
 *
 * Each voxel is one of three things here, in runs as the grid has them (x
 * fastest, then z, then y): open, water or ground, with no word of which
 * ground or how full. Kept are the chunks with water, and of a chunk beside
 * one the voxels that touch it (the others there read as any of the three);
 * the rest of a place's ground takes nothing, and reads as open. A run is
 * three bytes, and there are no more of them than the file has for the same
 * chunks.
 */

import { AIR, CHUNK_SIZE, CHUNK_VOXELS, VOXEL_STUDS, WATER } from "../../../core/rbx/terrain.js";
import { chunkKey, type TerrainSource } from "./terrainMesh.js";
import {
	WATER_DEEPEST,
	type WaterBlock,
	type WaterState,
	waterFaces,
	waterStates,
} from "./terrainWater.js";

/** What a voxel is to the water: nothing in it, water, or ground, however full and wet. */
export const OPEN = 0;
export const WET = 1;
export const GROUND = 2;

/** A grid's water as runs: plain arrays, to be sent from the worker as they are. */
export interface WaterMap {
	/** The chunks kept, x, y and z each, in order of x, then y, then z. */
	chunks: Int32Array;
	/** Where each chunk's runs begin, and after the last where they all end. */
	first: Uint32Array;
	/** Each run's first voxel in its chunk (voxelIndex), and what it is. */
	starts: Uint16Array;
	kinds: Uint8Array;
}

/** The bytes a map takes. */
export const waterMapBytes = (m: WaterMap | null): number =>
	m ? m.chunks.byteLength + m.first.byteLength + m.starts.byteLength + m.kinds.byteLength : 0;

const LAST = CHUNK_SIZE - 1;
/** Which side of its chunk a voxel is on along one axis: -1, 1, or 0 for neither. */
const sideOf = (v: number) => (v === 0 ? -1 : v === LAST ? 1 : 0);

/** Steps to the chunks round one, and the sides a voxel is on, as one number. */
const stepOf = (x: number, y: number, z: number) => x + 1 + (y + 1) * 3 + (z + 1) * 9;
const STEPS = [-1, 0, 1].flatMap((z) =>
	[-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y, z] as const)),
);

/**
 * For a chunk without water: whether a voxel on each side of it touches a
 * chunk with some, by stepOf that side (`wet`: whether the chunk a step off
 * has some).
 */
function touching(wet: (x: number, y: number, z: number) => boolean): boolean[] {
	const near = STEPS.filter((s) => wet(...s));
	return STEPS.map((side) => near.some((s) => s.every((v, a) => v === 0 || v === side[a])));
}

/** The first voxel from `v` on that touches water (`touches`, as touching has it); CHUNK_VOXELS where none does. */
function nextTouching(v: number, touches: readonly boolean[]): number {
	let x = v % CHUNK_SIZE;
	for (let row = (v - x) / CHUNK_SIZE; row < CHUNK_SIZE * CHUNK_SIZE; row++, x = 0) {
		const sy = sideOf(Math.floor(row / CHUNK_SIZE));
		const sz = sideOf(row % CHUNK_SIZE);
		const at = row * CHUNK_SIZE;
		if (touches[stepOf(sideOf(x), sy, sz)]) return at + x;
		// The row's voxels between its two ends are all alike.
		if (x === 0 && touches[stepOf(0, sy, sz)]) return at + 1;
		if (touches[stepOf(1, sy, sz)]) return at + LAST;
	}
	return CHUNK_VOXELS;
}

/** `source`'s water, from its runs alone, nothing unpacked; null where it has none. */
export function waterMap(
	source: TerrainSource,
	states: ReadonlyMap<string, WaterState> = waterStates(source),
): WaterMap | null {
	const hasWater = (x: number, y: number, z: number) =>
		(states.get(chunkKey(x, y, z)) ?? "none") !== "none";
	const keep = new Set<string>();
	const kept: [number, number, number][] = [];
	for (const { x, y, z } of source.index.chunks) {
		if (!hasWater(x, y, z)) continue;
		for (let k = 0; k < 27; k++) {
			const at: [number, number, number] = [
				x + (k % 3) - 1,
				y + (Math.floor(k / 3) % 3) - 1,
				z + Math.floor(k / 9) - 1,
			];
			const key = chunkKey(...at);
			if (keep.has(key)) continue;
			keep.add(key);
			// One of Air alone is as one the grid does not have.
			const entry = source.chunks.get(key);
			if (entry && entry.kind !== "air") kept.push(at);
		}
	}
	if (kept.length === 0) return null;
	kept.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
	const first = new Uint32Array(kept.length + 1);
	const runs: { starts: Uint16Array; kinds: Uint8Array }[] = [];
	const starts = new Uint16Array(CHUNK_VOXELS);
	const kinds = new Uint8Array(CHUNK_VOXELS);
	const { bytes } = source;
	let total = 0;
	kept.forEach((at, c) => {
		const { start, end } = source.chunks.get(chunkKey(...at))!;
		const touches = hasWater(...at)
			? null
			: touching((x, y, z) => hasWater(at[0] + x, at[1] + y, at[2] + z));
		let next = -1;
		let voxel = 0;
		let n = 0;
		for (let o = start; o < end; ) {
			const lead = bytes[o++];
			const m = lead & 0x3f;
			if (lead & 0x40) o++;
			// A count of none is one voxel, and its water after it (terrain.ts).
			let count = 1;
			if (lead & 0x80) {
				const more = bytes[o++];
				if (more === 0) o++;
				else count = more + 1;
			}
			const kind = m === AIR ? OPEN : m === WATER ? WET : GROUND;
			// Where in the run a voxel is that counts, if any.
			if (!touches) next = voxel;
			else if (next < voxel) next = nextTouching(voxel, touches);
			voxel += count;
			if (next < voxel && (n === 0 || kinds[n - 1] !== kind)) {
				starts[n] = n === 0 ? 0 : next;
				kinds[n++] = kind;
			}
		}
		runs.push({ starts: starts.slice(0, n), kinds: kinds.slice(0, n) });
		first[c] = total;
		total += n;
	});
	first[kept.length] = total;
	const out: WaterMap = {
		chunks: Int32Array.from(kept.flat()),
		first,
		starts: new Uint16Array(total),
		kinds: new Uint8Array(total),
	};
	runs.forEach((r, c) => {
		out.starts.set(r.starts, first[c]);
		out.kinds.set(r.kinds, first[c]);
	});
	return out;
}

/** What voxel (x, y, z) of the grid is: OPEN, WET or GROUND; OPEN where the map has no chunk. */
export function waterMapAt(map: WaterMap, x: number, y: number, z: number): number {
	const at = [x, y, z].map((v) => Math.floor(v / CHUNK_SIZE));
	const { chunks, first, starts } = map;
	let low = 0;
	let high = chunks.length / 3;
	while (low < high) {
		const mid = (low + high) >> 1;
		const o = mid * 3;
		const off = chunks[o] - at[0] || chunks[o + 1] - at[1] || chunks[o + 2] - at[2];
		if (off < 0) low = mid + 1;
		else high = mid;
	}
	const o = low * 3;
	if (chunks[o] !== at[0] || chunks[o + 1] !== at[1] || chunks[o + 2] !== at[2]) return OPEN;
	const [lx, ly, lz] = [x, y, z].map((v, a) => v - at[a] * CHUNK_SIZE);
	const voxel = (ly * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
	// The last run that begins at the voxel or before it.
	let from = first[low];
	let to = first[low + 1];
	while (to - from > 1) {
		const mid = (from + to) >> 1;
		if (starts[mid] <= voxel) from = mid;
		else to = mid;
	}
	return map.kinds[from];
}

/**
 * How many studs of water are over `eye`; null where it is not in water.
 *
 * Within a voxel of the water's surface as it is drawn (`blocks`), that
 * decides, so nothing changes but as the eye goes through what is seen:
 * under a surface that faces up it is in the water, the thin wedge over a
 * shore too. Away from it the voxel the eye is in does. A voxel with any
 * ground in it is ground by its lower part and water by its upper, or the
 * other way round, so there the voxels on the eye's side of its middle
 * decide: the ground is drawn through the middle at the least.
 *
 * The studs are up to the surface; where none is over it, a cave full of
 * water under dry rock, up to its roof.
 */
export function waterOverEye(
	map: WaterMap,
	blocks: Iterable<WaterBlock>,
	eye: readonly number[],
): number | null {
	const { over, under } = waterFaces(blocks, eye, VOXEL_STUDS);
	const [x, y, z] = eye.map((v) => Math.floor(v / VOXEL_STUDS));
	const here = waterMapAt(map, x, y, z);
	const above = waterMapAt(map, x, y + 1, z);
	const wet = (): boolean => {
		if (over && over.studs < VOXEL_STUDS) {
			// Past the roof of an empty cave, it is the top of a lake on that roof.
			const past = eye[1] + over.studs > (y + 1) * VOXEL_STUDS;
			return over.up && !(past && here === OPEN && above === GROUND);
		}
		if (under?.up) return false;
		// Water with nothing over it has its surface about here, or it is not drawn yet.
		if (here === WET) return above !== OPEN || (!!over?.up && over.studs < 2 * VOXEL_STUDS);
		if (here === OPEN) return false;
		const step = eye.map((v, a) => (v / VOXEL_STUDS - [x, y, z][a] < 0.5 ? -1 : 1));
		for (let k = 1; k < 8; k++)
			if (
				waterMapAt(
					map,
					x + (k & 1 ? step[0] : 0),
					y + (k & 2 ? step[1] : 0),
					z + (k & 4 ? step[2] : 0),
				) === WET
			)
				return true;
		return false;
	};
	if (!wet()) return null;
	if (over?.up) return over.studs;
	let top = y + 1;
	while ((top - y) * VOXEL_STUDS < WATER_DEEPEST && waterMapAt(map, x, top, z) === WET) top++;
	return top * VOXEL_STUDS - eye[1];
}
