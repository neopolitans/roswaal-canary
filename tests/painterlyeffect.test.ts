/**
 * PainterlyEffect (painterly.ts): the place painted in strokes laid on its
 * surfaces, after "Dragon Valley" by Mattydou and Opus 5.6. Its settings
 * and what the passes are told of them, when it is drawn and what Properties
 * says when it is not, its caps, its brushes and its docs; then drawn by
 * the view on Dawn over a wall and a block on grass: where its strokes are
 * anchored, which sizes are laid where, which way they lie, how far they
 * run past an edge, its light, and how still it holds. For SKETCH_OUT,
 * over Cliffside Haven beside SketchbookEffect's Painterly preset, with
 * the costs. Without an adapter the drawn tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ATTRIBUTIONS } from "../src/core/docs/attributions.js";
import {
	DOCS_EFFECTS_FROM_LEVEL,
	DOCS_PAINTERLY_FULL_LEVEL,
} from "../src/core/docs/pages/roswaalObjects.js";
import { RELEASES_1_1 } from "../src/core/docs/releases/1.1.js";
import { buildSite, findPage } from "../src/core/docs/site.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";
import {
	type EffectsView,
	effectNotDrawn,
	notDrawnText,
	objectNotDrawn,
} from "../src/core/rbx/roswaalDrawn.js";
import { settingGroups } from "../src/core/rbx/roswaalEdit.js";
import { ROSWAAL_CLASSES, type RoswaalSetting } from "../src/core/rbx/roswaalObjects.js";
import { SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import {
	PAINTERLY_BRUSHES,
	PAINTERLY_DEFAULTS,
	PAINTERLY_FLOATS,
	PAINTERLY_FROM_LEVEL,
	PAINTERLY_FULL_LEVEL,
	PAINTERLY_LAYERS,
	PAINTERLY_SCATTER_WGSL,
	type PainterlyCaps,
	painterlyAtLevel,
	painterlyBudget,
	painterlyCaps,
	painterlyDrawn,
	painterlyGeometryWgsl,
	painterlyLayers,
	painterlyNotes,
	painterlyPaintWgsl,
	painterlyUniforms,
} from "../src/extensions/placeEditor/app/viewport/painterly.js";
import {
	PAINTERLY_BRUSH_CELL,
	PAINTERLY_BRUSH_CELLS,
	PAINTERLY_BRUSH_KINDS,
	PAINTERLY_BRUSH_LEVELS,
	PAINTERLY_BRUSH_SIZE,
	painterlyBrushes,
} from "../src/extensions/placeEditor/app/viewport/painterlyBrushes.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { SKETCHBOOK_FROM_LEVEL } from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	brightOf,
	costOf,
	HOUSE,
	haven,
	lightingOf,
	type Steadiness,
	type Stroke,
	steadiness,
	strokesOf,
	walkOf,
} from "./painterlyView.js";
import {
	asBrowser,
	type Camera,
	camera,
	found,
	note,
	OUT,
	type Settings,
	savePng,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

const CLASS = ROSWAAL_CLASSES.PainterlyEffect;
const setting = (name: string) => CLASS.settings.find((s) => s.name === name) as RoswaalSetting;
const preset = (name: string) =>
	SKETCHBOOK_PRESETS.find((p) => p.name === name)?.values as Settings;
const painted = (look: Settings = {}) => lightingOf([["PainterlyEffect", look]]);
const DESKTOP: PainterlyCaps = painterlyCaps(PAINTERLY_FULL_LEVEL, false);

describe("a PainterlyEffect's settings", () => {
	it("are the few named, each once under a heading, and the renderer's defaults are the class's", () => {
		expect(CLASS.settings.map((s) => s.name)).toEqual([
			"Enabled",
			"Intensity",
			"StrokeSize",
			"StrokeSpread",
			"Layers",
			"StrokeLength",
			"Overlap",
			"Brush",
			"SkyStrokes",
			"PaletteStrength",
			"ShadowTint",
			"LightTint",
			"BandTint",
			"Saturation",
		]);
		const listed = settingGroups(CLASS).flatMap((g) => g.settings.map((s) => s.name));
		expect([...listed].sort()).toEqual(CLASS.settings.map((s) => s.name).sort());
		// Read with nothing set, the place's are the defaults the passes are built for.
		expect(painted().post.painterly).toEqual(PAINTERLY_DEFAULTS);
		expect((setting("Brush") as { items?: readonly string[] }).items).toEqual(PAINTERLY_BRUSHES);
		expect((setting("Layers") as { max: number }).max).toBe(PAINTERLY_LAYERS);
		// The palette's tints are the Painterly preset's own.
		for (const name of ["ShadowTint", "LightTint", "BandTint"]) {
			expect(setting(name).default).toEqual(
				ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name)?.default,
			);
			expect(setting(name).appliesWhen).toEqual([{ setting: "PaletteStrength", above: 0 }]);
		}
	});

	it("are read from the place, each as it is set", () => {
		const read = painted({
			Intensity: 0.5,
			StrokeSize: 48,
			StrokeSpread: 0.25,
			Layers: 2,
			StrokeLength: 5,
			Overlap: 1,
			Brush: "Dab",
			SkyStrokes: false,
			PaletteStrength: 0.75,
			ShadowTint: [51, 102, 204],
			Saturation: 1,
		}).post.painterly;
		expect(read).toEqual({
			...PAINTERLY_DEFAULTS,
			intensity: 0.5,
			strokeSize: 48,
			strokeSpread: 0.25,
			layers: 2,
			strokeLength: 5,
			overlap: 1,
			brush: "Dab",
			skyStrokes: false,
			paletteStrength: 0.75,
			shadowTint: [0.2, 0.4, 0.8],
			saturation: 1,
		});
		// A name not in the list is the default, as a place made by a newer Roswaal may hold.
		expect(painted({ Brush: "Knife" }).post.painterly?.brush).toBe("Bristle");
	});

	it("are told to the passes with the frame", () => {
		const frame = {
			viewProjection: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.5, -1, 0, 0, 1, 0]),
			eye: [0, 0, 0],
			sun: [0.3, 0.8, 0.2],
			width: 1920,
			height: 1080,
		};
		const targets = { geomWidth: 960, geomHeight: 540, paintWidth: 1920, paintHeight: 1080 };
		const told = painterlyUniforms(PAINTERLY_DEFAULTS, frame, DESKTOP, targets, true);
		expect(told).toHaveLength(PAINTERLY_FLOATS);
		expect([...told.slice(40, 42)]).toEqual([1920, 1080]);
		expect([...told.slice(44, 48)]).toEqual([960, 540, 1920, 1080]);
		// The breadth in pixels of a view 1080 high, the spread, the length and the overlap.
		expect([...told.slice(48, 52)]).toEqual([32, 0.5, 4, 0.5]);
		// Three sizes, the bristle brush, the sky in strokes, the whole picture.
		expect([...told.slice(52, 56)]).toEqual([3, 0, 1, 1]);
		expect(told[59]).toBe(1);
		expect(told[63]).toBe(1.25);
		expect(told[67]).toBe(DESKTOP.strokes);
		// The sun's maps are given, and every one of the finest strokes is laid.
		expect(told[39]).toBe(1);
		expect(told[71]).toBe(1);
		// What strokes keep from frame to frame: a 60th's shares, unless told of more time.
		expect([told[78], ...told.slice(80, 84)]).toEqual(
			[0.15, 0.35, 0.4, 0.25, 0.2].map(Math.fround),
		);
		const later = painterlyUniforms(PAINTERLY_DEFAULTS, { ...frame, steps: 60 }, DESKTOP, targets);
		expect([...later.slice(81, 84), later[78]]).toEqual([1, 1, 1, 1]);
		const half = painterlyUniforms(
			{ ...PAINTERLY_DEFAULTS, brush: "Dab", skyStrokes: false, layers: 1 },
			{ ...frame, width: 1280, height: 720 },
			DESKTOP,
			targets,
		);
		// Two thirds the pixels for a view two thirds as high.
		expect(half[48]).toBeCloseTo((32 * 720) / 1080, 4);
		expect([...half.slice(52, 55)]).toEqual([1, 2, 0]);
		expect(half[39]).toBe(0);
	});
});

describe("when a PainterlyEffect is drawn", () => {
	const view = (more: Partial<EffectsView> = {}): EffectsView => ({
		backend: "WebGPU",
		level: 21,
		auto: false,
		skyReflections: true,
		postEffects: true,
		clouds: true,
		fromLevel: {
			SSREffect: 19,
			SketchbookEffect: SKETCHBOOK_FROM_LEVEL,
			PainterlyEffect: PAINTERLY_FROM_LEVEL,
			CloudEffect: 1,
			LensEffect: 1,
			WeatherEffect: 1,
			WaterEffect: 1,
		},
		...more,
	});
	const on = { roswaalObjects: true, sketchbookEffect: true };
	const values = { Enabled: true, Intensity: 1 };
	const why = (v: EffectsView | null, here = {}, switches = on) =>
		effectNotDrawn("PainterlyEffect", switches, v, { values, within: "Lighting", ...here });

	it("is from a SketchbookEffect's level, by WebGPU, with post effects on", () => {
		expect(PAINTERLY_FROM_LEVEL).toBe(SKETCHBOOK_FROM_LEVEL);
		expect(painterlyAtLevel(PAINTERLY_FROM_LEVEL - 1)).toBe(false);
		expect(painterlyAtLevel(PAINTERLY_FROM_LEVEL)).toBe(true);
		expect(why(view())).toBeNull();
		const said = (reason: ReturnType<typeof why>) =>
			reason && notDrawnText("PainterlyEffect", reason);
		expect(said(why(view({ backend: "WebGL2" })))).toBe(
			`Not drawn: WebGL2 draws no PainterlyEffect. WebGPU does, from Level ${PAINTERLY_FROM_LEVEL}.`,
		);
		expect(said(why(view({ level: 12, auto: true })))).toBe(
			`Not drawn at Level 12 (Automatic). Quality draws it from Level ${PAINTERLY_FROM_LEVEL}.`,
		);
		expect(said(why(view({ postEffects: false })))).toBe(
			"Not drawn: Post effects are off in Rendering.",
		);
		expect(said(why(view(), { values: { Enabled: true, Intensity: 0 } }))).toBe(
			"Not drawn: Intensity is 0.",
		);
		expect(said(why(view(), { values: { Enabled: false, Intensity: 1 } }))).toBe(
			"Not drawn: Enabled is off.",
		);
		expect(said(why(view(), {}, { roswaalObjects: false, sketchbookEffect: true }))).toBe(
			"Not drawn: Roswaal objects is off in Settings.",
		);
		// A view told no level of its own draws it from a SketchbookEffect's.
		const { PainterlyEffect: _, ...rest } = view().fromLevel;
		expect(why({ ...view({ level: SKETCHBOOK_FROM_LEVEL - 1 }), fromLevel: rest })).toMatchObject({
			why: "level",
			from: SKETCHBOOK_FROM_LEVEL,
		});
	});

	it("is not while a SketchbookEffect is, which is drawn in its place", () => {
		expect(CLASS.yieldsTo).toBe("SketchbookEffect");
		const page = { values: { Enabled: true, Intensity: 1 } };
		const yielded = why(view(), { over: page });
		expect(yielded).toEqual({ why: "yields", to: "SketchbookEffect" });
		expect(notDrawnText("PainterlyEffect", yielded as NonNullable<typeof yielded>)).toBe(
			"Not drawn: the place's SketchbookEffect is drawn in its place.",
		);
		// No page, or one that is itself not drawn: the paint is.
		expect(why(view(), { over: null })).toBeNull();
		expect(why(view(), { over: { values: { Enabled: true, Intensity: 0 } } })).toBeNull();
		expect(
			why(view(), { over: page }, { roswaalObjects: true, sketchbookEffect: false }),
		).toBeNull();
		// As Properties asks it, with the effect its host found.
		expect(
			objectNotDrawn("PainterlyEffect", values, on, view(), { within: "Lighting", effect: page }),
		).toEqual({ why: "yields", to: "SketchbookEffect" });
		expect(
			objectNotDrawn("PainterlyEffect", values, on, view(), { within: "Lighting", effect: null }),
		).toBeNull();
	});

	it("is the first enabled one in Lighting, left out with Roswaal objects off", () => {
		const both = lightingOf([
			["PainterlyEffect", { Enabled: false, StrokeSize: 20 }],
			["PainterlyEffect", { StrokeSize: 40 }],
			["PainterlyEffect", { StrokeSize: 60 }],
		]);
		expect(both.post.painterly?.strokeSize).toBe(40);
		const features = onThisDevice(qualityLevel(21).features);
		expect(litFor(both, features, true).post.painterly?.strokeSize).toBe(40);
		expect(litFor(both, features, false).post.painterly).toBeUndefined();
		// The Sketchbook effect's own switch is not this effect's.
		expect(litFor(both, features, true, false).post.painterly?.strokeSize).toBe(40);
		expect(painterlyDrawn(both.post, true, true)).toBe(true);
		expect(painterlyDrawn(both.post, false, true)).toBe(false);
		expect(painterlyDrawn(both.post, true, false)).toBe(false);
		expect(painterlyDrawn(painted({ Intensity: 0 }).post, true, true)).toBe(false);
		expect(painterlyDrawn(lightingOf([]).post, true, true)).toBe(false);
	});

	it("is said among the post effects in Properties' notes", () => {
		const notes: [string, string][] = [["Post effects", "Bloom"]];
		expect(painterlyNotes(notes, painted().post, true, "WebGPU")).toEqual([
			["Post effects", "Bloom, Painterly"],
		]);
		expect(painterlyNotes(notes, painted().post, true, "WebGL2")).toEqual([
			["Post effects", "Bloom, Painterly (not drawn yet)"],
		]);
		expect(painterlyNotes([], painted().post, true, "WebGPU")).toEqual([
			["Post effects", "Painterly"],
		]);
		expect(painterlyNotes(notes, painted().post, false, "WebGPU")).toBe(notes);
		expect(painterlyNotes(notes, lightingOf([]).post, true, "WebGPU")).toBe(notes);
	});
});

describe("a PainterlyEffect's caps", () => {
	const LEVELS = [19, 20, 21, 22, 23, 24, 25];

	it("rise with the level, and are lower on a touch screen", () => {
		for (const touch of [false, true]) {
			const caps = LEVELS.map((level) => painterlyCaps(level, touch));
			for (let k = 1; k < caps.length; k++) {
				expect(caps[k].strokes).toBeGreaterThanOrEqual(caps[k - 1].strokes);
				expect(caps[k].layers).toBeGreaterThanOrEqual(caps[k - 1].layers);
			}
			expect(caps[caps.length - 1].layers).toBe(PAINTERLY_LAYERS);
		}
		for (const level of LEVELS) {
			const [desk, tablet] = [painterlyCaps(level, false), painterlyCaps(level, true)];
			expect(tablet.strokes).toBeLessThan(desk.strokes);
			expect(tablet.layers).toBeLessThanOrEqual(desk.layers);
			expect(desk.scale).toBe(1);
			expect(tablet.scale).toBe(0.5);
		}
		expect(painterlyCaps(PAINTERLY_FULL_LEVEL - 1, false).strokes).toBeLessThan(DESKTOP.strokes);
		expect(DOCS_PAINTERLY_FULL_LEVEL).toBe(PAINTERLY_FULL_LEVEL);
	});

	it("hold whatever StrokeSize and Layers ask, at any size of frame", () => {
		// What a frame may lay: every size before the finest everywhere, and
		// the finest's share, each a quarter more than its cells.
		const most = (s: typeof PAINTERLY_DEFAULTS, caps: PainterlyCaps, w: number, h: number) => {
			const { breadth, finest } = painterlyBudget(s, caps, w, h);
			const layers = painterlyLayers(s, caps);
			const cells = (w * h) / (breadth * 0.9) ** 2;
			let sizes = 0;
			for (let k = 0; k < layers; k++) sizes += 4 ** k * (k === layers - 1 ? finest : 1);
			return { strokes: 1.25 * cells * sizes, breadth, finest };
		};
		for (const [w, h] of [
			[1280, 720],
			[1920, 1080],
			[2732, 2048],
			[3840, 2160],
			[1080, 1920],
		])
			for (const level of LEVELS)
				for (const touch of [false, true])
					for (const strokeSize of [12, 20, 32, 64, 96])
						for (const layers of [1, 2, 3]) {
							const caps = painterlyCaps(level, touch);
							const s = { ...PAINTERLY_DEFAULTS, strokeSize, layers };
							const laid = most(s, caps, w, h);
							const where = `${w}x${h} level ${level}${touch ? " touch" : ""} size ${strokeSize} layers ${layers}`;
							expect(laid.strokes, where).toBeLessThanOrEqual(caps.strokes * 1.0001);
							// Never finer than asked, and no broader than the cap makes it.
							expect(laid.breadth, where).toBeGreaterThanOrEqual((strokeSize * h) / 1080 - 1e-9);
							expect(laid.finest, where).toBeGreaterThan(0);
							expect(laid.finest, where).toBeLessThanOrEqual(1);
						}
		// At the defaults a computer's full level lays every stroke, at any size of frame.
		for (const [w, h] of [
			[1920, 1080],
			[3840, 2160],
		])
			expect(painterlyBudget(PAINTERLY_DEFAULTS, DESKTOP, w, h)).toEqual({
				breadth: (32 * h) / 1080,
				finest: 1,
			});
		// A level's own count of sizes holds whatever Layers asks.
		expect(painterlyLayers(PAINTERLY_DEFAULTS, painterlyCaps(19, false))).toBe(2);
		expect(painterlyLayers({ ...PAINTERLY_DEFAULTS, layers: 1 }, DESKTOP)).toBe(1);
	});
});

describe("a PainterlyEffect's shaders", () => {
	it("ask the sun once, and read nothing in a loop", () => {
		for (const samples of [1, 4]) {
			const geometry = painterlyGeometryWgsl(samples);
			// The definition, and one call.
			expect(geometry.match(/sunReaches\(/g)).toHaveLength(2);
			expect(geometry.match(/textureSampleCompareLevel\(/g)).toHaveLength(1);
			expect(geometry).toContain(
				samples > 1 ? "texture_depth_multisampled_2d" : "depthIn: texture_depth_2d;",
			);
		}
		// The scatter's loops are over the cells an anchor may be kept from and
		// over the places in the table that keeps strokes, and hold no texture read.
		const loops = [...PAINTERLY_SCATTER_WGSL.matchAll(/\n(\t*)for \([^\n]*\{\n([\s\S]*?)\n\1\}/g)];
		expect(loops).toHaveLength(3);
		for (const [, , body] of loops) expect(body).not.toMatch(/texture(Load|Sample)/);
		// A stroke's own reads are each written once, and a kept stroke's depth once.
		expect(PAINTERLY_SCATTER_WGSL.match(/textureLoad\(normalIn/g)).toHaveLength(2);
		expect(PAINTERLY_SCATTER_WGSL.match(/textureLoad\(depthIn/g)).toHaveLength(3);
		// The paint reads its brush and the depth once a fragment.
		for (const samples of [1, 4]) {
			const paint = painterlyPaintWgsl(samples);
			expect(paint.match(/textureSample\(brushIn/g)).toHaveLength(1);
			expect(paint.match(/textureLoad\(depthIn/g)).toHaveLength(1);
			expect(paint).not.toMatch(/\bfor \(/);
		}
	});
});

describe("a PainterlyEffect's brushes", () => {
	it("are sixteen marks of four kinds, each within its cell, made the same each time", async () => {
		const levels = await painterlyBrushes(true);
		expect(levels).toHaveLength(PAINTERLY_BRUSH_LEVELS);
		levels.forEach((level, k) => {
			expect(level).toHaveLength((PAINTERLY_BRUSH_SIZE >> k) ** 2 * 4);
		});
		expect(await painterlyBrushes(true)).toEqual(levels);
		const kinds = Object.values(PAINTERLY_BRUSH_KINDS);
		expect(kinds.reduce((n, [, count]) => n + count, 0)).toBe(PAINTERLY_BRUSH_CELLS ** 2);
		const [top, cell] = [levels[0], PAINTERLY_BRUSH_CELL];
		for (let k = 0; k < PAINTERLY_BRUSH_CELLS ** 2; k++) {
			const [x0, y0] = [
				(k % PAINTERLY_BRUSH_CELLS) * cell,
				Math.floor(k / PAINTERLY_BRUSH_CELLS) * cell,
			];
			let [covered, rim] = [0, 0];
			for (let j = 0; j < cell; j++)
				for (let i = 0; i < cell; i++) {
					const cover = top[((y0 + j) * PAINTERLY_BRUSH_SIZE + x0 + i) * 4];
					if (cover > 107) covered++;
					if (i < 2 || j < 2 || i >= cell - 2 || j >= cell - 2) rim = Math.max(rim, cover);
				}
			// A mark fills a good part of its cell and leaves its rim bare, so no size of the texture runs one into the next.
			expect(covered / cell ** 2, `mark ${k}`).toBeGreaterThan(0.2);
			expect(covered / cell ** 2, `mark ${k}`).toBeLessThan(0.75);
			expect(rim, `mark ${k}`).toBe(0);
		}
	});
});

describe("a PainterlyEffect's docs", () => {
	const site = buildSite(createRegistry(), new Set(BUILTIN_NODES.map((d) => d.id)));

	it("say it is after Dragon Valley by Mattydou and Opus 5.6", () => {
		expect(CLASS.description).toContain("After Dragon Valley by Mattydou and Opus 5.6.");
		const page = JSON.stringify(findPage(site, "roswaal-objects")?.blocks);
		expect(page).toContain('"text":"PainterlyEffect"');
		expect(page).toContain("It is after *Dragon Valley* by Mattydou and Opus 5.6");
		expect(page).toContain(
			"With a SketchbookEffect drawn in the same place, the PainterlyEffect is not drawn",
		);
		expect(DOCS_EFFECTS_FROM_LEVEL).toBe(PAINTERLY_FROM_LEVEL);
		const credit = ATTRIBUTIONS.find((a) => a.name === "Dragon Valley");
		expect(credit?.holder).toBe("Mattydou and Opus 5.6");
		expect(credit?.note).toContain("PainterlyEffect");
		expect(credit?.ships).toBe(false);
		const listed = readFileSync(path.join(import.meta.dirname, "..", "ATTRIBUTIONS.md"), "utf8");
		expect(listed).toMatch(/\| Mattydou and Opus 5\.6 \| Dragon Valley \|[^\n]*PainterlyEffect/);
	});

	it("are in the release notes, one line", () => {
		const release = RELEASES_1_1.find((r) =>
			r.added?.some((line) => line.includes("PainterlyEffect")),
		);
		const lines = release?.added?.filter((line) => line.includes("PainterlyEffect")) ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("after Dragon Valley by Mattydou and Opus 5.6");
	});
});

/** A wall square to the camera, a pale block lit on one face and shaded on another, on grass. */
const STUDIO: TestPart[] = [
	{ size: [400, 2, 400], at: [0, -1, 0], colour: [124, 156, 84] },
	{ size: [80, 40, 2], at: [0, 20, -30], colour: [200, 186, 160] },
	{ size: [14, 14, 14], at: [-14, 7, 6], colour: [226, 222, 214], turn: 0.75 },
];
const FRONT = camera([0, 16, 44], [0, 14, -30]);
/** The place's own camera, and three more: the views SketchbookEffect's Painterly preset was compared at. */
const HAVEN_VIEWS: [string, Camera][] = [
	["haven", camera([-46, 108, 96], [-46 + 54.9, 108 - 27.5, 96 + 78.9])],
	["haven-left", camera([-46, 108, 96], [-90, 80, 180])],
	["haven-wide", camera([-120, 140, 40], [10, 90, 180])],
	["haven-right", camera([80, 120, 90], [20, 90, 180])],
];
const [W, H] = [1280, 720];
type Box = [number, number, number, number];
/** The wall's middle, its cast shade on the grass, and grass in the sun: boxes of FRONT. */
const WALL: Box = [640, 190, 900, 430];
const CAST: Box = [560, 600, 700, 690];
const SUNLIT: Box = [950, 560, 1250, 700];

/** A box's mean red, green and blue. */
function mean(rgba: Uint8Array, [x0, y0, x1, y1]: Box) {
	const sum = [0, 0, 0];
	for (let y = y0; y < y1; y++)
		for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c] += rgba[(y * W + x) * 4 + c];
	const [r, g, b] = sum.map((v) => v / ((x1 - x0) * (y1 - y0)));
	return { r, g, b };
}
const luma = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/** The wall's face, away from its edges and from the block before it. */
const onWall = (s: Stroke) =>
	!s.sky &&
	Math.abs(s.at[2] + 29) < 0.2 &&
	s.at[0] > 0 &&
	s.at[0] < 30 &&
	s.at[1] > 10 &&
	s.at[1] < 30;
/** The pose turned about the eye, and moved along x. */
const moved = (pose: Camera, degrees: number, along = 0): Camera => {
	const d = pose.at.map((c, i) => c - pose.eye[i]);
	const a = (degrees * Math.PI) / 180;
	const eye = [pose.eye[0] + along, pose.eye[1], pose.eye[2]];
	return {
		...pose,
		eye,
		at: [
			eye[0] + d[0] * Math.cos(a) - d[2] * Math.sin(a),
			pose.at[1],
			eye[2] + d[0] * Math.sin(a) + d[2] * Math.cos(a),
		],
	};
};
/** Of `now`, the share with one of `before` within a twelfth of a stud. */
function kept(before: Stroke[], now: Stroke[]): number {
	const key = (p: number[], o = [0, 0, 0]) => p.map((c, i) => Math.floor(c / 0.5) + o[i]).join(",");
	const grid = new Map<string, number[][]>();
	for (const s of before) grid.set(key(s.at), [...(grid.get(key(s.at)) ?? []), s.at]);
	let same = 0;
	for (const s of now) {
		let hit = false;
		for (let a = -1; a <= 1 && !hit; a++)
			for (let b = -1; b <= 1 && !hit; b++)
				for (let c = -1; c <= 1 && !hit; c++)
					hit = (grid.get(key(s.at, [a, b, c])) ?? []).some(
						(q) => Math.hypot(s.at[0] - q[0], s.at[1] - q[1], s.at[2] - q[2]) < 0.08,
					);
		if (hit) same++;
	}
	return same / Math.max(now.length, 1);
}

describe.skipIf(!found)("PainterlyEffect on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());
	const studio = (level = 21) => viewOf(W, H, sceneOf(STUDIO), level);
	const done = async (v: Awaited<ReturnType<typeof studio>>) => {
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	};

	it("paints the frame, and at Intensity 0 or below its level leaves it as it was", {
		timeout: 600_000,
	}, async () => {
		const v = await studio();
		const plain = await v.frame(lightingOf([]), FRONT);
		const paint = await v.frame(painted(), FRONT);
		let apart = 0;
		for (let i = 0; i < paint.length; i++) apart += Math.abs(paint[i] - plain[i]);
		expect(apart / paint.length).toBeGreaterThan(4);
		expect((await strokesOf(v.inner)).length).toBeGreaterThan(2000);
		expect(Buffer.compare(await v.frame(painted({ Intensity: 0 }), FRONT), plain)).toBe(0);
		// Nothing of it is kept once it is not drawn.
		expect(v.inner.paint).toBeNull();
		expect(v.inner.paintSized).toBeNull();
		await done(v);
		const low = await studio(PAINTERLY_FROM_LEVEL - 1);
		const under = await low.frame(lightingOf([]), FRONT);
		expect(Buffer.compare(await low.frame(painted(), FRONT), under)).toBe(0);
		await done(low);
	});

	it("leaves a SketchbookEffect's page as it was, and is not drawn beside one", {
		timeout: 900_000,
	}, async () => {
		const v = await studio();
		for (const name of ["Painterly", "Oil painting", "Ink and wash"]) {
			const look = preset(name);
			if (!look) continue;
			const alone = await v.frame(lightingOf([["SketchbookEffect", look]]), FRONT);
			const beside = await v.frame(
				lightingOf([
					["PainterlyEffect", {}],
					["SketchbookEffect", look],
				]),
				FRONT,
			);
			expect(Buffer.compare(beside, alone), name).toBe(0);
			expect(v.inner.paint, name).toBeNull();
		}
		await done(v);
	});

	it("anchors its strokes to the place, where they stay as the camera turns and moves", {
		timeout: 600_000,
	}, async () => {
		const v = await studio();
		await v.frame(painted(), FRONT);
		// A stroke well come in is where one was, come in or coming.
		const whole = (s: Stroke) => !s.sky && s.come > 0.5;
		const every = (await strokesOf(v.inner)).filter((s) => !s.sky);
		const first = every.filter(whole);
		// On the surfaces: the wall's face, the ground, the block.
		const wall = first.filter((s) => Math.abs(s.at[2] + 29) < 0.05 && s.at[1] > 0.5);
		const ground = first.filter((s) => Math.abs(s.at[1]) < 0.05);
		expect(wall.length).toBeGreaterThan(300);
		expect(ground.length).toBeGreaterThan(300);
		const lines: string[] = [`strokes on surfaces: ${first.length}`];
		// A turn, a step aside, and both: nearly every stroke is where one was.
		for (const [name, pose] of [
			["turned 0.5 degrees", moved(FRONT, 0.5)],
			["moved 0.25 studs", moved(FRONT, 0, 0.25)],
			["turned 2 degrees and moved 1 stud", moved(FRONT, 2, 1)],
		] as [string, Camera][]) {
			await v.draw(pose);
			const now = (await strokesOf(v.inner)).filter(whole);
			const share = kept(every, now);
			lines.push(`${name}: ${share.toFixed(3)} of ${now.length} where one was`);
			// The larger move brings a strip of the place into view, with its own strokes.
			expect(share, name).toBeGreaterThan(name.includes("2 degrees") ? 0.85 : 0.96);
		}
		// And the same frame again, once those kept from the last have gone, lays the same strokes.
		for (let k = 0; k < 8; k++) await v.draw(FRONT);
		const again = (await strokesOf(v.inner)).filter(whole);
		expect(again.length).toBe(first.length);
		expect(kept(first, again)).toBe(1);
		note("painterly-anchors.txt", lines);
		await done(v);
	});

	it("lays three sizes, the finest only where the picture has detail, within its caps", {
		timeout: 600_000,
	}, async () => {
		const v = await studio();
		await v.frame(painted(), FRONT);
		const all = await strokesOf(v.inner);
		const place = all.filter((s) => !s.sky);
		const by = [0, 1, 2].map((layer) => place.filter((s) => s.layer === layer));
		// Each size about half the breadth of the one before.
		const breadth = by.map((of) => of.reduce((n, s) => n + s.broad, 0) / of.length);
		expect(breadth[0] / breadth[1]).toBeGreaterThan(1.7);
		expect(breadth[1] / breadth[2]).toBeGreaterThan(1.7);
		// The first two cover the flat wall; the finest leaves it bare, and is at the edges.
		const flat = by.map((of) => of.filter(onWall).length);
		expect(flat[0]).toBeGreaterThan(20);
		expect(flat[1]).toBeGreaterThan(flat[0] * 2.5);
		expect(flat[2]).toBeLessThan(flat[1] * 0.03);
		expect(by[2].length).toBeGreaterThan(200);
		expect(all.length).toBeLessThan(painterlyCaps(21, false).strokes);
		// The sky's own strokes, broader.
		const sky = all.filter((s) => s.sky);
		expect(sky.length).toBeGreaterThan(100);
		const skyBroad = sky.filter((s) => s.layer === 0);
		expect(skyBroad.reduce((n, s) => n + s.broad, 0) / skyBroad.length).toBeGreaterThan(
			breadth[0] * 1.2,
		);
		note("painterly-layers.txt", [
			`place ${by.map((of) => of.length).join(", ")}; sky ${sky.length}`,
			`on the flat wall ${flat.join(", ")}`,
			`mean breadth ${breadth.map((b) => b.toFixed(1)).join(", ")} px`,
			`mean length ${by.map((of) => (of.reduce((n, s) => n + s.long, 0) / of.length).toFixed(1)).join(", ")} px, of a frame ${H} high`,
		]);
		// Layers 1 lays the broadest alone, and SkyStrokes off none in the sky.
		await v.frame(painted({ Layers: 1, SkyStrokes: false }), FRONT);
		const one = await strokesOf(v.inner);
		expect(one.every((s) => s.layer === 0 && !s.sky)).toBe(true);
		expect(one.length).toBeGreaterThan(by[0].length * 0.9);
		await done(v);
		// A level with two sizes lays two, whatever Layers asks.
		const low = await studio(PAINTERLY_FROM_LEVEL);
		await low.frame(painted(), FRONT);
		const two = await strokesOf(low.inner);
		expect(two.some((s) => s.layer === 1)).toBe(true);
		expect(two.some((s) => s.layer === 2)).toBe(false);
		expect(two.length).toBeLessThan(painterlyCaps(PAINTERLY_FROM_LEVEL, false).strokes);
		await done(low);
	});

	it("paints at half size with a tablet's caps on a frame a tablet's size, within them", {
		timeout: 600_000,
	}, async () => {
		const [w, h] = [2048, 1536];
		for (const level of [PAINTERLY_FROM_LEVEL, PAINTERLY_FULL_LEVEL]) {
			const caps = painterlyCaps(level, true);
			const v = await viewOf(w, h, sceneOf(STUDIO), level);
			v.view.setQuality({ ...viewQuality(qualityLevel(level), 1), painterly: caps });
			await v.frame(painted(), FRONT);
			const { paintWidth, paintHeight, paintMany } = v.inner.paintSized.targets;
			expect([paintWidth, paintHeight]).toEqual([w / 2, h / 2]);
			expect(paintMany.sampleCount).toBe(caps.samples);
			const strokes = await strokesOf(v.inner);
			expect(strokes.length).toBeGreaterThan(2000);
			expect(strokes.length).toBeLessThan(caps.strokes);
			expect(strokes.some((s) => s.layer === 2)).toBe(caps.layers === 3);
			await done(v);
		}
	});

	it("lays strokes down a wall and level in the sky, by StrokeSize and StrokeLength", {
		timeout: 600_000,
	}, async () => {
		const v = await studio();
		await v.frame(painted(), FRONT);
		const strokes = await strokesOf(v.inner);
		const upright = (of: Stroke[]) =>
			of.filter((s) => Math.abs(s.lie[1]) > Math.abs(s.lie[0])).length / of.length;
		const wall = strokes.filter((s) => onWall(s) && s.layer < 2);
		const sky = strokes.filter((s) => s.sky);
		expect(upright(wall)).toBeGreaterThan(0.9);
		expect(upright(sky)).toBeLessThan(0.1);
		// Down, as the brush is drawn: toward the foot of the screen.
		expect(wall.filter((s) => s.lie[1] > 0).length / wall.length).toBeGreaterThan(0.9);
		const size = (of: Stroke[]) => ({
			broad: of.reduce((n, s) => n + s.broad, 0) / of.length,
			long: of.reduce((n, s) => n + s.long, 0) / of.length,
		});
		const usual = size(wall.filter((s) => s.layer === 0));
		// A view 720 high: two thirds of StrokeSize's pixels, and four of them long.
		expect(usual.broad).toBeGreaterThan(21.3 * 0.85);
		expect(usual.broad).toBeLessThan(21.3 * 1.15);
		expect(usual.long / usual.broad).toBeGreaterThan(3.2);
		expect(usual.long / usual.broad).toBeLessThan(4.4);
		await v.frame(painted({ StrokeSize: 64, StrokeLength: 2, StrokeSpread: 0 }), FRONT);
		const big = (await strokesOf(v.inner)).filter((s) => onWall(s) && s.layer === 0);
		const now = size(big);
		expect(now.broad / usual.broad).toBeGreaterThan(1.7);
		expect(now.long / now.broad).toBeLessThan(2.3);
		// With no spread they are all one breadth.
		const breadths = big.map((s) => s.broad);
		expect(Math.max(...breadths) / Math.min(...breadths)).toBeLessThan(1.02);
		// Fewer of them: a quarter as many for twice the breadth.
		expect(big.length).toBeLessThan(wall.filter((s) => s.layer === 0).length * 0.45);
		// The brush is its marks.
		const marks = async (brush: string) => {
			await v.frame(painted({ Brush: brush }), FRONT);
			return new Set((await strokesOf(v.inner)).filter((s) => !s.sky).map((s) => s.mark));
		};
		const within = (set: Set<number>, [first, count]: readonly [number, number]) =>
			[...set].every((m) => m >= first && m < first + count);
		expect(within(await marks("Bristle"), PAINTERLY_BRUSH_KINDS.bristle)).toBe(true);
		expect(within(await marks("Soft"), PAINTERLY_BRUSH_KINDS.soft)).toBe(true);
		expect(within(await marks("Dab"), PAINTERLY_BRUSH_KINDS.dab)).toBe(true);
		await done(v);
	});

	it("runs strokes past an edge by Overlap, and not at 0", { timeout: 600_000 }, async () => {
		const v = await studio();
		const at = (overlap: number) =>
			v.frame(painted({ Overlap: overlap, SkyStrokes: false }), FRONT);
		const [tight, usual, loose] = [await at(0), await at(0.5), await at(1)];
		const between = [await at(0.25), await at(0.75)];
		// The wall's top edge is about row 174; the sky above it, and the wall below.
		const wall = mean(tight, [660, 200, 880, 260]);
		const sky = mean(tight, [660, 100, 880, 140]);
		/**
		 * The share of a band of rows whose paint is clearly nearer the wall's than
		 * the sky's: the two are near enough that the sky's own strokes vary half way.
		 */
		const walled = (f: Uint8Array, y0: number, y1: number) => {
			let n = 0;
			for (let y = y0; y < y1; y++)
				for (let x = 660; x < 880; x++) {
					const i = (y * W + x) * 4;
					const d = (c: { r: number; g: number; b: number }) =>
						Math.hypot(f[i] - c.r, f[i + 1] - c.g, f[i + 2] - c.b);
					if (d(wall) < 0.7 * d(sky)) n++;
				}
			return n / ((y1 - y0) * 220);
		};
		const near = [tight, usual, loose].map((f) => walled(f, 158, 171));
		const others = between.map((f) => walled(f, 158, 171));
		const far = [tight, usual, loose].map((f) => walled(f, 100, 125));
		note("painterly-overlap.txt", [
			`just above the wall, nearer its paint, at Overlap 0, 0.5 and 1: ${near.map((n) => n.toFixed(3)).join(", ")}`,
			`at 0.25 and 0.75: ${others.map((n) => n.toFixed(3)).join(", ")}`,
			`further up: ${far.map((n) => n.toFixed(3)).join(", ")}`,
		]);
		expect(near[0]).toBeLessThan(0.03);
		expect(near[1]).toBeGreaterThan(near[0] + 0.03);
		expect(near[2]).toBeGreaterThan(near[1] + 0.05);
		// Some of the wall's strokes and not all, and not far.
		expect(near[2]).toBeLessThan(0.8);
		expect(Math.max(...far)).toBeLessThan(0.02);
		await done(v);
	});

	it("cools the shade and warms the light by PaletteStrength, richer by Saturation", {
		timeout: 600_000,
	}, async () => {
		const v = await studio();
		const lit = await v.frame(painted(), FRONT);
		const unlit = await v.frame(painted({ PaletteStrength: 0, Saturation: 1 }), FRONT);
		const grey = await v.frame(painted({ Saturation: 0 }), FRONT);
		const lines: string[] = [];
		const of = (name: string, box: Box) => {
			const [p, u] = [mean(lit, box), mean(unlit, box)];
			lines.push(
				`${name}: painted ${[p.r, p.g, p.b].map((c) => c.toFixed(1)).join(" ")}, PaletteStrength 0 and Saturation 1 ${[u.r, u.g, u.b].map((c) => c.toFixed(1)).join(" ")}`,
			);
			return { p, u };
		};
		const wall = of("wall, in shade", WALL);
		const cast = of("cast shade", CAST);
		const sun = of("grass in the sun", SUNLIT);
		note("painterly-grade.txt", lines);
		// Shade bluer against its red, by a good part of a channel's range.
		for (const { p, u } of [wall, cast]) expect(p.b - p.r - (u.b - u.r)).toBeGreaterThan(12);
		// Sunlit paint warmer: its red gains on its blue.
		expect(sun.p.r - sun.p.b - (sun.u.r - sun.u.b)).toBeGreaterThan(4);
		expect(luma(sun.p)).toBeGreaterThan(luma(cast.p) * 1.5);
		const g = mean(grey, SUNLIT);
		expect(Math.max(g.r, g.g, g.b) - Math.min(g.r, g.g, g.b)).toBeLessThan(6);
		await done(v);
	});

	it("holds stiller than Oil painting while the camera turns", { timeout: 900_000 }, async () => {
		const lum = (rgba: Uint8Array) =>
			Float32Array.from({ length: rgba.length / 4 }, (_, i) =>
				luma({ r: rgba[i * 4], g: rgba[i * 4 + 1], b: rgba[i * 4 + 2] }),
			);
		/** How far a frame is from the mean of those either side of it, over a slow turn. */
		const flicker = async (fx: [string, Settings][]) => {
			const v = await studio();
			await v.frame(lightingOf(fx), FRONT);
			const seen: Float32Array[] = [];
			for (let k = 0; k < 8; k++) {
				await v.draw(moved(FRONT, k * 0.05));
				seen.push(lum(await v.read()));
			}
			let sum = 0;
			for (let k = 1; k < 7; k++)
				for (let i = 0; i < seen[k].length; i++)
					sum += Math.abs(seen[k][i] - (seen[k - 1][i] + seen[k + 1][i]) / 2);
			let edge = 0;
			for (let i = 1; i < seen[0].length; i++) edge += Math.abs(seen[0][i] - seen[0][i - 1]);
			await done(v);
			return { moved: sum / 6 / seen[0].length, edge: edge / seen[0].length };
		};
		const oil = await flicker([["SketchbookEffect", { ...preset("Oil painting"), EdgeFade: 0 }]]);
		const before = await flicker([["SketchbookEffect", preset("Painterly")]]);
		const paint = await flicker([["PainterlyEffect", {}]]);
		const said = (f: { moved: number; edge: number }) =>
			`${f.moved.toFixed(2)} (edges ${f.edge.toFixed(2)}, ${(f.moved / f.edge).toFixed(3)} of them)`;
		note("painterly-steadiness.txt", [
			`Oil painting, EdgeFade 0 ${said(oil)}`,
			`SketchbookEffect's Painterly ${said(before)}`,
			`PainterlyEffect ${said(paint)}`,
		]);
		// 1.11 of 255 a frame against oil's 1.74 and the preset's 1.93 on Dawn, 22 Dec 2026.
		expect(paint.moved).toBeLessThan(oil.moved);
		expect(paint.moved).toBeLessThan(before.moved);
	});

	it("holds still in Cliffside Haven's house, on the lantern and the lit panes, at a desk's caps and a tablet's", {
		timeout: 1_800_000,
	}, async () => {
		const { scene, blocks } = haven([]);
		const plain = haven([]).lighting;
		const painterly = haven([["PainterlyEffect", {}]]).lighting;
		const oil = haven([["SketchbookEffect", { ...preset("Oil painting"), EdgeFade: 0 }]]).lighting;
		const lines: string[] = [];
		const said = (s: Steadiness) =>
			Object.entries(s)
				.filter(([, n]) => typeof n === "number")
				.map(([k, n]) => `${k} ${(n as number).toFixed(3)}`)
				.join(", ");
		// An M2 iPad Pro's own pixels with a tablet's caps, as the author recorded it, and a desktop's 1080p.
		for (const [name, w, h, touch] of [
			["desk", 1920, 1080, false],
			["tablet", 2388, 1496, true],
		] as const) {
			const v = await viewOf(w, h, scene, PAINTERLY_FULL_LEVEL);
			v.view.setTerrain(blocks);
			v.view.setQuality({
				...viewQuality(qualityLevel(PAINTERLY_FULL_LEVEL), 1),
				painterly: painterlyCaps(PAINTERLY_FULL_LEVEL, touch),
			});
			const walks = {
				still: walkOf(HOUSE, "still", 6),
				pan: walkOf(HOUSE, "pan", 8),
				orbit: walkOf(HOUSE, "orbit", 8),
			};
			// Where it is bright without the effect: the lantern, the lit panes.
			await v.frame(plain, HOUSE);
			const bright = {
				pan: (await steadiness(v, walks.pan, w, h, null, false)).lumas.map((l) =>
					brightOf(l, w, h),
				),
				orbit: (await steadiness(v, walks.orbit, w, h, null, false)).lumas.map((l) =>
					brightOf(l, w, h),
				),
			};
			await v.frame(oil, HOUSE);
			const { lumas: _o, ...byOil } = await steadiness(v, walks.pan, w, h, bright.pan, false);
			await v.frame(painterly, HOUSE);
			const { lumas: _s, ...still } = await steadiness(v, walks.still, w, h, null, true);
			const frames: Uint8Array[] = [];
			const { lumas: _p, ...pan } = await steadiness(v, walks.pan, w, h, bright.pan, true, frames);
			const { lumas: _r, ...orbit } = await steadiness(v, walks.orbit, w, h, bright.orbit, true);
			frames.slice(0, 4).forEach((f, k) => savePng(`house-${name}-pan-${k}`, f, w, h));
			lines.push(
				`${name}, ${w}x${h}:`,
				`  Oil painting, EdgeFade 0, turning: ${said(byOil)}`,
				`  still: ${said(still)}`,
				`  turning a tenth of a degree a frame: ${said(pan)}`,
				`  round the view a quarter of a degree a frame: ${said(orbit)}`,
			);
			// Nothing moves while the camera does not.
			expect(still.moved, name).toBeLessThan(0.005);
			// Turning: stiller than Oil painting where it is bright, over the
			// frame before turned to this one, and few strokes come or go, turn
			// or change colour. On 22 Dec 2026, before strokes were kept from
			// frame to frame, on Dawn: 11.6 and 8.8 of 255 where bright against
			// oil's 7.7 and 6.2, a tenth and a twelfth of the strokes there on
			// and off a frame, 2.4 and 1.2 degrees, 3.5 and 3.1 of 255.
			expect(pan.brightWarped as number, name).toBeLessThan(byOil.brightWarped as number);
			expect(pan.warped as number, name).toBeLessThan(byOil.warped as number);
			expect(pan.brightFlips, name).toBeLessThan(0.06);
			expect(pan.turned, name).toBeLessThan(1);
			expect(pan.brightRecoloured, name).toBeLessThan(1.5);
			// Round it, the eye moving: 0.19 and 0.18 on and off where bright, 2.7 and 1.6 degrees.
			expect(orbit.brightFlips, name).toBeLessThan(0.15);
			expect(orbit.turned, name).toBeLessThan(1.2);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note("painterly-house-steadiness.txt", lines);
	});

	it("captures the studio", { timeout: 600_000 }, async () => {
		if (!OUT) return;
		const v = await studio();
		for (const [name, fx] of [
			["none", []],
			["sketchbook-painterly", [["SketchbookEffect", preset("Painterly")]]],
			["painterly", [["PainterlyEffect", {}]]],
			["painterly-one-layer", [["PainterlyEffect", { Layers: 1 }]]],
			["painterly-two-layers", [["PainterlyEffect", { Layers: 2 }]]],
			["painterly-soft", [["PainterlyEffect", { Brush: "Soft" }]]],
			["painterly-dab", [["PainterlyEffect", { Brush: "Dab" }]]],
			["painterly-overlap-0", [["PainterlyEffect", { Overlap: 0 }]]],
			["painterly-overlap-1", [["PainterlyEffect", { Overlap: 1 }]]],
			["painterly-broad", [["PainterlyEffect", { StrokeSize: 64 }]]],
			["painterly-fine", [["PainterlyEffect", { StrokeSize: 16 }]]],
			["painterly-unlit", [["PainterlyEffect", { PaletteStrength: 0, Saturation: 1 }]]],
			["painterly-half", [["PainterlyEffect", { Intensity: 0.5 }]]],
			["painterly-no-sky", [["PainterlyEffect", { SkyStrokes: false }]]],
		] as [string, [string, Settings][]][])
			savePng(`studio-${name}`, await v.frame(lightingOf(fx), FRONT), W, H);
		await done(v);
	});

	it("is captured", { timeout: 3_600_000 }, async () => {
		if (!OUT) return;
		const looks: [string, [string, Settings][]][] = [
			["none", []],
			["sketchbook-painterly", [["SketchbookEffect", preset("Painterly")]]],
			["painterly", [["PainterlyEffect", {}]]],
		];
		const costs: string[] = [];
		const ms = (took: Record<string, number>) =>
			Object.entries(took)
				.map(([name, v]) => `${name} ${v.toFixed(3)}`)
				.join(", ");
		for (const [name, fx] of looks) {
			const { scene, blocks, lighting } = haven(fx);
			const v = await viewOf(W, H, scene);
			v.view.setTerrain(blocks);
			for (const [where, pose] of HAVEN_VIEWS) {
				savePng(`${where}-${name}`, await v.frame(lighting, pose), W, H);
				if (name !== "painterly") continue;
				const strokes = await strokesOf(v.inner);
				costs.push(
					`${W}x${H} ${where}, Level 21: ${strokes.length} strokes (${[0, 1, 2].map((l) => strokes.filter((s) => !s.sky && s.layer === l).length).join(", ")}; sky ${strokes.filter((s) => s.sky).length}); ms: ${ms(await costOf(v, pose, W, H))}`,
				);
			}
			await done(v);
		}
		// At a desktop's size and an iPad Pro's, by level, each step the middle of thirty.
		for (const [cw, ch] of [
			[1920, 1080],
			[2732, 2048],
		])
			for (const level of [19, 21, 23, 25]) {
				const { scene, blocks, lighting } = haven([["PainterlyEffect", {}]]);
				const v = await viewOf(cw, ch, scene, level);
				v.view.setTerrain(blocks);
				await v.frame(lighting, HAVEN_VIEWS[0][1]);
				const strokes = await strokesOf(v.inner);
				const took = await costOf(v, HAVEN_VIEWS[0][1], cw, ch);
				costs.push(`${cw}x${ch} haven, Level ${level}: ${strokes.length} strokes; ms: ${ms(took)}`);
				await done(v);
			}
		note("painterly-costs.txt", costs);
	});
});
