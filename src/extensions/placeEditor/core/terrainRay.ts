/**
 * Where a ray first meets Terrain's solid surface, for Insert Object to rest
 * a new part on (`GET /place/terrain/hit`): the very triangles the mesher
 * draws of the grid's own voxels (`terrainMesh.ts`), made as the ray
 * reaches them.
 *
 * The ray is walked cell by cell (a 3D DDA, after Amanatides and Woo, "A
 * Fast Voxel Traversal Algorithm for Ray Tracing", Eurographics 1987)
 * through the cells between the voxels' centres, 4 studs a side. What of the
 * surface is in a cell belongs to the quads round that cell's twelve edges,
 * so in each cell those are met with the ray (after Moeller and Trumbore,
 * "Fast, Minimum Storage Ray/Triangle Intersection", 1997), and the nearest
 * facing the ray is the hit, with its triangle's normal. Only the chunks the
 * walk reaches are unpacked (`terrainChunks`), and the walk stops at `max`.
 * Water is not solid here, as it is not to the mesher.
 */

import {
	AIR,
	CHUNK_SIZE,
	type ChunkEntry,
	decodeChunk,
	indexSmoothGrid,
	type TerrainChunk,
	VOXEL_STUDS,
	voxelIndex,
	WATER,
} from "../../../core/rbx/terrain.js";
import { CORNER, cellMaterial, crossingMean, FILL, shapeVertex } from "./terrainShape.js";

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

/** The voxel at grid (x, y, z): how full of solid it is, 0 to 1, and of what; Air and Water are none. */
function solidAt(cache: TerrainChunks, x: number, y: number, z: number): [number, number] {
	const cx = Math.floor(x / CHUNK_SIZE);
	const cy = Math.floor(y / CHUNK_SIZE);
	const cz = Math.floor(z / CHUNK_SIZE);
	const chunk = cache.get(cx, cy, cz);
	if (!chunk) return [0, AIR];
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
	return m === AIR || m === WATER ? [0, AIR] : [FILL[q], m];
}

/**
 * The samples and cell vertices walks have worked out, each once: kept for
 * many short walks over one place of an unchanging grid (terrainWalk).
 */
export type TerrainWalk = Surface;

/** Somewhere for walks over `cache` to keep what they work out between them (terrainRayHit). */
export const terrainWalk = (cache: TerrainChunks): TerrainWalk => new Surface(cache);

/** One walk's samples and cell vertices, each worked out once. */
class Surface {
	private readonly solids = new Map<string, [number, number]>();
	private readonly vertices = new Map<string, number[] | null>();
	constructor(private readonly cache: TerrainChunks) {}

	private sample(x: number, y: number, z: number): [number, number] {
		const key = `${x},${y},${z}`;
		let s = this.solids.get(key);
		if (s === undefined) {
			s = solidAt(this.cache, x, y, z);
			this.solids.set(key, s);
		}
		return s;
	}

	solid(x: number, y: number, z: number): number {
		return this.sample(x, y, z)[0];
	}

	/** The mesher's vertex of the cell from sample (x, y, z), in studs, or null where it has none. */
	vertex(x: number, y: number, z: number): number[] | null {
		const key = `${x},${y},${z}`;
		const had = this.vertices.get(key);
		if (had !== undefined) return had;
		const samples = CORNER.map((c) => this.sample(x + c[0], y + c[1], z + c[2]));
		const d = samples.map((s) => s[0]);
		const p = [0, 0, 0];
		let v: number[] | null = null;
		if (crossingMean(d, p)) {
			const m = samples.map((s) => s[1]);
			shapeVertex(p, cellMaterial(d, m), x, y, z);
			v = [x, y, z].map((c, i) => (c + p[i] + 0.5) * VOXEL_STUDS);
		}
		this.vertices.set(key, v);
		return v;
	}
}

/** How far along `dir` from `from` the triangle's front is met, or Infinity. */
function meet(
	from: readonly number[],
	dir: readonly number[],
	a: number[],
	b: number[],
	c: number[],
): number {
	const e1 = sub(b, a);
	const e2 = sub(c, a);
	const p = cross(dir, e2);
	const det = dot(e1, p);
	// Its front alone: a ray from inside the ground leaves without a hit.
	if (det < 1e-12) return Infinity;
	const s = sub(from, a);
	const u = dot(s, p) / det;
	if (u < -1e-9 || u > 1 + 1e-9) return Infinity;
	const q = cross(s, e1);
	const v = dot(dir, q) / det;
	if (v < -1e-9 || u + v > 1 + 1e-9) return Infinity;
	return dot(e2, q) / det;
}

const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];

/**
 * The first place along `from` + t `dir` (t from 0 to `max`) where the
 * ground's surface faces the ray, or null where none does. `dir` need not
 * be unit length; `t` is in its lengths.
 */
export function terrainRayHit(
	cache: TerrainChunks,
	from: readonly number[],
	dir: readonly number[],
	max: number,
	surface: TerrainWalk = new Surface(cache),
): TerrainHit | null {
	const len = Math.hypot(dir[0], dir[1], dir[2]);
	if (!(len > 0) || !(max > 0)) return null;
	// The cells between samples: their corners at the voxels' centres.
	const cell = from.map((v) => Math.floor(v / VOXEL_STUDS - 0.5));
	const step = dir.map((d) => (d > 0 ? 1 : d < 0 ? -1 : 0));
	const delta = dir.map((d) => (d === 0 ? Infinity : VOXEL_STUDS / Math.abs(d)));
	const next = dir.map((d, a) => {
		if (d === 0) return Infinity;
		const edge = (cell[a] + 0.5 + (d > 0 ? 1 : 0)) * VOXEL_STUDS;
		return (edge - from[a]) / d;
	});
	const slack = 1e-6 / len;
	let t0 = 0;
	// No more cells than a straight walk to `max` crosses, so a bad ray cannot run on.
	const most = Math.ceil((max * len) / VOXEL_STUDS) * 3 + 3;
	for (let n = 0; n < most && t0 < max; n++) {
		const a = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
		const t1 = Math.min(next[a], max);
		const hit = inCell(surface, cell, from, dir);
		if (hit && hit.t >= t0 - slack && hit.t <= t1 + slack) return { ...hit, t: Math.max(0, hit.t) };
		t0 = t1;
		cell[a] += step[a];
		next[a] += delta[a];
	}
	return null;
}

/** The nearest triangle facing the ray among the quads round the cell's twelve edges, at t of 0 or more. */
function inCell(
	surface: Surface,
	cell: readonly number[],
	from: readonly number[],
	dir: readonly number[],
): TerrainHit | null {
	// A cell with no vertex has no edge the surface crosses.
	if (!surface.vertex(cell[0], cell[1], cell[2])) return null;
	let best: TerrainHit | null = null;
	for (let a = 0; a < 3; a++) {
		const b = (a + 1) % 3;
		const c = (a + 2) % 3;
		for (let k = 0; k < 4; k++) {
			// The edge's first sample, and the four cells round it, as the mesher has them.
			const s = [...cell];
			s[b] += k & 1;
			s[c] += k >> 1;
			const e = [...s];
			e[a]++;
			const here = surface.solid(s[0], s[1], s[2]) > 0;
			if (here === surface.solid(e[0], e[1], e[2]) > 0) continue;
			const of = (db: number, dc: number) => {
				const v = [...s];
				v[b] -= db;
				v[c] -= dc;
				return surface.vertex(v[0], v[1], v[2])!;
			};
			const q0 = of(1, 1);
			const q2 = of(0, 0);
			const p1 = here ? of(0, 1) : of(1, 0);
			const p3 = here ? of(1, 0) : of(0, 1);
			for (const [v0, v1, v2] of [
				[q0, p1, p3],
				[p1, q2, p3],
			]) {
				const t = meet(from, dir, v0, v1, v2);
				if (t < -1e-9 || t >= (best?.t ?? Infinity)) continue;
				const n = cross(sub(v1, v0), sub(v2, v0));
				const l = Math.hypot(n[0], n[1], n[2]);
				best = { t, normal: n.map((v) => v / l) };
			}
		}
	}
	return best;
}
