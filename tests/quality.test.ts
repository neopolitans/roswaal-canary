/**
 * Quality levels: Studio's render distances and bands, Automatic's first
 * level and its steps, and what a level asks of the sun's cascades.
 */

import { describe, expect, it } from "vitest";
import {
	AUTO_LEVELS,
	AutoQuality,
	DOWN_AFTER,
	FAR_AFTER,
	FAR_HOLD,
	HOLD,
	levelPreset,
	presetLevel,
	QUALITY_LEVELS,
	qualityLevel,
	SETTLE,
	startLevel,
	UP_AFTER,
	viewQuality,
	WEAK_START,
	weakComputer,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	changedFrom,
	type FeatureKey,
	presetById,
	presetLine,
	STUDIO_FEATURES,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	boxBeyond,
	CASCADE_BLOCK,
	cascadeBlock,
	cascadeFars,
	SUN_CASCADES,
} from "../src/extensions/placeEditor/app/viewport/view.js";

describe("quality levels", () => {
	it("are Studio's 21, the top one everything, As Studio, then Roswaal's to 25", () => {
		expect(QUALITY_LEVELS).toHaveLength(25);
		const top = qualityLevel(21);
		expect(top.features).toEqual(STUDIO_FEATURES);
		expect(top.distance).toBeNull();
		expect(top.antialias).toBe("smaa");
		expect(top.reach).toBe(600);
	});

	it("draw as far as Studio's did at each level", () => {
		const distances = QUALITY_LEVELS.map((q) => q.distance);
		expect(distances).toEqual([
			500,
			800,
			1100,
			1550,
			1550,
			1550,
			1550,
			1550,
			1550,
			1550,
			1550,
			1550,
			2200,
			3000,
			4000,
			6000,
			null,
			null,
			null,
			null,
			null,
			// Roswaal's: as Level 21.
			null,
			null,
			null,
			null,
		]);
	});

	it("keep Fast (iPad)'s switches at Level 15", () => {
		// Fast (iPad)'s. Scene reflections, which came after it, are Level 22's since canary.385.
		const fast: FeatureKey[] = ["softEdges", "skyReflections", "particles", "blur"];
		expect(changedFrom(qualityLevel(15).features).sort()).toEqual([...fast].sort());
	});

	it("turn glow on at 6 and sharp shadows at 10, with a blurred stand-in below", () => {
		expect(qualityLevel(5).features.neonGlow).toBe(false);
		expect(qualityLevel(6).features.neonGlow).toBe(true);
		expect(qualityLevel(9).blobWidth).not.toBeNull();
		expect(qualityLevel(9).shadowMap).toBe(512);
		expect(qualityLevel(10).blobWidth).toBeNull();
		expect(qualityLevel(10).shadowMap).toBe(1024);
		expect(qualityLevel(13).shadowMap).toBe(2048);
		for (const q of QUALITY_LEVELS) expect(q.features.sunShadows).toBe(true);
	});

	it("antialias by a pass from 10, SMAA from 13 to the top, never MSAA", () => {
		expect([1, 9, 10, 12, 13, 17, 18, 21].map((n) => qualityLevel(n).antialias)).toEqual([
			"off",
			"off",
			"fxaa",
			"fxaa",
			"smaa",
			"smaa",
			"smaa",
			"smaa",
		]);
	});

	it("leave the render scale to its own setting", () => {
		expect(QUALITY_LEVELS.every((l) => !("scale" in l))).toBe(true);
	});

	it("reach as far as Studio's sharp shadows did, the stand-in further and blurred", () => {
		expect(QUALITY_LEVELS.slice(9).map((q) => q.reach)).toEqual([
			90, 124, 164, 209, 269, 318, 385, 430, 528, 600, 600, 600, 600, 600, 600, 600,
		]);
		expect(qualityLevel(9).reach).toBeGreaterThan(qualityLevel(10).reach);
		expect(qualityLevel(9).blobWidth).toBeGreaterThan(0);
	});

	it("go on past the sharp reach with soft shadows from Level 10 to 18, as Studio's did", () => {
		expect(QUALITY_LEVELS.map((q) => q.softReach !== null)).toEqual(
			QUALITY_LEVELS.map((q) => q.level >= 10 && q.level <= 18),
		);
		// Each to where Studio's shadows end at its level, the stand-in below Level 10 too.
		for (const q of QUALITY_LEVELS.slice(0, 18))
			expect(q.softReach ?? q.reach).toBe(q.shadowEnd?.[1]);
	});

	it("never take away what a lower level has, and reach further as they rise", () => {
		for (let i = 1; i < 21; i++) {
			const lower = QUALITY_LEVELS[i - 1];
			const q = QUALITY_LEVELS[i];
			expect(changedFrom(q.features).every((k) => changedFrom(lower.features).includes(k))).toBe(
				true,
			);
			if (q.level > 10) expect(q.reach).toBeGreaterThanOrEqual(lower.reach);
			expect(q.distance ?? Infinity).toBeGreaterThanOrEqual(lower.distance ?? Infinity);
		}
	});

	it("past 21, draw as Level 21 does with Material grain, Roswaal's fixes on from 25 alone", () => {
		const studio = qualityLevel(21);
		for (const n of [22, 23, 24, 25]) {
			const q = qualityLevel(n);
			expect([q.distance, q.antialias, q.reach, q.shadowMap, q.blobWidth]).toEqual([
				studio.distance,
				studio.antialias,
				studio.reach,
				studio.shadowMap,
				studio.blobWidth,
			]);
		}
		// Material grain and CrackedLava's glow are Roswaal's own: Studio draws
		// neither, so Level 21 has neither; its cracks are lit there as in Studio.
		expect(qualityLevel(21).features.matGrain).toBe(false);
		expect(qualityLevel(21).features.lavaHalo).toBe(false);
		expect(qualityLevel(21).features.lavaGlow).toBe(true);
		for (const n of [22, 23, 24])
			expect(qualityLevel(n).features).toEqual({
				...STUDIO_FEATURES,
				matGrain: true,
				lavaHalo: true,
				// Studio draws no sun shadow past about 600 studs: past its levels they go on.
				farShadows: true,
				// Studio's reflections show the sky alone: past its levels, the place too.
				sceneReflections: true,
			});
		expect(qualityLevel(21).features.farShadows).toBe(false);
		expect(qualityLevel(21).features.sceneReflections).toBe(false);
		expect(changedFrom(qualityLevel(25).features).sort()).toEqual(
			[
				"farShadows",
				"lavaHalo",
				"matGrain",
				"sceneReflections",
				"seeThroughHighlights",
				"texturedGrass",
				"thinWallsBlockSky",
			].sort(),
		);
		expect(qualityLevel(25).features.thinWallsBlockSky).toBe(true);
		// Grass in the Grass material's texture is Roswaal's: Studio's blades are flat colour.
		expect(qualityLevel(25).features.texturedGrass).toBe(true);
		expect(qualityLevel(24).features.texturedGrass).toBe(false);
		expect(qualityLevel(21).features.texturedGrass).toBe(false);
	});

	it("are held within 1–25 and named as presets", () => {
		expect(qualityLevel(0).level).toBe(1);
		expect(qualityLevel(40).level).toBe(25);
		expect(levelPreset(7)).toBe("level-7");
		expect(presetLevel("level-7")).toBe(7);
		expect(presetLevel("debug-sun")).toBeNull();
	});
});

describe("Automatic", () => {
	it("starts from the device", () => {
		expect(startLevel({ touch: true, shortSide: 390, gpu: "" })).toBe(5);
		expect(startLevel({ touch: true, shortSide: 744, gpu: "apple" })).toBe(10);
		expect(startLevel({ touch: false, shortSide: 1080, gpu: "intel gen-12lp" })).toBe(15);
		expect(startLevel({ touch: false, shortSide: 1080, gpu: "nvidia ampere" })).toBe(21);
		expect(startLevel({ touch: false, shortSide: 1080, gpu: "" })).toBe(21);
		// ARM Chromebooks' GPUs, as WebGL and WebGPU name them.
		for (const gpu of [
			"ANGLE (Imagination Technologies, PowerVR Rogue GX6250, OpenGL ES 3.2)",
			"ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2)",
			"ANGLE (Qualcomm, Adreno (TM) 618, OpenGL ES 3.2)",
			"arm valhall",
			"qualcomm adreno-6xx",
			"img-tec rogue",
		])
			expect(startLevel({ touch: false, shortSide: 768, gpu })).toBe(15);
		// Apple's, and names that only contain the letters.
		expect(startLevel({ touch: false, shortSide: 1080, gpu: "apple metal-3" })).toBe(21);
		expect(
			startLevel({ touch: false, shortSide: 1080, gpu: "nvidia geforce rtx 4090 (charmed)" }),
		).toBe(21);
	});

	/** A device drawing frames of `ms` one after another, and its clock. */
	const device = (start: number) => {
		const auto = new AutoQuality(start);
		const own = {
			auto,
			now: 0,
			/** The levels it went to, in order. */
			went: [] as number[],
			draw(ms: number, forMs: number, busy = false) {
				for (const until = own.now + forMs; own.now < until; ) {
					own.now += ms;
					const to = auto.frame(ms, own.now, busy);
					if (to !== null) own.went.push(to);
				}
				return own;
			},
		};
		return own;
	};

	it("chooses among five levels alone", () => {
		expect(AUTO_LEVELS).toEqual([1, 5, 10, 15, 21]);
		expect([1, 4, 6, 12, 20, 21, 25].map((level) => new AutoQuality(level).level)).toEqual([
			1, 1, 5, 10, 15, 21, 21,
		]);
	});

	it("keeps its level for a minute, then steps down after slow frames", () => {
		const on = device(15).draw(40, HOLD);
		expect(on.went).toEqual([]);
		on.draw(40, DOWN_AFTER + 200);
		expect(on.went).toEqual([10]);
		// Another minute before the next.
		on.draw(40, HOLD);
		expect(on.went).toEqual([10]);
		on.draw(40, DOWN_AFTER + 200);
		expect(on.went).toEqual([10, 5]);
		// Never back up to a level it came down from.
		on.draw(8, 5 * HOLD);
		expect(on.went).toEqual([10, 5]);
	});

	it("climbs after a minute of fast frames, a level at a time", () => {
		const on = device(10).draw(8, HOLD);
		expect(on.went).toEqual([]);
		on.draw(8, UP_AFTER + 50);
		expect(on.went).toEqual([15]);
		on.draw(8, HOLD + UP_AFTER + 50);
		expect(on.went).toEqual([15, 21]);
		on.draw(8, 3 * HOLD);
		expect(on.went).toEqual([15, 21]);
	});

	it("counts no frame while the place loads or shaders are built, and its minute begins after that", () => {
		// An iPad opening a place: slow for as long as it loads, and fast once it has.
		const on = device(10).draw(150, 2 * HOLD, true);
		expect(on.went).toEqual([]);
		on.draw(40, SETTLE + HOLD - 500);
		expect(on.went).toEqual([]);
		// Shaders built again, a while later: what was slow so far says nothing.
		on.draw(15, HOLD)
			.draw(40, DOWN_AFTER - 400)
			.draw(150, 1000, true);
		on.draw(40, SETTLE + DOWN_AFTER - 400);
		expect(on.went).toEqual([]);
		on.draw(40, 800);
		expect(on.went).toEqual([5]);
	});

	it("does not go on through level after level where each one's shaders slow it", () => {
		const on = device(21).draw(40, HOLD + SETTLE + DOWN_AFTER + 200);
		expect(on.went).toEqual([15]);
		// Built for eight seconds, a few frames to a second, and then it fits.
		on.draw(200, 8000, true).draw(14, 10 * HOLD);
		expect(on.went).toEqual([15]);
	});

	it("starts again after a pause, and holds between the bounds", () => {
		const on = device(21)
			.draw(15, HOLD + SETTLE)
			.draw(25, DOWN_AFTER - 100);
		// The controller passes 0 for a frame that does not run on from the last.
		on.auto.frame(0, on.now);
		on.draw(25, DOWN_AFTER - 100).draw(15, 20_000);
		expect(on.went).toEqual([]);
	});

	it("leaves a level far too high sooner, for the one below the next", () => {
		// A Chromebook's HD 400 orbiting: 150-240 ms a frame, which once read as pauses.
		const on = device(15).draw(200, FAR_HOLD);
		expect(on.went).toEqual([]);
		on.draw(200, FAR_AFTER + 2000);
		expect(on.went).toEqual([5]);
		on.draw(200, FAR_HOLD + FAR_AFTER + 2000);
		expect(on.went).toEqual([5, 1]);
		on.draw(200, 3 * HOLD);
		expect(on.went).toEqual([5, 1]);
	});

	it("starts a computer with few threads low, whatever its GPU is called", () => {
		// A 2015 MacBook in Safari: no GPU name, 4 threads.
		expect(startLevel({ touch: false, shortSide: 800, gpu: "", cores: 4 })).toBe(WEAK_START);
		expect(startLevel({ touch: false, shortSide: 768, gpu: "intel", cores: 2 })).toBe(WEAK_START);
		// An Apple silicon Mac, or a recent laptop: as before.
		expect(startLevel({ touch: false, shortSide: 1117, gpu: "apple", cores: 8 })).toBe(21);
		expect(startLevel({ touch: false, shortSide: 1080, gpu: "intel gen-12lp", cores: 12 })).toBe(
			15,
		);
	});

	it("takes a computer with few threads, not a touch screen, as weak while the camera moves", () => {
		expect(weakComputer(4)).toBe(true);
		expect(weakComputer(2)).toBe(true);
		expect(weakComputer(8)).toBe(false);
		// A tablet keeps its own tuning; a browser that does not say is not weak.
		expect(weakComputer(4, true)).toBe(false);
		expect(weakComputer(null)).toBe(false);
		expect(weakComputer(0)).toBe(false);
	});
});

describe("a level's sun shadows", () => {
	const camera = { eye: [0, 10, 0], at: [0, 10, -1], near: 0.1, far: 10000 };
	const box = { min: [-2000, -10, -2000], max: [2000, 400, 2000] };
	const n = SUN_CASCADES.length;

	it("reach a share of the default", () => {
		expect(cascadeFars(SUN_CASCADES[n - 1])).toEqual(SUN_CASCADES);
		expect(cascadeFars(128)).toEqual([8, 32, 128]);
		const block = cascadeBlock(camera as never, 1.5, [0.3, 1, 0.2], box, 0.2, true, true, {
			distance: 1550,
			reach: 128,
			blobWidth: 3,
			glowHalf: true,
		});
		expect(block).toHaveLength(CASCADE_BLOCK);
		expect([...block.subarray(n * 16, n * 16 + n)]).toEqual([8, 32, 128]);
		// The stand-in's width, in studs, rather than ShadowSoftness's.
		expect(block[n * 16 + 3]).toBe(3);
	});

	it("have coarser texels on a smaller map", () => {
		const big = cascadeBlock(camera as never, 1.5, [0.3, 1, 0.2], box, 0.2, true, true);
		const small = cascadeBlock(
			camera as never,
			1.5,
			[0.3, 1, 0.2],
			box,
			0.2,
			true,
			true,
			undefined,
			512,
		);
		expect(small[n * 16 + 4] / big[n * 16 + 4]).toBeCloseTo(4);
	});
});

describe("render distance", () => {
	it("leaves out boxes whose nearest point is past it", () => {
		expect(boxBeyond([0, 0, 0], [100, -1, -1], [110, 1, 1], 99)).toBe(true);
		expect(boxBeyond([0, 0, 0], [100, -1, -1], [110, 1, 1], 101)).toBe(false);
		expect(boxBeyond([0, 0, 0], [-5, -5, -5], [5, 5, 5], 1)).toBe(false);
	});
});

describe("the glow sized to the screen", () => {
	it("is coarse from 1.25 of the view's pixels a screen point, at any level", () => {
		expect(viewQuality(qualityLevel(21), 1).glowCoarse).toBe(false);
		expect(viewQuality(qualityLevel(21), 1.2).glowCoarse).toBe(false);
		expect(viewQuality(qualityLevel(21), 1.5).glowCoarse).toBe(true);
		expect(viewQuality(qualityLevel(21), 2).glowCoarse).toBe(true);
		expect(viewQuality(qualityLevel(5)).glowCoarse).toBe(false);
	});
});

describe("the preset said in a line", () => {
	const line = (id: string, short: boolean, off: string[] = []) => {
		const { features } = presetById(id);
		const changed = Object.fromEntries(off.map((key) => [key, !features[key as "sun"]]));
		return presetLine({ preset: id, features: { ...features, ...changed } }, short);
	};
	it("is a level's number alone over the view, and its whole name in the panel", () => {
		expect(line("level-22", true)).toBe("Level 22");
		expect(line("level-22", false)).toMatch(/^Level 22 · Realtime reflections/);
		expect(line("level-7", true)).toBe("Level 7");
		expect(line("level-22", true, ["sun"])).toBe("Custom (from Level 22) · 1 changed");
		expect(line("debug-sun", true)).toBe("Sun and its shadows");
	});
});
