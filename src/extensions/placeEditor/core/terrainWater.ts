/**
 * Terrain's water surface as triangles, chunk by chunk, from the voxels
 * `src/core/rbx/terrain.ts` reads: the surface where water meets air, the
 * top of a lake and its sides where they show, and how deep the water is
 * under each vertex, for the view to tint it by.
 *
 * The mesher is the solid surface's (`terrainMesh.ts`): Naive Surface Nets
 * after Gibson (1998), on the water's own occupancy, each cell's vertex
 * placed once at the mean of its edges' linear crossings. Only the edges
 * between a sample under water and one in the open (neither water nor past
 * half solid) are crossings, and only they make quads: where water meets
 * the solid ground it has no surface, as the ground hides it. No table of
 * shapes, no second pass over vertices, no solving.
 *
 * Water reaches into the shore. A solid voxel holds the liquid the grid
 * gives it (the shoreline escape, see FORMAT notes in terrain.ts); one with
 * none beside water takes its neighbours' water level, one voxel in, so the
 * surface runs on under the slope of the shore rather than stopping short of
 * it. The solid surface hides what passes under it.
 *
 * Depth: from each vertex straight down through the water to the first
 * sample that is not, capped at WATER_DEEPEST studs.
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
import { BLOCK_STUDS, blockOf, octahedron } from "./terrainBlocks.js";
import { CHUNK_STUDS, type ChunkCache, chunkKey, type TerrainSource } from "./terrainMesh.js";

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
export function waterChunks(source: TerrainSource): number[] {
	const states = new Map<string, WaterState>();
	for (const e of source.index.chunks)
		states.set(chunkKey(e.x, e.y, e.z), waterStateOf(source.bytes, e));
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

/**
 * One chunk's water surface. Positions are studs from the chunk's lowest
 * corner; normals unit length, outward into the air; `depth` the water under
 * each vertex, studs. Wound counter-clockwise seen from the air.
 */
export interface WaterMesh {
	x: number;
	y: number;
	z: number;
	positions: Float32Array;
	normals: Float32Array;
	depth: Float32Array;
	indices: Uint16Array;
}

const W = CHUNK_SIZE + 4;
const LEAD = 2;
const CELLS = CHUNK_SIZE + 1;
const ISO = 0.5;
const OCCUPANCY = new Float32Array(256);
// A loop, as terrainMesh.ts fills its own: see there.
for (let q = 0; q < 256; q++) OCCUPANCY[q] = Math.min(1, (q + 1) / 255);

const solid = new Float32Array(W * W * W);
const water = new Float32Array(W * W * W);
const shore = new Float32Array(W * W * W);
/** 1 under water, 2 in the open, 0 in solid ground. */
const side = new Uint8Array(W * W * W);
const cellVertex = new Int32Array(CELLS * CELLS * CELLS);
const outPositions = new Float32Array(CELLS * CELLS * CELLS * 3);
const outNormals = new Float32Array(CELLS * CELLS * CELLS * 3);
const outDepth = new Float32Array(CELLS * CELLS * CELLS);
const outIndices = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE * 3 * 6);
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
					const d = OCCUPANCY[chunk.uniform.occupancy];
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
							solid[to] = OCCUPANCY[occ[from]];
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

/** Solid samples beside water, with none of their own, take its level: one sample in, along x and z. */
function reachShore(): void {
	shore.set(water);
	for (let z = 1; z < W - 1; z++)
		for (let y = 0; y < W; y++) {
			let i = (z * W + y) * W + 1;
			for (let x = 1; x < W - 1; x++, i++) {
				if (solid[i] <= 0 || water[i] > 0) continue;
				shore[i] = Math.max(water[i - 1], water[i + 1], water[i - W * W], water[i + W * W]);
			}
		}
	for (let i = 0; i < side.length; i++) side[i] = shore[i] > 0 ? WET : solid[i] > ISO ? 0 : OPEN;
}

const CORNER = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, (k >> 2) & 1]);
const OTHER = [
	[1, 2],
	[2, 0],
	[0, 1],
];

/** Whether two samples' sides make a water surface between them: one under water, one in the open. */
const crosses = (a: number, b: number) => (a | b) === (WET | OPEN);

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
): WaterMesh | null {
	if (!fillWindow(cache, cx, cy, cz)) return null;
	reachShore();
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
				for (let a = 0; a < 3; a++) {
					const bit = 1 << a;
					for (let k = 0; k < 8; k++) {
						if (k & bit) continue;
						const ck = CORNER[k];
						const i0 = base + ck[0] + ck[1] * W + ck[2] * W * W;
						const i1 = i0 + step[a];
						if (!crosses(side[i0], side[i1])) continue;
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
				outPositions[v * 3] = (x + px + 0.5) * VOXEL_STUDS;
				outPositions[v * 3 + 1] = (y + py + 0.5) * VOXEL_STUDS;
				outPositions[v * 3 + 2] = (z + pz + 0.5) * VOXEL_STUDS;
				outNormals[v * 3] = nx / len;
				outNormals[v * 3 + 1] = ny / len;
				outNormals[v * 3 + 2] = nz / len;
				outDepth[v] = depthUnder(cache, cx, cy, cz, x + Math.round(px), y + py, z + Math.round(pz));
			}
	if (vertices === 0) return null;
	let n = 0;
	const cellAt = (x: number, y: number, z: number) => ((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1);
	const cellStep = [1, CELLS, CELLS * CELLS];
	for (let z = 0; z < CHUNK_SIZE; z++)
		for (let y = 0; y < CHUNK_SIZE; y++)
			for (let x = 0; x < CHUNK_SIZE; x++) {
				const i = at(x, y, z);
				const here = side[i];
				if (here === 0) continue;
				for (let a = 0; a < 3; a++) {
					if (!crosses(here, side[i + step[a]])) continue;
					const inside = here === WET;
					const [b, c] = OTHER[a];
					const v = cellAt(x, y, z);
					const q0 = cellVertex[v - cellStep[b] - cellStep[c]];
					const q1 = cellVertex[v - cellStep[c]];
					const q2 = cellVertex[v];
					const q3 = cellVertex[v - cellStep[b]];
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
	return {
		x: cx,
		y: cy,
		z: cz,
		positions: outPositions.slice(0, vertices * 3),
		normals: outNormals.slice(0, vertices * 3),
		depth: outDepth.slice(0, vertices),
		indices: outIndices.slice(0, n),
	};
}

function dist2(a: number, b: number): number {
	const dx = outPositions[a * 3] - outPositions[b * 3];
	const dy = outPositions[a * 3 + 1] - outPositions[b * 3 + 1];
	const dz = outPositions[a * 3 + 2] - outPositions[b * 3 + 2];
	return dx * dx + dy * dy + dz * dz;
}

/** Whether voxel (x, y, z) of `chunk`'s grid, its own coordinates, is under water. */
function wetIn(
	cache: ChunkCache,
	cx: number,
	cy: number,
	cz: number,
	x: number,
	y: number,
	z: number,
) {
	const chunk = cache.get(cx, cy, cz);
	if (!chunk) return false;
	if (chunk.uniform) return chunk.uniform.material === WATER;
	const i = voxelIndex(x, y, z);
	if (chunk.material![i] === WATER) return true;
	const l = chunk.liquid?.[i];
	return !!l;
}

/**
 * Studs of water under a vertex at sample height `sy` over sample column
 * (sx, sz), the chunk's own coordinates: down the window first, then down
 * the chunks below.
 */
function depthUnder(
	cache: ChunkCache,
	cx: number,
	cy: number,
	cz: number,
	sx: number,
	sy: number,
	sz: number,
): number {
	const most = WATER_DEEPEST / VOXEL_STUDS;
	const x = Math.max(-LEAD, Math.min(CHUNK_SIZE + LEAD - 1, sx));
	const z = Math.max(-LEAD, Math.min(CHUNK_SIZE + LEAD - 1, sz));
	let k = Math.floor(sy);
	const lowest = Math.floor(sy - most);
	while (k >= -LEAD && k > lowest && side[at(x, k, z)] === WET) k--;
	if (k < -LEAD && k > lowest) {
		// On down through the chunks under this one, a chunk at a time.
		const gx = cx * CHUNK_SIZE + x;
		const gz = cz * CHUNK_SIZE + z;
		const lx = ((gx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
		const lz = ((gz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
		const ox = Math.floor(gx / CHUNK_SIZE);
		const oz = Math.floor(gz / CHUNK_SIZE);
		let g = cy * CHUNK_SIZE + k;
		while (g > cy * CHUNK_SIZE + lowest) {
			const oy = Math.floor(g / CHUNK_SIZE);
			const ly = g - oy * CHUNK_SIZE;
			const chunk = cache.get(ox, oy, oz);
			if (chunk?.uniform?.material === WATER) {
				g -= ly + 1;
				continue;
			}
			if (!wetIn(cache, ox, oy, oz, lx, ly, lz)) break;
			g--;
		}
		k = g - cy * CHUNK_SIZE;
	}
	return Math.max(0, Math.min(most, sy - (k + 0.5))) * VOXEL_STUDS;
}

/** A water vertex: position (world studs), normal folded (x, y), depth. */
export const WATER_VERTEX = 6;

/** One block of water as the view draws it: one draw, positions in the world. */
export interface WaterBlock {
	key: string;
	vertices: Float32Array;
	indices: Uint32Array;
	min: [number, number, number];
	max: [number, number, number];
	triangles: number;
}

/** Chunk meshes packed into one block's vertices. */
export function packWaterBlock(key: string, meshes: readonly WaterMesh[]): WaterBlock {
	let vertexCount = 0;
	let indexCount = 0;
	for (const m of meshes) {
		vertexCount += m.depth.length;
		indexCount += m.indices.length;
	}
	const vertices = new Float32Array(vertexCount * WATER_VERTEX);
	const indices = new Uint32Array(indexCount);
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	let v = 0;
	let i = 0;
	for (const m of meshes) {
		const off = [m.x * CHUNK_STUDS, m.y * CHUNK_STUDS, m.z * CHUNK_STUDS];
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
	}
	return { key, vertices, indices, min, max, triangles: indexCount / 3 };
}

/**
 * A grid's water, block by block: the blocks it has, and each one meshed
 * as asked. Shares the solid mesher's grid and unpacked chunks.
 */
export class WaterMesher {
	/** Each block's water chunks, [x, y, z] triples, by the block's key. */
	readonly blocks = new Map<string, { at: [number, number, number]; chunks: number[] }>();

	constructor(
		source: TerrainSource,
		private readonly cache: ChunkCache,
	) {
		const list = waterChunks(source);
		for (let i = 0; i < list.length; i += 3) {
			const at: [number, number, number] = [
				blockOf(list[i]),
				blockOf(list[i + 1]),
				blockOf(list[i + 2]),
			];
			const key = at.join();
			let block = this.blocks.get(key);
			if (!block) this.blocks.set(key, (block = { at, chunks: [] }));
			block.chunks.push(list[i], list[i + 1], list[i + 2]);
		}
	}

	/** The blocks, as the loader lists them. */
	list(): { key: string; at: number[]; chunks: number }[] {
		return [...this.blocks].map(([key, b]) => ({ key, at: b.at, chunks: b.chunks.length / 3 }));
	}

	/** Block `key`'s water surface, or null where it has none. */
	mesh(key: string): WaterBlock | null {
		const block = this.blocks.get(key);
		if (!block) return null;
		const meshes: WaterMesh[] = [];
		const { chunks } = block;
		for (let i = 0; i < chunks.length; i += 3) {
			const m = meshWaterChunk(this.cache, chunks[i], chunks[i + 1], chunks[i + 2]);
			if (m) meshes.push(m);
		}
		if (meshes.length === 0) return null;
		return packWaterBlock(key, meshes);
	}
}

/** Studs a side of a water block: the solid blocks'. */
export const WATER_BLOCK_STUDS = BLOCK_STUDS;

/**
 * Whether `eye` is under water: the nearest of the water's surfaces
 * straight above it faces up, as a lake's top does seen from inside it.
 * Only blocks over the eye are looked at.
 */
export function underWater(blocks: Iterable<WaterBlock>, eye: readonly number[]): boolean {
	const [ex, ey, ez] = eye;
	let nearest = Infinity;
	let up = false;
	for (const b of blocks) {
		if (ex < b.min[0] || ex > b.max[0] || ez < b.min[2] || ez > b.max[2] || b.max[1] < ey) continue;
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
			if (y < ey || y >= nearest) continue;
			nearest = y;
			// The face's way, from its winding: counter-clockwise seen from the air.
			const e1 = [bx - ax, v[c + 1] - v[a + 1], bz - az];
			const e2 = [qx - ax, v[d + 1] - v[a + 1], qz - az];
			up = e1[2] * e2[0] - e1[0] * e2[2] > 0;
		}
	}
	return up;
}

/**
 * Roswaal's own tiling wave texture: the slopes of a sum of twenty-four waves
 * whose whole numbers of crests across fit the tile, so it tiles, each of a
 * fixed random direction and phase, larger waves steeper. x and y slopes in
 * red and green (0.5 flat), every mip level made by averaging, for a mipmapped
 * RGBA8 texture.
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
	const levels: Uint8Array[] = [];
	let n = size;
	let lx = sx;
	let ly = sy;
	for (;;) {
		const out = new Uint8Array(n * n * 4);
		for (let i = 0; i < n * n; i++) {
			out[i * 4] = Math.round((lx[i] / most) * 127.5 + 127.5);
			out[i * 4 + 1] = Math.round((ly[i] / most) * 127.5 + 127.5);
			out[i * 4 + 2] = 128;
			out[i * 4 + 3] = 255;
		}
		levels.push(out);
		if (n === 1) break;
		const h = n / 2;
		const nx = new Float32Array(h * h);
		const ny = new Float32Array(h * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < h; x++) {
				const i = y * 2 * n + x * 2;
				nx[y * h + x] = (lx[i] + lx[i + 1] + lx[i + n] + lx[i + n + 1]) / 4;
				ny[y * h + x] = (ly[i] + ly[i + 1] + ly[i + n] + ly[i + n + 1]) / 4;
			}
		lx = nx;
		ly = ny;
		n = h;
	}
	return levels;
}
