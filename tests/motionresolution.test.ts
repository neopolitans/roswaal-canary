/**
 * Lower resolution while moving, on Dawn as in webgpushaders.test.ts: what a
 * moving frame encodes and holds with the setting off, on at full size, on
 * and drawn smaller, and back at full size after a drop. On at full size,
 * and back after a drop, the frame is the setting off's pass for pass (its
 * targets, draws, load and store ops, and copies) and holds the same
 * targets: canary.272-309 kept the smaller size's targets as well once back
 * up, about 63 MiB more at an iPad Pro's Native (111 with TAA) on every
 * full-size frame after the first fast move, the one thing the setting
 * changed about a frame it did not lower. Drawn smaller, every pass is as
 * at full size at half the pixels, and the one pass more is the stretch
 * into the canvas. Without an adapter the tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { MOTION_SCALE } from "../src/extensions/placeEditor/app/viewport/motionScale.js";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { type LightingParams, readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	LIGHT_POINT,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 640;
const HEIGHT = 400;
const LOW = { width: Math.round(WIDTH * MOTION_SCALE), height: Math.round(HEIGHT * MOTION_SCALE) };
/** The place's depth, as its label files it (memoryLabel): the place's own passes draw against it. */
const PLACE_DEPTH = "frame: the place's depth";
const CANVAS = "the canvas";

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
	let usage: GPUTextureUsageFlags = GPUTextureUsage.RENDER_ATTACHMENT;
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
			if (types.isProxy(desc.device)) throw new TypeError("configure takes the GPUDevice itself");
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? GPUTextureUsage.RENDER_ATTACHMENT;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			texture ??= device.createTexture({
				size: [canvas.width, canvas.height],
				format,
				usage: usage | GPUTextureUsage.COPY_SRC,
				label: CANVAS,
			});
			return texture;
		},
	};
	return { canvas };
}

/** A floor, two blocks, a Neon block and a PointLight, with M103's lighting: the moving glow's passes. */
function testPlace(): { place: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const lighting = readLighting(doc);
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const neon = MATERIALS.findIndex((m) => m.name === "Neon");
	const blocks: [number[], number[], number, number, number][] = [
		[[200, 2, 200], [0, -1, 0], 1, plastic, 0xffa5a2a3],
		[[10, 10, 10], [-9, 5, 0], 2, plastic, 0xffa5a2a3],
		[[10, 10, 10], [9, 5, 0], 3, plastic, 0xff3080e0],
		[[4, 4, 4], [0, 2, 9], 4, neon, 0xffffff00],
	];
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach(([size, at, id, look, colour], k) => {
		const row = template.slice();
		const words = new Uint32Array(row.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = look;
		row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		row.set(at, 9);
		data.set(row, k * SCENE_STRIDE);
	});
	const light = new Array(LIGHT_STRIDE).fill(0);
	light.splice(0, 8, 0, 14, 6, 40, 2, 1.6, 1.2, LIGHT_POINT);
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const place: PlaceScene = {
		...scene,
		kinds: { ...empty, block: { data, count: blocks.length } },
		translucent: empty,
		lights: light,
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
	return { place, lighting };
}

/** A render pass as encoded: its targets (label and size) and how many draws it made. */
interface PassRecord {
	colour: { label: string; width: number; height: number }[];
	depth: { label: string; width: number; height: number } | null;
	/** Each attachment's load and store, colour then depth: what a tile GPU pays for per pass. */
	ops: string[];
	draws: number;
}
/** One frame's work as encoded: its passes, compute passes, copies and the GPU objects it made, in order. */
type FrameRecord = (PassRecord | string)[];

/** The frame being recorded, while one is. */
let recording: FrameRecord | null = null;
/** Each texture view's texture, to name a pass's targets. */
const viewTextures = new WeakMap<object, GPUTexture>();
const target = (view: unknown) => {
	const t = viewTextures.get(view as object);
	return { label: t?.label ?? "", width: t?.width ?? 0, height: t?.height ?? 0 };
};

type Methods = Record<string, (...args: unknown[]) => unknown>;
/** The prototypes' methods as Dawn had them, put back after. */
const originals: [Methods, string, (...args: unknown[]) => unknown][] = [];
function wrap(
	proto: Methods,
	name: string,
	make: (was: (...a: unknown[]) => unknown) => (...a: unknown[]) => unknown,
) {
	const was = proto[name];
	originals.push([proto, name, was]);
	proto[name] = make(was);
}

/**
 * Dawn's encoder, device and textures watched: every render pass's targets
 * and draws, compute passes, copies, and the textures, buffers and groups
 * made while a frame is recorded.
 */
function watchEncoding(globals: object) {
	const g = globals as Record<string, { prototype: Methods }>;
	wrap(
		g.GPUTexture.prototype,
		"createView",
		(was) =>
			function (this: GPUTexture, ...a: unknown[]) {
				const view = was.apply(this, a);
				viewTextures.set(view as object, this);
				return view;
			},
	);
	for (const name of ["createTexture", "createBuffer", "createBindGroup"])
		wrap(
			g.GPUDevice.prototype,
			name,
			(was) =>
				function (this: unknown, ...a: unknown[]) {
					recording?.push(`made by ${name}`);
					return was.apply(this, a);
				},
		);
	wrap(
		g.GPUCommandEncoder.prototype,
		"beginRenderPass",
		(was) =>
			function (this: unknown, ...a: unknown[]) {
				const desc = a[0] as GPURenderPassDescriptor;
				const pass = was.apply(this, a) as Methods;
				if (!recording) return pass;
				const entry: PassRecord = {
					colour: [...(desc.colorAttachments as GPURenderPassColorAttachment[])]
						.filter(Boolean)
						.map((c) => target(c.view)),
					depth: desc.depthStencilAttachment ? target(desc.depthStencilAttachment.view) : null,
					ops: [
						...[...(desc.colorAttachments as GPURenderPassColorAttachment[])]
							.filter(Boolean)
							.map((c) => `${c.loadOp}/${c.storeOp}`),
						...(desc.depthStencilAttachment
							? [
									`${desc.depthStencilAttachment.depthLoadOp}/${desc.depthStencilAttachment.depthStoreOp}`,
								]
							: []),
					],
					draws: 0,
				};
				recording.push(entry);
				for (const name of ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"]) {
					const draw = pass[name];
					pass[name] = (...args: unknown[]) => {
						entry.draws++;
						return draw.apply(pass, args);
					};
				}
				return pass;
			},
	);
	wrap(
		g.GPUCommandEncoder.prototype,
		"beginComputePass",
		(was) =>
			function (this: unknown, ...a: unknown[]) {
				recording?.push("compute pass");
				return was.apply(this, a);
			},
	);
	for (const name of ["copyTextureToTexture", "copyBufferToTexture", "copyTextureToBuffer"])
		wrap(
			g.GPUCommandEncoder.prototype,
			name,
			(was) =>
				function (this: unknown, ...a: unknown[]) {
					recording?.push(name);
					return was.apply(this, a);
				},
		);
}

/** The pixels of the place's pass: the largest colour target drawn against the place's depth. */
function placePixels(frame: FrameRecord): number {
	let most = 0;
	for (const e of frame) {
		if (typeof e === "string" || e.depth?.label !== PLACE_DEPTH) continue;
		for (const c of e.colour) most = Math.max(most, c.width * c.height);
	}
	return most;
}

/** Each render pass's colour pixels, summed. */
function passPixels(frame: FrameRecord): number[] {
	return frame.flatMap((e) =>
		typeof e === "string" ? [] : [e.colour.reduce((n, c) => n + c.width * c.height, 0)],
	);
}

/** What the view holds that these tests read. */
interface Inner {
	building: Set<string>;
	cellClock: () => number;
	aside: unknown;
}

describe.skipIf(!found)("lower resolution while moving, on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	let clock = 0;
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
		watchEncoding(found.globals);
		// Time as the frames move it: a 60 Hz frame's each.
		clock = performance.now();
		vi.spyOn(performance, "now").mockImplementation(() => clock);
	});
	afterAll(() => {
		vi.restoreAllMocks();
		for (const [proto, name, was] of originals.splice(0)) proto[name] = was;
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	/**
	 * A view of testPlace's place at the top level, its pipelines and the
	 * upscaler's built, and moving frames: the camera's aim nudged one way
	 * and back each frame, so each is a moving frame and the background
	 * redraws settle, and frames of one setting encode alike.
	 */
	async function movingView(antialias: "off" | "taa") {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { place, lighting } = testPlace();
		const view: WebGpuView = new WebGpuView(antialias);
		const { canvas } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(place);
		view.setDepthPath("full", "full");
		const inner = view as unknown as Inner;
		let cells = 0;
		inner.cellClock = () => {
			cells += 1000;
			return cells;
		};
		let k = 0;
		const camera = (): Camera => {
			k++;
			return { eye: [0, 22, 42], at: [k % 2 ? 0.01 : -0.01, 4, 0], near: 0.5, far: 5000 };
		};
		const draw = async () => {
			clock += 1000 / 60;
			view.draw(camera(), false);
			await view.settled();
		};
		for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) {
			await draw();
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		for (let i = 0; i < 200 && !view.upscaleReady(); i++)
			await new Promise((r) => setTimeout(r, 10));
		expect(view.upscaleReady()).toBe(true);
		for (let i = 0; i < 30; i++) await draw();
		/** `n` frames recorded after two let go by, and the frame targets' bytes after them. */
		const frames = async (n = 8) => {
			await draw();
			await draw();
			const out: FrameRecord[] = [];
			for (let i = 0; i < n; i++) {
				recording = [];
				await draw();
				out.push(recording);
				recording = null;
			}
			const memory = view.stats().memory;
			const bytes = memory?.kinds.find((x) => x.kind === "frame")?.bytes ?? Number.NaN;
			return { frames: out, kinds: kinds(out), bytes, total: memory?.total ?? Number.NaN };
		};
		return { view, inner, frames };
	}

	/** A run of frames' distinct encodings, in a fixed order. */
	const kinds = (frames: FrameRecord[]) =>
		[...new Set(frames.map((f) => JSON.stringify(f)))].sort();

	/** The controller's calls, as fitTargets makes them with the setting on. */
	const settingOn = (view: WebGpuView) =>
		view.setUpscale({ width: WIDTH, height: HEIGHT }, "still", false);

	for (const antialias of ["off", "taa"] as const)
		it(`draws a frame it does not lower as with the setting off, and a lowered one at half the pixels, antialiasing ${antialias}`, async () => {
			const { view, inner, frames } = await movingView(antialias);
			const off = await frames();
			// Settled: every moving frame of one setting encodes alike.
			expect(off.kinds).toHaveLength(1);
			expect(
				off.frames[0].some((e) => typeof e !== "string" && e.colour[0]?.label === CANVAS),
			).toBe(true);

			// On, nothing lowered: the same passes, targets, draws and memory.
			settingOn(view);
			const on = await frames();
			expect(on.kinds).toEqual(off.kinds);
			expect(on.bytes).toBe(off.bytes);
			expect(on.total).toBe(off.total);

			// Lowered: the place's pass at MOTION_SCALE across, so half the pixels.
			view.resize(LOW.width, LOW.height, true);
			const low = await frames();
			expect(low.kinds).toHaveLength(1);
			const lowFrame = low.frames[0];
			const offFrame = off.frames[0];
			expect(placePixels(lowFrame)).toBe(LOW.width * LOW.height);
			expect(placePixels(lowFrame) / placePixels(offFrame)).toBeLessThan(0.5);
			// Every pass the frame off draws, at the smaller size, and one more:
			// the stretch into the canvas, a single draw.
			const offPasses = offFrame.filter((e): e is PassRecord => typeof e !== "string");
			const lowPasses = lowFrame.filter((e): e is PassRecord => typeof e !== "string");
			expect(lowPasses).toHaveLength(offPasses.length + 1);
			const stretch = lowPasses.at(-1);
			expect(stretch?.colour).toEqual([{ label: CANVAS, width: WIDTH, height: HEIGHT }]);
			expect(stretch?.draws).toBe(1);
			expect(stretch?.ops).toEqual(["clear/store"]);
			expect(stretch?.depth).toBeNull();
			lowPasses.slice(0, -1).forEach((p, i) => {
				const was = offPasses[i];
				expect(p.draws).toBe(was.draws);
				expect(p.ops).toEqual(was.ops);
				expect(p.depth?.label).toBe(was.depth?.label);
				expect(p.colour).toHaveLength(was.colour.length);
				// Each target the smaller size's; what drew into the canvas draws
				// into the frame to be stretched.
				p.colour.forEach((c, j) => {
					const full = was.colour[j];
					expect(c.label).toBe(full.label === CANVAS ? "" : full.label);
					expect(c.width).toBe(Math.round(full.width * MOTION_SCALE));
					expect(c.height).toBe(Math.round(full.height * MOTION_SCALE));
				});
			});
			const offPixels = passPixels(offFrame);
			const lowPixels = passPixels(lowFrame).slice(0, -1);
			lowPixels.forEach((n, i) => expect(n).toBeLessThan(offPixels[i] * 0.5));
			// Nothing more made on the GPU a lowered frame than off but the stretch's group.
			const made = (frame: FrameRecord, what: string) =>
				frame.filter((e) => e === `made by ${what}`).length;
			expect(made(lowFrame, "createTexture")).toBe(0);
			expect(made(lowFrame, "createBuffer")).toBe(made(offFrame, "createBuffer"));
			expect(made(lowFrame, "createBindGroup")).toBe(made(offFrame, "createBindGroup") + 1);

			// Back up: the full size's targets taken up again, the smaller given
			// back, and the frame and memory as with the setting off.
			view.resize(WIDTH, HEIGHT, true);
			const back = await frames();
			expect(back.kinds).toEqual(off.kinds);
			expect(back.bytes).toBe(off.bytes);
			expect(back.total).toBe(off.total);
			expect(inner.aside).toBeNull();

			// Down and up again, as the next fast move: alike, and back to the same.
			view.resize(LOW.width, LOW.height, true);
			expect((await frames(4)).kinds).toEqual(low.kinds);
			view.resize(WIDTH, HEIGHT, true);
			const again = await frames(4);
			expect(again.kinds).toEqual(off.kinds);
			expect(again.bytes).toBe(off.bytes);
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}, 120_000);
});
