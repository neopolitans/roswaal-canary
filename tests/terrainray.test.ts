/**
 * Where Insert Object's centre ray meets Terrain (terrainRay.ts), so a new
 * part rests on the ground as on a part: a walk cell by cell through the
 * voxels' samples, the crossing placed by one interpolation, the chunks
 * read as the walk reaches them, and the host's route that answers it.
 */

import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	CHUNK_VOXELS,
	encodeSmoothGrid,
	type TerrainChunk,
	voxelIndex,
} from "../src/core/rbx/terrain.js";
import {
	INSERT_DISTANCE,
	insertSpot,
	nearerHit,
} from "../src/extensions/placeEditor/app/viewport/insertSpot.js";
import {
	type TerrainChunks,
	terrainChunks,
	terrainRayHit,
} from "../src/extensions/placeEditor/core/terrainRay.js";
import { ApiSession } from "../src/server/routes.js";

const GRASS = 2;
const WATER = 1;

/**
 * One chunk at the origin: `fill(y)` gives each layer of voxels its
 * material and stored occupancy (255 full), or none for Air.
 */
function layered(fill: (y: number) => [number, number] | null): Uint8Array {
	const material = new Uint8Array(CHUNK_VOXELS);
	const occupancy = new Uint8Array(CHUNK_VOXELS);
	for (let y = 0; y < 32; y++) {
		const layer = fill(y);
		if (!layer) continue;
		for (let z = 0; z < 32; z++)
			for (let x = 0; x < 32; x++) {
				material[voxelIndex(x, y, z)] = layer[0];
				occupancy[voxelIndex(x, y, z)] = layer[1];
			}
	}
	const chunk: TerrainChunk = {
		x: 0,
		y: 0,
		z: 0,
		uniform: null,
		material,
		occupancy,
		liquid: null,
	};
	return encodeSmoothGrid({ version: 1, chunkShift: 5, chunks: [chunk] });
}

/** Ground three voxels deep: full to 12 studs, its surface half way between samples at 10 and 14. */
const ground = () => layered((y) => (y < 3 ? [GRASS, 255] : null));

describe("a ray meeting Terrain", () => {
	it("stops on the ground's surface, looking up", () => {
		const hit = terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, -1, 0], 40);
		expect(hit?.t).toBeCloseTo(18, 6);
		expect(hit?.normal[0]).toBeCloseTo(0, 6);
		expect(hit?.normal[1]).toBeCloseTo(1, 6);
		expect(hit?.normal[2]).toBeCloseTo(0, 6);
	});

	it("places the crossing in a half-full top voxel by its occupancy", () => {
		// The top layer stored 127: 128/255 full, so the crossing is just above its sample at 10.
		const grid = layered((y) => (y < 2 ? [GRASS, 255] : y === 2 ? [GRASS, 127] : null));
		const hit = terrainRayHit(terrainChunks(grid), [64, 30, 64], [0, -1, 0], 40);
		const y = 30 - hit!.t;
		expect(y).toBeGreaterThan(10);
		expect(y).toBeCloseTo(14 - 4 * (0.5 / (128 / 255)), 6);
	});

	it("meets it slanting, at the same height, with t in lengths of the direction given", () => {
		const dir = [3, -4, 0];
		const hit = terrainRayHit(terrainChunks(ground()), [40, 32, 64], dir, 10);
		// Down 20 studs to y 12: t 5 of a direction 5 long.
		expect(hit?.t).toBeCloseTo(5, 6);
		expect(hit?.normal[1]).toBeCloseTo(1, 6);
	});

	it("passes through water and air, and stops at `max`", () => {
		const wet = layered((y) => (y < 3 ? [WATER, 255] : null));
		expect(terrainRayHit(terrainChunks(wet), [64, 30, 64], [0, -1, 0], 40)).toBeNull();
		expect(terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, -1, 0], 17)).toBeNull();
		// Out where the grid has no chunk.
		expect(terrainRayHit(terrainChunks(ground()), [-200, 30, 64], [0, -1, 0], 40)).toBeNull();
		expect(terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, 0, 0], 40)).toBeNull();
	});

	it("reads only the chunks the walk reaches", () => {
		const asked = new Set<string>();
		const all = terrainChunks(ground());
		const counting: TerrainChunks = {
			get(x, y, z) {
				asked.add(`${x},${y},${z}`);
				return all.get(x, y, z);
			},
		};
		terrainRayHit(counting, [64, 30, 64], [0, -1, 0], 40);
		// The samples round the ray, in the chunk below and the empty one it starts beside.
		expect([...asked].every((k) => /^0,[0-]/.test(k) || k === "0,0,0")).toBe(true);
		expect(asked.size).toBeLessThanOrEqual(2);
	});
});

describe("a part put on Terrain", () => {
	it("rests on whichever the centre ray meets first, part or Terrain", () => {
		const part = { t: 9, normal: [0, 1, 0] };
		const terrain = { t: 6, normal: [0, 1, 0] };
		expect(nearerHit(part, terrain)).toBe(terrain);
		expect(nearerHit({ t: 3, normal: [0, 1, 0] }, terrain)?.t).toBe(3);
		expect(nearerHit(null, terrain)).toBe(terrain);
		expect(nearerHit(part, null)).toBe(part);
		expect(nearerHit(null, null)).toBeNull();
	});

	it("sits a part on the ground the ray met", () => {
		const eye = [64, 30, 64];
		const down = [0, -1, 0];
		const hit = terrainRayHit(terrainChunks(ground()), eye, down, INSERT_DISTANCE + 10);
		// 18 studs down: past INSERT_DISTANCE, so out at it instead.
		expect(insertSpot(eye, down, hit, [4, 1, 2], 0)).toEqual([64, 30 - INSERT_DISTANCE, 64]);
		const near = terrainRayHit(terrainChunks(ground()), [64, 20, 64], down, INSERT_DISTANCE);
		const at = insertSpot([64, 20, 64], down, near, [4, 1, 2], 0);
		expect(at[1]).toBeCloseTo(12.5, 6);
	});
});

describe("the terrain hit route", () => {
	let root: string | undefined;
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
		root = undefined;
	});

	it("answers where a ray meets the place's Terrain, none past `max`, and 409 for an old stamp", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-terrain-hit-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await copyFile(
			path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl"),
			path.join(root, "place.rbxl"),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		const { stamp } = (await session.handle("GET", "/place")) as { stamp: string };
		// Straight down from over the region onto a hillside, whose surface is
		// at y 94 there (found by stepping down the field a twentieth at a time).
		const ask = (max: string) =>
			session.handle("GET", "/place/terrain/hit", {
				query: { stamp, from: "0,200,0", dir: "0,-1,0", max },
			}) as Promise<{ hit: { t: number; normal: number[] } | null }>;
		const answer = await ask("256");
		expect(answer.hit?.t).toBeCloseTo(106, 1);
		// Out of the slope: up, and down it.
		const n = answer.hit!.normal;
		expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 6);
		expect(n[1]).toBeGreaterThan(0);
		expect((await ask(String(answer.hit!.t - 1))).hit).toBeNull();
		await expect(
			session.handle("GET", "/place/terrain/hit", {
				query: { stamp: "old", from: "0,0,0", dir: "0,-1,0", max: "1" },
			}),
		).rejects.toThrow(/changed/);
		await expect(
			session.handle("GET", "/place/terrain/hit", {
				query: { stamp, from: "0,0", dir: "0,-1,0", max: "1" },
			}),
		).rejects.toThrow(/x,y,z/);
	});
});
