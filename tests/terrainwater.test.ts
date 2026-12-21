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
import { nodeKey } from "../src/extensions/placeEditor/core/terrainLod.js";
import { ChunkCache, terrainSource } from "../src/extensions/placeEditor/core/terrainMesh.js";
import {
	coarserSides,
	meshWaterChunk,
	stitchWater,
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

/**
 * Away from the grid's own sides, where water meets the air past its last
 * chunk: by the triangle's middle, as a wide flat top is drawn as a few
 * rectangles fanned out to the chunk's sides.
 */
const inner = (t: { p: number[][] }) => {
	const mid = [0, 2].map((a) => (t.p[0][a] + t.p[1][a] + t.p[2][a]) / 3);
	return mid.every((c) => c > 6 && c < 122);
};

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
			// Down to the rock's surface at 18 studs, half a voxel over its last full one: 30 studs of water.
			for (const d of t.depth) expect(d).toBeCloseTo(30, 3);
		}
		// Nothing where water meets the rock below it.
		expect(all.some((t) => Math.abs(t.n[1]) > 0.9 && t.p.some((p) => p[1] < 40))).toBe(false);
	});

	it("draws a sheet of water a voxel thin as thin as its fill", () => {
		// One layer at voxel 10, a quarter full (Studio's byte 63), air above and below: 40 to 41 studs.
		const sheet = (_x: number, y: number, _z: number): Voxel =>
			y === 10 ? { m: WATER, q: 63 } : { m: AIR, q: 0 };
		const all = triangles(meshAll(gridOf([0, 0, 0], [0, 0, 0], sheet)));
		const tris = all.filter(inner);
		const top = tris.filter((t) => t.n[1] > 0.99);
		const under = tris.filter((t) => t.n[1] < -0.99);
		expect(top.length).toBeGreaterThan(0);
		expect(under.length).toBeGreaterThan(0);
		// Its top and its underside cover the same ground, the top merged into rectangles.
		const area = (list: typeof all) =>
			list.reduce((s, t) => {
				const [a, b, c] = t.p;
				return s + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
			}, 0);
		expect(area(all.filter((t) => t.n[1] > 0.99))).toBeCloseTo(
			area(all.filter((t) => t.n[1] < -0.99)),
			3,
		);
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

	it("measures depth to a sloping floor's surface, not in whole voxels, and less than none under the bank", () => {
		// A floor rising a quarter of a voxel each voxel along x, out of water
		// 26 voxels up at x = 24, each voxel as full as the floor stands in it.
		const slope = (x: number) => 20 + (x + 0.5) * 0.25;
		const field = (x: number, y: number): Voxel => {
			const h = Math.min(1, Math.max(0, slope(x) - y));
			const wet = y < 26 ? 255 : undefined;
			if (h > 0) return { m: ROCK, q: Math.max(0, Math.round(h * 255) - 1), wet };
			return wet ? { m: WATER, q: 255 } : { m: AIR, q: 0 };
		};
		const bytes = gridOf([0, 0, 0], [0, 0, 0], field);
		const source = terrainSource(bytes);
		const mesher = new WaterMesher(source, new ChunkCache(source));
		for (const [level, off] of [
			[0, 2.5],
			[1, 5],
		]) {
			const block = mesher.mesh(nodeKey(level, 0, 0, 0))!;
			const at = new Map<number, number>();
			for (let v = 0; v < block.vertices.length; v += WATER_VERTEX) {
				const [x, y, z] = block.vertices.subarray(v, v + 3);
				if (y < 103 || x < 10 || x > 112 || z < 10 || z > 112) continue;
				at.set(x, block.vertices[v + 5]);
			}
			const xs = [...at.keys()].sort((a, b) => a - b);
			expect(xs.length).toBeGreaterThan(8);
			// The floor falls a stud every four: 24 studs under the water's top at x = 0.
			for (const x of xs) if (x < 88) expect(Math.abs(at.get(x)! - (24 - x / 4))).toBeLessThan(off);
			// Shallower at every vertex towards the shore, none the same as the last.
			const wet = xs.filter((x) => x < 88);
			for (let i = 1; i < wet.length; i++)
				expect(at.get(wet[i])!).toBeLessThan(at.get(wet[i - 1])!);
			expect(at.get(xs.at(-1)!)!).toBeLessThan(0);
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

/** A sea 58 voxels deep over rock, its top at voxel 60 (240 studs), over chunks 0 to 3 along x, 0 to 1 along y and z. */
function sea() {
	const bytes = gridOf([0, 0, 0], [3, 1, 1], (_x, y) =>
		y < 2 ? { m: ROCK, q: 255 } : y < 60 ? { m: WATER, q: 255 } : { m: AIR, q: 0 },
	);
	const source = terrainSource(bytes);
	return new WaterMesher(source, new ChunkCache(source));
}

/** The flat tops' triangles at the sea's height, by node. */
function tops(block: WaterBlock, indices = block.indices) {
	return triangles([{ ...block, indices }]).filter((t) => t.n[1] > 0.99 && t.p[0][1] === 240);
}

const areaXZ = (list: { p: number[][] }[]) =>
	list.reduce((s, t) => {
		const [a, b, c] = t.p;
		return s + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
	}, 0);

describe("terrain water's levels of detail", () => {
	it("merges a deep sea's top into a few triangles, flat at its level", () => {
		const mesher = sea();
		const node = mesher.mesh(nodeKey(0, 1, 1, 0))!;
		const plain = mesher.mesh(nodeKey(0, 1, 1, 0), false)!;
		const top = tops(node);
		expect(top.length).toBeGreaterThan(0);
		// A quad a voxel unmerged: near 2,048 triangles for the chunk's top (its edge on the
		// grid's side is not flat); merged, its sides' vertices fanned.
		expect(tops(plain).length).toBeGreaterThan(1900);
		expect(top.length).toBeLessThan(200);
		// The same ground covered.
		expect(areaXZ(top)).toBeCloseTo(areaXZ(tops(plain)), 3);
		for (const t of top) for (const d of t.depth) expect(d).toBe(192);
	});

	it("draws a flat sea at the very same height at every level", () => {
		const mesher = sea();
		for (let level = 1; level <= 2; level++) {
			const key = nodeKey(level, 0, 0, 0);
			const block = mesher.mesh(key)!;
			expect(block, key).not.toBeNull();
			const top = triangles([block]).filter((t) => t.n[1] > 0.99);
			expect(top.length).toBeGreaterThan(0);
			for (const t of top) for (const p of t.p) expect(p[1]).toBe(240);
			// Deeper than the deepest counted, at every level.
			for (const t of top) for (const d of t.depth) expect(d).toBe(192);
		}
	});

	it("covers the sea once where levels meet, the finer side stitched to the coarser one's vertices", () => {
		const mesher = sea();
		// Chunks x 0 and 1 at level 0, x 2 and 3 as one node of level 1.
		const fine: string[] = [];
		for (const x of [0, 1])
			for (const y of [0, 1]) for (const z of [0, 1]) fine.push(nodeKey(0, x, y, z));
		const coarse = nodeKey(1, 1, 0, 0);
		const shown = new Set([...fine, coarse]);
		const all: { p: number[][] }[] = [];
		let fineLine: number[] = [];
		for (const key of fine) {
			const block = mesher.mesh(key);
			if (!block) continue;
			const sides = coarserSides(key, shown);
			if (key === nodeKey(0, 1, 1, 0)) expect(sides).toEqual([0, 1, 0, 0]);
			const stitched = stitchWater(block, sides);
			const t = tops(block, stitched);
			all.push(...t);
			if (key === nodeKey(0, 1, 1, 0))
				fineLine = t.flatMap((tri) => tri.p.filter((p) => p[0] === 256).map((p) => p[2]));
		}
		const coarseBlock = mesher.mesh(coarse)!;
		expect(coarserSides(coarse, shown)).toEqual([0, 0, 0, 0]);
		const coarseTops = tops(coarseBlock);
		all.push(...coarseTops);
		// Every point of the sea, away from the grid's own edges, under exactly one top: no gap, nothing twice.
		const under = (x: number, z: number) =>
			all.filter((t) => {
				const [a, b, c] = t.p;
				const s = (p: number[], q: number[]) =>
					(q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
				const [d0, d1, d2] = [s(a, b), s(b, c), s(c, a)];
				return (d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0);
			}).length;
		let points = 0;
		for (let x = 20.3; x < 492; x += 3.7)
			for (let z = 20.1; z < 236; z += 3.3) {
				expect(under(x, z), `${x}, ${z}`).toBe(1);
				points++;
			}
		expect(points).toBeGreaterThan(5000);
		// Along the side they share, away from the grid's own edges, the very same vertices.
		const coarseLine = coarseTops.flatMap((tri) =>
			tri.p.filter((p) => p[0] === 256 && p[2] <= 128).map((p) => p[2]),
		);
		const inner = (list: number[]) =>
			[...new Set(list)].filter((z) => z > 8 && z < 120).sort((a, b) => a - b);
		expect(inner(fineLine).length).toBeGreaterThan(4);
		expect(inner(fineLine)).toEqual(inner(coarseLine));
	});
});
