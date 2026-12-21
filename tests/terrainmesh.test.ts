/**
 * Terrain's surface (core/terrainMesh.ts): Naive Surface Nets per chunk,
 * on grids built here voxel by voxel and written as Studio writes them.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { readRbx, walk } from "../src/core/rbx/index.js";
import {
	AIR,
	decodeSmoothGrid,
	decodeTerrainMaterials,
	encodeSmoothGrid,
	TERRAIN_MATERIALS,
	VOXEL_STUDS,
	WATER,
} from "../src/core/rbx/terrain.js";
import { meshFor } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	CHUNK_STUDS,
	ChunkCache,
	type ChunkMesh,
	meshChunk,
	surfaceChunks,
	terrainSource,
} from "../src/extensions/placeEditor/core/terrainMesh.js";
import {
	octahedron,
	packBlock,
	packTerrainLook,
	sceneTerrain,
	terrainLooks,
	terrainNormalZ,
	unfold,
} from "../src/extensions/placeEditor/core/terrainScene.js";

const id = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);

import { type Field, gridOf } from "./terrainGrids.js";

/** Occupancy byte for a fraction, as Studio stores it (255 full). */
const byte = (f: number) => (f >= 1 ? 255 : Math.max(0, Math.round(f * 255) - 1));

/** A ball of `material` round `centre` (voxels), `radius` voxels, its edge part full. */
const ball =
	(centre: number[], radius: number, material: number): Field =>
	(x, y, z) => {
		const d = Math.hypot(x + 0.5 - centre[0], y + 0.5 - centre[1], z + 0.5 - centre[2]);
		const f = Math.max(0, Math.min(1, radius - d + 0.5));
		return f <= 0 ? { m: AIR, q: 0 } : { m: material, q: byte(f) };
	};

function meshAll(bytes: Uint8Array): ChunkMesh[] {
	const source = terrainSource(bytes);
	const cache = new ChunkCache(source);
	const list = surfaceChunks(source);
	const out: ChunkMesh[] = [];
	for (let i = 0; i < list.length; i += 3) {
		const m = meshChunk(cache, list[i], list[i + 1], list[i + 2]);
		if (m) out.push(m);
	}
	return out;
}

/** Every triangle of the meshes in world studs, welded by position. */
function weld(meshes: ChunkMesh[]) {
	const ids = new Map<string, number[]>();
	const tris: number[] = [];
	const points: number[][] = [];
	for (const m of meshes) {
		const local: number[] = [];
		for (let v = 0; v < m.materials.length; v++) {
			const p = [0, 1, 2].map((a) => m.positions[v * 3 + a] + [m.x, m.y, m.z][a] * CHUNK_STUDS);
			// The same vertex from two chunks, a float's rounding apart: within a thousandth of a stud.
			const cell = p.map((c) => Math.round(c * 100));
			let at: number | undefined;
			for (let k = 0; k < 27 && at === undefined; k++) {
				const key = [
					cell[0] + (k % 3) - 1,
					cell[1] + (Math.floor(k / 3) % 3) - 1,
					cell[2] + Math.floor(k / 9) - 1,
				].join();
				for (const i of ids.get(key) ?? [])
					if (Math.hypot(points[i][0] - p[0], points[i][1] - p[1], points[i][2] - p[2]) < 1e-3)
						at = i;
			}
			if (at === undefined) {
				at = points.length;
				const key = cell.join();
				ids.set(key, [...(ids.get(key) ?? []), at]);
				points.push(p);
			}
			local.push(at);
		}
		for (const i of m.indices) tris.push(local[i]);
	}
	return { tris, points };
}

/** Directed edges: a closed surface, every face wound the same way, has each edge once each way. */
function openEdges(tris: number[]): number {
	const count = new Map<string, number>();
	for (let t = 0; t < tris.length; t += 3)
		for (let k = 0; k < 3; k++) {
			const a = tris[t + k];
			const b = tris[t + ((k + 1) % 3)];
			const key = `${a},${b}`;
			count.set(key, (count.get(key) ?? 0) + 1);
		}
	let open = 0;
	for (const [key, n] of count) {
		const [a, b] = key.split(",");
		if ((count.get(`${b},${a}`) ?? 0) !== n) open++;
	}
	return open;
}

describe("Naive Surface Nets on a grid", () => {
	it("closes a ball inside one chunk, faces out", () => {
		const meshes = meshAll(gridOf([0, 0, 0], [0, 0, 0], ball([16, 16, 16], 6, id("Grass"))));
		expect(meshes).toHaveLength(1);
		const { tris, points } = weld(meshes);
		expect(tris.length).toBeGreaterThan(0);
		expect(openEdges(tris)).toBe(0);
		// Each triangle faces away from the ball's middle (studs 64, 64, 64).
		for (let t = 0; t < tris.length; t += 3) {
			const [a, b, c] = [points[tris[t]], points[tris[t + 1]], points[tris[t + 2]]];
			const u = b.map((v, i) => v - a[i]);
			const w = c.map((v, i) => v - a[i]);
			const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
			const out = a.map((v) => v - 64);
			expect(n[0] * out[0] + n[1] * out[1] + n[2] * out[2]).toBeGreaterThan(0);
		}
	});

	it("winds its faces as the parts' own shapes are wound", () => {
		// The box: each triangle's turn agrees with its vertices' normal.
		const box = meshFor("block");
		const v = box.vertices;
		for (let t = 0; t < box.indices.length; t += 3) {
			const p = [0, 1, 2].map((k) => box.indices[t + k] * 6);
			const u = [0, 1, 2].map((a) => v[p[1] + a] - v[p[0] + a]);
			const w = [0, 1, 2].map((a) => v[p[2] + a] - v[p[0] + a]);
			const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
			expect(n[0] * v[p[0] + 3] + n[1] * v[p[0] + 4] + n[2] * v[p[0] + 5]).toBeGreaterThan(0);
		}
	});

	it("meets itself across chunk borders without a crack", () => {
		// A ball across eight chunks, its middle on their shared corner.
		const bytes = gridOf([-1, -1, -1], [0, 0, 0], ball([0, 0, 0], 11, id("Grass")));
		const meshes = meshAll(bytes);
		expect(meshes.length).toBe(8);
		const { tris } = weld(meshes);
		expect(openEdges(tris)).toBe(0);
	});

	it("keeps its normals pointing out, smooth across chunks", () => {
		const meshes = meshAll(gridOf([-1, -1, -1], [0, 0, 0], ball([0, 0, 0], 11, id("Grass"))));
		for (const m of meshes)
			for (let v = 0; v < m.materials.length; v++) {
				const p = [0, 1, 2].map((a) => m.positions[v * 3 + a] + [m.x, m.y, m.z][a] * CHUNK_STUDS);
				const n = [0, 1, 2].map((a) => m.normals[v * 3 + a]);
				const len = Math.hypot(p[0], p[1], p[2]);
				expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5);
				// Within about 30 degrees of straight out from the ball's middle.
				expect((n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / len).toBeGreaterThan(0.85);
			}
	});

	it("places a flat ground's surface where its occupancy says", () => {
		// Full up to y 9, then a layer a quarter full: the surface lies between.
		const field: Field = (_x, y) =>
			y < 10
				? { m: id("Sand"), q: 255 }
				: y === 10
					? { m: id("Sand"), q: byte(0.75) }
					: { m: AIR, q: 0 };
		const meshes = meshAll(gridOf([0, 0, 0], [0, 0, 0], field));
		const ys = new Set<number>();
		for (const m of meshes)
			for (let v = 0; v < m.materials.length; v++) {
				const x = m.positions[v * 3];
				const z = m.positions[v * 3 + 2];
				// The top, away from the chunk's open sides, where the ground stops.
				if (
					m.normals[v * 3 + 1] > 0.9 &&
					x > 8 &&
					x < CHUNK_STUDS - 8 &&
					z > 8 &&
					z < CHUNK_STUDS - 8
				)
					ys.add(Math.round(m.positions[v * 3 + 1] * 1000) / 1000);
			}
		// The voxel centred at 10.5 is 0.75 full: as far over its middle, as Studio's raycasts have it.
		const expected = (10.5 + (byte(0.75) + 1) / 256) * VOXEL_STUDS;
		expect([...ys].length).toBe(1);
		expect([...ys][0]).toBeCloseTo(expected, 2);
	});

	it("counts a voxel with anything in it as ground, its surface rising evenly with its fill", () => {
		// Fills up through one voxel and on into the next: no jump between them.
		const top = (h: number) => {
			const meshes = meshAll(
				gridOf([0, 0, 0], [0, 0, 0], (_x, y) =>
					y + 1 <= h
						? { m: id("Grass"), q: 255 }
						: y < h
							? { m: id("Grass"), q: byte(h - y) }
							: { m: AIR, q: 0 },
				),
			);
			return Math.max(
				...meshes.flatMap((m) =>
					[...m.positions].filter((_, i) => i % 3 === 1).map((y) => y + m.y * CHUNK_STUDS),
				),
			);
		};
		for (const h of [8.05, 8.3, 8.5, 8.95, 9, 9.05])
			expect(Math.abs(top(h) - (h + 0.5) * VOXEL_STUDS)).toBeLessThan(0.02);
	});

	it("leaves water out of the solid surface", () => {
		const field: Field = (_x, y) =>
			y < 8 ? { m: id("Sand"), q: 255 } : y < 16 ? { m: WATER, q: 255 } : { m: AIR, q: 0 };
		const meshes = meshAll(gridOf([0, 0, 0], [0, 0, 0], field));
		for (const m of meshes)
			for (let v = 0; v < m.materials.length; v++) {
				expect(m.materials[v]).toBe(id("Sand"));
				// The sand's top, not the water's.
				if (m.normals[v * 3 + 1] > 0.99) expect(m.positions[v * 3 + 1]).toBeCloseTo(8 * 4 + 2, 3);
			}
	});

	it("gives each vertex its fullest solid corner's material", () => {
		// Grass over Rock: the top is grass, the sides below it rock.
		const field: Field = (x, y, z) => {
			if (x < 4 || x > 27 || z < 4 || z > 27) return { m: AIR, q: 0 };
			return y < 6
				? { m: id("Rock"), q: 255 }
				: y < 8
					? { m: id("Grass"), q: 255 }
					: { m: AIR, q: 0 };
		};
		const [mesh] = meshAll(gridOf([0, 0, 0], [0, 0, 0], field));
		let grassTop = 0;
		let rockSide = 0;
		for (let v = 0; v < mesh.materials.length; v++) {
			const ny = mesh.normals[v * 3 + 1];
			const y = mesh.positions[v * 3 + 1];
			if (ny > 0.9) {
				expect(mesh.materials[v]).toBe(id("Grass"));
				grassTop++;
			}
			if (Math.abs(ny) < 0.1 && y < 4 * 4) {
				expect(mesh.materials[v]).toBe(id("Rock"));
				rockSide++;
			}
		}
		expect(grassTop).toBeGreaterThan(100);
		expect(rockSide).toBeGreaterThan(50);
	});

	it("meshes the same grid the same way every time", () => {
		const bytes = gridOf([-1, -1, -1], [0, 0, 0], ball([2, -3, 1], 13, id("Snow")));
		const a = meshAll(bytes);
		const b = meshAll(bytes);
		expect(b.length).toBe(a.length);
		a.forEach((m, i) => {
			expect(Buffer.from(b[i].positions.buffer).equals(Buffer.from(m.positions.buffer))).toBe(true);
			expect(Buffer.from(b[i].indices.buffer).equals(Buffer.from(m.indices.buffer))).toBe(true);
			expect(Buffer.from(b[i].materials.buffer).equals(Buffer.from(m.materials.buffer))).toBe(true);
		});
	});

	it("keeps a chunk's vertices and triangles within bounds", () => {
		// The worst a chunk can hold: a checker of full and empty voxels.
		const field: Field = (x, y, z) =>
			(x + y + z) & 1 ? { m: id("Rock"), q: 255 } : { m: AIR, q: 0 };
		const [mesh] = meshAll(gridOf([0, 0, 0], [0, 0, 0], field));
		// One vertex a cell at most, a quad an edge from the chunk's voxels at most.
		expect(mesh.materials.length).toBeLessThanOrEqual(33 ** 3);
		expect(mesh.indices.length / 6).toBeLessThanOrEqual(3 * 32 ** 3);
		expect(mesh.indices.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(mesh.materials.length);
		// A ball of radius r has about 4 pi r^2 faces of a voxel's area, and about as many vertices.
		const [round] = meshAll(gridOf([0, 0, 0], [0, 0, 0], ball([16, 16, 16], 10, id("Rock"))));
		const area = 4 * Math.PI * 10 * 10;
		expect(round.materials.length).toBeGreaterThan(area * 0.7);
		expect(round.materials.length).toBeLessThan(area * 1.6);
		expect(round.indices.length / 3).toBeLessThan(round.materials.length * 2.2);
	});
});

describe("which chunks are meshed", () => {
	it("skips empty space and the inside of a hill", () => {
		// Full below chunk y 0, empty above: a flat ground at y 0, 4 x 4 chunks wide, 3 deep.
		const field: Field = (_x, y) => (y < 0 ? { m: id("Ground"), q: 255 } : { m: AIR, q: 0 });
		const bytes = gridOf([0, -3, 0], [3, 1, 3], field);
		const source = terrainSource(bytes);
		const list = surfaceChunks(source);
		const listed = new Set<string>();
		for (let i = 0; i < list.length; i += 3) listed.add(list.slice(i, i + 3).join());
		// The layer just under the ground owns its top face; the deeper ones and the air are left.
		expect(listed.has("1,-1,1")).toBe(true);
		expect(listed.has("1,-2,1")).toBe(false);
		expect(listed.has("1,0,1")).toBe(false);
		expect(listed.has("1,1,1")).toBe(false);
		// The ground's sides, where it ends at the grid's edge, and its underside.
		expect(listed.has("3,-2,1")).toBe(true);
		expect(listed.has("1,-4,1")).toBe(true);
		const cache = new ChunkCache(source);
		let triangles = 0;
		for (let i = 0; i < list.length; i += 3) {
			const m = meshChunk(cache, list[i], list[i + 1], list[i + 2]);
			if (m) triangles += m.indices.length / 3;
		}
		expect(triangles).toBeGreaterThan(0);
	});
});

describe("terrain vertices as the renderers read them", () => {
	it("folds a normal and unfolds it", () => {
		for (const n of [
			[0, 1, 0],
			[0, -1, 0],
			[1, 0, 0],
			[0, 0, -1],
			[0.6, -0.48, -0.64],
			[-0.2, 0.3, -0.932],
		]) {
			const len = Math.hypot(n[0], n[1], n[2]);
			const u = n.map((c) => c / len);
			const back = unfold(...octahedron(u[0], u[1], u[2]));
			back.forEach((c, a) => expect(c).toBeCloseTo(u[a], 5));
		}
	});

	it("packs a look into a whole number a float holds, below every unit normal", () => {
		const looks = terrainLooks(new Uint8Array(69).fill(255), null);
		const top = packTerrainLook({ row: MATERIALS.length - 1, color: [255, 255, 255] });
		expect(top).toBeLessThan(2 ** 24 - 2);
		expect(Math.fround(terrainNormalZ(top))).toBe(terrainNormalZ(top));
		expect(terrainNormalZ(packTerrainLook(looks[2]))).toBeLessThan(-1.5);
	});

	it("draws each grid material as its own Enum.Material, in MaterialColors' colour", () => {
		const colors = new Uint8Array(69);
		colors.set([106, 127, 63], 2 * 3);
		const looks = terrainLooks(colors, null);
		expect(looks[2].color).toEqual([106, 127, 63]);
		const packed = packTerrainLook(looks[2]);
		expect(packed & 63).toBe(looks[2].row);
		expect(((packed >> 6) & 63) / 63).toBeCloseTo(106 / 255, 1);
	});

	it("puts chunks into one block's vertices, studs from its corner", () => {
		const meshes = meshAll(gridOf([0, 0, 0], [1, 0, 0], ball([32, 16, 16], 8, id("Rock"))));
		const packed = Array.from({ length: 64 }, (_, i) => i);
		const block = packBlock("b", [0, 0, 0], meshes, packed);
		const total = meshes.reduce((n, m) => n + m.materials.length, 0);
		expect(block.vertices.length).toBe(total * 6);
		expect(block.triangles).toBe(meshes.reduce((n, m) => n + m.indices.length / 3, 0));
		expect(block.min[0]).toBeGreaterThan(32 * 4 - 8 * 4 - 4);
		expect(block.max[0]).toBeLessThan(32 * 4 + 8 * 4 + 4);
		// Every vertex's z carries its material: Rock's id here.
		for (let v = 0; v < total; v++) expect(block.vertices[v * 6 + 5]).toBe(-(2 + id("Rock")));
	});
});

describe("the public terrain fixture", () => {
	// A 2 x 2 x 2 chunk region of the author's own terrain place, cut out with
	// its Terrain's colours alone (the author approved it): hills of Grass,
	// Rock, Mud, Ground, Slate, Snow and Sandstone.
	const file = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");
	const doc = readRbx(new Uint8Array(readFileSync(file)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const grid = terrain.props.get("SmoothGrid")!.value as Uint8Array;

	it("holds Workspace's Terrain alone", () => {
		expect(doc.roots.map((r) => r.className)).toEqual(["Workspace"]);
		expect(doc.instances.map((i) => i.className).sort()).toEqual(["Terrain", "Workspace"]);
		expect(sceneTerrain(doc.roots[0])?.kind).toBe("voxels");
	});

	it("decodes to eight chunks and writes back byte for byte", () => {
		const decoded = decodeSmoothGrid(grid);
		expect(decoded.chunks).toHaveLength(8);
		expect(Buffer.from(encodeSmoothGrid(decoded)).equals(Buffer.from(grid))).toBe(true);
	});

	it("meshes closed, a surface in each of its materials", () => {
		const meshes = meshAll(grid);
		expect(meshes.length).toBeGreaterThanOrEqual(8);
		const { tris } = weld(meshes);
		expect(tris.length / 3).toBeGreaterThan(5000);
		expect(openEdges(tris)).toBe(0);
		const used = new Set<number>();
		for (const m of meshes) for (const id of m.materials) used.add(id);
		for (const name of ["Grass", "Rock", "Mud", "Ground", "Slate"] as const)
			expect(used.has(id(name))).toBe(true);
	});

	it("reads its material ids as the Enum.Material values Terrain.Materials gives them", () => {
		const materials = decodeTerrainMaterials(terrain.props.get("Materials")!.value as Uint8Array)!;
		const looks = terrainLooks(
			terrain.props.get("MaterialColors")!.value as Uint8Array,
			terrain.props.get("Materials")!.value as Uint8Array,
		);
		for (const entry of materials) {
			expect(TERRAIN_MATERIALS[entry.id]).toBe(
				MATERIALS.find((m) => m.value === entry.enumValue)?.name,
			);
			expect(MATERIALS[looks[entry.id].row].value).toBe(entry.enumValue);
		}
		expect(materials.map((e) => e.id)).toEqual(Array.from({ length: 21 }, (_, i) => i + 2));
	});
});

describe("a sheet a voxel thick", () => {
	it("reaches as far either side of its middle as it is full, even under half full, and closed", () => {
		const sand = TERRAIN_MATERIALS.indexOf("Sand");
		for (const q of [63, 127, 191]) {
			// One layer of voxels at y 12, `q` full, over a chunk, nothing above or below.
			const meshes = meshAll(
				gridOf([0, 0, 0], [0, 0, 0], (_x, y) => (y === 12 ? { m: sand, q } : { m: AIR, q: 0 })),
			);
			expect(meshes.length).toBeGreaterThan(0);
			const ys = meshes.flatMap((m) => [...m.positions].filter((_, i) => i % 3 === 1));
			const thick = Math.max(...ys) - Math.min(...ys);
			const full = (q + 1) / 256;
			expect(thick).toBeCloseTo(2 * full * VOXEL_STUDS, 3);
			expect(openEdges(weld(meshes).tris)).toBe(0);
		}
	});
});
