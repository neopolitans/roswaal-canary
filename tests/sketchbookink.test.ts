/**
 * SketchbookEffect's inks (sketchbook.ts, 1.1.0-rc.8): SpotColor, the spot
 * blacks' own ink beside LineColor; a light ink laid over the page, not
 * darkened into it; and LineInk, the lines' ink by the page beneath. As settings, as the page is told them, and as its
 * shader reads them.
 *
 * What the page looks like with each is drawn on Dawn by the harness the
 * author keeps outside the suite; here, what the code says.
 */

import { describe, expect, it } from "vitest";
import { ROSWAAL_CLASSES, type RoswaalSetting } from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_LINE_INKS,
	SKETCHBOOK_PAGE_WGSL,
	type SketchbookSettings,
	sketchbookPageWgsl,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import type { SketchbookEffectSettings } from "../src/extensions/placeEditor/core/lighting.js";

const EFFECT = ROSWAAL_CLASSES.SketchbookEffect;
const setting = (name: string) => EFFECT.settings.find((s) => s.name === name) as RoswaalSetting;
const heading = (name: string) => EFFECT.categories?.find((c) => c.settings.includes(name));

const frame = {
	viewProjection: multiply(
		perspective((70 * Math.PI) / 180, 16 / 9, 0.5, 5000, true, true),
		lookAt([0, 9, 26], [0, 3, -6]),
	),
	eye: [0, 9, 26],
	sun: [0.3, 0.8, 0.4],
	width: 1920,
	height: 1080,
};
const told = (beside: Partial<SketchbookSettings> = {}) =>
	sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...beside }, frame);
const f = Math.fround;

/** An effect as a place reads one with every setting its default. */
const EFFECT_DEFAULTS: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	distanceFade: 0,
	selection: "None",
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	boil: 0,
	boilRate: 8,
};

describe("SketchbookEffect's SpotColor", () => {
	it("is a colour under the spot blacks' heading, LineColor's default, used with spot blacks", () => {
		expect(setting("SpotColor")).toMatchObject({ kind: "color", default: [46, 38, 34] });
		expect(setting("SpotColor").default).toEqual(setting("LineColor").default);
		const hatching = heading("SpotColor");
		expect(hatching?.name).toBe("Hatching");
		const at = hatching?.settings.indexOf("SpotColor") ?? -1;
		expect(hatching?.settings[at - 1]).toBe("SpotBlacks");
		expect(setting("SpotColor").appliesWhen).toEqual([
			{ setting: "SpotBlacks", above: 0 },
			{ setting: "ShadingTransparency", below: 1 },
		]);
	});

	it("is LineColor's default as the page has it, and the effect's own when it has one", () => {
		expect(SKETCHBOOK_DEFAULTS.spotColor).toEqual(SKETCHBOOK_DEFAULTS.lineColor);
		expect(sketchbookSettings(EFFECT_DEFAULTS).spotColor).toEqual(SKETCHBOOK_DEFAULTS.lineColor);
		const white = sketchbookSettings({ ...EFFECT_DEFAULTS, spotColor: [1, 1, 1] });
		expect(white.spotColor).toEqual([1, 1, 1]);
		// The lines' ink is not the spot blacks'.
		expect(white.lineColor).toEqual(SKETCHBOOK_DEFAULTS.lineColor);
	});

	it("is told to the page in a block of its own, apart from the lines' ink", () => {
		const page = told({ spotColor: [0.9, 0.2, 0.1], lineColor: [0.1, 0.2, 0.3] });
		expect(Array.from(page.subarray(144, 147))).toEqual([f(0.9), f(0.2), f(0.1)]);
		expect(Array.from(page.subarray(32, 35))).toEqual([f(0.1), f(0.2), f(0.3)]);
		// At the defaults, the very numbers the lines' ink is told as.
		const d = told();
		expect(Array.from(d.subarray(144, 147))).toEqual(Array.from(d.subarray(32, 35)));
	});

	it("fills by the tone alone: not by a triangle's own normal, which cut dark ground into triangles", () => {
		const from = SKETCHBOOK_PAGE_WGSL.indexOf("// Spot blacks: the darkest");
		const block = SKETCHBOOK_PAGE_WGSL.slice(from, SKETCHBOOK_PAGE_WGSL.indexOf("}", from));
		expect(block).toContain("sk.spot.rgb");
		expect(block.replace(/\/\/.*/g, "")).not.toMatch(/normal|sk\.sun/);
	});

	it("is what the page fills spot blacks with, in every page, whatever a part's own LineColor", () => {
		for (const wgsl of [SKETCHBOOK_PAGE_WGSL, sketchbookPageWgsl(true)]) {
			expect(wgsl).toContain("spot: vec4f,");
			const fill = wgsl.slice(
				wgsl.indexOf("// Spot blacks:"),
				wgsl.indexOf("// The hatching's layer"),
			);
			// The extended page's is its look's own SpotColor (PAGE_SLOT), the page's where it has none.
			expect(fill).toContain(wgsl === SKETCHBOOK_PAGE_WGSL ? "sk.spot.rgb" : "spotNow.rgb");
			expect(fill).not.toContain("sk.ink.rgb");
			expect(fill).not.toContain("inkNow");
		}
	});
});

describe("A light ink", () => {
	/** The page's lines, from where they begin to where their layer is laid. */
	const lines = (wgsl: string) =>
		wgsl.slice(
			wgsl.indexOf("\tlet pen = i32("),
			wgsl.indexOf("// The lines' layer, over the other two."),
		);

	it("is laid over the page where it is lighter than the page beneath, and as it was where darker", () => {
		const wgsl = SKETCHBOOK_PAGE_WGSL;
		// By how much lighter, with room, and only an ink light itself: LineColor's default never.
		expect(wgsl).toContain(
			"return smoothstep(0.04, 0.16, luma(ink) - luma(beneath)) * smoothstep(0.2, 0.35, luma(ink));",
		);
		// The lines, beside what is beneath them; the hatching and the focus lines, beside the page.
		expect(lines(wgsl)).toMatch(/lighterInk\([\w.]+, unlined\)/);
		expect(wgsl).toMatch(/let leadOver = lighterInk\([\w.]+, page\);/);
		expect(wgsl).toMatch(/let focusOver = lighterInk\([\w.]+, page\);/);
		// Each only where it is: an ink darker than the page is drawn by the arithmetic it always was.
		for (const over of ["lineOver", "leadOver", "focusOver"])
			expect(wgsl).toContain(`if (${over} > 0.0) {`);
	});

	it("is a part's own LineColor too, where it has one", () => {
		const extended = lines(sketchbookPageWgsl(true));
		expect(extended).toMatch(/lighterInk\(lineInk, unlined\)|lighterInk\(lineHere, unlined\)/);
		expect(extended).not.toContain("sk.ink.rgb");
	});
});

describe("SketchbookEffect's LineInk", () => {
	it("is Fixed or Contrast under the lines' heading, after LineColor, Fixed unless set", () => {
		expect(setting("LineInk")).toMatchObject({
			kind: "enum",
			items: ["Fixed", "Contrast"],
			default: "Fixed",
		});
		expect([...SKETCHBOOK_LINE_INKS]).toEqual(["Fixed", "Contrast"]);
		const lines = heading("LineInk");
		expect(lines?.name).toBe("Lines");
		expect(lines?.settings[lines.settings.indexOf("LineInk") - 1]).toBe("LineColor");
		expect(SKETCHBOOK_DEFAULTS.lineInk).toBe("Fixed");
		expect(sketchbookSettings(EFFECT_DEFAULTS).lineInk).toBe("Fixed");
		expect(sketchbookSettings({ ...EFFECT_DEFAULTS, lineInk: "Contrast" }).lineInk).toBe(
			"Contrast",
		);
	});

	it("is told to the page beside the spot blacks' ink, 0 for Fixed", () => {
		expect(told()[147]).toBe(0);
		expect(told({ lineInk: "Contrast" })[147]).toBe(1);
	});

	it("chooses the lines' and the hatching's ink by the colour beneath, and leaves spot blacks theirs", () => {
		for (const wgsl of [SKETCHBOOK_PAGE_WGSL, sketchbookPageWgsl(true)]) {
			// The counterpart: the ink's luminance mirrored, its hue kept, the two crossing over softly.
			expect(wgsl).toContain(
				"let mirrored = clamp(ink + vec3f(1.0 - 2.0 * luma(ink)), vec3f(0.0), vec3f(1.0));",
			);
			expect(wgsl).toContain("smoothstep(0.36, 0.5, tone)");
			const chosen = wgsl.match(/= contrastInk\((\w+), luma\(uncoloured\)\);/g) ?? [];
			expect(chosen).toEqual([
				"= contrastInk(hatchInk, luma(uncoloured));",
				"= contrastInk(lineHere, luma(uncoloured));",
			]);
			// Only for Contrast.
			expect(
				wgsl.match(
					/if \((?:sk\.spot\.w|shadeNow\.z|lineContrast) > 0\.5\) \{\s+\w+ = contrastInk/g,
				),
			).toHaveLength(2);
			const fill = wgsl.slice(
				wgsl.indexOf("// Spot blacks:"),
				wgsl.indexOf("// The hatching's layer"),
			);
			expect(fill).not.toContain("contrastInk");
		}
	});
});
