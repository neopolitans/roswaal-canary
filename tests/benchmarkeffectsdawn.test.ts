/**
 * The benchmark's stations for Roswaal's own effects, drawn on Dawn through
 * the controller's own run (runBenchmark), as a device's run draws them:
 * every variant of both stations with a WebGPU view, at Level 19.
 *
 * - Each variant is measured and none refused: no GPU error in the run.
 * - The effect is drawn in every variant but its station's first: the view
 *   asks for it in those frames alone, its stage has a time where the GPU
 *   has timers, and the frame is another picture than the place without it.
 * - The run is a results file as any is, the effects in their own section.
 *
 * Without an adapter these are skipped. tests/benchmarkeffects.test.ts has
 * what needs no GPU.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** A canary build for these: the effects are its tests, and the suite runs as stable. */
vi.mock("../src/app/channel.js", () => ({ IS_CANARY: true, CHANNEL: "canary" }));

import {
	type BenchmarkResult,
	benchmarkJson,
	benchmarkReport,
	effectCost,
} from "../src/extensions/placeEditor/app/benchmark/result.js";
import {
	BENCHMARK_SEED,
	BENCHMARK_VERSION,
	EFFECT_STATIONS,
	EFFECT_STATIONS_VERSION,
	WITHOUT_EFFECT,
} from "../src/extensions/placeEditor/app/benchmark/stations.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import type { PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const WIDTH = 640;
const HEIGHT = 400;
const LEVEL = 19;

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		const gpu = await dawnGpu(create, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter ? { gpu, globals } : null;
	} catch {
		return null;
	}
}
const found = await dawn();

/** The page's canvas as the view uses it: see webgpushaders.test.ts's standInCanvas. */
function standInCanvas() {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	const canvas = {
		width: WIDTH,
		height: HEIGHT,
		clientWidth: WIDTH,
		clientHeight: HEIGHT,
		getContext: () => context,
	};
	const context = {
		canvas,
		configure(desc: GPUCanvasConfiguration) {
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			if (!texture)
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | 0x01,
				});
			return texture;
		},
	};
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
}

/** The canvas's pixels read back, rows packed, in the canvas's own byte order. */
async function pixels(shown: { device: GPUDevice; texture: GPUTexture }): Promise<Uint8Array> {
	const { device, texture } = shown;
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	return out;
}

/** How far two frames are apart: the mean difference a byte, of 255. */
function apart(a: Uint8Array, b: Uint8Array): number {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
	return sum / a.length;
}

type Inner = {
	ssrWanted(): boolean;
	sketchWanted(postOn: boolean): boolean;
	sketchReady(): unknown;
};

describe.skipIf(!found)("the effects' stations in a benchmark's run, on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		for (const key of [
			"navigator",
			"matchMedia",
			"devicePixelRatio",
			"document",
			"requestAnimationFrame",
			"cancelAnimationFrame",
			"fetch",
		])
			kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
		const set = (key: string, value: unknown) =>
			Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
		set("navigator", { gpu: found.gpu, userAgent: "node" });
		set("matchMedia", () => ({
			matches: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
		}));
		set("devicePixelRatio", 1);
		set("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		set("requestAnimationFrame", () => 0);
		set("cancelAnimationFrame", () => undefined);
		// No material textures here: each is asked for and not had, and a material is drawn in its own pattern.
		set("fetch", async () => {
			throw new Error("offline");
		});
	});
	afterAll(() => {
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	it("measures every variant, the effect drawn in all but each station's first", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(LEVEL);
		const features = onThisDevice(q.features);
		const first = (await EFFECT_STATIONS[0].variants[0].place()) as PlaceScene;
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, first);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(first);

		// The controller over that view, at the level the view was made for.
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as {
			view: unknown;
			state: { quality: { level: number; auto: boolean }; render: typeof DEFAULT_RENDER };
		};
		inside.view = view;
		inside.state = {
			...inside.state,
			quality: { level: LEVEL, auto: false },
			render: { ...inside.state.render, features },
		};

		// What the view asked for in each frame drawn, by the variant being measured.
		const inner = view as unknown as Inner;
		let variant = "";
		const asked = new Map<string, { frames: number; ssr: number; sketchbook: number }>();
		const draw = view.draw.bind(view);
		view.draw = (...args: Parameters<WebGpuView["draw"]>) => {
			draw(...args);
			const tally = asked.get(variant) ?? { frames: 0, ssr: 0, sketchbook: 0 };
			tally.frames++;
			if (inner.ssrWanted()) tally.ssr++;
			if (inner.sketchWanted(true) && inner.sketchReady()) tally.sketchbook++;
			asked.set(variant, tally);
		};
		let measuring = "";
		const result = (await c.runBenchmark({
			stations: [],
			effects: { version: EFFECT_STATIONS_VERSION, stations: EFFECT_STATIONS },
			kind: "current",
			measure: "busy",
			benchmark: BENCHMARK_VERSION,
			seed: BENCHMARK_SEED,
			onProgress: (p) => {
				// From its still frames on: before them its passes may be building yet.
				if (p.phase === "Building") measuring = "";
				if (p.phase === "Still") measuring = p.station;
				variant = measuring;
			},
			cancelled: () => false,
		})) as BenchmarkResult;

		expect(result.gpuErrors).toBeUndefined();
		expect(result.renderer).toBe("WebGPU");
		const effects = result.effects;
		expect(effects?.level).toBe(LEVEL);
		expect(effects?.notDrawn).toEqual([]);
		expect(effects?.stations.map((s) => `${s.n} ${s.name} · ${s.variant}`)).toEqual(
			EFFECT_STATIONS.flatMap((s) => s.variants.map((v) => `${s.n} ${s.name} · ${v.label}`)),
		);
		for (const row of effects?.stations ?? []) {
			const name = `${row.n} ${row.name} · ${row.variant}`;
			const tally = asked.get(name);
			const without = row.variant === WITHOUT_EFFECT;
			// Still frames, the stages' and an orbit's.
			expect(tally?.frames, name).toBeGreaterThan(60);
			expect(row.still.median, name).toBeGreaterThan(0);
			expect(row.moving[0]?.frames, name).toBeGreaterThan(0);
			expect(row.counts.instances, name).toBeGreaterThan(40);
			// The effect asked for in every frame measured, or in none.
			expect(tally?.ssr, name).toBe(row.id === "ssr" && !without ? tally?.frames : 0);
			expect(tally?.sketchbook, name).toBe(row.id === "sketchbook" && !without ? tally?.frames : 0);
			// Its stage timed, where the GPU has timers: an SSREffect's kept frame, or the page.
			if (result.gpuTimers) {
				expect(row.still.gpuMs, name).toBeGreaterThan(0);
				const stage = row.gpu.find(
					(r) => r.stage === (row.id === "ssr" ? "ssrFrame" : "sketchbook"),
				);
				if (without) expect(stage, name).toBeUndefined();
				// A pass this small can time at zero, as timestamps are coarser than it: present is the point.
				else expect(stage?.median, name).toBeGreaterThanOrEqual(0);
				if (effects) expect(Number.isFinite(effectCost(effects, row, true)), name).toBe(!without);
			}
		}

		// The run as a file, and as a report.
		const read = JSON.parse(benchmarkJson(result)) as BenchmarkResult;
		expect(read.effects?.version).toBe(EFFECT_STATIONS_VERSION);
		expect(read.effects?.stations).toHaveLength(7);
		expect(read.levels).toEqual([expect.objectContaining({ level: LEVEL, stations: [] })]);
		const report = benchmarkReport(result);
		expect(report).toContain(`Roswaal's effects · Level ${LEVEL}`);
		expect(report).toMatch(/18 SSR · Materials/);
		expect(report).toMatch(/19 Sketchbook · Lines only/);
		expect(report).not.toContain("not drawn here");

		// And the picture: each station's place with the effect is another frame than without.
		for (const station of EFFECT_STATIONS) {
			const camera: Camera = {
				eye: station.pose.eye,
				at: station.pose.at,
				near: 0.5,
				far: 40000,
				fovY: (70 * Math.PI) / 180,
			};
			const frames: Uint8Array[] = [];
			for (const each of station.variants.slice(0, 2)) {
				const place = await each.place();
				view.setScene(place as PlaceScene);
				view.setLighting(litFor(place.lighting, features, true, true));
				for (let i = 0; i < 40; i++) {
					draw(camera);
					await view.settled();
				}
				await view.pipelinesReady();
				for (let i = 0; i < 20; i++) {
					draw(camera);
					await view.settled();
				}
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				frames.push(await pixels(shown));
			}
			expect(apart(frames[0], frames[1]), station.name).toBeGreaterThan(
				station.id === "ssr" ? 0.05 : 2,
			);
		}
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
		await view.gone();
	}, 600_000);
});
