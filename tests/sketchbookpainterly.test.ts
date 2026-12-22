/**
 * SketchbookEffect's Painterly preset (sketchOil.ts): oil's strokes down
 * each surface (StrokeAlong Slope), and the painter's light over the
 * place's own (PainterlyLight), after "Dragon Valley" by Mattydou and
 * Opus 5.6. Its settings and what the page is told of them; then drawn by
 * the view on Dawn over a wall and a block on grass, and, for SKETCH_OUT,
 * over Cliffside Haven with the costs. Without an adapter the drawn tests
 * are skipped.
 *
 * That every other preset is drawn as before is held by comparing frames
 * with SKETCH_ROOT set to the tree before: see sketchView.ts.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import {
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
} from "../src/core/rbx/roswaalObjects.js";
import { presetValues, SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_PAGE_WGSL,
	sketchbookPageWgsl,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import {
	asBrowser,
	type Camera,
	camera,
	found,
	lightingWith,
	note,
	OUT,
	roswaalFolder,
	type Settings,
	savePng,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");

const preset = (name: string) =>
	SKETCHBOOK_PRESETS.find((p) => p.name === name)?.values as Settings;

describe("the Painterly settings", () => {
	const EFFECT = ROSWAAL_CLASSES.SketchbookEffect;
	const setting = (name: string) => EFFECT.settings.find((s) => s.name === name) as RoswaalSetting;
	/** A preset's settings as a page is drawn by them, through the place's own reading. */
	const pageOf = (values: Settings) => sketchbookSettings(lightingWith(values).post.sketchbook);
	const told = (values: Settings, shadowed = true) =>
		sketchbookUniforms(
			pageOf(values),
			{
				viewProjection: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.5, -1, 0, 0, 1, 0]),
				eye: [0, 0, 0],
				sun: [0.3, 0.8, 0.2],
				width: 640,
				height: 360,
			} as Parameters<typeof sketchbookUniforms>[1],
			0,
			false,
			null,
			shadowed,
		);

	it("are oil's, off at their defaults, and the renderer's defaults are the class's", () => {
		for (const name of ["StrokeAlong", "PainterlyLight", "StrokeTaper"])
			expect(setting(name).appliesWhen).toEqual([{ setting: "ShadingStyle", is: ["Oil"] }]);
		for (const name of ["ShadowTint", "LightTint", "BandTint"])
			expect(setting(name).appliesWhen).toContainEqual({ setting: "PainterlyLight", above: 0 });
		expect(setting("StrokeAlong").default).toBe("Contour");
		expect(setting("PainterlyLight").default).toBe(0);
		expect(setting("StrokeTaper").default).toBe(SKETCHBOOK_DEFAULTS.strokeTaper);
		const byte = (c: number[]) => c.map((v) => Math.round(v * 255));
		expect({
			along: SKETCHBOOK_DEFAULTS.strokeAlong,
			light: SKETCHBOOK_DEFAULTS.painterlyLight,
			shadow: byte(SKETCHBOOK_DEFAULTS.shadowTint),
			lit: byte(SKETCHBOOK_DEFAULTS.lightTint),
			band: byte(SKETCHBOOK_DEFAULTS.bandTint),
		}).toEqual({
			along: setting("StrokeAlong").default,
			light: setting("PainterlyLight").default,
			shadow: setting("ShadowTint").default,
			lit: setting("LightTint").default,
			band: setting("BandTint").default,
		});
	});

	it("tell the page nothing for the defaults and every other preset", () => {
		for (const p of [null, ...SKETCHBOOK_PRESETS.filter((one) => one.name !== "Painterly")]) {
			const values = (p?.values ?? {}) as Settings;
			expect([...told(values).slice(152, 164)], p?.name).toEqual(Array(12).fill(0));
			// The sun's maps are read for hatching by light alone.
			expect(told(values)[97], p?.name).toBe(values.HatchBy === "Light" ? 1 : 0);
		}
		const painted = told(preset("Painterly"));
		expect(painted[155]).toBe(1);
		expect(painted[159]).toBe(1);
		expect(painted[163]).toBe(1);
		expect(painted[97]).toBe(1);
		expect(told(preset("Painterly"), false)[97]).toBe(0);
		expect([...painted.slice(152, 155)].map((v) => Math.round(v * 255))).toEqual([104, 124, 214]);
	});

	it("are the Painterly preset's, which is oil without lines, down each surface, in the painter's light", () => {
		const painterly = SKETCHBOOK_PRESETS.find((p) => p.name === "Painterly");
		expect(painterly).toBeDefined();
		const values = presetValues("SketchbookEffect", painterly ?? SKETCHBOOK_PRESETS[0]);
		expect(values).toMatchObject({
			ShadingStyle: "Oil",
			OutlinesTransparency: 1,
			HatchStyle: "None",
			StrokeAlong: "Slope",
			StrokeTaper: 1,
			PainterlyLight: 1,
		});
	});

	it("are laid in oil's page alone, which asks the sun once", () => {
		for (const page of [SKETCHBOOK_PAGE_WGSL, sketchbookPageWgsl(true)])
			expect(page).not.toContain("paintersLight");
		const oil = sketchbookPageWgsl(true, true);
		expect(oil).toContain("colour = paintersLight(");
		// The definition, and one call.
		expect(oil.match(/sunReaches\(/g)).toHaveLength(2);
	});
});

/** Cliffside Haven's parts, terrain and lighting, its Sky's images left out, with a SketchbookEffect of `page`. */
function haven(page: Settings | null) {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.children = lighting.children.filter(
		(c) =>
			c.className !== "Sky" &&
			c.className !== "DepthOfFieldEffect" &&
			!new TextDecoder().decode(c.props.get("Tags")?.value as Uint8Array).includes(ROSWAAL_TAG),
	);
	if (page) roswaalFolder("SketchbookEffect", page, lighting);
	return { scene, blocks, lighting: readLighting(doc) };
}

/** The place's own camera, and two more. */
const HAVEN_VIEWS: [string, Camera][] = [
	["haven", camera([-46, 108, 96], [-46 + 54.9, 108 - 27.5, 96 + 78.9])],
	["haven-left", camera([-46, 108, 96], [-90, 80, 180])],
	["haven-wide", camera([-120, 140, 40], [10, 90, 180])],
	["haven-right", camera([80, 120, 90], [20, 90, 180])],
];

const luma = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** A wall square to the camera, a pale block lit on one face and shaded on another, on grass. */
const STUDIO: TestPart[] = [
	{ size: [400, 2, 400], at: [0, -1, 0], colour: [124, 156, 84] },
	{ size: [80, 40, 2], at: [0, 20, -30], colour: [200, 186, 160] },
	{ size: [14, 14, 14], at: [-14, 7, 6], colour: [226, 222, 214], turn: 0.75 },
];
const FRONT = camera([0, 16, 44], [0, 14, -30]);

describe.skipIf(!found)("Painterly on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	/** Means over a box of a frame `w` wide: red, green, blue, and the structure tensor's xx and yy of luminance. */
	function measure(rgba: Uint8Array, w: number, box: [number, number, number, number]) {
		const [x0, y0, x1, y1] = box;
		const L = (x: number, y: number) => {
			const i = (y * w + x) * 4;
			return 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
		};
		const sum = [0, 0, 0, 0, 0];
		let n = 0;
		for (let y = y0; y < y1; y++)
			for (let x = x0; x < x1; x++) {
				const i = (y * w + x) * 4;
				const gx = L(x + 1, y) - L(x - 1, y);
				const gy = L(x, y + 1) - L(x, y - 1);
				for (const [k, v] of [rgba[i], rgba[i + 1], rgba[i + 2], gx * gx, gy * gy].entries())
					sum[k] += v;
				n++;
			}
		const [r, g, b, xx, yy] = sum.map((v) => v / n);
		return { r, g, b, xx, yy };
	}
	const [W, H] = [1280, 720];
	/** The wall's middle, its cast shade on the grass, the block's, and grass in the sun: boxes of FRONT. */
	const WALL: [number, number, number, number] = [640, 190, 900, 430];
	const CAST: [number, number, number, number] = [560, 600, 700, 690];
	const SUNLIT: [number, number, number, number] = [950, 560, 1250, 700];

	it("lays strokes down a wall with StrokeAlong Slope, and level along it with Contour", {
		timeout: 600_000,
	}, async () => {
		const v = await viewOf(W, H, sceneOf(STUDIO));
		const along = async (look: Settings) =>
			measure(await v.frame(lightingWith(look), FRONT), W, WALL);
		const slope = await along(preset("Painterly"));
		const contour = await along({ ...preset("Painterly"), StrokeAlong: "Contour" });
		const flat = await along({ ...preset("Painterly"), StrokeTaper: 0 });
		note("orientation.txt", [
			`Slope: xx ${slope.xx.toFixed(1)} yy ${slope.yy.toFixed(1)}`,
			`Contour: xx ${contour.xx.toFixed(1)} yy ${contour.yy.toFixed(1)}`,
			`Slope, StrokeTaper 0: xx ${flat.xx.toFixed(1)} yy ${flat.yy.toFixed(1)}`,
		]);
		// Upright strokes change across the screen more than along it; level ones the other way.
		expect(slope.xx / slope.yy).toBeGreaterThan(1.5);
		expect(contour.yy / contour.xx).toBeGreaterThan(1.2);
		// Tapered, upright still; and narrower, pointed and broken dry, so a
		// tapered stroke has more edges in the same wall than a flat one.
		expect(flat.xx / flat.yy).toBeGreaterThan(1.5);
		expect(slope.xx + slope.yy).toBeGreaterThan((flat.xx + flat.yy) * 1.06);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("cools the shade and warms the light, and changes the frame", {
		timeout: 600_000,
	}, async () => {
		const v = await viewOf(W, H, sceneOf(STUDIO));
		const at = (look: Settings | null) => v.frame(lightingWith(look), FRONT);
		const painted = await at(preset("Painterly"));
		const unlit = await at({ ...preset("Painterly"), PainterlyLight: 0 });
		const oil = await at(preset("Oil painting"));
		const lines: string[] = [];
		const of = (name: string, box: [number, number, number, number]) => {
			const [p, u] = [measure(painted, W, box), measure(unlit, W, box)];
			lines.push(
				`${name}: painterly ${[p.r, p.g, p.b].map((c) => c.toFixed(1)).join(" ")}, unlit ${[u.r, u.g, u.b].map((c) => c.toFixed(1)).join(" ")}`,
			);
			return { p, u };
		};
		const wall = of("wall, in shade", WALL);
		const cast = of("cast shade", CAST);
		const sun = of("grass in the sun", SUNLIT);
		let moved = 0;
		for (let i = 0; i < painted.length; i += 4)
			moved += Math.abs(painted[i] - oil[i]) + Math.abs(painted[i + 2] - oil[i + 2]);
		lines.push(
			`apart from Oil painting, red and blue: ${(moved / (painted.length / 2)).toFixed(2)}`,
		);
		note("grade.txt", lines);
		// Shade bluer against its red, by a good part of a channel's range.
		for (const { p, u } of [wall, cast]) expect(p.b - p.r - (u.b - u.r)).toBeGreaterThan(12);
		// Sunlit paint warmer: its red gains on its blue.
		expect(sun.p.r - sun.p.b - (sun.u.r - sun.u.b)).toBeGreaterThan(4);
		// The sunlit grass is lighter than the cast shade, as it was.
		expect(luma(sun.p)).toBeGreaterThan(luma(cast.p) * 1.5);
		expect(moved / (painted.length / 2)).toBeGreaterThan(8);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("holds as still as Oil painting while the camera turns", { timeout: 600_000 }, async () => {
		const v = await viewOf(W, H, sceneOf(STUDIO));
		const lum = (rgba: Uint8Array) =>
			Float32Array.from({ length: rgba.length / 4 }, (_, i) =>
				luma({ r: rgba[i * 4], g: rgba[i * 4 + 1], b: rgba[i * 4 + 2] }),
			);
		/** How far a frame is from the mean of those either side of it, over a slow turn. */
		const flicker = async (look: Settings) => {
			await v.frame(lightingWith(look), FRONT);
			const seen: Float32Array[] = [];
			const d = FRONT.at.map((c, i) => c - FRONT.eye[i]);
			for (let k = 0; k < 8; k++) {
				const a = (k * 0.05 * Math.PI) / 180;
				const x = d[0] * Math.cos(a) - d[2] * Math.sin(a);
				const z = d[0] * Math.sin(a) + d[2] * Math.cos(a);
				await v.draw({ ...FRONT, at: [FRONT.eye[0] + x, FRONT.at[1], FRONT.eye[2] + z] });
				seen.push(lum(await v.read()));
			}
			let sum = 0;
			for (let k = 1; k < 7; k++)
				for (let i = 0; i < seen[k].length; i++)
					sum += Math.abs(seen[k][i] - (seen[k - 1][i] + seen[k + 1][i]) / 2);
			// And how much edge there is to move: a page of more and finer
			// strokes changes more under a pan however still each stroke holds.
			let edge = 0;
			for (let i = 1; i < seen[0].length; i++) edge += Math.abs(seen[0][i] - seen[0][i - 1]);
			return { moved: sum / 6 / seen[0].length, edge: edge / seen[0].length };
		};
		// Oil painting over the whole frame, as Painterly is: its edge fade's
		// bare paper would hold still for it.
		const oil = await flicker({ ...preset("Oil painting"), EdgeFade: 0 });
		const painted = await flicker(preset("Painterly"));
		const flat = await flicker({ ...preset("Painterly"), StrokeTaper: 0 });
		const said = (f: { moved: number; edge: number }) =>
			`${f.moved.toFixed(2)} (edges ${f.edge.toFixed(2)}, ${(f.moved / f.edge).toFixed(3)} of them)`;
		note("steadiness.txt", [
			`Oil painting, EdgeFade 0 ${said(oil)}`,
			`Painterly ${said(painted)}`,
			`Painterly, StrokeTaper 0 ${said(flat)}`,
		]);
		// About as steady as oil: its strokes are anchored as oil's are, and
		// what more it changes is its narrower, tapered strokes' more edges
		// (Painterly 2.00 against 1.74 on Dawn, 22 Dec 2026; flat, 1.74).
		expect(flat.moved).toBeLessThan(oil.moved * 1.1);
		expect(painted.moved).toBeLessThan(oil.moved * 1.25);
		v.view.destroy();
		await v.view.gone();
	});

	it("captures the studio", { timeout: 600_000 }, async () => {
		if (!OUT) return;
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h, sceneOf(STUDIO));
		for (const [name, look] of [
			["none", null],
			["oil", preset("Oil painting")],
			["painterly", preset("Painterly")],
			["painterly-contour", { ...preset("Painterly"), StrokeAlong: "Contour" }],
			["painterly-unlit", { ...preset("Painterly"), PainterlyLight: 0 }],
			["painterly-flat", { ...preset("Painterly"), StrokeTaper: 0 }],
			...SKETCHBOOK_PRESETS.map((p) => [`preset-${p.name.replaceAll(" ", "-")}`, p.values]),
		] as [string, Settings | null][])
			savePng(`studio-${name}`, await v.frame(lightingWith(look), FRONT), w, h);
		v.view.destroy();
		await v.view.gone();
	});

	it("is captured", { timeout: 1_800_000 }, async () => {
		if (!OUT) return;
		const [w, h] = [1280, 720];
		const looks: [string, Settings | null][] = [
			["none", null],
			["oil", preset("Oil painting")],
			["painterly", preset("Painterly")],
		];
		const costs: string[] = [];
		for (const [name, look] of looks) {
			const { scene, blocks, lighting } = haven(look);
			const v = await viewOf(w, h, scene);
			v.view.setTerrain(blocks);
			for (const [where, pose] of HAVEN_VIEWS) {
				savePng(`${where}-${name}`, await v.frame(lighting, pose), w, h);
				if (look) {
					const took = await v.cost(pose);
					costs.push(`${where} ${name}: page ${took.page.toFixed(3)} ms`);
				}
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		// At a desktop's size and an iPad Pro's, the page alone, each the middle of thirty.
		for (const [cw, ch] of [
			[1920, 1080],
			[2732, 2048],
		])
			for (const [name, look] of looks.slice(1)) {
				const { scene, blocks, lighting } = haven(look);
				const v = await viewOf(cw, ch, scene);
				v.view.setTerrain(blocks);
				await v.frame(lighting, HAVEN_VIEWS[0][1]);
				const took = await v.cost(HAVEN_VIEWS[0][1]);
				costs.push(`${cw}x${ch} haven ${name}: page ${took.page.toFixed(3)} ms`);
				v.view.destroy();
				await v.view.gone();
			}
		note("painterly-costs.txt", costs);
	});
});
