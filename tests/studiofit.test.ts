/**
 * What was fitted to Studio's screen captures on 5 Dec 2026: Atmosphere's
 * haze (lighting.ts's hazePerStud and hazeColourOf) and where the sun's
 * shadows end at each quality level (quality.ts's SHADOW_END). The numbers
 * here are the captures' own, read from grey panels and a wall's shadow.
 * And how that haze dims Neon and what shows through Glass (neonLight,
 * neonInHaze and glassHazeLeft), from Neon and Glass panels 300 studs off.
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
	glassHazeLeft,
	greyCurve,
	hazeColourOf,
	hazeMeanShare,
	hazePerStud,
	type LightingParams,
	madeSkyMean,
	NEON_LIGHT,
	neonInHaze,
	neonLight,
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

/** What the haze left of a grey panel's light 300 studs off, at Density 0.3, 0.4, 0.5, 0.55 and 0.6. */
const LEFT = [0.774, 0.446, 0.137, 0.052, 0.015];
/**
 * Neon panels 300 studs off against a dark sky: Transparency, the grey of
 * the part's Color (0 to 255), then the face's display level at each of
 * LEFT's densities; null where its own glow lit the face.
 */
const NEON: [number, number, (number | null)[]][] = [
	[0, 60, [25.9, 18.1, 8.0, 5.6, 3.7]],
	[0, 100, [128.1, 92.1, 38.0, 17.7, 7.9]],
	[0, 140, [221.0, 190.0, 108.0, 56.6, 21.6]],
	[0, 180, [null, 239.0, 183.0, 118.3, 51.0]],
	[0, 220, [null, null, 228.9, 179.0, 95.6]],
	[0, 255, [null, null, null, 216.0, 138.1]],
	[0.1, 100, [113.8, 79.0, 32.1, 14.9, 6.4]],
	[0.1, 180, [null, 232.0, 169.1, 104.6, 44.4]],
	[0.1, 255, [null, null, 241.0, 205.2, 124.5]],
	[0.2, 100, [99.6, 68.2, 27.7, 13.6, 5.7]],
	[0.2, 140, [196.0, 158.9, 80.6, 40.0, 15.4]],
	[0.2, 180, [241.0, 223.0, 152.7, 90.0, 36.9]],
	[0.2, 220, [null, null, 207.7, 148.0, 70.9]],
	[0.2, 255, [null, null, 234.0, 189.9, 106.5]],
	[0.5, 100, [55.0, 37.3, 16.3, 9.4, 5.5]],
	[0.5, 140, [129.0, 92.6, 39.5, 19.0, 7.6]],
	[0.5, 180, [204.0, 170.1, 93.4, 51.0, 22.7]],
	[0.5, 220, [null, null, 145.9, 86.4, 37.1]],
	[0.5, 255, [null, null, 186.4, 122.7, 54.6]],
];
/** How opaque a see-through Neon part is drawn, and its face with no haze: the shaders' neonAlpha and neonLevel. */
const neonAlpha = (transparency: number) => (1 - transparency * transparency) ** 0.75;
const neonFace = (grey: number, transparency: number) =>
	2.74 * (grey / 255) * (1 - 0.2 * transparency * Math.sqrt(transparency)) - 0.545;

describe("Neon and Glass in the haze, as Studio's captures have them", () => {
	it("has each Neon face the display curve of its light times what the haze left, to 11 levels", () => {
		let worst = 0;
		let squares = 0;
		let count = 0;
		for (const [transparency, grey, levels] of NEON) {
			const light = neonLight((grey / 255) ** 2.2, transparency);
			levels.forEach((level, i) => {
				if (level === null) return;
				const ours =
					255 * neonAlpha(transparency) * greyCurve(light * LEFT[i]) ** (1 / 2.2) - level;
				// At a Transparency of 0.5 a bright face is brighter than this in
				// Studio's captures until the haze has taken most of its light.
				if (transparency > 0.2) {
					expect(Math.abs(ours)).toBeLessThan(28);
					return;
				}
				worst = Math.max(worst, Math.abs(ours));
				squares += ours * ours;
				count++;
			});
		}
		expect(worst).toBeLessThan(11);
		expect(Math.sqrt(squares / count)).toBeLessThan(3);
	});

	it("gives a full Neon far more light than the display curve's top, less when see-through", () => {
		expect(neonLight(1)).toBe(NEON_LIGHT);
		expect(greyCurve(NEON_LIGHT)).toBeGreaterThan(0.99);
		// The square of the colour: half the colour, a quarter of the light.
		expect(neonLight(0.5) / neonLight(1)).toBeCloseTo(0.25, 6);
		for (const [transparency, share] of [
			[0.1, 0.82],
			[0.2, 0.68],
			[0.5, 0.37],
		])
			expect(Math.abs(neonLight(1, transparency) / neonLight(1) - share)).toBeLessThan(0.02);
	});

	it("draws a Neon face as it was with no haze, and to within 12 levels of Studio's once its glow is gone", () => {
		let squares = 0;
		let count = 0;
		for (const [transparency, grey, levels] of NEON) {
			const colour = (grey / 255) ** 2.2;
			const face = neonFace(grey, transparency);
			expect(neonInHaze(face, colour, transparency, 1)).toBeCloseTo(
				Math.max(0, Math.min(1, face)),
				6,
			);
			levels.forEach((level, i) => {
				// The three thickest: before them the face is still most of what it is with no haze.
				if (level === null || i < 2) return;
				const ours =
					255 * neonAlpha(transparency) * neonInHaze(face, colour, transparency, LEFT[i]) - level;
				expect(Math.abs(ours)).toBeLessThan(15);
				squares += ours * ours;
				count++;
			});
		}
		expect(Math.sqrt(squares / count)).toBeLessThan(4);
	});

	it("keeps a bright Neon full where a grey panel has lost half its light, and fades it out in the end", () => {
		// Full cyan's lit channels with 0.46 of a part's light left, as 1,600 studs off at Density 0.26.
		expect(neonInHaze(neonFace(255, 0), 1, 0, 0.46)).toBeGreaterThan(0.98);
		// What dimmed it before: its face, capped at full, times what was left.
		expect(0.46 ** (1 / 2.2)).toBeLessThan(0.71);
		expect(neonInHaze(neonFace(255, 0), 1, 0, 0.015) * 255).toBeGreaterThan(120);
		expect(neonInHaze(neonFace(255, 0), 1, 0, 0)).toBe(0);
		// A dark Neon has no light to spare: it dims as a lit part does.
		expect(neonInHaze(neonFace(100, 0), (100 / 255) ** 2.2, 0, 0.446) * 255).toBeLessThan(100);
	});

	it("dims what shows through Glass again, by the Glass's own distance", () => {
		expect(glassHazeLeft(1)).toBe(1);
		expect(glassHazeLeft(0)).toBe(0);
		// A wall behind Glass 300 studs off kept this of its light, where a bare wall kept `left`.
		for (const [left, kept] of [
			[0.771, 0.601],
			[0.44, 0.183],
		])
			expect(Math.abs(glassHazeLeft(left) ** 2.2 * left - kept)).toBeLessThan(0.02);
		// On the display scale, where the frame is blended.
		expect(glassHazeLeft(0.5)).toBeCloseTo(0.5 ** (1 / 2.2), 6);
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
