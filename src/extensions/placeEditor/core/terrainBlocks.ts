/**
 * Terrain's chunks packed into the blocks the 3D view draws, each a draw of
 * the parts' own vertex layout: what the terrain worker runs, kept apart
 * from the scene's modules so the worker carries only the mesher.
 */

import {
	CHUNK_STUDS,
	ChunkCache,
	type ChunkMesh,
	meshChunk,
	surfaceChunks,
	type TerrainSource,
	terrainSource,
} from "./terrainMesh.js";

/** The normal's z for a packed look. */
export const terrainNormalZ = (packed: number): number => -(2 + packed);

/** A unit normal folded onto an octahedron, x and y in -1 to 1. */
export function octahedron(nx: number, ny: number, nz: number): [number, number] {
	const l1 = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
	const x = nx / l1;
	const y = ny / l1;
	if (nz >= 0) return [x, y];
	return [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)];
}

/** `octahedron` unfolded, as the shaders unfold it. */
export function unfold(x: number, y: number): [number, number, number] {
	let nx = x;
	let ny = y;
	const nz = 1 - Math.abs(x) - Math.abs(y);
	const t = Math.max(-nz, 0);
	nx += nx >= 0 ? -t : t;
	ny += ny >= 0 ? -t : t;
	const len = Math.hypot(nx, ny, nz) || 1;
	return [nx / len, ny / len, nz / len];
}

/** Chunks a side in each of the view's terrain draws: a block of them drawn as one. */
export const BLOCK_CHUNKS = 2;
/** Studs a side of a block. */
export const BLOCK_STUDS = BLOCK_CHUNKS * CHUNK_STUDS;

/** The block a chunk is drawn in. */
export const blockOf = (c: number): number => Math.floor(c / BLOCK_CHUNKS);

/**
 * One block of terrain as the view draws it: one draw, one row. Its row is
 * the identity at the block's lowest corner, so its vertices are studs from
 * there; `min`/`max` bound it in the world.
 */
export interface TerrainBlock {
	key: string;
	/** The block's lowest corner, studs. */
	origin: [number, number, number];
	vertices: Float32Array;
	indices: Uint32Array;
	min: [number, number, number];
	max: [number, number, number];
	triangles: number;
	/** The rows in MATERIALS its vertices are drawn as. */
	rows: number[];
}

/**
 * Chunk meshes packed into one block's vertices, `packed[id]` each material's
 * look (see `packTerrainLook`).
 */
export function packBlock(
	key: string,
	origin: [number, number, number],
	meshes: readonly ChunkMesh[],
	packed: ArrayLike<number>,
): TerrainBlock {
	let vertexCount = 0;
	let indexCount = 0;
	for (const m of meshes) {
		vertexCount += m.materials.length;
		indexCount += m.indices.length;
	}
	const vertices = new Float32Array(vertexCount * 6);
	const indices = new Uint32Array(indexCount);
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	let v = 0;
	let i = 0;
	const z = new Float64Array(64);
	for (let id = 0; id < 64; id++) z[id] = terrainNormalZ(packed[id] ?? 0);
	for (const m of meshes) {
		const off = [
			m.x * CHUNK_STUDS - origin[0],
			m.y * CHUNK_STUDS - origin[1],
			m.z * CHUNK_STUDS - origin[2],
		];
		const first = v;
		const count = m.materials.length;
		for (let k = 0; k < count; k++, v++) {
			for (let a = 0; a < 3; a++) {
				const p = m.positions[k * 3 + a] + off[a];
				vertices[v * 6 + a] = p;
				const w = p + origin[a];
				if (w < min[a]) min[a] = w;
				if (w > max[a]) max[a] = w;
			}
			const [ox, oy] = octahedron(m.normals[k * 3], m.normals[k * 3 + 1], m.normals[k * 3 + 2]);
			vertices[v * 6 + 3] = ox;
			vertices[v * 6 + 4] = oy;
			vertices[v * 6 + 5] = z[m.materials[k]];
		}
		for (let k = 0; k < m.indices.length; k++) indices[i++] = m.indices[k] + first;
	}
	const ids = new Set<number>();
	for (const m of meshes) for (const id of m.materials) ids.add(id);
	const rows = [...new Set([...ids].map((id) => (packed[id] ?? 0) & 63))].sort((a, b) => a - b);
	return { key, origin, vertices, indices, min, max, triangles: indexCount / 3, rows };
}

/**
 * A grid ready to be meshed block by block: indexed once, its chunks
 * unpacked as their blocks are meshed. Used by the place editor's terrain
 * worker, and on the page where there is no worker.
 */
export class TerrainMesher {
	private readonly source: TerrainSource;
	private readonly cache: ChunkCache;
	/** Each block's surface chunks, [x, y, z] triples, by the block's key. */
	readonly blocks = new Map<string, { at: [number, number, number]; chunks: number[] }>();

	constructor(
		grid: Uint8Array,
		private readonly packed: ArrayLike<number>,
	) {
		this.source = terrainSource(grid);
		this.cache = new ChunkCache(this.source);
		const list = surfaceChunks(this.source);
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

	/** The grid material ids its voxels hold, Air and Water left out, read from its runs. */
	materials(): number[] {
		const seen = new Set<number>();
		const { bytes } = this.source;
		for (const entry of this.source.index.chunks) {
			let o = entry.start;
			while (o < entry.end) {
				const lead = bytes[o++];
				seen.add(lead & 0x3f);
				if (lead & 0x40) o++;
				if (lead & 0x80) {
					if (bytes[o++] === 0) o++;
				}
			}
		}
		seen.delete(0);
		seen.delete(1);
		return [...seen].sort((a, b) => a - b);
	}

	/** How many chunks the grid holds. */
	get chunks(): number {
		return this.source.index.chunks.length;
	}

	/** Block `key`'s surface, or null where none of its chunks has any. */
	mesh(key: string): TerrainBlock | null {
		const block = this.blocks.get(key);
		if (!block) return null;
		const meshes: ChunkMesh[] = [];
		const { chunks } = block;
		for (let i = 0; i < chunks.length; i += 3) {
			const m = meshChunk(this.cache, chunks[i], chunks[i + 1], chunks[i + 2]);
			if (m) meshes.push(m);
		}
		if (meshes.length === 0) return null;
		const origin = block.at.map((b) => b * BLOCK_STUDS) as [number, number, number];
		return packBlock(key, origin, meshes, this.packed);
	}
}
