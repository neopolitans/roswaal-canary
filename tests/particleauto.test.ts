/**
 * Particle resolution Automatic (particleAuto.ts): half size from
 * PARTICLE_HALF_FROM screens of particles, kept until under
 * PARTICLE_HALF_UNTIL for PARTICLE_HALF_HOLD_MS; the cover worked out on the
 * CPU (particleScreenShare, EffectsSim's and RingSim's emitterCover); and
 * the setting from Settings, and from an A/B's sides, reaching the view.
 * tests/particlehalf.test.ts draws it on Dawn and counts what is drawn.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	type CoverView,
	EffectsSim,
	emitterTable,
	particleScreenShare,
} from "../src/extensions/placeEditor/app/viewport/effects.js";
import {
	PARTICLE_HALF_FROM,
	PARTICLE_HALF_HOLD_MS,
	PARTICLE_HALF_UNTIL,
	ParticleAuto,
} from "../src/extensions/placeEditor/app/viewport/particleAuto.js";
import { RingSim } from "../src/extensions/placeEditor/app/viewport/particlesGpu.js";
import type { RenderStats } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function emitter(over: Partial<SceneEmitter> & { id: number }): SceneEmitter {
	return {
		frame: { rotation: IDENTITY, position: [0, 0, 0] },
		box: [4, 4, 4],
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		rate: 30,
		lifetime: [2, 2],
		speed: [1, 2],
		spread: [180, 180],
		acceleration: [0, -2, 0],
		drag: 0.5,
		rotation: [0, 0],
		rotSpeed: [0, 0],
		size: [
			[0, 6, 1],
			[1, 10, 0],
		],
		transparency: [
			[0, 0.5, 0],
			[1, 0.8, 0],
		],
		squash: [
			[0, 0, 0],
			[1, 0, 0],
		],
		color: [
			[0, 1, 1, 1, 0],
			[1, 1, 1, 1, 0],
		],
		lightEmission: 0,
		lightInfluence: 0,
		brightness: 1,
		orientation: 0,
		zOffset: 0,
		timeScale: 1,
		flipbook: { layout: 0, columns: 1, rows: 1, mode: 0, framerate: [1, 1], startRandom: false },
		...over,
	};
}

describe("Particle resolution Automatic's choice", () => {
	it("takes half size from PARTICLE_HALF_FROM screens, at once", () => {
		const auto = new ParticleAuto();
		expect(auto.update(0, 0)).toBe(false);
		expect(auto.update(PARTICLE_HALF_FROM * 0.99, 16)).toBe(false);
		expect(auto.update(PARTICLE_HALF_FROM, 33)).toBe(true);
	});

	it("keeps it while over PARTICLE_HALF_UNTIL, and until a hold's time under", () => {
		const auto = new ParticleAuto();
		auto.update(PARTICLE_HALF_FROM * 3, 0);
		// Between the two: half size kept.
		expect(auto.update((PARTICLE_HALF_FROM + PARTICLE_HALF_UNTIL) / 2, 16)).toBe(true);
		// Under, but not for the hold's time.
		expect(auto.update(0, 100)).toBe(true);
		expect(auto.update(0, 100 + PARTICLE_HALF_HOLD_MS - 1)).toBe(true);
		// Over again: the time under starts afresh.
		expect(auto.update(PARTICLE_HALF_UNTIL, 100 + PARTICLE_HALF_HOLD_MS)).toBe(true);
		expect(auto.update(0, 200 + PARTICLE_HALF_HOLD_MS)).toBe(true);
		expect(auto.update(0, 200 + PARTICLE_HALF_HOLD_MS * 2 - 1)).toBe(true);
		expect(auto.update(0, 200 + PARTICLE_HALF_HOLD_MS * 2)).toBe(false);
		// And full size until PARTICLE_HALF_FROM again.
		expect(auto.update(PARTICLE_HALF_FROM * 0.9, 300 + PARTICLE_HALF_HOLD_MS * 2)).toBe(false);
	});

	it("does not flip frame by frame with a cover going up and down across PARTICLE_HALF_UNTIL", () => {
		const auto = new ParticleAuto();
		let flips = 0;
		let was = auto.half;
		for (let f = 0; f < 600; f++) {
			const cover =
				f < 10 ? 3 : f % 2 === 0 ? PARTICLE_HALF_UNTIL * 1.2 : PARTICLE_HALF_UNTIL * 0.8;
			const now = auto.update(cover, f * 16.7);
			if (now !== was) flips++;
			was = now;
		}
		expect(flips).toBe(1);
	});
});

describe("a particle's share of the screen", () => {
	const view: CoverView = {
		eye: [0, 0, 0],
		forward: [0, 0, -1],
		right: [1, 0, 0],
		up: [0, 1, 0],
		tanY: Math.tan(Math.PI / 6),
		aspect: 1.6,
	};
	/** One emitter of Size `size` all its life, wholly opaque unless `see` says. */
	const table = (size: number, see = 0) =>
		emitterTable([
			emitter({
				id: 1,
				size: [
					[0, size, 0],
					[1, size, 0],
				],
				transparency: [
					[0, see, 0],
					[1, see, 0],
				],
			}),
		]);
	const share = (t: Float32Array, x: number, y: number, z: number) =>
		particleScreenShare(t, 0, x, y, z, 0.5, 2, 0, 0, view);

	it("is its square's share of the view at its depth, clipped to the view", () => {
		// Half the view's height at 10 studs: Size is the half width, as Studio draws it.
		const high = 10 * view.tanY;
		// As tall as the view at 10 studs, centred: the whole of its height, 1/aspect of its width.
		expect(share(table(high), 0, 0, -10)).toBeCloseTo(1 / view.aspect, 6);
		// A tenth as tall: a hundredth over the aspect.
		expect(share(table(high * 0.1), 0, 0, -10)).toBeCloseTo(0.01 / view.aspect, 6);
		// Half off the top edge: half of it.
		expect(share(table(high * 0.1), 0, high, -10)).toBeCloseTo(0.005 / view.aspect, 6);
		// Larger than the view: all of it, no more.
		expect(share(table(1000), 0, 0, -1)).toBe(1);
	});

	it("is none behind the camera, beside the view, or where it is not drawn", () => {
		expect(share(table(4), 0, 0, 10)).toBe(0);
		expect(share(table(4), 0, 0, 0)).toBe(0);
		expect(share(table(4), 100, 0, -10)).toBe(0);
		expect(share(table(4, 1), 0, 0, -10)).toBe(0);
		expect(share(table(0), 0, 0, -10)).toBe(0);
	});
});

describe("an emitter's cover, estimated", () => {
	/** Two sims of the same emitters, stepped alike from `from`, then each frame's cover. */
	function covers(eye: number[], at: number[]) {
		const emitters = [
			emitter({ id: 1 }),
			emitter({ id: 2, frame: { rotation: IDENTITY, position: [8, 2, -6] } }),
		];
		const out: { cpu: number; gpu: number }[] = [];
		const cpu = new EffectsSim({ beams: [], emitters });
		const gpu = new RingSim({ beams: [], emitters });
		const view = { eye, at, aspect: 1.6, fov: Math.PI / 3, cover: true };
		const show = { beams: false, particles: true };
		for (let f = 0; f <= 120; f++) {
			const a = cpu.frame(view, f / 30, show, () => true);
			const b = gpu.frame(view, f / 30, show, () => true);
			if (f >= 60 && f % 10 === 0) out.push({ cpu: a.cover, gpu: b.cover });
		}
		return out;
	}

	it("is the same, near enough, whether the particles are kept on the CPU or the GPU", () => {
		for (const [eye, at] of [
			[
				[0, 1, 3],
				[0, 1, -10],
			],
			[
				[0, 5, 40],
				[0, 0, 0],
			],
		]) {
			for (const { cpu, gpu } of covers(eye, at)) {
				expect(cpu).toBeGreaterThan(0.05);
				// Sampled from the same particles, moved by steps on one and in closed form on the other.
				expect(gpu / cpu).toBeGreaterThan(0.8);
				expect(gpu / cpu).toBeLessThan(1.25);
			}
		}
	});

	it("is more inside the cloud than from afar, and nothing unless asked", () => {
		const inside = covers([0, 1, 3], [0, 1, -10]);
		const far = covers([0, 5, 40], [0, 0, 0]);
		expect(inside[0].cpu).toBeGreaterThan(far[0].cpu * 5);
		const sim = new EffectsSim({ beams: [], emitters: [emitter({ id: 1 })] });
		const view = { eye: [0, 1, 3], at: [0, 1, -10], aspect: 1.6, fov: Math.PI / 3 };
		let cover = -1;
		for (let f = 0; f < 60; f++)
			cover = sim.frame(view, f / 30, { beams: false, particles: true }, () => true).cover;
		expect(cover).toBe(0);
	});
});

/** The renderer, recording what it is asked: as motionscale.test.ts's, ready at once. */
function fakeView(calls: [string, unknown[]][]) {
	const stats: RenderStats = {
		draws: 10,
		instances: 20,
		triangles: 300,
		beams: 0,
		particles: 0,
		cpu: 1.5,
		gpu: { shadows: 1, scene: 2, post: 3 },
	};
	const own: Record<string, unknown> = {
		backend: "WebGPU",
		antialias: "fxaa",
		stats: () => stats,
		deviceFacts: () => ({ gpu: "test", timers: true, samples: 1 }),
		redraws: () => ({ probeFaces: 0, nearMaps: 0, sunMaps: 0 }),
		stageTimes: () => null,
		pipelinesBuilding: () => 0,
		pipelinesReady: () => Promise.resolve(),
		lightGridFilling: () => false,
		nearRefillsBegun: () => 0,
		upscaleReady: () => true,
		setAntialias: () => true,
		finished: () => Promise.resolve(),
		settled: () => Promise.resolve(),
	};
	return new Proxy(own, {
		get(target, key) {
			if (typeof key !== "string") return undefined;
			const value = target[key];
			if (typeof value !== "function") {
				if (value !== undefined) return value;
				return (...args: unknown[]) => {
					calls.push([key, args]);
				};
			}
			return (...args: unknown[]) => {
				calls.push([key, args]);
				return (value as (...a: unknown[]) => unknown)(...args);
			};
		},
	});
}

describe("Particle resolution reaching the view", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function controller() {
		vi.stubGlobal("devicePixelRatio", 1);
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("matchMedia", () => ({ matches: false }));
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		const calls: [string, unknown[]][] = [];
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as {
			view: unknown;
			auto: unknown;
			options: Record<string, unknown>;
			qualitySetting: unknown;
			canvas: { width: number; height: number; clientWidth: number; clientHeight: number };
			els: { holder: { clientWidth: number; clientHeight: number } };
			fit(): void;
			abApply(side: unknown): Promise<void>;
			state: { abMark: unknown };
		};
		inside.view = fakeView(calls);
		inside.auto = null;
		inside.canvas = { width: 0, height: 0, clientWidth: 800, clientHeight: 500 };
		inside.els = { holder: { clientWidth: 800, clientHeight: 500 } };
		inside.fit();
		const set = (particleResolution: string) =>
			c.setOptions({
				...inside.options,
				quality: inside.qualitySetting,
				particleResolution,
			} as Parameters<ViewportController["setOptions"]>[0]);
		/** What the view was last told: Half, Automatic. */
		const told = () => {
			const last = (name: string) => calls.filter(([n]) => n === name).at(-1)?.[1][0];
			return { half: last("setParticleHalf"), auto: last("setParticleAuto") };
		};
		return { c, inside, calls, set, told };
	}

	it("is Half, Automatic or Full as Settings say", () => {
		const { set, told } = controller();
		set("half");
		expect(told()).toEqual({ half: true, auto: false });
		set("auto");
		expect(told()).toEqual({ half: false, auto: true });
		set("full");
		expect(told()).toEqual({ half: false, auto: false });
	});

	it("is each side's in an A/B: A at Full, B at Automatic", async () => {
		const { c, inside, set, told } = controller();
		set("full");
		c.markAb();
		const a = inside.state.abMark;
		set("auto");
		expect(c.getState().abChanges).toEqual(["Particle resolution: full → Automatic"]);
		await inside.abApply(a);
		expect(told()).toEqual({ half: false, auto: false });
		await inside.abApply({
			...(a as object),
			options: { ...inside.options, particleResolution: "auto" },
		});
		expect(told()).toEqual({ half: false, auto: true });
	}, 30_000);
});
