/**
 * Terrain's grass (core/terrainGrass.ts, app/viewport/grass.ts): where tufts
 * stand on a node's ground, and which of them a frame draws, how tall and
 * how they sway, on grids built here voxel by voxel.
 */

import { describe, expect, it } from "vitest";

import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import { GrassState, grassAtLevel } from "../src/extensions/placeEditor/app/viewport/grass.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import {
	GRASS_LENGTH_DEFAULT,
	globalWind,
	grassLook,
	grassTufts,
	TUFT_BLADES,
	TUFT_FLOATS,
	tuftMesh,
} from "../src/extensions/placeEditor/core/terrainGrass.js";
import {
	packTerrainLook,
	type TerrainBlock,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { gridOf } from "./terrainGrids.js";

const GRASS = TERRAIN_MATERIALS.indexOf("Grass");
const ROCK = TERRAIN_MATERIALS.indexOf("Rock");

/** One chunk of flat ground 8 voxels (32 studs) up, of `material`, or rising `rise` voxels a voxel along x from x = 0. */
function ground(material: number, rise = 0): TerrainBlock {
	const grid = gridOf([0, 0, 0], [0, 0, 0], (x, y) => {
		const h = Math.min(30, 8 + rise * x);
		if (y + 1 <= h) return { m: material, q: 255 };
		if (y < h) return { m: material, q: Math.max(0, Math.round((h - y) * 255) - 1) };
		return { m: AIR, q: 0 };
	});
	const looks = terrainLooks(null, null);
	const mesher = new TerrainMesher(grid, Uint32Array.from(looks, packTerrainLook));
	return mesher.mesh("0,0,0")!;
}

/** The grass's state, its tufts made whole in the frame that asks for them. */
function atOnce(): GrassState {
	const g = new GrassState();
	g.makeMs = Infinity;
	return g;
}

describe("terrain's grass", () => {
	it("reads Decoration, GrassLength and GlobalWind, Studio's defaults where none", () => {
		expect(grassLook(undefined)).toEqual({ on: false, length: GRASS_LENGTH_DEFAULT });
		expect(globalWind(undefined)).toEqual([0, 0, 0]);
	});

	it("stands tufts on Grass facing up, as many as asked, the same each time, none on Rock or a steep slope", () => {
		const flat = ground(GRASS);
		const tufts = grassTufts(flat, 2);
		// The chunk's top, 128 studs a side, less its edge on the grid's side: near 2 a stud.
		expect(tufts.count).toBeGreaterThan(128 * 128 * 2 * 0.85);
		expect(tufts.count).toBeLessThan(128 * 128 * 2 * 1.1);
		// On the ground, 34 studs up: a full voxel's top, half a voxel over it (a little lower at the grid's own edge).
		for (let k = 0; k < tufts.count; k++)
			expect(Math.abs(tufts.data[k * TUFT_FLOATS + 1] - 34)).toBeLessThan(3);
		expect(tufts.colour).not.toBeNull();
		// Meshed again, the same grass.
		expect(
			Buffer.from(grassTufts(ground(GRASS), 2).data.buffer).equals(Buffer.from(tufts.data.buffer)),
		).toBe(true);
		expect(grassTufts(ground(ROCK), 2).count).toBe(0);
		// A slope rising 1.5 voxels a voxel (56 degrees), up to the chunk's top: grass only on
		// the facets of its steps gentler than 45 degrees, well under half as thick as on the flat.
		const steep = grassTufts(ground(GRASS, 1.5), 2);
		let onSlope = 0;
		for (let k = 0; k < steep.count; k++) {
			const x = steep.data[k * TUFT_FLOATS];
			if (x > 8 && x < 56) onSlope++;
		}
		expect(onSlope).toBeLessThan(48 * 124 * 2 * 0.45);
	});

	it("makes a tuft of thin blades, both faces drawn", () => {
		const m = tuftMesh([90, 140, 60]);
		expect(m.vertices.length).toBe(TUFT_BLADES * 3 * 6);
		expect(m.indices.length).toBe(TUFT_BLADES * 6);
		// Each vertex a terrain vertex: its look in a z below -1.5.
		for (let v = 0; v < m.vertices.length / 6; v++)
			expect(m.vertices[v * 6 + 5]).toBeLessThan(-1.5);
	});

	it("makes a node's tufts over several frames, drawing none of it till then, and those just past the reach ahead", () => {
		const block = ground(GRASS);
		const g = new GrassState();
		g.makeMs = 0;
		g.setBlocks([block]);
		g.quality = { reach: 60, perStud: 2, most: 100_000 };
		g.look = { on: true, length: 0.7 };
		// 100 studs from its side, past the reach and what is made ahead: nothing to make.
		g.rows([-110, 40, 64]);
		expect(g.waiting).toBe(0);
		// 90 studs, within what is made ahead: made, a step a frame, though none of it is drawn.
		let frames = 0;
		do g.rows([-90, 40, 64]);
		while (g.waiting > 0 && ++frames < 1000);
		expect(frames).toBeGreaterThan(3);
		expect(g.drawn).toBe(0);
		// Within reach, all of it is there at once, as made whole.
		const got = g.rows([64, 40, 64])!;
		const whole = atOnce();
		whole.setBlocks([block]);
		whole.quality = g.quality;
		whole.look = g.look;
		const want = whole.rows([64, 40, 64])!;
		expect(got.count).toBe(want.count);
		const words = (r: typeof got) => Buffer.from(r.rows.buffer, 0, r.count * SCENE_STRIDE * 4);
		expect(words(got).equals(words(want))).toBe(true);
		// A new ground under a camera that stays: drawn once made, without it moving.
		g.setBlocks([ground(GRASS)]);
		expect(g.rows([64, 40, 64])).toBeNull();
		expect(g.waiting).toBe(1);
		let last: ReturnType<typeof g.rows>;
		do last = g.rows([64, 40, 64]);
		while (g.waiting > 0);
		expect(last?.count).toBe(want.count);
	});

	it("under a SketchbookEffect's page, draws the same tufts, each node's farthest first", () => {
		const block = ground(GRASS);
		const eye = [64, 40, 64];
		const tuftsOf = (paged: boolean) => {
			const g = atOnce();
			g.setBlocks([block]);
			g.quality = { reach: 60, perStud: 2, most: 100_000 };
			g.look = { on: true, length: 0.7 };
			const got = g.rows(eye, paged)!;
			// Written again where the page comes or goes, though nothing moved.
			expect(g.rows(eye, paged)).toBeUndefined();
			expect(g.rows(eye, !paged)).toBeTruthy();
			return Array.from({ length: got.count }, (_, k) => [
				...new Uint32Array(got.rows.buffer, k * SCENE_STRIDE * 4, SCENE_STRIDE),
			]);
		};
		const plain = tuftsOf(false);
		const paged = tuftsOf(true);
		expect(paged.map((r) => r.join()).sort()).toEqual(plain.map((r) => r.join()).sort());
		const at = new Float32Array(1);
		const words = new Uint32Array(at.buffer);
		const far = paged.map((r) =>
			Math.hypot(
				...[0, 1, 2].map((a) => {
					words[0] = r[9 + a];
					return at[0] - eye[a];
				}),
			),
		);
		for (let k = 1; k < far.length; k++) expect(far[k]).toBeLessThan(far[k - 1] + 60 / 256 + 1e-3);
	});

	it("draws none below Level 6, and less on a touch screen", () => {
		expect(grassAtLevel(5, false)).toBeNull();
		const desk = grassAtLevel(21, false)!;
		const touch = grassAtLevel(21, true)!;
		expect(touch.reach).toBeLessThan(desk.reach);
		expect(touch.most).toBeLessThan(desk.most);
		expect(grassAtLevel(10, false)!.most).toBeLessThan(desk.most);
	});

	it("draws more tufts nearer the camera, no more than the most, still at rest, swaying only in the preview", () => {
		const block = ground(GRASS);
		const g = atOnce();
		g.setBlocks([block]);
		g.quality = { reach: 60, perStud: 2, most: 100_000 };
		// Off without Decoration.
		expect(g.rows([64, 40, 64])).toBeNull();
		g.look = { on: true, length: 0.7 };
		const got = g.rows([64, 40, 64])!;
		expect(got.count).toBeGreaterThan(1000);
		expect(got.runs).toHaveLength(1);
		// Thinner with distance: within 20 studs of the eye's foot, more a stud than past 40.
		const per = (lo: number, hi: number) => {
			let n = 0;
			for (let k = 0; k < got.count; k++) {
				const r = k * SCENE_STRIDE;
				const d = Math.hypot(got.rows[r + 9] - 64, got.rows[r + 11] - 64);
				if (d >= lo && d < hi) n++;
			}
			return n / (Math.PI * (hi * hi - lo * lo));
		};
		expect(per(0, 20)).toBeGreaterThan(per(40, 50) * 1.5);
		// Nothing written again till the camera moves.
		expect(g.rows([64, 40, 64])).toBeUndefined();
		expect(g.rows([64.1, 40, 64])).toBeUndefined();
		expect(g.rows([70, 40, 64])).toBeDefined();
		// Wind without the preview: still.
		g.wind = [10, 0, 0];
		g.clock = 1;
		g.rows([70, 40, 64]);
		expect(g.swaying()).toBe(false);
		g.clock = 2;
		expect(g.rows([70, 40, 64])).toBeUndefined();
		// The preview on: it sways, written each frame, bent downwind.
		g.preview = true;
		const a = g.rows([70, 40, 64])!;
		const lean = a.rows[3] / a.rows[4];
		expect(g.swaying()).toBe(true);
		g.clock = 2.5;
		const b = g.rows([70, 40, 64])!;
		expect(b).toBeTruthy();
		expect(lean).toBeGreaterThan(0);
		// Held to the most.
		g.quality = { reach: 60, perStud: 2, most: 500 };
		expect(g.rows([70, 40, 64])!.count).toBe(500);
	});
});
