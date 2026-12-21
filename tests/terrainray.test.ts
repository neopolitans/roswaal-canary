/**
 * Where Insert Object's centre ray meets Terrain (terrainRay.ts), so a new
 * part rests on the ground as on a part: a walk cell by cell through the
 * voxels' samples to the triangles the mesher draws, the chunks
 * read as the walk reaches them, and the host's route that answers it.
 */

import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readRbx, walk } from "../src/core/rbx/index.js";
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
	ChunkCache,
	meshChunk,
	surfaceChunks,
	terrainSource,
} from "../src/extensions/placeEditor/core/terrainMesh.js";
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

/** Ground three voxels deep: full to 12 studs, its surface a full voxel over the last one's middle, 14. */
const ground = () => layered((y) => (y < 3 ? [GRASS, 255] : null));

describe("a ray meeting Terrain", () => {
	it("stops on the ground's surface, looking up", () => {
		const hit = terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, -1, 0], 40);
		expect(hit?.t).toBeCloseTo(16, 6);
		expect(hit?.normal[0]).toBeCloseTo(0, 6);
		expect(hit?.normal[1]).toBeCloseTo(1, 6);
		expect(hit?.normal[2]).toBeCloseTo(0, 6);
	});

	it("places the surface over a half-full top voxel by its occupancy", () => {
		// The top layer stored 127: 128/255 full, so as much of a voxel over its middle at 10.
		const grid = layered((y) => (y < 2 ? [GRASS, 255] : y === 2 ? [GRASS, 127] : null));
		const hit = terrainRayHit(terrainChunks(grid), [64, 30, 64], [0, -1, 0], 40);
		const y = 30 - hit!.t;
		expect(y).toBeCloseTo(10 + 4 * (128 / 255), 6);
	});

	it("meets it slanting, at the same height, with t in lengths of the direction given", () => {
		const dir = [3, -4, 0];
		const hit = terrainRayHit(terrainChunks(ground()), [40, 32, 64], dir, 10);
		// Down 18 studs to y 14: t 4.5 of a direction 5 long.
		expect(hit?.t).toBeCloseTo(4.5, 6);
		expect(hit?.normal[1]).toBeCloseTo(1, 6);
	});

	it("passes through water and air, and stops at `max`", () => {
		const wet = layered((y) => (y < 3 ? [WATER, 255] : null));
		expect(terrainRayHit(terrainChunks(wet), [64, 30, 64], [0, -1, 0], 40)).toBeNull();
		expect(terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, -1, 0], 15)).toBeNull();
		// Out where the grid has no chunk.
		expect(terrainRayHit(terrainChunks(ground()), [-200, 30, 64], [0, -1, 0], 40)).toBeNull();
		expect(terrainRayHit(terrainChunks(ground()), [64, 30, 64], [0, 0, 0], 40)).toBeNull();
	});

	it("meets the triangles drawn, on hills, from over them and from the side", async () => {
		const doc = readRbx(
			new Uint8Array(
				await readFile(path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl")),
			),
		);
		const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
		const grid = terrain.props.get("SmoothGrid")!.value as Uint8Array;
		const source = terrainSource(grid);
		const cache = new ChunkCache(source);
		const tris: number[][][] = [];
		const c = surfaceChunks(source);
		for (let i = 0; i < c.length; i += 3) {
			const m = meshChunk(cache, c[i], c[i + 1], c[i + 2]);
			if (!m) continue;
			const at = (v: number) => [0, 1, 2].map((a) => m.positions[v * 3 + a] + c[i + a] * 128);
			for (let t = 0; t < m.indices.length; t += 3)
				tris.push([at(m.indices[t]), at(m.indices[t + 1]), at(m.indices[t + 2])]);
		}
		/** The nearest front of any triangle along the ray, tried one and all. */
		const drawn = (from: number[], d: number[]) => {
			let best = Infinity;
			for (const [a, b, e] of tris) {
				const u = b.map((v, k) => v - a[k]);
				const w = e.map((v, k) => v - a[k]);
				const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
				const nd = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
				if (nd >= 0) continue;
				const t = a.reduce((s, v, k) => s + n[k] * (v - from[k]), 0) / nd;
				if (t < 0 || t >= best) continue;
				const p = from.map((v, k) => v + d[k] * t - a[k]);
				const dots = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
				const [uu, uw, ww, pu, pw] = [dots(u, u), dots(u, w), dots(w, w), dots(p, u), dots(p, w)];
				const det = uu * ww - uw * uw;
				const s = (pu * ww - pw * uw) / det;
				const r = (pw * uu - pu * uw) / det;
				if (s >= 0 && r >= 0 && s + r <= 1) best = t;
			}
			return best;
		};
		const chunks = terrainChunks(grid, 200);
		let hits = 0;
		for (let i = 0; i < 40; i++) {
			const from = [-50.3 + i * 2.7, 200, 41.1 - i * 2.1];
			const dir = i % 2 ? [0, -1, 0] : [0.6, -0.5, 0.3 - i / 80];
			const want = drawn(from, dir);
			const got = terrainRayHit(chunks, from, dir, 600)?.t ?? Infinity;
			if (want === Infinity) expect(got).toBe(Infinity);
			else {
				hits++;
				expect(Math.abs(got - want)).toBeLessThan(1e-3);
			}
		}
		expect(hits).toBeGreaterThan(20);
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
		// 16 studs down: past INSERT_DISTANCE, so out at it instead.
		expect(insertSpot(eye, down, hit, [4, 1, 2], 0)).toEqual([64, 30 - INSERT_DISTANCE, 64]);
		const near = terrainRayHit(terrainChunks(ground()), [64, 20, 64], down, INSERT_DISTANCE);
		const at = insertSpot([64, 20, 64], down, near, [4, 1, 2], 0);
		expect(at[1]).toBeCloseTo(14.5, 6);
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
		// at y 96.58 there (the mesher's own triangles: see "meets the triangles drawn").
		const ask = (max: string) =>
			session.handle("GET", "/place/terrain/hit", {
				query: { stamp, from: "0,200,0", dir: "0,-1,0", max },
			}) as Promise<{ hit: { t: number; normal: number[] } | null }>;
		const answer = await ask("256");
		expect(answer.hit?.t).toBeCloseTo(103.42, 1);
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
