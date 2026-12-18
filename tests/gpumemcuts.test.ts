/**
 * The WebGPU renderer's targets held only while something draws into them,
 * on Dawn as in webgpushaders.test.ts: the half-size lights' targets, a
 * BlurEffect's copy across, the samples' colour at one sample a pixel, the
 * pick's own depth, the near maps' scratch maps where the packed passes open
 * them, an ease's cells, a depth of field's, Highlights' and half-size
 * particles' targets. Each is absent where unused, made when used, given
 * back after, and the picture is the same to the byte throughout. Without an
 * adapter the tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { textureBytes } from "../src/extensions/placeEditor/app/viewport/gpuMemory.js";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	litFor,
	onThisDevice,
	type RenderFeatures,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	FOV,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";
import { type LightingParams, readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	LIGHT_POINT,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_STRIDE,
	type SceneHighlight,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 320;
const HEIGHT = 200;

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
			if (!texture) {
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | GPUTextureUsage.COPY_SRC,
				});
			}
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture } : null) };
}

/** The texture's pixels read back, four bytes each, rows packed. */
async function pixels(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({
		size: row * texture.height,
		usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
	});
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(GPUMapMode.READ);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	return out;
}

/** How many bytes of two frames differ. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** Where a world point lands in the frame, in pixels, for `camera`. */
function pixelOf(camera: Camera, p: number[]): [number, number] {
	const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
	const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const norm = (a: number[]) => a.map((v) => v / Math.hypot(...a));
	const cross = (a: number[], b: number[]) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
	const f = norm(sub(camera.at, camera.eye));
	const r = norm(cross(f, [0, 1, 0]));
	const u = cross(r, f);
	const o = sub(p, camera.eye);
	const t = Math.tan((camera.fovY ?? FOV) / 2);
	const x = dot(o, r) / (dot(o, f) * t * (WIDTH / HEIGHT));
	const y = dot(o, u) / (dot(o, f) * t);
	return [Math.round(((x + 1) / 2) * WIDTH), Math.round(((1 - y) / 2) * HEIGHT)];
}

/** Part ids of the place built here: a part's row's word 13, what a pick returns. */
const ID = { floor: 7001, left: 7002, right: 7003, neon: 7004 };

/**
 * A floor, two grey blocks, a Neon block, a PointLight over them and a
 * ParticleEmitter, with M103's lighting: everything the targets here serve.
 */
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
		[[200, 2, 200], [0, -1, 0], ID.floor, plastic, 0xffa5a2a3],
		[[10, 10, 10], [-9, 5, 0], ID.left, plastic, 0xffa5a2a3],
		[[10, 10, 10], [9, 5, 0], ID.right, plastic, 0xff3080e0],
		[[4, 4, 4], [0, 2, 9], ID.neon, neon, 0xffffff00],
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
	const emitter: SceneEmitter = {
		id: 1,
		frame: { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], position: [0, 8, -8] },
		box: [4, 4, 4],
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		rate: 40,
		lifetime: [2, 2],
		speed: [1, 2],
		spread: [20, 20],
		acceleration: [0, 0, 0],
		drag: 0,
		rotation: [0, 90],
		rotSpeed: [0, 0],
		size: [
			[0, 1, 0.5],
			[1, 2, 0],
		],
		transparency: [
			[0, 0, 0],
			[1, 0.5, 0],
		],
		squash: [
			[0, 0, 0],
			[1, 0, 0],
		],
		color: [
			[0, 1, 0.3, 0.2, 0],
			[1, 0.2, 1, 0.3, 0],
		],
		lightEmission: 0,
		lightInfluence: 0,
		brightness: 2,
		orientation: 0,
		zOffset: 0,
		timeScale: 1,
		flipbook: { layout: 0, columns: 1, rows: 1, mode: 0, framerate: [1, 1], startRandom: false },
	};
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const place: PlaceScene = {
		...scene,
		kinds: { ...empty, block: { data, count: blocks.length } },
		translucent: empty,
		lights: light,
		effects: { beams: [], emitters: [emitter] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
	return { place, lighting };
}

const HIGHLIGHT: SceneHighlight = {
	parts: [ID.left],
	seeThrough: [],
	fill: [1, 0, 0],
	fillTransparency: 0.5,
	outline: [1, 1, 0],
	outlineTransparency: 0,
	onTop: false,
};

const CAMERA: Camera = { eye: [0, 22, 42], at: [0, 4, 0], near: 0.5, far: 5000 };

/** What these tests read of the view's own. */
interface Inner {
	device: GPUDevice;
	building: Set<string>;
	width: number;
	height: number;
	samples: number;
	lampLight?: GPUTexture;
	lampShine?: GPUTexture;
	lampNormal?: GPUTexture;
	lampDepth?: GPUTexture;
	frameAcross?: GPUTexture;
	msaa?: GPUTexture;
	pickDepth?: GPUTexture;
	glowDepth: GPUTexture | null;
	hlMask?: GPUTexture;
	hlRows?: GPUTexture;
	fxLayer: GPUTexture | null;
	dofKept: unknown[];
	easeSets: { near?: GPUTexture; coarse?: GPUTexture };
	skyOpen?: { packed?: unknown };
	drawFar: (encoder: GPUCommandEncoder) => boolean;
	cellClock: () => number;
}

/**
 * A view of testPlace's place at the top level, settled. Time stands still
 * for the particles once it is (performance.now held), so two frames of the
 * same state are the same to the byte.
 */
async function memView(
	antialias: "off" | "msaa4" = "off",
	extra: Partial<RenderFeatures> = {},
	before?: (view: WebGpuView) => void,
) {
	const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
	const { place, lighting } = testPlace();
	const view = new WebGpuView(antialias);
	before?.(view);
	const { canvas, current } = standInCanvas();
	await view.init(canvas as unknown as HTMLCanvasElement, place);
	view.resize(WIDTH, HEIGHT);
	const top = qualityLevel(TOP_LEVEL);
	const features: RenderFeatures = { ...onThisDevice(top.features), ...extra };
	view.setQuality(viewQuality(top, 1));
	const render = (more: Partial<RenderFeatures> = {}) =>
		view.setRender({ ...DEFAULT_RENDER, features: { ...features, ...more } });
	render();
	const lit = litFor(lighting, features);
	view.setLighting(lit);
	view.setScene(place);
	const inner = view as unknown as Inner;
	// Every refill's ease through by the next frame (see easesByFrames in webgpushaders.test.ts).
	let cells = 0;
	inner.cellClock = () => {
		cells += 1000;
		return cells;
	};
	/** `still`: frames for the particles alone, as the controller draws them at rest. */
	const draw = async (n = 1, still = false) => {
		for (let i = 0; i < n; i++) {
			view.draw(CAMERA, still);
			await view.settled();
		}
	};
	/** Frames until every pipeline asked for is built (Highlights' are built on first need), then `n` more. */
	const settle = async (n = 3, still = false) => {
		for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) {
			await draw(1, still);
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		await draw(n, still);
	};
	await settle(40);
	const shot = async () => {
		await draw(3);
		await view.gone();
		const drawn = current();
		if (!drawn) throw new Error("nothing drawn");
		return pixels(drawn.device, drawn.texture);
	};
	const frameBytes = () => view.stats().memory?.kinds.find((k) => k.kind === "frame")?.bytes ?? 0;
	return { view, inner, place, lit, features, render, draw, settle, shot, frameBytes };
}

describe.skipIf(!found)("the WebGPU renderer's targets, held only while used", () => {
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
		// Time as the tests move it: the particles at one moment in every frame compared.
		clock = performance.now();
		vi.spyOn(performance, "now").mockImplementation(() => clock);
	});
	afterAll(() => {
		vi.restoreAllMocks();
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	/**
	 * Each feature turned on and off again, one after another: its targets
	 * made while it draws and given back after, the frame's targets back to
	 * what they were to the byte, and the picture as at the start to the byte.
	 */
	it("makes each feature's targets while it draws, gives them back after, and draws the same", async () => {
		const v = await memView();
		const { view, inner } = v;
		// Still frames first, as at rest: the place is held from here (placeKept, frame targets too).
		await v.draw(3, true);
		const start = await v.shot();
		const startBytes = v.frameBytes();
		// Nothing drawn into by this place at these settings is held.
		expect(inner.lampLight).toBeUndefined();
		expect(inner.frameAcross).toBeUndefined();
		expect(inner.msaa).toBeUndefined();
		expect(inner.pickDepth).toBeUndefined();
		expect(inner.hlMask).toBeUndefined();
		expect(inner.fxLayer).toBeNull();
		expect(inner.dofKept).toEqual([]);
		expect(inner.easeSets.near).toBeUndefined();
		expect(inner.easeSets.coarse).toBeUndefined();
		const same = async (what: string) => {
			const now = await v.shot();
			expect(differing(start, now), what).toBe(0);
			expect(v.frameBytes(), what).toBe(startBytes);
		};

		// Light objects at Half: the half-size pass's four targets, half across and down.
		view.setLampMode("half");
		await v.settle();
		expect(inner.lampLight).toBeDefined();
		const half = [Math.ceil(WIDTH / 2), Math.ceil(HEIGHT / 2)] as const;
		expect([inner.lampLight?.width, inner.lampLight?.height]).toEqual(half);
		const lampBytes =
			textureBytes("rgba16float", ...half) * 2 +
			textureBytes("rgba8unorm", ...half) +
			textureBytes("depth32float", ...half);
		expect(v.frameBytes()).toBe(startBytes + lampBytes);
		const halfShot = await v.shot();
		// The half-size pass drew: the lights' share at half size is not the same picture.
		expect(differing(start, halfShot)).toBeGreaterThan(0);
		view.setLampMode("full");
		await v.draw();
		expect(inner.lampLight).toBeUndefined();
		await same("Light objects back at Full");

		// A BlurEffect: the copy across, the frame's size, made with the first blur.
		view.setLighting({ ...v.lit, post: { ...v.lit.post, blur: 6 } });
		await v.settle();
		expect(inner.frameAcross).toBeDefined();
		expect([inner.frameAcross?.width, inner.frameAcross?.height]).toEqual([WIDTH, HEIGHT]);
		// Blurred: every edge in the picture softened.
		expect(differing(start, await v.shot())).toBeGreaterThan(1000);
		view.setLighting(v.lit);
		expect(inner.frameAcross).toBeUndefined();
		await same("the BlurEffect gone");

		// Highlights: the mask and its rows while there is one.
		view.setScene({ ...v.place, highlights: [HIGHLIGHT] });
		await v.settle();
		expect(inner.hlMask).toBeDefined();
		expect(differing(start, await v.shot())).toBeGreaterThan(0);
		view.setScene(v.place);
		expect(inner.hlMask).toBeUndefined();
		expect(inner.hlRows).toBeUndefined();
		await same("the Highlight gone");

		// Particle resolution Half: the half-size layer, given back at Full.
		// Drawn in a still frame's glow pass (a moving one lays the glow in the place's).
		view.setParticleHalf(true);
		await v.settle(3, true);
		expect(inner.fxLayer).not.toBeNull();
		view.setParticleHalf(false);
		expect(inner.fxLayer).toBeNull();
		await same("Particle resolution back at Full");

		// A DepthOfFieldEffect: its targets while it draws, all given back once it is gone.
		view.setLighting({
			...v.lit,
			post: { ...v.lit.post, depthOfField: { far: 0.75, near: 0, focus: 10, radius: 5 } },
		});
		await v.settle();
		expect(inner.dofKept.length).toBeGreaterThan(0);
		view.setLighting(v.lit);
		expect(inner.dofKept).toEqual([]);
		await same("the DepthOfFieldEffect gone");

		// Occlusion culling, on by hand: its depth pass's stand-in colour target,
		// one sample, the frame's size; given back once it is off.
		v.render({ occlusionCulling: true });
		await v.settle();
		const encoder = inner.device.createCommandEncoder();
		inner.drawFar(encoder);
		inner.device.queue.submit([encoder.finish()]);
		expect(inner.msaa).toBeDefined();
		expect(inner.msaa?.sampleCount).toBe(1);
		expect([inner.msaa?.width, inner.msaa?.height]).toEqual([WIDTH, HEIGHT]);
		await v.settle();
		expect(inner.msaa).toBeDefined();
		v.render();
		await v.draw();
		expect(inner.msaa).toBeUndefined();
		await same("occlusion culling off");

		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * A pick reads the part under the pixel with the glow's source's depth,
	 * which is the frame's size: no depth of its own is made. Where the glow's
	 * source is another size, one is made for it, and picks alike.
	 */
	it("lists what holds the memory, each by what made it, adding up to the total", async () => {
		const { view } = await memView();
		const use = view.stats().memory;
		const items = use?.items ?? [];
		expect(items.length).toBeGreaterThan(5);
		// Every byte is in the list, alike ones together, the largest first.
		expect(items.reduce((n, i) => n + i.bytes, 0)).toBe(use?.total);
		expect(items.every((item, k) => k === 0 || items[k - 1].bytes >= item.bytes)).toBe(true);
		// Nearly every texture's byte is named: by its label, or the method that made it.
		const textures = items.filter((i) => i.what !== "buffer" && i.kind !== "canvas");
		const named = textures.filter((i) => i.name !== "").reduce((n, i) => n + i.bytes, 0);
		expect(named / textures.reduce((n, i) => n + i.bytes, 0)).toBeGreaterThan(0.9);
		expect(textures.every((i) => /^[a-z0-9-]+ \d+×\d+/.test(i.what))).toBe(true);
		// The renderer's own names, not this file's or the device's.
		expect(textures.some((i) => /createTexture|madeBy|countedMakers/.test(i.name))).toBe(false);
		if (process.env.MEMLIST) {
			const { writeFileSync } = await import("node:fs");
			const { memoryItemLines } = await import(
				"../src/extensions/placeEditor/app/viewport/gpuMemory.js"
			);
			writeFileSync(process.env.MEMLIST, memoryItemLines(use!, 200).join("\n"));
		}
		view.destroy();
	});

	it("holds the sun's maps at 16 bits with sunMapsHalf, half their memory, and draws nearly the same", async () => {
		const full = await memView();
		const sunOf = (v: WebGpuView) =>
			(v.stats().memory?.items ?? []).find((i) => i.kind === "shadows" && i.name === "makeSunMaps");
		const at32 = sunOf(full.view);
		expect(at32?.what).toMatch(/^depth32float /);
		const before = await full.shot();
		full.view.destroy();
		const half = await memView("off", {}, (v) => {
			v.sunMapsHalf = true;
		});
		// Its pipelines built in the background, then the maps made again in 16 bits.
		for (let i = 0; i < 40 && !/^depth16unorm/.test(sunOf(half.view)?.what ?? ""); i++) {
			await half.settle(2);
			await new Promise((r) => setTimeout(r, 25));
		}
		const at16 = sunOf(half.view);
		expect(at16?.what).toMatch(/^depth16unorm /);
		expect(at16?.bytes).toBe((at32?.bytes ?? 0) / 2);
		await half.settle(10);
		const after = await half.shot();
		// Lit, and the same picture but for a few texels at shadows' edges.
		expect(after.some((b, i) => i % 4 !== 3 && b > 40)).toBe(true);
		expect(differing(before, after) / before.length).toBeLessThan(0.02);
		half.view.destroy();
	});

	it("picks the part under a pixel with the glow's depth, and with its own where that is another size", async () => {
		const v = await memView();
		const { view, inner } = v;
		const at = {
			[ID.left]: pixelOf(CAMERA, [-9, 6, 5]),
			[ID.right]: pixelOf(CAMERA, [9, 6, 5]),
			[ID.neon]: pixelOf(CAMERA, [0, 2.5, 11]),
			[ID.floor]: pixelOf(CAMERA, [0, 0, 30]),
		};
		const pickAll = async () => {
			const out: Record<number, number> = {};
			for (const [id, [x, y]] of Object.entries(at))
				out[Number(id)] = await view.pick(CAMERA, x, y);
			return out;
		};
		const right = Object.fromEntries(Object.keys(at).map((id) => [id, Number(id)]));
		expect(await pickAll()).toEqual(right);
		// Off the place, into the sky: nothing.
		expect(await view.pick(CAMERA, WIDTH / 2, 2)).toBe(-1);
		expect(inner.pickDepth).toBeUndefined();
		expect(inner.glowDepth?.width).toBe(WIDTH);
		// The picture is as it was after picking: the glow's depth is cleared by its own pass.
		const before = await v.shot();
		await view.pick(CAMERA, ...at[ID.neon]);
		expect(differing(before, await v.shot())).toBe(0);
		// The glow's source made another size (as glowHalf once did): a depth of the pick's own.
		const glowDepth = inner.glowDepth;
		inner.glowDepth = inner.device.createTexture({
			size: [WIDTH / 2, HEIGHT / 2],
			format: "depth32float",
			usage: GPUTextureUsage.RENDER_ATTACHMENT,
		});
		expect(await pickAll()).toEqual(right);
		expect(inner.pickDepth).toBeDefined();
		expect([inner.pickDepth?.width, inner.pickDepth?.height]).toEqual([WIDTH, HEIGHT]);
		inner.glowDepth.destroy();
		inner.glowDepth = glowDepth;
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * At MSAA 4x the samples' colour is made with the size, four samples a
	 * pixel, and the pick still reads the glow's one-sample depth.
	 */
	it("makes the samples' colour with several samples a pixel, and picks alike", async () => {
		const v = await memView("msaa4");
		const { view, inner } = v;
		expect(inner.samples).toBe(4);
		expect(inner.msaa?.sampleCount).toBe(4);
		expect([inner.msaa?.width, inner.msaa?.height]).toEqual([WIDTH, HEIGHT]);
		expect(await view.pick(CAMERA, ...pixelOf(CAMERA, [-9, 6, 5]))).toBe(ID.left);
		expect(await view.pick(CAMERA, ...pixelOf(CAMERA, [9, 6, 5]))).toBe(ID.right);
		expect(inner.pickDepth).toBeUndefined();
		// Occlusion off: kept all the same, every pass resolves through it.
		await v.settle();
		expect(inner.msaa?.sampleCount).toBe(4);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * The near maps opened by the packed passes, as on Apple's GPUs: the four
	 * passes' and the compute version's scratch maps, two r32float the size
	 * of a near map, are never made; by compute, they are. Same picture.
	 */
	it("makes the near maps' scratch maps only where the opening goes through them", async () => {
		const { SKY_MAP } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const packed = await memView("off", {}, (view) => {
			view.openByPasses = true;
		});
		expect(packed.inner.skyOpen?.packed).toBeTruthy();
		const computed = await memView("off", {}, (view) => {
			view.openByPasses = false;
		});
		const scratch = 2 * textureBytes("r32float", SKY_MAP, SKY_MAP);
		expect(computed.frameBytes() - packed.frameBytes()).toBe(scratch);
		expect(differing(await packed.shot(), await computed.shot())).toBe(0);
		for (const { view } of [packed, computed]) {
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}
	}, 240_000);

	/**
	 * A refill eased over (CellEase) draws into an eased set of the near
	 * cells while it runs; once it is through the set is given back, and the
	 * frames after draw the same with it gone. M103 at a Grid level, the near
	 * cells back home from 400 studs off, as webgpushaders.test.ts eases them.
	 */
	it("gives an ease's cells back once it is through", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { CELL_BLEND } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const doc = readRbx(new Uint8Array(readFileSync(M103)));
		const { order } = outlinePlace(doc);
		const index = new Map(order.map((inst, i) => [inst, i]));
		const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const scene = buildPlaceScene(workspace, (i) => index.get(i));
		const view = new WebGpuView("off");
		const inner = view as unknown as Inner & {
			easeNear: { running: boolean };
			easeCoarse: { running: boolean };
		};
		const clock = { now: 0, held: false };
		inner.cellClock = () => {
			if (!clock.held) clock.now += 1000 / 60;
			return clock.now;
		};
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const q = qualityLevel(16);
		const features = onThisDevice(q.features);
		view.setQuality(viewQuality(q, 1));
		view.setAmbientGrid(true);
		view.setSkyReach(512);
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(readLighting(doc), features));
		view.setScene(scene);
		const home: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const away: Camera = { ...home, eye: [460, 50, 60], at: [400, 0, 0] };
		const draw = async (at: Camera) => {
			view.draw(at);
			await view.settled();
		};
		for (let i = 0; i < 400 && (i < 120 || inner.building.size > 0); i++) {
			await draw(away);
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		for (let i = 0; i < 120; i++) await draw(away);
		expect(inner.easeNear.running).toBe(false);
		expect(inner.easeSets.near).toBeUndefined();
		const was = view.redraws().skyCells;
		let frames = 0;
		for (; frames < 400 && view.redraws().skyCells === was; frames++) await draw(home);
		expect(frames).toBeLessThan(400);
		expect(inner.easeNear.running).toBe(true);
		expect(inner.easeSets.near).toBeDefined();
		clock.now += CELL_BLEND * 1000 * 2;
		await draw(home);
		expect(inner.easeNear.running || inner.easeCoarse.running).toBe(false);
		await draw(home);
		expect(inner.easeSets.near).toBeUndefined();
		expect(inner.easeSets.coarse).toBeUndefined();
		const shot = async () => {
			await view.gone();
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture);
		};
		const after = await shot();
		for (let i = 0; i < 10; i++) await draw(home);
		expect(differing(after, await shot())).toBe(0);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * The memory estimate's kinds: the frame, its depth and the held place
	 * among Frame targets, though copied into; a Sky's faces among images;
	 * the kinds adding up to the whole.
	 */
	it("files the frame, its depth and the held place as frame targets, and the kinds sum to the whole", async () => {
		const v = await memView();
		const own = v.view as unknown as {
			memory: { held: Map<object, { kind: string; bytes: number }> };
			frame: GPUTexture;
			depth: GPUTexture;
			skyImages: GPUTexture;
			placeKept: { colour: GPUTexture; depth: GPUTexture } | null;
			placeTextures: () => { colour: GPUTexture; depth: GPUTexture };
			reflCube: GPUTexture;
		};
		// The held place's copies, made as a held frame would make them.
		const kept = own.placeKept ?? own.placeTextures();
		const kindOf = (t: GPUTexture) => own.memory.held.get(t)?.kind;
		expect(kindOf(own.frame)).toBe("frame");
		expect(kindOf(own.depth)).toBe("frame");
		expect(kindOf(kept.colour)).toBe("frame");
		expect(kindOf(kept.depth)).toBe("frame");
		expect(kindOf(own.skyImages)).toBe("images");
		expect(kindOf(own.reflCube)).toBe("reflections");
		const use = v.view.stats().memory;
		expect(use).toBeDefined();
		if (!use) return;
		// Each kind the sum of what is held of it, and the kinds the whole.
		expect(use.kinds.reduce((n, k) => n + k.bytes, 0)).toBe(use.total);
		for (const k of use.kinds) {
			if (k.kind === "canvas") continue;
			let bytes = 0;
			let count = 0;
			for (const e of own.memory.held.values())
				if (e.kind === k.kind) {
					bytes += e.bytes;
					count++;
				}
			expect({ kind: k.kind, bytes, count }).toEqual(k);
		}
		v.view.destroy();
	}, 240_000);
});
