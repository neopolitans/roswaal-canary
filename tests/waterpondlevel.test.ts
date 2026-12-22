/**
 * Cliffside Haven's garden pond in Terrain's own water (no WaterEffect),
 * against Roblox Studio from where an iPad's test saw it facet and run over
 * the rock (rc.24: camera 49.4, 92.6, 176.8, turned X -34.8° and Y -167.4°).
 *
 * STUDIO is what Studio's own raycasts met through a 96 x 42 grid of that
 * view (70° high, Studio's 1920 x 832 viewport), Terrain alone, on 22 Dec
 * 2026: `#` the ground, else the water's top, in fiftieths of a stud over
 * 86.8 (STEPS). Studio's water there is level to within 0.7 of a stud
 * (87.33 to 88.00): a little lower over one part-full voxel, the rest 88.
 *
 * Here the same rays through Roswaal's water (terrainWater.ts) and its
 * ground (terrainRay.ts walks the mesher's): where both meet the water, the
 * same height; Roswaal's water where Studio's ground is, and Studio's water
 * where Roswaal's ground is, few, as the rock's bumps are our own and lie
 * elsewhere than Studio's (terrainShape.ts). Then on Dawn, the frame: of the
 * grid's cells where Studio meets water, how many show Roswaal's (a cell
 * shows it where the frame with water differs from the one without), and
 * of those where Studio meets the ground round the pond, how few. Without
 * an adapter the frame's test is skipped.
 *
 * SKETCH_OUT names a folder for the frames as PNG and the numbers.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { terrainRayHit } from "../src/extensions/placeEditor/core/terrainRay.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import {
	WATER_VERTEX,
	type WaterBlock,
	WaterMesher,
	waterLook,
} from "../src/extensions/placeEditor/core/terrainWater.js";
import { asBrowser, type Camera, found, note, savePng, viewOf } from "./sketchView.js";

const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");

/** Studio's rays through the view, row by row from the top: see the file's head. */
const STUDIO = [
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"################################################################################################",
	"#####################################################XY###YYYYYY################################",
	"#####################################################MNQUYYYYYYXWW##############################",
	"###################################################BDIMQUYYXWVUTSRS#############################",
	"#################################################rwAEIMQUXXWUTSQPOOO############################",
	"############################################qrrrruyCGJNQUXXWVTSRQONMKJI#########################",
	"###########################################rrrrrswzDGKNRUXXWVUTSQPONMKJIH#######################",
	"########################################yxwvutsruxCGKOSVYXXWVUTSRQPONL##########################",
	"####################################MLKJIHGFEDCEIMPTWYXXWWVUTTSRQQP#############################",
	"###############################YXWVVUTSRQQPONMNQUXYXXWWVVUTTSRRQP###############################",
	"##############################YYYYYYYYYYXXWVUUXYXXWWVVUUTTSRRQPPONN#############################",
	"##############################YYYYYYYYYYYYYYYXXWWVVUUTTSSRRQQPOONNML############################",
	"###############################YYYYYYYYYYYYYYXWWVVUTTSSRRQQPOONNMMLL############################",
	"##############################YYYYYYYYYYYYYYXXWWVUUTTSRRQQPOONNMMLLKK###########################",
	"###############################YYYYYYYYYYYYYXWWVVUUTSSRRQQPOONNMLLKKJ###########################",
	"###############################YYYYYYYYYYYYXXWWVVUTTSSRRQQPOONNMMLKKJJ##########################",
	"################################YYYYYYYYYYYXWWVVUUTTSSRRQQPPONNMMLLKJJII########################",
	"################################YYYYYYYYYYXXWWVVUUTTSSRRQQPPOONMMLLKKJJII#######################",
	"#################################YYYYYYYYXXXWWVVUUTTSSRRQQPPOONNMMLLKJJIH#######################",
	"###################################YYYYYYXXWWVVUUUTTSSRRQQPPOONNMMLLKKJIHG######################",
	"#####################################YYYXXXWWVVUUTTSSSRRQQPPOONNMMLLKKJIHGF#####################",
	"########################################XXWWVVVUUTTSSSRRQQPPOONNNMMLKJJIHGF#####################",
	"###########################################WVVUUUTTSSRRRQQPPOOONNMMLKJIIHGFE####################",
	"#############################################VUUUTTSSRRRQQPPPOONNMLLKJIHHGFE####################",
	"################################################STTSSRRRQQPPPOONMMLKKJIHGGFED###################",
	"##################################################QQQRRRQQPPPOONMLLKJJIHGGFED###################",
	"#####################################################OOOPPPPPONNMLLKJIIHGGFEDD##################",
	"#######################################################MMMMNNNNMMLKKJIIHGFF#####################",
	"########################################################JJKJJKKKKKKJJIH#########################",
	"##########################################################GGGGHHHHHHH###########################",
	"###########################################################EDEEEEEE#############################",
	"############################################################BBBBBB##############################",
	"##############################################################yy################################",
	"################################################################################################",
];
const STEPS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Studio's water's top through cell (i, j), studs, or null where it met the ground. */
const studioTop = (i: number, j: number): number | null => {
	const k = STEPS.indexOf(STUDIO[j][i]);
	return k < 0 ? null : 86.8 + k * 0.02;
};
const COLS = 96;
const ROWS = 42;

/** The iPad's view, as the view's corner reads it, and Studio's frame's shape. */
const EYE = [49.4, 92.6, 176.8];
const TURN = { x: -34.8, y: -167.4 };
const FOV_Y = (70 * Math.PI) / 180;
const ASPECT = 1920 / 832;

/** The camera's way forward, right and up, from its turn as the view's corner reads it. */
function axes() {
	const pitch = (-TURN.x * Math.PI) / 180;
	const yaw = (TURN.y * Math.PI) / 180;
	const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
	const fwd = back.map((v) => -v);
	const right = [-fwd[2], 0, fwd[0]].map((v, _a, r) => v / Math.hypot(r[0], r[2]));
	const up = [
		right[1] * fwd[2] - right[2] * fwd[1],
		right[2] * fwd[0] - right[0] * fwd[2],
		right[0] * fwd[1] - right[1] * fwd[0],
	];
	return { fwd, right, up };
}

/** The way through cell (i, j) of the grid, unit length. */
function rayOf(i: number, j: number): number[] {
	const { fwd, right, up } = axes();
	const t = Math.tan(FOV_Y / 2);
	const nx = (((i + 0.5) / COLS) * 2 - 1) * t * ASPECT;
	const ny = (1 - ((j + 0.5) / ROWS) * 2) * t;
	const d = fwd.map((f, a) => f + right[a] * nx + up[a] * ny);
	const l = Math.hypot(d[0], d[1], d[2]);
	return d.map((v) => v / l);
}

/** Cliffside Haven read once: its terrain meshed whole and the grid's chunks for the ground's rays. */
function havenOnce() {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const solid = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []);
	const mesher = new WaterMesher(solid.source, solid.cache);
	const water = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	return { doc, terrain, solid, blocks, water };
}

/** The water's triangles round the pond, nine numbers each. */
function pondTriangles(water: readonly WaterBlock[]): Float64Array {
	const out: number[] = [];
	for (const b of water) {
		if (b.max[0] < 20 || b.min[0] > 80 || b.max[2] < 160 || b.min[2] > 220) continue;
		const v = b.vertices;
		for (let t = 0; t < b.indices.length; t += 3)
			for (let k = 0; k < 3; k++) {
				const o = b.indices[t + k] * WATER_VERTEX;
				out.push(v[o], v[o + 1], v[o + 2]);
			}
	}
	return Float64Array.from(out);
}

/** How far along the ray from `o` the nearest of `tris` is, or Infinity (Möller and Trumbore). */
function nearestTriangle(tris: Float64Array, o: number[], d: number[]): number {
	let best = Infinity;
	for (let t = 0; t < tris.length; t += 9) {
		const e1 = [tris[t + 3] - tris[t], tris[t + 4] - tris[t + 1], tris[t + 5] - tris[t + 2]];
		const e2 = [tris[t + 6] - tris[t], tris[t + 7] - tris[t + 1], tris[t + 8] - tris[t + 2]];
		const p = [
			d[1] * e2[2] - d[2] * e2[1],
			d[2] * e2[0] - d[0] * e2[2],
			d[0] * e2[1] - d[1] * e2[0],
		];
		const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
		if (Math.abs(det) < 1e-12) continue;
		const s = [o[0] - tris[t], o[1] - tris[t + 1], o[2] - tris[t + 2]];
		const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
		if (u < 0 || u > 1) continue;
		const q = [
			s[1] * e1[2] - s[2] * e1[1],
			s[2] * e1[0] - s[0] * e1[2],
			s[0] * e1[1] - s[1] * e1[0],
		];
		const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
		if (v < 0 || u + v > 1) continue;
		const along = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
		if (along > 0 && along < best) best = along;
	}
	return best;
}

const haven = havenOnce();

/** Roswaal's water's top through cell (i, j), or null where its ground is nearer; and Studio's. */
function rays() {
	const tris = pondTriangles(haven.water);
	const cells: { i: number; j: number; ours: number | null; theirs: number | null }[] = [];
	for (let j = 0; j < ROWS; j++)
		for (let i = 0; i < COLS; i++) {
			const d = rayOf(i, j);
			const ground = terrainRayHit(haven.solid.cache, EYE, d, 200)?.t ?? Infinity;
			const wet = nearestTriangle(tris, EYE, d);
			const ours = wet < ground ? EYE[1] + d[1] * wet : null;
			cells.push({ i, j, ours, theirs: studioTop(i, j) });
		}
	return cells;
}

describe("Cliffside Haven's garden pond against Studio", () => {
	it("is level where Studio's is, ray by ray, and shows where Studio's water does", () => {
		const cells = rays();
		const both = cells.filter((c) => c.ours !== null && c.theirs !== null);
		const off = both.map((c) => Math.abs((c.ours as number) - (c.theirs as number)));
		off.sort((a, b) => a - b);
		const lowest = Math.min(...both.map((c) => c.ours as number));
		const oursOnly = cells.filter((c) => c.ours !== null && c.theirs === null).length;
		const theirsOnly = cells.filter((c) => c.ours === null && c.theirs !== null).length;
		note("pond-level.txt", [
			JSON.stringify({
				both: both.length,
				offMedian: off[off.length >> 1],
				offP95: off[Math.floor(off.length * 0.95)],
				offMost: off.at(-1),
				lowest,
				oursOnly,
				theirsOnly,
			}),
		]);
		// rc.24's: 623 rays both, off by 0.03 at the middle, 0.23 at the 95th, 0.83
		// at most; 86.51 its lowest; 16 ours alone, 253 Studio's alone.
		expect(both.length).toBeGreaterThan(680);
		// No sheet sloping down into the rock past a part-full voxel: Studio's lowest is 87.33.
		expect(lowest).toBeGreaterThan(87.25);
		expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(0.1);
		expect(off.at(-1)).toBeLessThan(0.5);
		// Where Studio's water shows, ours: the near part, where it ran on into
		// the shore and faded out over the rock.
		expect(theirsOnly).toBeLessThan(180);
		// Ours where Studio's ground is: slivers along the shore, where the
		// rock's bumps lie lower than Studio's.
		expect(oursOnly).toBeLessThan(60);
	});
});

describe.skipIf(!found)("Cliffside Haven's garden pond on Dawn, against Studio", () => {
	let back = () => undefined as void;
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	/** Haven's own Lighting, its Sky's images, depth of field and Roswaal's effects left out. */
	function havenLighting() {
		const lighting = haven.doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
		lighting.children = lighting.children.filter(
			(c) =>
				c.className !== "Sky" &&
				c.className !== "DepthOfFieldEffect" &&
				!new TextDecoder().decode(c.props.get("Tags")?.value as Uint8Array).includes(ROSWAAL_TAG),
		);
		return readLighting(haven.doc);
	}

	/** Studio's viewport at half. */
	const SIZE: [number, number] = [960, 416];

	it("shows its water where Studio's shows, and none over the rock round it", async () => {
		const { order } = outlinePlace(haven.doc);
		const index = new Map(order.map((inst, i) => [inst, i]));
		const workspace = haven.doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const scene = buildPlaceScene(workspace, (i) => index.get(i));
		const v = await viewOf(...SIZE, scene, 21);
		v.view.setTerrain(haven.blocks);
		v.view.setWaterLook(waterLook(haven.terrain));
		(v.view as unknown as { water: { clock: number } }).water.clock = 7;
		const { fwd } = axes();
		const camera: Camera = {
			eye: EYE,
			at: EYE.map((e, a) => e + 30 * fwd[a]),
			near: 0.1,
			far: 20000,
			fovY: FOV_Y,
		};
		const lighting = havenLighting();
		v.view.setWater(haven.water);
		const own = await v.frame(lighting, camera);
		v.view.setWater([]);
		const dry = await v.frame(lighting, camera);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		savePng("pond-level-own", own, ...SIZE);
		savePng("pond-level-dry", dry, ...SIZE);
		// A cell shows the water where most of its pixels differ from the frame without it.
		const [w, h] = SIZE;
		const shows = (i: number, j: number) => {
			let n = 0;
			let wet = 0;
			for (let y = Math.floor((j * h) / ROWS); y < Math.floor(((j + 1) * h) / ROWS); y++)
				for (let x = Math.floor((i * w) / COLS); x < Math.floor(((i + 1) * w) / COLS); x++) {
					const k = (y * w + x) * 4;
					const diff =
						Math.abs(own[k] - dry[k]) +
						Math.abs(own[k + 1] - dry[k + 1]) +
						Math.abs(own[k + 2] - dry[k + 2]);
					if (diff > 24) wet++;
					n++;
				}
			return wet * 2 > n;
		};
		let theirs = 0;
		let shared = 0;
		let round = 0;
		let over = 0;
		for (let j = 0; j < ROWS; j++)
			for (let i = 0; i < COLS; i++) {
				const s = shows(i, j);
				if (studioTop(i, j) !== null) {
					theirs++;
					if (s) shared++;
				} else if (j >= 8 && i >= 25 && i < 85) {
					round++;
					if (s) over++;
				}
			}
		note("pond-level-frame.txt", [JSON.stringify({ theirs, shared, round, over })]);
		// rc.24's: 429 of Studio's 876 cells (0.49), and 2 of the 1164 round the
		// pond. Studio's rays pass the stone lantern, which hides the pond's
		// near right in the frame, and our rock stands higher than Studio's on
		// its near left: about 0.6 is all.
		// Studio's water, ours too: its near part, which faded out over the rock.
		expect(shared / theirs).toBeGreaterThan(0.55);
		// Round the pond where Studio's ground is, slivers at most.
		expect(over / round).toBeLessThan(0.03);
	}, 900_000);
});
