/**
 * Terrain's voxels, as `Terrain.SmoothGrid` keeps them.
 *
 * The grid is a version byte (1), the log2 of a chunk's side (5: chunks of
 * 32 x 32 x 32 voxels, each voxel 4 studs), then the chunks one after
 * another. Each chunk starts with its index: three signed 32-bit integers,
 * big-endian, their bytes interleaved (x's top byte, y's, z's, then the next
 * byte of each); the first chunk's index is absolute, every later one is the
 * step from the chunk before. Its voxels follow in runs, x fastest, then z,
 * then y. A run's lead byte holds the material in its low six bits; bit 6
 * says an occupancy byte follows, bit 7 that a count byte follows (the run's
 * length less one). A count of 0 after bit 7 is an escape: one more byte
 * follows, the liquid in that one voxel, which a solid voxel holds where water
 * meets the shore. Air has no occupancy; a solid voxel without the byte is
 * full.
 *
 * Worked out from files saved by Studio and checked voxel by voxel against
 * what Studio's `ReadVoxelChannels` returns for the same place; the run
 * scheme matches the public description in Arseny Kapoulkine's "Voxel
 * terrain: storage" (zeux.io, 2017). Only the format is read here: how
 * terrain is drawn is Roswaal's own.
 *
 * Expanded Terrain keeps its voxels elsewhere (`VoxelGridAssetContentMap`,
 * or an uploaded asset once published); its SmoothGrid is a header alone,
 * version 3, and reads as no chunks.
 */

import { RbxError } from "./dom.js";

/** Voxels along a chunk's side. */
export const CHUNK_SIZE = 32;
/** Voxels in a chunk. */
export const CHUNK_VOXELS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE;
/** A voxel's side, in studs. */
export const VOXEL_STUDS = 4;

/**
 * Terrain's default materials by the id the grid stores, which is also their
 * order in `Terrain.MaterialColors` (Air and Water have no colour there). Each
 * is the Enum.Material item of that name. Ids 23 to 63 are material slots a
 * place sets up itself (`Terrain:SetMaterialSlot`): a base material, a
 * MaterialVariant and a tint, which `Terrain.Materials` lists by id along with
 * the defaults it changes.
 */
export const TERRAIN_MATERIALS = [
	"Air",
	"Water",
	"Grass",
	"Slate",
	"Concrete",
	"Brick",
	"Sand",
	"WoodPlanks",
	"Rock",
	"Glacier",
	"Snow",
	"Sandstone",
	"Mud",
	"Basalt",
	"Ground",
	"CrackedLava",
	"Asphalt",
	"Cobblestone",
	"Ice",
	"LeafyGrass",
	"Salt",
	"Limestone",
	"Pavement",
] as const;

/** Ids a grid can store: six bits. */
export const MATERIAL_SLOTS = 64;

export const AIR = 0;
export const WATER = 1;

/**
 * One chunk. Occupancy is the byte the grid stores, 255 where it stores none
 * (a full voxel) and 0 for Air; `occupancyFraction` turns it into what Studio
 * reports. A Water voxel's occupancy is its water. `liquid` is the water in
 * solid voxels, as stored (255 full), and is absent where the chunk has none.
 *
 * A chunk that is one material at one occupancy throughout keeps no arrays:
 * `uniform` says what it is, and `material`/`occupancy` are null. Most of a
 * large grid is such chunks, all Air or all rock.
 */
export interface TerrainChunk {
	/** The chunk's index; its voxels start at `index * CHUNK_SIZE * VOXEL_STUDS` studs. */
	x: number;
	y: number;
	z: number;
	uniform: { material: number; occupancy: number } | null;
	material: Uint8Array | null;
	occupancy: Uint8Array | null;
	liquid: Uint8Array | null;
}

export interface SmoothGrid {
	version: number;
	/** log2 of a chunk's side; 5 in every grid seen. */
	chunkShift: number;
	chunks: TerrainChunk[];
}

/** A voxel's place in its chunk's arrays: x fastest, then z, then y. */
export const voxelIndex = (x: number, y: number, z: number): number =>
	(y * CHUNK_SIZE + z) * CHUNK_SIZE + x;

/**
 * A voxel's occupancy as Studio reports it, 0 to 1: Air is empty; otherwise
 * the stored byte plus one, in 255ths, so 254 is as full as no byte at all
 * (kept as 255).
 */
export const occupancyFraction = (material: number, q: number): number =>
	material === AIR ? 0 : Math.min(1, (q + 1) / 255);

/** Neither empty nor full. */
const isPartial = (material: number, q: number) => material !== AIR && q < 254;

const readIndex = (b: Uint8Array, o: number): [number, number, number] => {
	const at = (k: number) =>
		(b[o + k] << 24) | (b[o + 3 + k] << 16) | (b[o + 6 + k] << 8) | b[o + 9 + k];
	return [at(0), at(1), at(2)];
};

/**
 * A chunk found in the grid, not yet read: where its runs are, and what the
 * runs alone say of it. `kind` is "air" when every run is Air, "solid" when
 * every run is a full solid voxel (no water, no occupancy byte), else "mixed".
 * A renderer reads only the chunks a surface can pass through: mixed ones,
 * and air or solid ones beside a chunk of the other kind.
 */
export interface ChunkEntry {
	x: number;
	y: number;
	z: number;
	/** The first byte of its runs, and the byte after the last. */
	start: number;
	end: number;
	kind: "air" | "solid" | "mixed";
	runs: number;
}

export interface SmoothGridIndex {
	version: number;
	/** log2 of a chunk's side; 5 in every grid seen. */
	chunkShift: number;
	chunks: ChunkEntry[];
}

/**
 * Finds every chunk in a grid without unpacking its voxels: one pass over the
 * bytes, nothing allocated per voxel. Throws `RbxError` for a grid it cannot
 * read.
 */
export function indexSmoothGrid(bytes: Uint8Array): SmoothGridIndex {
	if (bytes.length === 0) return { version: 0, chunkShift: 0, chunks: [] };
	if (bytes.length < 2) throw new RbxError("the terrain grid is cut short");
	const version = bytes[0];
	const chunkShift = bytes[1];
	if (version !== 1) {
		// Expanded Terrain's header, with its voxels kept elsewhere.
		if (bytes.length <= 3) return { version, chunkShift, chunks: [] };
		throw new RbxError(`terrain grid version ${version} is not one Roswaal reads`);
	}
	if (chunkShift !== 5)
		throw new RbxError(`terrain chunks of 2^${chunkShift} voxels are not ones Roswaal reads`);

	const chunks: ChunkEntry[] = [];
	let o = 2;
	let cx = 0;
	let cy = 0;
	let cz = 0;
	while (o < bytes.length) {
		if (o + 12 > bytes.length) throw new RbxError("the terrain grid is cut short");
		const [dx, dy, dz] = readIndex(bytes, o);
		o += 12;
		if (chunks.length === 0) [cx, cy, cz] = [dx, dy, dz];
		else [cx, cy, cz] = [cx + dx, cy + dy, cz + dz];
		const start = o;
		let n = 0;
		let runs = 0;
		let air = true;
		let solid = true;
		while (n < CHUNK_VOXELS) {
			if (o >= bytes.length) throw new RbxError("the terrain grid is cut short");
			const lead = bytes[o++];
			const m = lead & 0x3f;
			if (lead & 0x40) {
				o++;
				solid = false;
			}
			let count = 1;
			if (lead & 0x80) {
				const c = bytes[o++];
				if (c === 0) {
					o++;
					solid = false;
				} else count = c + 1;
			}
			if (m !== AIR) air = false;
			if (m <= WATER) solid = false;
			n += count;
			runs++;
		}
		if (n !== CHUNK_VOXELS) throw new RbxError("a terrain run passes its chunk's end");
		if (o > bytes.length) throw new RbxError("the terrain grid is cut short");
		chunks.push({
			x: cx,
			y: cy,
			z: cz,
			start,
			end: o,
			kind: air ? "air" : solid ? "solid" : "mixed",
			runs,
		});
	}
	return { version, chunkShift, chunks };
}

/** Unpacks one chunk the index found. */
export function decodeChunk(bytes: Uint8Array, entry: ChunkEntry): TerrainChunk {
	const { x, y, z } = entry;
	let o = entry.start;
	if (entry.runs === 1) {
		const lead = bytes[o];
		const m = lead & 0x3f;
		const q = lead & 0x40 ? bytes[o + 1] : m === AIR ? 0 : 255;
		return {
			x,
			y,
			z,
			uniform: { material: m, occupancy: q },
			material: null,
			occupancy: null,
			liquid: null,
		};
	}
	const material = new Uint8Array(CHUNK_VOXELS);
	const occupancy = new Uint8Array(CHUNK_VOXELS);
	let liquid: Uint8Array | null = null;
	let n = 0;
	let same = true;
	let first = -1;
	while (n < CHUNK_VOXELS) {
		const lead = bytes[o++];
		const m = lead & 0x3f;
		let q = m === AIR ? 0 : 255;
		if (lead & 0x40) q = bytes[o++];
		let count = 1;
		if (lead & 0x80) {
			const c = bytes[o++];
			if (c === 0) {
				liquid ??= new Uint8Array(CHUNK_VOXELS);
				liquid[n] = bytes[o++];
			} else count = c + 1;
		}
		const key = (m << 8) | q;
		if (first < 0) first = key;
		else if (key !== first) same = false;
		material.fill(m, n, n + count);
		occupancy.fill(q, n, n + count);
		n += count;
	}
	if (same && !liquid)
		return {
			x,
			y,
			z,
			uniform: { material: material[0], occupancy: occupancy[0] },
			material: null,
			occupancy: null,
			liquid: null,
		};
	return { x, y, z, uniform: null, material, occupancy, liquid };
}

/**
 * Reads a whole SmoothGrid, every chunk unpacked. For a large grid prefer
 * `indexSmoothGrid` and `decodeChunk` for the chunks needed. Throws
 * `RbxError` for a grid it cannot read.
 */
export function decodeSmoothGrid(bytes: Uint8Array): SmoothGrid {
	const index = indexSmoothGrid(bytes);
	return {
		version: index.version,
		chunkShift: index.chunkShift,
		chunks: index.chunks.map((entry) => decodeChunk(bytes, entry)),
	};
}

const writeIndex = (out: number[], x: number, y: number, z: number) => {
	for (let k = 3; k >= 0; k--)
		out.push((x >>> (8 * k)) & 0xff, (y >>> (8 * k)) & 0xff, (z >>> (8 * k)) & 0xff);
};

/**
 * Writes a grid back, as Studio writes one: each run as long as it can be (at
 * most 256), the liquid escape for each wet voxel alone.
 */
export function encodeSmoothGrid(grid: SmoothGrid): Uint8Array {
	if (grid.version !== 1)
		return new Uint8Array(grid.version ? [grid.version, grid.chunkShift] : []);
	const out: number[] = [1, grid.chunkShift];
	let px = 0;
	let py = 0;
	let pz = 0;
	grid.chunks.forEach((c, i) => {
		if (i === 0) writeIndex(out, c.x, c.y, c.z);
		else writeIndex(out, c.x - px, c.y - py, c.z - pz);
		[px, py, pz] = [c.x, c.y, c.z];
		const run = (m: number, q: number, count: number, wet: number) => {
			const full = m === AIR ? q === 0 : q === 255;
			let lead = m;
			if (!full) lead |= 0x40;
			if (count > 1 || wet) lead |= 0x80;
			out.push(lead);
			if (!full) out.push(q);
			if (wet) out.push(0, wet);
			else if (count > 1) out.push(count - 1);
		};
		if (c.uniform) {
			for (let n = 0; n < CHUNK_VOXELS; n += 256)
				run(c.uniform.material, c.uniform.occupancy, 256, 0);
			return;
		}
		const mat = c.material!;
		const occ = c.occupancy!;
		const wet = c.liquid;
		let n = 0;
		while (n < CHUNK_VOXELS) {
			if (wet?.[n]) {
				run(mat[n], occ[n], 1, wet[n]);
				n++;
				continue;
			}
			let end = n + 1;
			while (
				end < CHUNK_VOXELS &&
				end - n < 256 &&
				mat[end] === mat[n] &&
				occ[end] === occ[n] &&
				!wet?.[end]
			)
				end++;
			run(mat[n], occ[n], end - n, 0);
			n = end;
		}
	});
	return Uint8Array.from(out);
}

export interface TerrainStats {
	chunks: number;
	/** Chunks that are all one material at one occupancy. */
	uniformChunks: number;
	/** Voxels of each material, by id (0 to 63); Air included. */
	voxels: number[];
	/** Solid voxels holding water too. */
	wetVoxels: number;
	/** Voxels neither empty nor full. */
	partialVoxels: number;
	/** The smallest and largest chunk index on each axis, or null for no chunks. */
	bounds: { min: [number, number, number]; max: [number, number, number] } | null;
}

/** Counts what a grid holds. */
export function terrainStats(grid: SmoothGrid): TerrainStats {
	const voxels: number[] = new Array(MATERIAL_SLOTS).fill(0);
	let uniformChunks = 0;
	let wetVoxels = 0;
	let partialVoxels = 0;
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (const c of grid.chunks) {
		[c.x, c.y, c.z].forEach((v, k) => {
			min[k] = Math.min(min[k], v);
			max[k] = Math.max(max[k], v);
		});
		if (c.uniform) {
			uniformChunks++;
			voxels[c.uniform.material] += CHUNK_VOXELS;
			if (isPartial(c.uniform.material, c.uniform.occupancy)) partialVoxels += CHUNK_VOXELS;
			continue;
		}
		const occ = c.occupancy!;
		c.material!.forEach((m, i) => {
			voxels[m]++;
			if (isPartial(m, occ[i])) partialVoxels++;
		});
		if (c.liquid) for (const w of c.liquid) if (w) wetVoxels++;
	}
	return {
		chunks: grid.chunks.length,
		uniformChunks,
		voxels,
		wetVoxels,
		partialVoxels,
		bounds: grid.chunks.length ? { min, max } : null,
	};
}

/**
 * The colours `Terrain.MaterialColors` gives each material, by id, as
 * [r, g, b] bytes; Air and Water, which the property has no colour for, are
 * null. Sixty-nine bytes, three per id, as rbx-dom documents.
 */
export function decodeMaterialColors(bytes: Uint8Array): ([number, number, number] | null)[] {
	return TERRAIN_MATERIALS.map((_, id) =>
		id < 2 || id * 3 + 2 >= bytes.length
			? null
			: [bytes[id * 3], bytes[id * 3 + 1], bytes[id * 3 + 2]],
	);
}

export interface TerrainMaterialEntry {
	/** The grid's material id: a default (2-22) or a slot (23-63). */
	id: number;
	/** Its colour, or a slot's tint. */
	color: [number, number, number];
	/** The Enum.Material item's value: the material itself, or a slot's base. */
	enumValue: number;
	/** The MaterialVariant drawn in its place, or "" for the material itself. */
	variant: string;
}

/**
 * `Terrain.Materials`: a version (1), a count, then for each material its id,
 * colour, Enum.Material value and MaterialVariant name, little-endian. Read
 * off Studio's files; null where the bytes are not in that shape. Material
 * slots are listed here too, by their id.
 */
export function decodeTerrainMaterials(bytes: Uint8Array): TerrainMaterialEntry[] | null {
	if (bytes.length < 8) return null;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(0, true) !== 1) return null;
	const n = view.getUint32(4, true);
	const entries: TerrainMaterialEntry[] = [];
	let o = 8;
	const text = new TextDecoder();
	for (let i = 0; i < n; i++) {
		if (o + 15 > bytes.length) return null;
		const id = view.getUint32(o, true);
		const color: [number, number, number] = [bytes[o + 4], bytes[o + 5], bytes[o + 6]];
		const enumValue = view.getUint32(o + 7, true);
		const len = view.getUint32(o + 11, true);
		o += 15;
		if (o + len > bytes.length) return null;
		entries.push({ id, color, enumValue, variant: text.decode(bytes.subarray(o, o + len)) });
		o += len;
	}
	return o === bytes.length ? entries : null;
}
