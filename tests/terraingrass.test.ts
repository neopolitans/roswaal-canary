/**
 * Terrain's grass (core/terrainGrass.ts, app/viewport/grass.ts): where tufts
 * stand on a node's ground, and which of them a frame draws, how tall and
 * how they sway, on grids built here voxel by voxel.
 */

import { describe, expect, it } from "vitest";

import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import {
	GrassState,
	grassAtLevel,
	STUDIO_TUFTS,
} from "../src/extensions/placeEditor/app/viewport/grass.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { BLEND_ONE, BLEND_SHIFT } from "../src/extensions/placeEditor/core/terrainBlocks.js";
import {
	BLADE_BIT,
	BLADE_THROUGH,
	BLADE_UP,
	bladeStuds,
	GRASS_LENGTH_DEFAULT,
	GRASS_ROW,
	globalWind,
	grassLook,
	grassTufts,
	PLAIN_BIT,
	ROOT_SHADE,
	SHARE_LEAST,
	SHARE_SPREAD,
	TIP_SHADE,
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

	it("makes a tuft of Studio's flat blades: its size, its colours root to tip, each face lit by its own normal, plain unless textured", () => {
		// Cliffside Haven's Grass, 0.435, 0.494, 0.243.
		const colour = [111, 126, 62];
		const m = tuftMesh(colour);
		// Each blade two faces of three vertices of their own: a triangle each.
		expect(m.vertices.length).toBe(TUFT_BLADES * 6 * 6);
		expect(m.indices.length).toBe(TUFT_BLADES * 6);
		const at = (v: number) => [m.vertices[v * 6], m.vertices[v * 6 + 1], m.vertices[v * 6 + 2]];
		const looks = new Set<number>();
		for (let face = 0; face < TUFT_BLADES * 2; face++) {
			const [a, b, c] = [0, 1, 2].map((k) => m.indices[face * 3 + k]);
			const [pa, pb, pc] = [a, b, c].map(at);
			// A root's two corners on the ground, its tip one unit up.
			const ys = [pa, pb, pc].map((p) => p[1]).sort();
			expect(ys).toEqual([0, 0, 1]);
			const [r0, r1] = [pa, pb, pc].filter((p) => p[1] === 0);
			const tip = [pa, pb, pc].find((p) => p[1] === 1)!;
			// A base 0.3 to 0.46 studs wide (Studio's from above: about a third
			// to half a stud), and its tip leaning out 0.75 to 2 studs from it.
			const width = Math.hypot(r0[0] - r1[0], r0[2] - r1[2]);
			expect(width).toBeGreaterThanOrEqual(0.3 - 1e-6);
			expect(width).toBeLessThanOrEqual(0.46 + 1e-6);
			const lean = Math.hypot(tip[0] - (r0[0] + r1[0]) / 2, tip[2] - (r0[2] + r1[2]) / 2);
			expect(lean).toBeGreaterThan(0.6);
			expect(lean).toBeLessThan(2.1);
			// Its normal is its face's, the way its corners go round: the terrain
			// shaders lean it up and let the sun through (BLADE_UP, BLADE_THROUGH).
			const e1 = pb.map((x, k) => x - pa[k]);
			const e2 = pc.map((x, k) => x - pa[k]);
			const n = [
				e1[1] * e2[2] - e1[2] * e2[1],
				e1[2] * e2[0] - e1[0] * e2[2],
				e1[0] * e2[1] - e1[1] * e2[0],
			];
			const nl = Math.hypot(...n);
			const ox = m.vertices[a * 6 + 3];
			const oy = m.vertices[a * 6 + 4];
			// Unfolded as the shaders' terrainNormal does.
			const folded = [ox, oy, 1 - Math.abs(ox) - Math.abs(oy)];
			const t = Math.max(-folded[2], 0);
			folded[0] += folded[0] >= 0 ? -t : t;
			folded[1] += folded[1] >= 0 ? -t : t;
			const fl = Math.hypot(...folded);
			const dot = (n[0] * folded[0] + n[1] * folded[1] + n[2] * folded[2]) / nl / fl;
			expect(dot).toBeGreaterThan(0.999);
			for (const v of [a, b, c]) looks.add(Math.round(-m.vertices[v * 6 + 5] - 2));
		}
		// Two colours, root and tip, each a terrain look of the Grass material:
		// the root darker and greener, the tip near the material's own colour,
		// as Studio's blades measured at 0 to 0.25 and 2.75 to 3 studs up.
		const six = (c: number, k: number, shade: readonly number[]) =>
			Math.round((Math.min(255, c * shade[k]) * 63) / 255);
		const want = (shade: readonly number[]) =>
			GRASS_ROW |
			(six(colour[0], 0, shade) << 6) |
			(six(colour[1], 1, shade) << 12) |
			(six(colour[2], 2, shade) << 18);
		expect([...looks].sort()).toEqual([want(ROOT_SHADE), want(TIP_SHADE)].sort());
		expect(ROOT_SHADE).toEqual([0.55, 0.57, 0.19]);
		expect(TIP_SHADE).toEqual([0.97, 0.94, 0.57]);
		// Lit by the side turned to the sun, half as much again toward up, and
		// through from behind 1.5 times as much: Studio's blades lit from behind
		// were 1.33 times as bright as from in front, shadows off.
		expect(BLADE_UP).toBe(0.5);
		expect(BLADE_THROUGH).toBe(1.5);
		// Every vertex one material's (no blend), a blade's, and plain: no texture.
		for (let v = 0; v < m.blend.length / 2; v++) {
			expect(m.blend[v * 2] >>> BLEND_SHIFT).toBe(BLEND_ONE);
			expect(m.blend[v * 2 + 1]).toBe(BLADE_BIT | PLAIN_BIT);
		}
		// Textured grass (Rendering's Roswaal fix): the same blades, not plain.
		const t = tuftMesh(colour, true);
		expect(Buffer.from(t.vertices.buffer).equals(Buffer.from(m.vertices.buffer))).toBe(true);
		for (let v = 0; v < t.blend.length / 2; v++) expect(t.blend[v * 2 + 1]).toBe(BLADE_BIT);
	});

	it("stands blades as tall as Studio's for the GrassLength", () => {
		// Fitted to how much of a wall Studio's blades cover, height by height,
		// at GrassLength 0.35, 0.7 and 1 (22 Dec 2026): the tallest, at the
		// most a share reaches, as Studio's tallest at 0.7 and 1 (3.72 and 4.73
		// studs) to within 3%; at 0.35 a little over its 2.37, the rest of
		// its cover under it matching.
		const tallest = (length: number) => bladeStuds(length) * (SHARE_LEAST + SHARE_SPREAD);
		expect(Math.abs(tallest(0.7) / 3.72 - 1)).toBeLessThan(0.03);
		expect(Math.abs(tallest(1) / 4.73 - 1)).toBeLessThan(0.03);
		expect(tallest(0.35)).toBeGreaterThan(2.37);
		expect(tallest(0.35)).toBeLessThan(2.37 * 1.15);
		// The shortest of a tuft half its middling height.
		expect(SHARE_LEAST).toBe(0.5);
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

	it("draws none below Level 6, Studio's grass at Level 21, and less on a touch screen", () => {
		expect(grassAtLevel(5, false)).toBeNull();
		const desk = grassAtLevel(21, false)!;
		// Studio at Level 21 drew blades 225 studs off and none at 250, as thick
		// near the camera as STUDIO_TUFTS, some 1.8 blades a square stud.
		expect(desk).toEqual({ reach: 240, perStud: STUDIO_TUFTS, most: 50_000 });
		expect(STUDIO_TUFTS * TUFT_BLADES).toBeCloseTo(1.8, 5);
		expect(grassAtLevel(15, false)).toEqual(desk);
		expect(grassAtLevel(25, false)!.most).toBeGreaterThan(desk.most);
		const touch = grassAtLevel(21, true)!;
		expect(touch.reach).toBe(120);
		expect(touch.most).toBeLessThan(desk.most);
		// On a tablet, no more triangles than the old tufts' 67,000 and an eighth.
		expect(touch.most * TUFT_BLADES * 2).toBeLessThan(67_000 * 1.125);
		expect(grassAtLevel(10, false)!.most).toBeLessThan(desk.most);
		expect(grassAtLevel(6, false)!.reach).toBeLessThan(grassAtLevel(10, false)!.reach);
	});

	it("takes the Grass texture with Rendering's Textured grass, the rows written again", () => {
		const g = atOnce();
		g.setBlocks([ground(GRASS)]);
		g.quality = { reach: 60, perStud: 2, most: 100_000 };
		g.look = { on: true, length: 0.7 };
		expect(g.rows([64, 40, 64])).toBeTruthy();
		const plain = g.mesh()!;
		expect(plain.blend[1]).toBe(BLADE_BIT | PLAIN_BIT);
		expect(g.rows([64, 40, 64])).toBeUndefined();
		g.textured = true;
		expect(g.rows([64, 40, 64])).toBeTruthy();
		expect(g.mesh()).not.toBe(plain);
		expect(g.mesh()!.blend[1]).toBe(BLADE_BIT);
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
		// Thinner with distance, as Studio's: every tuft within 0.38 of the reach,
		// some 0.6 of them at its end. Within 20 studs of the eye's foot, more a stud than past 40.
		const per = (lo: number, hi: number) => {
			let n = 0;
			for (let k = 0; k < got.count; k++) {
				const r = k * SCENE_STRIDE;
				const d = Math.hypot(got.rows[r + 9] - 64, got.rows[r + 11] - 64);
				if (d >= lo && d < hi) n++;
			}
			return n / (Math.PI * (hi * hi - lo * lo));
		};
		expect(per(0, 20)).toBeGreaterThan(per(40, 50) * 1.2);
		expect(per(40, 50)).toBeGreaterThan(per(0, 20) * 0.6);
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
