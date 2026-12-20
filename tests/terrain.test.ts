/**
 * Terrain's voxel grid, read and written back.
 *
 * The grids here are written out by hand or built in the test; real places
 * are private and never enter this repository. Set `ROSWAAL_RBXL_CORPUS` to a
 * directory of places (a private copy) and every Terrain in it must also
 * read and write back byte for byte.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { RbxError } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import {
	CHUNK_VOXELS,
	decodeChunk,
	decodeMaterialColors,
	decodeSmoothGrid,
	decodeTerrainMaterials,
	encodeSmoothGrid,
	indexSmoothGrid,
	occupancyFraction,
	type SmoothGrid,
	TERRAIN_MATERIALS,
	terrainStats,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";

const hex = (s: string) => Uint8Array.from(s.trim().split(/\s+/), (b) => Number.parseInt(b, 16));
const id = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);

/**
 * One chunk at (-1, 0, 2): a full Grass voxel, Sand at occupancy byte 0x7f,
 * a full Rock voxel holding water (the escape), 256 Water voxels, then Air.
 */
const ONE_CHUNK = hex(`
	01 05
	ff 00 00 ff 00 00 ff 00 00 ff 00 02
	02
	46 7f
	88 00 ff
	81 ff
	${"80 ff ".repeat(126)}
	80 fc
`);

describe("a grid written by hand", () => {
	const grid = decodeSmoothGrid(ONE_CHUNK);

	it("finds the chunk where its index says", () => {
		expect(grid.version).toBe(1);
		expect(grid.chunks.map((c) => [c.x, c.y, c.z])).toEqual([[-1, 0, 2]]);
	});

	it("unpacks each run in x, then z, then y order", () => {
		const [c] = grid.chunks;
		expect(c.material![voxelIndex(0, 0, 0)]).toBe(id("Grass"));
		expect(c.occupancy![voxelIndex(0, 0, 0)]).toBe(255);
		expect(c.material![voxelIndex(1, 0, 0)]).toBe(id("Sand"));
		expect(c.occupancy![voxelIndex(1, 0, 0)]).toBe(0x7f);
		expect(c.material![voxelIndex(2, 0, 0)]).toBe(id("Rock"));
		expect(c.liquid![voxelIndex(2, 0, 0)]).toBe(0xff);
		// Water from (3, 0, 0) for 256 voxels: the rest of row z 0, rows z 1-7, three of row z 8.
		expect(c.material![voxelIndex(31, 0, 7)]).toBe(WATER);
		expect(c.material![voxelIndex(2, 0, 8)]).toBe(WATER);
		expect(c.material![voxelIndex(3, 0, 8)]).toBe(0);
		expect(c.material![voxelIndex(0, 31, 31)]).toBe(0);
	});

	it("reads occupancy as Studio reports it", () => {
		expect(occupancyFraction(id("Sand"), 0x7f)).toBeCloseTo(128 / 255);
		expect(occupancyFraction(id("Sand"), 254)).toBe(1);
		expect(occupancyFraction(id("Sand"), 255)).toBe(1);
		expect(occupancyFraction(0, 0)).toBe(0);
	});

	it("counts what it holds", () => {
		const s = terrainStats(grid);
		expect(s.voxels[id("Grass")]).toBe(1);
		expect(s.voxels[WATER]).toBe(256);
		expect(s.voxels[0]).toBe(CHUNK_VOXELS - 259);
		expect(s.wetVoxels).toBe(1);
		expect(s.partialVoxels).toBe(1);
		expect(s.bounds).toEqual({ min: [-1, 0, 2], max: [-1, 0, 2] });
	});

	it("writes back byte for byte", () => {
		expect(encodeSmoothGrid(grid)).toEqual(ONE_CHUNK);
	});
});

describe("a grid built here", () => {
	const chunk = (
		x: number,
		y: number,
		z: number,
		fill: (i: number) => [number, number, number],
	) => {
		const material = new Uint8Array(CHUNK_VOXELS);
		const occupancy = new Uint8Array(CHUNK_VOXELS);
		const liquid = new Uint8Array(CHUNK_VOXELS);
		for (let i = 0; i < CHUNK_VOXELS; i++) [material[i], occupancy[i], liquid[i]] = fill(i);
		return {
			x,
			y,
			z,
			uniform: null,
			material,
			occupancy,
			liquid: liquid.some(Boolean) ? liquid : null,
		};
	};
	// A hillside: solid below a sloping height, partial at the surface, water in a hollow.
	const hill = (i: number): [number, number, number] => {
		const x = i % 32;
		const z = (i >> 5) % 32;
		const y = i >> 10;
		const h = 8 + ((x + 2 * z) % 13);
		if (y < h) return [x < 16 ? id("Rock") : id("Grass"), 255, y === h - 1 && z < 4 ? 255 : 0];
		if (y === h) return [id("Mud"), (x * 7 + z) % 254, 0];
		if (y < 12) return [WATER, 255, 0];
		return [0, 0, 0];
	};
	const grid: SmoothGrid = {
		version: 1,
		chunkShift: 5,
		chunks: [
			chunk(-3, -1, 7, hill),
			{
				x: -3,
				y: -2,
				z: 7,
				uniform: { material: id("Basalt"), occupancy: 255 },
				material: null,
				occupancy: null,
				liquid: null,
			},
			{
				x: 4,
				y: 0,
				z: -9,
				uniform: { material: 0, occupancy: 0 },
				material: null,
				occupancy: null,
				liquid: null,
			},
		],
	};
	const bytes = encodeSmoothGrid(grid);

	it("reads back what was written", () => {
		const back = decodeSmoothGrid(bytes);
		expect(back.chunks.map((c) => [c.x, c.y, c.z])).toEqual([
			[-3, -1, 7],
			[-3, -2, 7],
			[4, 0, -9],
		]);
		expect(back.chunks[0]).toEqual(grid.chunks[0]);
		expect(back.chunks[1].uniform).toEqual({ material: id("Basalt"), occupancy: 255 });
		expect(back.chunks[2].uniform).toEqual({ material: 0, occupancy: 0 });
		expect(encodeSmoothGrid(back)).toEqual(bytes);
	});

	it("indexes each chunk by what its runs say", () => {
		const index = indexSmoothGrid(bytes);
		expect(index.chunks.map((c) => c.kind)).toEqual(["mixed", "solid", "air"]);
		expect(decodeChunk(bytes, index.chunks[1]).uniform).toEqual({
			material: id("Basalt"),
			occupancy: 255,
		});
	});
});

describe("grids it does not draw", () => {
	it("reads an empty grid and Expanded Terrain's header as no chunks", () => {
		expect(decodeSmoothGrid(hex("01 05")).chunks).toEqual([]);
		expect(decodeSmoothGrid(new Uint8Array()).chunks).toEqual([]);
		expect(decodeSmoothGrid(hex("03 04 04"))).toEqual({ version: 3, chunkShift: 4, chunks: [] });
		expect(encodeSmoothGrid(decodeSmoothGrid(hex("01 05")))).toEqual(hex("01 05"));
	});

	it("refuses what it cannot read", () => {
		expect(() => decodeSmoothGrid(hex("03 04 04 00 00"))).toThrow(RbxError);
		expect(() => decodeSmoothGrid(hex("01 06"))).toThrow(RbxError);
		expect(() => decodeSmoothGrid(ONE_CHUNK.subarray(0, 40))).toThrow(RbxError);
		// A run that would pass its chunk's end: 128 runs of 256, then one more voxel.
		expect(() =>
			decodeSmoothGrid(hex(`01 05 ${"00 ".repeat(12)} ${"80 ff ".repeat(128)} 02`)),
		).toThrow(RbxError);
	});

	it("keeps a place's own material slots by id", () => {
		const slot = 40;
		const bytes = hex(
			`01 05 ${"00 ".repeat(12)} ${`${(0x80 | slot).toString(16)} ff `.repeat(128)}`,
		);
		const [chunk] = decodeSmoothGrid(bytes).chunks;
		expect(chunk.uniform).toEqual({ material: slot, occupancy: 255 });
		expect(terrainStats(decodeSmoothGrid(bytes)).voxels[slot]).toBe(CHUNK_VOXELS);
		expect(encodeSmoothGrid(decodeSmoothGrid(bytes))).toEqual(bytes);
	});
});

describe("material properties", () => {
	it("reads MaterialColors by grid id", () => {
		const bytes = new Uint8Array(69).map((_, i) => i);
		const colors = decodeMaterialColors(bytes);
		expect(colors[0]).toBeNull();
		expect(colors[WATER]).toBeNull();
		expect(colors[id("Grass")]).toEqual([6, 7, 8]);
		expect(colors[id("Pavement")]).toEqual([66, 67, 68]);
	});

	it("reads Terrain.Materials", () => {
		const entry = (gridId: number, rgb: number[], value: number, variant: string) => {
			const name = new TextEncoder().encode(variant);
			const b = new Uint8Array(15 + name.length);
			const v = new DataView(b.buffer);
			v.setUint32(0, gridId, true);
			b.set(rgb, 4);
			v.setUint32(7, value, true);
			v.setUint32(11, name.length, true);
			b.set(name, 15);
			return [...b];
		};
		const bytes = Uint8Array.from([
			1,
			0,
			0,
			0,
			2,
			0,
			0,
			0,
			...entry(2, [111, 126, 62], 1280, ""),
			...entry(8, [99, 100, 102], 896, "Mossy"),
		]);
		expect(decodeTerrainMaterials(bytes)).toEqual([
			{ id: 2, color: [111, 126, 62], enumValue: 1280, variant: "" },
			{ id: 8, color: [99, 100, 102], enumValue: 896, variant: "Mossy" },
		]);
		expect(decodeTerrainMaterials(bytes.subarray(0, 20))).toBeNull();
	});
});

const root = process.env.ROSWAAL_RBXL_CORPUS;
const files = root ? readdirSync(root).filter((n) => /\.rbx[lm]x?$/i.test(n)) : [];

describe.skipIf(!root)("the place corpus's terrain", () => {
	it("reads and writes back every SmoothGrid byte for byte", () => {
		const problems: string[] = [];
		for (const name of files) {
			const doc = readRbx(new Uint8Array(readFileSync(join(root!, name))));
			for (const inst of walk(doc.roots)) {
				if (inst.className !== "Terrain") continue;
				const value = inst.props.get("SmoothGrid")?.value;
				if (!(value instanceof Uint8Array)) continue;
				try {
					if (!Buffer.from(encodeSmoothGrid(decodeSmoothGrid(value))).equals(Buffer.from(value)))
						problems.push(`${name}: written back differently`);
				} catch (error) {
					problems.push(`${name}: ${(error as Error).message}`);
				}
			}
		}
		expect(problems).toEqual([]);
	}, 120_000);
});
