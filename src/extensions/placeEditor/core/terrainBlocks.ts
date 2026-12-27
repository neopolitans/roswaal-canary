/**
 * Terrain's chunks packed into the blocks the 3D view draws, each a draw of
 * the parts' own vertex layout: what the terrain worker runs, kept apart
 * from the scene's modules so the worker carries only the mesher.
 */

import { AIR, TERRAIN_MATERIALS, WATER } from "../../../core/rbx/terrain.js";
import {
	ChunkPyramid,
	type LevelNodes,
	levelNodes,
	meshLevelChunk,
	nodeStuds,
	parseNodeKey,
	voxelStuds,
} from "./terrainLod.js";
import {
	CHUNK_STUDS,
	ChunkCache,
	type ChunkMesh,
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
 * there; `min`/`max` bound it in the world. A node of a coarser level
 * (terrainLod.ts) is drawn as a block is.
 */
export interface TerrainBlock {
	key: string;
	/** Its level of detail: 0 the voxels' own (terrainLod.ts). */
	level: number;
	/** The block's lowest corner, studs. */
	origin: [number, number, number];
	vertices: Float32Array;
	/**
	 * Two words a vertex for blending materials across a triangle (see
	 * BLEND_ONE): the second and third materials' looks, and which of the
	 * three this vertex is.
	 */
	blend: Uint32Array;
	indices: Uint32Array;
	min: [number, number, number];
	max: [number, number, number];
	triangles: number;
	/** Of those, the skirts' along its open edges. */
	skirts: number;
	/** The rows in MATERIALS its vertices are drawn as. */
	rows: number[];
}

/**
 * A vertex's corner in its blend word: 0 to 2, which of its triangle's
 * materials it is, for a triangle whose vertices differ; BLEND_ONE, one
 * material, for one whose vertices are all of one.
 */
export const BLEND_ONE = 3;
/** The corner's place in the blend's first word, past the look's 24 bits. */
export const BLEND_SHIFT = 24;
/**
 * A skirt's lower vertex: its level plus one in the blend's second word,
 * past the look's 24 bits, in three bits; 0 for every other vertex. The five
 * above them are how many 32nds of `skirtStuds(level)` it hangs short by
 * (`skirtShort`). Terrain's own shaders light it as the surface vertex above
 * it, that far up its normal: a skirt seen through a crack between levels was in the ground's
 * shadow and its sky's, and showed as dark dots along the border.
 */
export const SKIRT_SHIFT = 24;

/** Positions welded to whole eighths of a stud, for finding edges two chunks share. */
const WELD = 8;
/** The offset keeping a welded coordinate positive, in eighths: well past a skirt or a chunk's border. */
const WELD_OFF = 4096;

/** How many 32nds a skirt of `full` studs hangs short by to hang `length` at most: never none of it. */
export const skirtShort = (length: number, full: number): number =>
	Math.min(31, Math.max(0, Math.ceil(32 - (32 * length) / full)));

/**
 * How far each of `edge`'s vertices may hang its skirt, to `skirt` studs:
 * half way to the ground's other face, where one is behind it nearer than
 * that. Ground can be a sheet a stud thick (a shelf under a lake, a bridge):
 * a whole skirt went through it and stood out of the far side as a wall.
 * It is looked for among the block's vertices within two skirts of its sides,
 * where the open edges are, and within a voxel of straight behind.
 */
function skirtRoom(
	edge: readonly number[],
	pos: Float32Array,
	nrm: Float32Array,
	skirt: number,
): Map<number, number> {
	const near = skirt / 2;
	const cell = (v: number, a: number) => Math.floor(pos[v * 3 + a] / skirt);
	const keyOf = (x: number, y: number, z: number) => (x * 4096 + y) * 4096 + z;
	const cells = new Map<number, number[]>();
	const low = [Infinity, Infinity, Infinity];
	const high = [-Infinity, -Infinity, -Infinity];
	for (const v of edge)
		for (let a = 0; a < 3; a++) {
			low[a] = Math.min(low[a], pos[v * 3 + a]);
			high[a] = Math.max(high[a], pos[v * 3 + a]);
		}
	const inner = (v: number) =>
		[0, 1, 2].every(
			(a) => pos[v * 3 + a] > low[a] + skirt * 2 && pos[v * 3 + a] < high[a] - skirt * 2,
		);
	for (let v = 0; v < pos.length / 3; v++) {
		if (inner(v)) continue;
		const key = keyOf(cell(v, 0), cell(v, 1), cell(v, 2));
		const list = cells.get(key);
		if (list) list.push(v);
		else cells.set(key, [v]);
	}
	const room = new Map<number, number>();
	for (const v of edge) {
		const [nx, ny, nz] = [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]];
		const [cx, cy, cz] = [cell(v, 0), cell(v, 1), cell(v, 2)];
		let least = skirt;
		for (let x = cx - 1; x <= cx + 1; x++)
			for (let y = cy - 1; y <= cy + 1; y++)
				for (let z = cz - 1; z <= cz + 1; z++)
					for (const u of cells.get(keyOf(x, y, z)) ?? []) {
						// Only a face turned the other way: not this one, further along.
						if (nx * nrm[u * 3] + ny * nrm[u * 3 + 1] + nz * nrm[u * 3 + 2] > -0.2) continue;
						const dx = pos[u * 3] - pos[v * 3];
						const dy = pos[u * 3 + 1] - pos[v * 3 + 1];
						const dz = pos[u * 3 + 2] - pos[v * 3 + 2];
						const behind = -(nx * dx + ny * dy + nz * dz);
						if (behind < 0 || behind >= least) continue;
						const aside = dx * dx + dy * dy + dz * dz - behind * behind;
						if (aside < near * near) least = behind;
					}
		if (least < skirt) room.set(v, least / 2);
	}
	return room;
}

/**
 * Each vertex's first twin: the first vertex at its place (within an
 * eighth of a stud), so the chunks of a block, each with its own copy of
 * the vertices on their shared side, meet edge to edge.
 */
function weld(pos: Float32Array): Int32Array {
	const count = pos.length / 3;
	const out = new Int32Array(count);
	const seen = new Map<number, number>();
	const span = 2 ** 17;
	for (let v = 0; v < count; v++) {
		const q = (a: number) => Math.round(pos[v * 3 + a] * WELD) + WELD_OFF;
		const key = (q(0) * span + q(1)) * span + q(2);
		const had = seen.get(key);
		if (had === undefined) {
			seen.set(key, v);
			out[v] = v;
		} else out[v] = had;
	}
	return out;
}

const GRASS = TERRAIN_MATERIALS.indexOf("Grass");
const GROUND = TERRAIN_MATERIALS.indexOf("Ground");
/** How upright a face of Grass is before it is bare: its normal's y, half of Studio's green there. */
const GRASS_HOLDS = 0.42;

/**
 * The material a vertex is drawn in: its own, but Grass on a steep slope is
 * bare earth, as Studio draws it. Fitted to Studio's capture of a mountain
 * valley against the slopes its raycasts gave (21 Dec 2026): under a normal
 * of 0.2 none of it is green, at 0.42 half, past 0.6 all but a little; its
 * colour there is Ground's to a few levels, and Ground itself is the same at
 * every slope. What the ground is, to a raycast or a script, is unchanged.
 */
export function drawnMaterial(id: number, up: number): number {
	return id === GRASS && up < GRASS_HOLDS ? GROUND : id;
}

/**
 * Chunk meshes packed into one block's vertices, `packed[id]` each material's
 * look (see `packTerrainLook`).
 *
 * A triangle whose three vertices are of one material is drawn in it; one
 * whose vertices differ is given three vertices of its own, each carrying
 * the triangle's materials (up to three) and which of them it is, and the
 * shader blends them by how near each corner a pixel is: a soft border a
 * voxel wide in place of a hard one along the triangles' edges.
 *
 * Each open edge of the block's surface, where a neighbour's surface takes
 * over, hangs a skirt into the ground, `skirt` studs along the inverse of
 * its vertices' normals: where the neighbour is drawn at another level of
 * detail its surface stops short of this one's, and the skirt fills the gap
 * (skirts, as in Ulrich's "Rendering Massive Terrains using Chunked Level
 * of Detail Control", SIGGRAPH 2002). None for a skirt of 0, and shorter
 * where the ground is thinner than that (`skirtRoom`).
 */
export function packBlock(
	key: string,
	origin: [number, number, number],
	meshes: readonly ChunkMesh[],
	packed: ArrayLike<number>,
	level = 0,
	skirt = 0,
): TerrainBlock {
	let vertexCount = 0;
	let indexCount = 0;
	for (const m of meshes) {
		vertexCount += m.materials.length;
		indexCount += m.indices.length;
	}
	// The chunks' vertices gathered, studs from the block's corner.
	const pos = new Float32Array(vertexCount * 3);
	const nrm = new Float32Array(vertexCount * 3);
	const mat = new Uint8Array(vertexCount);
	const tri = new Uint32Array(indexCount);
	{
		let v = 0;
		let i = 0;
		for (const m of meshes) {
			const side = m.side ?? CHUNK_STUDS;
			const off = [m.x * side - origin[0], m.y * side - origin[1], m.z * side - origin[2]];
			const first = v;
			const count = m.materials.length;
			for (let k = 0; k < count; k++, v++) {
				for (let a = 0; a < 3; a++) {
					pos[v * 3 + a] = m.positions[k * 3 + a] + off[a];
					nrm[v * 3 + a] = m.normals[k * 3 + a];
				}
				mat[v] = drawnMaterial(m.materials[k], m.normals[k * 3 + 1]);
			}
			for (let k = 0; k < m.indices.length; k++) tri[i++] = m.indices[k] + first;
		}
	}
	const triCount = indexCount / 3;
	const look = (id: number) => (packed[id] ?? 0) & 0xffffff;
	// Triangles whose vertices differ in material: three vertices of their own each.
	let mixed = 0;
	for (let t = 0; t < triCount; t++) {
		const m0 = mat[tri[t * 3]];
		if (mat[tri[t * 3 + 1]] !== m0 || mat[tri[t * 3 + 2]] !== m0) mixed++;
	}
	// The open edges: each edge's twin keys, one way round, struck out when met the other way.
	const open = new Map<number, number>();
	if (skirt > 0) {
		const twin = weld(pos);
		const span = 2 ** 24;
		for (let t = 0; t < triCount; t++)
			for (let e = 0; e < 3; e++) {
				const a = twin[tri[t * 3 + e]];
				const b = twin[tri[t * 3 + ((e + 1) % 3)]];
				if (a === b) continue;
				const back = b * span + a;
				if (open.has(back)) open.delete(back);
				else open.set(a * span + b, t * 3 + e);
			}
	}
	const outCount = vertexCount + mixed * 3 + open.size * 2;
	const vertices = new Float32Array(outCount * 6);
	const blend = new Uint32Array(outCount * 2);
	const indices = new Uint32Array(indexCount + open.size * 6);
	const zOf = new Float64Array(64);
	for (let id = 0; id < 64; id++) zOf[id] = terrainNormalZ(packed[id] ?? 0);
	// Each gathered vertex's normal, folded.
	const fold = new Float32Array(vertexCount * 2);
	for (let v = 0; v < vertexCount; v++) {
		const [ox, oy] = octahedron(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
		fold[v * 2] = ox;
		fold[v * 2 + 1] = oy;
	}
	/** Vertex `to` written as gathered vertex `from`, drawn in material `id`, its blend words given. */
	const put = (to: number, from: number, id: number, b0: number, b1: number, drop = 0) => {
		for (let a = 0; a < 3; a++) vertices[to * 6 + a] = pos[from * 3 + a] - nrm[from * 3 + a] * drop;
		vertices[to * 6 + 3] = fold[from * 2];
		vertices[to * 6 + 4] = fold[from * 2 + 1];
		vertices[to * 6 + 5] = zOf[id];
		blend[to * 2] = b0 >>> 0;
		blend[to * 2 + 1] = b1 >>> 0;
	};
	for (let v = 0; v < vertexCount; v++)
		put(v, v, mat[v], look(mat[v]) | (BLEND_ONE << BLEND_SHIFT), 0);
	// Each triangle's vertices as written, and where each came from.
	const outTri = indices.subarray(0, indexCount);
	const source = new Uint32Array(outCount);
	for (let v = 0; v < vertexCount; v++) source[v] = v;
	let next = vertexCount;
	const slots = [0, 0, 0];
	for (let t = 0; t < triCount; t++) {
		const v0 = tri[t * 3];
		const v1 = tri[t * 3 + 1];
		const v2 = tri[t * 3 + 2];
		const m0 = mat[v0];
		if (mat[v1] === m0 && mat[v2] === m0) {
			outTri[t * 3] = v0;
			outTri[t * 3 + 1] = v1;
			outTri[t * 3 + 2] = v2;
			continue;
		}
		// Its materials, the first vertex's first; each vertex the slot of its own.
		let used = 1;
		slots[0] = m0;
		for (const v of [v1, v2]) if (!slots.slice(0, used).includes(mat[v])) slots[used++] = mat[v];
		const second = look(slots[1]);
		const third = look(used > 2 ? slots[2] : slots[1]);
		for (let k = 0; k < 3; k++) {
			const from = tri[t * 3 + k];
			const corner = slots.indexOf(mat[from]);
			put(next, from, m0, second | (corner << BLEND_SHIFT), third);
			source[next] = from;
			outTri[t * 3 + k] = next++;
		}
	}
	// A skirt down from each open edge: two triangles, facing out of the block.
	const edge = new Set<number>();
	for (const at of open.values()) {
		edge.add(tri[at]);
		edge.add(tri[at - (at % 3) + ((at + 1) % 3)]);
	}
	const room = skirtRoom([...edge], pos, nrm, skirt);
	let i = indexCount;
	for (const at of open.values()) {
		const t = Math.floor(at / 3);
		const e = at % 3;
		const a = outTri[t * 3 + e];
		const b = outTri[t * 3 + ((e + 1) % 3)];
		for (const [to, from] of [
			[next, a],
			[next + 1, b],
		]) {
			const short = skirtShort(room.get(source[from]) ?? skirt, skirt);
			put(
				to,
				source[from],
				0,
				blend[from * 2],
				(blend[from * 2 + 1] & 0xffffff) | (((short << 3) | (level + 1)) << SKIRT_SHIFT),
				(skirt * (32 - short)) / 32,
			);
			// Its look as the vertex's above it.
			vertices[to * 6 + 5] = vertices[from * 6 + 5];
		}
		indices[i++] = b;
		indices[i++] = a;
		indices[i++] = next;
		indices[i++] = b;
		indices[i++] = next;
		indices[i++] = next + 1;
		next += 2;
	}
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (let v = 0; v < outCount; v++)
		for (let a = 0; a < 3; a++) {
			const w = vertices[v * 6 + a] + origin[a];
			if (w < min[a]) min[a] = w;
			if (w > max[a]) max[a] = w;
		}
	const ids = new Set<number>(mat);
	const rows = [...new Set([...ids].map((id) => (packed[id] ?? 0) & 63))].sort((a, b) => a - b);
	return {
		key,
		level,
		origin,
		vertices,
		blend,
		indices,
		min,
		max,
		triangles: indices.length / 3,
		skirts: open.size * 2,
		rows,
	};
}

/** What finding one chunk takes, in a heap snapshot: its keys, its state and its nodes. */
const CHUNK_BYTES = 1700;

/**
 * A grid ready to be meshed node by node, at any level of detail: indexed
 * once, its chunks unpacked as their nodes are meshed. Used by the place
 * editor's terrain worker, and on the page where there is no worker.
 */
export class TerrainMesher {
	/** The grid indexed, and its chunks unpacked a while: the water's mesher reads them too (terrainWater.ts). */
	readonly source: TerrainSource;
	readonly cache: ChunkCache;
	/** Each chunk's coarser levels, for the ground and the water's coarser solid (terrainWater.ts). */
	readonly pyramid: ChunkPyramid;
	/** Each level's nodes (terrainLod.ts's levelNodes): their surface chunks, [x, y, z] triples, by key. */
	readonly levels: LevelNodes[];
	/** The level-0 nodes: the blocks, by key. */
	readonly blocks: LevelNodes;

	constructor(
		grid: Uint8Array,
		private readonly packed: ArrayLike<number>,
	) {
		this.source = terrainSource(grid);
		this.cache = new ChunkCache(this.source);
		this.pyramid = new ChunkPyramid(this.source, this.cache);
		this.levels = levelNodes(surfaceChunks(this.source));
		this.blocks = this.levels[0];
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

	/**
	 * Chunk (x, y, z)'s solid occupancy, a byte a voxel (0 to 255; Air and
	 * Water 0) in the grid's order, or one byte for a chunk all alike: what
	 * the light grid's cells are filled with (app/viewport/terrainFill.ts).
	 */
	fill(x: number, y: number, z: number): Uint8Array | number {
		const chunk = this.cache.get(x, y, z);
		if (!chunk) return 0;
		const solid = (m: number, q: number) =>
			m === AIR || m === WATER ? 0 : Math.round(Math.min(1, (q + 1) / 255) * 255);
		if (chunk.uniform) return solid(chunk.uniform.material, chunk.uniform.occupancy);
		const out = new Uint8Array(chunk.material!.length);
		const mats = chunk.material!;
		const occ = chunk.occupancy!;
		for (let i = 0; i < out.length; i++) out[i] = solid(mats[i], occ[i]);
		return out;
	}

	/** Bytes held to mesh from: the grid, where each chunk is, the chunks unpacked, and the coarser levels. */
	get bytes(): number {
		const where = this.chunks * CHUNK_BYTES;
		return this.source.bytes.byteLength + where + this.cache.bytes() + this.pyramid.bytes();
	}

	/** Bytes the coarser levels' samples take (terrainLod.ts's ChunkPyramid). */
	get pyramidBytes(): number {
		return this.pyramid.bytes();
	}

	/**
	 * Node `key`'s surface (a block's key, or a coarser level's: see
	 * terrainLod.ts's nodeKey), with its skirts; null where none of its
	 * chunks has any. `skirts` false leaves them off.
	 */
	mesh(key: string, skirts = true): TerrainBlock | null {
		const { level } = parseNodeKey(key);
		const node = this.levels[level]?.get(key);
		if (!node) return null;
		const meshes: ChunkMesh[] = [];
		const { chunks } = node;
		for (let i = 0; i < chunks.length; i += 3) {
			const m = meshLevelChunk(
				this.cache,
				this.pyramid,
				level,
				chunks[i],
				chunks[i + 1],
				chunks[i + 2],
			);
			if (m) meshes.push(m);
		}
		if (meshes.length === 0) return null;
		const side = nodeStuds(level);
		const origin = node.at.map((b) => b * side) as [number, number, number];
		return packBlock(key, origin, meshes, this.packed, level, skirts ? skirtStuds(level) : 0);
	}
}

/**
 * How far a level's skirts hang: two of its voxels, past where a coarser
 * neighbour's surface may lie. The shaders' vsTerrain works it out again
 * from the level as 8 << level, less what it hangs short by.
 */
export const skirtStuds = (level: number): number => 2 * voxelStuds(level);

/** Each level's nodes as the worker sends them to the page: x, y, z and chunks, four numbers a node. */
export function listLevels(mesher: TerrainMesher): Int32Array[] {
	return mesher.levels.map((nodes) => {
		const out = new Int32Array(nodes.size * 4);
		let i = 0;
		for (const n of nodes.values()) {
			out.set([n.at[0], n.at[1], n.at[2], n.chunks.length / 3], i);
			i += 4;
		}
		return out;
	});
}
