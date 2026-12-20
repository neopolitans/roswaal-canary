/**
 * LensEffect's settings, why one is not drawn, and the pass's uniform
 * block and baked texture (viewport/lens.ts); drawn on Dawn in
 * lenscapture.test.ts.
 */

import { describe, expect, it } from "vitest";
import { type EffectsView, effectNotDrawn, notDrawnText } from "../src/core/rbx/roswaalDrawn.js";
import { ROSWAAL_CLASSES, type RoswaalValue } from "../src/core/rbx/roswaalObjects.js";
import {
	grainSeed,
	LENS_BEND,
	LENS_BLOCK,
	LENS_SPLIT,
	lensBlock,
	lensLookPixels,
	sunOnScreen,
} from "../src/extensions/placeEditor/app/viewport/lens.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	type LensEffectSettings,
	lensDoesAnything,
} from "../src/extensions/placeEditor/core/lens.js";

const LENS = ROSWAAL_CLASSES.LensEffect;
const defaults = (): Record<string, RoswaalValue> =>
	Object.fromEntries(LENS.settings.map((s) => [s.name, s.default]));
const none: LensEffectSettings = {
	vignette: 0,
	vignetteColor: [0, 0, 0],
	vignetteShape: "Round",
	grain: 0,
	grainSize: "Fine",
	chromaticAberration: 0,
	distortion: 0,
	lensDirt: 0,
	letterBox: "None",
};
const frame = {
	width: 1920,
	height: 1080,
	seed: [0, 0] as [number, number],
	paged: false,
	sun: null,
	glow: null,
};

describe("LensEffect", () => {
	it("is offered under Lighting, every setting under a heading, a vignette by default", () => {
		expect(LENS.offeredUnder).toEqual(["Lighting"]);
		const listed = (LENS.categories ?? []).flatMap((c) => c.settings);
		expect([...listed].sort()).toEqual(LENS.settings.map((s) => s.name).sort());
		expect(defaults().Vignette).toBeGreaterThan(0);
	});

	it("says why it is not drawn: nothing to draw, the post effects off", () => {
		const view: EffectsView = {
			backend: "WebGL2",
			level: 1,
			auto: true,
			skyReflections: false,
			postEffects: true,
			clouds: false,
			fromLevel: {
				SSREffect: 19,
				SketchbookEffect: 19,
				CloudEffect: 1,
				LensEffect: 1,
				WeatherEffect: 1,
				WaterEffect: 1,
			},
		};
		const on = { roswaalObjects: true, sketchbookEffect: false };
		const here = (over: Record<string, RoswaalValue> = {}) => ({
			values: { ...defaults(), ...over },
			within: "Lighting",
		});
		// By WebGL2, at Level 1, with the Sketchbook effect's own switch off.
		expect(effectNotDrawn("LensEffect", on, view, here())).toBeNull();
		const nothing = effectNotDrawn("LensEffect", on, view, here({ Vignette: 0 }));
		expect(nothing).toEqual({ why: "lensNothing" });
		expect(notDrawnText("LensEffect", nothing!)).toMatch(/LetterBox/);
		expect(
			effectNotDrawn("LensEffect", on, view, here({ Vignette: 0, LetterBox: "2.39" })),
		).toBeNull();
		expect(
			effectNotDrawn("LensEffect", on, view, here({ Vignette: 0, Distortion: -0.5 })),
		).toBeNull();
		expect(effectNotDrawn("LensEffect", on, { ...view, postEffects: false }, here())).toEqual({
			why: "postEffects",
		});
		expect(effectNotDrawn("LensEffect", { ...on, roswaalObjects: false }, view, here())).toEqual({
			why: "roswaalObjects",
		});
	});

	it("draws something only with an amount or bars", () => {
		expect(lensDoesAnything(undefined)).toBe(false);
		expect(lensDoesAnything(none)).toBe(false);
		expect(lensDoesAnything({ ...none, distortion: -0.1 })).toBe(true);
		expect(lensDoesAnything({ ...none, letterBox: "Square" })).toBe(true);
	});
});

describe("the pass's block", () => {
	it("leaves the picture between the bars the LetterBox's shape", () => {
		const half = (box: LensEffectSettings["letterBox"], w = 1920, h = 1080) => {
			const b = lensBlock({ ...none, letterBox: box }, { ...frame, width: w, height: h });
			return [b[16], b[17]];
		};
		expect(lensBlock(none, frame).length).toBe(LENS_BLOCK);
		expect(half("None")).toEqual([960, 540]);
		expect(half("2.39")).toEqual([960, Math.round(1920 / 2.39 / 2)]);
		expect(half("Square")).toEqual([540, 540]);
		// A view already wider than 2.35 gets bars at its sides.
		expect(half("2.35", 2560, 1000)).toEqual([Math.round((1000 * 2.35) / 2), 500]);
	});

	it("scales the bend and the split, and takes the grain off a page", () => {
		const b = lensBlock({ ...none, distortion: -1, chromaticAberration: 1, grain: 0.5 }, frame);
		expect(b[3]).toBeCloseTo(-LENS_BEND);
		expect(b[2]).toBeCloseTo(LENS_SPLIT);
		expect(b[7]).toBe(0.5);
		expect(lensBlock({ ...none, grain: 0.5 }, { ...frame, paged: true })[7]).toBe(0);
		expect(lensBlock({ ...none, grainSize: "Coarse" }, frame)[8]).toBe(0.5);
	});

	it("finds the sun on the screen, and none behind the camera", () => {
		const vp = multiply(
			perspective((70 * Math.PI) / 180, 16 / 9, 0.5, 1000, true, true),
			lookAt([0, 0, 0], [0, 0, -1]),
		);
		const ahead = sunOnScreen(vp, [0, 0, -1]);
		expect(ahead?.[0]).toBeCloseTo(0.5);
		expect(ahead?.[1]).toBeCloseTo(0.5);
		const up = sunOnScreen(vp, [0, 0.3, -1]);
		expect(up![1]).toBeLessThan(0.5);
		expect(sunOnScreen(vp, [0, 0, 1])).toBeNull();
	});

	it("steps the grain to the same offsets every time", () => {
		expect(grainSeed(5)).toEqual(grainSeed(5));
		expect(grainSeed(5)).not.toEqual(grainSeed(6));
	});

	it("bakes the same grain and dirt every time: grain about mid-grey, dirt mostly clear", () => {
		const a = lensLookPixels(128);
		expect(a).toEqual(lensLookPixels(128));
		let grain = 0;
		let clear = 0;
		for (let i = 0; i < 128 * 128; i++) {
			grain += a[i * 4];
			if (a[i * 4 + 1] < 20) clear++;
		}
		expect(grain / (128 * 128)).toBeGreaterThan(120);
		expect(grain / (128 * 128)).toBeLessThan(136);
		expect(clear / (128 * 128)).toBeGreaterThan(0.3);
	});
});
