/**
 * A refill of the near sky maps runs over many frames. A resource it reads
 * remade meanwhile -- the materials' array as the next place's materials
 * arrive, the lights, the sky's faces, the sun's image -- must not be read
 * destroyed: the frame would be refused (Safari: "Invalid CommandEncoder",
 * at the benchmark's first switch to a place with materials, Dec 2026).
 * From the review of the drag and scene work.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 320;
const HEIGHT = 200;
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
			if (!texture || texture.width !== canvas.width || texture.height !== canvas.height) {
				texture?.destroy();
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | 0x01,
				});
			}
			return texture;
		},
	};
	return { canvas };
}

function m103() {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	return { scene: buildPlaceScene(workspace, (i) => index.get(i)), lighting: readLighting(doc) };
}

type Inner = {
	nearFill: { step: number; bind: GPUBindGroup; again: boolean } | null;
	nearCentre: number[] | null;
	building: Set<string>;
	bind: GPUBindGroup;
	seenErrors: string[];
};

describe.skipIf(!found)("REVIEW: a near fill under way across a resource swap", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		for (const key of ["navigator", "matchMedia", "devicePixelRatio"])
			kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, "navigator", {
			configurable: true,
			value: { gpu: found.gpu, userAgent: "node" },
		});
		Object.defineProperty(globalThis, "matchMedia", {
			configurable: true,
			value: () => ({
				matches: false,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
			}),
		});
		Object.defineProperty(globalThis, "devicePixelRatio", { configurable: true, value: 1 });
	});
	afterAll(() => {
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	for (const swap of [
		"none",
		"looks",
		"scene-only",
		"scene+looks",
		"lights",
		"sunImage",
		"sky",
		"shadowMap",
		"edit-then-lights",
	] as const)
		it(`reads nothing destroyed when it is remade during a refill: ${swap}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const { scene, lighting } = m103();
			const top = qualityLevel(TOP_LEVEL);
			const features = onThisDevice(top.features);
			const view = new WebGpuView("off");
			const { canvas } = standInCanvas();
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(lighting, features));
			view.setScene(scene);
			const inner = view as unknown as Inner;
			let camera: Camera = { eye: [120, 60, 120], at: [0, 10, 0], near: 0.5, far: 5000 };
			const frame = async () => {
				view.draw(camera);
				await view.settled();
			};
			for (let i = 0; i < 300 && inner.building.size > 0; i++) await frame();
			for (let i = 0; i < 60; i++) await frame();
			expect(view.gpuErrors()).toEqual([]);
			const log: string[] = [];
			log.push(
				`settled: nearFill=${inner.nearFill ? inner.nearFill.step : "none"} nearCentre=${!!inner.nearCentre}`,
			);
			// The camera moves on, as an orbit does: a near fill begins, spread over frames.
			let started = -1;
			for (let i = 0; i < 400 && started < 0; i++) {
				camera = {
					...camera,
					eye: [120 + i * 6, 60, 120 + i * 3],
					at: [i * 6, 10, i * 3],
				};
				await frame();
				if (inner.nearFill) started = i;
			}
			log.push(`fill began after ${started} moving frames, at step ${inner.nearFill?.step}`);
			expect(inner.nearFill).not.toBeNull();
			expect(view.gpuErrors()).toEqual([]);
			const stale = inner.nearFill?.bind;
			// The place is another, as a benchmark's next station or an edit: its
			// materials' array is made again (setLookLayers), the scene given whole.
			const next: PlaceScene = { ...scene };
			if (swap === "scene-only" || swap === "scene+looks") view.setScene(next);
			const lightsOf = (n: number) => {
				// One PointLight's numbers, as the place has them, n times over, each a little along.
				const one = (scene.lights ?? []).slice();
				const out: number[] = [];
				for (let i = 0; i < n; i++) out.push(...one.map((v, k) => (k === 0 ? v + i : v)));
				return out;
			};
			if (swap === "lights") {
				log.push(`the place's lights: ${(scene.lights ?? []).length} numbers`);
				view.setScene({ ...scene, lights: lightsOf(3) });
			}
			if (swap === "edit-then-lights") {
				// An edit to a part (the fill goes on, to be drawn again), then, frames later, one to a light.
				view.setScene({ ...scene });
				for (let i = 0; i < 3; i++) await frame();
				log.push(
					`three frames after the first edit: fill ${inner.nearFill ? `at step ${inner.nearFill.step}` : "none"}`,
				);
				view.setScene({ ...scene, lights: lightsOf(2) });
			}
			if (swap === "sunImage") view.setSunImage(null);
			if (swap === "sky") view.setSky(null);
			if (swap === "shadowMap") view.setShadowMap(1024);
			if (swap === "looks" || swap === "scene+looks") {
				const grew = view.setLookLayers([...Array(40).keys()]);
				log.push(`setLookLayers remade the array: ${grew}`);
			}
			log.push(
				`after the swap: fill ${inner.nearFill ? `under way at step ${inner.nearFill.step}, same bind group ${inner.nearFill.bind === stale}` : "dropped"}`,
			);
			let through = -1;
			for (let i = 0; i < 200; i++) {
				await frame();
				if (through < 0 && (!inner.nearFill || inner.nearFill.bind !== stale)) through = i;
			}
			await view.gone();
			log.push(`the fill that was under way ended ${through} frames later`);
			log.push(`gpuErrors: ${JSON.stringify(view.gpuErrors())}`);
			view.destroy();
			expect(view.gpuErrors(), log.join("\n")).toEqual([]);
		}, 240_000);
});
