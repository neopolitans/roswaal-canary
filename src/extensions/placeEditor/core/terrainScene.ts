/**
 * A place's Terrain as the 3D view draws it: what the scene says of it, the
 * colours and materials its voxels are drawn in, and its chunks' surfaces
 * (`terrainMesh.ts`) packed into the vertices the renderers draw parts from.
 *
 * The scene carries only a key and what kind of terrain it is; the grid
 * itself, megabytes of it, is asked for once by the viewer
 * (`GET /place/terrain`) and asked for again only when the key changes, so
 * an edit elsewhere in the place never meshes the terrain again.
 *
 * Terrain is drawn by Roswaal's own mesher and shaders, from the voxels and
 * colours the file holds; nothing of Roblox's terrain is used.
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import {
	decodeMaterialColors,
	decodeTerrainMaterials,
	TERRAIN_MATERIALS,
} from "../../../core/rbx/terrain.js";
import { MATERIALS, materialIndex } from "./materials.js";
import { SCENE_STRIDE } from "./scene.js";
import {
	CHUNK_STUDS,
	ChunkCache,
	type ChunkMesh,
	meshChunk,
	surfaceChunks,
	type TerrainSource,
	terrainSource,
} from "./terrainMesh.js";

/** What a scene says of its Terrain. */
export interface SceneTerrain {
	/**
	 * The grid and its colours, hashed: the viewer asks for the grid again
	 * only when this changes.
	 */
	key: string;
	/**
	 * "voxels", a grid drawn; "empty", none; "expanded", Expanded Terrain,
	 * whose voxels the file does not hold in its grid; "legacy", the block
	 * terrain before 2015, not drawn.
	 */
	kind: "voxels" | "empty" | "expanded" | "legacy";
	/** The grid's bytes. */
	bytes: number;
}

/** Each property's bytes, hashed once a value: edits elsewhere hold the same arrays. */
const hashes = new WeakMap<Uint8Array, number>();

/** A quick 32-bit hash of `bytes` (FNV-1a over words), kept for the array. */
export function bytesHash(bytes: Uint8Array): number {
	const had = hashes.get(bytes);
	if (had !== undefined) return had;
	let h = 0x811c9dc5 ^ bytes.length;
	const words = Math.floor(bytes.length / 4);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (let i = 0; i < words; i++) h = Math.imul(h ^ view.getUint32(i * 4, true), 0x01000193);
	for (let i = words * 4; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
	h >>>= 0;
	hashes.set(bytes, h);
	return h;
}

const bytesProp = (inst: RbxInstance, name: string): Uint8Array | null => {
	const v = inst.props.get(name)?.value;
	return v instanceof Uint8Array ? v : null;
};

/** Workspace's Terrain, the first. */
export function terrainOf(workspace: RbxInstance | undefined): RbxInstance | undefined {
	return workspace?.children.find((c) => c.className === "Terrain");
}

/** The block terrain's grids, before smooth terrain. */
const LEGACY_GRIDS = ["ClusterGrid", "ClusterGridV2", "ClusterGridV3"];

/** What the scene says of `workspace`'s Terrain; none where it has none. */
export function sceneTerrain(workspace: RbxInstance | undefined): SceneTerrain | undefined {
	const terrain = terrainOf(workspace);
	if (!terrain) return undefined;
	const grid = bytesProp(terrain, "SmoothGrid") ?? new Uint8Array(0);
	const colors = bytesProp(terrain, "MaterialColors");
	const materials = bytesProp(terrain, "Materials");
	const key = [grid, colors, materials]
		.map((b) => (b ? `${b.length}.${bytesHash(b)}` : "-"))
		.join(":");
	let kind: SceneTerrain["kind"] = "voxels";
	if (grid.length > 0 && grid[0] === 3) kind = "expanded";
	else if (grid.length <= 2) {
		const legacy = LEGACY_GRIDS.some((name) => (bytesProp(terrain, name)?.length ?? 0) > 0);
		kind = legacy ? "legacy" : "empty";
	}
	return { key, kind, bytes: grid.length };
}

/** What the viewer is sent to draw a Terrain: its grid and the colours of its materials. */
export interface TerrainData {
	key: string;
	grid: Uint8Array;
	colors: Uint8Array | null;
	materials: Uint8Array | null;
}

/** `workspace`'s Terrain's grid and colours, copied out of the document for the viewer. */
export function terrainData(workspace: RbxInstance | undefined): TerrainData | null {
	const terrain = terrainOf(workspace);
	const summary = sceneTerrain(workspace);
	if (!terrain || !summary) return null;
	const copy = (b: Uint8Array | null) => (b ? b.slice() : null);
	return {
		key: summary.key,
		grid: copy(bytesProp(terrain, "SmoothGrid")) ?? new Uint8Array(0),
		colors: copy(bytesProp(terrain, "MaterialColors")),
		materials: copy(bytesProp(terrain, "Materials")),
	};
}

/**
 * How each grid material id is drawn: its row in `MATERIALS` and its colour,
 * sRGB bytes. Defaults from `Terrain.MaterialColors`; a material slot, or a
 * default `Terrain.Materials` recolours, from that. A MaterialVariant is not
 * drawn yet: a slot shows its base material in its tint.
 */
export interface TerrainLook {
	row: number;
	color: [number, number, number];
}

/** A colour where the file gives none: mid grey, the material's own tint over it. */
const NO_COLOR: [number, number, number] = [128, 128, 128];

export function terrainLooks(
	colors: Uint8Array | null,
	materials: Uint8Array | null,
): TerrainLook[] {
	const byColor = colors ? decodeMaterialColors(colors) : [];
	const looks: TerrainLook[] = Array.from({ length: 64 }, (_, id) => {
		const name = TERRAIN_MATERIALS[id];
		const row = name ? MATERIALS.findIndex((m) => m.name === name) : -1;
		return { row: Math.max(row, 0), color: byColor[id] ?? NO_COLOR };
	});
	for (const entry of (materials && decodeTerrainMaterials(materials)) ?? []) {
		if (entry.id < 2 || entry.id > 63) continue;
		looks[entry.id] = { row: materialIndex(entry.enumValue), color: entry.color };
	}
	return looks;
}

/**
 * A terrain vertex's normal, look and colour as one vertex's normal slot
 * carries them, so terrain draws with the parts' own vertex layout and
 * pipelines: x and y the normal folded onto an octahedron (unit length kept
 * by the shaders' unfolding), and z below -1.5, which no part's unit normal
 * reaches, as -(2 + packed): the material's row in the low six bits, then
 * the colour, six bits a channel. A whole number under 2^24, so a float holds
 * it exactly. The shaders read it in `shade` (WebGPU) and the vertex shader
 * (WebGL2).
 */
export function packTerrainLook(look: TerrainLook): number {
	const six = (c: number) => Math.round((Math.max(0, Math.min(255, c)) * 63) / 255);
	return (
		(look.row & 63) |
		(six(look.color[0]) << 6) |
		(six(look.color[1]) << 12) |
		(six(look.color[2]) << 18)
	);
}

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

/** A terrain row's id: none of the place's, so a click on terrain picks nothing. */
export const TERRAIN_ID = 0xffffffff;

/**
 * The row a terrain block is drawn with: the identity at `origin`, opaque
 * white, TERRAIN_ID, and a lit material's look (each vertex carries its own).
 */
export function terrainRow(origin: readonly number[]): Float32Array {
	const row = new Float32Array(SCENE_STRIDE);
	row.set([1, 0, 0, 0, 1, 0, 0, 0, 1, origin[0], origin[1], origin[2]]);
	const words = new Uint32Array(row.buffer);
	words[12] = 0xffffffff;
	words[13] = TERRAIN_ID;
	words[14] = Math.max(
		0,
		MATERIALS.findIndex((m) => m.name === "Grass"),
	);
	return row;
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
