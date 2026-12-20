/**
 * Where a ray first meets Terrain's solid surface, for Insert Object to rest
 * a new part on (`GET /place/terrain/hit`): the surface the mesher draws
 * (`terrainMesh.ts`), half full in the field sampled at each voxel's centre,
 * trilinear between them.
 *
 * The ray is walked cell by cell (a 3D DDA, after Amanatides and Woo, "A
 * Fast Voxel Traversal Algorithm for Ray Tracing", Eurographics 1987)
 * through the cells between those samples, 4 studs a side. At each cell's
 * exit the field is read; the first cell the ray leaves at half full or
 * more, having entered it under, holds the crossing, placed by one linear
 * interpolation between entry and exit. Its normal is the field's gradient
 * there. Only the chunks the walk reaches are unpacked (`terrainChunks`),
 * and the walk stops at `max`. Water is not solid here, as
 * it is not to the mesher; the one-voxel sheets it thickens are left thin.
 */

import {
	AIR,
	CHUNK_SIZE,
	type ChunkEntry,
	decodeChunk,
	indexSmoothGrid,
	occupancyFraction,
	type TerrainChunk,
	VOXEL_STUDS,
	voxelIndex,
	WATER,
} from "../../../core/rbx/terrain.js";

/** The chunks a walk reads, by where they are: unpacked as it reaches them. */
export interface TerrainChunks {
	get(x: number, y: number, z: number): TerrainChunk | null;
}

/**
 * A grid's chunks found once (one pass over its bytes, nothing unpacked),
 * each unpacked when first asked for and the last `most` kept. Not the
 * mesher's cache, which brings the mesher's buffers with it.
 */
export function terrainChunks(grid: Uint8Array, most = 32): TerrainChunks {
	const entries = new Map<string, ChunkEntry>();
	for (const entry of indexSmoothGrid(grid).chunks)
		entries.set(`${entry.x},${entry.y},${entry.z}`, entry);
	const kept = new Map<string, TerrainChunk>();
	return {
		get(x, y, z) {
			const key = `${x},${y},${z}`;
			const had = kept.get(key);
			if (had) return had;
			const entry = entries.get(key);
			if (!entry) return null;
			const chunk = decodeChunk(grid, entry);
			kept.set(key, chunk);
			if (kept.size > most) kept.delete(kept.keys().next().value as string);
			return chunk;
		},
	};
}

/** Where the ray met the surface: how far along it (in lengths of `dir`), and which way it looks. */
export interface TerrainHit {
	t: number;
	normal: number[];
}

/** Half full: the surface. */
const ISO = 0.5;

/** The solid in the voxel at grid (x, y, z), 0 to 1: Air and Water are none. */
function solidAt(cache: TerrainChunks, x: number, y: number, z: number): number {
	const cx = Math.floor(x / CHUNK_SIZE);
	const cy = Math.floor(y / CHUNK_SIZE);
	const cz = Math.floor(z / CHUNK_SIZE);
	const chunk = cache.get(cx, cy, cz);
	if (!chunk) return 0;
	let m: number;
	let q: number;
	if (chunk.uniform) {
		m = chunk.uniform.material;
		q = chunk.uniform.occupancy;
	} else {
		const i = voxelIndex(x - cx * CHUNK_SIZE, y - cy * CHUNK_SIZE, z - cz * CHUNK_SIZE);
		m = chunk.material![i];
		q = chunk.occupancy![i];
	}
	return m === AIR || m === WATER ? 0 : occupancyFraction(m, q);
}

/** The field at a point in studs: trilinear between the samples at the voxels' centres. */
export function terrainField(cache: TerrainChunks, p: readonly number[]): number {
	const g = p.map((v) => v / VOXEL_STUDS - 0.5);
	const [x0, y0, z0] = g.map(Math.floor);
	const [fx, fy, fz] = [g[0] - x0, g[1] - y0, g[2] - z0];
	let sum = 0;
	for (let k = 0; k < 8; k++) {
		const dx = k & 1;
		const dy = (k >> 1) & 1;
		const dz = (k >> 2) & 1;
		const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
		if (w > 0) sum += w * solidAt(cache, x0 + dx, y0 + dy, z0 + dz);
	}
	return sum;
}

/**
 * The first place along `from` + t `dir` (t from 0 to `max`) where the
 * field rises through half full, or null where it does not. `dir` need not
 * be unit length; `t` is in its lengths.
 */
export function terrainRayHit(
	cache: TerrainChunks,
	from: readonly number[],
	dir: readonly number[],
	max: number,
): TerrainHit | null {
	const len = Math.hypot(dir[0], dir[1], dir[2]);
	if (!(len > 0) || !(max > 0)) return null;
	const at = (t: number) => from.map((v, a) => v + dir[a] * t);
	// The cells between samples: their corners at the voxels' centres.
	const cellOf = (v: number) => Math.floor(v / VOXEL_STUDS - 0.5);
	const cell = from.map(cellOf);
	const step = dir.map((d) => (d > 0 ? 1 : d < 0 ? -1 : 0));
	const delta = dir.map((d) => (d === 0 ? Infinity : VOXEL_STUDS / Math.abs(d)));
	const next = dir.map((d, a) => {
		if (d === 0) return Infinity;
		const edge = (cell[a] + 0.5 + (d > 0 ? 1 : 0)) * VOXEL_STUDS;
		return (edge - from[a]) / d;
	});
	let t0 = 0;
	let d0 = terrainField(cache, from);
	// No more cells than a straight walk to `max` crosses, so a bad ray cannot run on.
	const most = Math.ceil((max * len) / VOXEL_STUDS) * 3 + 3;
	for (let n = 0; n < most && t0 < max; n++) {
		const a = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
		const t1 = Math.min(next[a], max);
		const d1 = terrainField(cache, at(t1));
		if (d0 < ISO && d1 >= ISO) {
			const t = t0 + ((ISO - d0) / (d1 - d0)) * (t1 - t0);
			return { t, normal: surfaceNormal(cache, at(t), dir) };
		}
		t0 = t1;
		d0 = d1;
		cell[a] += step[a];
		next[a] += delta[a];
	}
	return null;
}

/**
 * Which way the surface looks at `p`: down the field's gradient, from solid
 * to empty, by central differences a stud apart. Facing the ray where the
 * field is flat there.
 */
function surfaceNormal(cache: TerrainChunks, p: number[], dir: readonly number[]): number[] {
	const h = 1;
	const g = [0, 1, 2].map((a) => {
		const hi = [...p];
		const lo = [...p];
		hi[a] += h;
		lo[a] -= h;
		return terrainField(cache, lo) - terrainField(cache, hi);
	});
	const len = Math.hypot(g[0], g[1], g[2]);
	if (len > 1e-9) return g.map((v) => v / len);
	const back = Math.hypot(dir[0], dir[1], dir[2]);
	return dir.map((v) => -v / back);
}
