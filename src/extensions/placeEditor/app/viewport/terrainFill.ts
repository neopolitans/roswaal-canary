/**
 * What Terrain fills of the light grid's cells, for its paths to the lights
 * (occupancy.ts): a light behind a hill no longer shines through it. A
 * terrain voxel and an occupancy cell are the same 4-stud cube on the same
 * grid, so each cell takes its voxel's solid occupancy as it is, Water none.
 *
 * The voxels are the terrain worker's: each chunk's are asked for the first
 * time a region of the occupancy window reaches it, and the window is
 * uploaded again once they come (`changed`). Until then the light passes,
 * as it did before terrain was read. Only chunks near the camera are held,
 * the most lately used, a byte a voxel.
 */

import { CHUNK_SIZE } from "../../../../core/rbx/terrain.js";

/** A chunk's fill: a byte a voxel (x fastest, then z, then y, as the grid's), or one byte for all. */
export type ChunkFill = Uint8Array | number;

/** Chunks held at most: a little over the window's 3 x 3 x 3 and its margins, 32 kB each. */
const HELD = 96;

export class TerrainFill {
	private readonly held = new Map<string, ChunkFill>();
	private readonly asked = new Set<string>();

	constructor(
		/** Asks for chunks' fills, [x, y, z] triples; `put` is called with each. */
		private readonly ask: (chunks: number[]) => void,
		/** Told when chunks come in: the window is uploaded again. */
		readonly changed: () => void,
	) {}

	/** Chunks' fills come in. */
	put(chunks: number[], fills: ChunkFill[]): void {
		for (let i = 0; i < fills.length; i++) {
			const key = `${chunks[i * 3]},${chunks[i * 3 + 1]},${chunks[i * 3 + 2]}`;
			this.asked.delete(key);
			this.held.delete(key);
			this.held.set(key, fills[i]);
			if (this.held.size > HELD) {
				const oldest = this.held.keys().next().value;
				if (oldest !== undefined) this.held.delete(oldest);
			}
		}
		if (fills.length > 0) this.changed();
	}

	/**
	 * Adds terrain's share of each cell from `min`, `count` along x, y and z,
	 * to `fill` (0 to 1 each, x fastest, then y, then z, as Occupancy.region
	 * lays it out). Chunks not yet come in are asked for and add nothing.
	 */
	addTo(fill: Float32Array, min: readonly number[], count: readonly number[]): void {
		const [nx, ny, nz] = count;
		const n = CHUNK_SIZE;
		const lo = min.map((v) => Math.floor(v / n));
		const hi = min.map((v, a) => Math.floor((v + count[a] - 1) / n));
		const want: number[] = [];
		for (let cz = lo[2]; cz <= hi[2]; cz++)
			for (let cy = lo[1]; cy <= hi[1]; cy++)
				for (let cx = lo[0]; cx <= hi[0]; cx++) {
					const key = `${cx},${cy},${cz}`;
					const chunk = this.held.get(key);
					if (chunk === undefined) {
						if (!this.asked.has(key)) {
							this.asked.add(key);
							want.push(cx, cy, cz);
						}
						continue;
					}
					if (chunk === 0) continue;
					// The cells of the region in this chunk.
					const x0 = Math.max(min[0], cx * n);
					const x1 = Math.min(min[0] + nx, cx * n + n);
					const y0 = Math.max(min[1], cy * n);
					const y1 = Math.min(min[1] + ny, cy * n + n);
					const z0 = Math.max(min[2], cz * n);
					const z1 = Math.min(min[2] + nz, cz * n + n);
					for (let z = z0; z < z1; z++)
						for (let y = y0; y < y1; y++) {
							const row = ((z - min[2]) * ny + (y - min[1])) * nx - min[0];
							if (typeof chunk === "number") {
								const f = chunk / 255;
								for (let x = x0; x < x1; x++) fill[row + x] += f;
								continue;
							}
							const from = ((y - cy * n) * n + (z - cz * n)) * n - cx * n;
							for (let x = x0; x < x1; x++) fill[row + x] += chunk[from + x] / 255;
						}
				}
		if (want.length > 0) this.ask(want);
	}
}
