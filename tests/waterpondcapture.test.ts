/**
 * A WaterEffect on Cliffside Haven's garden pond, drawn on Dawn from where
 * an iPad's test saw it go wrong (camera 52.2, 92.6, 177.4, turned X -24.5°
 * and Y 162.1°, down at the pond between a rock and the lawn): the pond a
 * few voxels across and a stud or two deep, its water level with the rock
 * round it. Each style: over the pond's far lobe no sheet of foam, which
 * stood up out of the pond as a white dome; on its near lobe, its bed seen
 * through it and not a sheet of its colour, both as a region's whiteness
 * (each pixel's least channel, high only where it is pale); and round the
 * pond, where the water's own (no WaterEffect) draws nothing over the place
 * with no water, on the rock and the lawn, nothing of it. And from beside
 * the stone lantern, its shadow on Anime's water dark and soft, not the
 * bed's stepped shadow seen through it. Without an adapter the tests are
 * skipped.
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
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { WaterMesher, waterLook } from "../src/extensions/placeEditor/core/terrainWater.js";
import {
	asBrowser,
	type Camera,
	found,
	note,
	roswaalFolder,
	type Settings,
	savePng,
	viewOf,
} from "./sketchView.js";

const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");

/** Cliffside Haven read once: its parts, its terrain and water meshed whole, and Terrain's water look. */
function havenOnce() {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const solid = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []);
	const mesher = new WaterMesher(solid.source, solid.cache);
	const water = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	return { scene, blocks, water, look: waterLook(terrain) };
}

/** Haven's own Lighting, its Sky's images and depth of field left out, with the Roswaal effects given alone. */
function havenLighting(effects: [string, Settings][]) {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.children = lighting.children.filter(
		(c) =>
			c.className !== "Sky" &&
			c.className !== "DepthOfFieldEffect" &&
			!new TextDecoder().decode(c.props.get("Tags")?.value as Uint8Array).includes(ROSWAAL_TAG),
	);
	for (const [className, settings] of effects) roswaalFolder(className, settings, lighting);
	return readLighting(doc);
}

const FOV_Y = (70 * Math.PI) / 180;

/** A camera where the view's corner puts it: its place, and X and Y turned as it reads them, degrees. */
function posed(eye: number[], rx: number, ry: number): Camera {
	const pitch = (-rx * Math.PI) / 180;
	const yaw = (ry * Math.PI) / 180;
	const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
	return { eye, at: eye.map((v, a) => v - 30 * back[a]), near: 0.1, far: 20000, fovY: FOV_Y };
}

/** Where world point `p` is in a frame of `size` drawn from `camera`: x and y, 0 to 1, y down. */
function onFrame(camera: Camera, size: [number, number], p: readonly number[]): [number, number] {
	const sub = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v - b[i]);
	const unit = (a: number[]) => a.map((v) => v / Math.hypot(...a));
	const cross = (a: number[], b: number[]) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
	const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const f = unit(sub(camera.at, camera.eye));
	const r = unit(cross(f, [0, 1, 0]));
	const u = cross(r, f);
	const d = sub(p, camera.eye);
	const t = Math.tan((camera.fovY ?? FOV_Y) / 2);
	const x = dot(d, r) / dot(d, f) / (t * (size[0] / size[1]));
	const y = dot(d, u) / dot(d, f) / t;
	return [(x + 1) / 2, (1 - y) / 2];
}

/** The rectangle, fractions of the frame, round world points `pts`. */
function rectOf(camera: Camera, size: [number, number], pts: number[][]): number[] {
	const on = pts.map((p) => onFrame(camera, size, p));
	const xs = on.map((o) => o[0]);
	const ys = on.map((o) => o[1]);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A world box's top face at y, x0..x1 by z0..z1, as its corners. */
const face = (x0: number, x1: number, z0: number, z1: number, y: number) => [
	[x0, y, z0],
	[x1, y, z0],
	[x0, y, z1],
	[x1, y, z1],
];

/** Mean whiteness, 0 to 1, of a rectangle: each pixel's least channel, high only where it is pale. */
function whiteness(rgba: Uint8Array, w: number, h: number, rect: number[]): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			const i = (y * w + x) * 4;
			sum += Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) / 255;
			n++;
		}
	return sum / Math.max(n, 1);
}

/** `rgba` with `rects` outlined in magenta: for looking at where a test measures. */
function marked(rgba: Uint8Array, w: number, h: number, rects: number[][]): Uint8Array {
	const out = rgba.slice();
	for (const r of rects) {
		const [x0, y0, x1, y1] = [r[0] * w, r[1] * h, r[2] * w, r[3] * h].map(Math.round);
		for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++)
			for (const y of [y0, y1]) if (y >= 0 && y < h) out.set([255, 0, 255, 255], (y * w + x) * 4);
		for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++)
			for (const x of [x0, x1]) if (x >= 0 && x < w) out.set([255, 0, 255, 255], (y * w + x) * 4);
	}
	return out;
}

/** The iPad's view of the pond, from the view's corner in its screenshot. */
const CAMERA = posed([52.2, 92.6, 177.4], -24.5, 162.1);
/** The frame: an iPad's 2296 x 1604 at half. */
const SIZE: [number, number] = [1148, 802];
/** The pond's water level, studs. */
const LEVEL = 88;

const STYLES = ["Anime", "Cartoon", "Sketched", "Painted"] as const;

/** Down at the pond from beside the stone lantern, where the author saw its shadow on the water stepped. */
const LANTERN = posed([49.4, 92.6, 176.8], -34.8, -167.4);
const LANTERN_SIZE: [number, number] = [960, 416];

/**
 * The lantern's shadow on the pond from LANTERN, as the frame with the
 * sun's shadows off less the frame with them, of 255: its mean at the
 * shadow's middle on the water; and out of it up the pond and to either
 * side, the largest step from one pixel to the next as a share of the way
 * down.
 */
function lanternShadow(shaded: Uint8Array, open: Uint8Array): { middle: number; steps: number[] } {
	const [w, h] = LANTERN_SIZE;
	const luma = (rgba: Uint8Array, x: number, y: number) => {
		const i = (Math.round(y) * w + Math.round(x)) * 4;
		return 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
	};
	const dark = (x: number, y: number) => luma(open, x, y) - luma(shaded, x, y);
	const px = (p: number[]) => {
		const [x, y] = onFrame(LANTERN, LANTERN_SIZE, p);
		return [x * w, y * h];
	};
	const [mx, my] = px([50.8, LEVEL, 182.1]);
	let sum = 0;
	for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += dark(mx + dx, my + dy);
	const steps = [
		[52.0, LEVEL, 186.9],
		[48.7, LEVEL, 187.6],
		[53.9, LEVEL, 184.8],
	].map((end) => {
		const [ex, ey] = px(end);
		const line = Array.from({ length: 101 }, (_, k) =>
			dark(mx + ((ex - mx) * k) / 100, my + ((ey - my) * k) / 100),
		);
		const range = Math.max(...line) - Math.min(...line);
		const most = Math.max(...line.slice(1).map((d, k) => Math.abs(d - line[k])));
		return most / Math.max(range, 1e-3);
	});
	return { middle: sum / 49, steps };
}

describe.skipIf(!found)("WaterEffect at Cliffside Haven's garden pond", () => {
	let back = () => undefined as void;
	const haven = found ? havenOnce() : null;
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	/** The pond's frames at `level`: the water's own, each of `styles`, and with no water. */
	async function frames(level: number, styles: readonly string[]) {
		const h = haven;
		if (!h) throw new Error("no adapter");
		const v = await viewOf(...SIZE, h.scene, level);
		v.view.setTerrain(h.blocks);
		v.view.setWaterLook(h.look);
		(v.view as unknown as { water: { clock: number } }).water.clock = 7;
		v.view.setWater(h.water);
		const own = await v.frame(havenLighting([]), CAMERA);
		const styled: Record<string, Uint8Array> = {};
		for (const style of styles)
			styled[style] = await v.frame(
				havenLighting([["WaterEffect", { WaterStyle: style }]]),
				CAMERA,
			);
		v.view.setWater([]);
		const dry = await v.frame(havenLighting([]), CAMERA);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		return { dry, own, styled };
	}

	// Where each is measured: the pond's far lobe and its near one, and round
	// the pond, the lawn and rock its water's own leaves bare.
	const far = rectOf(CAMERA, SIZE, face(43, 49, 190, 196, LEVEL));
	const near = rectOf(CAMERA, SIZE, face(48, 51, 183, 186, LEVEL));
	const round = rectOf(CAMERA, SIZE, face(34, 64, 176, 202, LEVEL));

	/** Mean difference, 0 to 1, of `a` from `dry` in `rect`, over the pixels where `own` is `dry`'s: what is drawn where the water's own draws nothing. */
	function past(a: Uint8Array, own: Uint8Array, dry: Uint8Array, rect: number[]): number {
		const [w, h] = SIZE;
		let sum = 0;
		let n = 0;
		for (
			let y = Math.max(0, Math.floor(rect[1] * h));
			y < Math.min(h, Math.floor(rect[3] * h));
			y++
		)
			for (
				let x = Math.max(0, Math.floor(rect[0] * w));
				x < Math.min(w, Math.floor(rect[2] * w));
				x++
			) {
				const i = (y * w + x) * 4;
				let bare = true;
				for (let k = 0; k < 3; k++) if (Math.abs(own[i + k] - dry[i + k]) > 2) bare = false;
				if (!bare) continue;
				for (let k = 0; k < 3; k++) sum += Math.abs(a[i + k] - dry[i + k]) / 255;
				n += 3;
			}
		return sum / Math.max(n, 1);
	}

	function measure(f: Awaited<ReturnType<typeof frames>>, style: string) {
		const s = f.styled[style];
		return {
			farWhite: whiteness(s, ...SIZE, far),
			nearWhite: whiteness(s, ...SIZE, near),
			// The water's own, for the numbers.
			ownFarWhite: whiteness(f.own, ...SIZE, far),
			ownNearWhite: whiteness(f.own, ...SIZE, near),
			past: past(s, f.own, f.dry, round),
		};
	}

	/**
	 * Each style's palest its near lobe may look, its least channel's mean: a
	 * sheet of its colour over the bed was 0.6 to 0.7 (Painted's 0.52), the
	 * bed seen through it 0.4 to 0.53. Sketched's own water is paper.
	 */
	const PALE: Record<string, number> = { Anime: 0.5, Cartoon: 0.52, Sketched: 0.6, Painted: 0.47 };

	function judge(m: ReturnType<typeof measure>, style: string) {
		// No sheet of foam over the far lobe, which stood up out of the pond:
		// 0.52 to 0.56 pale; the water there 0.27 to 0.39.
		expect(m.farWhite).toBeLessThan(0.45);
		// The bed seen through the near lobe, not a sheet of the water's colour.
		expect(m.nearWhite).toBeLessThan(PALE[style]);
		// Nothing drawn where the water's own draws nothing: on the lawn and the rock round it.
		expect(m.past).toBeLessThan(0.005);
	}

	it("draws each style on the pond with its bed seen through it, no foam standing over it, and nothing past it", async () => {
		const f = await frames(21, STYLES);
		savePng("pond-dry", marked(f.dry, ...SIZE, [far, near, round]), ...SIZE);
		savePng("pond-own", f.own, ...SIZE);
		const all = STYLES.map((style) => measure(f, style));
		note(
			"pond-21.txt",
			STYLES.map((style, k) => `${style} ${JSON.stringify(all[k])}`),
		);
		for (const [k, style] of STYLES.entries()) {
			savePng(`pond-${style.toLowerCase()}`, f.styled[style], ...SIZE);
			const m = all[k];
			judge(m, style);
		}
	}, 900_000);

	it("draws the lantern's shadow on Anime's water soft and dark, not the bed's stepped one", async () => {
		const h = haven;
		if (!h) throw new Error("no adapter");
		const v = await viewOf(...LANTERN_SIZE, h.scene, 21);
		v.view.setTerrain(h.blocks);
		v.view.setWaterLook(h.look);
		(v.view as unknown as { water: { clock: number } }).water.clock = 7;
		v.view.setWater(h.water);
		const lit = havenLighting([["WaterEffect", { WaterStyle: "Anime" }]]);
		const shaded = await v.frame(lit, LANTERN);
		const open = await v.frame({ ...lit, sunShadows: false }, LANTERN);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		savePng("pond-lantern-anime", shaded, ...LANTERN_SIZE);
		const { middle, steps } = lanternShadow(shaded, open);
		note("pond-lantern.txt", [JSON.stringify({ middle, steps })]);
		// Dark in its middle: the water's own shaded and the bed seen through
		// it darkened with it. Before, the bed's shadow alone: 19.
		expect(middle).toBeGreaterThan(55);
		// Soft out of it: before, the bed's stepped edge, 0.55 to 0.77 of it in one step.
		for (const s of steps) expect(s).toBeLessThan(0.25);
	}, 900_000);

	it("draws Anime so at Level 25", async () => {
		const f = await frames(25, ["Anime"]);
		savePng("pond-anime-25", f.styled.Anime, ...SIZE);
		const m = measure(f, "Anime");
		note("pond-25.txt", [JSON.stringify(m)]);
		judge(m, "Anime");
	}, 900_000);
});
