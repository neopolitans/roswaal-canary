/**
 * What each terrain material does to the surface (terrainShape.ts), against
 * heights read from Studio by raycasts: a pad of each material rising 0.6 of
 * a voxel a voxel along x, in a place written by Roswaal and opened there.
 */

import { describe, expect, it } from "vitest";

import { AIR, CHUNK_SIZE, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import {
	ChunkCache,
	type ChunkMesh,
	meshChunk,
	surfaceChunks,
	terrainSource,
} from "../src/extensions/placeEditor/core/terrainMesh.js";
import { terrainChunks, terrainRayHit } from "../src/extensions/placeEditor/core/terrainRay.js";
import { shapeVertex } from "../src/extensions/placeEditor/core/terrainShape.js";
import { gridOf } from "./terrainGrids.js";

const id = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);
const byte = (f: number) => Math.max(0, Math.round(f * 255) - 1);

/** The pad, 24 voxels square from voxel 4 of chunk 0: `rise` voxels a voxel along x from 4.5 up. */
const pad = (m: number, rise: number) =>
	gridOf([0, 0, 0], [0, 0, 0], (x, y, z) => {
		if (x < 4 || x > 27 || z < 4 || z > 27) return { m: AIR, q: 0 };
		const f = Math.min(1, 4.5 + (x - 4) * rise - y);
		return f > 0 ? { m, q: byte(f) } : { m: AIR, q: 0 };
	});

/** Studio's heights over the slope at z 60.3 and each x, studs, to a hundredth. */
const X = [
	17.25, 19.25, 21.25, 28.25, 35.25, 42.25, 49.25, 56.25, 63.25, 70.25, 77.25, 84.25, 91.25, 98.25,
	105.25,
];
const STUDIO: Partial<Record<(typeof TERRAIN_MATERIALS)[number], number[]>> = {
	Grass: [
		19.18, 20.6, 21.86, 25.9, 29.95, 34.48, 38.51, 42.55, 47.11, 51.19, 55.18, 59.72, 63.87, 67.89,
		72.25,
	],
	Concrete: [17.25, 20.5, 22, 26, 30, 34.25, 38, 42, 47.25, 50.25, 54, 60.12, 63.25, 66.5, 72.63],
	Brick: [20, 20, 24, 28, 28, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72],
	Cobblestone: [
		18.84, 20.56, 21.89, 25.96, 29.99, 34.45, 38.83, 42.4, 46.99, 51.48, 54.84, 59.53, 64.12, 67.7,
		72.06,
	],
	Pavement: [
		19.17, 20.5, 21.62, 26.25, 30.13, 34.25, 39.08, 42.63, 47.25, 51.42, 55.17, 60.08, 63.75, 67.83,
		72.42,
	],
};

const down = (grid: Uint8Array, x: number, z: number) => {
	const hit = terrainRayHit(terrainChunks(grid), [x, 150, z], [0, -1, 0], 200);
	return hit ? 150 - hit.t : Number.NaN;
};

function meshAll(grid: Uint8Array): ChunkMesh[] {
	const source = terrainSource(grid);
	const cache = new ChunkCache(source);
	const c = surfaceChunks(source);
	const out: ChunkMesh[] = [];
	for (let i = 0; i < c.length; i += 3) {
		const m = meshChunk(cache, c[i], c[i + 1], c[i + 2]);
		if (m) out.push(m);
	}
	return out;
}

describe("a terrain material's shape", () => {
	it("lies where Studio's does up a slope: smooth, stepped and in cubes", () => {
		for (const [name, heights] of Object.entries(STUDIO)) {
			const grid = pad(id(name as "Grass"), 0.6);
			heights.forEach((y, k) => {
				expect(Math.abs(down(grid, X[k], 60.3) - y), `${name} at x ${X[k]}`).toBeLessThan(0.011);
			});
		}
	});

	it("roughens Rock most, then Basalt, Ice, Slate and CrackedLava, as much as Studio on flat ground", () => {
		// Studio's spread over the same pad: its standard deviation, studs.
		for (const [name, spread] of [
			["Rock", 0.487],
			["Basalt", 0.326],
			["Ice", 0.245],
			["Slate", 0.178],
			["CrackedLava", 0.166],
			["Sand", 0],
		] as const) {
			const grid = pad(id(name), 0);
			const ys: number[] = [];
			for (let z = 40.5; z < 89; z += 2)
				for (let x = 40.5; x < 89; x += 2) ys.push(down(grid, x, z));
			const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
			const sd = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / ys.length);
			expect(Math.abs(mean - 20), name).toBeLessThan(0.15);
			expect(Math.abs(sd - spread), name).toBeLessThan(0.06);
		}
	});

	it("moves a rough vertex every way alike, the same each time, and never out of its cell", () => {
		const sum = [0, 0, 0];
		let most = 0;
		for (let i = 0; i < 4000; i++) {
			const at = [i % 20, Math.floor(i / 20) % 20, Math.floor(i / 400) - 5] as const;
			const p = [0.5, 0.5, 0.5];
			shapeVertex(p, id("Rock"), ...at);
			const again = [0.5, 0.5, 0.5];
			shapeVertex(again, id("Rock"), ...at);
			expect(again).toEqual(p);
			for (let a = 0; a < 3; a++) {
				sum[a] += p[a] - 0.5;
				most = Math.max(most, Math.abs(p[a] - 0.5));
			}
			const edge = [0, 1, 0.98];
			shapeVertex(edge, id("Rock"), ...at);
			for (const v of edge) expect(v >= 0 && v <= 1).toBe(true);
		}
		for (const s of sum) expect(Math.abs(s / 4000)).toBeLessThan(0.02);
		expect(most).toBeGreaterThan(0.29);
		expect(most).toBeLessThanOrEqual(0.3 + 1e-6);
	});

	it("meets across chunks, in place and in light, roughened and in cubes", () => {
		for (const name of ["Rock", "Pavement", "Brick", "Concrete"] as const) {
			// A ball round the corner eight chunks share.
			const meshes = meshAll(
				gridOf([-1, -1, -1], [0, 0, 0], (x, y, z) => {
					const f = 10 - Math.hypot(x + 0.5, y + 0.5, z + 0.5) + 0.5;
					return f > 0 ? { m: id(name), q: byte(Math.min(1, f)) } : { m: AIR, q: 0 };
				}),
			);
			expect(meshes.length).toBe(8);
			const edges = new Map<string, number>();
			const lit = new Map<string, number[]>();
			let out = 0;
			let all = 0;
			for (const m of meshes) {
				const off = [m.x, m.y, m.z].map((c) => c * CHUNK_SIZE * 4);
				const at = (v: number) => [0, 1, 2].map((a) => m.positions[v * 3 + a] + off[a]);
				const key = (v: number) =>
					at(v)
						.map((c) => c.toFixed(3))
						.join();
				for (let t = 0; t < m.indices.length; t += 3) {
					const v = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
					for (let k = 0; k < 3; k++) {
						const [a, b] = [key(v[k]), key(v[(k + 1) % 3])];
						if (a === b) continue;
						edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
						edges.set(`${b}|${a}`, (edges.get(`${b}|${a}`) ?? 0) - 1);
					}
					const [p, q, r] = v.map(at);
					const u = q.map((c, i) => c - p[i]);
					const w = r.map((c, i) => c - p[i]);
					const n = [
						u[1] * w[2] - u[2] * w[1],
						u[2] * w[0] - u[0] * w[2],
						u[0] * w[1] - u[1] * w[0],
					];
					all += Math.hypot(...n);
					if (n[0] * p[0] + n[1] * p[1] + n[2] * p[2] > 0) out += Math.hypot(...n);
					if (name === "Brick" || name === "Concrete") continue;
					for (const i of v) {
						const own = [0, 1, 2].map((a) => m.normals[i * 3 + a]);
						const had = lit.get(key(i));
						if (!had) lit.set(key(i), own);
						else for (let a = 0; a < 3; a++) expect(Math.abs(had[a] - own[a])).toBeLessThan(1e-4);
					}
				}
			}
			expect(
				[...edges.values()].every((n) => n === 0),
				name,
			).toBe(true);
			expect(out / all, name).toBeGreaterThan(0.97);
		}
	});

	it("lights a cube's faces square, with corners of their own", () => {
		const [mesh] = meshAll(pad(id("Brick"), 0.6));
		for (let v = 0; v < mesh.materials.length; v++) {
			const n = [0, 1, 2].map((a) => Math.abs(mesh.normals[v * 3 + a])).sort();
			expect(n[2]).toBeCloseTo(1, 5);
			expect(n[1]).toBeCloseTo(0, 5);
		}
		// None left over that no triangle uses.
		expect(new Set(mesh.indices).size).toBe(mesh.materials.length);
	});
});
