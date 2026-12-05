/**
 * What was fitted to Studio's screen captures on 5 Dec 2026: Atmosphere's
 * haze (lighting.ts's hazePerStud and hazeColourOf) and where the sun's
 * shadows end at each quality level (quality.ts's SHADOW_END). The numbers
 * here are the captures' own, read from grey panels and a wall's shadow.
 */
import { describe, expect, it } from "vitest";
import {
	QUALITY_LEVELS,
	qualityLevel,
	shadowEnd,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	featureOn,
	litFor,
	STUDIO_FEATURES,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	CASCADE_BLOCK,
	cascadeBlock,
	FADE_AT,
	FULL_QUALITY,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	hazeColourOf,
	hazeMeanShare,
	hazePerStud,
	type LightingParams,
	madeSkyMean,
	skyImagesMean,
} from "../src/extensions/placeEditor/core/lighting.js";

/** Density, then [studs from the camera, the share of a grey panel's light left against Density 0]. */
const PANELS: [number, [number, number][]][] = [
	[
		0.1,
		[
			[1678.3, 0.982],
			[3517.8, 0.965],
		],
	],
	[
		0.26,
		[
			[101.7, 0.948],
			[200.5, 0.895],
			[400.9, 0.815],
			[814, 0.672],
			[1678.3, 0.439],
			[3517.8, 0.174],
		],
	],
	[
		0.5,
		[
			[27.5, 0.835],
			[52.4, 0.711],
			[101.7, 0.506],
			[200.5, 0.26],
			[400.9, 0.07],
		],
	],
	[
		0.8,
		[
			[27.5, 0.3],
			[52.4, 0.095],
		],
	],
];

describe("Atmosphere's haze, as Studio's captures have it", () => {
	it("leaves each panel the light Studio's did, to within 0.02 of it", () => {
		let worst = 0;
		for (const [density, rows] of PANELS) {
			for (const [studs, left] of rows) {
				const ours = Math.exp(-studs * hazePerStud(density));
				worst = Math.max(worst, Math.abs(ours - left));
			}
		}
		expect(worst).toBeLessThan(0.02);
	});

	it("is the loss a stud Studio's panels showed at each Density, and none at 0", () => {
		expect(hazePerStud(0)).toBe(0);
		for (const [density, rate] of [
			[0.1, 1.0e-5],
			[0.26, 4.9e-4],
			[0.5, 6.6e-3],
			[0.8, 4.4e-2],
		]) {
			expect(hazePerStud(density) / rate).toBeGreaterThan(0.9);
			expect(hazePerStud(density) / rate).toBeLessThan(1.1);
		}
		// A dial from 0 to 1.
		expect(hazePerStud(2)).toBe(hazePerStud(1));
		expect(hazePerStud(-1)).toBe(0);
	});

	it("fades into the sky behind at Offset 0 and its mean at 1, as Studio's panels did between", () => {
		expect(hazeMeanShare(0)).toBe(0);
		expect(hazeMeanShare(1)).toBe(1);
		for (const [offset, share] of [
			[0.25, 0.2],
			[0.5, 0.6],
			[0.75, 0.9],
		])
			expect(Math.abs(hazeMeanShare(offset) - share)).toBeLessThan(0.11);
		expect(hazeColourOf([1, 0, 0], [0, 0, 1], 0)).toEqual([1, 0, 0]);
		expect(hazeColourOf([1, 0, 0], [0, 0, 1], 1)).toEqual([0, 0, 1]);
		expect(hazeColourOf([1, 0, 0], [0, 0, 1], 0.5)).toEqual([0.5, 0, 0.5]);
	});

	it("takes the sky's mean from the sky made here, or from a Sky's images", () => {
		// Every direction's share adds to the whole sky.
		expect(madeSkyMean([1, 1, 1], [1, 1, 1], [1, 1, 1])[0]).toBeCloseTo(1, 6);
		// Two pixels, black and white, at a gain of 2: half of white's light, doubled.
		expect(skyImagesMean([[0, 0, 0, 255, 255, 255, 255, 255]], 2)).toEqual([1, 1, 1]);
		// A dark space Sky's mean is dark: parts dim into it, and are not greyed.
		const dark = skyImagesMean([new Uint8Array(64).fill(8)], 1.6);
		expect(Math.max(...dark)).toBeLessThan(0.002);
		expect(skyImagesMean([], 1.6)).toEqual([0, 0, 0]);
	});

	it("gives the view a Sky's images' mean for the haze's colour while they are drawn", () => {
		const lighting = {
			hazeDensity: 1,
			hazeColour: [1, 2, 3],
			skyMean: [4, 5, 6],
			fog: { start: 0, end: 1, colour: [0, 0, 0], on: false },
			post: {},
		} as unknown as LightingParams;
		const all = { ...STUDIO_FEATURES };
		expect(litFor(lighting, all).hazeColour).toEqual([4, 5, 6]);
		expect(litFor(lighting, { ...all, skyImages: false }).hazeColour).toEqual([1, 2, 3]);
		expect(litFor({ ...lighting, skyMean: undefined }, all).hazeColour).toEqual([1, 2, 3]);
		expect(litFor(lighting, { ...all, atmosphere: false }).hazeDensity).toBe(0);
	});
});

describe("where the sun's shadows end, as Studio's captures have it", () => {
	/** The distance at which half of the shadow was left, by level. */
	const HALF = [
		337, 337, 337, 337, 337, 441, 477, 512, 547, 583, 583, 583, 587, 587, 587, 587, 587, 587, 587,
		587, 587,
	];

	it("is half gone where Studio's was at each level, to within 3 studs", () => {
		HALF.forEach((studs, i) => {
			const [from, to] = shadowEnd(i + 1) as readonly [number, number];
			expect(to).toBeGreaterThan(from);
			expect(Math.abs((from + to) / 2 - studs)).toBeLessThan(3);
		});
	});

	it("fades over Level 21's 20 studs, from nine tenths left at 578 to a tenth at 598", () => {
		const [from, to] = shadowEnd(21) as readonly [number, number];
		const left = (studs: number) => 1 - Math.max(0, Math.min(1, (studs - from) / (to - from)));
		expect(left(570)).toBe(1);
		expect(left(578)).toBeCloseTo(0.9, 1);
		expect(left(598)).toBeCloseTo(0.1, 1);
		expect(left(600)).toBe(0);
	});

	it("has no end past Studio's levels, whose far shadows are Roswaal's own", () => {
		for (const q of QUALITY_LEVELS) {
			expect(q.shadowEnd === null).toBe(q.level > 21);
			expect(featureOn(q.features, "farShadows")).toBe(q.level > 21);
			expect(viewQuality(q).shadowFade ?? null).toBe(q.shadowEnd);
			// The maps reach the end: nothing is cut short before the fade is done.
			if (q.shadowEnd) expect(q.softReach ?? q.reach).toBeGreaterThanOrEqual(q.shadowEnd[1]);
		}
		expect(qualityLevel(22).reach).toBe(qualityLevel(21).reach);
	});

	it("tells the shaders the fade after the soft cascade, and nothing where there is none", () => {
		const camera = { eye: [0, 10, 0], at: [0, 0, -10], near: 0.5, far: 5000 };
		const box = { min: [-100, 0, -100], max: [100, 50, 100] };
		const block = (quality: typeof FULL_QUALITY) =>
			cascadeBlock(camera, 1.6, [0.3, 0.9, 0.2], box, 0.2, true, true, quality);
		const faded = block(viewQuality(qualityLevel(21)));
		expect(faded).toHaveLength(CASCADE_BLOCK);
		expect([...faded.subarray(FADE_AT, FADE_AT + 4)]).toEqual([576, 600, 0, 0]);
		const on = block(viewQuality(qualityLevel(22)));
		expect([...on.subarray(FADE_AT, FADE_AT + 4)]).toEqual([0, 0, 0, 0]);
		expect([...block(FULL_QUALITY).subarray(FADE_AT, FADE_AT + 4)]).toEqual([0, 0, 0, 0]);
	});
});
