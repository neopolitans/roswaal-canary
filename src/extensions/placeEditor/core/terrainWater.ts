/**
 * Terrain's water surface as triangles, chunk by chunk, from the voxels
 * `src/core/rbx/terrain.ts` reads: the surface where water meets air, the
 * top of a lake and its sides where they show, and how deep the water is
 * under each vertex, for the view to tint it by.
 *
 * The mesher is the solid surface's (`terrainMesh.ts`): Naive Surface Nets
 * after Gibson (1998), on the water's own occupancy, each cell's vertex
 * placed once at the mean of its edges' linear crossings. Only the edges
 * between a sample under water and one in the open (neither water nor
 * ground, as terrainMesh.ts counts it) are crossings, and only they make quads: where water meets
 * the solid ground it has no surface, as the ground hides it. No table of
 * shapes, no second pass over vertices, no solving.
 *
 * Water reaches into the shore. A solid voxel holds the liquid the grid
 * gives it (the shoreline escape, see FORMAT notes in terrain.ts); one with
 * none beside water takes the highest water level of the eight round it,
 * one voxel in, so the surface runs on under the slope of the shore rather
 * than stopping short of it, and its top stays level there though solid
 * stands over it, as Studio's does (Cliffside Haven's pond, 22 Dec 2026,
 * measured by Studio's raycasts). The solid surface hides what passes under
 * it.
 *
 * Depth: from each vertex straight down through the water to the ground's own
 * surface (its crossing between two samples, as terrainMesh.ts places it),
 * the four sample columns round the vertex blended, capped at WATER_DEEPEST
 * studs; less than none where the ground stands over the water. Counted in
 * whole samples down one column, its contours were the voxels' own steps.
 * Where that is next to none at the shore, the ground the view draws under
 * the vertex, where it is under the water (groundDepth).
 *
 * Levels of detail, as the ground's (terrainLod.ts): a node of level L is
 * one chunk of a grid 2^L times coarser, meshed as above over that grid. A
 * coarser sample is water where any of the eight under it is, filled to
 * the mean height the water stands to in its wet columns, so a flat sea is
 * at the very same height at every level; its solid is the ground's coarser
 * occupancy (ChunkPyramid), its depth found again down the coarser grid.
 * A cell's vertex on a flat top lies on a voxel's corner, so the levels'
 * sheets meet edge to edge at a node's side; where a coarser node is next,
 * the finer one's vertices between the coarser one's are folded onto them
 * (stitchWater), so the two share every vertex along the side. No skirts:
 * through see-through water they would show.
 *
 * Wide flat water, a sea's top deeper than WATER_DEEPEST, is drawn as a few
 * rectangles rather than a quad a voxel: each is fanned from its middle to
 * every vertex on its sides that another face uses, so no vertex lies on an
 * edge it is not a corner of.
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import {
	AIR,
	CHUNK_SIZE,
	type ChunkEntry,
	VOXEL_STUDS,
	voxelIndex,
	WATER,
} from "../../../core/rbx/terrain.js";
import { BLOCK_STUDS, octahedron } from "./terrainBlocks.js";
import {
	ChunkPyramid,
	type LevelNodes,
	LOD_LEVELS,
	levelNodes,
	nodeKey,
	nodeStuds,
	parseNodeKey,
	voxelStuds,
} from "./terrainLod.js";
import { type ChunkCache, chunkKey, groundLevel, type TerrainSource } from "./terrainMesh.js";
import { type TerrainWalk, terrainRayHit, terrainWalk } from "./terrainRay.js";
import { FILL } from "./terrainShape.js";

/** Terrain's water properties, as the file has them. Colour in sRGB, 0 to 1. */
export interface WaterLook {
	colour: [number, number, number];
	transparency: number;
	reflectance: number;
	waveSize: number;
	waveSpeed: number;
}

/** Studio's defaults for a new Terrain. */
export const WATER_DEFAULT: WaterLook = {
	colour: [0.047, 0.329, 0.361],
	transparency: 0.3,
	reflectance: 1,
	waveSize: 0.15,
	waveSpeed: 10,
};

/** Terrain's water properties; defaults for those it does not have. */
export function waterLook(terrain: RbxInstance | undefined): WaterLook {
	const num = (name: string, fallback: number) => {
		const v = terrain?.props.get(name)?.value;
		return typeof v === "number" && Number.isFinite(v) ? v : fallback;
	};
	const c = terrain?.props.get("WaterColor")?.value;
	const colour =
		Array.isArray(c) && c.length >= 3 && c.every((v) => typeof v === "number")
			? ([c[0], c[1], c[2]] as [number, number, number])
			: WATER_DEFAULT.colour;
	const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
	return {
		colour,
		transparency: clamp(num("WaterTransparency", WATER_DEFAULT.transparency), 0, 1),
		reflectance: clamp(num("WaterReflectance", WATER_DEFAULT.reflectance), 0, 1),
		waveSize: clamp(num("WaterWaveSize", WATER_DEFAULT.waveSize), 0, 1),
		waveSpeed: clamp(num("WaterWaveSpeed", WATER_DEFAULT.waveSpeed), 0, 100),
	};
}

/** How deep a vertex's water is counted at most, studs: deeper looks no different. */
export const WATER_DEEPEST = 192;

/** What a chunk holds of water, from its runs alone: none, all of it full water, or some. */
export type WaterState = "none" | "full" | "some";

function waterStateOf(bytes: Uint8Array, entry: ChunkEntry): WaterState {
	if (entry.kind !== "mixed") return "none";
	let any = false;
	let all = true;
	let o = entry.start;
	while (o < entry.end) {
		const lead = bytes[o++];
		const m = lead & 0x3f;
		if (m === WATER) any = true;
		else all = false;
		if (lead & 0x40) {
			o++;
			all = false;
		}
		if (lead & 0x80 && bytes[o++] === 0) {
			o++;
			any = true;
		}
	}
	return !any ? "none" : all ? "full" : "some";
}

/**
 * The chunks a water surface may pass through, as [x, y, z] triples: those
 * with some water, those all water beside one that is not, and those with
 * none whose +x, +y or +z neighbour has some, as a chunk owns the quads of
 * the edges from its own voxels to the next.
 */
export function waterChunks(source: TerrainSource, states = waterStates(source)): number[] {
	const at = (x: number, y: number, z: number) => states.get(chunkKey(x, y, z)) ?? "none";
	const out: number[] = [];
	const seen = new Set<string>();
	const add = (x: number, y: number, z: number) => {
		const key = chunkKey(x, y, z);
		if (seen.has(key)) return;
		seen.add(key);
		const own = at(x, y, z);
		const next = [at(x + 1, y, z), at(x, y + 1, z), at(x, y, z + 1)];
		const keep =
			own === "some" ||
			(own === "full" &&
				[...next, at(x - 1, y, z), at(x, y - 1, z), at(x, y, z - 1)].some((s) => s !== "full")) ||
			(own === "none" && next.some((s) => s !== "none"));
		if (keep) out.push(x, y, z);
	};
	for (const [key, state] of states) {
		if (state === "none") continue;
		const [x, y, z] = key.split(",").map(Number);
		add(x, y, z);
		add(x - 1, y, z);
		add(x, y - 1, z);
		add(x, y, z - 1);
	}
	return out;
}

/** Each chunk's water, from its runs alone, by where it is. */
export function waterStates(source: TerrainSource): Map<string, WaterState> {
	const states = new Map<string, WaterState>();
	for (const e of source.index.chunks)
		states.set(chunkKey(e.x, e.y, e.z), waterStateOf(source.bytes, e));
	return states;
}

/**
 * One chunk's water surface. Positions are studs from the chunk's lowest
 * corner; normals unit length, outward into the air; `depth` the water under
 * each vertex, studs, less than none where the ground stands over it. Wound counter-clockwise seen from the air.
 */
export interface WaterMesh {
	x: number;
	y: number;
	z: number;
	/** Its level of detail: 0 the voxels' own. Its chunk is 2^level of the grid's a side. */
	level: number;
	positions: Float32Array;
	normals: Float32Array;
	depth: Float32Array;
	indices: Uint16Array;
	/**
	 * Its vertices on the chunk's four upright sides, three numbers each: the
	 * side (0 at x = 0, 1 at its far x, 2 at z = 0, 3 at its far z), the
	 * vertex, and how far along the side it is in the level's voxels.
	 */
	border: Int32Array;
}

const W = CHUNK_SIZE + 4;
const LEAD = 2;
const CELLS = CHUNK_SIZE + 1;
const OCCUPANCY = new Float32Array(256);
// A loop, as terrainMesh.ts fills its own: see there.
for (let q = 0; q < 256; q++) OCCUPANCY[q] = Math.min(1, (q + 1) / 255);

const solid = new Float32Array(W * W * W);
const water = new Float32Array(W * W * W);
const shore = new Float32Array(W * W * W);
/** 1 under water, 2 in the open, 0 in solid ground. */
const side = new Uint8Array(W * W * W);
const cellVertex = new Int32Array(CELLS * CELLS * CELLS);
/** Flat tops merged at most in one chunk: each a height and depth of its own. */
const PLANES = 16;
const PLANE_CELLS = CHUNK_SIZE * CHUNK_SIZE;
/** Vertices a chunk may hold: one a cell, and a middle for each rectangle merged. */
const MOST_VERTICES = CELLS * CELLS * CELLS + PLANES * PLANE_CELLS;
const outPositions = new Float32Array(MOST_VERTICES * 3);
const outNormals = new Float32Array(MOST_VERTICES * 3);
const outDepth = new Float32Array(MOST_VERTICES);
const outIndices = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE * 3 * 6);
/** Whether a vertex is a corner of a face not merged. */
const usedVertex = new Uint8Array(CELLS * CELLS * CELLS);
/** Each flat top's cells (1 where merged), height, depth and sample row. */
const planeCells = new Uint8Array(PLANES * PLANE_CELLS);
const planeY = new Float32Array(PLANES);
const planeDepth = new Float32Array(PLANES);
const planeRow = new Int32Array(PLANES);
/** Which corners of a flat top a rectangle's side must pass through. */
const needCorner = new Uint8Array(CELLS * CELLS);
const remapVertex = new Int32Array(MOST_VERTICES);
const WET = 1;
const OPEN = 2;

const at = (x: number, y: number, z: number) => ((z + LEAD) * W + (y + LEAD)) * W + (x + LEAD);

/** The window round chunk (cx, cy, cz): each sample's solid and its water. Whether it has any water. */
function fillWindow(cache: ChunkCache, cx: number, cy: number, cz: number): boolean {
	solid.fill(0);
	water.fill(0);
	let any = false;
	for (let dz = -1; dz <= 1; dz++)
		for (let dy = -1; dy <= 1; dy++)
			for (let dx = -1; dx <= 1; dx++) {
				const chunk = cache.get(cx + dx, cy + dy, cz + dz);
				if (!chunk) continue;
				const range = (d: number) =>
					[
						Math.max(-LEAD, d * CHUNK_SIZE),
						Math.min(CHUNK_SIZE + LEAD, d * CHUNK_SIZE + CHUNK_SIZE),
					] as const;
				const [x0, x1] = range(dx);
				const [y0, y1] = range(dy);
				const [z0, z1] = range(dz);
				const ox = dx * CHUNK_SIZE;
				const oy = dy * CHUNK_SIZE;
				const oz = dz * CHUNK_SIZE;
				if (chunk.uniform) {
					const m = chunk.uniform.material;
					if (m === AIR) continue;
					const into = m === WATER ? water : solid;
					const d = (m === WATER ? OCCUPANCY : FILL)[chunk.uniform.occupancy];
					if (m === WATER) any = true;
					for (let z = z0; z < z1; z++)
						for (let y = y0; y < y1; y++) {
							const row = at(x0, y, z);
							into.fill(d, row, row + (x1 - x0));
						}
					continue;
				}
				const mats = chunk.material!;
				const occ = chunk.occupancy!;
				const wet = chunk.liquid;
				for (let z = z0; z < z1; z++)
					for (let y = y0; y < y1; y++) {
						let to = at(x0, y, z);
						let from = ((y - oy) * CHUNK_SIZE + (z - oz)) * CHUNK_SIZE + (x0 - ox);
						for (let x = x0; x < x1; x++, to++, from++) {
							const m = mats[from];
							if (m === AIR) continue;
							if (m === WATER) {
								water[to] = OCCUPANCY[occ[from]];
								any = true;
								continue;
							}
							solid[to] = FILL[occ[from]];
							const l = wet?.[from];
							if (l) {
								water[to] = OCCUPANCY[l];
								any = true;
							}
						}
					}
			}
	return any;
}

/** Each sample's side, from its water and its ground, `iso` full at the ground's surface. */
function setSides(iso: number): void {
	for (let i = 0; i < side.length; i++) side[i] = shore[i] > 0 ? WET : solid[i] > iso ? 0 : OPEN;
	throughGround = false;
}

/**
 * Whether the top runs on under the ground over the shore, as Studio's does
 * (measured by raycasts started inside the rock): the shore's reach has a
 * top at its level though solid stands over it (`roofed`), which the ground
 * hides, where the water it reaches from has its top in the same voxel. The
 * voxels' own level only: a coarser level has no reach into the shore.
 */
let throughGround = false;
const roofed = new Uint8Array(W * W * W);

/** The eight samples round one on x and z, as steps through the window. */
const ROUND = [-1, 1, -W * W - 1, -W * W, -W * W + 1, W * W - 1, W * W, W * W + 1];

/**
 * Solid samples beside water, with none of their own, take its level: one
 * sample in, the highest of the eight round it on x and z, the corners'
 * too, as Studio's surface runs on into the shore (a full pool's top level
 * over the solid voxel next to it, measured by raycasts; with only the four
 * sides', a part-full voxel at the shore drew its own low level into the
 * shore and the pond's top sloped down into the rock).
 */
function reachShore(): void {
	shore.set(water);
	roofed.fill(0);
	for (let z = 1; z < W - 1; z++)
		for (let y = 0; y < W; y++) {
			let i = (z * W + y) * W + 1;
			for (let x = 1; x < W - 1; x++, i++) {
				if (solid[i] <= 0 || water[i] > 0) continue;
				let most = 0;
				let top = false;
				for (let k = 0; k < ROUND.length; k++) {
					const n = i + ROUND[k];
					if (water[n] <= 0) continue;
					if (water[n] > most) most = water[n];
					if (y + 1 < W && water[n + W] <= 0) top = true;
				}
				shore[i] = most;
				roofed[i] = top ? 1 : 0;
			}
		}
	setSides(0);
	throughGround = true;
}

/**
 * One level of a chunk's water: `side` samples a side, each the height,
 * 0 to 1 of the sample, the water stands to in it; 0 where it is dry.
 */
interface WaterLevel {
	side: number;
	uniform: number | null;
	fill: Float32Array | null;
}

/** The first level kept for the grid's life, as the ground's (terrainLod.ts). */
const KEPT_FROM = 3;

/**
 * A coarser sample's water from the eight under it, `at(k)` each one's (k
 * as in terrainLod.ts: x in bit 0, y in bit 1, z in bit 2): in each of its
 * four columns the height the water stands to (the upper's fill over a
 * full lower half, else half the lower's), then the mean of the wet
 * columns. So a flat sea's top is at the same height at every level.
 */
function coarseFill(at: (k: number) => number): number {
	let sum = 0;
	let wet = 0;
	for (let c = 0; c < 4; c++) {
		const k = (c & 1) | ((c & 2) << 1);
		const lower = at(k);
		const upper = at(k | 2);
		const h = upper > 0 ? (1 + upper) / 2 : lower > 0 ? lower / 2 : 0;
		if (h > 0) {
			sum += h;
			wet++;
		}
	}
	return wet > 0 ? sum / wet : 0;
}

/**
 * Each chunk's water at the coarser levels, worked out the first time one
 * is asked for, as the ground's ChunkPyramid is: levels 3 and up kept for
 * the grid's life (under 300 bytes a chunk with water), levels 1 and 2 a
 * while. A chunk without water has none at any level.
 */
export class WaterPyramid {
	private readonly kept = new Map<string, WaterLevel[] | null>();
	private readonly recent: Map<string, WaterLevel>[] = [new Map(), new Map(), new Map()];
	constructor(
		private readonly cache: ChunkCache,
		private readonly states: ReadonlyMap<string, WaterState>,
		private readonly most = [0, 256, 2048],
	) {}

	/** Chunk (x, y, z) at `level` (1 or more), or null where it has no water. */
	level(level: number, x: number, y: number, z: number): WaterLevel | null {
		const key = chunkKey(x, y, z);
		if (level >= KEPT_FROM) {
			let up = this.kept.get(key);
			if (up === undefined) up = this.build(key, x, y, z);
			return up ? up[level - KEPT_FROM] : null;
		}
		const recent = this.recent[level];
		const had = recent.get(key);
		if (had) {
			recent.delete(key);
			recent.set(key, had);
			return had;
		}
		if (this.kept.get(key) === null) return null;
		return this.build(key, x, y, z) ? (recent.get(key) ?? null) : null;
	}

	/** Whether sample (gx, gy, gz) of `level`'s grid holds water. */
	wet(level: number, gx: number, gy: number, gz: number): boolean {
		const s = CHUNK_SIZE >> level;
		const cx = Math.floor(gx / s);
		const cy = Math.floor(gy / s);
		const cz = Math.floor(gz / s);
		const l = this.level(level, cx, cy, cz);
		if (!l) return false;
		if (l.uniform !== null) return l.uniform > 0;
		return l.fill![((gy - cy * s) * s + (gz - cz * s)) * s + (gx - cx * s)] > 0;
	}

	/** Bytes the levels kept take, for the numbers. */
	bytes(): number {
		let n = 0;
		const of = (l: WaterLevel) => (l.fill ? l.fill.byteLength : 8);
		for (const up of this.kept.values()) for (const l of up ?? []) n += of(l);
		for (const recent of this.recent) for (const l of recent.values()) n += of(l);
		return n;
	}

	private build(key: string, x: number, y: number, z: number): WaterLevel[] | null {
		const chunk = (this.states.get(key) ?? "none") === "none" ? null : this.cache.get(x, y, z);
		if (!chunk) {
			this.kept.set(key, null);
			return null;
		}
		const levels: WaterLevel[] = [];
		if (chunk.uniform) {
			let f = chunk.uniform.material === WATER ? OCCUPANCY[chunk.uniform.occupancy] : 0;
			for (let l = 1; l < LOD_LEVELS; l++) {
				f = coarseFill(() => f);
				levels[l] = { side: CHUNK_SIZE >> l, uniform: f, fill: null };
			}
		} else {
			const mats = chunk.material!;
			const occ = chunk.occupancy!;
			const liquid = chunk.liquid;
			const n = CHUNK_SIZE;
			const own = new Float32Array(n * n * n);
			for (let i = 0; i < own.length; i++) {
				const l = liquid?.[i];
				own[i] = mats[i] === WATER ? OCCUPANCY[occ[i]] : l ? OCCUPANCY[l] : 0;
			}
			let below = own;
			for (let l = 1; l < LOD_LEVELS; l++) {
				const bs = CHUNK_SIZE >> (l - 1);
				const s = bs >> 1;
				const fill = new Float32Array(s * s * s);
				for (let sy = 0; sy < s; sy++)
					for (let sz = 0; sz < s; sz++)
						for (let sx = 0; sx < s; sx++)
							fill[(sy * s + sz) * s + sx] = coarseFill(
								(k) =>
									below[
										((2 * sy + ((k >> 1) & 1)) * bs + 2 * sz + (k >> 2)) * bs + 2 * sx + (k & 1)
									],
							);
				levels[l] = { side: s, uniform: null, fill };
				below = fill;
			}
		}
		for (let l = 1; l < KEPT_FROM; l++) {
			const recent = this.recent[l];
			recent.delete(key);
			recent.set(key, levels[l]);
			if (recent.size > this.most[l]) {
				const oldest = recent.keys().next().value;
				if (oldest !== undefined) recent.delete(oldest);
			}
		}
		const up = levels.slice(KEPT_FROM);
		this.kept.set(key, up);
		return up;
	}
}

/**
 * The window round chunk (cx, cy, cz) of `level` from the coarser grids:
 * each sample's solid (the ground's ChunkPyramid) and its water. Whether it
 * has any water.
 */
function fillLevelWindow(
	pyramid: WaterPyramid,
	ground: ChunkPyramid,
	level: number,
	cx: number,
	cy: number,
	cz: number,
): boolean {
	solid.fill(0);
	shore.fill(0);
	const s = CHUNK_SIZE >> level;
	const base = [cx * CHUNK_SIZE, cy * CHUNK_SIZE, cz * CHUNK_SIZE];
	const lo = base.map((v) => v - LEAD);
	const hi = lo.map((v) => v + W);
	const first = lo.map((v) => Math.floor(v / s));
	const last = hi.map((v) => Math.floor((v - 1) / s));
	let any = false;
	for (let fz = first[2]; fz <= last[2]; fz++)
		for (let fy = first[1]; fy <= last[1]; fy++)
			for (let fx = first[0]; fx <= last[0]; fx++) {
				const wet = pyramid.level(level, fx, fy, fz);
				const dry = ground.level(level, fx, fy, fz);
				if (!wet && !dry) continue;
				const f = [fx * s, fy * s, fz * s];
				const g0 = f.map((v, a) => Math.max(v, lo[a]));
				const g1 = f.map((v, a) => Math.min(v + s, hi[a]));
				for (let z = g0[2]; z < g1[2]; z++)
					for (let y = g0[1]; y < g1[1]; y++) {
						let to = at(g0[0] - base[0], y - base[1], z - base[2]);
						let from = ((y - f[1]) * s + (z - f[2])) * s + (g0[0] - f[0]);
						for (let x = g0[0]; x < g1[0]; x++, to++, from++) {
							if (dry) solid[to] = (dry.uniform ? dry.uniform.occ : dry.occ![from]) / 255;
							if (wet) {
								const w = wet.uniform ?? wet.fill![from];
								if (w > 0) {
									shore[to] = w;
									any = true;
								}
							}
						}
					}
			}
	return any;
}

const CORNER = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, (k >> 2) & 1]);
const OTHER = [
	[1, 2],
	[2, 0],
	[0, 1],
];

/**
 * Whether samples `i0` and `i1`, the next along `axis` (1 up), make a water
 * surface between them: one under water, one in the open; and where the
 * top runs on under the ground (throughGround), the shore's reach under
 * solid where it is roofed.
 */
const crosses = (i0: number, i1: number, axis: number) => {
	const a = side[i0];
	const b = side[i1];
	return (
		(a | b) === (WET | OPEN) ||
		(throughGround && axis === 1 && a === WET && b === 0 && roofed[i0] === 1)
	);
};

/**
 * Chunk (cx, cy, cz)'s water surface, or null where it has none. Reads the
 * chunk and its neighbours through `cache`, and the chunks under it for
 * the depth of deep water.
 */
export function meshWaterChunk(
	cache: ChunkCache,
	cx: number,
	cy: number,
	cz: number,
	merge = true,
): WaterMesh | null {
	if (!fillWindow(cache, cx, cy, cz)) return null;
	reachShore();
	const under = voxelsUnder(cache, cx, cy, cz);
	const origin = [cx, cy, cz].map((c) => c * CHUNK_SIZE * VOXEL_STUDS);
	let walk: TerrainWalk | null = null;
	return meshWaterWindow(
		cx,
		cy,
		cz,
		0,
		(x, sy, z) => columnDepth(x, sy, z, WATER_DEEPEST / VOXEL_STUDS, 0, under) * VOXEL_STUDS,
		merge,
		(p) => groundDepth(cache, origin, p, (walk ??= terrainWalk(cache))),
	);
}

/**
 * The water at a vertex near the shore, studs, chunk-local position `p`:
 * down to the ground's own surface (terrainRay.ts walks the mesher's), less
 * than none where that stands over it within a voxel; null where no ground
 * is near under it. Its four columns' voxels told it poorly where the top
 * runs on into the shore: there a rock voxel's own level stood over the
 * water, and the ground the view draws lay under it, so the water there
 * faded out over the rock (its edge's fade, water.ts) where Studio draws it.
 */
function groundDepth(
	cache: ChunkCache,
	origin: readonly number[],
	p: readonly number[],
	walk: TerrainWalk,
): number | null {
	const from = [p[0] + origin[0], p[1] + origin[1] + VOXEL_STUDS, p[2] + origin[2]];
	const hit = terrainRayHit(cache, from, [0, -1, 0], VOXEL_STUDS + SHORE_DEPTH, walk);
	return hit ? hit.t - VOXEL_STUDS : null;
}

/** How far down groundDepth looks past the vertex, studs. */
const SHORE_DEPTH = 2 * VOXEL_STUDS;

/**
 * Under this depth by its columns, studs, and over half a voxel less than
 * none, a vertex's water is found again from the ground under it
 * (groundDepth): where its edge fades out. Deeper in the shore the ground
 * the view draws stood over the water but at about one vertex in twenty.
 */
const SHORE_NEAR = 0.25;

/**
 * Chunk (cx, cy, cz) of `level` (1 or more)'s water surface, from the
 * coarser grid's samples (WaterPyramid for the water, the ground's
 * ChunkPyramid for the solid), or null where it has none.
 */
export function meshWaterLevelChunk(
	pyramid: WaterPyramid,
	ground: ChunkPyramid,
	level: number,
	cx: number,
	cy: number,
	cz: number,
	merge = true,
): WaterMesh | null {
	if (!fillLevelWindow(pyramid, ground, level, cx, cy, cz)) return null;
	setSides(groundLevel(level));
	const vs = voxelStuds(level);
	const n = CHUNK_SIZE >> level;
	const iso = groundLevel(level);
	const under: Under = (x, y, z) => {
		const gx = cx * CHUNK_SIZE + x;
		const gy = cy * CHUNK_SIZE + y;
		const gz = cz * CHUNK_SIZE + z;
		const at = [Math.floor(gx / n), Math.floor(gy / n), Math.floor(gz / n)];
		const dry = ground.level(level, at[0], at[1], at[2]);
		let o = 0;
		if (dry) {
			const i = ((gy - at[1] * n) * n + (gz - at[2] * n)) * n + (gx - at[0] * n);
			o = (dry.uniform ? dry.uniform.occ : dry.occ![i]) / 255;
		}
		return sampleOf(o, iso, o <= iso && pyramid.wet(level, gx, gy, gz));
	};
	const depth = (x: number, sy: number, z: number) =>
		columnDepth(x, sy, z, WATER_DEEPEST / vs, iso, under) * vs;
	return meshWaterWindow(cx, cy, cz, level, depth, merge);
}

/**
 * The window's surface, as `side` and `shore` hold it, its samples
 * `level`'s voxels apart; `depthOf` the water under sample column (x, z)
 * from sample height sy. Flat tops merged where `merge`.
 */
function meshWaterWindow(
	cx: number,
	cy: number,
	cz: number,
	level: number,
	depthOf: (x: number, sy: number, z: number) => number,
	merge: boolean,
	nearShore?: (p: readonly number[]) => number | null,
): WaterMesh | null {
	const vs = voxelStuds(level);
	const step = [1, W, W * W];
	cellVertex.fill(-1);
	let vertices = 0;
	for (let z = -1; z < CHUNK_SIZE; z++)
		for (let y = -1; y < CHUNK_SIZE; y++)
			for (let x = -1; x < CHUNK_SIZE; x++) {
				const base = at(x, y, z);
				let px = 0;
				let py = 0;
				let pz = 0;
				let nx = 0;
				let ny = 0;
				let nz = 0;
				let crossings = 0;
				let roofedTop = false;
				for (let a = 0; a < 3; a++) {
					const bit = 1 << a;
					for (let k = 0; k < 8; k++) {
						if (k & bit) continue;
						const ck = CORNER[k];
						const i0 = base + ck[0] + ck[1] * W + ck[2] * W * W;
						const i1 = i0 + step[a];
						if (!crosses(i0, i1, a)) continue;
						if (side[i1] === 0) roofedTop = true;
						// Water fills a voxel from its floor: the top at its fill, the
						// floor and the sides at the voxel's own faces.
						const wetFirst = side[i0] === WET;
						const t = a === 1 && wetFirst ? shore[i0] - 0.5 : 0.5;
						px += ck[0] + (a === 0 ? t : 0);
						py += ck[1] + (a === 1 ? t : 0);
						pz += ck[2] + (a === 2 ? t : 0);
						// Facing out of the water, along the edge.
						const out = wetFirst ? 1 : -1;
						if (a === 0) nx += out;
						else if (a === 1) ny += out;
						else nz += out;
						crossings++;
					}
				}
				if (crossings === 0) continue;
				px /= crossings;
				py /= crossings;
				pz /= crossings;
				let len = Math.hypot(nx, ny, nz);
				if (len < 1e-9) {
					nx = nz = 0;
					ny = 1;
					len = 1;
				}
				const v = vertices++;
				cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)] = v;
				outPositions[v * 3] = (x + px + 0.5) * vs;
				outPositions[v * 3 + 1] = (y + py + 0.5) * vs;
				outPositions[v * 3 + 2] = (z + pz + 0.5) * vs;
				outNormals[v * 3] = nx / len;
				outNormals[v * 3 + 1] = ny / len;
				outNormals[v * 3 + 2] = nz / len;
				// The four columns round it, by how near each is.
				let depth = 0;
				for (let c = 0; c < 4; c++) {
					const wx = c & 1 ? px : 1 - px;
					const wz = c & 2 ? pz : 1 - pz;
					if (wx * wz > 0) depth += wx * wz * depthOf(x + (c & 1), y + py, z + (c >> 1));
				}
				// Where its columns put it at the shore, the water over the ground
				// the view draws, where that lies under it; and on a top run on
				// under solid, whose columns only say that the solid stands over
				// it, the ground the view draws over it or under it.
				if (nearShore && (roofedTop || (depth < SHORE_NEAR && depth > -VOXEL_STUDS / 2))) {
					const found = nearShore([
						outPositions[v * 3],
						outPositions[v * 3 + 1],
						outPositions[v * 3 + 2],
					]);
					if (found !== null && (roofedTop || (found > 0 && found > depth))) depth = found;
				}
				outDepth[v] = depth;
			}
	if (vertices === 0) return null;
	let n = 0;
	const cellAt = (x: number, y: number, z: number) => ((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1);
	const cellStep = [1, CELLS, CELLS * CELLS];
	usedVertex.fill(0);
	let planes = 0;
	/** The flat top quad (q0..q3) over sample row `row` joins, or -1 where it is not flat or no room is left. */
	const planeOf = (q0: number, q1: number, q2: number, q3: number, row: number) => {
		const y = outPositions[q0 * 3 + 1];
		const d = outDepth[q0];
		for (const q of [q0, q1, q2, q3])
			if (outNormals[q * 3 + 1] !== 1 || outPositions[q * 3 + 1] !== y || outDepth[q] !== d)
				return -1;
		for (let p = 0; p < planes; p++)
			if (planeY[p] === y && planeDepth[p] === d && planeRow[p] === row) return p;
		if (planes === PLANES) return -1;
		planeCells.fill(0, planes * PLANE_CELLS, (planes + 1) * PLANE_CELLS);
		planeY[planes] = y;
		planeDepth[planes] = d;
		planeRow[planes] = row;
		return planes++;
	};
	for (let z = 0; z < CHUNK_SIZE; z++)
		for (let y = 0; y < CHUNK_SIZE; y++)
			for (let x = 0; x < CHUNK_SIZE; x++) {
				const i = at(x, y, z);
				const here = side[i];
				if (here === 0) continue;
				for (let a = 0; a < 3; a++) {
					if (!crosses(i, i + step[a], a)) continue;
					const inside = here === WET;
					const [b, c] = OTHER[a];
					const v = cellAt(x, y, z);
					const q0 = cellVertex[v - cellStep[b] - cellStep[c]];
					const q1 = cellVertex[v - cellStep[c]];
					const q2 = cellVertex[v];
					const q3 = cellVertex[v - cellStep[b]];
					// A flat top: kept to be merged with the rest of its height.
					if (merge && a === 1 && inside) {
						const p = planeOf(q0, q1, q2, q3, y);
						if (p >= 0) {
							planeCells[p * PLANE_CELLS + z * CHUNK_SIZE + x] = 1;
							continue;
						}
					}
					usedVertex[q0] = usedVertex[q1] = usedVertex[q2] = usedVertex[q3] = 1;
					const p1 = inside ? q1 : q3;
					const p3 = inside ? q3 : q1;
					if (dist2(q0, q2) <= dist2(p1, p3)) {
						outIndices.set([q0, p1, q2, q0, q2, p3], n);
					} else {
						outIndices.set([q0, p1, p3, p1, q2, p3], n);
					}
					n += 6;
				}
			}
	for (let p = 0; p < planes; p++) {
		const out = mergePlane(p, vs, vertices, n);
		vertices = out.vertices;
		n = out.n;
	}
	return packChunk(cx, cy, cz, level, vertices, n);
}

/** Corner (i, j) of a flat top over sample row `row`: its cell's vertex, which lies on it. */
const cornerVertex = (i: number, j: number, row: number) =>
	cellVertex[(j * CELLS + (row + 1)) * CELLS + i];

/**
 * Flat top `p`'s cells as rectangles, greedily (widest run along x, then
 * as many rows as it fills), each fanned from its middle to the corners on
 * its sides that another face uses, or that lie on the chunk's sides, where
 * a neighbour's vertices are; just its two triangles where only its own
 * four are. Its vertices are the cells' own, a middle added where fanned.
 */
function mergePlane(
	p: number,
	vs: number,
	vertices: number,
	n: number,
): { vertices: number; n: number } {
	const cells = planeCells.subarray(p * PLANE_CELLS, (p + 1) * PLANE_CELLS);
	const row = planeRow[p];
	const last = CHUNK_SIZE;
	needCorner.fill(0);
	for (let j = 0; j <= last; j++)
		for (let i = 0; i <= last; i++) {
			if (i === 0 || i === last || j === 0 || j === last) needCorner[j * CELLS + i] = 1;
			else {
				const v = cornerVertex(i, j, row);
				if (v >= 0 && usedVertex[v]) needCorner[j * CELLS + i] = 1;
			}
		}
	const rects: number[] = [];
	for (let j = 0; j < last; j++)
		for (let i = 0; i < last; i++) {
			if (!cells[j * last + i]) continue;
			let w = 1;
			while (i + w < last && cells[j * last + i + w]) w++;
			let h = 1;
			grow: while (j + h < last) {
				for (let k = 0; k < w; k++) if (!cells[(j + h) * last + i + k]) break grow;
				h++;
			}
			for (let r = 0; r < h; r++) cells.fill(0, (j + r) * last + i, (j + r) * last + i + w);
			rects.push(i, j, i + w, j + h);
			for (const [a, b] of [
				[i, j],
				[i + w, j],
				[i, j + h],
				[i + w, j + h],
			])
				needCorner[b * CELLS + a] = 1;
		}
	const ring: number[] = [];
	for (let r = 0; r < rects.length; r += 4) {
		const [x0, z0, x1, z1] = [rects[r], rects[r + 1], rects[r + 2], rects[r + 3]];
		// Round its sides facing up: along z at x0, along x at z1, back at x1, back at z0.
		ring.length = 0;
		const take = (i: number, j: number, corner: boolean) => {
			if (corner || needCorner[j * CELLS + i]) ring.push(cornerVertex(i, j, row));
		};
		for (let j = z0; j < z1; j++) take(x0, j, j === z0);
		for (let i = x0; i < x1; i++) take(i, z1, i === x0);
		for (let j = z1; j > z0; j--) take(x1, j, j === z1);
		for (let i = x1; i > x0; i--) take(i, z0, i === x1);
		if (ring.length === 4) {
			outIndices.set([ring[0], ring[1], ring[2], ring[0], ring[2], ring[3]], n);
			n += 6;
			continue;
		}
		const c = vertices++;
		outPositions[c * 3] = ((x0 + x1) / 2) * vs;
		outPositions[c * 3 + 1] = planeY[p];
		outPositions[c * 3 + 2] = ((z0 + z1) / 2) * vs;
		outNormals[c * 3] = 0;
		outNormals[c * 3 + 1] = 1;
		outNormals[c * 3 + 2] = 0;
		outDepth[c] = planeDepth[p];
		for (let k = 0; k < ring.length; k++) {
			outIndices[n++] = c;
			outIndices[n++] = ring[k];
			outIndices[n++] = ring[(k + 1) % ring.length];
		}
	}
	return { vertices, n };
}

/**
 * The chunk's mesh from the scratch arrays: only the vertices its faces use,
 * and those on its upright sides listed (WaterMesh's border).
 */
function packChunk(
	cx: number,
	cy: number,
	cz: number,
	level: number,
	vertices: number,
	n: number,
): WaterMesh | null {
	if (n === 0) return null;
	remapVertex.fill(-1, 0, vertices);
	let count = 0;
	for (let k = 0; k < n; k++) {
		const v = outIndices[k];
		if (remapVertex[v] < 0) remapVertex[v] = count++;
		outIndices[k] = remapVertex[v];
	}
	const positions = new Float32Array(count * 3);
	const normals = new Float32Array(count * 3);
	const depth = new Float32Array(count);
	for (let v = 0; v < vertices; v++) {
		const to = remapVertex[v];
		if (to < 0) continue;
		for (let a = 0; a < 3; a++) {
			positions[to * 3 + a] = outPositions[v * 3 + a];
			normals[to * 3 + a] = outNormals[v * 3 + a];
		}
		depth[to] = outDepth[v];
	}
	const vs = voxelStuds(level);
	const far = CHUNK_SIZE * vs;
	const border: number[] = [];
	for (let v = 0; v < count; v++) {
		const x = positions[v * 3];
		const z = positions[v * 3 + 2];
		const along = (c: number) => c / vs;
		if (x === 0 || x === far) {
			const a = along(z);
			if (Number.isInteger(a)) border.push(x === 0 ? 0 : 1, v, a);
		}
		if (z === 0 || z === far) {
			const a = along(x);
			if (Number.isInteger(a)) border.push(z === 0 ? 2 : 3, v, a);
		}
	}
	return {
		x: cx,
		y: cy,
		z: cz,
		level,
		positions,
		normals,
		depth,
		indices: outIndices.slice(0, n),
		border: Int32Array.from(border),
	};
}

function dist2(a: number, b: number): number {
	const dx = outPositions[a * 3] - outPositions[b * 3];
	const dy = outPositions[a * 3 + 1] - outPositions[b * 3 + 1];
	const dz = outPositions[a * 3 + 2] - outPositions[b * 3 + 2];
	return dx * dx + dy * dy + dz * dz;
}

/**
 * A sample by its place in the window's own coordinates, past its floor
 * too: how solid it is, 0 to 1, and where it is neither ground (past `iso`)
 * nor under water, that taken from -1.
 */
type Under = (x: number, y: number, z: number) => number;
const sampleOf = (solidity: number, iso: number, wet: boolean) =>
	solidity > iso || wet ? solidity : -1 - solidity;

/** The grid's own voxels as Under reads them, round chunk (cx, cy, cz). */
function voxelsUnder(cache: ChunkCache, cx: number, cy: number, cz: number): Under {
	return (x, y, z) => {
		const dx = Math.floor(x / CHUNK_SIZE);
		const dy = Math.floor(y / CHUNK_SIZE);
		const dz = Math.floor(z / CHUNK_SIZE);
		const chunk = cache.get(cx + dx, cy + dy, cz + dz);
		if (!chunk) return sampleOf(0, 0, false);
		const i = chunk.uniform
			? 0
			: voxelIndex(x - dx * CHUNK_SIZE, y - dy * CHUNK_SIZE, z - dz * CHUNK_SIZE);
		const m = chunk.uniform ? chunk.uniform.material : chunk.material![i];
		if (m === WATER) return sampleOf(0, 0, true);
		const o = m === AIR ? 0 : FILL[chunk.uniform?.occupancy ?? chunk.occupancy![i]];
		return sampleOf(o, 0, !!chunk.liquid?.[i]);
	};
}

/**
 * Samples of water under height `sy` of the window's sample column (sx, sz),
 * `most` at most: down to where the ground's surface crosses between two
 * samples, or to the floor of the last under water. Where the ground stands
 * over `sy`, how far, as a depth less than none, two samples at most: so
 * between a wet column and a dry one it is none about where the shore is.
 */
function columnDepth(
	sx: number,
	sy: number,
	sz: number,
	most: number,
	iso: number,
	under: Under,
): number {
	const sample = (y: number) => {
		if (y < -LEAD) return under(sx, y, sz);
		const i = at(sx, y, sz);
		return sampleOf(solid[i], iso, side[i] === WET);
	};
	/** Where the ground's surface is over sample k, solid `s`, under `over`: as terrainMesh.ts has it. */
	const surface = (k: number, s: number, over: number) =>
		iso === 0 ? k + s : k + (s - iso) / (s - (over < 0 ? -1 - over : over));
	let k = Math.floor(sy);
	let s = sample(k);
	let over = sample(k + 1);
	if (s > iso) {
		if (over <= iso) return Math.min(most, sy - surface(k, s, over));
		const top = sample(k + 2);
		return sy - (top > iso ? k + 2 : surface(k + 1, over, top));
	}
	const lowest = sy - most - 1;
	while (s >= 0 && s <= iso && k > lowest) {
		over = s;
		s = sample(--k);
	}
	const floor = s > iso ? surface(k, s, over) : k + 0.5;
	return Math.max(0, Math.min(most, sy - floor));
}

/** A water vertex: position (world studs), normal folded (x, y), depth (less than none under a bank). */
export const WATER_VERTEX = 6;

/** One node of water as the view draws it: one draw, positions in the world. */
export interface WaterBlock {
	key: string;
	/** Its level of detail (terrainLod.ts): 0 the voxels' own. */
	level: number;
	vertices: Float32Array;
	indices: Uint32Array;
	min: [number, number, number];
	max: [number, number, number];
	triangles: number;
	/** Its vertices on the node's four upright sides, as WaterMesh's border: for stitchWater. */
	border: Int32Array;
}

/** Chunk meshes packed into one node's vertices, a level-`level` node's chunks `nodeStuds(level)` a side. */
export function packWaterBlock(key: string, meshes: readonly WaterMesh[], level = 0): WaterBlock {
	let vertexCount = 0;
	let indexCount = 0;
	let borderCount = 0;
	for (const m of meshes) {
		vertexCount += m.depth.length;
		indexCount += m.indices.length;
		borderCount += m.border.length;
	}
	const vertices = new Float32Array(vertexCount * WATER_VERTEX);
	const indices = new Uint32Array(indexCount);
	const border = new Int32Array(borderCount);
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	const studs = nodeStuds(level);
	let v = 0;
	let i = 0;
	let e = 0;
	for (const m of meshes) {
		const off = [m.x * studs, m.y * studs, m.z * studs];
		const first = v;
		for (let k = 0; k < m.depth.length; k++, v++) {
			for (let a = 0; a < 3; a++) {
				const p = m.positions[k * 3 + a] + off[a];
				vertices[v * WATER_VERTEX + a] = p;
				if (p < min[a]) min[a] = p;
				if (p > max[a]) max[a] = p;
			}
			const [ox, oy] = octahedron(m.normals[k * 3], m.normals[k * 3 + 1], m.normals[k * 3 + 2]);
			vertices[v * WATER_VERTEX + 3] = ox;
			vertices[v * WATER_VERTEX + 4] = oy;
			vertices[v * WATER_VERTEX + 5] = m.depth[k];
		}
		for (let k = 0; k < m.indices.length; k++) indices[i++] = m.indices[k] + first;
		for (let k = 0; k < m.border.length; k += 3) {
			border[e++] = m.border[k];
			border[e++] = m.border[k + 1] + first;
			border[e++] = m.border[k + 2];
		}
	}
	return { key, level, vertices, indices, min, max, triangles: indexCount / 3, border };
}

/**
 * A grid's water, node by node at every level of detail (terrainLod.ts's
 * nodes, over the chunks water can show in): the nodes it has, and each one
 * meshed as asked. Shares the solid mesher's grid, unpacked chunks and
 * coarser solid (ChunkPyramid).
 */
export class WaterMesher {
	/** Each level's nodes: their chunks, [x, y, z] triples, by key. */
	readonly levels: LevelNodes[];
	/** The level-0 nodes, a chunk each, by key. */
	readonly blocks: LevelNodes;
	private readonly pyramid: WaterPyramid;
	private readonly ground: ChunkPyramid;
	/** Each chunk's water, for waterMap.ts to go by. */
	readonly states: ReadonlyMap<string, WaterState>;

	constructor(
		source: TerrainSource,
		private readonly cache: ChunkCache,
		ground?: ChunkPyramid,
	) {
		const states = waterStates(source);
		this.states = states;
		this.levels = levelNodes(waterChunks(source, states));
		this.blocks = this.levels[0];
		this.ground = ground ?? new ChunkPyramid(source, cache);
		this.pyramid = new WaterPyramid(cache, states);
	}

	/** Each level's nodes as the worker sends them: x, y, z and chunks, four numbers a node. */
	list(): Int32Array[] {
		return this.levels.map((nodes) => {
			const out = new Int32Array(nodes.size * 4);
			let i = 0;
			for (const n of nodes.values()) {
				out[i++] = n.at[0];
				out[i++] = n.at[1];
				out[i++] = n.at[2];
				out[i++] = n.chunks.length / 3;
			}
			return out;
		});
	}

	/** Bytes the coarser levels' water takes, for the numbers. */
	get pyramidBytes(): number {
		return this.pyramid.bytes();
	}

	/** Node `key`'s water surface (a nodeKey of any level), or null where it has none. */
	mesh(key: string, merge = true): WaterBlock | null {
		const { level } = parseNodeKey(key);
		const node = this.levels[level]?.get(key);
		if (!node) return null;
		const meshes: WaterMesh[] = [];
		const { chunks } = node;
		for (let i = 0; i < chunks.length; i += 3) {
			const m =
				level === 0
					? meshWaterChunk(this.cache, chunks[i], chunks[i + 1], chunks[i + 2], merge)
					: meshWaterLevelChunk(
							this.pyramid,
							this.ground,
							level,
							chunks[i],
							chunks[i + 1],
							chunks[i + 2],
							merge,
						);
			if (m) meshes.push(m);
		}
		if (meshes.length === 0) return null;
		return packWaterBlock(key, meshes, level);
	}
}

/** A node's four upright sides, as WaterMesh's border numbers them: the step to the node past each. */
export const WATER_SIDES: readonly (readonly [number, number])[] = [
	[-1, 0],
	[1, 0],
	[0, -1],
	[0, 1],
];

/**
 * How many levels coarser the water drawn past each of node `key`'s four
 * upright sides is (`shown`, the nodes drawn): 0 where it is as fine or
 * finer, or nothing is drawn there; a finer node folds its side onto a
 * coarser one's (stitchWater), so only the finer side is changed.
 */
export function coarserSides(key: string, shown: ReadonlySet<string>): number[] {
	const { level, at } = parseNodeKey(key);
	return WATER_SIDES.map(([dx, dz]) => {
		let l = level;
		let x = at[0] + dx;
		let y = at[1];
		let z = at[2] + dz;
		for (; l < LOD_LEVELS; l++) {
			if (shown.has(nodeKey(l, x, y, z))) return l - level;
			x = Math.floor(x / 2);
			y = Math.floor(y / 2);
			z = Math.floor(z / 2);
		}
		return 0;
	});
}

/**
 * Node `block`'s indices with its sides stitched to the coarser nodes past
 * them (`coarser`, levels coarser by side, as coarserSides gives): along a
 * side whose neighbour is d levels coarser, whose vertices are only every
 * 2^d of this node's voxels, each vertex between is folded onto the one at
 * or before it of the same height, where the side's vertices run unbroken
 * between them, and the triangles that fold to nothing are left out. So the
 * two nodes share every vertex along the side, with none on an edge it is
 * not a corner of, and a flat sheet meets without a crack.
 */
export function stitchWater(block: WaterBlock, coarser: readonly number[]): Uint32Array {
	if (coarser.every((d) => d === 0)) return block.indices;
	const remap = new Map<number, number>();
	const b = block.border;
	const v = block.vertices;
	for (let side = 0; side < 4; side++) {
		const d = coarser[side] ?? 0;
		if (d <= 0) continue;
		const step = 2 ** d;
		// The side's vertices by where along it and how high.
		const at = new Map<string, number>();
		for (let k = 0; k < b.length; k += 3)
			if (b[k] === side) at.set(`${b[k + 2]}|${v[b[k + 1] * WATER_VERTEX + 1]}`, b[k + 1]);
		for (let k = 0; k < b.length; k += 3) {
			if (b[k] !== side) continue;
			const along = b[k + 2];
			const off = ((along % step) + step) % step;
			if (off === 0) continue;
			const y = v[b[k + 1] * WATER_VERTEX + 1];
			let to = -1;
			for (let a = along - off; a < along; a++) {
				const w = at.get(`${a}|${y}`);
				if (w === undefined) {
					to = -1;
					break;
				}
				if (a === along - off) to = w;
			}
			if (to >= 0) remap.set(b[k + 1], to);
		}
	}
	if (remap.size === 0) return block.indices;
	const src = block.indices;
	const out = new Uint32Array(src.length);
	let n = 0;
	for (let t = 0; t < src.length; t += 3) {
		const a = remap.get(src[t]) ?? src[t];
		const c = remap.get(src[t + 1]) ?? src[t + 1];
		const e = remap.get(src[t + 2]) ?? src[t + 2];
		if (a === c || c === e || a === e) continue;
		out[n++] = a;
		out[n++] = c;
		out[n++] = e;
	}
	return out.slice(0, n);
}

/** Studs a side of a water block: the solid blocks'. */
export const WATER_BLOCK_STUDS = BLOCK_STUDS;

/** One of the water's faces straight over or under a point: how many studs off, and whether it faces up. */
export interface WaterFace {
	studs: number;
	up: boolean;
}

/**
 * Whether `eye` is under water, by its surfaces alone: the nearest straight
 * above it faces up, as a lake's top does seen from inside it. So it is
 * under a lake's bed too, as water has no face where it meets the ground:
 * waterMap.ts tells the two apart.
 */
export function underWater(blocks: Iterable<WaterBlock>, eye: readonly number[]): boolean {
	return waterOver(blocks, eye) !== null;
}

/** How many studs of water are over `eye`, up to that surface; null where it is not under water. */
export function waterOver(blocks: Iterable<WaterBlock>, eye: readonly number[]): number | null {
	const { over } = waterFaces(blocks, eye);
	return over?.up ? over.studs : null;
}

/**
 * The water's faces nearest `eye` straight over it, however far, and under
 * it within `down` studs; null where there is none.
 */
export function waterFaces(
	blocks: Iterable<WaterBlock>,
	eye: readonly number[],
	down = 0,
): { over: WaterFace | null; under: WaterFace | null } {
	const [ex, ey, ez] = eye;
	const low = ey - down;
	let over: WaterFace | null = null;
	let under: WaterFace | null = null;
	for (const b of blocks) {
		if (ex < b.min[0] || ex > b.max[0] || ez < b.min[2] || ez > b.max[2] || b.max[1] < low)
			continue;
		const v = b.vertices;
		const idx = b.indices;
		for (let t = 0; t < idx.length; t += 3) {
			const a = idx[t] * WATER_VERTEX;
			const c = idx[t + 1] * WATER_VERTEX;
			const d = idx[t + 2] * WATER_VERTEX;
			const ax = v[a];
			const az = v[a + 2];
			const bx = v[c];
			const bz = v[c + 2];
			const qx = v[d];
			const qz = v[d + 2];
			// Where the eye's column meets the triangle, by its corners' weights on x and z.
			const det = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
			if (Math.abs(det) < 1e-12) continue;
			const w0 = ((bz - qz) * (ex - qx) + (qx - bx) * (ez - qz)) / det;
			const w1 = ((qz - az) * (ex - qx) + (ax - qx) * (ez - qz)) / det;
			const w2 = 1 - w0 - w1;
			if (w0 < 0 || w1 < 0 || w2 < 0) continue;
			const y = w0 * v[a + 1] + w1 * v[c + 1] + w2 * v[d + 1];
			const above = y >= ey;
			const studs = above ? y - ey : ey - y;
			const had = above ? over : under;
			if ((had && studs >= had.studs) || (!above && studs >= down)) continue;
			// The face's way, from its winding: counter-clockwise seen from the air.
			const e1 = [bx - ax, v[c + 1] - v[a + 1], bz - az];
			const e2 = [qx - ax, v[d + 1] - v[a + 1], qz - az];
			const face = { studs, up: e1[2] * e2[0] - e1[0] * e2[2] > 0 };
			if (above) over = face;
			else under = face;
		}
	}
	return { over, under };
}

/**
 * Roswaal's own tiling wave texture: the slopes of a sum of twenty-four waves
 * whose whole numbers of crests across fit the tile, so it tiles, each of a
 * fixed random direction and phase, larger waves steeper. x and y slopes in
 * red and green (0.5 flat), every mip level made by averaging, for a mipmapped
 * RGBA8 texture. Blue is a grain that tiles too, value noise at two sizes over
 * a little white noise, for a WaterEffect's foam and paper (waterStyle.ts):
 * the water as drawn without one reads red and green alone.
 */
export function waveSlopeMaps(size = 128): Uint8Array[] {
	let seed = 0x5eed1234;
	const rand = () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const waves: { kx: number; ky: number; a: number; phase: number }[] = [];
	while (waves.length < 24) {
		const kx = Math.round((rand() * 2 - 1) * 9);
		const ky = Math.round((rand() * 2 - 1) * 9);
		const k = Math.hypot(kx, ky);
		if (k < 1.5) continue;
		waves.push({ kx, ky, a: 1 / k ** 1.6, phase: rand() * Math.PI * 2 });
	}
	const sx = new Float32Array(size * size);
	const sy = new Float32Array(size * size);
	let most = 0;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			let dx = 0;
			let dy = 0;
			for (const w of waves) {
				const c = Math.cos(((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.phase);
				dx += w.a * w.kx * c;
				dy += w.a * w.ky * c;
			}
			sx[y * size + x] = dx;
			sy[y * size + x] = dy;
			most = Math.max(most, Math.abs(dx), Math.abs(dy));
		}
	const grain = grainMap(size);
	const levels: Uint8Array[] = [];
	let n = size;
	let lx = sx;
	let ly = sy;
	let lg = grain;
	for (;;) {
		const out = new Uint8Array(n * n * 4);
		for (let i = 0; i < n * n; i++) {
			out[i * 4] = Math.round((lx[i] / most) * 127.5 + 127.5);
			out[i * 4 + 1] = Math.round((ly[i] / most) * 127.5 + 127.5);
			out[i * 4 + 2] = Math.round(lg[i] * 255);
			out[i * 4 + 3] = 255;
		}
		levels.push(out);
		if (n === 1) break;
		const h = n / 2;
		const nx = new Float32Array(h * h);
		const ny = new Float32Array(h * h);
		const ng = new Float32Array(h * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < h; x++) {
				const i = y * 2 * n + x * 2;
				nx[y * h + x] = (lx[i] + lx[i + 1] + lx[i + n] + lx[i + n + 1]) / 4;
				ny[y * h + x] = (ly[i] + ly[i + 1] + ly[i + n] + ly[i + n + 1]) / 4;
				ng[y * h + x] = (lg[i] + lg[i + 1] + lg[i + n] + lg[i + n + 1]) / 4;
			}
		lx = nx;
		ly = ny;
		lg = ng;
		n = h;
	}
	return levels;
}

/** The wave texture's grain, 0 to 1 a texel, tiling: see waveSlopeMaps. */
function grainMap(size: number): Float32Array {
	const hash = (x: number, y: number, k: number) => {
		let t = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177) | 0;
		t = Math.imul(t ^ (t >>> 13), 1103515245);
		return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
	};
	// Value noise of `cells` a side across the tile, so it tiles.
	const value = (x: number, y: number, cells: number, k: number) => {
		const fx = (x / size) * cells;
		const fy = (y / size) * cells;
		const x0 = Math.floor(fx);
		const y0 = Math.floor(fy);
		const ease = (t: number) => t * t * (3 - 2 * t);
		const u = ease(fx - x0);
		const v = ease(fy - y0);
		const at = (cx: number, cy: number) => hash(cx % cells, cy % cells, k);
		const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * u;
		const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * u;
		return a + (b - a) * v;
	};
	const out = new Float32Array(size * size);
	let lo = Infinity;
	let hi = -Infinity;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const g = 0.55 * value(x, y, 8, 1) + 0.3 * value(x, y, 32, 2) + 0.15 * hash(x, y, 3);
			out[y * size + x] = g;
			lo = Math.min(lo, g);
			hi = Math.max(hi, g);
		}
	for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / Math.max(hi - lo, 1e-6);
	return out;
}
