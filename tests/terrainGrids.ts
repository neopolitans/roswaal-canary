/** Terrain grids built voxel by voxel for the tests, written as Studio writes them. */

import {
	AIR,
	CHUNK_SIZE,
	CHUNK_VOXELS,
	encodeSmoothGrid,
	type TerrainChunk,
	voxelIndex,
} from "../src/core/rbx/terrain.js";

/** A voxel's material and occupancy, and the water in one of ground. */
export type Voxel = { m: number; q: number; wet?: number };
export type Field = (x: number, y: number, z: number) => Voxel;

/** A grid of the chunks from `lo` to `hi` (chunk indices, inclusive), each voxel as `field` has it. */
export function gridOf(lo: number[], hi: number[], field: Field): Uint8Array {
	const chunks: TerrainChunk[] = [];
	for (let cx = lo[0]; cx <= hi[0]; cx++)
		for (let cy = lo[1]; cy <= hi[1]; cy++)
			for (let cz = lo[2]; cz <= hi[2]; cz++) {
				const material = new Uint8Array(CHUNK_VOXELS);
				const occupancy = new Uint8Array(CHUNK_VOXELS);
				let liquid: Uint8Array | null = null;
				for (let y = 0; y < CHUNK_SIZE; y++)
					for (let z = 0; z < CHUNK_SIZE; z++)
						for (let x = 0; x < CHUNK_SIZE; x++) {
							const v = field(cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z);
							const i = voxelIndex(x, y, z);
							material[i] = v.m;
							occupancy[i] = v.m === AIR ? 0 : v.q;
							if (v.wet) {
								liquid ??= new Uint8Array(CHUNK_VOXELS);
								liquid[i] = v.wet;
							}
						}
				chunks.push({ x: cx, y: cy, z: cz, uniform: null, material, occupancy, liquid });
			}
	return encodeSmoothGrid({ version: 1, chunkShift: 5, chunks });
}
