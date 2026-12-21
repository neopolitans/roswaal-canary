/**
 * What of the ground gives CrackedLava's halo (viewport/terrainGlow.ts):
 * the triangles with CrackedLava on them, those that only blend some in
 * too, and the box round them, for the glow's rectangle and its reach.
 */

import { describe, expect, it } from "vitest";

import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import {
	lavaBoxes,
	lavaSpheres,
	terrainLava,
} from "../src/extensions/placeEditor/app/viewport/terrainGlow.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { gridOf } from "./terrainGrids.js";

const ROCK = TERRAIN_MATERIALS.indexOf("Rock");
const LAVA = TERRAIN_MATERIALS.indexOf("CrackedLava");

/** One chunk of flat ground 32 studs up, CrackedLava from `from` voxels along x. */
function ground(from: number) {
	const grid = gridOf([0, 0, 0], [0, 0, 0], (x, y) =>
		y < 8 ? { m: x >= from ? LAVA : ROCK, q: 255 } : { m: AIR, q: 0 },
	);
	const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
	return new TerrainMesher(grid, looks).mesh("0,0,0")!;
}

describe("CrackedLava terrain's halo", () => {
	it("is of no block without CrackedLava", () => {
		expect(terrainLava(ground(99))).toBeNull();
	});

	it("is of the CrackedLava's triangles alone, its border's with them, and their box", () => {
		const block = ground(24);
		const lava = terrainLava(block)!;
		expect(lava.indices.length).toBeGreaterThan(0);
		expect(lava.indices.length % 3).toBe(0);
		expect(lava.indices.length).toBeLessThan(block.indices.length / 2);
		// From a voxel or so before x 96, where Rock blends into it, to the chunk's end.
		expect(lava.min[0]).toBeGreaterThan(86);
		expect(lava.min[0]).toBeLessThan(97);
		expect(lava.max[0]).toBe(block.max[0]);
		const parts = new Float32Array(12).fill(7);
		const boxes = lavaBoxes(parts, [lava]);
		expect([...boxes.subarray(0, 12)]).toEqual([...parts]);
		expect(boxes[12]).toBeCloseTo(lava.max[0] - lava.min[0], 3);
		expect(boxes[21]).toBeCloseTo((lava.max[0] + lava.min[0]) / 2, 3);
		const [x, , , r] = lavaSpheres([lava]);
		expect(x).toBeCloseTo((lava.max[0] + lava.min[0]) / 2, 3);
		expect(r).toBeGreaterThan((lava.max[0] - lava.min[0]) / 2);
	});
});
