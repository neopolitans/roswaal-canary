/**
 * The test switch that leaves out parts under a pixel (smallParts.ts), on
 * Dawn. A field of small parts far off, turned on and off in one view: fewer
 * parts drawn, the picture the same to a small mean difference in luminance, a
 * part left out still picked, and with it off again the frame as it was.
 * Without an adapter the test is skipped.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	type FeatureKey,
	litFor,
	onThisDevice,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const [WIDTH, HEIGHT] = [480, 320];
const CAMERA: Camera = { eye: [0, 60, 500], at: [0, 0, 0], near: 0.5, far: 5000 };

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

/** The page's canvas as the view uses it, its texture kept to read back. */
function standInCanvas() {
	let texture: GPUTexture | null = null;
	let desc: GPUCanvasConfiguration | null = null;
	const context = {
		canvas: null as unknown,
		configure(now: GPUCanvasConfiguration) {
			desc = now;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!desc) throw new Error("not configured");
			texture ??= desc.device.createTexture({
				size: [WIDTH, HEIGHT],
				format: desc.format,
				usage: (desc.usage ?? 0x10) | 0x01,
			});
			return texture;
		},
	};
	const canvas = {
		width: WIDTH,
		height: HEIGHT,
		clientWidth: WIDTH,
		clientHeight: HEIGHT,
		getContext: () => context,
	};
	context.canvas = canvas;
	/** Each pixel's luminance, 0 to 1. */
	const luminance = async () => {
		if (!desc || !texture) throw new Error("nothing drawn");
		const { device } = desc;
		const row = Math.ceil((WIDTH * 4) / 256) * 256;
		const buffer = device.createBuffer({ size: row * HEIGHT, usage: 0x08 | 0x01 });
		const encoder = device.createCommandEncoder();
		encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [WIDTH, HEIGHT]);
		device.queue.submit([encoder.finish()]);
		await buffer.mapAsync(0x01);
		const bytes = new Uint8Array(buffer.getMappedRange());
		const [r, b] = desc.format.startsWith("bgra") ? [2, 0] : [0, 2];
		const out = new Float32Array(WIDTH * HEIGHT);
		for (let i = 0; i < out.length; i++) {
			const at = Math.floor(i / WIDTH) * row + (i % WIDTH) * 4;
			out[i] = (0.2126 * bytes[at + r] + 0.7152 * bytes[at + 1] + 0.0722 * bytes[at + b]) / 255;
		}
		buffer.unmap();
		buffer.destroy();
		return out;
	};
	return { canvas, luminance };
}

const apart = (a: Float32Array, b: Float32Array) =>
	a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

/** A floor, 30 x 30 cylinders a tenth of a stud across on it, and nine columns and balls among them. */
function place(): PlaceScene {
	const look = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const set = (parts: { size: number[]; at: number[]; colour: number }[], id: number) => {
		const data = new Float32Array(parts.length * SCENE_STRIDE);
		const words = new Uint32Array(data.buffer);
		parts.forEach(({ size, at, colour }, i) => {
			const o = i * SCENE_STRIDE;
			data[o] = size[0];
			data[o + 4] = size[1];
			data[o + 8] = size[2];
			data.set(at, o + 9);
			words[o + 12] = colour;
			words[o + 13] = id + i;
			words[o + 14] = look;
		});
		return { data, count: parts.length };
	};
	const grid = (n: number, step: number) =>
		Array.from({ length: n * n }, (_, i) => [
			((i % n) - (n - 1) / 2) * step,
			(Math.floor(i / n) - (n - 1) / 2) * step,
		]);
	const scene = buildPlaceScene(undefined, () => undefined);
	return {
		...scene,
		kinds: {
			...scene.kinds,
			block: set([{ size: [400, 2, 400], at: [0, -1, 0], colour: 0xff808080 }], 1),
			cylinder: set(
				[
					...grid(30, 9).map(([x, z]) => ({
						size: [0.1, 0.1, 0.1],
						at: [x, 0.05, z],
						colour: 0xff2020c0,
					})),
					...grid(3, 80).map(([x, z]) => ({
						size: [30, 6, 6],
						at: [x, 3, z],
						colour: 0xffc08020,
					})),
				],
				1000,
			),
			ball: set(
				grid(3, 70).map(([x, z]) => ({ size: [9, 9, 9], at: [x, 14, z], colour: 0xff30b040 })),
				3000,
			),
		},
	};
}

describe.skipIf(!found)("what is small on the screen, on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		const stand: Record<string, unknown> = {
			navigator: { gpu: found.gpu, userAgent: "node" },
			matchMedia: () => ({
				matches: false,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
			}),
			devicePixelRatio: 1,
		};
		for (const [key, value] of Object.entries(stand)) {
			kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
			Object.defineProperty(globalThis, key, { configurable: true, value });
		}
	});
	afterAll(() => {
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	it("is left out, the picture as it was, and picked all the same", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const scene = place();
		const q = qualityLevel(21);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		const lighting = readLighting({
			format: "binary",
			roots: [],
			instances: [],
			undecoded: new Map(),
		});
		const inner = view as unknown as { building: Set<string> };
		const drawn = async (...on: FeatureKey[]) => {
			const features = {
				...onThisDevice(q.features),
				...Object.fromEntries(on.map((k) => [k, true])),
			};
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(lighting, features, true));
			const frame = async () => {
				view.draw(CAMERA);
				await view.settled();
			};
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
			await view.pipelinesReady();
			for (let i = 0; i < 40; i++) await frame();
			const { instances, triangles } = view.stats();
			return { instances, triangles, picture: await stand.luminance() };
		};
		view.setScene(scene);
		const as = await drawn();
		expect(as.instances).toBe(919);
		// The place is in the picture: the floor against the sky, at the least.
		const [low, high] = as.picture.reduce(([l, h], v) => [Math.min(l, v), Math.max(h, v)], [1, 0]);
		expect(high - low).toBeGreaterThan(0.1);

		const small = await drawn("smallPartsTest");
		expect(small.instances).toBe(19);
		expect(apart(as.picture, small.picture)).toBeLessThan(0.002);
		// A part left out is there still: straight down onto one of them.
		const over: Camera = { ...CAMERA, eye: [4.5, 3, 4.6], at: [4.5, 0, 4.5], near: 0.05 };
		expect(await view.pick(over, WIDTH / 2, HEIGHT / 2)).toBe(1000 + 15 * 30 + 15);

		const off = await drawn();
		expect([off.instances, off.triangles]).toEqual([as.instances, as.triangles]);
		expect(apart(as.picture, off.picture)).toBeLessThan(0.0002);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 60_000);
});
