/**
 * Terrain in the light grid's paths to lights (app/viewport/terrainFill.ts):
 * each occupancy cell takes its voxel's solid share, asked of the worker
 * once and added to what parts fill.
 */

import { describe, expect, it } from "vitest";

import { AIR, TERRAIN_MATERIALS, WATER } from "../src/core/rbx/terrain.js";
import { Occupancy } from "../src/extensions/placeEditor/app/viewport/occupancy.js";
import {
	type ChunkFill,
	TerrainFill,
} from "../src/extensions/placeEditor/app/viewport/terrainFill.js";
import type { PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { gridOf } from "./terrainGrids.js";

const rock = TERRAIN_MATERIALS.indexOf("Rock");

/** Rock below y 10 voxels, Water from there to 14, over one chunk; half-full Rock at y 10. */
const grid = gridOf([0, 0, 0], [0, 0, 0], (_x, y) => {
	if (y < 10) return { m: rock, q: 255 };
	if (y === 10) return { m: rock, q: 126 };
	if (y < 14) return { m: WATER, q: 255 };
	return { m: AIR, q: 0 };
});

describe("terrain's share of the light grid's cells", () => {
	const mesher = new TerrainMesher(
		grid,
		Uint32Array.from(terrainLooks(null, null), packTerrainLook),
	);

	it("reads each voxel's solid share, Water and Air none, and none where the grid has no chunk", () => {
		const fill = mesher.fill(0, 0, 0) as Uint8Array;
		const at = (x: number, y: number, z: number) => fill[(y * 32 + z) * 32 + x];
		expect(at(3, 5, 7)).toBe(255);
		expect(at(3, 10, 7)).toBe(127);
		expect(at(3, 12, 7)).toBe(0);
		expect(at(3, 20, 7)).toBe(0);
		expect(mesher.fill(5, 5, 5)).toBe(0);
	});

	it("adds them to what parts fill once the worker has answered, and asks once", async () => {
		const asked: number[][] = [];
		let changed = 0;
		const cells: TerrainFill = new TerrainFill(
			(chunks) => {
				asked.push(chunks);
				const fills: ChunkFill[] = [];
				for (let i = 0; i < chunks.length; i += 3)
					fills.push(mesher.fill(chunks[i], chunks[i + 1], chunks[i + 2]));
				queueMicrotask(() => cells.put(chunks, fills));
			},
			() => changed++,
		);
		const none = { data: new Float32Array(0), count: 0 };
		const empty = {
			kinds: new Proxy({}, { get: () => none }),
			translucent: new Proxy({}, { get: () => none }),
		} as unknown as PlaceScene;
		const occ = new Occupancy();
		occ.terrain = cells;
		// Before the answer: nothing; asked for the chunk the region reaches.
		expect(occ.region([2, 8, 2], [2, 4, 1])).toEqual(new Uint8Array(8));
		expect(asked).toEqual([[0, 0, 0]]);
		await Promise.resolve();
		expect(changed).toBe(1);
		// Rows y 8 and 9 full, 10 half, 11 water.
		expect([...occ.region([2, 8, 2], [2, 4, 1])]).toEqual([255, 255, 255, 255, 127, 127, 0, 0]);
		occ.region([0, 0, 0], [4, 4, 4]);
		expect(asked).toHaveLength(1);
		expect(Occupancy.fromScene(empty, cells).terrain).toBe(cells);
	});
});
