/**
 * Whether the eye is in terrain's water (core/waterMap.ts): in it and
 * nowhere else, though a lake's top may be over a hill's inside, an empty
 * cave or the nothing below the map. On grids built here voxel by voxel, and
 * at the place it was first seen.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { readRbx, walk } from "../src/core/rbx/index.js";
import {
	AIR,
	CHUNK_SIZE,
	decodeSmoothGrid,
	TERRAIN_MATERIALS,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { WaterState } from "../src/extensions/placeEditor/app/viewport/water.js";
import { nodeKey } from "../src/extensions/placeEditor/core/terrainLod.js";
import { ChunkCache, terrainSource } from "../src/extensions/placeEditor/core/terrainMesh.js";
import {
	WATER_DEFAULT,
	type WaterBlock,
	WaterMesher,
	waterOver,
} from "../src/extensions/placeEditor/core/terrainWater.js";
import {
	GROUND,
	OPEN,
	type WaterMap,
	WET,
	waterMap,
	waterMapAt,
	waterMapBytes,
	waterOverEye,
} from "../src/extensions/placeEditor/core/waterMap.js";
import { type Field, gridOf, type Voxel } from "./terrainGrids.js";

const ROCK = TERRAIN_MATERIALS.indexOf("Rock");
const rock: Voxel = { m: ROCK, q: 255 };
const water: Voxel = { m: WATER, q: 255 };
const air: Voxel = { m: AIR, q: 0 };
const EXAMPLE = path.join(
	import.meta.dirname,
	"..",
	"examples",
	"cliffside-haven-sketches",
	"place.rbxl",
);

/** A grid's map, and its water as `level` draws it. */
function read(bytes: Uint8Array, level = 0) {
	const source = terrainSource(bytes);
	const mesher = new WaterMesher(source, new ChunkCache(source));
	const blocks = [...mesher.levels[level].keys()].flatMap((k) => mesher.mesh(k) ?? []);
	return { map: waterMap(source, mesher.states), blocks };
}
const overIn = ({ map, blocks }: { map: WaterMap | null; blocks: WaterBlock[] }, eye: number[]) =>
	waterOverEye(map as WaterMap, blocks, eye);

/**
 * Along x, 128 studs: water 40 studs deep over rock, its top at 96 studs. In
 * the rock an empty cave (x 16 to 40 studs, y 16 to 32) and one full of
 * water (x 64 to 88). In the water an arch (x 16 to 40, y 72 to 80) and a
 * pocket of air under a roof of rock (x 64 to 88, y 72 to 80). From x 104 a
 * hill of rock stands out of it, with a cave full of water in it (x 112 to
 * 120, y 40 to 56).
 */
const world: Field = (x, y) => {
	const within = (x0: number, x1: number, y0: number, y1: number) =>
		x * 4 >= x0 && x * 4 < x1 && y * 4 >= y0 && y * 4 < y1;
	if (within(16, 40, 16, 32)) return air;
	if (within(64, 88, 16, 32)) return water;
	if (within(112, 120, 40, 56)) return water;
	if (within(16, 40, 72, 80)) return rock;
	if (within(64, 88, 72, 80)) return air;
	if (within(60, 92, 72, 84)) return rock;
	if (y * 4 < 56 || (x * 4 >= 104 && y * 4 < 112)) return rock;
	return y * 4 < 96 ? water : air;
};
const MIDDLE = 62;

describe("whether the eye is in the water", () => {
	const lake = read(gridOf([0, 0, 0], [0, 0, 0], world));
	const at = (x: number, y: number) => overIn(lake, [x, y, MIDDLE]);

	it("is in a lake, by as many studs as are over it", () => {
		expect(at(52, 70)).toBeCloseTo(26, 3);
		expect(at(52, 95.5)).toBeCloseTo(0.5, 3);
		// Just over the bed as drawn, half a voxel over its last full one.
		expect(at(52, 58.5)).toBeCloseTo(37.5, 3);
	});

	it("is not over the water, nor above it in the rock", () => {
		expect(at(52, 96.5)).toBeNull();
		expect(at(52, 130)).toBeNull();
		expect(at(114, 105)).toBeNull();
	});

	it("is not in the ground under a lake, nor in an empty cave there", () => {
		for (const y of [2, 10, 40, 50, 53]) expect(at(52, y), `${y}`).toBeNull();
		for (const y of [17, 24, 31]) expect(at(28, y), `${y}`).toBeNull();
		// Told by the surface alone, it was all of these.
		expect(waterOver(lake.blocks, [28, 24, MIDDLE])).toBeCloseTo(72, 3);
	});

	it("is not below the map", () => {
		for (const y of [-1, -30, -500]) expect(at(52, y), `${y}`).toBeNull();
	});

	it("is not in a pocket of air under the water", () => {
		for (const y of [73, 76, 79]) expect(at(76, y), `${y}`).toBeNull();
	});

	it("is in a cave full of water, under a lake or under dry rock", () => {
		// Up to the nearest surface that faces up, as anywhere under it: the water's under the pocket.
		expect(at(76, 24)).toBeCloseTo(48, 3);
		// No surface over it at all: up to the cave's roof.
		expect(waterOver(lake.blocks, [116, 48, MIDDLE])).toBeNull();
		expect(at(116, 48)).toBeCloseTo(8, 3);
	});

	it("is under an arch in the water, beside it and over it", () => {
		for (const y of [60, 66, 70.5, 82, 90]) expect(at(28, y), `${y}`).toBeCloseTo(96 - y, 3);
	});

	it("is not beside a hanging body of water, nor under it", () => {
		const box = read(
			gridOf([0, 0, 0], [0, 0, 0], (x, y, z) =>
				[x, y, z].every((v) => v >= 8 && v < 16) ? water : air,
			),
		);
		expect(overIn(box, [48, 48, 48])).toBeCloseTo(16, 3);
		for (const eye of [
			[29, 48, 48],
			[67, 48, 48],
			[48, 29, 48],
			[48, 67, 48],
			[30, 30, 30],
		])
			expect(overIn(box, eye), eye.join()).toBeNull();
	});

	it("says the same whatever level of detail the water is drawn at, past a voxel from its surface", () => {
		const bytes = gridOf([0, 0, 0], [0, 0, 0], world);
		/** Whether water meets air in the voxels round `eye`: there the surface as drawn decides. */
		const bySurface = (eye: number[]) => {
			const seen = new Set<number>();
			for (let k = 0; k < 27; k++) {
				const step = [(k % 3) - 1, (Math.floor(k / 3) % 3) - 1, Math.floor(k / 9) - 1];
				const [x, y, z] = eye.map((v, a) => Math.floor(v / 4) + step[a]);
				seen.add(waterMapAt(lake.map as WaterMap, x, y, z));
			}
			return seen.has(OPEN) && seen.has(WET);
		};
		let asked = 0;
		for (const level of [1, 2]) {
			const coarse = read(bytes, level);
			expect(coarse.blocks[0].level).toBe(level);
			for (let x = 10; x < 100; x += 3)
				for (let y = -9.1; y < 110; y += 2.5) {
					const eye = [x, y, MIDDLE];
					if (bySurface(eye)) continue;
					asked++;
					expect(overIn(coarse, eye) !== null, `level ${level} at ${eye}`).toBe(
						overIn(lake, eye) !== null,
					);
				}
		}
		expect(asked).toBeGreaterThan(1500);
	});

	it("goes by the surface as drawn within a voxel of it, over a shore as in the open", () => {
		// A bed that rises a quarter of a voxel each voxel out of water of a level that
		// changes from place to place, each voxel as full as the ground or the water stands in it.
		const field: Field = (x, y, z) => {
			const share = (h: number) => Math.min(1, Math.max(0, h - y));
			const full = (h: number) => Math.max(0, Math.round(share(h) * 255) - 1);
			const bed = 12 + x * 0.25;
			const level = 17.5 + 0.8 * Math.sin(x / 3) * Math.cos(z / 4);
			if (share(bed) > 0)
				return { m: ROCK, q: full(bed), ...(share(level) > 0 ? { wet: full(level) + 1 } : {}) };
			return share(level) > 0 ? { m: WATER, q: full(level) } : air;
		};
		const shore = read(gridOf([0, 0, 0], [0, 0, 0], field));
		let under = 0;
		let not = 0;
		for (let x = 8; x < 120; x += 1.7)
			for (let z = 8; z < 120; z += 5.3)
				for (let y = 66; y < 76; y += 0.45) {
					const eye = [x, y, z];
					// Down in the bank the surface is hidden, and says nothing of the eye.
					if (y / 4 < 12 + (x / 4) * 0.25) continue;
					const was = waterOver(shore.blocks, eye);
					expect(overIn(shore, eye), eye.join()).toBe(was);
					if (was === null) not++;
					else under++;
				}
		expect(under).toBeGreaterThan(2000);
		expect(not).toBeGreaterThan(2000);
	});

	it("is not under the sea it was seen under, from below a city's map", () => {
		const doc = readRbx(new Uint8Array(readFileSync(EXAMPLE)));
		const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain");
		const grid = terrain?.props.get("SmoothGrid")?.value as Uint8Array;
		const source = terrainSource(grid);
		const mesher = new WaterMesher(source, new ChunkCache(source));
		const map = waterMap(source, mesher.states) as WaterMap;
		const [x, z] = [6034, -159];
		for (const level of [0, 1, 2]) {
			const side = 128 * 2 ** level;
			const [nx, nz] = [Math.floor(x / side), Math.floor(z / side)];
			const blocks = [-2, -1, 0].flatMap((y) => mesher.mesh(nodeKey(level, nx, y, nz)) ?? []);
			const over = (y: number) => waterOverEye(map, blocks, [x, y, z]);
			// The surface alone: 139 studs of water over the eye.
			if (level === 0) expect(waterOver(blocks, [x, -159, z])).toBeCloseTo(139, 0);
			expect(over(-159)).toBeNull();
			expect(over(-110)).toBeNull();
			// The sea itself, and the air over it.
			expect(over(-60)).toBeCloseTo(40, 0);
			expect(over(-10)).toBeNull();
		}
		// Less than an eighth of what the file has for the whole of its ground.
		expect(waterMapBytes(map)).toBeLessThan(grid.length / 8);
		// A whole city's terrain is read: a small computer takes more than five seconds.
	}, 60_000);
});

describe("the map of a grid's water", () => {
	it("has every voxel of the chunks with water, and those of the next that touch them", () => {
		// Water in the middle chunk alone; ground and air of no pattern round it.
		const speck = (x: number, y: number, z: number) =>
			(Math.imul(x * 73856093, 1) ^ Math.imul(y * 19349663, 1) ^ Math.imul(z * 83492791, 1)) >>> 7;
		const inside = (v: number) => v >= 0 && v < CHUNK_SIZE;
		const bytes = gridOf([-1, -1, -1], [1, 1, 1], (x, y, z) => {
			const k = speck(x, y, z) % 5;
			if (k < 2) return [air, rock][k];
			return [x, y, z].every(inside) ? water : k === 2 ? air : rock;
		});
		const map = waterMap(terrainSource(bytes)) as WaterMap;
		let read = 0;
		let off = 0;
		for (const c of decodeSmoothGrid(bytes).chunks)
			for (let y = 0; y < CHUNK_SIZE; y++)
				for (let z = 0; z < CHUNK_SIZE; z++)
					for (let x = 0; x < CHUNK_SIZE; x++) {
						const v = [c.x, c.y, c.z].map((n, a) => n * CHUNK_SIZE + [x, y, z][a]);
						if (!v.every((n) => n >= -1 && n <= CHUNK_SIZE)) continue;
						const m = c.material?.[voxelIndex(x, y, z)];
						const is = m === AIR ? OPEN : m === WATER ? WET : GROUND;
						read++;
						if (waterMapAt(map, v[0], v[1], v[2]) !== is) off++;
					}
		expect(read).toBe((CHUNK_SIZE + 2) ** 3);
		expect(off).toBe(0);
		expect(waterMapAt(map, 0, 500, 0)).toBe(OPEN);
	});

	it("is none for a place without water", () => {
		expect(waterMap(terrainSource(gridOf([0, 0, 0], [0, 0, 0], () => rock)))).toBeNull();
	});

	it("takes next to nothing for a wide flat sea", () => {
		const map = waterMap(
			terrainSource(gridOf([0, 0, 0], [7, 1, 7], (_x, y) => (y < 4 ? rock : y < 40 ? water : air))),
		);
		expect(waterMapBytes(map)).toBeLessThan(128 * 32);
	});
});

describe("what a view keeps of it", () => {
	it("is in a cave full of water with no surface drawn, and asks again as the map changes", () => {
		const cave = read(
			gridOf([0, 0, 0], [0, 0, 0], (x, y, z) =>
				[x, y, z].every((v) => v >= 8 && v < 16) ? water : rock,
			),
		);
		const state = new WaterState();
		state.look = WATER_DEFAULT;
		expect(state.isUnder([48, 48, 48])).toBe(false);
		state.setMap(cave.map);
		expect(state.isUnder([48, 48, 48])).toBe(true);
		expect(state.isUnder([48, 90, 48])).toBe(false);
		// Asked again at the same place once the water is gone.
		expect(state.isUnder([48, 48, 48])).toBe(true);
		state.setMap(null);
		expect(state.isUnder([48, 48, 48])).toBe(false);
	});
	it("is never under it in an orthographic view, which looks from nowhere", () => {
		const cave = read(
			gridOf([0, 0, 0], [0, 0, 0], (x, y, z) =>
				[x, y, z].every((v) => v >= 8 && v < 16) ? water : rock,
			),
		);
		const state = new WaterState();
		state.look = WATER_DEFAULT;
		state.setMap(cave.map);
		state.flat = true;
		expect(state.isUnder([48, 48, 48])).toBe(false);
		expect(state.hidesSky([48, 48, 48])).toBe(false);
		state.flat = false;
		expect(state.isUnder([48, 48, 48])).toBe(true);
	});
});
