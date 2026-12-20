/**
 * Terrain's water surface (core/terrainWater.ts), on grids built here voxel
 * by voxel and written as Studio writes them, shoreline liquid included.
 */

import { describe, expect, it } from "vitest";

import {
	AIR,
	CHUNK_SIZE,
	CHUNK_VOXELS,
	encodeSmoothGrid,
	TERRAIN_MATERIALS,
	type TerrainChunk,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { unfold } from "../src/extensions/placeEditor/core/terrainBlocks.js";
import { ChunkCache, terrainSource } from "../src/extensions/placeEditor/core/terrainMesh.js";
import {
	meshWaterChunk,
	underWater,
	WATER_DEFAULT,
	WATER_VERTEX,
	type WaterBlock,
	WaterMesher,
	waterChunks,
	waterLook,
	waveSlopeMaps,
} from "../src/extensions/placeEditor/core/terrainWater.js";

const ROCK = TERRAIN_MATERIALS.indexOf("Rock");

type Voxel = { m: number; q: number; wet?: number };

/** A grid of the chunks from `lo` to `hi`, each voxel as `field` has it, shoreline liquid too. */
function gridOf(lo: number[], hi: number[], field: (x: number, y: number, z: number) => Voxel) {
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

/** A lake: rock up to voxel `floor` (exclusive), water to `level`, air above; `shore` voxels of rock rising at x ≥ `beach`. */
const lake =
	(floor: number, level: number, beach = Infinity, wet = false) =>
	(x: number, y: number, _z: number): Voxel => {
		if (y < floor) return { m: ROCK, q: 255 };
		if (x >= beach && y < level + 2)
			return { m: ROCK, q: 255, ...(wet && y < level ? { wet: 255 } : {}) };
		if (y < level) return { m: WATER, q: 255 };
		return { m: AIR, q: 0 };
	};

function meshAll(bytes: Uint8Array): WaterBlock[] {
	const source = terrainSource(bytes);
	const mesher = new WaterMesher(source, new ChunkCache(source));
	return [...mesher.blocks.keys()].map((k) => mesher.mesh(k)).filter((b): b is WaterBlock => !!b);
}

/** Away from the grid's own sides, where water meets the air past its last chunk. */
const inner = (t: { p: number[][] }) =>
	t.p.every((p) => p[0] > 6 && p[0] < 122 && p[2] > 6 && p[2] < 122);

/** Each triangle's corners and its face's way, from its winding. */
function triangles(blocks: WaterBlock[]) {
	const out: { p: number[][]; n: number[]; depth: number[] }[] = [];
	for (const b of blocks)
		for (let t = 0; t < b.indices.length; t += 3) {
			const p = [0, 1, 2].map((k) => {
				const v = b.indices[t + k] * WATER_VERTEX;
				return [b.vertices[v], b.vertices[v + 1], b.vertices[v + 2]];
			});
			const depth = [0, 1, 2].map((k) => b.vertices[b.indices[t + k] * WATER_VERTEX + 5]);
			const e1 = p[1].map((c, a) => c - p[0][a]);
			const e2 = p[2].map((c, a) => c - p[0][a]);
			const n = [
				e1[1] * e2[2] - e1[2] * e2[1],
				e1[2] * e2[0] - e1[0] * e2[2],
				e1[0] * e2[1] - e1[1] * e2[0],
			];
			const l = Math.hypot(...n) || 1;
			out.push({ p, n: n.map((c) => c / l), depth });
		}
	return out;
}

describe("terrain water", () => {
	it("draws a lake's top alone, flat at its level, facing up, its depth to the floor", () => {
		// One chunk: rock below voxel 4, water to voxel 12, air above.
		const all = triangles(meshAll(gridOf([0, 0, 0], [0, 0, 0], lake(4, 12))));
		const tris = all.filter(inner);
		expect(tris.length).toBeGreaterThan(0);
		// The top, where water meets air: voxel 11's centre (46 studs) to 12's (50), crossing half full at 48.
		for (const t of tris) {
			expect(t.n[1]).toBeGreaterThan(0.99);
			for (const p of t.p) expect(p[1]).toBeCloseTo(48, 3);
			// Down to the rock's top at 16 studs: 32 studs of water.
			for (const d of t.depth) expect(d).toBeCloseTo(32, 3);
		}
		// Nothing where water meets the rock below it.
		expect(all.some((t) => Math.abs(t.n[1]) > 0.9 && t.p.some((p) => p[1] < 40))).toBe(false);
	});

	it("draws a sheet of water a voxel thin as thin as its fill", () => {
		// One layer at voxel 10, a quarter full (Studio's byte 63), air above and below: 40 to 41 studs.
		const sheet = (_x: number, y: number, _z: number): Voxel =>
			y === 10 ? { m: WATER, q: 63 } : { m: AIR, q: 0 };
		const tris = triangles(meshAll(gridOf([0, 0, 0], [0, 0, 0], sheet))).filter(inner);
		const top = tris.filter((t) => t.n[1] > 0.99);
		const under = tris.filter((t) => t.n[1] < -0.99);
		expect(top.length).toBeGreaterThan(0);
		expect(under.length).toBe(top.length);
		for (const t of top) for (const p of t.p) expect(p[1]).toBeCloseTo(41, 1);
		for (const t of under) for (const p of t.p) expect(p[1]).toBeCloseTo(40, 3);
		// A stud of water under its top.
		for (const t of top) for (const d of t.depth) expect(d).toBeCloseTo(1, 1);
	});

	it("meets itself across chunks without a crack", () => {
		const blocks = meshAll(gridOf([0, 0, 0], [1, 0, 0], lake(2, 20)));
		const tris = triangles(blocks);
		// Every top edge but the lake's own rim is shared by two triangles.
		const edges = new Map<string, number>();
		const key = (a: number[], b: number[]) =>
			[a, b]
				.map((p) => p.map((c) => Math.round(c * 100)).join())
				.sort()
				.join("|");
		for (const t of tris)
			for (let k = 0; k < 3; k++) {
				const e = key(t.p[k], t.p[(k + 1) % 3]);
				edges.set(e, (edges.get(e) ?? 0) + 1);
			}
		// Edges at x = 128 (the chunks' seam), away from the grid's sides, are shared.
		let seam = 0;
		for (const [e, n] of edges) {
			const xs = e.split("|").map((s) => Number(s.split(",")[0]) / 100);
			if (xs.every((x) => Math.abs(x - 128) < 2.5)) {
				seam++;
				const zs = e.split("|").map((s) => Number(s.split(",")[2]) / 100);
				if (zs.every((z) => z > 4 && z < 124)) expect(n).toBe(2);
			}
		}
		expect(seam).toBeGreaterThan(0);
	});

	it("runs on under the shore's rock rather than stopping short of it", () => {
		// Rock from x = 16 rising above the water: the surface reaches past its face.
		for (const wet of [false, true]) {
			const tris = triangles(meshAll(gridOf([0, 0, 0], [0, 0, 0], lake(4, 12, 16, wet)))).filter(
				inner,
			);
			const most = Math.max(...tris.flatMap((t) => t.p.map((p) => p[0])));
			// The rock's face crosses half full at x = 16 * 4 - 2 = 62 studs: the water reaches it.
			expect(most).toBeGreaterThanOrEqual(62);
			// Flat all the way: no step up the shore.
			for (const t of tris) for (const p of t.p) expect(p[1]).toBeCloseTo(48, 3);
		}
	});

	it("draws a water block's sides where they show", () => {
		// A box of water in the air: six faces, all facing out.
		const box = (x: number, y: number, z: number): Voxel =>
			x >= 8 && x < 16 && y >= 8 && y < 16 && z >= 8 && z < 16
				? { m: WATER, q: 255 }
				: { m: AIR, q: 0 };
		const tris = triangles(meshAll(gridOf([0, 0, 0], [0, 0, 0], box)));
		const centre = [48, 48, 48];
		for (const t of tris) {
			const mid = [0, 1, 2].map((a) => (t.p[0][a] + t.p[1][a] + t.p[2][a]) / 3);
			const out = mid.map((c, a) => c - centre[a]);
			expect(out[0] * t.n[0] + out[1] * t.n[1] + out[2] * t.n[2]).toBeGreaterThan(0);
		}
		const ups = tris.filter((t) => t.n[1] > 0.9).length;
		const downs = tris.filter((t) => t.n[1] < -0.9).length;
		expect(ups).toBeGreaterThan(0);
		expect(downs).toBeGreaterThan(0);
	});

	it("lists only the chunks water can show in", () => {
		const source = terrainSource(
			gridOf([0, 0, 0], [1, 1, 0], (x, y, z) =>
				x < 32 && y < 32 ? lake(4, 12)(x, y, z) : y < 8 ? { m: ROCK, q: 255 } : { m: AIR, q: 0 },
			),
		);
		const list = waterChunks(source);
		const keys = new Set<string>();
		for (let i = 0; i < list.length; i += 3) keys.add(`${list[i]},${list[i + 1]},${list[i + 2]}`);
		expect(keys.has("0,0,0")).toBe(true);
		// The chunk of rock and air beside the lake owns nothing of it: the lake's own chunk owns the edge to it.
		expect(keys.has("1,1,0")).toBe(false);
		// A chunk with nothing near it has no water mesh.
		const cache = new ChunkCache(source);
		expect(meshWaterChunk(cache, 1, 1, 0)).toBeNull();
	});

	it("says when the eye is under the water", () => {
		const blocks = meshAll(gridOf([0, 0, 0], [0, 0, 0], lake(4, 12)));
		expect(underWater(blocks, [60, 30, 60])).toBe(true);
		expect(underWater(blocks, [60, 60, 60])).toBe(false);
		// Off the lake's sides.
		expect(underWater(blocks, [-50, 30, 60])).toBe(false);
	});

	it("reads Terrain's water properties, defaults where none", () => {
		expect(waterLook(undefined)).toEqual(WATER_DEFAULT);
	});

	it("makes a wave texture that tiles, its mips down to one texel", () => {
		const levels = waveSlopeMaps(64);
		expect(levels.length).toBe(7);
		expect(levels[6].length).toBe(4);
		// The smallest mip averages to nearly flat: the waves' slopes cancel over a tile.
		expect(Math.abs(levels[6][0] - 128)).toBeLessThan(3);
		// Normals unfold from what the packer folds.
		expect(unfold(0, 0)[2]).toBeCloseTo(1, 6);
	});
});
