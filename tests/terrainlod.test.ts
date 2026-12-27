/**
 * Terrain's levels of detail (core/terrainLod.ts) and what each node is
 * drawn as (terrainBlocks.ts's packBlock): the surface net over coarser
 * voxels, their materials, the skirts along a node's open edges, the
 * triangles that blend materials, and which nodes are drawn from where.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readRbx } from "../src/core/rbx/index.js";
import {
	AIR,
	CHUNK_SIZE,
	TERRAIN_MATERIALS,
	VOXEL_STUDS,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { drawnMaterial, SKIRT_SHIFT } from "../src/extensions/placeEditor/core/terrainBlocks.js";
import {
	ancestorKeys,
	chooseNodes,
	heldNodes,
	LOD_LEVELS,
	type NodeInfo,
	nodeKey,
	nodeStuds,
	parseNodeKey,
	REACH_MOST,
	sameGround,
	voxelStuds,
} from "../src/extensions/placeEditor/core/terrainLod.js";
import { ChunkCache, terrainSource } from "../src/extensions/placeEditor/core/terrainMesh.js";
import {
	BLEND_ONE,
	BLEND_SHIFT,
	packTerrainLook,
	skirtStuds,
	type TerrainBlock,
	TerrainMesher,
	terrainLooks,
	terrainNormalZ,
	unfold,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { gridOf } from "./terrainGrids.js";

const id = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);
const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);

/** Rolling hills over 4 x 2 x 4 chunks: Grass, Sand along stripes, two voxels deep over Rock. */
function hills(): Uint8Array {
	return gridOf([0, 0, 0], [3, 1, 3], (x, y, z) => {
		const top = 20 + 6 * Math.sin(x / 11) + 5 * Math.cos(z / 9);
		if (y >= top) return { m: AIR, q: 0 };
		const f = Math.min(1, top - y);
		const q = f >= 1 ? 255 : Math.max(0, Math.round(f * 255) - 1);
		const top3 = (x + z) % 48 < 12 ? id("Sand") : id("Grass");
		return { m: y > top - 3 ? top3 : id("Rock"), q };
	});
}

/** Every node of `level`, meshed. */
function meshLevel(mesher: TerrainMesher, level: number, skirts = true): TerrainBlock[] {
	return [...mesher.levels[level].keys()].flatMap((k) => mesher.mesh(k, skirts) ?? []);
}

/** A vertex's world position and its unfolded normal. */
const vertexOf = (b: TerrainBlock, v: number) => ({
	p: [0, 1, 2].map((a) => b.vertices[v * 6 + a] + b.origin[a]),
	n: unfold(b.vertices[v * 6 + 3], b.vertices[v * 6 + 4]),
	z: b.vertices[v * 6 + 5],
	corner: b.blend[v * 2] >>> BLEND_SHIFT,
});

describe("coarser levels of the surface net", () => {
	const mesher = new TerrainMesher(hills(), looks);

	it("lists each level's nodes, each over the one below's", () => {
		expect(mesher.levels).toHaveLength(LOD_LEVELS);
		for (let level = 1; level < LOD_LEVELS; level++)
			for (const key of mesher.levels[level - 1].keys()) {
				const up = ancestorKeys(key)[0];
				expect(mesher.levels[level].has(up)).toBe(true);
			}
		expect(parseNodeKey(nodeKey(3, -1, 2, 5))).toEqual({ level: 3, at: [-1, 2, 5] });
	});

	it("draws the same hills with about a quarter of the triangles each level up", () => {
		const counts: number[] = [];
		const tops: number[] = [];
		for (let level = 0; level < 4; level++) {
			const blocks = meshLevel(mesher, level, false);
			counts.push(blocks.reduce((s, b) => s + b.triangles, 0));
			// The surface's mean height: where the hills are, whatever the level.
			let sum = 0;
			let n = 0;
			for (const b of blocks)
				for (let v = 0; v < b.vertices.length / 6; v++) {
					const { p, n: normal } = vertexOf(b, v);
					if (normal[1] < 0.9) continue;
					sum += p[1];
					n++;
				}
			tops.push(sum / n);
		}
		for (let level = 1; level < 4; level++) {
			expect(counts[level]).toBeLessThan(counts[level - 1] * 0.4);
			expect(counts[level]).toBeGreaterThan(counts[level - 1] * 0.12);
			// Within a coarse voxel of the voxels' own surface.
			expect(Math.abs(tops[level] - tops[0])).toBeLessThan(voxelStuds(level));
		}
	});

	it("shows a coarse voxel's surface materials, not the rock under them", () => {
		for (let level = 1; level < 4; level++) {
			let grass = 0;
			let rock = 0;
			for (const b of meshLevel(mesher, level, false))
				for (let v = 0; v < b.vertices.length / 6; v++) {
					const { n, z } = vertexOf(b, v);
					if (n[1] < 0.8) continue;
					if (z === terrainNormalZ(looks[id("Grass")]) || z === terrainNormalZ(looks[id("Sand")]))
						grass++;
					if (z === terrainNormalZ(looks[id("Rock")])) rock++;
				}
			expect(grass).toBeGreaterThan(rock * 9);
		}
	});

	it("hangs a skirt into the ground from each open edge", () => {
		for (let level = 0; level < 3; level++) {
			const [plain] = meshLevel(mesher, level, false);
			const skirted = mesher.mesh(plain.key)!;
			expect(skirted.skirts).toBeGreaterThan(0);
			expect(skirted.triangles).toBe(plain.triangles + skirted.skirts);
			// Each skirt vertex is a surface vertex let down its normal, by skirtStuds
			// less the 32nds it says it hangs short by.
			const surface = new Map<string, number[]>();
			for (let v = 0; v < plain.vertices.length / 6; v++) {
				const { p, n } = vertexOf(plain, v);
				surface.set(p.map((c) => c.toFixed(2)).join(), n);
			}
			const first = (skirted.indices.length - skirted.skirts * 3) / 3;
			let checked = 0;
			for (let t = first; t < skirted.triangles; t++) {
				const v = skirted.indices[t * 3 + 2];
				const { p, n } = vertexOf(skirted, v);
				const short = skirted.blend[v * 2 + 1] >>> (SKIRT_SHIFT + 3);
				const up = p.map((c, a) => c + (n[a] * skirtStuds(level) * (32 - short)) / 32);
				if (surface.has(up.map((c) => c.toFixed(2)).join())) checked++;
			}
			expect(checked).toBeGreaterThan((skirted.triangles - first) * 0.95);
		}
	});

	it("keeps a skirt inside ground thinner than it", () => {
		// The rock shelf under Cliffside Haven's lake: a stud or two thick, its top about y -25.
		const doc = readRbx(new Uint8Array(readFileSync("examples/cliffside-haven/place.rbxl")));
		const terrain = doc.roots
			.find((one) => one.className === "Workspace")!
			.children.find((one) => one.className === "Terrain")!;
		const grid = new Uint8Array(terrain.props.get("SmoothGrid")!.value as Uint8Array);
		const lake = new TerrainMesher(grid, looks);
		const cache = new ChunkCache(terrainSource(grid));
		const n = CHUNK_SIZE;
		const solidAt = (p: number[]) => {
			const [x, y, z] = p.map((c) => Math.floor(c / VOXEL_STUDS));
			const chunk = cache.get(Math.floor(x / n), Math.floor(y / n), Math.floor(z / n));
			if (!chunk) return false;
			const at = voxelIndex(((x % n) + n) % n, ((y % n) + n) % n, ((z % n) + n) % n);
			return (chunk.uniform ? chunk.uniform.material : chunk.material![at]) > WATER;
		};
		// Within half a voxel of ground, or out in the water.
		const inGround = (p: number[]) =>
			[-2, 0, 2].some((x) =>
				[-2, 0, 2].some((y) => [-2, 0, 2].some((z) => solidAt([p[0] + x, p[1] + y, p[2] + z]))),
			);
		let ends = 0;
		let out = 0;
		for (const key of [nodeKey(0, 0, -1, 0), nodeKey(0, -1, -1, -1), nodeKey(0, 0, -1, -1)]) {
			const block = lake.mesh(key)!;
			for (let t = block.triangles - block.skirts; t < block.triangles; t++) {
				const v = block.indices[t * 3 + 2];
				if (block.blend[v * 2 + 1] >>> SKIRT_SHIFT === 0) continue;
				ends++;
				if (!inGround(vertexOf(block, v).p)) out++;
			}
		}
		expect(ends).toBeGreaterThan(1000);
		// 836 before they were shortened, 10 when they were.
		expect(out).toBeLessThanOrEqual(20);
	});

	it("gives a triangle across two materials vertices of its own, each its corner", () => {
		const b = mesher.mesh(nodeKey(0, 1, 0, 1)) ?? meshLevel(mesher, 0)[0];
		let mixed = 0;
		let single = 0;
		for (let t = 0; t < b.triangles - b.skirts; t++) {
			const vs = [0, 1, 2].map((k) => vertexOf(b, b.indices[t * 3 + k]));
			const corners = vs.map((v) => v.corner);
			if (corners.every((c) => c === BLEND_ONE)) {
				// One material: the same look at each.
				expect(new Set(vs.map((v) => v.z)).size).toBe(1);
				single++;
				continue;
			}
			mixed++;
			// The first vertex's look for all three; each its own corner, the first 0.
			expect(new Set(vs.map((v) => v.z)).size).toBe(1);
			expect(corners[0]).toBe(0);
			expect(corners.every((c) => c <= 2)).toBe(true);
			expect(new Set(corners).size).toBeGreaterThan(1);
			// The same looks for blending at each: the flat words agree.
			const words = [0, 1, 2].map((k) => {
				const v = b.indices[t * 3 + k];
				return [b.blend[v * 2] & 0xffffff, b.blend[v * 2 + 1]];
			});
			expect(new Set(words.map((w) => w.join())).size).toBe(1);
		}
		expect(single).toBeGreaterThan(mixed);
		expect(mixed).toBeGreaterThan(0);
	});
});

describe("choosing the levels", () => {
	/** A flat world of nodes: every level's over a square of 32 x 32 level-0 nodes. */
	function world(): Map<string, NodeInfo>[] {
		return Array.from({ length: LOD_LEVELS }, (_, level) => {
			const nodes = new Map<string, NodeInfo>();
			const side = 32 >> level;
			for (let x = 0; x < Math.max(side, 1); x++)
				for (let z = 0; z < Math.max(side, 1); z++) {
					const key = nodeKey(level, x, 0, z);
					nodes.set(key, { key, level, at: [x, 0, z], chunks: 1 });
				}
			return nodes;
		});
	}
	const levels = world();
	const flat = new Map<string, number>();
	for (const nodes of levels) for (const n of nodes.values()) flat.set(n.key, 1000);

	it("draws the voxels' own near the eye, each level coarser farther off, the ground whole", () => {
		const eye = [100, 20, 100];
		const { nodes, over } = chooseNodes(levels, eye, 1e9, flat);
		expect(over).toBe(false);
		const nearest = nodes.reduce((a, b) =>
			Math.hypot(a.at[0] * nodeStuds(a.level) - eye[0], a.at[2] * nodeStuds(a.level) - eye[2]) <
			Math.hypot(b.at[0] * nodeStuds(b.level) - eye[0], b.at[2] * nodeStuds(b.level) - eye[2])
				? a
				: b,
		);
		expect(nearest.level).toBe(0);
		expect(new Set(nodes.map((n) => n.level)).size).toBeGreaterThan(3);
		// Every level-0 node is drawn as itself or under one node over it, once.
		const chosen = new Set(nodes.map((n) => n.key));
		for (const key of levels[0].keys()) {
			const by = [key, ...ancestorKeys(key)].filter((k) => chosen.has(k));
			expect(by).toHaveLength(1);
		}
	});

	it("draws coarser for a smaller budget, and fewer draws for a smaller cap", () => {
		const eye = [2000, 20, 2000];
		const wide = chooseNodes(levels, eye, 1e9, flat);
		const tight = chooseNodes(levels, eye, wide.triangles / 3, flat);
		expect(tight.triangles).toBeLessThanOrEqual(wide.triangles / 3);
		expect(tight.reach).toBeLessThan(REACH_MOST);
		expect(tight.over).toBe(false);
		const capped = chooseNodes(levels, eye, 1e9, flat, REACH_MOST, wide.nodes.length / 2);
		expect(capped.nodes.length).toBeLessThanOrEqual(wide.nodes.length / 2);
	});

	it("keeps a node drawn till all its children are meshed, and theirs till it is", () => {
		const parent = nodeKey(1, 0, 0, 0);
		const kids = [0, 1].flatMap((x) => [0, 1].map((z) => nodeKey(0, x, 0, z)));
		const ready = new Set<string>([parent, kids[0]]);
		const is = (k: string) => ready.has(k);
		// Splitting: the parent stays, the ready child held back.
		expect([...heldNodes(kids, new Set([parent]), is)]).toEqual([parent]);
		for (const k of kids) ready.add(k);
		expect(new Set(heldNodes(kids, new Set([parent]), is))).toEqual(new Set(kids));
		// Merging: the children stay till the parent is ready.
		ready.delete(parent);
		expect(new Set(heldNodes([parent], new Set(kids), is))).toEqual(new Set(kids));
		ready.add(parent);
		expect([...heldNodes([parent], new Set(kids), is)]).toEqual([parent]);
		// At first, what is ready.
		expect([...heldNodes(kids, new Set(), (k) => k === kids[1])]).toEqual([kids[1]]);
		// The same ground at another level, and not.
		expect(sameGround(new Set([parent]), new Set(kids))).toBe(true);
		expect(sameGround(new Set([parent]), new Set([nodeKey(0, 5, 0, 5)]))).toBe(false);
		expect(sameGround(new Set(), new Set(kids))).toBe(false);
		// One with nothing in it is no ground.
		const apart = nodeKey(0, 5, 0, 5);
		const next = new Set([...kids, apart]);
		expect(sameGround(new Set([parent]), next, (k) => k === apart)).toBe(true);
		expect(sameGround(next, new Set([parent]), (k) => k === apart)).toBe(true);
	});
});

/** Studio's capture of a mountain valley, pixel by pixel against the slope under it (21 Dec 2026). */
describe("what a slope is drawn in", () => {
	it("shows bare earth for Grass too steep to hold it, and every other material as it is", () => {
		// The share of Studio's Grass that is green, by its normal's y.
		for (const [up, green] of [
			[0, 0.01],
			[0.2, 0.13],
			[0.3, 0.15],
			[0.5, 0.82],
			[0.7, 1],
			[1, 0.98],
		])
			expect(drawnMaterial(id("Grass"), up)).toBe(id(green > 0.5 ? "Grass" : "Ground"));
		// Under an overhang too.
		expect(drawnMaterial(id("Grass"), -0.5)).toBe(id("Ground"));
		for (const name of ["Ground", "Rock", "Snow", "LeafyGrass", "Sand"] as const)
			for (const up of [-1, 0, 0.3, 1]) expect(drawnMaterial(id(name), up)).toBe(id(name));
	});
});
