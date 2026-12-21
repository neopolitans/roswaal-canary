/**
 * ShadingStyle Oil (sketchOil.ts): the tile of strokes, how a page is told
 * of it, and the page drawn by the view on Dawn over a small bright scene
 * with terrain and clouds: at its defaults, by each of its settings, its
 * presets, with lines, on one part alone, and as the camera moves. Without
 * an adapter the drawn tests are skipped.
 *
 * SKETCH_OUT names a folder for the frames and the numbers: see sketchView.ts.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	ROSWAAL_CLASSES,
	type RoswaalSetting,
	type RoswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import { SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_KEPT_SLOT,
	SKETCHBOOK_PAGE_WGSL,
	SKETCHBOOK_PAPER_SIZE,
	SKETCHBOOK_SHADING_STYLES,
	SKETCHBOOK_SLOT_FLOATS,
	SketchbookSlotTable,
	sketchbookPageWgsl,
	sketchbookPaper,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	OIL_KEPT_SLOT,
	SKETCHBOOK_STROKES_SIZE,
	sketchbookStrokeTile,
} from "../src/extensions/placeEditor/app/viewport/sketchOil.js";
import {
	asBrowser,
	type Camera,
	camera,
	fixtureTerrain,
	found,
	lightingWith,
	note,
	OUT,
	type Settings,
	savePng,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

describe("oil's settings", () => {
	const { SketchbookEffect: EFFECT, SketchbookStyle: STYLE } = ROSWAAL_CLASSES;
	const setting = (known: typeof EFFECT, name: string) =>
		known.settings.find((s) => s.name === name) as RoswaalSetting;

	it("are read with ShadingStyle Oil alone, on the effect and on a part", () => {
		for (const name of ["StrokeSize", "StrokeFlow", "Impasto"]) {
			expect(setting(EFFECT, name).appliesWhen).toEqual([{ setting: "ShadingStyle", is: ["Oil"] }]);
			expect(setting(STYLE, name).appliesWhen).toContainEqual({
				setting: "ShadingStyle",
				is: ["Inherit", "Oil"],
			});
		}
		// The renderer's defaults are the class's.
		expect(SKETCHBOOK_DEFAULTS).toMatchObject({
			strokeSize: setting(EFFECT, "StrokeSize").default,
			strokeFlow: setting(EFFECT, "StrokeFlow").default,
			impasto: setting(EFFECT, "Impasto").default,
		});
		expect(setting(EFFECT, "ShadingStyle").default).toBe("Wash");
	});

	it("go to a look's slot, which says that something is laid in oil", () => {
		const oil = SKETCHBOOK_SHADING_STYLES.indexOf("Oil");
		const table = new SketchbookSlotTable(SKETCHBOOK_DEFAULTS, [
			{ shadingStyle: "Oil", strokeSize: 60, impasto: 1 },
			{ palette: "Sepia" },
		]);
		const last = SKETCHBOOK_SLOT_FLOATS - 1;
		expect(table.block[last]).toBe(0);
		const at = table.slotFor(0, 0) * SKETCHBOOK_SLOT_FLOATS;
		expect(table.block[at + 5]).toBe(oil);
		expect([...table.block.slice(at + 44, at + 48)]).toEqual([60, 1, 1, 0]);
		expect(table.block[last]).toBe(1);
		const page = new SketchbookSlotTable({ ...SKETCHBOOK_DEFAULTS, shadingStyle: "Oil" });
		expect(page.block[last]).toBe(1);
	});

	it("are in a page of their own: the others have none of it", () => {
		expect(OIL_KEPT_SLOT).toBe(SKETCHBOOK_KEPT_SLOT);
		for (const page of [SKETCHBOOK_PAGE_WGSL, sketchbookPageWgsl(true)])
			expect(page).not.toContain("strokeWhose");
		const page = sketchbookPageWgsl(true, true);
		expect(page).toContain("laidOil = oilPaint(");
		// The wash is the look's own there too, and no loop stands round a read.
		expect(page).toContain("mix(frame, laidOil.picked, min(washNow.x * 1.7, 1.0))");
		expect(page.slice(page.indexOf("struct Stroke {"))).not.toMatch(/\bfor \(/);
	});
});

describe("the tile of strokes", () => {
	it("has a stroke at every texel, each a texel's way to a middle of the same number", async () => {
		const n = SKETCHBOOK_STROKES_SIZE;
		const { whose, relief } = await sketchbookStrokeTile(true);
		let bare = 0;
		let strayed = 0;
		let looked = 0;
		for (let k = 0; k < n * n; k++) if (whose[k * 4] === 0) bare++;
		expect(bare).toBe(0);
		// Two texels of one stroke beside each other point at one middle.
		for (let k = 0; k < n * n; k += 97) {
			const x = k % n;
			if (x === n - 1 || whose[k * 4 + 2] !== whose[k * 4 + 6]) continue;
			looked++;
			if (whose[k * 4] - whose[k * 4 + 4] !== 1 || whose[k * 4 + 1] !== whose[k * 4 + 5]) strayed++;
		}
		expect(looked).toBeGreaterThan(5000);
		expect(strayed / looked).toBeLessThan(0.01);
		expect(relief.map((level) => level.length)).toEqual(
			[0, 1, 2, 3, 4, 5].map((k) => (n >> k) ** 2 * 4),
		);
	}, 60_000);

	it("lies on canvas, whose weave goes over and under", () => {
		const n = SKETCHBOOK_PAPER_SIZE;
		const canvas = sketchbookPaper("Canvas", undefined, 0, 64);
		const at = (x: number, y: number) => canvas[(y * n + x) * 4];
		// Threads four texels apart: a line of texels rises and falls with them.
		let turns = 0;
		for (let y = 0; y < 64; y += 8)
			for (let x = 1; x < n - 1; x++)
				if ((at(x, y) - at(x - 1, y)) * (at(x + 1, y) - at(x, y)) < 0) turns++;
		expect(turns / 8 / n).toBeGreaterThan(0.2);
		// The slow noises every paper shares are its too.
		expect(canvas[1]).toBe(sketchbookPaper("Sketchbook", undefined, 0, 1)[1]);
	});
});

// -- Drawn by the view ----------------------------------------------------------

const terrain = fixtureTerrain();
/** Where the parts stand: beside the terrain. */
const O = [terrain.max[0] + 40, terrain.min[1], (terrain.min[2] + terrain.max[2]) / 2];
const from = (x: number, y: number, z: number) => [O[0] + x, O[1] + y, O[2] + z];

/** A house, a tree, a ball, blocks and a barrel on grass. `ball`: the ball's own style. */
function town(ball?: Settings): TestPart[] {
	const leaf = (at: number[], size: number, colour: [number, number, number]): TestPart => ({
		kind: "ball",
		size: [size, size, size],
		at,
		colour,
	});
	const roof: [number, number, number] = [178, 64, 48];
	return [
		{ size: [600, 2, 600], at: from(200, -1, 0), colour: [124, 156, 84] },
		{ size: [26, 0.4, 200], at: from(28, 0.1, 40), colour: [206, 184, 140] },
		{ size: [26, 16, 20], at: from(52, 8, -14), colour: [232, 214, 178], turn: 0.4 },
		{ size: [27.8, 8.6, 0.4], at: from(52, 20.2, -14), colour: roof, turn: 0.4 },
		{ kind: "wedge", size: [28, 9, 11], at: from(49.9, 20.5, -19), colour: roof, turn: 0.4 },
		{
			kind: "wedge",
			size: [28, 9, 11],
			at: from(54.1, 20.5, -9),
			colour: roof,
			turn: 0.4 + Math.PI,
		},
		{ size: [3, 18, 3], at: from(4, 9, 6), colour: [104, 74, 52] },
		leaf(from(4, 24, 6), 16, [84, 140, 62]),
		leaf(from(-3, 20, 9), 12, [66, 118, 58]),
		leaf(from(11, 21, 3), 13, [118, 160, 66]),
		leaf(from(5, 29, 2), 11, [150, 180, 80]),
		leaf(from(1, 18, 0), 11, [60, 104, 60]),
		{
			kind: "ball",
			size: [9, 9, 9],
			at: from(30, 4.5, 26),
			colour: [214, 70, 60],
			...(ball ? { style: ball } : {}),
		},
		{ size: [8, 8, 8], at: from(43, 4, 24), colour: [60, 110, 190], turn: 0.7 },
		{ size: [5, 5, 5], at: from(43, 10.5, 24), colour: [240, 190, 70], turn: 0.2 },
		{
			kind: "cylinder",
			size: [12, 7, 7],
			at: from(16, 3.5, 30),
			colour: [230, 140, 60],
			turn: 0.9,
		},
		{ size: [1, 6, 40], at: from(76, 3, 20), colour: [240, 236, 226] },
	];
}
const TOWN = camera(from(38, 17, 62), from(26, 12, 0));
const HILLS = camera([160, terrain.max[1] + 60, 230], [0, terrain.min[1] + 10, 0]);
/** Oil alone on canvas: the strokes at their defaults. */
const OIL: Settings = {
	ShadingStyle: "Oil",
	PaperType: "Canvas",
	HatchStyle: "None",
	OutlinesTransparency: 1,
	EdgeFade: 0,
};

/** A camera `k` steps of a slow pan, or a slow walk, on. */
function step(pose: Camera, way: "pan" | "walk", k: number): Camera {
	const d = pose.at.map((c, i) => c - pose.eye[i]);
	if (way === "walk") {
		const by = d.map((c) => (c / Math.hypot(...d)) * 0.05 * k);
		return {
			...pose,
			eye: pose.eye.map((c, i) => c + by[i]),
			at: pose.at.map((c, i) => c + by[i]),
		};
	}
	const a = (k * 0.05 * Math.PI) / 180;
	const x = d[0] * Math.cos(a) - d[2] * Math.sin(a);
	const z = d[0] * Math.sin(a) + d[2] * Math.cos(a);
	return { ...pose, at: [pose.eye[0] + x, pose.at[1], pose.eye[2] + z] };
}

const luminance = (rgba: Uint8Array) => {
	const out = new Float32Array(rgba.length / 4);
	for (let i = 0; i < out.length; i++)
		out[i] = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
	return out;
};
const apart = (a: Float32Array, b: Float32Array) =>
	a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

describe.skipIf(!found)("oil on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	async function viewing(w: number, h: number, ball?: Settings) {
		const v = await viewOf(w, h, sceneOf(town(ball)));
		v.view.setTerrain(terrain.blocks);
		const done = async () => {
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		};
		return { ...v, done };
	}

	it("lays the picture in strokes, each setting its own difference, and holds still at rest", {
		timeout: 600_000,
	}, async () => {
		const [w, h] = [1280, 720];
		const v = await viewing(w, h);
		const at = async (look: Settings) =>
			luminance(await v.frame(lightingWith({ ...OIL, ...look }), TOWN));
		const plain = await at({});
		await v.draw(TOWN);
		expect(apart(luminance(await v.read()), plain)).toBe(0);
		const flat = await at({ ShadingStyle: "Gouache" });
		expect(apart(flat, plain)).toBeGreaterThan(4);
		const each: Settings[] = [{ StrokeSize: 60 }, { StrokeFlow: 0 }, { Impasto: 0 }, { Wash: 0.1 }];
		for (const look of each)
			expect(apart(await at(look), plain), JSON.stringify(look)).toBeGreaterThan(2);
		// As light as the picture it is of, thin or thick: the relief darkens as much as it lights.
		const mean = (l: Float32Array) => l.reduce((a, b) => a + b, 0) / l.length;
		expect(Math.abs(mean(plain) - mean(await at({ Impasto: 0 })))).toBeLessThan(6);
		await v.done();
	});

	it("is steadier with less paint, and never as unsteady as a pencil's strokes, as the camera turns", {
		timeout: 600_000,
	}, async () => {
		const [w, h] = [1280, 720];
		const v = await viewing(w, h);
		const lines: string[] = [];
		/** How far a frame is from the mean of those either side of it, over ten of a slow move. */
		const flicker = async (name: string, look: Settings, way: "pan" | "walk") => {
			await v.frame(lightingWith(look), TOWN);
			const seen: Float32Array[] = [];
			for (let k = 0; k < 10; k++) {
				await v.draw(step(TOWN, way, k));
				seen.push(luminance(await v.read()));
			}
			let sum = 0;
			for (let k = 2; k < 9; k++)
				sum += apart(
					seen[k],
					seen[k - 1].map((a, i) => (a + seen[k + 1][i]) / 2),
				);
			lines.push(`${name}, ${way}: ${(sum / 7).toFixed(2)}`);
			return sum / 7;
		};
		for (const way of ["pan", "walk"] as const) {
			const oil = await flicker("oil", OIL, way);
			const smooth = await flicker("oil, Impasto 0", { ...OIL, Impasto: 0 }, way);
			const pencil = await flicker("pencil", { ...OIL, ShadingStyle: "Pencil" }, way);
			expect(smooth).toBeLessThan(oil);
			if (way === "pan") expect(oil, lines.join("\n")).toBeLessThan(pencil);
		}
		note("steadiness.txt", ["mean of |L - mean of the frames either side|, of 255:", ...lines]);
		await v.done();
	});

	it("is laid on one part of a page that is a wash", { timeout: 600_000 }, async () => {
		const [w, h] = [1920, 1080];
		const plain = await viewing(w, h);
		const page = lightingWith({ EdgeFade: 0 });
		const before = await plain.frame(page, TOWN);
		await plain.done();
		const v = await viewing(w, h, { ShadingStyle: "Oil", HatchStyle: "None", Impasto: 0.8 });
		const after = await v.frame(page, TOWN);
		savePng("oil-on-one-part", after, w, h);
		let [inside, outside] = [0, 0];
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const i = (y * w + x) * 4;
				const moved = [0, 1, 2].some((c) => Math.abs(after[i + c] - before[i + c]) > 2);
				if (!moved) continue;
				if (x > 830 && x < 1050 && y > 620 && y < 850) inside++;
				else outside++;
			}
		expect(inside).toBeGreaterThan(10_000);
		expect(outside).toBe(0);
		await v.done();
	});

	it("is captured", { timeout: 900_000 }, async () => {
		if (!OUT) return;
		const costs: string[] = [];
		const preset = (name: string) =>
			SKETCHBOOK_PRESETS.find((p) => p.name === name)?.values as Record<string, RoswaalValue> &
				Settings;
		const LOOKS: [string, Settings, Camera?][] = [
			["oil-defaults", OIL],
			["oil-StrokeSize-11", { ...OIL, StrokeSize: 11 }],
			["oil-StrokeSize-64", { ...OIL, StrokeSize: 64 }],
			["oil-Impasto-0", { ...OIL, Impasto: 0 }],
			["oil-Impasto-1", { ...OIL, Impasto: 1 }],
			["oil-StrokeFlow-0", { ...OIL, StrokeFlow: 0 }],
			["oil-with-lines", { ...OIL, OutlinesTransparency: 0, LineStyle: "Brush", LineWidth: 1.2 }],
			["oil-Sepia", { ...OIL, Palette: "Sepia" }],
			["oil-terrain", OIL, HILLS],
			["preset-Oil-painting", preset("Oil painting")],
			["preset-Thick-oil", preset("Thick oil")],
			["canvas-under-a-wash", { PaperType: "Canvas", EdgeFade: 0 }],
			["no-page", { Intensity: 0 }],
		];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewing(w, h);
			for (const [name, look, pose] of w === 1920 ? LOOKS : LOOKS.slice(0, 1)) {
				const lighting = lightingWith(look);
				savePng(
					w === 1920 ? name : `${name}-${w}x${h}`,
					await v.frame(lighting, pose ?? TOWN),
					w,
					h,
				);
				if (name === "no-page") continue;
				const took = await v.cost(pose ?? TOWN);
				costs.push(
					`${w}x${h} ${name}: ${Object.entries(took)
						.map(([pass, ms]) => `${pass} ${ms.toFixed(3)}`)
						.join(", ")} ms`,
				);
				if (name === "oil-defaults" && w === 1920)
					for (const k of [0, 6, 12]) {
						await v.draw(step(TOWN, "walk", k * 4));
						savePng(`steps-${k}`, await v.read(), w, h);
					}
			}
			await v.done();
		}
		note("costs.txt", costs);
	});
});
