/**
 * The benchmark's stations for Roswaal's own effects (stations.ts's
 * EFFECT_STATIONS, effectGate.ts, and the controller's runBenchmark): an
 * SSREffect's and a SketchbookEffect's, each its place without the effect
 * and then with it.
 *
 * - What each station's places hold, and that a variant differs from its
 *   station's first by the effect alone.
 * - Where a run measures them and why not elsewhere, and at what level.
 * - A run through the controller: the effect reaches the view in every
 *   variant but the first, a run below Level 19 goes up to it and comes
 *   back, the benchmark's own stations are measured as they were, and
 *   nothing is drawn for a station whose effect is not drawn there.
 * - How they are kept in a results file and said in a report, apart from
 *   the score.
 *
 * tests/benchmarkeffectsdawn.test.ts draws them on Dawn.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The build's channel, canary for these: the effects are its tests, and the suite runs as stable. */
const channel = vi.hoisted(() => ({ canary: true }));
vi.mock("../src/app/channel.js", () => ({
	get IS_CANARY() {
		return channel.canary;
	},
	get CHANNEL() {
		return channel.canary ? "canary" : "stable";
	},
}));

import { compareRuns } from "../src/extensions/placeEditor/app/benchmark/compare.js";
import {
	EFFECT_FROM_LEVEL,
	type EffectWhere,
	effectLevel,
	effectNotDrawn,
} from "../src/extensions/placeEditor/app/benchmark/effectGate.js";
import {
	type BenchmarkEffectsResult,
	type BenchmarkResult,
	type BenchmarkStationResult,
	benchmarkJson,
	benchmarkReport,
	effectCost,
	effectsSummary,
	runScore,
} from "../src/extensions/placeEditor/app/benchmark/result.js";
import {
	BENCHMARK_SEED,
	BENCHMARK_VERSION,
	EFFECT_STATIONS,
	EFFECT_STATIONS_VERSION,
	STATIONS,
	type Station,
	WITHOUT_EFFECT,
} from "../src/extensions/placeEditor/app/benchmark/stations.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { qualityLevel } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { SKETCHBOOK_FROM_LEVEL } from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { SSR_FROM_LEVEL } from "../src/extensions/placeEditor/app/viewport/ssr.js";
import type { LightingParams } from "../src/extensions/placeEditor/core/lighting.js";
import { SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

const stationOf = (id: string) => {
	const found = EFFECT_STATIONS.find((s) => s.id === id);
	if (!found) throw new Error(`no ${id} station`);
	return found;
};
const placeOf = (id: string, variant: string) => {
	const found = stationOf(id).variants.find((v) => v.label === variant);
	if (!found) throw new Error(`no ${variant}`);
	return Promise.resolve(found.place());
};
const parts = (place: {
	kinds: Record<string, { count: number }>;
	translucent: Record<string, { count: number }>;
}) => SCENE_KINDS.reduce((n, k) => n + place.kinds[k].count + place.translucent[k].count, 0);

describe("the effects' stations", () => {
	it("are two, after the benchmark's seventeen and not among them", () => {
		expect(STATIONS).toHaveLength(17);
		expect(STATIONS.some((s) => s.effect)).toBe(false);
		expect(EFFECT_STATIONS.map((s) => [s.n, s.id, s.effect])).toEqual([
			[18, "ssr", "ssr"],
			[19, "sketchbook", "sketchbook"],
		]);
		expect(EFFECT_STATIONS_VERSION).toBe(1);
		expect(stationOf("ssr").variants.map((v) => v.label)).toEqual([
			WITHOUT_EFFECT,
			"SSREffect",
			"Materials",
		]);
		expect(stationOf("sketchbook").variants.map((v) => v.label)).toEqual([
			WITHOUT_EFFECT,
			"SketchbookEffect",
			"Heavier",
			"Lines only",
		]);
	});

	it("give the SSR station a floor that reflects, Neon, and an SSREffect in all but the first", async () => {
		const without = await placeOf("ssr", WITHOUT_EFFECT);
		// A floor, a wall of twelve, six Neon posts, and eight each of blocks, Metal and balls.
		expect(parts(without)).toBe(1 + 12 + 6 + 8 * 3);
		expect(without.kinds.ball.count).toBe(8);
		expect(without.lighting.post.ssr).toBeUndefined();
		const effect = await placeOf("ssr", "SSREffect");
		// As it is added: every setting its default.
		expect(effect.lighting.post.ssr).toEqual({
			intensity: 1,
			maxDistance: 256,
			thickness: 1.5,
			materials: {},
		});
		const materials = await placeOf("ssr", "Materials");
		expect(materials.lighting.post.ssr?.materials).toEqual({ SmoothPlastic: 0.5, Metal: 1 });
		// The parts are the first's in each: only the effect differs.
		for (const place of [effect, materials])
			for (const kind of SCENE_KINDS)
				expect(Array.from(place.kinds[kind].data)).toEqual(Array.from(without.kinds[kind].data));
	});

	it("give the Sketchbook station the Shapes station's parts, Neon and Metal, and a SketchbookEffect in all but the first", async () => {
		const shapes = await STATIONS.find((s) => s.id === "shapes")?.variants[0].place();
		const without = await placeOf("sketchbook", WITHOUT_EFFECT);
		expect(parts(without)).toBe(1201 + 20);
		// The Shapes station's own are as they were.
		expect(shapes && parts(shapes)).toBe(1201);
		expect(without.lighting.post.sketchbook).toBeUndefined();
		const effect = (await placeOf("sketchbook", "SketchbookEffect")).lighting.post.sketchbook;
		expect(effect).toMatchObject({
			intensity: 1,
			hatchBy: "Tone",
			aerialPerspective: 0,
			neonBloom: 0,
			colorTransparency: 0,
			shadingTransparency: 0,
			edgeFade: 0.3,
		});
		expect(effect?.materials).toBeUndefined();
		const heavier = (await placeOf("sketchbook", "Heavier")).lighting.post.sketchbook;
		expect(heavier).toMatchObject({ hatchBy: "Light", aerialPerspective: 0.6, neonBloom: 0.8 });
		expect(heavier?.materials).toEqual({
			Metal: { hatchStyle: "Stipple", shadingStyle: "Gouache" },
		});
		const lines = (await placeOf("sketchbook", "Lines only")).lighting.post.sketchbook;
		expect(lines).toMatchObject({ colorTransparency: 1, shadingTransparency: 1 });
		expect(lines?.outlinesTransparency).toBe(0);
		const drawn = await placeOf("sketchbook", "Heavier");
		for (const kind of SCENE_KINDS)
			expect(Array.from(drawn.kinds[kind].data)).toEqual(Array.from(without.kinds[kind].data));
	});
});

describe("where an effect's station is measured", () => {
	const where = (over: Partial<EffectWhere> = {}): EffectWhere => ({
		canary: true,
		roswaalObjects: true,
		sketchbookEffect: true,
		backend: "WebGPU",
		level: 19,
		features: qualityLevel(19).features,
		...over,
	});

	it("is at the run's level, or the first that draws it", () => {
		expect(EFFECT_FROM_LEVEL).toEqual({ ssr: SSR_FROM_LEVEL, sketchbook: SKETCHBOOK_FROM_LEVEL });
		expect(effectLevel("ssr", 13)).toBe(19);
		expect(effectLevel("sketchbook", 5)).toBe(19);
		expect(effectLevel("ssr", 19)).toBe(19);
		expect(effectLevel("sketchbook", 25)).toBe(25);
	});

	it("is where the effect is drawn: a canary build, its settings on, WebGPU, from Level 19", () => {
		for (const effect of ["ssr", "sketchbook"] as const) {
			expect(effectNotDrawn(effect, where())).toBeNull();
			expect(
				effectNotDrawn(effect, where({ level: 25, features: qualityLevel(25).features })),
			).toBe(null);
			expect(effectNotDrawn(effect, where({ canary: false }))).toBe(
				"a canary test, not in this build",
			);
			expect(effectNotDrawn(effect, where({ roswaalObjects: false }))).toBe(
				"Roswaal objects is off in Settings",
			);
			expect(effectNotDrawn(effect, where({ backend: "WebGL2" }))).toBe("WebGL2 does not draw it");
			expect(effectNotDrawn(effect, where({ level: 18 }))).toBe("below Level 19");
		}
		// Each its own setting and its own switches.
		expect(effectNotDrawn("ssr", where({ sketchbookEffect: false }))).toBeNull();
		expect(effectNotDrawn("sketchbook", where({ sketchbookEffect: false }))).toBe(
			"Sketchbook effect is off in Settings",
		);
		const features = qualityLevel(19).features;
		const noSky = { ...features, skyReflections: false };
		expect(effectNotDrawn("ssr", where({ features: noSky }))).toBe(
			"Sky reflections is switched off",
		);
		expect(effectNotDrawn("sketchbook", where({ features: noSky }))).toBeNull();
		const noPost = {
			...features,
			bloom: false,
			colourCorrection: false,
			blur: false,
			depthOfField: false,
		};
		expect(effectNotDrawn("sketchbook", where({ features: noPost }))).toBe(
			"the post effects are switched off",
		);
		expect(effectNotDrawn("ssr", where({ features: noPost }))).toBeNull();
	});

	it("agrees with the lighting the view is given: an effect said drawn is in it, and one left out is said", async () => {
		const ssr = (await placeOf("ssr", "SSREffect")).lighting;
		const sketchbook = (await placeOf("sketchbook", "SketchbookEffect")).lighting;
		for (const level of [19, 21, 25]) {
			const features = qualityLevel(level).features;
			for (const own of [true, false])
				for (const sketch of [true, false]) {
					const at = where({ level, features, roswaalObjects: own, sketchbookEffect: sketch });
					expect(effectNotDrawn("ssr", at) === null).toBe(
						litFor(ssr, features, own, sketch).post.ssr !== undefined,
					);
					expect(effectNotDrawn("sketchbook", at) === null).toBe(
						litFor(sketchbook, features, own, sketch).post.sketchbook !== undefined,
					);
				}
			const noSky = { ...features, skyReflections: false };
			expect(litFor(ssr, noSky, true, true).post.ssr).toBeUndefined();
		}
	});
});

// -- a run through the controller ------------------------------------------------------

interface Given {
	lighting: LightingParams[];
	levels: (number | null)[];
	scenes: number;
	frames: number;
}

/**
 * A controller with a view that draws nothing and says what it was given:
 * each lighting, each quality's SSR (null where the level draws none), and
 * how many frames were asked of it.
 */
function controller(backend: "WebGPU" | "WebGL2", level: number) {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("cancelAnimationFrame", () => undefined);
	vi.stubGlobal("devicePixelRatio", 1);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	// No material textures here: each is asked for and not had, as offline.
	vi.stubGlobal("fetch", async () => {
		throw new Error("offline");
	});
	const given: Given = { lighting: [], levels: [], scenes: 0, frames: 0 };
	const own: Record<string, unknown> = {
		backend,
		antialias: "off",
		setAntialias(mode: string) {
			own.antialias = mode;
			return true;
		},
		deviceFacts: () => ({ gpu: "stand-in", timers: false }),
		finished: async () => undefined,
		settled: async () => undefined,
		pipelinesReady: async () => undefined,
		gone: async () => undefined,
		stats: () => ({ draws: 3, instances: 40, triangles: 480, particles: 0, beams: 0, cpu: 0.2 }),
		redraws: () => ({ glowSources: 0, placesHeld: 0, probeFaces: 0, nearMaps: 0, sunMaps: 0 }),
		gpuErrors: () => [],
		setProbe: () => false,
		lightGridFilling: () => false,
		setLookLayers: () => false,
		setLighting: (lighting: LightingParams) => given.lighting.push(lighting),
		setQuality: (q: { ssr: unknown; sketchbook: boolean }) =>
			given.levels.push(q.ssr && q.sketchbook ? 19 : null),
		setScene: () => {
			given.scenes++;
		},
		draw: () => {
			given.frames++;
		},
	};
	// Everything else the controller asks of a view is taken and nothing done.
	const view = new Proxy(own, {
		get: (target, name) =>
			typeof name === "string" && name in target ? target[name] : () => undefined,
		has: () => true,
	});
	const c = new ViewportController(() => undefined);
	const inside = c as unknown as {
		view: unknown;
		state: { quality: { level: number; auto: boolean } };
		assetsAsked: Promise<void>;
	};
	inside.view = view;
	inside.state = { ...inside.state, quality: { level, auto: false } };
	return { c, given, inside };
}

/** A Current settings run of `stations` and the effects' own. */
function run(
	c: ViewportController,
	stations: readonly Station[],
	effects: readonly Station[] | null = EFFECT_STATIONS,
	kind: "current" | "sweep" | "pixels" | "smooth" = "current",
) {
	return c.runBenchmark({
		stations,
		...(effects ? { effects: { version: EFFECT_STATIONS_VERSION, stations: effects } } : {}),
		kind,
		measure: "busy",
		benchmark: BENCHMARK_VERSION,
		seed: BENCHMARK_SEED,
		onProgress: () => undefined,
		cancelled: () => false,
	});
}

/** The effects' stations with their first two variants each: a run of them is seconds shorter. */
const SHORT: readonly Station[] = EFFECT_STATIONS.map((s) => ({
	...s,
	variants: s.variants.slice(0, 2),
}));

/** A result with what differs from run to run taken out: the times, and the date. */
const steady = (result: BenchmarkResult | null) =>
	JSON.parse(
		JSON.stringify(result, (key, value) =>
			key === "date" || typeof value === "number" ? 0 : value,
		),
	);

describe("a benchmark's run with the effects' stations", () => {
	const storage = (stored: unknown) =>
		vi.stubGlobal("localStorage", {
			getItem: () => JSON.stringify(stored),
			setItem: () => undefined,
			removeItem: () => undefined,
		});
	beforeEach(() => {
		channel.canary = true;
		storage({});
	});
	afterEach(() => vi.unstubAllGlobals());

	it("measures each variant with the effect in the view's lighting, and the first without", async () => {
		const { c, given } = controller("WebGPU", 21);
		const result = await run(c, [], SHORT);
		const effects = result?.effects;
		expect(effects?.version).toBe(EFFECT_STATIONS_VERSION);
		expect(effects?.level).toBe(21);
		expect(effects?.label).toBe("Level 21");
		expect(effects?.notDrawn).toEqual([]);
		expect(effects?.stations.map((s) => [s.n, s.id, s.variant])).toEqual([
			[18, "ssr", WITHOUT_EFFECT],
			[18, "ssr", "SSREffect"],
			[19, "sketchbook", WITHOUT_EFFECT],
			[19, "sketchbook", "SketchbookEffect"],
		]);
		// A place a variant, and what the view was given of each, in their order.
		expect(given.scenes).toBe(4);
		expect(given.lighting.map((l) => [!!l.post.ssr, !!l.post.sketchbook])).toEqual([
			[false, false],
			[true, false],
			[false, false],
			[false, true],
		]);
		// Measured as any station is: still frames, an orbit, and what was drawn.
		for (const row of effects?.stations ?? []) {
			expect(row.still.median).toBeGreaterThan(0);
			expect(row.moving.map((m) => m.label)).toEqual(["Orbit drag"]);
			expect(row.counts.instances).toBe(40);
		}
		// Not among the levels' stations, so not in the score.
		expect(result?.levels).toEqual([expect.objectContaining({ stations: [] })]);
		expect(c.getState().quality.level).toBe(21);
		expect(c.getState().profiling).toBeNull();
	}, 60_000);

	it("goes up to Level 19 from a level below, for the place without the effect too, and comes back", async () => {
		const { c, given } = controller("WebGPU", 13);
		const before = c.getState().render;
		const result = await run(c, [], SHORT.slice(0, 1));
		expect(result?.effects?.level).toBe(19);
		expect(result?.effects?.label).toBe("Level 19 (the run's is Level 13)");
		expect(result?.effects?.stations.map((s) => s.variant)).toEqual([WITHOUT_EFFECT, "SSREffect"]);
		// The level the view was given: 19 for the stations, then the run's own again.
		expect(given.levels).toEqual([19, null]);
		expect(given.lighting.slice(0, 2).map((l) => !!l.post.ssr)).toEqual([false, true]);
		expect(c.getState().quality.level).toBe(13);
		expect(c.getState().render.features).toEqual(before.features);
		// The run's own level is the one its levels say.
		expect(result?.levels[0].level).toBe(13);
	}, 60_000);

	it("draws nothing for a station whose effect is not drawn there, and says why", async () => {
		const none = [
			{ n: 18, id: "ssr", name: "SSR" },
			{ n: 19, id: "sketchbook", name: "Sketchbook" },
		];
		// WebGL2 draws neither.
		const gl = controller("WebGL2", 13);
		const onGl = await run(gl.c, []);
		expect(onGl?.effects?.stations).toEqual([]);
		expect(onGl?.effects?.notDrawn).toEqual(
			none.map((s) => ({ ...s, why: "WebGL2 does not draw it" })),
		);
		// Nor is the level changed for them.
		expect(onGl?.effects?.level).toBe(13);
		expect([gl.given.scenes, gl.given.frames, gl.given.levels.length]).toEqual([0, 0, 0]);
		// A stable build, whatever is stored.
		channel.canary = false;
		storage({ roswaalObjects: true, sketchbookEffect: true });
		const stable = controller("WebGPU", 21);
		const onStable = await run(stable.c, []);
		expect(onStable?.effects?.notDrawn).toEqual(
			none.map((s) => ({ ...s, why: "a canary test, not in this build" })),
		);
		expect(stable.given.scenes).toBe(0);
		channel.canary = true;
		// Roswaal objects off: neither. The Sketchbook effect's own off: the SSR station alone.
		storage({ roswaalObjects: false });
		const off = await run(controller("WebGPU", 21).c, []);
		expect(off?.effects?.notDrawn.map((s) => s.why)).toEqual([
			"Roswaal objects is off in Settings",
			"Roswaal objects is off in Settings",
		]);
		storage({ sketchbookEffect: false });
		const half = controller("WebGPU", 21);
		const onHalf = await run(half.c, [], SHORT);
		expect(onHalf?.effects?.stations.map((s) => s.id)).toEqual(["ssr", "ssr"]);
		expect(onHalf?.effects?.notDrawn).toEqual([
			{ ...none[1], why: "Sketchbook effect is off in Settings" },
		]);
		expect(half.given.lighting.some((l) => l.post.sketchbook)).toBe(false);
	}, 60_000);

	it("leaves the benchmark's own stations as they were, and every other kind of run without them", async () => {
		const empty = STATIONS.slice(0, 1);
		const without = await run(controller("WebGL2", 13).c, empty, null);
		const withThem = await run(controller("WebGL2", 13).c, empty);
		expect(without && "effects" in without).toBe(false);
		// The same file but for the effects' section.
		const { effects, ...rest } = steady(withThem);
		expect(effects).toBeDefined();
		expect(rest).toEqual(steady(without));
		expect(withThem && runScore(withThem).waited).toBeGreaterThan(0);
		// A Smoothness run has none of them: its frames are the display's.
		const smooth = controller("WebGPU", 21);
		vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) =>
			setTimeout(() => f(performance.now()), 1),
		);
		const shown = await run(smooth.c, [], EFFECT_STATIONS, "smooth");
		expect(shown && "effects" in shown).toBe(false);
		expect(smooth.given.scenes).toBe(0);
	}, 60_000);
});

// -- a results file and its report -----------------------------------------------------

const row = (n: number, name: string, variant: string, gpuMs: number): BenchmarkStationResult => ({
	n,
	id: name.toLowerCase(),
	name,
	variant,
	still: { label: name, median: gpuMs + 2, p95: gpuMs + 2, gpuMs, cpuMs: 1 },
	gpu: [
		{ stage: "place", frames: 30, median: gpuMs - 1, p95: gpuMs },
		...(variant !== WITHOUT_EFFECT
			? [
					{
						stage: name === "SSR" ? ("ssrFrame" as const) : ("sketchbook" as const),
						frames: 30,
						median: 0.5,
						p95: 0.6,
					},
				]
			: []),
	],
	gpuTotal: { median: gpuMs, p95: gpuMs },
	moving: [],
	counts: { draws: 10, instances: 100, triangles: 1200, particles: 0, beams: 0 },
});

const EFFECTS: BenchmarkEffectsResult = {
	version: 1,
	label: "Level 19 (the run's is Level 13)",
	level: 19,
	canvas: { width: 2266, height: 1316 },
	antialias: "SMAA",
	stations: [
		row(18, "SSR", WITHOUT_EFFECT, 4),
		row(18, "SSR", "SSREffect", 5.25),
		row(18, "SSR", "Materials", 7),
	],
	notDrawn: [
		{ n: 19, id: "sketchbook", name: "Sketchbook", why: "Sketchbook effect is off in Settings" },
	],
};

const RESULT: BenchmarkResult = {
	benchmark: 5,
	seed: 1,
	kind: "current",
	measure: "busy",
	release: "1.1.0-canary.417",
	date: "2026-12-19T10:30:00.000Z",
	renderer: "WebGPU",
	gpu: "apple",
	gpuTimers: true,
	pixelRatio: 2,
	userAgent: "Test",
	levels: [
		{
			label: "Level 13 (Automatic's)",
			level: 13,
			canvas: { width: 2266, height: 1316 },
			antialias: "SMAA",
			stations: [row(1, "Empty", "", 2)],
		},
	],
};

describe("the effects' stations in a results file and its report", () => {
	it("are kept apart from the levels, every number in the file", () => {
		const read = JSON.parse(benchmarkJson({ ...RESULT, effects: EFFECTS })) as BenchmarkResult;
		expect(read.effects).toEqual(EFFECTS);
		expect(read.levels).toEqual(RESULT.levels);
		// A file from before them, and one of a run that was given none, has no such key.
		expect("effects" in JSON.parse(benchmarkJson(RESULT))).toBe(false);
	});

	it("are in neither the score nor a comparison", () => {
		const withThem = { ...RESULT, effects: EFFECTS };
		expect(runScore(withThem)).toEqual(runScore(RESULT));
		const again = { ...withThem, date: "2026-12-19T11:30:00.000Z" };
		expect(compareRuns(RESULT, again).levels.map((l) => l.stations.map((s) => s.name))).toEqual([
			["Empty"],
		]);
	});

	it("say what each variant costs over its station's place without the effect", () => {
		expect(effectCost(EFFECTS, EFFECTS.stations[0], true)).toBeNaN();
		expect(effectCost(EFFECTS, EFFECTS.stations[1], true)).toBeCloseTo(1.25, 9);
		expect(effectCost(EFFECTS, EFFECTS.stations[2], true)).toBeCloseTo(3, 9);
		// By the frame where the GPU has no timers.
		const untimed = {
			...EFFECTS,
			stations: EFFECTS.stations.map((s) => ({
				...s,
				still: { label: "", median: s.still.median * 2, p95: 0 },
			})),
		};
		expect(effectCost(untimed, untimed.stations[1], true)).toBeNaN();
		expect(effectCost(untimed, untimed.stations[1], false)).toBeCloseTo(2.5, 9);
		expect(effectsSummary({ ...RESULT, effects: EFFECTS })).toBe(
			"Roswaal's effects at Level 19 (the run's is Level 13): SSREffect +1.25 ms, Materials +3.00 ms. Sketchbook not drawn here (Sketchbook effect is off in Settings)",
		);
		expect(effectsSummary(RESULT)).toBe("");
	});

	it("are a section of their own at the report's end, with the stations not drawn and why", () => {
		const plain = benchmarkReport(RESULT);
		const text = benchmarkReport({ ...RESULT, effects: EFFECTS });
		// The report before them is as it was.
		expect(text.startsWith(plain)).toBe(true);
		const section = text.slice(plain.length);
		expect(section).toContain(
			"Roswaal's effects · Level 19 (the run's is Level 13) · 2266×1316 · SMAA · not in the score",
		);
		expect(section).toMatch(/18 SSR · Without\s+4\.00 ms\s+6\.00 ms\s+1\.00 ms\s+–\s*\n/);
		expect(section).toMatch(/18 SSR · SSREffect\s+5\.25 ms\s+7\.25 ms\s+1\.00 ms\s+–\s+\+1\.25 ms/);
		expect(section).toMatch(/18 SSR · Materials\s+7\.00 ms[^\n]*\+3\.00 ms/);
		expect(section).toContain(
			"19 Sketchbook: not drawn here (Sketchbook effect is off in Settings)",
		);
		expect(section).toMatch(/18 SSR · SSREffect\s+SSR frame 0\.50 ms · Parts 4\.25 ms/);
		expect(section).toMatch(/18 SSR · Without\s+Parts 3\.00 ms/);
		// Nothing measured: the stations and why, and no table.
		const none = benchmarkReport({
			...RESULT,
			effects: {
				...EFFECTS,
				stations: [],
				notDrawn: [
					{ n: 18, id: "ssr", name: "SSR", why: "WebGL2 does not draw it" },
					...EFFECTS.notDrawn,
				],
			},
		}).slice(plain.length);
		expect(none).toBe(
			[
				"",
				"",
				"Roswaal's effects · not in the score",
				"  18 SSR: not drawn here (WebGL2 does not draw it)",
				"  19 Sketchbook: not drawn here (Sketchbook effect is off in Settings)",
			].join("\n"),
		);
	});
});
