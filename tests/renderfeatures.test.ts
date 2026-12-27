/**
 * The Rendering panel's switches: the steps a frame is built in, the bits the
 * shaders read, the lighting a view is given, and the presets.
 */

import { describe, expect, it } from "vitest";
import {
	changedFrom,
	DEBUG_PRESETS,
	FEATURE_BIT,
	FEATURE_GROUPS,
	FEATURES,
	featureBits,
	featureOn,
	isFeatureKey,
	lightObjectsOn,
	litFor,
	offForGpu,
	onThisDevice,
	passesOf,
	presetById,
	QUALITY_PRESETS,
	RENDER_PRESETS,
	RENDER_STEPS,
	STUDIO_FEATURES,
	setOffOnThisDevice,
	stepOf,
	upToStep,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import type { LightingParams } from "../src/extensions/placeEditor/core/lighting.js";

const lighting = {
	sun: [0, 1, 0],
	sunColour: [3, 3, 3],
	sunDisc: 0.999,
	ambient: [0.4, 0.5, 0.6],
	indoor: [0.1, 0.1, 0.1],
	sunShadows: true,
	shadowSoftness: 0.2,
	skyFill: 1,
	zenith: [0, 0, 1],
	horizon: [0.5, 0.5, 1],
	ground: [0.2, 0.2, 0.2],
	exposure: 1,
	hazeDensity: 0.3,
	hazeColour: [0.7, 0.8, 0.9],
	fog: { start: 0, end: 1000, colour: [0.5, 0.5, 0.5], on: true },
	glare: 0,
	sunImage: { asset: "1", size: 21 },
	skyboxSun: false,
	post: {
		bloom: { intensity: 1, size: 24, threshold: 2 },
		colour: { brightness: 0, contrast: 0, saturation: 0, tint: [1, 1, 1] },
		blur: 4,
		notDrawn: [],
	},
	notes: [],
} as LightingParams;

describe("the Rendering panel's switches", () => {
	it("are all on as Studio draws the place, each in one group, every step with its own", () => {
		// Every switch on as Studio draws the place, but the Roswaal fixes and the
		// switches turned on by hand (Occlusion culling), which are off.
		// Material grain, CrackedLava's glow and Far shadows too: Roswaal's own,
		// which only levels past Studio's add.
		const beyond = ["matGrain", "lavaHalo", "farShadows", "sceneReflections"];
		expect(
			FEATURES.every(
				(i) => STUDIO_FEATURES[i.key] === (!i.fix && !i.optIn && !beyond.includes(i.key)),
			),
		).toBe(true);
		expect(FEATURES.filter((i) => i.optIn).map((i) => i.key)).toEqual([
			"dofDepthTest",
			"dofSlightTest",
			"dofOverTest",
			"strokesTightTest",
			"oilSmallTest",
			"oilHalfTest",
			"paintRestTest",
			"terrainGridTest",
			"bareShadersTest",
			"restWaterTest",
			"waterSwitchesTest",
			"glowInViewTest",
			"smallPartsTest",
			"skyAtOnceTest",
			"sunThroughThin",
			"skyThroughWalls",
			"occlusionCulling",
		]);
		// The test switches are their own group, first.
		expect(FEATURE_GROUPS[0].title).toBe("Tests");
		expect(FEATURE_GROUPS[0].features.every((i) => i.label.endsWith("(test)"))).toBe(true);
		expect(FEATURES.filter((i) => i.label.endsWith("(test)")).length).toBe(
			FEATURE_GROUPS[0].features.length,
		);
		// On trial: turned on by hand alone, by no step or preset.
		for (const i of FEATURE_GROUPS[0].features) {
			for (let n = 0; n <= RENDER_STEPS.length; n++) expect(upToStep(n)[i.key]).toBe(false);
			for (const p of RENDER_PRESETS) expect(p.features[i.key]).toBe(false);
		}
		expect(FEATURES.some((i) => i.fix)).toBe(true);
		expect(new Set(FEATURES.map((i) => i.key)).size).toBe(FEATURES.length);
		for (let s = 1; s <= RENDER_STEPS.length; s++)
			expect(FEATURES.some((i) => i.step === s)).toBe(true);
		expect(FEATURE_GROUPS.flatMap((g) => g.features)).toEqual(FEATURES);
	});

	/**
	 * Switches retired in canary.289, and later ones (gridNoDirTest, imagesAstcTest), each now
	 * as it was off (Far sky light in one lookup as it was on, at every
	 * level): a key a profile or a benchmark result saved before then is no
	 * switch, and changes nothing.
	 */
	it("leave the retired switches' keys out, wherever they are read back", () => {
		const retired = [
			"sunSummaryTest",
			"sunLookupTest",
			"skyLookupTest",
			"farSkyOneTest",
			"slowGlowTest",
			"glowMarkerTest",
			// canary.295's probe of the light grid's direction read (0.21 ms).
			"gridNoDirTest",
			// canary.297's, now Settings' Texture compression.
			"imagesAstcTest",
			// canary.290's, which made no difference on the A12X (7 Dec 2026).
			"skyRestTest",
			"spreadOffTest",
			"easeOffTest",
			// canary.316's: refreshing while flying cost no measurable time (10 Dec 2026).
			"refreshTest",
			// canary.320's, now Shadow map precision (canary.331).
			"sun16Test",
			// canary.306's: no gain on the A12X (16 Dec 2026).
			"glowMrtTest",
		];
		for (const key of retired) expect(isFeatureKey(key)).toBe(false);
		const saved = {
			...STUDIO_FEATURES,
			...Object.fromEntries(retired.map((k) => [k, true])),
		} as typeof STUDIO_FEATURES;
		expect(changedFrom(saved, STUDIO_FEATURES)).toEqual([]);
		expect(featureBits(saved)).toBe(featureBits(STUDIO_FEATURES));
		expect(passesOf(saved)).toEqual(passesOf(STUDIO_FEATURES));
		expect(litFor(lighting, saved)).toEqual(litFor(lighting, STUDIO_FEATURES));
	});

	it("walk the ten steps: each turns on its own switches and every earlier step's", () => {
		expect(stepOf(STUDIO_FEATURES)).toEqual({ step: 10, exact: true });
		for (let n = 0; n <= RENDER_STEPS.length; n++)
			expect(stepOf(upToStep(n))).toEqual({ step: n, exact: true });
		// Beams on at step 3: step 3, and more.
		expect(stepOf({ ...upToStep(3), beams: true })).toEqual({ step: 3, exact: false });
		// One of step 2's off: back to step 1, and more on beyond it.
		expect(stepOf({ ...STUDIO_FEATURES, highlights: false })).toEqual({ step: 1, exact: false });
	});

	it("take a switch under another off with it", () => {
		const f = { ...STUDIO_FEATURES, farShadows: true, sunShadows: false };
		expect(f.farShadows).toBe(true);
		expect(featureOn(f, "farShadows")).toBe(false);
		expect(featureBits(f) & FEATURE_BIT.farShadows).toBe(0);
		expect(featureOn({ ...STUDIO_FEATURES, sky: false }, "skyImages")).toBe(false);
	});

	it("reach the shaders as bits, and draw unlit only when no light is on", () => {
		const all = featureBits(STUDIO_FEATURES);
		expect(all & FEATURE_BIT.unlit).toBe(0);
		expect(all & FEATURE_BIT.pointLights).toBe(FEATURE_BIT.pointLights);
		expect(all).toBeLessThan(2 ** 24);
		expect(featureBits(upToStep(1)) & FEATURE_BIT.unlit).toBe(FEATURE_BIT.unlit);
		// The lights alone still light the place.
		const lightsOnly = { ...upToStep(1), pointLights: true };
		expect(featureBits(lightsOnly) & FEATURE_BIT.unlit).toBe(0);
	});

	it("let the sky through thin walls as Studio does, unless Thin walls block sky is on", () => {
		expect(featureBits(STUDIO_FEATURES) & FEATURE_BIT.leak).toBe(FEATURE_BIT.leak);
		expect(featureBits({ ...STUDIO_FEATURES, thinWallsBlockSky: true }) & FEATURE_BIT.leak).toBe(0);
		// A fix is no step: stepping leaves it off.
		for (let n = 0; n <= RENDER_STEPS.length; n++)
			expect(upToStep(n).thinWallsBlockSky).toBe(false);
		expect(changedFrom({ ...STUDIO_FEATURES, thinWallsBlockSky: true })).toEqual([
			"thinWallsBlockSky",
		]);
	});

	it("take what is off out of the lighting the view is given, and leave the rest", () => {
		expect(litFor(lighting, STUDIO_FEATURES)).toEqual(lighting);
		const dark = litFor(lighting, upToStep(1));
		expect(dark.sunColour).toEqual([0, 0, 0]);
		expect(dark.ambient).toEqual([0, 0, 0]);
		expect(dark.indoor).toEqual([0, 0, 0]);
		expect(dark.sunShadows).toBe(false);
		expect(dark.hazeDensity).toBe(0);
		expect(dark.fog.on).toBe(false);
		expect(dark.post.bloom).toBeUndefined();
		expect(dark.post.colour).toBeUndefined();
		expect(dark.post.blur).toBeUndefined();
		expect(dark.sun).toEqual(lighting.sun);
		// The Sky's sun goes with its switch, not with the step's.
		expect(litFor(lighting, { ...STUDIO_FEATURES, sunImage: false }).sunImage).toBeUndefined();
		expect(litFor(lighting, { ...STUDIO_FEATURES, softEdges: false }).shadowSoftness).toBe(0);
		expect(lighting.sunColour).toEqual([3, 3, 3]);
	});

	it("draw a pass while any switch that needs it is on", () => {
		expect(passesOf(STUDIO_FEATURES)).toEqual({
			glow: true,
			post: true,
			sky: true,
			skyImages: true,
			clouds: true,
			cloudDetail: true,
			images: true,
			seeThrough: true,
			beams: true,
			particles: true,
			thinParts: true,
			skyThroughWalls: false,
			sunThroughThin: false,
			simpleSun: true,
			frustum: true,
			occlusion: false,
		});
		// Occlusion culling's pass, once it is turned on by hand.
		expect(passesOf({ ...STUDIO_FEATURES, occlusionCulling: true }).occlusion).toBe(true);
		// The glow's pass for a halo, Neon's or CrackedLava's (from Level 22); not
		// for CrackedLava's lit cracks alone.
		expect(passesOf({ ...STUDIO_FEATURES, neonGlow: false }).glow).toBe(false);
		expect(passesOf({ ...STUDIO_FEATURES, neonGlow: false, lavaHalo: true }).glow).toBe(true);
		expect(passesOf({ ...STUDIO_FEATURES, skyShadows: false }).thinParts).toBe(false);
		// Clouds under the sky: none drawn with the sky off.
		expect(passesOf({ ...STUDIO_FEATURES, sky: false }).clouds).toBe(false);
		// Depth of field alone keeps the post effects' pass.
		const postOff = { bloom: false, colourCorrection: false, blur: false };
		expect(passesOf({ ...STUDIO_FEATURES, ...postOff }).post).toBe(true);
		expect(passesOf({ ...STUDIO_FEATURES, ...postOff, depthOfField: false }).post).toBe(false);
	});

	it("leave a DepthOfFieldEffect out of the lighting with Depth of field off, on at every level", () => {
		const focused = {
			...lighting,
			post: { ...lighting.post, depthOfField: { far: 0.1, near: 0.75, focus: 0.05, radius: 30 } },
		};
		expect(litFor(focused, STUDIO_FEATURES).post.depthOfField).toEqual(focused.post.depthOfField);
		expect(
			litFor(focused, { ...STUDIO_FEATURES, depthOfField: false }).post.depthOfField,
		).toBeUndefined();
		for (const p of QUALITY_PRESETS) expect(p.features.depthOfField).toBe(true);
	});

	it("come in presets: quality levels that only take away, debugging ones each with a purpose", () => {
		expect(QUALITY_PRESETS).toHaveLength(25);
		expect(QUALITY_PRESETS[0].id).toBe("level-25");
		expect(QUALITY_PRESETS[0].label).toBe("Level 25 · Roswaal fixes");
		// Studio's levels, from 21 down: they only take away.
		const studio = QUALITY_PRESETS.slice(4);
		expect(studio[0].id).toBe("level-21");
		expect(studio[0].features).toEqual(STUDIO_FEATURES);
		for (const p of studio) expect(changedFrom(p.features).every((k) => !p.features[k])).toBe(true);
		// Each level down takes away at least what the one above it did.
		for (let i = 1; i < studio.length; i++) {
			const before = changedFrom(studio[i - 1].features);
			const now = changedFrom(studio[i].features);
			expect(before.every((k) => now.includes(k))).toBe(true);
		}
		for (const p of DEBUG_PRESETS) expect(changedFrom(p.features).length).toBeGreaterThan(0);
		// Debugging presets leave culling as it is.
		for (const p of DEBUG_PRESETS.filter((x) => x.id !== "debug-no-culling"))
			expect(p.features.frustumCulling && p.features.occlusionCulling).toBe(true);
		expect(new Set(RENDER_PRESETS.map((p) => p.id)).size).toBe(RENDER_PRESETS.length);
	});
});

describe("switches a device leaves off", () => {
	it("leave a switch off at every level on a device, without calling the level changed", () => {
		setOffOnThisDevice(["softEdges"]);
		try {
			const level21 = presetById("level-21");
			expect(level21.features.softEdges).toBe(false);
			expect(changedFrom(level21.features)).toEqual([]);
			expect(changedFrom(onThisDevice(STUDIO_FEATURES))).toEqual([]);
			// Turned on by hand, it is a change from the level.
			expect(changedFrom({ ...level21.features, softEdges: true }, level21.features)).toEqual([
				"softEdges",
			]);
			// The debug views keep their own switches.
			expect(presetById(DEBUG_PRESETS[0].id).features).toBe(DEBUG_PRESETS[0].features);
		} finally {
			setOffOnThisDevice([]);
		}
		expect(presetById("level-21").features.softEdges).toBe(true);
	});

	/**
	 * Off at every level on every GPU since 1.1.0-canary.78: slower than what
	 * it saved on an iPad Mini and on an RTX 40. A place that hides much behind
	 * walls turns it on by hand, which is a change from the level.
	 */
	it("say whether any light object is drawn", () => {
		expect(lightObjectsOn(STUDIO_FEATURES)).toBe(true);
		const none = {
			...STUDIO_FEATURES,
			pointLights: false,
			spotLights: false,
			surfaceLights: false,
		};
		expect(lightObjectsOn(none)).toBe(false);
		expect(lightObjectsOn({ ...none, surfaceLights: true })).toBe(true);
	});

	it("leave Occlusion culling off at every level, on any GPU, until it is turned on", () => {
		for (const p of QUALITY_PRESETS) expect(p.features.occlusionCulling).toBe(false);
		const level21 = presetById("level-21");
		expect(changedFrom({ ...level21.features, occlusionCulling: true }, level21.features)).toEqual([
			"occlusionCulling",
		]);
	});
});

describe("the switches a GPU leaves off", () => {
	it("leaves occlusion culling off on Apple's GPUs, by the names browsers give them", () => {
		for (const gpu of [
			"Apple M2",
			"apple",
			"ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)",
		])
			expect(offForGpu(gpu)).toEqual(["occlusionCulling"]);
		for (const gpu of ["NVIDIA GeForce RTX 4070", "Pineapple GPU", "unknown", ""])
			expect(offForGpu(gpu)).toEqual([]);
	});
});
