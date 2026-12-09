/**
 * The WebGPU renderer's shaders and pipelines, built for real: Dawn (the
 * `webgpu` package) stands in for the browser's WebGPU, and a stand-in
 * canvas for the page's. The view starts as it does in a page, builds every
 * quality level's pipelines (warmShaders), and draws a place, in f32 and in
 * f16 where the adapter has it. A shader that does not compile, a pipeline
 * the device turns down (canary.167's colour target with no output, which
 * blacked out every frame on an iPad), or a frame that comes out all black
 * fails here.
 *
 * Dawn compiles WGSL with Tint, not Safari's compiler, and runs on this
 * machine's GPU, not an iPad's: it says the shaders are valid WebGPU, not
 * how fast they are. Without an adapter (a CI machine with no GPU) the
 * tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	featureOn,
	litFor,
	onThisDevice,
	type RenderFeatures,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	type RenderMode,
	SKY_COARSE_CELLS,
	SKY_COARSE_SLICES,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 320;
const HEIGHT = 200;

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

/** Dawn, where it loads and finds an adapter; null otherwise. */
async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		const gpu = create([]);
		held.push(gpu);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter
			? {
					gpu,
					globals,
					f16: adapter.features.has("shader-f16"),
					rg11b10: adapter.features.has("rg11b10ufloat-renderable"),
				}
			: null;
	} catch {
		return null;
	}
}
const found = await dawn();

/**
 * The page's canvas, as much of it as the view uses: its context draws into
 * a texture kept here, on the device the view configures it with. As strict
 * as a browser's where a mistake would otherwise pass here and fail there:
 * configure takes the GPUDevice itself and throws for a stand-in (the view's
 * own `device` is a Proxy: see trackedDevice), and the texture can be read
 * by a shader only when configured to be (`usage`), a frame that binds it
 * otherwise being refused whole. COPY_SRC is these tests' own, to read the
 * frame back. `unreadable`: one whose configure throws when asked for a
 * texture a shader can read, for the guard on what asks.
 */
function standInCanvas(unreadable = false) {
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
			if (types.isProxy(desc.device))
				throw new TypeError(
					"Failed to execute 'configure' on 'GPUCanvasContext': Failed to convert value to 'GPUDevice'.",
				);
			if (unreadable && ((desc.usage ?? 0) & GPUTextureUsage.TEXTURE_BINDING) !== 0)
				throw new Error("this canvas cannot be read");
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? GPUTextureUsage.RENDER_ATTACHMENT;
			// Configured again: a new drawing buffer, with the usage asked for.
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
					usage: usage | GPUTextureUsage.COPY_SRC,
				});
			}
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture } : null) };
}

/** The texture read back: its mean channel value (0-255), and the share of pixels unlike the first. */
async function frameFigures(device: GPUDevice, texture: GPUTexture) {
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
	let sum = 0;
	let varied = 0;
	for (let y = 0; y < texture.height; y++)
		for (let x = 0; x < texture.width; x++) {
			const i = y * row + x * 4;
			sum += bytes[i] + bytes[i + 1] + bytes[i + 2];
			if (bytes[i] !== bytes[0] || bytes[i + 1] !== bytes[1] || bytes[i + 2] !== bytes[2]) varied++;
		}
	const n = texture.width * texture.height;
	return { mean: sum / (n * 3), varied: varied / n };
}

/** The texture's pixels, read back: its brightest channel over every pixel, and how many are not black. */
async function brightness(device: GPUDevice, texture: GPUTexture) {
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
	let lit = 0;
	for (let y = 0; y < texture.height; y++)
		for (let x = 0; x < texture.width; x++) {
			const i = y * row + x * 4;
			if (bytes[i] + bytes[i + 1] + bytes[i + 2] > 12) lit++;
		}
	return lit / (texture.width * texture.height);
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

/**
 * Frame `b` against frame `a` by luminance (BT.709, 0-255): the mean change,
 * how many pixels went darker and brighter, and the size of the change at
 * percentiles. `red` is the red channel's byte (2 for bgra8unorm).
 */
function lumaShift(a: Uint8Array, b: Uint8Array, red: number) {
	const blue = 2 - red;
	const luma = (p: Uint8Array, i: number) =>
		0.2126 * p[i + red] + 0.7152 * p[i + 1] + 0.0722 * p[i + blue];
	const size: number[] = [];
	let sum = 0;
	let darker = 0;
	let brighter = 0;
	for (let i = 0; i < a.length; i += 4) {
		const c = luma(b, i) - luma(a, i);
		sum += c;
		if (c < 0) darker++;
		if (c > 0) brighter++;
		size.push(Math.abs(c));
	}
	size.sort((x, y) => x - y);
	const at = (share: number) => size[Math.min(size.length - 1, Math.floor(share * size.length))];
	return {
		mean: sum / size.length,
		darker,
		brighter,
		p50: at(0.5),
		p95: at(0.95),
		p99: at(0.99),
		max: size[size.length - 1],
	};
}

/** The sky maps' `layers` read back on the view's own device, each texel's bits. */
async function skyLayers(
	inner: { device: GPUDevice; skyMaps: GPUTexture },
	layers: number[],
	side: number,
): Promise<Uint32Array[]> {
	const d = inner.device;
	const module = d.createShaderModule({
		code: /* wgsl */ `
@group(0) @binding(0) var src: texture_depth_2d_array;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<uniform> layer: vec4u;
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
	out[id.y * ${side}u + id.x] = textureLoad(src, vec2i(id.xy), i32(layer.x), 0);
}`,
	});
	const pipeline = await d.createComputePipelineAsync({
		layout: "auto",
		compute: { module, entryPoint: "main" },
	});
	const view = inner.skyMaps.createView({ dimension: "2d-array" });
	const out: Uint32Array[] = [];
	for (const layer of layers) {
		const size = side * side * 4;
		const store = d.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
		const read = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
		const which = d.createBuffer({
			size: 16,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});
		d.queue.writeBuffer(which, 0, new Uint32Array([layer, 0, 0, 0]));
		const encoder = d.createCommandEncoder();
		const pass = encoder.beginComputePass();
		pass.setPipeline(pipeline);
		pass.setBindGroup(
			0,
			d.createBindGroup({
				layout: pipeline.getBindGroupLayout(0),
				entries: [
					{ binding: 0, resource: view },
					{ binding: 1, resource: { buffer: store } },
					{ binding: 2, resource: { buffer: which } },
				],
			}),
		);
		pass.dispatchWorkgroups(side / 16, side / 16);
		pass.end();
		encoder.copyBufferToBuffer(store, 0, read, 0, size);
		d.queue.submit([encoder.finish()]);
		await read.mapAsync(GPUMapMode.READ);
		out.push(new Uint32Array(read.getMappedRange().slice(0)));
		read.unmap();
		for (const b of [store, read, which]) b.destroy();
	}
	return out;
}

function m103() {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	return { scene: buildPlaceScene(workspace, (i) => index.get(i)), lighting: readLighting(doc) };
}

/**
 * A hall 600 studs long and 150 tall on a floor 3,000 across, roofed, with
 * windows, a doorway and a skylight, M103's lighting: from inside, down its
 * length, the far end is read from the coarse cells at Ambient lighting's Grid.
 */
async function hallScene() {
	const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
	const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
	const { scene, lighting } = m103();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const parts: [number[], number[]][] = [
		[
			[3000, 2, 3000],
			[0, -1, 0],
		],
	];
	const add = (size: number[], at: number[]) => parts.push([size, at]);
	// Inside x -300 to 300, z -100 to 100, 150 high; walls 4 thick, windows 40 to 110 up.
	for (const z of [-102, 102]) {
		add([608, 40, 4], [0, 20, z]);
		add([608, 40, 4], [0, 130, z]);
		for (let x = -304; x < 304; x += 120) add([80, 70, 4], [x + 40, 75, z]);
	}
	add([4, 150, 208], [-302, 75, 0]);
	add([4, 150, 84], [302, 75, -62]);
	add([4, 150, 84], [302, 75, 62]);
	add([4, 90, 40], [302, 105, 0]);
	add([284, 4, 208], [-162, 152, 0]);
	add([284, 4, 208], [162, 152, 0]);
	for (let x = -270; x <= 270; x += 60) add([4, 6, 200], [x, 146, 0]);
	for (const z of [-85, 85]) add([600, 2, 30], [0, 60, z]);
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	parts.forEach(([size, at], k) => {
		const row = template.slice();
		const words = new Uint32Array(row.buffer);
		words[12] = (180 | (180 << 8) | (180 << 16) | (255 << 24)) >>> 0;
		words[14] = plastic;
		row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		row.set(at, 9);
		data.set(row, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const hall: PlaceScene = {
		...scene,
		kinds: { ...empty, block: { data, count: parts.length } },
		translucent: empty,
		lights: undefined,
		effects: undefined,
	};
	return { hall, lighting };
}

/**
 * Grey SmoothPlastic blocks, each [size, middle], M103's lighting, and
 * `lights` as sceneLights lays them out: a place built to measure.
 */
async function blockPlace(blocks: [number[], number[]][], lights?: number[]) {
	const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
	const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
	const { scene, lighting } = m103();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach(([size, at], k) => {
		const row = template.slice();
		const words = new Uint32Array(row.buffer);
		words[12] = (163 | (162 << 8) | (165 << 16) | (255 << 24)) >>> 0;
		words[13] = 800000 + k;
		words[14] = plastic;
		row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		row.set(at, 9);
		data.set(row, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const place: PlaceScene = {
		...scene,
		kinds: { ...empty, block: { data, count: blocks.length } },
		translucent: empty,
		lights,
		effects: undefined,
		images: [],
		meshes: [],
	};
	return { place, lighting };
}

/** A room's floor, four walls and roof, `wall` thick, round the inside from `lo` to `hi`. */
function roomBlocks(lo: number[], hi: number[], wall: number): [number[], number[]][] {
	const mid = lo.map((v, a) => (v + hi[a]) / 2);
	const span = lo.map((v, a) => hi[a] - v + 2 * wall);
	return [
		[
			[span[0], wall, span[2]],
			[mid[0], lo[1] - wall / 2, mid[2]],
		],
		[
			[span[0], wall, span[2]],
			[mid[0], hi[1] + wall / 2, mid[2]],
		],
		[
			[wall, span[1], span[2]],
			[lo[0] - wall / 2, mid[1], mid[2]],
		],
		[
			[wall, span[1], span[2]],
			[hi[0] + wall / 2, mid[1], mid[2]],
		],
		[
			[span[0], span[1], wall],
			[mid[0], mid[1], lo[2] - wall / 2],
		],
		[
			[span[0], span[1], wall],
			[mid[0], mid[1], hi[2] + wall / 2],
		],
	];
}

/**
 * The share of the sky a view's lighting cells (SKY_CELL) give each point:
 * the cell that holds it, of the set read, 0 to 1.
 */
async function cellShares(view: unknown, points: number[][]): Promise<number[]> {
	const { SKY_CELL } = await import("../src/extensions/placeEditor/app/viewport/view.js");
	const inner = view as {
		device: GPUDevice;
		cells: GPUTexture[];
		cellsRead: number;
		cellsCorner: number[] | null;
	};
	const corner = inner.cellsCorner;
	if (!corner) throw new Error("no cells yet");
	const d = inner.device;
	const module = d.createShaderModule({
		code: /* wgsl */ `
@group(0) @binding(0) var cells: texture_3d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<storage, read> at: array<vec4i>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
	let c = at[id.x];
	out[id.x] = textureLoad(cells, vec3i(c.x, c.z, c.y), 0).r;
}`,
	});
	const pipeline = await d.createComputePipelineAsync({
		layout: "auto",
		compute: { module, entryPoint: "main" },
	});
	const cells = new Int32Array(points.length * 4);
	points.forEach((p, i) =>
		cells.set(
			p.map((v, a) => Math.floor((v - corner[a]) / SKY_CELL)),
			i * 4,
		),
	);
	const size = points.length * 4;
	const at = d.createBuffer({
		size: cells.byteLength,
		usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
	});
	d.queue.writeBuffer(at, 0, cells);
	const store = d.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
	const read = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
	const encoder = d.createCommandEncoder();
	const pass = encoder.beginComputePass();
	pass.setPipeline(pipeline);
	pass.setBindGroup(
		0,
		d.createBindGroup({
			layout: pipeline.getBindGroupLayout(0),
			entries: [
				{ binding: 0, resource: inner.cells[inner.cellsRead].createView() },
				{ binding: 1, resource: { buffer: store } },
				{ binding: 2, resource: { buffer: at } },
			],
		}),
	);
	pass.dispatchWorkgroups(points.length);
	pass.end();
	encoder.copyBufferToBuffer(store, 0, read, 0, size);
	d.queue.submit([encoder.finish()]);
	await read.mapAsync(GPUMapMode.READ);
	const out = [...new Float32Array(read.getMappedRange().slice(0))];
	read.unmap();
	for (const b of [at, store, read]) b.destroy();
	return out;
}

/**
 * Where a world point lands in the frame, in pixels, for `camera` (its
 * vertical field of view FOV) over a frame WIDTH by HEIGHT.
 */
async function pixelOf(camera: Camera, p: number[]): Promise<[number, number]> {
	const { FOV } = await import("../src/extensions/placeEditor/app/viewport/view.js");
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
	return [((x + 1) / 2) * WIDTH, ((1 - y) / 2) * HEIGHT];
}

/**
 * A view's lighting cells' eases after a refill (CellEase) timed by a clock
 * that moves `ms` a frame (the view reads it once a frame): 1000 / 60 for a
 * 60 Hz frame's. Returned: the clock, to hold or move on by hand.
 */
function frameClock(view: unknown, ms: number) {
	const clock = { now: 0, held: false };
	(view as { cellClock: () => number }).cellClock = () => {
		if (!clock.held) clock.now += ms;
		return clock.now;
	};
	return clock;
}

/**
 * Every view's cells' eases timed by its frames, not the wall: a second a
 * frame, so each is through the frame after its swap. The tests count
 * refills in frames and compare pictures drawn at Dawn's own speed, about
 * half a millisecond a frame, which a wall clock's half second would catch
 * mid-ease; those about the ease set their own clock (frameClock).
 */
async function easesByFrames() {
	const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
	const clocks = new WeakMap<object, number>();
	(WebGpuView.prototype as unknown as { cellClock: () => number }).cellClock = function (
		this: object,
	) {
		const now = (clocks.get(this) ?? 0) + 1000;
		clocks.set(this, now);
		return now;
	};
}

describe.skipIf(!found)("the WebGPU renderer on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(async () => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		// The page's globals the view reads, Dawn's GPU as the browser's.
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
		await easesByFrames();
	});
	afterAll(() => {
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	for (const half of [false, true])
		it(`builds every level's pipelines and draws a place, ${half ? "f16" : "f32"}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const view = new WebGpuView("off");
			view.half = half;
			// The near maps opened by passes, as on Apple's GPUs, in one of the two; compute in the other.
			view.openByPasses = half;
			const { canvas, current } = standInCanvas();
			const { scene, lighting } = m103();
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			// f16 where asked and the adapter has it: the other test is f32 throughout.
			expect(view.deviceFacts().half).toBe(half && !!found?.f16);
			view.resize(WIDTH, HEIGHT);
			const levels = Array.from({ length: TOP_LEVEL }, (_, i) => qualityLevel(i + 1));
			// The lit pipelines built ahead one set at a time, never every
			// level's at once: together they froze an A15 iPad (4 Dec 2026).
			const lit = view as unknown as {
				litFor: (bits: number) => unknown;
				litBuilt: Map<number, unknown>;
				litPending: Map<number, Promise<void>>;
			};
			const buildSet = lit.litFor.bind(view);
			let inFlight = 0;
			let most = 0;
			let sets = 0;
			lit.litFor = (bits: number) => {
				const fresh = !lit.litBuilt.has(bits);
				const out = buildSet(bits);
				if (fresh) {
					sets++;
					most = Math.max(most, ++inFlight);
					void lit.litPending.get(bits)?.finally(() => inFlight--);
				}
				return out;
			};
			const pipelines = await view.warmShaders(levels.map((q) => onThisDevice(q.features)));
			lit.litFor = buildSet;
			expect(pipelines).toBeGreaterThan(0);
			expect(sets).toBeGreaterThan(1);
			expect(most).toBe(1);
			const top = levels[levels.length - 1];
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
			view.setLighting(litFor(lighting, onThisDevice(top.features)));
			view.setScene(scene);
			// Spawn's surroundings, from above and to one side.
			const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
			// Drawn until what the view builds after its start (buildLater: the
			// near maps' opening, its packed passes) is built and drawn with.
			const building = (view as unknown as { building: Set<string> }).building;
			for (let i = 0; i < 4 || (building.size > 0 && i < 200); i++) {
				view.draw(camera);
				await view.settled();
				if (i >= 4) await new Promise((r) => setTimeout(r, 25));
			}
			expect(building.size).toBe(0);
			for (let i = 0; i < 2; i++) {
				view.draw(camera);
				await view.settled();
			}
			await view.gone();
			expect(view.gpuErrors()).toEqual([]);
			// The view draws into its canvas's texture; a pipeline left invalid voids the frame.
			const drawn = current();
			expect(drawn).not.toBeNull();
			if (drawn) expect(await brightness(drawn.device, drawn.texture)).toBeGreaterThan(0.5);
			view.destroy();
		}, 120_000);

	/**
	 * The light grid's fill is its own module, built only once a place has
	 * lights and the grid is on, which M103 never asks for: built here. A
	 * function it called that only the parts' module had left it unbuilt,
	 * and every light worked out at each pixel (canary.216's first build).
	 */
	it("builds the light grid's fill", async () => {
		const { GRID_FILL } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const adapter = await found?.gpu.requestAdapter();
		const device = await adapter?.requestDevice();
		if (!device) throw new Error("no device");
		held.push(device);
		const module = device.createShaderModule({ code: GRID_FILL });
		const info = await module.getCompilationInfo();
		expect(info.messages.filter((m) => m.type === "error").map((m) => m.message)).toEqual([]);
		await device.createComputePipelineAsync({
			layout: "auto",
			compute: { module, entryPoint: "fill" },
		});
	});

	/**
	 * A light kind's switch gives the shaders a new list of lights, in new
	 * buffers: the groups that read them are made again with them. They were
	 * not (canary.215), and at rest every frame failed to submit, the view left
	 * as it was, until a reflection cube happened to make them again.
	 */
	it("draws on after a light kind is switched off", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { LIGHT_POINT, LIGHT_STRIDE, LIGHT_SURFACE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const view = new WebGpuView("off");
		const { canvas } = standInCanvas();
		const { scene, lighting } = m103();
		// A light row: where, Range, colour and kind, the way it faces, a face's half-sides.
		const row = (at: number[], kind: number, u = [0, 0, 0], v = [0, 0, 0]) => {
			const r = new Array(LIGHT_STRIDE).fill(0);
			r.splice(0, 8, ...at, 30, 1, 1, 1, kind);
			r.splice(8, 4, 0, -1, 0, Math.PI / 2);
			r.splice(12, 3, ...u);
			r.splice(16, 3, ...v);
			return r;
		};
		const lit = {
			...scene,
			lights: [
				...row([0, 20, 0], LIGHT_SURFACE, [4, 0, 0], [0, 0, 4]),
				...row([10, 8, 10], LIGHT_POINT),
			],
		};
		await view.init(canvas as unknown as HTMLCanvasElement, lit);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(lit);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const frames = async (n: number) => {
			for (let i = 0; i < n; i++) {
				view.draw(camera);
				await view.settled();
			}
		};
		await frames(4);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.setRender({ ...DEFAULT_RENDER, features: { ...features, surfaceLights: false } });
		await frames(2);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * The light grid popping in after a jump (5 Dec 2026): the frame back
	 * draws every lit part with the grid-only pipelines, which have no
	 * per-pixel light loop, the lights not yet there; once the grid is filled
	 * and eased in, the picture is the one before the jump, to the byte. On an
	 * A12X the loop held the place pass at 22-35 ms for five seconds after a
	 * jump, against 11-13 ms there at rest.
	 */
	it("pops the light grid in after a jump, with no per-pixel loop, to the same picture", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { LIGHT_POINT, LIGHT_STRIDE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		// Bright PointLights about spawn, where the camera looks.
		const row = (at: number[]) => {
			const r = new Array(LIGHT_STRIDE).fill(0);
			r.splice(0, 8, ...at, 30, 3, 3, 3, LIGHT_POINT);
			return r;
		};
		const lit = {
			...scene,
			lights: [...row([0, 6, 0]), ...row([18, 6, 12]), ...row([-14, 6, -10])],
		};
		await view.init(canvas as unknown as HTMLCanvasElement, lit);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		// Far light grid off: the three cascades of 4-, 8- and 16-stud cells
		// fill in a few frames each, where the far ones' take a hundred more.
		const features = { ...onThisDevice(top.features), farLightGrid: false };
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(lit);
		view.setLightGrid(4);
		const inner = view as unknown as {
			gridClock: () => number;
			gridOnlyAll: boolean;
			gridPlan: { fresh: (k: number) => boolean };
			gridOnlyFor: (bits: number) => unknown;
			litBits: () => number;
			building: Set<string>;
		};
		// The fade timed by the test's clock, a 60 Hz frame a frame while it runs.
		let now = 1000;
		let ticking = true;
		inner.gridClock = () => now;
		const pose = (dx: number): Camera => ({
			eye: [60 + dx, 50, 60],
			at: [dx, 0, 0],
			near: 0.5,
			far: 5000,
		});
		const frame = async (camera: Camera) => {
			if (ticking) now += 16;
			view.draw(camera);
			await view.settled();
		};
		const settle = async (camera: Camera) => {
			for (
				let i = 0;
				i < 400 && (i < 4 || view.lightGridFilling() || inner.building.size > 0);
				i++
			) {
				await frame(camera);
				if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
			}
			await view.pipelinesReady();
			// The sky's maps and the reflection cube caught up with the camera.
			for (let i = 0; i < 24; i++) await frame(camera);
			expect(view.lightGridFilling()).toBe(false);
		};
		const shot = async () => {
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return {
				px: await pixels(drawn.device, drawn.texture),
				red: drawn.texture.format.startsWith("bgra") ? 2 : 0,
			};
		};
		const home = pose(0);
		await settle(home);
		const full = await shot();
		await settle(pose(5600));
		// Back, the clock held: every cell filled from here on is stamped now,
		// so none eases in, and the frames show the place with no light
		// objects' light once the sky's maps have caught up.
		ticking = false;
		await frame(home);
		// Every cascade jumped past, cleared, read at once: every lit part
		// drawn with the grid-only pipelines, no per-pixel loop in them.
		expect(inner.gridOnlyAll).toBe(true);
		expect(inner.gridOnlyFor(inner.litBits())).not.toBeNull();
		const popping = () => [0, 1, 2].some((k) => inner.gridPlan.fresh(k));
		expect(popping()).toBe(true);
		for (let i = 0; i < 100 && popping(); i++) await frame(home);
		expect(popping()).toBe(false);
		for (let i = 0; i < 24; i++) await frame(home);
		expect(inner.gridOnlyAll).toBe(true);
		const unlit = await shot();
		const dark = lumaShift(full.px, unlit.px, full.red);
		expect(dark.mean).toBeLessThan(-0.5);
		const luma = (p: Uint8Array, i: number) =>
			0.2126 * p[i + full.red] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2 - full.red];
		// None brighter but by a channel's rounding step (four pixels on Dawn).
		let up = 0;
		for (let i = 0; i < full.px.length; i += 4)
			up = Math.max(up, luma(unlit.px, i) - luma(full.px, i));
		expect(up).toBeLessThan(0.5);
		// Half of GRID_FADE on: between. Most lit pixels each between too; not
		// all, as a cell eases in from the next cascade's light, itself easing
		// in, which can be more than its own where a light's reach ends.
		now += 125;
		await frame(home);
		const easing = await shot();
		const mid = lumaShift(full.px, easing.px, full.red);
		// Half the light, more than half as bright through the display curve.
		expect(mid.mean).toBeLessThan(0);
		expect(mid.mean).toBeGreaterThan(dark.mean * 0.5);
		let changed = 0;
		let between = 0;
		for (let i = 0; i < full.px.length; i += 4) {
			const lo = Math.min(luma(full.px, i), luma(unlit.px, i));
			const hi = Math.max(luma(full.px, i), luma(unlit.px, i));
			if (hi - lo < 2) continue;
			changed++;
			const m = luma(easing.px, i);
			if (m >= lo - 1 && m <= hi + 1) between++;
		}
		expect(between).toBeGreaterThan(changed * 0.9);
		// Eased in: the picture before the jump.
		ticking = true;
		await settle(home);
		const back = await shot();
		const same = lumaShift(full.px, back.px, full.red);
		expect(same).toEqual({ mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 });
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 180_000);

	/**
	 * M103 with a part carrying a Decal and a Texture in front of the camera,
	 * and a MeshPart beside it, slot 0 of the scene's meshes; with the images
	 * and the mesh they name, a sphere in the part's box.
	 */
	async function assetPlace() {
		const { faceImages, SCENE_STRIDE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const { meshFor } = await import("../src/extensions/placeEditor/app/viewport/geometry.js");
		const { scene, lighting } = m103();
		const row = (at: number[], look: number, id: number) => {
			const r = new Float32Array(SCENE_STRIDE);
			r.set([10, 0, 0, 0, 10, 0, 0, 0, 10, ...at]);
			const words = new Uint32Array(r.buffer);
			words[12] = 0xff3080e0;
			words[13] = id;
			words[14] = look;
			return r;
		};
		const add = (kind: "block" | "mesh", r: Float32Array) => {
			const k = scene.kinds[kind];
			const data = new Float32Array((k.count + 1) * SCENE_STRIDE);
			data.set(k.data.subarray(0, k.count * SCENE_STRIDE));
			data.set(r, k.count * SCENE_STRIDE);
			scene.kinds[kind] = { data, count: k.count + 1 };
		};
		add("block", row([-6, 12, 14], 0, 900001));
		// The look's bits 16 up: the row's mesh slot, plus one.
		add("mesh", row([14, 12, -6], 1 << 16, 900002));
		const child = (className: string, asset: string, face: number, more: [string, number][]) =>
			({
				className,
				children: [],
				props: new Map<string, { value: unknown }>([
					["Texture", { value: `rbxassetid://${asset}` }],
					["Face", { value: face }],
					...more.map(([k, v]): [string, { value: unknown }] => [k, { value: v }]),
				]),
			}) as unknown as RbxInstance;
		const part = {
			children: [
				child("Decal", "77", 0, []),
				child("Texture", "78", 2, [
					["StudsPerTileU", 3],
					["StudsPerTileV", 3],
					["Transparency", 0.1],
				]),
			],
		} as unknown as RbxInstance;
		const quads = faceImages(part, 900001, [1, 0, 0, 0, 1, 0, 0, 0, 1], [-6, 12, 14], [10, 10, 10]);
		const place: PlaceScene = {
			...scene,
			images: [...(scene.images ?? []), ...quads.map((q) => ({ ...q, layer: "solid" as const }))],
			meshes: [...(scene.meshes ?? []), { asset: "79" }],
		};
		// A checker, red and white, some texels see-through.
		const image = (seed: number) => {
			const n = 64;
			const data = new Uint8Array(n * n * 4);
			for (let y = 0; y < n; y++)
				for (let x = 0; x < n; x++)
					data.set(
						((x >> 3) + (y >> 3) + seed) & 1
							? [230, 40, 30, 255]
							: [250, 250, 240, (x + y) % 7 === 0 ? 0 : 255],
						(y * n + x) * 4,
					);
			return { width: n, height: n, data } as unknown as ImageBitmap;
		};
		const ball = meshFor("ball");
		const mesh = { vertices: ball.vertices, indices: new Uint32Array(ball.indices) };
		return { place, lighting, images: [image(0), image(1)], mesh };
	}

	/**
	 * A view of assetPlace's place on Dawn at the top quality level, on the
	 * depth path given, timed by the test's clock (gridClock): `frame` a frame
	 * at 60 Hz, or the clock held; `settle` until the light grid, pipelines,
	 * sky maps and reflection cube are done. Images arrive as Dawn takes them:
	 * written, as it has no copy from an ImageBitmap.
	 */
	async function assetView(
		place: PlaceScene,
		lighting: ReturnType<typeof m103>["lighting"],
		depthPath: "full" | "lean",
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		const inner = view as unknown as {
			device: GPUDevice;
			gridClock: () => number;
			building: Set<string>;
			depth: GPUTexture;
			drawFar: (encoder: GPUCommandEncoder) => boolean;
			fades: unknown[];
		};
		const queue = inner.device.queue;
		(queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
			from: { source: { width: number; data: Uint8Array } },
			to: Parameters<GPUQueue["writeTexture"]>[0],
			size: [number, number],
		) => queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, size);
		view.resize(WIDTH, HEIGHT);
		view.setDepthPath(depthPath);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(place);
		const clock = { now: 1000, ticking: true };
		inner.gridClock = () => clock.now;
		const camera: Camera = { eye: [40, 30, 40], at: [0, 8, 0], near: 0.5, far: 5000 };
		const frame = async () => {
			if (clock.ticking) clock.now += 16;
			view.draw(camera);
			await view.settled();
		};
		const settle = async () => {
			for (
				let i = 0;
				i < 400 && (i < 4 || view.lightGridFilling() || inner.building.size > 0);
				i++
			) {
				await frame();
				if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 24; i++) await frame();
		};
		const shot = async () => {
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return {
				px: await pixels(drawn.device, drawn.texture),
				red: drawn.texture.format.startsWith("bgra") ? 2 : 0,
			};
		};
		return { view, inner, clock, frame, settle, shot };
	}

	/**
	 * A Decal's and a Texture's image arriving once the place is on the
	 * screen eases in over its face in GRID_FADE (7 Dec 2026): none of it the
	 * frame it comes, halfway each pixel between the face and the image,
	 * then the picture of the image there from the start, to the byte, with
	 * as many draws.
	 */
	it("eases an arriving image in over its face, to the picture drawn with it from the start", async () => {
		const { place, lighting, images } = await assetPlace();
		const from = await assetView(place, lighting, "full");
		from.view.setImage("77", images[0]);
		from.view.setImage("78", images[1]);
		await from.settle();
		const start = await from.shot();
		const startDraws = from.view.stats().draws;
		const a = await assetView(place, lighting, "full");
		await a.settle();
		const before = await a.shot();
		a.clock.ticking = false;
		a.view.setImage("77", images[0]);
		a.view.setImage("78", images[1]);
		await a.frame();
		// The frame it arrives: none of it yet, no flash.
		const none = await a.shot();
		expect(lumaShift(before.px, none.px, before.red).max).toBe(0);
		a.clock.now += 125;
		await a.frame();
		const half = await a.shot();
		a.clock.ticking = true;
		await a.settle();
		const after = await a.shot();
		// In, and as drawn from the start: the same bytes, the same draws.
		expect(lumaShift(start.px, after.px, start.red)).toEqual({
			mean: 0,
			darker: 0,
			brighter: 0,
			p50: 0,
			p95: 0,
			p99: 0,
			max: 0,
		});
		expect(a.view.stats().draws).toBe(startDraws);
		// Halfway: every channel between the face's and the image's, but for
		// a step of rounding, and most of the pixels the image changes off both.
		let changed = 0;
		let between = 0;
		let off = 0;
		for (let i = 0; i < before.px.length; i += 4) {
			let differs = false;
			let inside = true;
			let neither = true;
			for (let c = 0; c < 3; c++) {
				const lo = Math.min(before.px[i + c], after.px[i + c]);
				const hi = Math.max(before.px[i + c], after.px[i + c]);
				const m = half.px[i + c];
				if (hi - lo > 2) differs = true;
				if (m < lo - 1 || m > hi + 1) inside = false;
				if (m === before.px[i + c] || m === after.px[i + c]) neither = false;
			}
			if (!differs) continue;
			changed++;
			if (inside) between++;
			if (neither) off++;
		}
		expect(changed).toBeGreaterThan(500);
		expect(between).toBe(changed);
		expect(off).toBeGreaterThan(changed * 0.8);
		for (const v of [from.view, a.view]) {
			await v.gone();
			expect(v.gpuErrors()).toEqual([]);
			v.destroy();
		}
	}, 180_000);

	/**
	 * The images' depth drawn by texture (6 Dec 2026): a row of parts, each
	 * with a Decal and two Textures of one image, the Textures one after the
	 * other in the buffer; farthest first, nearly every quad was its own draw.
	 * By texture, fewer draws and the same picture to the byte, on both depth
	 * paths.
	 */
	for (const depthPath of ["full", "lean"] as const)
		it(`draws the images' depth by texture, the picture unchanged, ${depthPath} depth path`, async () => {
			const { faceImages, SCENE_STRIDE } = await import(
				"../src/extensions/placeEditor/core/scene.js"
			);
			const { place, lighting, images } = await assetPlace();
			const blocks = place.kinds.block;
			const extra: Float32Array[] = [];
			const quads: NonNullable<PlaceScene["images"]> = [];
			const child = (className: string, asset: string, face: number) =>
				({
					className,
					children: [],
					props: new Map<string, { value: unknown }>([
						["Texture", { value: `rbxassetid://${asset}` }],
						["Face", { value: face }],
					]),
				}) as unknown as RbxInstance;
			for (let k = 0; k < 6; k++) {
				const at = [-30 + k * 9, 4, -12 + k * 5];
				const r = new Float32Array(SCENE_STRIDE);
				r.set([6, 0, 0, 0, 6, 0, 0, 0, 6, ...at]);
				const words = new Uint32Array(r.buffer);
				words[12] = 0xff80a0c0;
				words[13] = 910000 + k;
				extra.push(r);
				const part = {
					children: [child("Decal", "77", 1), child("Texture", "78", 0), child("Texture", "78", 2)],
				} as unknown as RbxInstance;
				const found = faceImages(part, 910000 + k, [1, 0, 0, 0, 1, 0, 0, 0, 1], at, [6, 6, 6]);
				quads.push(...found.map((q) => ({ ...q, layer: "solid" as const })));
			}
			const data = new Float32Array((blocks.count + extra.length) * SCENE_STRIDE);
			data.set(blocks.data.subarray(0, blocks.count * SCENE_STRIDE));
			extra.forEach((r, k) => data.set(r, (blocks.count + k) * SCENE_STRIDE));
			const many: PlaceScene = {
				...place,
				kinds: { ...place.kinds, block: { data, count: blocks.count + extra.length } },
				images: [...(place.images ?? []), ...quads],
			};
			const drawn = async (how: "farthest" | "texture") => {
				const a = await assetView(many, lighting, depthPath);
				const inner = a.view as unknown as {
					byTexture: (order: readonly number[]) => readonly number[];
				};
				// The images by texture off (on by default since canary.291): this is the depth alone.
				a.view.setRender({
					...DEFAULT_RENDER,
					features: {
						...onThisDevice(qualityLevel(TOP_LEVEL).features),
						imagesByTextureTest: false,
					},
				});
				// As before: the depth farthest first, as the colour is laid.
				if (how === "farthest") inner.byTexture = (order) => order;
				a.view.setImage("77", images[0]);
				a.view.setImage("78", images[1]);
				await a.settle();
				const shot = await a.shot();
				const draws = a.view.stats().draws;
				await a.view.gone();
				expect(a.view.gpuErrors()).toEqual([]);
				a.view.destroy();
				return { ...shot, draws };
			};
			const farthest = await drawn("farthest");
			const texture = await drawn("texture");
			const same = { mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 };
			expect(lumaShift(farthest.px, texture.px, farthest.red)).toEqual(same);
			expect(texture.draws).toBeLessThan(farthest.draws);
		}, 240_000);

	/**
	 * The test switch imagesByTextureTest (7 Dec 2026): a row of blocks, each
	 * with a Decal and two Textures; a block with a Decal and a see-through
	 * Texture stacked on one face; in front of it a Texture on a part that is
	 * not drawn, and a see-through part's Decal. By texture, the same picture
	 * to the byte in fewer draws; the stack in ZIndex order, which with the
	 * switch off is ignored; and an arriving image eased in as before.
	 */
	it("draws images by texture with the switch, stacks in ZIndex order, fades as before", async () => {
		const { faceImages, SCENE_STRIDE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const { place, lighting, images } = await assetPlace();
		const child = (className: string, asset: string, face: number, more: [string, number][] = []) =>
			({
				className,
				children: [],
				props: new Map<string, { value: unknown }>([
					["Texture", { value: `rbxassetid://${asset}` }],
					["Face", { value: face }],
					...more.map(([k, v]): [string, { value: unknown }] => [k, { value: v }]),
				]),
			}) as unknown as RbxInstance;
		const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
		const blockRow = (at: number[], size: number, id: number) => {
			const r = new Float32Array(SCENE_STRIDE);
			r.set([size, 0, 0, 0, size, 0, 0, 0, size, ...at]);
			const words = new Uint32Array(r.buffer);
			words[12] = 0xff80a0c0;
			words[13] = id;
			return r;
		};
		const sceneWith = (stack: RbxInstance[]): PlaceScene => {
			const blocks = place.kinds.block;
			const rows: Float32Array[] = [];
			const quads: NonNullable<PlaceScene["images"]> = [];
			const solid = (found: ReturnType<typeof faceImages>) =>
				quads.push(...found.map((q) => ({ ...q, layer: "solid" as const })));
			for (let k = 0; k < 6; k++) {
				const at = [-30 + k * 9, 4, -12 + k * 5];
				rows.push(blockRow(at, 6, 940000 + k));
				const part = {
					children: [child("Decal", "77", 1), child("Texture", "78", 2), child("Texture", "78", 0)],
				} as unknown as RbxInstance;
				solid(faceImages(part, 940000 + k, I, at, [6, 6, 6]));
			}
			// The stack, on the block's +Z face, towards the camera.
			rows.push(blockRow([-10, 4, 22], 6, 940010));
			solid(
				faceImages(
					{ children: stack } as unknown as RbxInstance,
					940010,
					I,
					[-10, 4, 22],
					[6, 6, 6],
				),
			);
			// In front of it, on a part that is not drawn: a Texture, and a see-through part's Decal.
			const floating = { children: [child("Texture", "77", 2)] } as unknown as RbxInstance;
			solid(faceImages(floating, 940011, I, [-11, 4, 25.5], [3, 3, 0.4]));
			const glassy = {
				children: [child("Decal", "78", 2, [["Transparency", 0.3]])],
			} as unknown as RbxInstance;
			quads.push(
				...faceImages(glassy, 940012, I, [-9.5, 4.5, 26.5], [3, 3, 0.4]).map((q) => ({
					...q,
					layer: "seeThrough" as const,
				})),
			);
			const data = new Float32Array((blocks.count + rows.length) * SCENE_STRIDE);
			data.set(blocks.data.subarray(0, blocks.count * SCENE_STRIDE));
			rows.forEach((r, k) => data.set(r, (blocks.count + k) * SCENE_STRIDE));
			return {
				...place,
				kinds: { ...place.kinds, block: { data, count: blocks.count + rows.length } },
				images: [...(place.images ?? []), ...quads],
			};
		};
		const see = ["Transparency", 0.4] as [string, number];
		// In the children's order, as Studio draws a stack of equal ZIndex.
		const plain = sceneWith([child("Decal", "77", 2), child("Texture", "78", 2, [see])]);
		// The other way round in the tree, ZIndex putting them back.
		const ranked = sceneWith([
			child("Texture", "78", 2, [see, ["ZIndex", 2]]),
			child("Decal", "77", 2, [["ZIndex", 1]]),
		]);
		const features = onThisDevice(qualityLevel(TOP_LEVEL).features);
		const drawn = async (scene: PlaceScene, on: boolean) => {
			const a = await assetView(scene, lighting, "full");
			a.view.setRender({ ...DEFAULT_RENDER, features: { ...features, imagesByTextureTest: on } });
			a.view.setImage("77", images[0]);
			a.view.setImage("78", images[1]);
			await a.settle();
			const shot = await a.shot();
			const draws = a.view.stats().draws;
			await a.view.gone();
			expect(a.view.gpuErrors()).toEqual([]);
			a.view.destroy();
			return { ...shot, draws };
		};
		const same = { mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 };
		const off = await drawn(plain, false);
		const on = await drawn(plain, true);
		expect(lumaShift(off.px, on.px, off.red)).toEqual(same);
		expect(on.draws).toBeLessThan(off.draws);
		// ZIndex orders the stack with the switch on: as the plain one.
		const rankedOn = await drawn(ranked, true);
		expect(lumaShift(on.px, rankedOn.px, on.red)).toEqual(same);
		// With it off, the tree's order, as before: the stack the other way up.
		const rankedOff = await drawn(ranked, false);
		expect(lumaShift(on.px, rankedOff.px, on.red).max).toBeGreaterThan(0);
		// Settings' Texture compression, Automatic by default: Dawn here reads
		// no ASTC, so the images are kept as they came and drawn as before.
		const packed = await (async () => {
			const b = await assetView(plain, lighting, "full");
			expect(b.view.compressImages).toBe(true);
			b.view.setRender({
				...DEFAULT_RENDER,
				features: { ...features, imagesByTextureTest: true },
			});
			b.view.setImage("77", images[0]);
			b.view.setImage("78", images[1]);
			await b.settle();
			const shot = await b.shot();
			await b.view.gone();
			expect(b.view.gpuErrors()).toEqual([]);
			const held = (b.view as unknown as { imageGroups: Map<string, { astc: boolean }> })
				.imageGroups;
			expect([...held.values()].map((h) => h.astc)).toEqual([false, false]);
			b.view.destroy();
			return shot;
		})();
		expect(lumaShift(on.px, packed.px, on.red)).toEqual(same);
		// An image arriving with the place on the screen eases in, by texture too.
		const a = await assetView(plain, lighting, "full");
		a.view.setRender({ ...DEFAULT_RENDER, features: { ...features, imagesByTextureTest: true } });
		await a.settle();
		const before = await a.shot();
		a.clock.ticking = false;
		a.view.setImage("77", images[0]);
		a.view.setImage("78", images[1]);
		await a.frame();
		expect(lumaShift(before.px, (await a.shot()).px, before.red).max).toBe(0);
		a.clock.now += 125;
		await a.frame();
		const half = await a.shot();
		a.clock.ticking = true;
		await a.settle();
		const after = await a.shot();
		expect(lumaShift(on.px, after.px, on.red)).toEqual(same);
		// Halfway: between the face's and the images' where they change the picture.
		let changed = 0;
		let between = 0;
		for (let i = 0; i < before.px.length; i += 4) {
			let differs = false;
			let inside = true;
			for (let c = 0; c < 3; c++) {
				const lo = Math.min(before.px[i + c], after.px[i + c]);
				const hi = Math.max(before.px[i + c], after.px[i + c]);
				if (hi - lo > 2) differs = true;
				if (half.px[i + c] < lo - 1 || half.px[i + c] > hi + 1) inside = false;
			}
			if (!differs) continue;
			changed++;
			if (inside) between++;
		}
		// But a few where the stack's two images, each halfway, are not between.
		expect(changed).toBeGreaterThan(500);
		expect(between).toBeGreaterThan(changed * 0.99);
		await a.view.gone();
		expect(a.view.gpuErrors()).toEqual([]);
		a.view.destroy();
	}, 300_000);

	/**
	 * The test switch runsJoinedTest (6 Dec 2026): runs of parts frustum
	 * culling keeps are joined across the few parts out of view between them,
	 * as WebGL2 joins them. Those parts are clipped, so the picture is the
	 * same to the byte, in fewer draws, on both depth paths.
	 */
	for (const depthPath of ["full", "lean"] as const)
		it(`joins culled runs across parts out of view, the picture unchanged, ${depthPath} depth path`, async () => {
			const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
			const { place: one, lighting, images } = await assetPlace();
			// A floor of small blocks all round, in chunks of 16 (CHUNK_CELL 32,
			// 8 studs apart), much of it beside or behind the camera.
			const blocks = one.kinds.block;
			const side = 50;
			const count = blocks.count + side * side;
			const data = new Float32Array(count * SCENE_STRIDE);
			data.set(blocks.data.subarray(0, blocks.count * SCENE_STRIDE));
			const words = new Uint32Array(data.buffer);
			for (let k = 0; k < side * side; k++) {
				const o = (blocks.count + k) * SCENE_STRIDE;
				const x = -196 + (k % side) * 8;
				const z = -196 + Math.floor(k / side) * 8;
				data.set([3, 0, 0, 0, 1, 0, 0, 0, 3, x, 0.5, z], o);
				words[o + 12] = 0xff909090 + ((k & 7) << 4);
				words[o + 13] = 920000 + k;
			}
			const place: PlaceScene = { ...one, kinds: { ...one.kinds, block: { data, count } } };
			const drawn = async (joined: boolean) => {
				const a = await assetView(place, lighting, depthPath);
				// On by default since canary.291: set either way here.
				a.view.setRender({
					...DEFAULT_RENDER,
					features: { ...onThisDevice(qualityLevel(TOP_LEVEL).features), runsJoinedTest: joined },
				});
				a.view.setImage("77", images[0]);
				a.view.setImage("78", images[1]);
				await a.settle();
				const shot = await a.shot();
				const { draws, culled } = a.view.stats();
				await a.view.gone();
				expect(a.view.gpuErrors()).toEqual([]);
				a.view.destroy();
				return { ...shot, draws, culled };
			};
			const plain = await drawn(false);
			const joined = await drawn(true);
			// Culling leaves parts out here, and joining draws some of them again.
			const [shown, all, more] = [plain.culled?.drawn, plain.culled?.of, joined.culled?.drawn];
			expect(shown).toBeLessThan(all ?? 0);
			expect(more).toBeGreaterThan(shown ?? Number.POSITIVE_INFINITY);
			expect(joined.draws).toBeLessThan(plain.draws);
			expect(lumaShift(plain.px, joined.px, plain.red)).toEqual({
				mean: 0,
				darker: 0,
				brighter: 0,
				p50: 0,
				p95: 0,
				p99: 0,
				max: 0,
			});
		}, 240_000);

	/**
	 * A mesh arriving once its MeshPart's box is on the screen dissolves in
	 * over the box in GRID_FADE (7 Dec 2026), a screen door: halfway, each
	 * pixel the box's or the mesh's as the Bayer step says, in colour and in
	 * depth, never both blended or neither; then the mesh drawn from the
	 * start, to the byte, with as many draws. On both depth paths.
	 */
	for (const depthPath of ["full", "lean"] as const)
		it(`dissolves an arriving mesh in over its box, ${depthPath} depth path`, async () => {
			const { bayerStep } = await import("../src/extensions/placeEditor/app/viewport/view.js");
			const { place, lighting, mesh } = await assetPlace();
			const from = await assetView(place, lighting, depthPath);
			from.view.setMeshes(new Map([[0, mesh]]));
			await from.settle();
			const start = await from.shot();
			const startDraws = from.view.stats().draws;
			const a = await assetView(place, lighting, depthPath);
			await a.settle();
			const restDraws = a.view.stats().draws;
			// The frame's depth as drawFar leaves it, the fades' screen door in it.
			const depthOf = async () => {
				const d = a.inner.device;
				const encoder = d.createCommandEncoder();
				a.inner.drawFar(encoder);
				const row = Math.ceil((WIDTH * 4) / 256) * 256;
				const buffer = d.createBuffer({
					size: row * HEIGHT,
					usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
				});
				encoder.copyTextureToBuffer(
					{ texture: a.inner.depth, aspect: "depth-only" },
					{ buffer, bytesPerRow: row },
					[WIDTH, HEIGHT],
				);
				d.queue.submit([encoder.finish()]);
				await buffer.mapAsync(GPUMapMode.READ);
				const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
				buffer.unmap();
				buffer.destroy();
				const out = new Float32Array(WIDTH * HEIGHT);
				for (let y = 0; y < HEIGHT; y++)
					out.set(new Float32Array(bytes.buffer, y * row, WIDTH), y * WIDTH);
				return out;
			};
			// Held at the moment it arrives while the sky's maps and the cube
			// take the mesh in (every pass but the camera's own has it at once):
			// the box whole.
			a.clock.ticking = false;
			a.view.setMeshes(new Map([[0, mesh]]));
			for (let i = 0; i < 30; i++) await a.frame();
			expect(a.inner.fades.length).toBe(1);
			const box = await a.shot();
			const boxDepth = depthPath === "full" ? await depthOf() : null;
			a.clock.now += 125;
			await a.frame();
			const half = await a.shot();
			const halfDepth = depthPath === "full" ? await depthOf() : null;
			// Two more draws a pass that draws it, for the fade's parts alone.
			expect(a.view.stats().draws).toBeGreaterThan(restDraws);
			a.clock.now += 125;
			await a.frame();
			expect(a.inner.fades.length).toBe(0);
			const done = await a.shot();
			const doneDepth = depthPath === "full" ? await depthOf() : null;
			// Halfway, each pixel the box's or the mesh's, as its Bayer step says.
			let differ = 0;
			let wrong = 0;
			let wrongDepth = 0;
			let meshSide = 0;
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					const p = y * WIDTH + x;
					const i = p * 4;
					const shows = bayerStep(x, y) < 8 ? done : box;
					if (
						half.px[i] !== shows.px[i] ||
						half.px[i + 1] !== shows.px[i + 1] ||
						half.px[i + 2] !== shows.px[i + 2]
					)
						wrong++;
					if (boxDepth && doneDepth && halfDepth) {
						const want = bayerStep(x, y) < 8 ? doneDepth[p] : boxDepth[p];
						if (halfDepth[p] !== want) wrongDepth++;
					}
					if (box.px[i] !== done.px[i] || box.px[i + 1] !== done.px[i + 1]) {
						differ++;
						if (bayerStep(x, y) < 8) meshSide++;
					}
				}
			expect(differ).toBeGreaterThan(300);
			expect(meshSide).toBeGreaterThan(differ * 0.3);
			expect(wrong).toBe(0);
			expect(wrongDepth).toBe(0);
			// Done: the mesh drawn from the start, the same bytes and draws.
			await a.settle();
			const after = await a.shot();
			expect(lumaShift(start.px, after.px, start.red)).toEqual({
				mean: 0,
				darker: 0,
				brighter: 0,
				p50: 0,
				p95: 0,
				p99: 0,
				max: 0,
			});
			expect(a.view.stats().draws).toBe(startDraws);
			for (const v of [from.view, a.view]) {
				await v.gone();
				expect(v.gpuErrors()).toEqual([]);
				v.destroy();
			}
		}, 180_000);

	/**
	 * Still frames drawn for moving particles alone keep the glow's source as
	 * the last frame drew it (glow review item 1): the same picture, the source
	 * not drawn again; a setter, or a frame that is not still, draws it again.
	 */
	it("holds the glow's source on still frames, and draws it again after a change", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		// A Neon part beside the camera's view: something to glow.
		const neon = { ...scene, kinds: { ...scene.kinds } };
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const kind = (Object.keys(scene.kinds) as (keyof typeof scene.kinds)[]).find(
			(k) => scene.kinds[k].count > 0,
		);
		expect(kind).toBeDefined();
		if (kind) {
			const data = scene.kinds[kind].data.slice();
			new Uint32Array(data.buffer)[14] =
				(new Uint32Array(data.buffer)[14] & ~255) | MATERIALS.findIndex((m) => m.name === "Neon");
			neon.kinds[kind] = { data, count: scene.kinds[kind].count };
		}
		await view.init(canvas as unknown as HTMLCanvasElement, neon);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		view.setScene(neon);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const frames = async (n: number, still: boolean) => {
			for (let i = 0; i < n; i++) {
				view.draw(camera, still);
				await view.settled();
			}
		};
		const building = (view as unknown as { building: Set<string> }).building;
		for (let i = 0; i < 200 && building.size > 0; i++) {
			await frames(1, false);
			await new Promise((r) => setTimeout(r, 25));
		}
		// The pipelines for these switches built (the place is held only once they draw it).
		await frames(1, false);
		await view.pipelinesReady();
		await frames(30, false);
		const pixels = async () => {
			const drawn = current();
			if (!drawn) return new Uint8Array(0);
			const { texture, device } = drawn;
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
			const out = new Uint8Array(buffer.getMappedRange().slice(0));
			buffer.unmap();
			buffer.destroy();
			return out;
		};
		const fresh = await pixels();
		const before = view.redraws().glowSources ?? 0;
		const placesBefore = view.redraws().placesHeld ?? 0;
		// The controller gives the depth paths every frame: the same ones keep it held.
		for (let i = 0; i < 4; i++) {
			view.setDepthPath("auto", "auto");
			await frames(1, true);
		}
		// Held: not drawn again, and the frame the same. The place too, from
		// the second still frame (the first keeps it).
		expect((view.redraws().glowSources ?? 0) - before).toBe(0);
		expect((view.redraws().placesHeld ?? 0) - placesBefore).toBe(3);
		const held = await pixels();
		let differ = 0;
		for (let i = 0; i < fresh.length; i++) if (Math.abs(fresh[i] - held[i]) > 2) differ++;
		expect(differ).toBe(0);
		// A setter, then a still frame: drawn again.
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		await frames(1, true);
		expect((view.redraws().glowSources ?? 0) - before).toBe(1);
		// A frame that is not still: drawn again too.
		await frames(1, false);
		expect((view.redraws().glowSources ?? 0) - before).toBe(2);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * The soft cascade past the sharp ones (Levels 10 to 16): its layer of the
	 * sun's maps made only while the level has one, drawn and read with no
	 * GPU error, and gone again at a level without.
	 */
	it("makes the soft cascade's layer only at the levels with one", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const layers = () => (view as unknown as { sunMaps: GPUTexture }).sunMaps.depthOrArrayLayers;
		for (const [level, want] of [
			[13, 4],
			[21, 3],
			[10, 4],
		] as const) {
			const q = qualityLevel(level);
			view.setShadowMap(q.shadowMap);
			view.setQuality(viewQuality(q, 1));
			view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(q.features) });
			view.setLighting(litFor(lighting, onThisDevice(q.features)));
			for (let i = 0; i < 3; i++) {
				view.draw(camera);
				await view.settled();
			}
			expect(layers()).toBe(want);
		}
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * Particles worked out in the vertex shader from the emitter table
	 * (emitterTable): drawn with no GPU error, in front of the camera, for
	 * each Orientation, with ZOffset and a flipbook.
	 */
	it("draws particles from the emitter table", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const emitter = (orientation: number, x: number): SceneEmitter => ({
			id: 1,
			frame: { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], position: [x, 300, 0] },
			box: [4, 4, 4],
			shape: 0,
			shapeStyle: 0,
			shapeInOut: 0,
			shapePartial: 1,
			direction: 1,
			rate: 50,
			lifetime: [2, 2] as [number, number],
			speed: [1, 2] as [number, number],
			spread: [20, 20] as [number, number],
			acceleration: [0, 0, 0],
			drag: 0,
			rotation: [0, 90] as [number, number],
			rotSpeed: [0, 0] as [number, number],
			size: [
				[0, 1, 0.5],
				[1, 2, 0],
			],
			transparency: [
				[0, 0, 0],
				[1, 0.5, 0],
			],
			squash: [
				[0, 0.5, 0],
				[1, -0.5, 0],
			],
			color: [
				[0, 1, 0.2, 0.2, 0],
				[1, 0.2, 1, 0.2, 0],
			],
			lightEmission: orientation === 3 ? 1 : 0,
			lightInfluence: 0,
			brightness: 2,
			orientation,
			zOffset: orientation === 1 ? 1 : 0,
			timeScale: 1,
			flipbook: {
				layout: orientation === 2 ? 1 : 0,
				columns: 2,
				rows: 2,
				mode: 3,
				framerate: [10, 10] as [number, number],
				startRandom: true,
			},
		});
		const lit = {
			...scene,
			effects: { beams: [], emitters: [0, 1, 2, 3].map((o) => emitter(o, o * 6 - 9)) },
		};
		await view.init(canvas as unknown as HTMLCanvasElement, lit);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		const camera: Camera = { eye: [0, 300, 30], at: [0, 300, 0], near: 0.5, far: 5000 };
		const frame = async (scene: PlaceScene) => {
			view.setScene(scene);
			for (let i = 0; i < 4; i++) {
				view.draw(camera);
				await view.settled();
			}
			await view.pipelinesReady();
			for (let i = 0; i < 3; i++) {
				view.draw(camera);
				await view.settled();
			}
			const drawn = current();
			if (!drawn) return new Uint8Array(0);
			const { texture, device } = drawn;
			const bytes = Math.ceil((texture.width * 4) / 256) * 256;
			const buffer = device.createBuffer({
				size: bytes * texture.height,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
				texture.width,
				texture.height,
			]);
			device.queue.submit([encoder.finish()]);
			await buffer.mapAsync(GPUMapMode.READ);
			const out = new Uint8Array(buffer.getMappedRange().slice(0));
			buffer.unmap();
			buffer.destroy();
			return out;
		};
		const withFx = await frame(lit);
		const without = await frame({ ...scene, effects: undefined });
		let differ = 0;
		for (let k = 0; k < withFx.length; k++) if (Math.abs(withFx[k] - without[k]) > 8) differ++;
		// A good few pixels of the 64,000: the particles are there.
		expect(differ).toBeGreaterThan(400);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * The test switch particlesGpuTest: particles born into rings on the GPU
	 * (written into their slots by queue writes), moved and drawn there by vsRing. Drawn where the CPU
	 * sim draws them, as many, as spread and as lit, full size and at half
	 * size, with no GPU error; and the births in the GPU's slots are the sim's.
	 */
	it("draws particles kept on the GPU as the CPU sim draws them", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { RING_SLOT } = await import(
			"../src/extensions/placeEditor/app/viewport/particlesGpu.js"
		);
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const emitter = (k: number): SceneEmitter => ({
			id: k + 1,
			frame: { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], position: [k * 7 - 17, 296, 0] },
			box: [3, 1, 3],
			shape: k % 2,
			shapeStyle: 0,
			shapeInOut: 0,
			shapePartial: 1,
			direction: 1,
			rate: 60,
			lifetime: [1.5, 2.5] as [number, number],
			speed: [2, 4] as [number, number],
			spread: [25, 25] as [number, number],
			acceleration: k === 2 ? [0, -3, 0] : [0, 0, 0],
			drag: k === 3 ? 0.6 : 0,
			rotation: [0, 90] as [number, number],
			rotSpeed: [-30, 30] as [number, number],
			size: [
				[0, 0.8, 0.2],
				[1, 1.4, 0],
			],
			transparency: [
				[0, 0.1, 0],
				[1, 0.6, 0],
			],
			squash: [
				[0, 0, 0],
				[1, 0, 0],
			],
			color: [
				[0, 1, 0.6, 0.2, 0],
				[1, 0.3, 0.6, 1, 0],
			],
			lightEmission: k === 5 ? 1 : 0,
			// Lit by the place's light: Ambient raised, these come out brighter.
			lightInfluence: k < 3 ? 1 : 0,
			brightness: 1,
			orientation: k % 4,
			zOffset: 0,
			timeScale: 1,
			flipbook: {
				layout: 0,
				columns: 1,
				rows: 1,
				mode: 0,
				framerate: [1, 1] as [number, number],
				startRandom: false,
			},
		});
		const lit = { ...scene, effects: { beams: [], emitters: [0, 1, 2, 3, 4, 5].map(emitter) } };
		await view.init(canvas as unknown as HTMLCanvasElement, lit);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		const light = litFor(lighting, onThisDevice(top.features));
		const bright = { ...light, ambient: light.ambient.map((c) => c + 0.6) };
		const camera: Camera = { eye: [0, 300, 40], at: [0, 300, 0], near: 0.5, far: 5000 };
		const inner = view as unknown as {
			building: Set<string>;
			effects: {
				ringLast: { bytes: number; writes: number; segments: number; born: number };
				ringSlots: GPUBuffer | null;
				sim: { slots: number };
				last: { draws: number; particles: number };
			};
			fxLayer: GPUTexture | null;
		};
		const read = async () => {
			const drawn = current();
			if (!drawn) return new Uint8Array(0);
			return pixels(drawn.device, drawn.texture);
		};
		/** A frame with the switch as asked, after the pipelines it wants are built. */
		const frame = async (s: PlaceScene, gpu: boolean, l: typeof light = light, still = false) => {
			view.setRender({
				...DEFAULT_RENDER,
				features: { ...onThisDevice(top.features), particlesGpuTest: gpu },
			});
			view.setLighting(l);
			view.setScene(s);
			for (let i = 0; i < 200; i++) {
				view.draw(camera, still);
				await view.settled();
				if (inner.building.size === 0 && i >= 3) break;
				await new Promise((r) => setTimeout(r, 10));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 3; i++) {
				view.draw(camera, still);
				await view.settled();
			}
			return read();
		};
		/** Where the effects changed the picture: how many pixels, their middle and spread, and their brightness added. */
		const shape = (a: Uint8Array, b: Uint8Array) => {
			const xs: number[] = [];
			const ys: number[] = [];
			let added = 0;
			for (let i = 0; i < a.length; i += 4) {
				const d = [0, 1, 2].map((c) => b[i + c] - a[i + c]);
				if (Math.max(...d.map(Math.abs)) <= 8) continue;
				xs.push((i / 4) % WIDTH);
				ys.push(Math.floor(i / 4 / WIDTH));
				added += d[0] + d[1] + d[2];
			}
			const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
			const sd = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)));
			return { n: xs.length, x: mean(xs), y: mean(ys), sx: sd(xs), sy: sd(ys), added };
		};
		const bare = { ...scene, effects: undefined };
		const plain = await frame(bare, false);
		const cpu = shape(plain, await frame(lit, false));
		const cpuCount = inner.effects.last.particles;
		const gpu = shape(plain, await frame(lit, true));
		const gpuCount = inner.effects.last.particles;
		// The births go in as queue writes, in runs: nothing is submitted from
		// inside the effects' draw, which runs in the frame's open render pass.
		{
			const effects = inner.effects as unknown as { draw: (...a: unknown[]) => void };
			const queue = current()?.device.queue;
			expect(queue).toBeDefined();
			const q = queue as GPUQueue;
			const submit = q.submit;
			const draw = effects.draw;
			let inDraw = false;
			let submitsInDraw = 0;
			let born = 0;
			let writes = 0;
			q.submit = function (this: GPUQueue, buffers: Iterable<GPUCommandBuffer>) {
				if (inDraw) submitsInDraw++;
				return submit.call(this, buffers);
			};
			effects.draw = function (this: unknown, ...a: unknown[]) {
				inDraw = true;
				try {
					return draw.apply(this, a);
				} finally {
					inDraw = false;
				}
			};
			try {
				for (let i = 0; i < 10 && born === 0; i++) {
					view.draw(camera);
					await view.settled();
					born = inner.effects.ringLast.born;
					writes = inner.effects.ringLast.writes;
				}
			} finally {
				q.submit = submit;
				effects.draw = draw;
			}
			expect(born).toBeGreaterThan(0);
			expect(writes).toBeGreaterThan(0);
			expect(writes).toBeLessThanOrEqual(born);
			expect(submitsInDraw).toBe(0);
		}
		// Drawn: the GPU path built and ran, its births scattered and its rings drawn.
		expect(
			gpu.n,
			JSON.stringify({
				e: view.gpuErrors(),
				b: [...inner.building],
				r: inner.effects.ringLast,
				l: inner.effects.last,
				cpu,
			}),
		).toBeGreaterThan(400);
		expect(inner.effects.last.draws).toBeGreaterThan(0);
		expect(inner.effects.ringLast.segments).toBe(6);
		// As many alive, covering as much, in the same place and spread.
		expect(Math.abs(gpuCount - cpuCount) / cpuCount).toBeLessThan(0.1);
		expect(Math.abs(gpu.n - cpu.n) / cpu.n).toBeLessThan(0.15);
		expect(Math.abs(gpu.x - cpu.x)).toBeLessThan(6);
		expect(Math.abs(gpu.y - cpu.y)).toBeLessThan(6);
		expect(Math.abs(gpu.sx - cpu.sx) / cpu.sx).toBeLessThan(0.15);
		expect(Math.abs(gpu.sy - cpu.sy) / cpu.sy).toBeLessThan(0.15);
		expect(Math.abs(gpu.added - cpu.added) / Math.abs(cpu.added)).toBeLessThan(0.2);
		// Lit: Ambient raised brightens them as it does the CPU sim's.
		const plainBright = await frame(bare, false, bright);
		const gpuBright = shape(plainBright, await frame(lit, true, bright));
		const cpuBright = shape(plainBright, await frame(lit, false, bright));
		const lift = [gpuBright.added - gpu.added, cpuBright.added - cpu.added];
		expect(lift[0]).toBeGreaterThan(0);
		expect(Math.abs(lift[0] - lift[1]) / lift[1]).toBeLessThan(0.3);
		// The slots as the GPU holds them: as many born as the sim counts alive at least.
		await frame(lit, true);
		const slots = inner.effects.ringSlots;
		expect(slots).not.toBeNull();
		if (slots) {
			const d = current()?.device as GPUDevice;
			const size = inner.effects.sim.slots * RING_SLOT * 4;
			const copy = d.createBuffer({
				size,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = d.createCommandEncoder();
			encoder.copyBufferToBuffer(slots, 0, copy, 0, size);
			d.queue.submit([encoder.finish()]);
			await copy.mapAsync(GPUMapMode.READ);
			const words = new Float32Array(copy.getMappedRange().slice(0));
			copy.unmap();
			copy.destroy();
			let filled = 0;
			for (let s = 0; s < inner.effects.sim.slots; s++) if (words[s * RING_SLOT + 8] > 0) filled++;
			expect(filled).toBeGreaterThanOrEqual(inner.effects.last.particles);
		}
		// Half size (Particle resolution Half, laid over an offscreen frame, here
		// a BlurEffect's): drawn there too.
		view.setParticleHalf(true);
		const blurred = { ...light, post: { ...light.post, blur: 2 } };
		const plainHalf = await frame(bare, true, blurred, true);
		const half = shape(plainHalf, await frame(lit, true, blurred, true));
		expect(inner.fxLayer).not.toBeNull();
		expect(half.n).toBeGreaterThan(400);
		expect(inner.effects.ringLast.segments).toBe(6);
		view.setParticleHalf(false);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 180_000);

	/**
	 * Glow at a quarter of the view (glowCoarse, as at an iPad's Native): a
	 * Neon bar five pixels thin moved down a pixel at a time across two of the
	 * source's 4 by 4 blocks glows the same at each step (glow review item 6).
	 * One sample a block weighed only its middle four texels, so the bar's glow
	 * came and went by a third as it crossed them. (Thinner than GLOW_THIN's
	 * start, a bar gives off no glow at all.)
	 */
	// Both ways: as before, and with the glow's source drawn in the place's
	// pass (glowMrtTest), which only the lean path's moving frames do.
	for (const mrt of [false, true])
		it(`glows a thin Neon bar the same wherever it falls, at a quarter size${mrt ? ", source in the place's pass" : ""}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
			const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
			const view = new WebGpuView("off");
			const { canvas, current } = standInCanvas();
			const { scene, lighting } = m103();
			const row = scene.kinds.block.data.slice(0, SCENE_STRIDE);
			const words = new Uint32Array(row.buffer);
			words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "Neon");
			// Bright cyan, opaque.
			words[12] = (0 | (255 << 8) | (255 << 16) | (255 << 24)) >>> 0;
			const empty = (from: typeof scene.kinds) =>
				Object.fromEntries(
					Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
				) as typeof scene.kinds;
			const fovY = (70 * Math.PI) / 180;
			const camera: Camera = { eye: [0, 0, 40], at: [0, 0, 0], near: 0.5, far: 5000, fovY };
			// A pixel of the view, in studs, where the bar is.
			const pixel = (2 * 40 * Math.tan(fovY / 2)) / HEIGHT;
			const barAt = (y: number) => {
				const data = row.slice();
				data.set([20, 0, 0, 0, 5 * pixel, 0, 0, 0, 0.4], 0);
				data.set([0, y, 0], 9);
				return {
					...scene,
					kinds: { ...empty(scene.kinds), block: { data, count: 1 } },
					translucent: empty(scene.translucent),
				};
			};
			await view.init(canvas as unknown as HTMLCanvasElement, barAt(0));
			view.resize(WIDTH, HEIGHT);
			if (mrt) view.setDepthPath("lean");
			const top = qualityLevel(TOP_LEVEL);
			// Two of the view's pixels a screen point: the glow at a quarter.
			view.setQuality(viewQuality(top, 2));
			view.setLighting(litFor(lighting, onThisDevice(top.features)));
			const total = async () => {
				const drawn = current();
				if (!drawn) return 0;
				const { texture, device } = drawn;
				const bytes = Math.ceil((texture.width * 4) / 256) * 256;
				const buffer = device.createBuffer({
					size: bytes * texture.height,
					usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
				});
				const encoder = device.createCommandEncoder();
				encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
					texture.width,
					texture.height,
				]);
				device.queue.submit([encoder.finish()]);
				await buffer.mapAsync(GPUMapMode.READ);
				const out = new Uint8Array(buffer.getMappedRange().slice(0));
				buffer.unmap();
				buffer.destroy();
				let sum = 0;
				for (let y = 0; y < texture.height; y++)
					for (let x = 0; x < texture.width * 4; x++) if ((x & 3) !== 3) sum += out[y * bytes + x];
				return sum;
			};
			// The measured glowing frames whose source the place's pass drew.
			let inPass = 0;
			const glowAt = async (y: number) => {
				const sums: number[] = [];
				for (const glow of [true, false]) {
					view.setRender({
						...DEFAULT_RENDER,
						features: { ...onThisDevice(top.features), neonGlow: glow, glowMrtTest: mrt },
					});
					view.setScene(barAt(y));
					for (let i = 0; i < 3; i++) {
						view.draw(camera);
						await view.settled();
					}
					await view.pipelinesReady();
					const before = view.stats().glowFrames?.inPass ?? 0;
					view.draw(camera);
					await view.settled();
					if (glow) inPass += (view.stats().glowFrames?.inPass ?? 0) - before;
					sums.push(await total());
				}
				return sums[0] - sums[1];
			};
			// With the switch, a first step unmeasured: its first glowing frame is
			// drawn split, noting what the place's pass draws with (GlowTwins.ready).
			if (mrt) await glowAt(0);
			inPass = 0;
			const glows: number[] = [];
			for (let k = 0; k < 8; k++) glows.push(await glowAt(k * pixel));
			const mean = glows.reduce((a, b) => a + b, 0) / glows.length;
			expect(mean).toBeGreaterThan(0);
			expect((Math.max(...glows) - Math.min(...glows)) / mean).toBeLessThan(0.2);
			expect(inPass).toBe(mrt ? 8 : 0);
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}, 120_000);

	/**
	 * Studio's Neon halo is a number of the screen's pixels wide, not a share
	 * of the view (7 Dec 2026): a Neon bar 6 of the screen's pixels thick
	 * glows as far, in them, in a view 1049 tall (where it was fitted), one
	 * twice as tall, and that one drawn at a render scale of 0.75. As a share
	 * of the view, the taller view's halo was twice as wide.
	 */
	it("keeps Neon's halo as many of the screen's pixels wide in a taller view and at a lower render scale", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const neon = MATERIALS.findIndex((m) => m.name === "Neon");
		const fovY = (70 * Math.PI) / 180;
		const camera: Camera = { eye: [0, 0, 40], at: [0, 0, 0], near: 0.5, far: 5000, fovY };
		const top = qualityLevel(TOP_LEVEL);
		// The glow alone at `d` of the screen's pixels from the bar, both sides
		// averaged, as over black: the composite lays it as c + g (1 - c).
		const halo = async (width: number, height: number, screen: number) => {
			const view = new WebGpuView("off");
			const { canvas, current } = standInCanvas();
			Object.assign(canvas, { width, height, clientWidth: width, clientHeight: height });
			// A white Neon bar 6 of the screen's pixels thick, on a black Neon wall.
			const thick = (6 * 2 * 40 * Math.tan(fovY / 2)) / screen;
			const parts: [number[], number[], number][] = [
				[[200, thick, 0.4], [0, 0, 0], 0xffffffff],
				[[2000, 2000, 1], [0, 0, -10], 0xff000000],
			];
			const data = new Float32Array(parts.length * SCENE_STRIDE);
			parts.forEach(([size, at, colour], k) => {
				const row = template.slice();
				const words = new Uint32Array(row.buffer);
				words[14] = (words[14] & ~255) | neon;
				words[12] = colour >>> 0;
				row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
				row.set(at, 9);
				data.set(row, k * SCENE_STRIDE);
			});
			await view.init(canvas as unknown as HTMLCanvasElement, {
				...scene,
				kinds: { ...empty(scene.kinds), block: { data, count: parts.length } },
				translucent: empty(scene.translucent),
			});
			view.resize(width, height);
			view.setQuality({ ...viewQuality(top, 1), screenHigh: screen });
			view.setLighting(
				litFor(
					{ ...lighting, post: { notDrawn: [], bloom: { intensity: 1, size: 24, threshold: 2 } } },
					onThisDevice(top.features),
				),
			);
			const frame = async (glow: boolean) => {
				view.setRender({
					...DEFAULT_RENDER,
					features: { ...onThisDevice(top.features), neonGlow: glow },
				});
				for (let i = 0; i < 3; i++) {
					view.draw(camera);
					await view.settled();
				}
				await view.pipelinesReady();
				view.draw(camera);
				await view.settled();
				const drawn = current();
				if (!drawn) throw new Error("no frame");
				return pixels(drawn.device, drawn.texture);
			};
			const lit = await frame(true);
			const dark = await frame(false);
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
			// Down the middle column, red's byte (bgra8unorm).
			const x = Math.floor(width / 2);
			const g = (y: number) => {
				const i = (y * width + x) * 4 + 2;
				return dark[i] >= 255 ? 255 : ((lit[i] - dark[i]) / (255 - dark[i])) * 255;
			};
			const at = (y: number) => {
				const i = Math.floor(y);
				return g(i) * (1 - (y - i)) + g(i + 1) * (y - i);
			};
			const middle = height / 2 - 0.5;
			const k = height / screen;
			return [6, 10, 16, 24, 32, 48].map((d) => (at(middle + d * k) + at(middle - d * k)) / 2);
		};
		const fitted = await halo(240, 1049, 1049);
		const taller = await halo(240, 2096, 2096);
		const scaled = await halo(180, 1572, 2096);
		expect(fitted[0]).toBeGreaterThan(100);
		for (const other of [taller, scaled])
			other.forEach((v, i) => expect(Math.abs(v - fitted[i])).toBeLessThan(0.1 * fitted[i] + 4));
	}, 120_000);

	/**
	 * Moving frames draw the place into the canvas and blend the glow over it
	 * in the same pass (1.1.0-canary.220, the only way from .221); still frames
	 * keep the frame and composite it, laying the glow the same way, so
	 * stopping changes nothing. A Neon bar's glow is there in both, near
	 * alike, with no GPU error.
	 */
	it("lays the glow alike moving and still", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const row = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const words = new Uint32Array(row.buffer);
		words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "Neon");
		words[12] = (0 | (255 << 8) | (255 << 16) | (255 << 24)) >>> 0;
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const data = row.slice();
		data.set([12, 0, 0, 0, 2, 0, 0, 0, 0.4], 0);
		data.set([0, 0, 0], 9);
		const bar = {
			...scene,
			kinds: { ...empty(scene.kinds), block: { data, count: 1 } },
			translucent: empty(scene.translucent),
		};
		await view.init(canvas as unknown as HTMLCanvasElement, bar);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		view.setScene(bar);
		const camera: Camera = { eye: [0, 0, 40], at: [0, 0, 0], near: 0.5, far: 5000 };
		const total = async () => {
			const drawn = current();
			if (!drawn) return 0;
			const { texture, device } = drawn;
			const bytes = Math.ceil((texture.width * 4) / 256) * 256;
			const buffer = device.createBuffer({
				size: bytes * texture.height,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
				texture.width,
				texture.height,
			]);
			device.queue.submit([encoder.finish()]);
			await buffer.mapAsync(GPUMapMode.READ);
			const out = new Uint8Array(buffer.getMappedRange().slice(0));
			buffer.unmap();
			buffer.destroy();
			let sum = 0;
			for (let y = 0; y < texture.height; y++)
				for (let x = 0; x < texture.width * 4; x++) if ((x & 3) !== 3) sum += out[y * bytes + x];
			return sum;
		};
		const drawnAs = async (features: object, still: boolean) => {
			view.setRender({
				...DEFAULT_RENDER,
				features: { ...onThisDevice(top.features), ...features },
			});
			for (let i = 0; i < 4; i++) {
				view.draw(camera);
				await view.settled();
			}
			await view.pipelinesReady();
			view.draw(camera);
			await view.settled();
			if (still) {
				view.draw(camera, true);
				await view.settled();
			}
			return total();
		};
		const none = await drawnAs({ neonGlow: false }, false);
		const moving = (await drawnAs({}, false)) - none;
		const still = (await drawnAs({}, true)) - none;
		expect(moving).toBeGreaterThan(0);
		expect(Math.abs(moving - still) / moving).toBeLessThan(0.02);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * What hides Neon hides its glow, and only that: Neon 0.029 studs under a
	 * thin cap seen at a slant gives off none (a half-size source, its depth
	 * one of the place's four, let it glow whole, canary.169, and a try at a
	 * half-size source again on 3 Dec 2026 did with one depth a pixel), and a
	 * Neon strip five pixels wide set 0.03 studs into a groove glows near as
	 * much as one flush with the face round it.
	 */
	it("hides Neon under a cap and glows a strip set in a groove", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const neon = MATERIALS.findIndex((m) => m.name === "Neon");
		const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		// Parts as [size x, y, z], [at x, y, z], glowing or a dark cover.
		const place = (parts: [number[], number[], boolean][]) => {
			const data = new Float32Array(parts.length * SCENE_STRIDE);
			parts.forEach(([size, at, glows], k) => {
				const row = template.slice();
				const words = new Uint32Array(row.buffer);
				words[14] = (words[14] & ~255) | (glows ? neon : plastic);
				words[12] =
					(glows ? 0 | (255 << 8) | (255 << 16) | (255 << 24) : 0x30303030 | (255 << 24)) >>> 0;
				row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
				row.set(at, 9);
				data.set(row, k * SCENE_STRIDE);
			});
			return {
				...scene,
				kinds: { ...empty(scene.kinds), block: { data, count: parts.length } },
				translucent: empty(scene.translucent),
			};
		};
		await view.init(canvas as unknown as HTMLCanvasElement, place([[[1, 1, 1], [0, 0, 0], true]]));
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		const total = async () => {
			const drawn = current();
			if (!drawn) return 0;
			const { texture, device } = drawn;
			const bytes = Math.ceil((texture.width * 4) / 256) * 256;
			const buffer = device.createBuffer({
				size: bytes * texture.height,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
				texture.width,
				texture.height,
			]);
			device.queue.submit([encoder.finish()]);
			await buffer.mapAsync(GPUMapMode.READ);
			const out = new Uint8Array(buffer.getMappedRange().slice(0));
			buffer.unmap();
			buffer.destroy();
			let sum = 0;
			for (let y = 0; y < texture.height; y++)
				for (let x = 0; x < texture.width * 4; x++) if ((x & 3) !== 3) sum += out[y * bytes + x];
			return sum;
		};
		// What the glow adds: drawn with Neon glow on, less with it off. With
		// glowMrtTest (`mrt`), the glowing frame's source drawn in the place's pass.
		let mrt = false;
		let inPass = 0;
		const glowOf = async (parts: [number[], number[], boolean][], camera: Camera) => {
			const sums: number[] = [];
			for (const glow of [true, false]) {
				view.setRender({
					...DEFAULT_RENDER,
					features: { ...onThisDevice(top.features), neonGlow: glow, glowMrtTest: mrt },
				});
				view.setScene(place(parts));
				for (let i = 0; i < 4; i++) {
					view.draw(camera);
					await view.settled();
				}
				await view.pipelinesReady();
				const before = view.stats().glowFrames?.inPass ?? 0;
				view.draw(camera);
				await view.settled();
				if (glow) inPass += (view.stats().glowFrames?.inPass ?? 0) - before;
				sums.push(await total());
			}
			return sums[0] - sums[1];
		};
		// A Neon slab lying flat and, 0.029 studs over its face, a wide dark cap
		// 0.02 thick, seen 17 degrees above them: steep enough that the depth a
		// pixel off the middle is past the slab's face, so one of the four, or
		// the farthest of them, lets it glow through.
		const slant: Camera = { eye: [0, 6, 20], at: [0, 0, 0], near: 0.5, far: 5000 };
		const slab: [number[], number[], boolean] = [[6, 0.4, 6], [0, 0, 0], true];
		// On both depth paths: the full one's glow tested against its first
		// draw's depth, the lean one's against the place's, read where it stopped;
		// and the lean one's with its source drawn in the place's pass (glowMrtTest).
		for (const how of ["full", "lean", "lean in pass"] as const) {
			const path = how === "full" ? "full" : "lean";
			mrt = how === "lean in pass";
			view.setDepthPath(path, path);
			// Its first glowing frame drawn split, noting what the pass draws with.
			if (mrt) await glowOf([slab], slant);
			inPass = 0;
			const open = await glowOf([slab], slant);
			const capped = await glowOf(
				[slab, [[12, 0.02, 12], [0, 0.2 + 0.029 + 0.01, 0], false]],
				slant,
			);
			expect(open).toBeGreaterThan(0);
			expect(capped / open).toBeLessThan(0.02);
			// A strip about five of the view's pixels wide (past GLOW_THIN's start)
			// between two plates, flush with their faces, then 0.03 studs back.
			const head: Camera = { eye: [0, 0, 40], at: [0, 0, 0], near: 0.5, far: 5000 };
			const plates = (back: number): [number[], number[], boolean][] => [
				[[9.25, 10, 1], [-5.375, 0, 0], false],
				[[9.25, 10, 1], [5.375, 0, 0], false],
				[[1.5, 10, 1], [0, 0, -back], true],
			];
			const flush = await glowOf(plates(0), head);
			const set = await glowOf(plates(0.03), head);
			expect(flush).toBeGreaterThan(0);
			expect(set / flush).toBeGreaterThan(0.85);
			// Each of the four glowing frames measured drawn so, with the switch alone.
			expect([how, inPass]).toEqual([how, mrt ? 4 : 0]);
		}
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * A small Neon cube moved a quarter of a pixel at a time: the glow it adds
	 * stays within 15% of its mean. Drawn one sample a pixel, a 3-pixel cube's
	 * swung by 21% (ratio 1) and 35% (ratio 2) as it covered more pixels or
	 * fewer, and small Neon flickered while the camera moved (canary.230).
	 */
	// Both ways, as the thin bar: the second with glowMrtTest on the lean path.
	for (const mrt of [false, true])
		it(`glows a small Neon part alike wherever it lands on the pixels${mrt ? ", source in the place's pass" : ""}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
			const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
			const { scene, lighting } = m103();
			const row = scene.kinds.block.data.slice(0, SCENE_STRIDE);
			const words = new Uint32Array(row.buffer);
			words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "Neon");
			words[12] = (0 | (255 << 8) | (255 << 16) | (255 << 24)) >>> 0;
			const empty = (from: typeof scene.kinds) =>
				Object.fromEntries(
					Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
				) as typeof scene.kinds;
			const fovY = (70 * Math.PI) / 180;
			const camera: Camera = { eye: [0, 0, 40], at: [0, 0, 0], near: 0.5, far: 5000, fovY };
			const pixel = (2 * 40 * Math.tan(fovY / 2)) / HEIGHT;
			const top = qualityLevel(TOP_LEVEL);
			for (const ratio of [1, 2])
				for (const px of [3, 6]) {
					const view = new WebGpuView("off");
					const { canvas, current } = standInCanvas();
					const at = (d: number) => {
						const data = row.slice();
						data.set([px * pixel, 0, 0, 0, px * pixel, 0, 0, 0, px * pixel], 0);
						data.set([d, d * 0.7, 0], 9);
						return {
							...scene,
							kinds: { ...empty(scene.kinds), block: { data, count: 1 } },
							translucent: empty(scene.translucent),
						};
					};
					await view.init(canvas as unknown as HTMLCanvasElement, at(0));
					view.resize(WIDTH, HEIGHT);
					if (mrt) view.setDepthPath("lean");
					view.setQuality(viewQuality(top, ratio));
					view.setLighting(litFor(lighting, onThisDevice(top.features)));
					const total = async () => {
						const drawn = current();
						if (!drawn) return 0;
						const { texture, device } = drawn;
						const bytes = Math.ceil((texture.width * 4) / 256) * 256;
						const buffer = device.createBuffer({
							size: bytes * texture.height,
							usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
						});
						const encoder = device.createCommandEncoder();
						encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
							texture.width,
							texture.height,
						]);
						device.queue.submit([encoder.finish()]);
						await buffer.mapAsync(GPUMapMode.READ);
						const out = new Uint8Array(buffer.getMappedRange().slice(0));
						buffer.unmap();
						buffer.destroy();
						let sum = 0;
						for (let y = 0; y < texture.height; y++)
							for (let x = 0; x < texture.width * 4; x++)
								if ((x & 3) !== 3) sum += out[y * bytes + x];
						return sum;
					};
					const glows: number[] = [];
					// The measured glowing frames whose source the place's pass drew.
					let inPass = 0;
					// With the switch, a first step unmeasured (k -1), as the thin bar's.
					for (let k = mrt ? -1 : 0; k < 8; k++) {
						const sums: number[] = [];
						for (const glow of [true, false]) {
							view.setRender({
								...DEFAULT_RENDER,
								features: { ...onThisDevice(top.features), neonGlow: glow, glowMrtTest: mrt },
							});
							view.setScene(at(Math.max(k, 0) * pixel * 0.25));
							for (let i = 0; i < 3; i++) {
								view.draw(camera);
								await view.settled();
							}
							await view.pipelinesReady();
							const before = view.stats().glowFrames?.inPass ?? 0;
							view.draw(camera);
							await view.settled();
							if (glow && k >= 0) inPass += (view.stats().glowFrames?.inPass ?? 0) - before;
							sums.push(await total());
						}
						if (k >= 0) glows.push(sums[0] - sums[1]);
					}
					expect([ratio, px, inPass]).toEqual([ratio, px, mrt ? 8 : 0]);
					expect(view.gpuErrors()).toEqual([]);
					view.destroy();
					const mean = glows.reduce((a, b) => a + b, 0) / glows.length;
					expect(mean).toBeGreaterThan(0);
					expect((Math.max(...glows) - Math.min(...glows)) / mean).toBeLessThan(0.15);
				}
		}, 120_000);

	/**
	 * The test switch glowMrtTest: moving on the lean depth path, the place's
	 * pass draws the glow's source into a second target rather than splitting
	 * for it. A Neon strip set into a groove, a Neon slab half under a cap
	 * 0.029 studs over it, a see-through Neon part, Neon behind a see-through
	 * plate, and Neon under a Texture with see-through texels: the source and
	 * the frame as the split draws them, and the frame lit and glowing.
	 */
	it("draws the glow's source in the place's pass as the split did, with the switch", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { faceImages, SCENE_STRIDE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const neon = MATERIALS.findIndex((m) => m.name === "Neon");
		const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const cyan = (alpha: number) => (0 | (255 << 8) | (255 << 16) | (alpha << 24)) >>> 0;
		const dark = (0x30303030 | (255 << 24)) >>> 0;
		const grey = (160 | (160 << 8) | (160 << 16) | (128 << 24)) >>> 0;
		// [size, middle, material, colour, id]
		type Part = [number[], number[], number, number, number];
		const pack = (parts: Part[]) => {
			const data = new Float32Array(parts.length * SCENE_STRIDE);
			parts.forEach(([size, at, material, colour, id], k) => {
				const row = template.slice();
				const words = new Uint32Array(row.buffer);
				words[14] = (words[14] & ~255) | material;
				words[12] = colour;
				words[13] = id;
				row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
				row.set(at, 9);
				data.set(row, k * SCENE_STRIDE);
			});
			return { data, count: parts.length };
		};
		const textured: Part = [[10, 8, 1], [-24, -12, 0], neon, cyan(255), 930006];
		const solid: Part[] = [
			// A strip set 0.03 studs into a groove between two plates.
			[[9.25, 10, 1], [-5.375, 0, 0], plastic, dark, 930001],
			[[9.25, 10, 1], [5.375, 0, 0], plastic, dark, 930002],
			[[1.5, 10, 1], [0, 0, -0.03], neon, cyan(255), 930003],
			// A slab, its upper half under a thin cap 0.029 studs over its face.
			[[8, 8, 0.4], [-24, 8, 0], neon, cyan(255), 930004],
			[[9, 4, 0.02], [-24, 10, 0.2 + 0.029 + 0.01], plastic, dark, 930005],
			textured,
			// Neon behind a see-through plate.
			[[6, 6, 0.4], [24, -10, 0], neon, cyan(255), 930007],
		];
		const seeThrough: Part[] = [
			// See-through Neon, Transparency 0.15.
			[[6, 6, 0.4], [24, 10, 0], neon, cyan(217), 930008],
			[[7, 7, 0.2], [24, -10, 1.5], plastic, grey, 930009],
		];
		// A Texture over the textured Neon's face towards the camera (Back), its
		// image a checker with see-through texels.
		const texture = {
			className: "Texture",
			children: [],
			props: new Map<string, { value: unknown }>([
				["Texture", { value: "rbxassetid://78" }],
				["Face", { value: 2 }],
				["StudsPerTileU", { value: 3 }],
				["StudsPerTileV", { value: 3 }],
			]),
		} as unknown as RbxInstance;
		const quads = faceImages(
			{ children: [texture] } as unknown as RbxInstance,
			930006,
			[1, 0, 0, 0, 1, 0, 0, 0, 1],
			textured[1],
			textured[0],
		);
		expect(quads.length).toBe(1);
		const place: PlaceScene = {
			...scene,
			kinds: { ...empty(scene.kinds), block: pack(solid) },
			translucent: { ...empty(scene.translucent), block: pack(seeThrough) },
			images: quads.map((q) => ({ ...q, layer: "solid" as const })),
			meshes: [],
			lights: undefined,
			effects: undefined,
		};
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		const inner = view as unknown as {
			device: GPUDevice;
			glowFull?: GPUTexture;
			gridClock: () => number;
		};
		// A second a frame: the image eased in over its face (GRID_FADE) by the frames measured.
		let now = 1000;
		inner.gridClock = () => (now += 1000);
		const queue = inner.device.queue;
		(queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
			from: { source: { width: number; data: Uint8Array } },
			to: Parameters<GPUQueue["writeTexture"]>[0],
			size: [number, number],
		) => queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, size);
		view.resize(WIDTH, HEIGHT);
		view.setDepthPath("lean");
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		view.setScene(place);
		const n = 64;
		const checker = new Uint8Array(n * n * 4);
		for (let y = 0; y < n; y++)
			for (let x = 0; x < n; x++)
				checker.set(
					((x >> 3) + (y >> 3)) & 1 ? [230, 40, 30, 255] : [250, 250, 240, (x >> 2) & 1 ? 0 : 255],
					(y * n + x) * 4,
				);
		view.setImage("78", { width: n, height: n, data: checker } as unknown as ImageBitmap);
		const camera: Camera = { eye: [0, 0, 48], at: [0, 0, 0], near: 0.5, far: 5000 };
		// The glow's full-size source as the last frame left it, each texel's
		// four channels as floats, read by a compute pass (it is not copyable).
		const sourceOf = async () => {
			const d = inner.device;
			const src = inner.glowFull;
			if (!src) throw new Error("no glow source");
			const module = d.createShaderModule({
				code: /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
	if (id.x >= ${src.width}u || id.y >= ${src.height}u) { return; }
	out[id.y * ${src.width}u + id.x] = textureLoad(src, vec2i(id.xy), 0);
}`,
			});
			const pipeline = await d.createComputePipelineAsync({
				layout: "auto",
				compute: { module, entryPoint: "main" },
			});
			const size = src.width * src.height * 16;
			const store = d.createBuffer({
				size,
				usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
			});
			const read = d.createBuffer({
				size,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = d.createCommandEncoder();
			const pass = encoder.beginComputePass();
			pass.setPipeline(pipeline);
			pass.setBindGroup(
				0,
				d.createBindGroup({
					layout: pipeline.getBindGroupLayout(0),
					entries: [
						{ binding: 0, resource: src.createView() },
						{ binding: 1, resource: { buffer: store } },
					],
				}),
			);
			pass.dispatchWorkgroups(Math.ceil(src.width / 8), Math.ceil(src.height / 8));
			pass.end();
			encoder.copyBufferToBuffer(store, 0, read, 0, size);
			d.queue.submit([encoder.finish()]);
			await read.mapAsync(GPUMapMode.READ);
			const out = new Float32Array(read.getMappedRange().slice(0));
			read.unmap();
			store.destroy();
			read.destroy();
			return out;
		};
		const drawnWith = async (mrt: boolean, glow = true) => {
			view.setRender({
				...DEFAULT_RENDER,
				features: { ...onThisDevice(top.features), neonGlow: glow, glowMrtTest: mrt },
			});
			for (let round = 0; round < 3; round++) {
				for (let i = 0; i < 3; i++) {
					view.draw(camera);
					await view.settled();
				}
				await view.pipelinesReady();
			}
			const before = view.stats().glowFrames?.inPass ?? 0;
			const moving = view.stats().glowFrames?.moving ?? 0;
			view.draw(camera);
			await view.settled();
			const frames = view.stats().glowFrames;
			const drawn = current();
			if (!drawn) throw new Error("no frame");
			return {
				px: await pixels(drawn.device, drawn.texture),
				red: drawn.texture.format.startsWith("bgra") ? 2 : 0,
				source: glow ? await sourceOf() : null,
				inPass: (frames?.inPass ?? 0) - before,
				moving: (frames?.moving ?? 0) - moving,
			};
		};
		// Settled first: the maps, cells and cube drawn in over the first frames.
		const building = (view as unknown as { building: Set<string> }).building;
		for (let i = 0; i < 400 && (i < 60 || building.size > 0); i++) {
			view.draw(camera);
			await view.settled();
			if (building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		// And until the picture holds still: the image's mip levels made, as
		// they are, after a pipeline of their own is built.
		let last: Uint8Array | null = null;
		for (let i = 0; i < 40; i++) {
			await view.pipelinesReady();
			view.draw(camera);
			await view.settled();
			const drawn = current();
			if (!drawn) throw new Error("no frame");
			const px = await pixels(drawn.device, drawn.texture);
			if (last && last.every((v, k) => v === px[k])) break;
			last = px;
			await new Promise((r) => setTimeout(r, 50));
		}
		const split = await drawnWith(false);
		const inPass = await drawnWith(true);
		const again = await drawnWith(false);
		const none = await drawnWith(false, false);
		// Settled: the split drawn again is the same to the byte.
		const same = { mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 };
		expect(lumaShift(split.px, again.px, split.red)).toEqual(same);
		expect(view.gpuErrors()).toEqual([]);
		// Moving frames, each laying its glow; the switch's drawn in the place's pass.
		expect([split.moving, split.inPass, inPass.moving, inPass.inPass]).toEqual([1, 0, 1, 1]);
		expect(view.stats().glowFrames?.inPassDropped ?? 0).toBe(0);
		// Lit and glowing: the glow adds to the picture both ways.
		for (const drawn of [split, inPass]) {
			const added = lumaShift(none.px, drawn.px, none.red);
			expect(added.mean).toBeGreaterThan(1);
			expect(added.brighter).toBeGreaterThan(WIDTH * HEIGHT * 0.1);
		}
		// The frames alike: a step of rounding at most.
		const frame = lumaShift(split.px, inPass.px, split.red);
		// The sources alike, texel by texel, as a share of full light.
		const a = split.source!;
		const b = inPass.source!;
		let lit = 0;
		let differ = 0;
		let most = 0;
		let sumA = 0;
		let sumB = 0;
		for (let i = 0; i < a.length; i += 4) {
			const la = a[i] + a[i + 1] + a[i + 2];
			const lb = b[i] + b[i + 1] + b[i + 2];
			sumA += la;
			sumB += lb;
			if (la > 0.01 || lb > 0.01) lit++;
			let d = 0;
			for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
			if (d > 1.5 / 255) differ++;
			most = Math.max(most, d);
		}
		// Tolerance: a step of rounding in the frame at the 99th percentile, 4
		// at most; one source texel in 200 of those lit off by more than 1.5
		// of 255, and the source's sum within 0.5%. On Dawn both come out the
		// same to the bit: the tolerance is for a GPU that rounds the two
		// depth tests (the copy's, glowOnDepth's bias) apart at an edge.
		expect(lit).toBeGreaterThan(1000);
		expect(frame.p99).toBeLessThanOrEqual(1);
		expect(frame.max).toBeLessThanOrEqual(4);
		expect(differ).toBeLessThanOrEqual(lit * 0.005);
		expect(Math.abs(sumB - sumA) / sumA).toBeLessThan(0.005);
		expect(most).toBeLessThan(0.25);
		view.destroy();
	}, 180_000);

	/** The Rendering panel's Glow source view: the glow alone over black, to watch it while moving (4 Dec 2026). */
	it("shows the glow alone in the Glow source view", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { scene, lighting } = m103();
		const neon = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const words = new Uint32Array(neon.buffer);
		words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "Neon");
		words[12] = (0 | (255 << 8) | (255 << 16) | (255 << 24)) >>> 0;
		neon.set([2, 0, 0, 0, 0.4, 0, 0, 0, 2, 0, 0, 0], 0);
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const place = {
			...scene,
			kinds: { ...empty(scene.kinds), block: { data: neon, count: 1 } },
			translucent: empty(scene.translucent),
		};
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		const camera: Camera = { eye: [0, 6, 20], at: [0, 0, 0], near: 0.5, far: 5000 };
		const frame = async (mode: "lit" | "glow") => {
			view.setRender({ ...DEFAULT_RENDER, mode, features: onThisDevice(top.features) });
			for (let i = 0; i < 3; i++) {
				view.draw(camera);
				await view.settled();
			}
			await view.pipelinesReady();
			view.draw(camera);
			await view.settled();
			const drawn = current();
			if (!drawn) return { lit: 0, corner: -1 };
			const { texture, device } = drawn;
			const bytes = Math.ceil((texture.width * 4) / 256) * 256;
			const buffer = device.createBuffer({
				size: bytes * texture.height,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: bytes }, [
				texture.width,
				texture.height,
			]);
			device.queue.submit([encoder.finish()]);
			await buffer.mapAsync(GPUMapMode.READ);
			const out = new Uint8Array(buffer.getMappedRange().slice(0));
			buffer.unmap();
			buffer.destroy();
			let lit = 0;
			for (let y = 0; y < texture.height; y++)
				for (let x = 0; x < texture.width * 4; x++) if ((x & 3) !== 3) lit += out[y * bytes + x];
			return { lit, corner: out[0] + out[1] + out[2] };
		};
		const lit = await frame("lit");
		const glow = await frame("glow");
		expect(view.gpuErrors()).toEqual([]);
		// Every frame laid its glow, counted for the Profiler's Live view.
		const counts = view.stats().glowFrames;
		expect(counts?.none).toBe(0);
		expect((counts?.moving ?? 0) + (counts?.laidAfter ?? 0)).toBeGreaterThan(0);
		view.destroy();
		// The glow there, the sky and the rest gone: far less light than the picture, a black corner.
		expect(glow.lit).toBeGreaterThan(0);
		expect(glow.lit).toBeLessThan(lit.lit / 2);
		expect(lit.corner).toBeGreaterThan(0);
		expect(glow.corner).toBe(0);
	}, 120_000);

	/**
	 * Neon parts as boxes `[size, at]`, in M103's lighting with nothing else:
	 * a view drawing them at `px` pixels, and a frame drawn as a profile's
	 * or a still one. `wide`: a BloomEffect of Size 56, the widest glow.
	 */
	async function neonView(parts: [number, number[]][], px = [WIDTH, HEIGHT], wide = false) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const placeOf = (material: string) => {
			const data = new Float32Array(parts.length * SCENE_STRIDE);
			parts.forEach(([size, at], k) => {
				const row = template.slice();
				const words = new Uint32Array(row.buffer);
				words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === material);
				words[12] = (0 | (255 << 8) | (255 << 16) | (255 << 24)) >>> 0;
				row.set([size, 0, 0, 0, size, 0, 0, 0, size], 0);
				row.set(at, 9);
				data.set(row, k * SCENE_STRIDE);
			});
			return {
				...scene,
				kinds: { ...empty(scene.kinds), block: { data, count: parts.length } },
				translucent: empty(scene.translucent),
			};
		};
		const view = new WebGpuView("off");
		const stand = standInCanvas();
		stand.canvas.width = stand.canvas.clientWidth = px[0];
		stand.canvas.height = stand.canvas.clientHeight = px[1];
		const place = placeOf("Neon");
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(px[0], px[1]);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		const bloom = { intensity: 2, size: 56, threshold: 0 };
		const lit = wide ? { ...lighting, post: { ...lighting.post, bloom } } : lighting;
		view.setLighting(litFor(lit, onThisDevice(top.features)));
		view.setScene(place);
		const camera: Camera = {
			eye: [0, 0, 40],
			at: [0, 0, 0],
			near: 0.5,
			far: 5000,
			fovY: (70 * Math.PI) / 180,
		};
		/**
		 * Drawn with `features` over the top level's and read back: moving (as
		 * a profile's frames are), still with nothing held, or still again,
		 * the source and the blur held from the frame before.
		 */
		const frame = async (features: object, how: Way, settle = true, mode: RenderMode = "lit") => {
			if (settle) {
				view.setRender({
					...DEFAULT_RENDER,
					mode,
					features: { ...onThisDevice(top.features), ...features },
				});
				for (let i = 0; i < 4; i++) {
					view.draw(camera);
					await view.settled();
				}
				await view.pipelinesReady();
			}
			// Still: nothing held from the frames before (setPostEffects lets go).
			if (how !== "moving") view.setPostEffects(true);
			for (let i = 0; i < (how === "held" ? 2 : 1); i++) {
				view.draw(camera, how !== "moving");
				await view.settled();
			}
			const drawn = stand.current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture);
		};
		return { view, frame, camera, plastic: () => view.setScene(placeOf("SmoothPlastic")) };
	}

	type Way = "moving" | "still" | "held";
	const WAYS: Way[] = ["moving", "still", "held"];

	/** Two pictures' luminance (0-255, channels as read back) compared: the mean change, and its sizes' percentiles. */
	function lumaChange(a: Uint8Array, b: Uint8Array) {
		const n = a.length / 4;
		const sizes = new Float64Array(n);
		let sum = 0;
		for (let i = 0; i < n; i++) {
			const l = (p: Uint8Array) =>
				0.2126 * p[i * 4] + 0.7152 * p[i * 4 + 1] + 0.0722 * p[i * 4 + 2];
			const d = l(b) - l(a);
			sum += d;
			sizes[i] = Math.abs(d);
		}
		sizes.sort();
		const at = (q: number) => sizes[Math.min(n - 1, Math.floor(q * n))];
		return { mean: sum / n, p50: at(0.5), p99: at(0.99), p999: at(0.999), most: sizes[n - 1] };
	}

	/**
	 * The glow's passes inside its screen rectangle (1.1.0-canary.262): the
	 * picture as with them over the whole screen, moving and still, on both
	 * depth paths, for a small Neon part, one across the screen's side and
	 * one just inside it; the rectangle a small share of the screen for the
	 * small part. The widest glow at 960x600, so its halo's faint edge is in
	 * the picture: its reach cut to under half changes it.
	 */
	it("lays the glow inside its rectangle as over the whole screen", async () => {
		// At 40 studs with a 70 degree view, the screen's side is 44.8 studs out.
		const cases: [string, [number, number[]][]][] = [
			["small", [[2, [0, 0, 0]]]],
			["across the side", [[2, [44.8, 0, 0]]]],
			["at the side", [[2, [43.6, 0, 0]]]],
			["in a corner", [[1.5, [-43.5, 26.8, 0]]]],
		];
		for (const [name, parts] of cases) {
			const { view, frame, camera } = await neonView(parts, [960, 600], true);
			for (const path of ["full", "lean"] as const) {
				view.setDepthPath(path, path);
				for (const still of WAYS) {
					const off = await frame({ neonGlow: false }, still);
					view.glowWhole = true;
					const whole = await frame({}, still);
					view.glowWhole = false;
					const kept = await frame({}, still);
					// The glow is there: the picture brighter with it.
					expect([name, path, still, lumaChange(off, whole).mean > 0.01]).toEqual([
						name,
						path,
						still,
						true,
					]);
					const change = lumaChange(whole, kept);
					expect([name, path, still, change.p999 <= 1, change.most <= 2]).toEqual([
						name,
						path,
						still,
						true,
						true,
					]);
					expect(Math.abs(change.mean)).toBeLessThan(0.01);
					const share = view.stats().glowArea ?? 1;
					expect(share).toBeGreaterThan(0);
					if (name === "small") expect(share).toBeLessThan(0.25);
				}
			}
			// The rectangle changed under a held source (its own to the whole
			// screen's): drawn again, not held, and the same picture.
			view.setDepthPath("lean", "lean");
			const kept = await frame({}, "held");
			const drawnBefore = view.redraws().glowSources ?? 0;
			view.glowWhole = true;
			view.draw(camera, true);
			await view.settled();
			expect(view.redraws().glowSources ?? 0).toBe(drawnBefore + 1);
			const whole = await frame({}, "held", false);
			view.glowWhole = false;
			const change = lumaChange(kept, whole);
			expect([name, change.most <= 2]).toEqual([name, true]);
			// Both ways of laying it were drawn: in the place's pass moving, after it still.
			const counts = view.stats().glowFrames;
			expect(counts?.moving).toBeGreaterThan(0);
			expect(counts?.laidAfter).toBeGreaterThan(0);
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}
	}, 300_000);

	/**
	 * Neon within the glow's reach of the eye but behind it: nothing glowing
	 * on the screen, so no glow pass at all, as with no Neon in the place.
	 */
	it("draws no glow pass with no glowing part on the screen", async () => {
		const { view, frame, plastic } = await neonView([[2, [0, 0, 60]]]);
		const sources = view.redraws().glowSources ?? 0;
		await frame({}, "moving");
		// Each render pass a frame begins, counted on the view's device.
		const held = view as unknown as { device: GPUDevice };
		const real = held.device;
		let passes = 0;
		held.device = new Proxy(real, {
			get(target, key) {
				if (key === "createCommandEncoder")
					return (desc?: GPUCommandEncoderDescriptor) => {
						const encoder = target.createCommandEncoder(desc);
						return new Proxy(encoder, {
							get(e, k) {
								if (k === "beginRenderPass")
									return (d: GPURenderPassDescriptor) => {
										passes++;
										return e.beginRenderPass(d);
									};
								const value = Reflect.get(e, k);
								return typeof value === "function" ? value.bind(e) : value;
							},
						});
					};
				const value = Reflect.get(target, key);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		const count = async (how: Way) => {
			passes = 0;
			await frame({}, how, false);
			return passes;
		};
		const behind = [await count("moving"), await count("still")];
		expect(view.redraws().glowSources ?? 0).toBe(sources);
		expect(view.stats().glowArea).toBe(0);
		expect(view.stats().glowFrames?.why).toBe("nothing glowing within reach");
		// The same place with no Neon: as many passes.
		plastic();
		// Settled first: the place changed, so its sky maps are drawn again.
		await count("moving");
		await count("moving");
		const none = [await count("moving"), await count("still")];
		expect(behind).toEqual(none);
		held.device = real;
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * A profile's stages tell the glow apart (1.1.0-canary.262): its source
	 * and its blur each a stage, on both depth paths, moving and still; by
	 * the GPU's timers too where Dawn has them.
	 */
	it("times the glow's source and blur as stages of their own", async () => {
		const { view, frame } = await neonView([[2, [0, 0, 0]]]);
		await frame({}, "moving");
		const timers = view.deviceFacts().timers;
		for (const path of ["full", "lean"] as const) {
			view.setDepthPath(path, path);
			for (const still of ["moving", "still"] as const) {
				await frame({}, still);
				const waited: Record<string, number>[] = [];
				const gpu: Record<string, number>[] = [];
				view.setProfiling(
					(f) => waited.push(f as Record<string, number>),
					(f) => gpu.push(f as Record<string, number>),
				);
				await frame({}, still, false);
				view.setProfiling(null);
				await view.settled();
				await new Promise((r) => setTimeout(r, 100));
				const stages = new Set(waited.flatMap((f) => Object.keys(f)));
				expect([path, still, stages.has("glowSources"), stages.has("glowBlur")]).toEqual([
					path,
					still,
					true,
					true,
				]);
				expect(stages.has(still === "still" ? "composite" : "place")).toBe(true);
				if (timers) {
					const timed = new Set(gpu.flatMap((f) => Object.keys(f)));
					expect([path, still, timed.has("glowSources"), timed.has("glowBlur")]).toEqual([
						path,
						still,
						true,
						true,
					]);
				}
			}
		}
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * "Build every shader" off (buildCatchAll false, a tablet's default): init
	 * builds no lit pipelines for every switch; frames before the switches'
	 * own set are empty, then the place draws as with the catch-all set; a
	 * switch changed draws with the last set until its own is built.
	 */
	it("starts without the catch-all lit pipelines, and draws the same once its own are built", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const start = async (catchAll: boolean) => {
			const view = new WebGpuView("off");
			view.buildCatchAll = catchAll;
			const stand = standInCanvas();
			await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(lighting, features));
			return { view, stand };
		};
		const shot = async (
			view: InstanceType<typeof WebGpuView>,
			stand: ReturnType<typeof standInCanvas>,
		) => {
			view.draw(camera);
			await view.settled();
			const c = stand.current()!;
			return frameFigures(c.device, c.texture);
		};
		const lean = await start(false);
		const kept = lean.view as unknown as Record<string, unknown>;
		expect(kept.solid).toBeUndefined();
		expect(kept.imagePipeline).toBeUndefined();
		const before = await shot(lean.view, lean.stand);
		await lean.view.pipelinesReady();
		for (let i = 0; i < 6; i++) await shot(lean.view, lean.stand);
		const leanLit = await shot(lean.view, lean.stand);
		const full = await start(true);
		await full.view.pipelinesReady();
		for (let i = 0; i < 6; i++) await shot(full.view, full.stand);
		const fullLit = await shot(full.view, full.stand);
		// The empty frame is one colour; the place drawn is the catch-all's picture.
		expect(before.varied).toBe(0);
		expect(leanLit.varied).toBeGreaterThan(0.3);
		expect(Math.abs(leanLit.mean - fullLit.mean)).toBeLessThan(1);
		// A switch changed: the last set draws meanwhile, then its own.
		lean.view.setRender({
			...DEFAULT_RENDER,
			features: { ...features, farShadows: !featureOn(features, "farShadows") },
		});
		const meanwhile = await shot(lean.view, lean.stand);
		expect(meanwhile.varied).toBeGreaterThan(0.3);
		await lean.view.pipelinesReady();
		await shot(lean.view, lean.stand);
		await lean.view.gone();
		expect(lean.view.gpuErrors()).toEqual([]);
		expect(full.view.gpuErrors()).toEqual([]);
		lean.view.destroy();
		full.view.destroy();
	}, 120_000);

	/**
	 * M103 with a bright Neon cube and a Foil one in view, at the top level
	 * (scene reflections on) with Grid's coarse cells: every pass built for the
	 * switches (passFor) is drawn, and the glow and the cube's reflection show.
	 */
	async function glowingStart(catchAll: boolean, traced = false) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { scene, lighting } = m103();
		const blocks = scene.kinds.block;
		const data = new Float32Array(blocks.data.length + 2 * SCENE_STRIDE);
		data.set(blocks.data);
		const add = (
			k: number,
			material: string,
			colour: number,
			size: number,
			at: number[],
			reflectance = 0,
		) => {
			const row = blocks.data.slice(0, SCENE_STRIDE);
			const words = new Uint32Array(row.buffer);
			// The material's row in the low byte, Reflectance x 255 in the next.
			words[14] =
				(words[14] & ~0xffff) |
				MATERIALS.findIndex((m) => m.name === material) |
				(Math.round(reflectance * 255) << 8);
			words[12] = colour >>> 0;
			row.set([size, 0, 0, 0, size, 0, 0, 0, size], 0);
			row.set(at, 9);
			data.set(row, (blocks.count + k) * SCENE_STRIDE);
		};
		// Bright cyan Neon, and a mirror beside it (SmoothPlastic, Reflectance
		// 1), both facing the camera.
		add(0, "Neon", 0 | (255 << 8) | (255 << 16) | (255 << 24), 6, [14, 30, 6]);
		add(1, "SmoothPlastic", 0xffffffff, 10, [2, 30, 16], 1);
		const neon = {
			...scene,
			kinds: { ...scene.kinds, block: { data, count: blocks.count + 2 } },
		};
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		const view = new WebGpuView("off");
		view.buildCatchAll = catchAll;
		view.traceShaders = traced;
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, neon);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setAmbientGrid(true);
		view.setScene(neon);
		return { view, stand, features };
	}
	type Started = Awaited<ReturnType<typeof glowingStart>>;
	/** What the view keeps of the passes' pipelines (see WebGpuView.passFor). */
	type PassesKept = {
		passGeneric: Record<string, unknown>;
		passBuilt: Map<string, GPURenderPipeline | null>;
		reflHalve: GPURenderPipeline | null;
		frameBits: number;
	};
	/** The six passes whose shaders read the switches, built at init only with every shader. */
	const PASS_KINDS = ["refl", "reflImage", "coarse", "glowSolid", "glowOnDepth", "glowSeen"];
	const passCamera: Camera = { eye: [60, 50, 60], at: [8, 30, 11], near: 0.5, far: 5000 };
	const passShot = async ({ view, stand }: Started) => {
		view.draw(passCamera);
		await view.settled();
		const c = stand.current()!;
		return frameFigures(c.device, c.texture);
	};
	/** The canvas's pixels, read back (rows padded to 256 bytes). */
	const passPixels = async ({ stand }: Started) => {
		const { device, texture } = stand.current()!;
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
		const out = new Uint8Array(buffer.getMappedRange().slice(0));
		buffer.unmap();
		buffer.destroy();
		return out;
	};
	/** The share of two frames' channels more than `by` apart. */
	const unlike = (a: Uint8Array, b: Uint8Array, by: number) => {
		let n = 0;
		for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > by) n++;
		return n / a.length;
	};

	/**
	 * "Build every shader" off: init builds none of the reflection cube's,
	 * coarse cells' or glow source's pipelines for every switch (on the A15,
	 * 1.1 to 1.7 s each, 6 Dec 2026), nor the cube's halving; each is built
	 * for the switches, and once they are the place draws as with every
	 * shader built, glow, reflections and coarse cells all drawn. A switch
	 * changed draws meanwhile with the pipelines last built, with no error.
	 */
	it("builds the glow and reflection passes for the switches, and the coarse fill for every switch, alone", async () => {
		expect(featureOn(onThisDevice(qualityLevel(TOP_LEVEL).features), "sceneReflections")).toBe(
			true,
		);
		// Its pixels once the switches' pipelines are built, and enough frames
		// for the coarse cells' fill, a few slices a frame.
		const settle = async (s: Started, features = s.features) => {
			s.view.setRender({ ...DEFAULT_RENDER, features });
			await s.view.pipelinesReady();
			for (let i = 0; i < SKY_COARSE_CELLS[1] / SKY_COARSE_SLICES + 8; i++) await passShot(s);
			return passPixels(s);
		};
		const lean = await glowingStart(false);
		const kept = lean.view as unknown as PassesKept;
		// Init built none of the six for every switch, nor the halving.
		expect(PASS_KINDS.filter((k) => kept.passGeneric[k])).toEqual([]);
		expect(kept.reflHalve).toBeNull();
		// Before the switches' lit set: an empty frame, no pass drawn, no error.
		expect((await passShot(lean)).varied).toBe(0);
		const leanLit = await settle(lean);
		expect(
			PASS_KINDS.filter(
				(k) => !kept.passBuilt.get(k === "coarse" ? "coarse every" : `${k} ${kept.frameBits}`),
			),
		).toEqual([]);
		const drawn = lean.view.redraws();
		expect(drawn.glowSources).toBeGreaterThan(0);
		expect(drawn.probeFaces).toBeGreaterThan(0);
		expect(drawn.coarseCells).toBeGreaterThan(0);
		// Every shader built, drawn with the passes' pipelines for every switch
		// alone (as before the switches' own are built): the same picture.
		const full = await glowingStart(true);
		const fullKept = full.view as unknown as PassesKept & {
			passFor: (kind: string, bits: number) => unknown;
		};
		expect(PASS_KINDS.filter((k) => !fullKept.passGeneric[k])).toEqual([]);
		fullKept.passFor = (kind: string) => fullKept.passGeneric[kind] ?? null;
		expect(unlike(leanLit, await settle(full), 2)).toBeLessThan(0.0005);
		// The glow and the cube's reflection both show, so that comparison
		// covers them: about 0.8% and 0.5% of the channels on Dawn.
		const noGlow = await settle(lean, { ...lean.features, neonGlow: false });
		const noRefl = await settle(lean, { ...lean.features, sceneReflections: false });
		expect(unlike(leanLit, noGlow, 2)).toBeGreaterThan(0.002);
		expect(unlike(leanLit, noRefl, 2)).toBeGreaterThan(0.002);
		expect(unlike(leanLit, await settle(lean), 2)).toBe(0);
		// A switch changed: drawn with the passes last built until its own are.
		const glows = lean.view.redraws().glowSources ?? 0;
		lean.view.setRender({
			...DEFAULT_RENDER,
			features: { ...lean.features, farShadows: !featureOn(lean.features, "farShadows") },
		});
		const meanwhile = await passShot(lean);
		expect(meanwhile.varied).toBeGreaterThan(0.3);
		expect(lean.view.redraws().glowSources ?? 0).toBeGreaterThan(glows);
		await lean.view.pipelinesReady();
		await passShot(lean);
		expect(
			PASS_KINDS.filter(
				(k) => !kept.passBuilt.get(k === "coarse" ? "coarse every" : `${k} ${kept.frameBits}`),
			),
		).toEqual([]);
		await lean.view.gone();
		expect(lean.view.gpuErrors()).toEqual([]);
		expect(full.view.gpuErrors()).toEqual([]);
		lean.view.destroy();
		full.view.destroy();
	}, 180_000);

	/**
	 * "Time each shader at the next start" (traceShaders): the start builds
	 * its pipelines one after another and writes each one's time to the start
	 * log, lit sets' pipelines by kind, and draws as an untimed start does.
	 */
	it("times each pipeline alone when a start is traced", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const log = await import("../src/extensions/placeEditor/app/viewport/startLog.js");
		const kept = new Map<string, string>();
		const had = (globalThis as { localStorage?: unknown }).localStorage;
		Object.assign(globalThis, {
			localStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				setItem: (key: string, value: string) => kept.set(key, value),
				removeItem: (key: string) => kept.delete(key),
			},
		});
		try {
			log.askShaderTrace(true);
			expect(log.takeShaderTrace()).toBe(true);
			// Taken once: the start after is not timed.
			expect(log.takeShaderTrace()).toBe(false);
			log.beginStart("View starting");
			const { scene, lighting } = m103();
			const view = new WebGpuView("off");
			view.traceShaders = true;
			const { canvas } = standInCanvas();
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			const top = qualityLevel(TOP_LEVEL);
			const features = onThisDevice(top.features);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(lighting, features));
			await view.pipelinesReady();
			const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
			view.draw(camera);
			await view.settled();
			const timed = log.startRuns()[0].steps.filter((s) => s.step === "Pipeline");
			expect(timed.length).toBeGreaterThan(15);
			expect(timed.every((s) => /, \d+ ms$/.test(s.note ?? ""))).toBe(true);
			expect(timed.some((s) => (s.note ?? "").startsWith("lit solid"))).toBe(true);
			// One after another: each is written after the one before it finished.
			const at = timed.map((s) => s.at);
			expect(at).toEqual([...at].sort((a, b) => a - b));
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		} finally {
			Object.assign(globalThis, { localStorage: had });
		}
	}, 180_000);

	/**
	 * A traced start without every shader: the passes built for the switches
	 * are timed by name, as the lit set's are, and the cube's halving at its
	 * first use; none for every switch is built; the shader module has its own
	 * step; and "Pipelines ready" is written once, when they are all built.
	 */
	it("times the passes built for the switches when a start is traced", async () => {
		const log = await import("../src/extensions/placeEditor/app/viewport/startLog.js");
		const kept = new Map<string, string>();
		const had = (globalThis as { localStorage?: unknown }).localStorage;
		Object.assign(globalThis, {
			localStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				setItem: (key: string, value: string) => kept.set(key, value),
				removeItem: (key: string) => kept.delete(key),
			},
		});
		try {
			log.beginStart("View starting");
			const started = await glowingStart(false, true);
			await started.view.pipelinesReady();
			for (let i = 0; i < 3; i++) await passShot(started);
			const steps = log.startRuns()[0].steps;
			const notes = steps.filter((s) => s.step === "Pipeline").map((s) => s.note ?? "");
			const bits = (started.view as unknown as PassesKept).frameBits;
			expect(
				PASS_KINDS.filter((k) => !notes.some((n) => n.startsWith(`${k} (set ${bits})`))),
			).toEqual([]);
			expect(notes.some((n) => n.startsWith("reflHalve (first use)"))).toBe(true);
			// None of the six for every switch: no generic glow, cube or cell fill.
			expect(
				notes.filter((n) => /^(vsGlow\/|vsRefl\/|vsImageRefl\/|vsCell\/fsCoarse)/.test(n)),
			).toEqual([]);
			expect(steps.filter((s) => s.step === "Shader module")).toHaveLength(1);
			expect(steps.filter((s) => s.step === "Pipelines ready")).toHaveLength(1);
			expect(started.view.gpuErrors()).toEqual([]);
			started.view.destroy();
		} finally {
			Object.assign(globalThis, { localStorage: had });
		}
	}, 180_000);

	/**
	 * The passes built for the switches (passFor) compile one at a time: asked
	 * for together, six compiled side by side in Safari while the place's
	 * assets loaded, and an A12X iPad froze (canary.259).
	 */
	it("builds the switches' pass pipelines one at a time", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const view = new WebGpuView("off");
		view.buildCatchAll = false;
		const { canvas } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		const held = view as unknown as { device: GPUDevice };
		const real = held.device;
		const PASSES = new Set(["fsRefl", "fsImageRefl", "fsCoarse", "fsGlowWide", "fsGlowSeenWide"]);
		let now = 0;
		let most = 0;
		let passes = 0;
		held.device = new Proxy(real, {
			get(target, key) {
				if (key === "createRenderPipelineAsync")
					return async (desc: GPURenderPipelineDescriptor) => {
						const pass = PASSES.has(desc.fragment?.entryPoint ?? "");
						if (pass) {
							passes++;
							most = Math.max(most, ++now);
						}
						try {
							return await target.createRenderPipelineAsync(desc);
						} finally {
							if (pass) now--;
						}
					};
				const value = Reflect.get(target, key);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		view.draw(camera);
		await view.pipelinesReady();
		for (let i = 0; i < 4; i++) {
			view.draw(camera);
			await view.settled();
		}
		expect(passes).toBeGreaterThan(1);
		expect(most).toBe(1);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 180_000);

	/**
	 * The Sky light path view tints the picture by how each pixel's sky share
	 * was found (skyPath, SKY_PATH_TINTS): drawn without a GPU error, and not
	 * the plain picture.
	 */
	it("tints the picture by the way each pixel's sky share was found", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const shot = async (mode: RenderMode) => {
			const view = new WebGpuView("off");
			const stand = standInCanvas();
			await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, mode, features });
			view.setLighting(litFor(lighting, features));
			await view.pipelinesReady();
			for (let i = 0; i < 8; i++) {
				view.draw(camera);
				await view.settled();
			}
			const c = stand.current()!;
			const figures = await frameFigures(c.device, c.texture);
			const errors = view.gpuErrors();
			view.destroy();
			return { figures, errors };
		};
		const plain = await shot("lit");
		const path = await shot("skyPath");
		expect(path.errors).toEqual([]);
		expect(Math.abs(path.figures.mean - plain.figures.mean)).toBeGreaterThan(1);
	}, 180_000);

	/**
	 * A view of M103 (or `place`) in `mode`, drawn until settled at the top
	 * level with `features` over its own and `lighting` over M103's: its
	 * pixels, and the GPU's errors.
	 */
	async function viewPixels(
		mode: RenderMode,
		{
			place,
			lighting: over = {},
			features: more = {},
			camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 },
		}: { place?: PlaceScene; lighting?: object; features?: object; camera?: Camera } = {},
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const top = qualityLevel(TOP_LEVEL);
		const features = { ...onThisDevice(top.features), ...more };
		const view = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place ?? scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, mode, features });
		view.setLighting(litFor({ ...lighting, ...over }, features));
		await view.pipelinesReady();
		for (let i = 0; i < 8; i++) {
			view.draw(camera);
			await view.settled();
		}
		const c = stand.current()!;
		const out = await pixels(c.device, c.texture);
		const errors = view.gpuErrors();
		view.destroy();
		return { pixels: out, errors };
	}

	/** The share of two pictures' pixels whose channels differ by more than `by`. */
	function pixelsUnlike(a: Uint8Array, b: Uint8Array, by: number): number {
		let n = 0;
		for (let i = 0; i < a.length; i += 4)
			if ([0, 1, 2].some((k) => Math.abs(a[i + k] - b[i + k]) > by)) n++;
		return n / (a.length / 4);
	}

	/**
	 * The Reflections view (debug.w 5, reflSeen): M103 with a mirror in view
	 * (SmoothPlastic, Reflectance 1) is tinted where it reads reflections, and
	 * with Sky and Scene reflections switched off nothing reads them, so the view is the
	 * plain picture.
	 */
	it("tints the picture by how much of each pixel's colour reflections gave", async () => {
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { scene } = m103();
		const blocks = scene.kinds.block;
		const data = new Float32Array(blocks.data.length + SCENE_STRIDE);
		data.set(blocks.data);
		const row = blocks.data.slice(0, SCENE_STRIDE);
		const words = new Uint32Array(row.buffer);
		// The material's row in the low byte, Reflectance x 255 in the next.
		words[14] =
			(words[14] & ~0xffff) | MATERIALS.findIndex((m) => m.name === "SmoothPlastic") | (255 << 8);
		words[12] = 0xffffffff;
		row.set([10, 0, 0, 0, 10, 0, 0, 0, 10], 0);
		row.set([2, 30, 16], 9);
		data.set(row, blocks.count * SCENE_STRIDE);
		const place = { ...scene, kinds: { ...scene.kinds, block: { data, count: blocks.count + 1 } } };
		// Square to the mirror's face, 24 studs off: a third of the screen high.
		const camera: Camera = { eye: [2, 32, 45], at: [2, 30, 16], near: 0.5, far: 5000 };
		const plain = await viewPixels("lit", { place, camera });
		const seen = await viewPixels("reflections", { place, camera });
		expect(seen.errors).toEqual([]);
		// The mirror's face and the rest that reflect: a share of the screen, not all of it.
		const tinted = pixelsUnlike(plain.pixels, seen.pixels, 8);
		expect(tinted).toBeGreaterThan(0.01);
		expect(tinted).toBeLessThan(0.9);
		const off = { skyReflections: false, sceneReflections: false };
		const plainOff = await viewPixels("lit", { place, camera, features: off });
		const seenOff = await viewPixels("reflections", { place, camera, features: off });
		expect(seenOff.errors).toEqual([]);
		expect(pixelsUnlike(plainOff.pixels, seenOff.pixels, 2)).toBeLessThan(0.001);
	}, 240_000);

	/**
	 * The Atmosphere haze view (debug.w 7, airTook): M103 in an Atmosphere of
	 * Density 0.5 is tinted by what the haze took, and with no haze or fog the
	 * view is the plain picture.
	 */
	it("tints the picture by how much of each pixel's light the haze took", async () => {
		const { hazePerStud } = await import("../src/extensions/placeEditor/core/lighting.js");
		const { lighting } = m103();
		const fog = { ...lighting.fog, on: false };
		const hazy = { hazeDensity: hazePerStud(0.5), fog };
		const plain = await viewPixels("lit", { lighting: hazy });
		const haze = await viewPixels("haze", { lighting: hazy });
		expect(haze.errors).toEqual([]);
		expect(pixelsUnlike(plain.pixels, haze.pixels, 8)).toBeGreaterThan(0.2);
		const clear = { hazeDensity: 0, fog };
		const plainClear = await viewPixels("lit", { lighting: clear });
		const hazeClear = await viewPixels("haze", { lighting: clear });
		expect(hazeClear.errors).toEqual([]);
		expect(pixelsUnlike(plainClear.pixels, hazeClear.pixels, 2)).toBeLessThan(0.001);
	}, 240_000);

	/**
	 * The Glow area view (p.y, glowEdge): a small Neon part's glow rectangle
	 * outlined two pixels inside its edge, moving (the glow added in the
	 * place's pass, scissored to the rectangle) and still (the composite), and
	 * the rest of the picture as the final output's. With nothing glowing
	 * there is no rectangle, and no outline.
	 */
	it("outlines the glow's rectangle, moving and still, and nothing with no glow", async () => {
		const { view, frame, plastic } = await neonView([[2, [0, 0, 0]]]);
		const rect = () =>
			(
				view as unknown as {
					glowSpanNow: { reach: { x0: number; y0: number; x1: number; y1: number } } | null;
				}
			).glowSpanNow?.reach ?? null;
		for (const how of ["moving", "still"] as const) {
			const lit = await frame({}, how, true, "lit");
			const area = await frame({}, how, true, "glowArea");
			const r = rect();
			if (!r) throw new Error("a rectangle");
			// A small part's rectangle: inside the screen, with room round it.
			expect(r.x0).toBeGreaterThan(0);
			expect(r.x1).toBeLessThan(WIDTH);
			let edge = 0;
			let notEdge = 0;
			let elsewhere = 0;
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					const i = (y * WIDTH + x) * 4;
					const inside = x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
					const near = Math.min(x - r.x0, y - r.y0, r.x1 - 1 - x, r.y1 - 1 - y) < 2;
					if (inside && near) {
						edge++;
						// Full red and blue (the canvas is BGRA, magenta either way).
						if (area[i] < 250 || area[i + 2] < 250) notEdge++;
					} else if ([0, 1, 2].some((k) => Math.abs(area[i + k] - lit[i + k]) > 2)) elsewhere++;
				}
			expect([how, edge > 0, notEdge, elsewhere]).toEqual([how, true, 0, 0]);
		}
		// Every frame laid its glow, both ways counted for the Profiler's Live view.
		const counts = view.stats().glowFrames;
		expect(counts?.moving).toBeGreaterThan(0);
		expect(counts?.laidAfter).toBeGreaterThan(0);
		// Nothing glowing: no rectangle, and the picture as the final output's.
		plastic();
		const lit = await frame({}, "still", true, "lit");
		const area = await frame({}, "still", true, "glowArea");
		expect(rect()).toBeNull();
		expect(pixelsUnlike(lit, area, 2)).toBe(0);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 180_000);

	/**
	 * Inside a hall 600 studs long and 150 tall, roofed, with windows, a
	 * doorway and a skylight, seen down its length from 12 studs over the
	 * floor at Ambient lighting's Grid and Sky light reach 512: no pixel takes
	 * the sky's maps, a lookup each, within the reach. With the coarse cells
	 * 1,024 studs across and 256 high, the far end (560 studs off) and the
	 * roof (134 studs up) did, 17% of the frame, as an A12X's auditorium did
	 * a third of its (5 Dec 2026). Each pixel's way is found from the Sky
	 * light path view's tint, against the picture it is mixed with.
	 */
	it("reads the coarse cells, not the sky's maps, everywhere within Sky light reach indoors", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { SKY_PATH_TINTS } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const { hall, lighting } = await hallScene();
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, hall);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setAmbientGrid(true);
		view.setSkyReach(512);
		view.setLighting(litFor(lighting, features));
		view.setScene(hall);
		const camera: Camera = { eye: [-262, 12, -30], at: [300, 50, 30], near: 0.5, far: 5000 };
		const inner = view as unknown as {
			building: Set<string>;
			coarseFill: unknown;
			coarseAt: Float32Array;
		};
		const shot = async (mode: RenderMode) => {
			view.setRender({ ...DEFAULT_RENDER, mode, features });
			// Until the pipelines are built and the coarse cells filled, a frame's share at a time.
			for (let i = 0; i < 600; i++) {
				view.draw(camera);
				await view.settled();
				await new Promise((r) => setTimeout(r, inner.building.size > 0 ? 10 : 0));
				if (i > 30 && inner.building.size === 0 && !inner.coarseFill && inner.coarseAt[3] > 0.5)
					break;
			}
			await view.pipelinesReady();
			for (let i = 0; i < 4; i++) {
				view.draw(camera);
				await view.settled();
			}
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			const px = await pixels(drawn.device, drawn.texture);
			return { px, bgra: drawn.texture.format.startsWith("bgra") };
		};
		const lit = await shot("lit");
		const path = await shot("skyPath");
		expect(view.gpuErrors()).toEqual([]);
		// Each pixel the way whose tint, mixed with the picture as skyPathTint mixes it, is nearest.
		const tints = [[0.5, 0.5, 0.5], ...SKY_PATH_TINTS.map(([t]) => t)];
		const counts = tints.map(() => 0);
		const channel = (c: number) => (lit.bgra ? 2 - c : c);
		for (let p = 0; p < WIDTH * HEIGHT; p++) {
			let best = 0;
			let nearest = Infinity;
			tints.forEach((t, k) => {
				let d = 0;
				for (let c = 0; c < 3; c++) {
					const want = 0.4 * lit.px[p * 4 + channel(c)] + 0.6 * 255 * t[c];
					d += (path.px[p * 4 + channel(c)] - want) ** 2;
				}
				if (d < nearest) {
					nearest = d;
					best = k;
				}
			});
			counts[best]++;
		}
		const share = (k: number) => counts[k] / (WIDTH * HEIGHT);
		// 1 open sky, 2 the lighting cells, 3 the coarse cells, 4 the maps.
		expect(share(4)).toBeLessThan(0.002);
		expect(share(3)).toBeGreaterThan(0.2);
		expect(share(2)).toBeGreaterThan(0.3);
		view.destroy();
	}, 180_000);

	/**
	 * The Rendering panel's views build their own pipelines the first time
	 * they are drawn, not at every start (deferPipeline, 4 Dec 2026): each
	 * builds, and draws without an error.
	 */
	it("builds each debugging view's pipelines when it is first drawn", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const view = new WebGpuView("off");
		const { canvas } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		const built = view as unknown as Record<string, GPURenderPipeline | undefined>;
		expect(built.wire).toBeUndefined();
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const wanted: [RenderMode, string[]][] = [
			["wireframe", ["wire"]],
			["overdraw", ["countSolid", "imageCount", "heatAdded"]],
			["density", ["density"]],
			["cost", ["heatAdded"]],
			["lights", ["heatAdded"]],
		];
		for (const [mode, names] of wanted) {
			view.setRender({ ...DEFAULT_RENDER, mode, features: onThisDevice(top.features) });
			for (let i = 0; i < 400 && names.some((n) => !built[n]); i++) {
				view.draw(camera);
				await view.settled();
				await new Promise((r) => setTimeout(r, 20));
			}
			view.draw(camera);
			await view.settled();
			expect([mode, names.filter((n) => !built[n]), view.gpuErrors()]).toEqual([mode, [], []]);
		}
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * A BloomEffect with nothing in reach that glows (M103 has no Neon): the
	 * glow left out, and the frame drawn into the canvas (glow review item 3;
	 * a BloomEffect is Neon's glow's strength alone from 1.1.0-canary.221).
	 */
	it("draws a BloomEffect with no glowing part in reach", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
		const bloomed = {
			...lighting,
			post: { ...lighting.post, bloom: { intensity: 1, size: 24, threshold: 0.8 } },
		};
		view.setLighting(litFor(bloomed, onThisDevice(top.features)));
		view.setScene(scene);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		for (let i = 0; i < 6; i++) {
			view.draw(camera);
			await view.settled();
		}
		expect(view.gpuErrors()).toEqual([]);
		const drawn = current();
		if (drawn) expect(await brightness(drawn.device, drawn.texture)).toBeGreaterThan(0.5);
		view.destroy();
	}, 120_000);

	/**
	 * A place large enough for the far sky maps' box (SKY_FAR_BOX): its whole
	 * place drawn again past the box at SKY_WHOLE_MAP texels (skyWhole), read
	 * past it, with no GPU error; a small place keeps a texel a layer.
	 */
	it("draws the whole place's sky maps past the far box in a large place", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { SKY_WHOLE_MAP } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		// A place of one block first: small, its own maps fine enough.
		const empty = Object.fromEntries(
			Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as typeof scene.kinds;
		const small = {
			...scene,
			kinds: { ...empty, block: { data: scene.kinds.block.data.slice(0, SCENE_STRIDE), count: 1 } },
			translucent: empty,
		};
		await view.init(canvas as unknown as HTMLCanvasElement, small);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		const at = [...scene.kinds.block.data.slice(9, 12)];
		const camera: Camera = {
			eye: [at[0] + 60, at[1] + 50, at[2] + 60],
			at,
			near: 0.5,
			far: 5000,
		};
		const whole = () => (view as unknown as { skyWhole: GPUTexture }).skyWhole.width;
		const frames = async (n: number) => {
			for (let i = 0; i < n; i++) {
				view.draw(camera);
				await view.settled();
			}
		};
		view.setScene(small);
		await frames(4);
		expect(whole()).toBe(1);
		// One block moved 8,000 studs off: the place now far wider than its own maps can hold finely.
		const data = scene.kinds.block.data.slice();
		const row = data.slice(0, SCENE_STRIDE);
		row.set([8000, 0, 8000], 9);
		const grown = new Float32Array(data.length + SCENE_STRIDE);
		grown.set(data);
		grown.set(row, data.length);
		const large = {
			...scene,
			kinds: { ...scene.kinds, block: { data: grown, count: scene.kinds.block.count + 1 } },
		};
		view.setScene(large);
		await frames(30);
		expect(whole()).toBe(SKY_WHOLE_MAP);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		const drawn = current();
		expect(drawn).not.toBeNull();
		if (drawn) expect(await brightness(drawn.device, drawn.texture)).toBeGreaterThan(0.5);
		view.destroy();
	}, 120_000);

	/**
	 * Simpler sun shadows (a switch, 1.1.0-canary.222, on by default from .229): the pipelines built
	 * for it, four taps at a shadow's edge and one a corner past the
	 * cascades, draw a place with no GPU error.
	 */
	it("draws with Simpler sun shadows", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = { ...onThisDevice(top.features), simpleSunShadows: true };
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(scene);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		for (let i = 0; i < 4; i++) {
			view.draw(camera);
			await view.settled();
		}
		await view.pipelinesReady();
		view.draw(camera);
		await view.settled();
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		const drawn = current();
		if (drawn) expect(await brightness(drawn.device, drawn.texture)).toBeGreaterThan(0.5);
		view.destroy();
	}, 120_000);

	/**
	 * Sky through thin walls (on trial): once what the parts fill is built,
	 * the lighting cells are filled again with their shares spread sideways
	 * (fsCellSpread, fsCellBlend), with no GPU error.
	 */
	it("spreads the lighting cells' sky through thin walls when switched on", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = { ...onThisDevice(top.features), skyThroughWalls: true };
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(scene);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const inner = view as unknown as { occ: unknown; spreadAt: string | null };
		for (let i = 0; i < 200 && (!inner.occ || inner.spreadAt === null); i++) {
			view.draw(camera);
			await view.settled();
			await new Promise((r) => setTimeout(r, 10));
		}
		expect(inner.occ).toBeTruthy();
		expect(inner.spreadAt).not.toBeNull();
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		const drawn = current();
		if (drawn) expect(await brightness(drawn.device, drawn.texture)).toBeGreaterThan(0.5);
		view.destroy();
	}, 120_000);

	/**
	 * After the parts move, the far and sun maps are drawn at once and the
	 * near ones a share a frame, read once all are (canary.192): drawn whole,
	 * with their thin parts taken out, they cost the A12X 36-40 ms in one frame.
	 */
	it("draws the near sky maps again over several frames once the parts move", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { SCENE_KINDS } = await import("../src/extensions/placeEditor/core/scene.js");
		const view = new WebGpuView("off");
		const { canvas } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
		view.setLighting(litFor(lighting, onThisDevice(top.features)));
		view.setScene(scene);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const frames = async (n: number) => {
			for (let i = 0; i < n; i++) {
				view.draw(camera);
				await view.settled();
			}
		};
		// What the view builds after its start built, and drawn with, so a build
		// finishing (which asks for the maps again) does not fall in what is counted.
		const building = (view as unknown as { building: Set<string> }).building;
		for (let i = 0; i < 200 && building.size > 0; i++) {
			await frames(1);
			await new Promise((r) => setTimeout(r, 25));
		}
		expect(building.size).toBe(0);
		await frames(30);
		const before = view.redraws();
		// One part moved a stud up: another scene, as an edit makes.
		const kind = SCENE_KINDS.find((k) => scene.kinds[k].count > 0);
		expect(kind).toBeDefined();
		const moved = { ...scene, kinds: { ...scene.kinds } };
		if (kind) {
			const data = scene.kinds[kind].data.slice();
			data[10] += 1;
			moved.kinds[kind] = { data, count: scene.kinds[kind].count };
		}
		view.setScene(moved);
		await frames(1);
		const first = view.redraws();
		expect((first.farMaps ?? 0) - (before.farMaps ?? 0)).toBe(1);
		expect(first.nearMaps - before.nearMaps).toBe(0);
		// Eight maps over two steps each, with the thin parts on, then two of cells.
		await frames(20);
		expect(view.redraws().nearMaps - before.nearMaps).toBe(1);
		// A switch that changes what they hold (thin parts), as a quality level
		// does: the same, a share a frame.
		const was = view.redraws();
		view.setRender({
			...DEFAULT_RENDER,
			features: { ...onThisDevice(top.features), thinParts: !onThisDevice(top.features).thinParts },
		});
		await frames(1);
		expect(view.redraws().nearMaps - was.nearMaps).toBe(0);
		await frames(20);
		expect(view.redraws().nearMaps - was.nearMaps).toBe(1);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);

	/**
	 * A view drawing `scene` with `lighting` at quality `level`, Grid's coarse
	 * cells on with `grid` (Sky light reach 512, as a tablet's), settled: every
	 * pipeline it builds built, the lit set for its switches among them.
	 * `eases` off: the cells' eases never built, so every refill is read at
	 * once, as canary.276 read them. `extra`: switches set over the level's.
	 */
	async function settledView(
		scene: PlaceScene,
		lighting: ReturnType<typeof m103>["lighting"],
		level: number,
		grid: boolean,
		camera: Camera,
		eases = true,
		extra: Partial<RenderFeatures> = {},
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		if (!eases) (view as unknown as { makeCellEase: () => void }).makeCellEase = () => undefined;
		const clock = frameClock(view, 1000 / 60);
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const q = qualityLevel(level);
		const features = { ...onThisDevice(q.features), ...extra };
		view.setQuality(viewQuality(q, 1));
		if (grid) {
			view.setAmbientGrid(true);
			view.setSkyReach(512);
		}
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(scene);
		const inner = view as unknown as {
			building: Set<string>;
			genericFrame: boolean;
			easePipes: unknown;
			easeNear: { running: boolean };
			easeCoarse: { running: boolean };
			coarseFill: unknown;
			nearFill: unknown;
		};
		const draw = async (at: Camera) => {
			view.draw(at);
			await view.settled();
		};
		for (let i = 0; i < 400 && (i < 120 || inner.building.size > 0); i++) {
			await draw(camera);
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		for (let i = 0; i < 120; i++) await draw(camera);
		expect(inner.building.size).toBe(0);
		expect(!!inner.easePipes).toBe(eases);
		const shot = async () => {
			await view.gone();
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture);
		};
		const red = () => (current()?.texture.format.startsWith("bgra") ? 2 : 0);
		return { view, inner, clock, draw, shot, red };
	}

	/**
	 * A refill's lighting cells ease over from the set they replace (CellEase)
	 * rather than swap at once. The frame the refill swaps in shows the old
	 * shading, read at the new cells' places: nearer the frame before than a
	 * swap at once is; halfway through CELL_BLEND each pixel lies between
	 * that and the new set's picture; once through, the picture is the new
	 * set's alone, to the byte, as a view without eases (canary.276's swap)
	 * draws it. At a Grid level (Level 16, as a tablet's): the near cells back
	 * home in M103 from 400 studs off, where the coarse cells were read before
	 * the swap; the coarse cells in the hall after its roof is taken off, the
	 * camera 40 studs up so the roof (150) is within Sky light's reach of it:
	 * from 12 up the roof lay past it, and shaded the hall only through the
	 * reach's leak (SKY_REACH).
	 */
	/**
	 * The test switch easeOffTest: a refill's cells take effect at once, as
	 * before canary.277. M103 at a Grid level, the near cells back home from
	 * 400 studs off: no ease runs, and the swap's frame and the frames after
	 * are those of a view whose eases were never built, to the byte.
	 */
	it("reads a refill's lighting cells at once with the ease's test switch on", async () => {
		const home: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const away: Camera = { ...home, eye: [460, 50, 60], at: [400, 0, 0] };
		const run = async (switched: boolean) => {
			const { scene, lighting } = m103();
			const v = await settledView(scene, lighting, 16, true, away, switched, {
				easeOffTest: switched,
			});
			const { view, inner, draw, shot } = v;
			const was = view.redraws().skyCells;
			let frames = 0;
			for (; frames < 400; frames++) {
				await draw(home);
				if (view.redraws().skyCells !== was) break;
			}
			expect(frames).toBeLessThan(400);
			expect(inner.easeNear.running || inner.easeCoarse.running).toBe(false);
			const swap = await shot();
			for (let i = 0; i < 30; i++) await draw(home);
			expect(inner.easeNear.running || inner.easeCoarse.running).toBe(false);
			const end = await shot();
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
			return { swap, end, frames };
		};
		const switched = await run(true);
		const never = await run(false);
		expect(switched.frames).toBe(never.frames);
		expect(switched.swap).toEqual(never.swap);
		expect(switched.end).toEqual(never.end);
	}, 180_000);

	for (const kind of ["near", "coarse"] as const)
		it(`eases the ${kind} lighting cells over after a refill`, async () => {
			const { CELL_BLEND, CELL_EASE_PARTS } = await import(
				"../src/extensions/placeEditor/app/viewport/view.js"
			);
			const home: Camera =
				kind === "near"
					? { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 }
					: { eye: [-262, 40, -30], at: [300, 50, 30], near: 0.5, far: 5000 };
			const away: Camera = { ...home, eye: [460, 50, 60], at: [400, 0, 0] };
			const counter = kind === "near" ? "skyCells" : "coarseCells";
			const run = async (eases: boolean) => {
				const { scene, lighting } =
					kind === "near" ? m103() : await hallScene().then((h) => ({ ...h, scene: h.hall }));
				const v = await settledView(
					scene,
					lighting,
					16,
					true,
					kind === "near" ? away : home,
					eases,
				);
				const { view, inner, clock, draw, shot } = v;
				const ease = kind === "near" ? inner.easeNear : inner.easeCoarse;
				expect(ease.running).toBe(false);
				// The hall's roof off (its two slabs 4 thick), and the coarse cells found again.
				if (kind === "coarse") {
					const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
					const block = scene.kinds.block;
					const kept: number[] = [];
					for (let k = 0; k < block.count; k++) {
						const row = block.data.subarray(k * SCENE_STRIDE, (k + 1) * SCENE_STRIDE);
						if (!(row[0] === 284 && row[4] === 4)) kept.push(k);
					}
					const data = new Float32Array(kept.length * SCENE_STRIDE);
					kept.forEach((k, i) =>
						data.set(
							block.data.subarray(k * SCENE_STRIDE, (k + 1) * SCENE_STRIDE),
							i * SCENE_STRIDE,
						),
					);
					expect(kept.length).toBe(block.count - 2);
					view.setScene({
						...scene,
						kinds: { ...scene.kinds, block: { data, count: kept.length } },
					});
				}
				// Home, until the refill watched swaps in: the frame before it kept.
				const was = view.redraws()[counter] ?? 0;
				let before = await shot();
				let frames = 0;
				for (; frames < 400; frames++) {
					await draw(home);
					if ((view.redraws()[counter] ?? 0) !== was) break;
					before = await shot();
				}
				expect(frames).toBeLessThan(400);
				// The swap's own frame.
				const swap = await shot();
				const out: { old?: Uint8Array; mid?: Uint8Array; end?: Uint8Array } = {};
				if (eases) {
					expect(ease.running).toBe(true);
					// The clock held: the set replaced in full while all else settles.
					clock.held = true;
					for (let i = 0; i < 60; i++) await draw(home);
					expect(ease.running).toBe(true);
					out.old = await shot();
					// Halfway: a frame for each part, the coarse set's four in turn.
					clock.now += (CELL_BLEND * 1000) / 2;
					for (let i = 0; i < CELL_EASE_PARTS[kind]; i++) await draw(home);
					out.mid = await shot();
					clock.now += CELL_BLEND * 1000;
					await draw(home);
					expect(inner.easeNear.running || inner.easeCoarse.running).toBe(false);
					clock.held = false;
				} else {
					expect(ease.running).toBe(false);
					for (let i = 0; i < 62; i++) await draw(home);
				}
				for (let i = 0; i < 30; i++) await draw(home);
				out.end = await shot();
				expect(inner.genericFrame).toBe(false);
				expect(view.gpuErrors()).toEqual([]);
				const red = v.red();
				view.destroy();
				return { ...out, before, swap, red };
			};
			const eased = await run(true);
			const swapped = await run(false);
			const { old, mid, end, red } = eased;
			if (!old || !mid || !end || !swapped.end) throw new Error("not drawn");
			// Through: the new set's picture alone.
			expect(lumaShift(swapped.end, end, red)).toEqual({
				mean: 0,
				darker: 0,
				brighter: 0,
				p50: 0,
				p95: 0,
				p99: 0,
				max: 0,
			});
			const luma = (p: Uint8Array, i: number) =>
				0.2126 * p[i + red] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2 - red];
			// The pop: pixels 2 luma levels or more off the frame before.
			const popped = (a: Uint8Array, b: Uint8Array) => {
				let n = 0;
				for (let i = 0; i < a.length; i += 4) if (Math.abs(luma(a, i) - luma(b, i)) >= 2) n++;
				return n;
			};
			const pops = {
				eased: popped(eased.before, eased.swap),
				swapped: popped(swapped.before, swapped.swap),
			};
			expect(pops.swapped).toBeGreaterThan((WIDTH * HEIGHT) / 100);
			expect(pops.eased).toBeLessThan(pops.swapped / 4);
			// The ease changed the picture, and halfway each pixel lies between.
			let changed = 0;
			let between = 0;
			let inside = 0;
			for (let i = 0; i < end.length; i += 4) {
				const a = luma(old, i);
				const b = luma(end, i);
				if (Math.abs(a - b) < 2) continue;
				changed++;
				const m = luma(mid, i);
				if (m >= Math.min(a, b) - 1 && m <= Math.max(a, b) + 1) between++;
				if (m > Math.min(a, b) + 0.5 && m < Math.max(a, b) - 0.5) inside++;
			}
			expect(changed).toBeGreaterThan((WIDTH * HEIGHT) / 100);
			expect(between).toBe(changed);
			// Most well inside, not at either end.
			expect(inside).toBeGreaterThan(changed * 0.8);
			const all = lumaShift(old, end, red).mean;
			const half = lumaShift(old, mid, red).mean;
			expect(Math.abs(half)).toBeGreaterThan(Math.abs(all) * 0.25);
			expect(Math.abs(half)).toBeLessThan(Math.abs(all) * 0.75);
		}, 240_000);

	/**
	 * At rest after a flight, every ease through, the picture is the one a
	 * view without eases draws (canary.276's swap at once), to the byte: M103
	 * at the top level (Realtime, the near cells) and the hall at Level 16
	 * with Grid (a tablet's, the coarse cells too). Flown 10 studs a frame at
	 * 60 Hz for two seconds, then held.
	 */
	for (const [name, level, grid] of [
		["M103", TOP_LEVEL, false],
		["M103", 16, true],
		["the hall", TOP_LEVEL, false],
		["the hall", 16, true],
	] as const)
		it(`draws ${name} at rest after a flight as without eases, at Level ${level}${grid ? " with Grid" : ""}`, async () => {
			const { scene, lighting } =
				name === "M103" ? m103() : await hallScene().then((h) => ({ ...h, scene: h.hall }));
			const start: Camera =
				name === "M103"
					? { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 }
					: { eye: [-262, 12, -30], at: [300, 50, 30], near: 0.5, far: 5000 };
			const path = Array.from({ length: 120 }, (_, i): Camera => {
				// Out 600 studs along x and back, so it rests where it began.
				const x = 10 * (i < 60 ? i + 1 : 119 - i);
				return {
					...start,
					eye: [start.eye[0] + x, start.eye[1], start.eye[2]],
					at: [start.at[0] + x, start.at[1], start.at[2]],
				};
			});
			const run = async (eases: boolean) => {
				const { view, inner, draw, shot, red } = await settledView(
					scene,
					lighting,
					level,
					grid,
					start,
					eases,
				);
				const before = view.redraws();
				for (const camera of path) await draw(camera);
				for (let i = 0; i < 240; i++) await draw(start);
				const after = view.redraws();
				expect(inner.easeNear.running || inner.easeCoarse.running).toBe(false);
				expect(inner.nearFill).toBeNull();
				expect(inner.coarseFill).toBeNull();
				expect(inner.genericFrame).toBe(false);
				expect(view.gpuErrors()).toEqual([]);
				const picture = await shot();
				const r = red();
				view.destroy();
				return {
					picture,
					red: r,
					near: (after.skyCells ?? 0) - (before.skyCells ?? 0),
					coarse: (after.coarseCells ?? 0) - (before.coarseCells ?? 0),
				};
			};
			const eased = await run(true);
			const swapped = await run(false);
			// The flight refilled the cells, near and (with Grid) coarse.
			expect(eased.near).toBeGreaterThan(0);
			if (grid) expect(eased.coarse).toBeGreaterThan(0);
			expect(lumaShift(swapped.picture, eased.picture, eased.red)).toEqual({
				mean: 0,
				darker: 0,
				brighter: 0,
				p50: 0,
				p95: 0,
				p99: 0,
				max: 0,
			});
		}, 240_000);

	/**
	 * The motion budget (MotionBudget) over an orbit drag and a pinch zoom as a
	 * profile's moving rows make them, M103 at the top level: no moving frame
	 * takes more than MOTION_BUDGET of background redraws but a single job or
	 * one that waited its limit, never two heavy steps, and nothing waits more
	 * than MOTION_WAIT frames. At rest afterwards the picture is the one drawn
	 * with the budget off, pixel for pixel. The sun's maps drawn over the orbit
	 * are counted: 26 over the orbit and none over the pinch, where canary.271's fit
	 * drew 66 and 3 (the same run on a355b6df, whose picture at rest after it
	 * is this one, byte for byte).
	 */
	it("shares the background redraws out while the camera moves, the picture at rest as without", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MOTION_BUDGET, MOTION_WAIT } = await import(
			"../src/extensions/placeEditor/app/viewport/view.js"
		);
		const target = [0, 0, 0];
		const start = [60, 50, 60];
		const dist = Math.hypot(...start);
		const pitch = Math.asin(start[1] / dist);
		const yaw0 = Math.atan2(start[0], start[2]);
		const pose = (yaw: number, d: number): Camera => {
			const back = [
				Math.cos(pitch) * Math.sin(yaw),
				Math.sin(pitch),
				Math.cos(pitch) * Math.cos(yaw),
			];
			return { eye: target.map((v, a) => v + d * back[a]), at: target, near: 0.5, far: 5000 };
		};
		// 720 px a second at 0.008 radians a pixel, 60 frames a second; the pinch 0.985 a frame.
		const orbit = Array.from({ length: 98 }, (_, i) => pose(yaw0 + (i + 1) * 0.096, dist));
		const turned = yaw0 + 98 * 0.096;
		const pinch = Array.from({ length: 80 }, (_, i) => pose(turned, dist * 0.985 ** (i + 1)));
		const run = async (budgetOn: boolean) => {
			const view = new WebGpuView("off");
			// The cells' eases as at 60 Hz: in time with the frames, both runs alike.
			frameClock(view, 1000 / 60);
			const { canvas, current } = standInCanvas();
			const { scene, lighting } = m103();
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			const top = qualityLevel(TOP_LEVEL);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(top.features) });
			view.setLighting(litFor(lighting, onThisDevice(top.features)));
			view.setScene(scene);
			const inner = view as unknown as {
				building: Set<string>;
				genericFrame: boolean;
				motion: {
					enabled: boolean;
					last: {
						on: boolean;
						jobs: string[];
						spent: number;
						heavy: number;
						aged: string[];
						waited: string[];
					};
				};
			};
			inner.motion.enabled = budgetOn;
			const draw = async (camera: Camera) => {
				view.draw(camera);
				await view.settled();
			};
			// Until everything the view builds after its start is built and drawn
			// with: a pass finishing late (the near maps' opening by compute, the
			// cells' spread) asks for every map again, which is not the motion's.
			const flags = view as unknown as { skyDirty: boolean };
			let quiet = 0;
			for (let i = 0; i < 400 && (inner.building.size > 0 || quiet < 20); i++) {
				quiet = flags.skyDirty ? 0 : quiet + 1;
				await draw(pose(yaw0, dist));
				await new Promise((r) => setTimeout(r, 10));
			}
			expect(inner.building.size).toBe(0);
			// And the lit pipelines for these switches, which `building` does not
			// hold. Without, the first view in the process (Tint compiling the
			// place's shader cold) drew the orbit, the pinch and even its frame at
			// rest with the pipelines for every switch, which differ from the
			// switches' own by a luma level here and there (5 darker, 178 brighter);
			// the second view found them compiled. A probe of this run in 5 fresh
			// processes found the first view's picture drawn so 3 times, and each
			// time those pixels alone differed, gone once pipelinesReady resolved
			// (6 Dec 2026).
			await view.pipelinesReady();
			for (let i = 0; i < 40; i++) await draw(pose(yaw0, dist));
			const before = view.redraws();
			let moving = 0;
			let passed = 0;
			let longest = 0;
			let eased = 0;
			const waiting = new Map<string, number>();
			const counts = { orbit: 0, pinch: 0 };
			for (const [name, path] of [
				["orbit", orbit],
				["pinch", pinch],
			] as const) {
				const was = view.redraws().sunMaps;
				for (const camera of path) {
					await draw(camera);
					const f = inner.motion.last;
					if (!f.on) continue;
					moving++;
					if (f.jobs.includes("ease")) eased++;
					if (f.waited.length > 0) passed++;
					expect(f.heavy).toBeLessThanOrEqual(1);
					if (f.spent > MOTION_BUDGET + 1e-9)
						expect([f.jobs, f.jobs.length === 1 || f.aged.length > 0]).toEqual([f.jobs, true]);
					for (const job of [...waiting.keys()]) if (!f.waited.includes(job)) waiting.delete(job);
					for (const job of f.waited) {
						const n = (waiting.get(job) ?? 0) + 1;
						waiting.set(job, n);
						longest = Math.max(longest, n);
					}
				}
				counts[name] = view.redraws().sunMaps - was;
			}
			const refills = view.redraws().nearMaps - before.nearMaps;
			// At rest: everything left drawn, as before the budget.
			const end = pinch[pinch.length - 1];
			for (let i = 0; i < 150; i++) await draw(end);
			await view.gone();
			expect(view.gpuErrors()).toEqual([]);
			// Drawn with the switches' own pipelines, every ease through.
			expect(inner.genericFrame).toBe(false);
			const easing = view as unknown as { easing(): boolean };
			expect(easing.easing()).toBe(false);
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			const picture = await pixels(drawn.device, drawn.texture);
			view.destroy();
			return { picture, moving, passed, longest, counts, refills, eased };
		};
		const off = await run(false);
		const on = await run(true);
		// The budget applied on the moving frames and passed jobs over, none past
		// its limit, and the near maps' refills kept up with the motion. The
		// cells' eases after those refills were a job of the budget's.
		expect(on.moving).toBeGreaterThan(150);
		expect(off.moving).toBe(0);
		expect(on.passed).toBeGreaterThan(0);
		expect(on.eased).toBeGreaterThan(0);
		expect(on.longest).toBeLessThanOrEqual(MOTION_WAIT);
		expect(on.refills).toBeGreaterThanOrEqual(off.refills);
		// The sun's maps over the orbit and the pinch: see the comment above.
		expect(on.counts).toEqual(off.counts);
		expect(on.counts.orbit).toBeLessThanOrEqual(26);
		expect(on.counts.pinch).toBe(0);
		const change = lumaShift(off.picture, on.picture, 2);
		expect(change).toEqual({ mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 });
	}, 240_000);

	/**
	 * The near maps' opening over only the texels read (nearReadRect), and a
	 * refill's opening over two steps a map. A room of 1-stud walls under a
	 * roof of 1-stud struts, which the opening takes out, the camera inside.
	 * Against the whole map's opening, every texel read comes out bit for bit
	 * the same and so does the frame, after the first draw's eight at once
	 * and after a refill a step at a time; past the footprint the layer holds
	 * depth 1. The refill opens each map's far half with it and its near half
	 * the next step, swaps only once all eight are opened, never with a map
	 * half opened in the set read, and opens a map whole where its scratch
	 * maps were used in between. The packed passes and the four passes alike.
	 */
	it("opens the near maps where they are read alone, a map over two steps, as the whole map's", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const {
			NEAR_READ_GROW,
			SKY_BLOCK,
			SKY_MAP,
			SKY_NEAR_LAYER,
			SKY_VIEWS,
			nearReadRect,
			nearSkyInto,
			sceneBox,
		} = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		// A floor wider than the near maps, the room's walls and struts, and a thick slab.
		const parts: [number[], number[], number][] = [
			[[1200, 1, 1200], [0, -0.5, 0], 205],
			[[1, 14, 40], [-20, 7, 0], 160],
			[[1, 14, 40], [20, 7, 0], 160],
			[[40, 14, 1], [0, 7, -20], 160],
			[[40, 14, 1], [0, 7, 20], 160],
			[[30, 2, 30], [70, 10, 0], 120],
		];
		for (let x = -18; x <= 18; x += 4) parts.push([[1, 1, 40], [x, 14.5, 0], 140]);
		const data = new Float32Array(parts.length * SCENE_STRIDE);
		parts.forEach(([size, at, grey], k) => {
			const row = template.slice();
			const words = new Uint32Array(row.buffer);
			words[12] = (grey | (grey << 8) | (grey << 16) | (255 << 24)) >>> 0;
			words[14] = plastic;
			row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
			row.set(at, 9);
			data.set(row, k * SCENE_STRIDE);
		});
		const empty = Object.fromEntries(
			Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as typeof scene.kinds;
		const rig = {
			...scene,
			kinds: { ...empty, block: { data, count: parts.length } },
			translucent: empty,
			lights: undefined,
			effects: undefined,
		};
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		expect(features.thinParts).toBe(true);
		// Inside the room; then far enough off that the near maps are centred again.
		const inside: Camera = { eye: [8, 7, -12], at: [-6, 1, 8], near: 0.5, far: 5000 };
		const outside: Camera = { eye: [-80, 10, -10], at: [-40, 4, 0], near: 0.5, far: 5000 };
		type Inner = {
			device: GPUDevice;
			skyMaps: GPUTexture;
			nearSet: number;
			nearCentre: number[] | null;
			nearFill: { step: number; half: boolean; block: Float32Array } | null;
			openHalf: { k: number } | null;
			skyOpen?: { packed?: unknown; grow: number };
			building: Set<string>;
			openNearMaps: (
				encoder: GPUCommandEncoder,
				from: number,
				count: number,
				block: Float32Array,
				part?: "all" | "far" | "near",
			) => boolean;
		};
		const make = async (footprint: boolean, packed: boolean) => {
			const view = new WebGpuView("off");
			view.openByPasses = true;
			view.openFootprint = footprint;
			const { canvas, current } = standInCanvas();
			await view.init(canvas as unknown as HTMLCanvasElement, rig);
			view.resize(WIDTH, HEIGHT);
			view.setQuality(viewQuality(top, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(lighting, features));
			view.setScene(rig);
			const inner = view as unknown as Inner;
			for (let i = 0; i < 300 && (i < 4 || inner.building.size > 0); i++) {
				view.draw(inside);
				await view.settled();
				await new Promise((r) => setTimeout(r, 20));
			}
			expect(inner.building.size).toBe(0);
			expect(inner.skyOpen?.packed).toBeTruthy();
			// The four passes, as where the packed ones do not build.
			if (!packed && inner.skyOpen) inner.skyOpen.packed = undefined;
			await view.pipelinesReady();
			return { view, inner, current };
		};
		const frame = async (v: Awaited<ReturnType<typeof make>>, camera: Camera) => {
			v.view.draw(camera);
			await v.view.settled();
		};
		for (const packed of [true, false]) {
			const whole = await make(false, packed);
			const foot = await make(true, packed);
			const both = async (camera: Camera, n: number) => {
				for (let i = 0; i < n; i++) {
					await frame(whole, camera);
					await frame(foot, camera);
				}
			};
			/** The set read, inside each map's footprint and past it, and the frames. */
			const compare = async () => {
				expect(foot.inner.nearSet).toBe(whole.inner.nearSet);
				const centre = foot.inner.nearCentre;
				expect(centre).not.toBeNull();
				expect(whole.inner.nearCentre).toEqual(centre);
				const block = new Float32Array(SKY_BLOCK);
				nearSkyInto(block, sceneBox(rig), centre ?? [0, 0, 0], true);
				const layers = Array.from(
					{ length: SKY_VIEWS },
					(_, k) => SKY_NEAR_LAYER + foot.inner.nearSet * SKY_VIEWS + k,
				);
				const a = await skyLayers(whole.inner, layers, SKY_MAP);
				const b = await skyLayers(foot.inner, layers, SKY_MAP);
				const one = new Uint32Array(new Float32Array([1]).buffer)[0];
				const grow = foot.inner.skyOpen?.grow ?? 0;
				expect(grow).toBeGreaterThanOrEqual(16);
				let read = 0;
				let differ = 0;
				let past = 0;
				let pastOne = 0;
				let wholePast = 0;
				for (let k = 0; k < SKY_VIEWS; k++) {
					const [x, y, w, h] = nearReadRect(block, k, NEAR_READ_GROW);
					const [gx, gy, gw, gh] = nearReadRect(block, k, grow);
					for (let ty = 0; ty < SKY_MAP; ty++)
						for (let tx = 0; tx < SKY_MAP; tx++) {
							const i = ty * SKY_MAP + tx;
							if (tx >= x && tx < x + w && ty >= y && ty < y + h) {
								read++;
								if (a[k][i] !== b[k][i]) differ++;
							} else if (tx < gx || tx >= gx + gw || ty < gy || ty >= gy + gh) {
								past++;
								if (b[k][i] === one) pastOne++;
								if (a[k][i] !== one) wholePast++;
							}
						}
				}
				expect(read).toBeGreaterThan(SKY_VIEWS * SKY_MAP * SKY_MAP * 0.3);
				expect([packed, differ]).toEqual([packed, 0]);
				// Past the footprint: nothing there, where the whole map's opening holds the floor.
				expect(past).toBeGreaterThan(0);
				expect(pastOne).toBe(past);
				expect(wholePast).toBeGreaterThan(0);
				const da = whole.current();
				const db = foot.current();
				if (!da || !db) throw new Error("nothing drawn");
				const red = da.texture.format.startsWith("bgra") ? 2 : 0;
				const change = lumaShift(
					await pixels(da.device, da.texture),
					await pixels(db.device, db.texture),
					red,
				);
				expect(change).toEqual({ mean: 0, darker: 0, brighter: 0, p50: 0, p95: 0, p99: 0, max: 0 });
			};
			// The first draw's eight at once, as on a page's first frame.
			whole.inner.nearCentre = null;
			foot.inner.nearCentre = null;
			await both(inside, 24);
			await compare();
			// Centred again: a refill a step a frame, at rest after the move.
			const calls: { from: number; count: number; part: string; half: boolean }[] = [];
			const open = foot.inner.openNearMaps.bind(foot.view);
			foot.inner.openNearMaps = (encoder, from, count, block, part = "all") => {
				const half = open(encoder, from, count, block, part);
				calls.push({ from, count, part, half });
				return half;
			};
			const stages: Record<string, number>[] = [];
			foot.view.setProfiling((f) => stages.push(f as Record<string, number>));
			whole.view.setProfiling(() => undefined);
			const set = foot.inner.nearSet;
			const other = (1 - set) * SKY_VIEWS;
			let steps = 0;
			let clobbered = false;
			while (foot.inner.nearSet === set && steps < 40) {
				await frame(whole, outside);
				await frame(foot, outside);
				steps++;
				// A map half opened is never in the set read.
				const held = foot.inner.openHalf;
				if (held) expect(Math.floor(held.k / SKY_VIEWS)).not.toBe(foot.inner.nearSet);
				// Map 2's far half done: the scratch maps used for another map, as
				// an opening of all eight would, before its near half.
				const fill = foot.inner.nearFill;
				if (!clobbered && fill && fill.step === 2 && fill.half) {
					clobbered = true;
					const encoder = foot.inner.device.createCommandEncoder();
					expect(open(encoder, other + 7, 1, fill.block)).toBe(false);
					foot.inner.device.queue.submit([encoder.finish()]);
					expect(foot.inner.openHalf).toBeNull();
				}
			}
			expect(clobbered).toBe(true);
			// Eight maps over two steps each, then the cells in two.
			expect(steps).toBe(2 * SKY_VIEWS + 2);
			expect(foot.inner.nearFill).toBeNull();
			expect(foot.inner.openHalf).toBeNull();
			expect(calls).toEqual(
				Array.from({ length: SKY_VIEWS }, (_, j) => [
					{ from: other + j, count: 1, part: "far", half: true },
					{ from: other + j, count: 1, part: "near", half: false },
				]).flat(),
			);
			foot.view.setProfiling(null);
			whole.view.setProfiling(null);
			await foot.view.settled();
			await new Promise((r) => setTimeout(r, 100));
			// Thin parts opened a stage in every map step, as before: half a map's each.
			expect(stages.filter((f) => f.skyOpen !== undefined).length).toBe(2 * SKY_VIEWS);
			await both(outside, 24);
			await compare();
			if (packed) {
				// The opening shows: without it the struts keep the sky out of the room.
				for (let i = 0; i < 40; i++) await frame(foot, inside);
				const drawn = foot.current();
				if (!drawn) throw new Error("nothing drawn");
				const opened = await pixels(drawn.device, drawn.texture);
				foot.view.setRender({ ...DEFAULT_RENDER, features: { ...features, thinParts: false } });
				for (let i = 0; i < 40; i++) await frame(foot, inside);
				const shut = await pixels(drawn.device, drawn.texture);
				const red = drawn.texture.format.startsWith("bgra") ? 2 : 0;
				expect(lumaShift(opened, shut, red).darker).toBeGreaterThan(100);
			}
			await whole.view.gone();
			await foot.view.gone();
			expect(whole.view.gpuErrors()).toEqual([]);
			expect(foot.view.gpuErrors()).toEqual([]);
			whole.view.destroy();
			foot.view.destroy();
		}
	}, 600_000);

	/**
	 * Sky light reach's band (skyReachOpen), run on the GPU across it: none of
	 * the open sky within the reach, all of it from a quarter past, and between
	 * no step larger than smoothstep's steepest, so no ring shows.
	 */
	it("eases Sky light reach's band in without a step", async () => {
		const { SKY_REACH_WGSL, SKY_LIGHT_REACH_FADE } = await import(
			"../src/extensions/placeEditor/app/viewport/view.js"
		);
		const adapter = await found?.gpu.requestAdapter();
		const device = await adapter?.requestDevice();
		if (!device) throw new Error("no device");
		held.push(device);
		const count = 1024;
		const reach = 100;
		const module = device.createShaderModule({
			code: /* wgsl */ `${SKY_REACH_WGSL}
@group(0) @binding(0) var<storage, read_write> out: array<f32, ${count}>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
	out[id.x] = skyReachOpen(f32(id.x) / ${count - 1}.0 * ${2 * reach}.0, ${reach}.0);
}`,
		});
		const pipeline = await device.createComputePipelineAsync({
			layout: "auto",
			compute: { module, entryPoint: "main" },
		});
		const out = device.createBuffer({
			size: count * 4,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
		});
		const read = device.createBuffer({
			size: count * 4,
			usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
		});
		const encoder = device.createCommandEncoder();
		const pass = encoder.beginComputePass();
		pass.setPipeline(pipeline);
		pass.setBindGroup(
			0,
			device.createBindGroup({
				layout: pipeline.getBindGroupLayout(0),
				entries: [{ binding: 0, resource: { buffer: out } }],
			}),
		);
		pass.dispatchWorkgroups(count / 64);
		pass.end();
		encoder.copyBufferToBuffer(out, 0, read, 0, count * 4);
		device.queue.submit([encoder.finish()]);
		await read.mapAsync(GPUMapMode.READ);
		const v = new Float32Array(read.getMappedRange().slice(0));
		read.unmap();
		const step = (2 * reach) / (count - 1);
		// smoothstep's steepest: 1.5 over the band's width.
		const steepest = (1.5 * step) / (reach * (SKY_LIGHT_REACH_FADE - 1));
		let most = 0;
		for (let i = 0; i < count; i++) {
			const d = i * step;
			if (d <= reach) expect(v[i]).toBe(0);
			if (d >= reach * SKY_LIGHT_REACH_FADE) expect(v[i]).toBeCloseTo(1, 6);
			if (i > 0) {
				expect(v[i]).toBeGreaterThanOrEqual(v[i - 1]);
				most = Math.max(most, v[i] - v[i - 1]);
			}
		}
		expect(most).toBeGreaterThan(0);
		expect(most).toBeLessThanOrEqual(steepest * 1.001);
		out.destroy();
		read.destroy();
	});

	/**
	 * Sky light reach on the place: none (0) and one past everything drawn
	 * the same, as before it; one between, each pixel between them and one
	 * short of everything, the near shade kept and the far lit as open sky.
	 */
	it("lights the place past Sky light reach as open sky, and as before within it", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		await view.init(canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = onThisDevice(top.features);
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(scene);
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const frames = async (n: number) => {
			for (let i = 0; i < n; i++) {
				view.draw(camera);
				await view.settled();
			}
		};
		const building = (view as unknown as { building: Set<string> }).building;
		for (let i = 0; i < 200 && building.size > 0; i++) {
			await frames(1);
			await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		// Drawn until the reflection cube and the maps are drawn again for what changed.
		const shot = async () => {
			await view.pipelinesReady();
			await frames(24);
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture);
		};
		const unlimited = await shot();
		view.setSkyReach(1e9);
		const past = await shot();
		view.setSkyReach(0.001);
		const short = await shot();
		view.setSkyReach(90);
		const between = await shot();
		view.setSkyReach(0);
		const again = await shot();
		expect(view.gpuErrors()).toEqual([]);
		const differing = (a: Uint8Array, b: Uint8Array) => {
			let n = 0;
			for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
			return n;
		};
		// Unlimited, and a reach past everything drawn, as before.
		expect(differing(unlimited, past)).toBe(0);
		expect(differing(unlimited, again)).toBe(0);
		// The place has shade the sky's light leaves out.
		const pixelsOf = WIDTH * HEIGHT;
		let shaded = 0;
		let kept = 0;
		let opened = 0;
		let outside = 0;
		for (let p = 0; p < pixelsOf; p++) {
			let changed = false;
			let asBefore = true;
			let asOpen = true;
			for (let c = 0; c < 3; c++) {
				const i = p * 4 + c;
				// Each between Unlimited's and the open sky's, a step either way for rounding.
				const lo = Math.min(unlimited[i], short[i]);
				const hi = Math.max(unlimited[i], short[i]);
				if (between[i] < lo - 1 || between[i] > hi + 1) outside++;
				if (unlimited[i] !== short[i]) changed = true;
				if (between[i] !== unlimited[i]) asBefore = false;
				if (between[i] !== short[i]) asOpen = false;
			}
			if (!changed) continue;
			shaded++;
			if (asBefore) kept++;
			if (asOpen) opened++;
		}
		expect(outside).toBe(0);
		expect(shaded).toBeGreaterThan(pixelsOf * 0.01);
		// Near the camera the shade kept; far off, open sky.
		expect(kept).toBeGreaterThan(0);
		expect(opened).toBeGreaterThan(0);
		view.destroy();
	}, 180_000);

	/**
	 * A view of a place built from blocks (blockPlace) at the top level,
	 * settled for `camera`: its pipelines built and its sky maps and cells
	 * drawn for it. `draw` draws a frame where asked. `extra`: switches set
	 * over the level's.
	 */
	async function placeView(
		place: PlaceScene,
		lighting: ReturnType<typeof m103>["lighting"],
		camera: Camera,
		extra: Partial<RenderFeatures> = {},
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = { ...onThisDevice(top.features), ...extra };
		view.setQuality(viewQuality(top, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(lighting, features));
		view.setScene(place);
		const inner = view as unknown as { building: Set<string> };
		const draw = async (at: Camera, n = 1) => {
			for (let i = 0; i < n; i++) {
				view.draw(at);
				await view.settled();
			}
		};
		for (let i = 0; i < 400 && (i < 8 || inner.building.size > 0); i++) {
			await draw(camera);
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
		}
		await view.pipelinesReady();
		await draw(camera, 40);
		const shot = async () => {
			await view.gone();
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return {
				px: await pixels(drawn.device, drawn.texture),
				red: drawn.texture.format.startsWith("bgra") ? 2 : 0,
			};
		};
		/**
		 * After a switch or the light grid changes: drawn until the grid is
		 * filled and eased in and every pipeline asked for is built (the grid's
		 * fill among them, without which nothing is filled), then `n` frames
		 * more. Waited on, not counted: 200 frames drew in well under a second
		 * here while five pipelines were still compiling, so what was judged as
		 * the grid's light was the per-pixel lights' (Dec 2026).
		 */
		const settle = async (at: Camera, n = 30) => {
			for (
				let i = 0;
				i < 2000 && (i < 30 || view.pipelinesBuilding() > 0 || view.lightGridFilling());
				i++
			) {
				await draw(at);
				if (view.pipelinesBuilding() > 0) await new Promise((r) => setTimeout(r, 25));
			}
			await view.pipelinesReady();
			await draw(at, n);
			expect(view.lightGridFilling()).toBe(false);
			expect((view as unknown as { genericFrame: boolean }).genericFrame).toBe(false);
		};
		return { view, draw, shot, settle, features };
	}

	/**
	 * A sealed room under a station's outer cover that lies just past Sky
	 * light's reach (SKY_REACH) of the camera inside: Studio's screen captures
	 * of such a corridor are lit by its lamps alone. The sky's maps kept only
	 * the cover, and the reach was tested along each ray: shadowed at the
	 * reach's height, the sky counted as seen, so the room's lighting cells
	 * read open (canary.280, a showcase place's corridor at 4 of 8 directions
	 * open). What is above the reach is now left out of the maps as they are
	 * drawn, so the room's own roof shades it.
	 */
	it("keeps the sky out of a sealed room whose outer cover lies just past the reach", async () => {
		const { SKY_REACH } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const eye = 8;
		const blocks: [number[], number[]][] = [
			[
				[1200, 2, 1200],
				[0, -1, 0],
			],
			// The room: inside 40 across and 20 high, walls 8 thick (two cells).
			...roomBlocks([-20, 0, -20], [20, 20, 20], 8),
			// The cover, 4 thick, its underside 4 studs past the reach.
			[
				[700, 4, 700],
				[0, eye + SKY_REACH + 6, 0],
			],
		];
		const { place, lighting } = await blockPlace(blocks);
		const camera: Camera = { eye: [0, eye, -12], at: [0, 6, 12], near: 0.5, far: 5000 };
		const { view } = await placeView(place, lighting, camera);
		const inside = await cellShares(view, [
			[0, 6, 0],
			[-12, 4, 10],
			[12, 14, -10],
			[0, 18, 0],
		]);
		expect(view.gpuErrors()).toEqual([]);
		// Closed: SKY_SEEN_LEAST and the spread through the walls at most.
		for (const share of inside) expect(share).toBeLessThan(0.1);
		// Out in the open beside it, under the cover past the reach: the sky seen.
		const [open] = await cellShares(view, [[60, 4, 0]]);
		expect(open).toBeGreaterThan(0.7);
		view.destroy();
	}, 180_000);

	/**
	 * The test switch skyRestTest: no sky map is drawn again for the eye's
	 * height while it moves, and the maps cut parts at the reach in the
	 * vertex stage (skyReachClip), never through the discarding skyReachDepth.
	 * The sealed room under its cover stays shut as with the switch off. The
	 * eye climbs 30 studs out through the roof: no refill while it climbs, so
	 * the cover, now within the reach, is still left out and the open cell
	 * beside the room sees the sky; at rest the maps catch up and the cover
	 * shades it.
	 */
	it("keeps the sealed room shut with the sky maps redrawn only at rest, and catches up once the eye stops", async () => {
		const { SKY_REACH } = await import("../src/extensions/placeEditor/app/viewport/view.js");
		const eye = 8;
		const blocks: [number[], number[]][] = [
			[
				[1200, 2, 1200],
				[0, -1, 0],
			],
			...roomBlocks([-20, 0, -20], [20, 20, 20], 8),
			[
				[700, 4, 700],
				[0, eye + SKY_REACH + 6, 0],
			],
		];
		const { place, lighting } = await blockPlace(blocks);
		const camera = (y: number): Camera => ({
			eye: [0, y, -12],
			at: [0, y - 2, 12],
			near: 0.5,
			far: 5000,
		});
		const { view, draw } = await placeView(place, lighting, camera(eye), { skyRestTest: true });
		const inner = view as unknown as {
			skyReachDepth: GPURenderPipeline;
			skyReachClip?: GPURenderPipeline;
		};
		expect(inner.skyReachClip).toBeDefined();
		// Draws under the discarding pipeline, counted while the switch is on.
		let discarded = 0;
		const proto = GPURenderPassEncoder.prototype as unknown as {
			setPipeline: (p: GPURenderPipeline) => void;
			drawIndexed: (...a: number[]) => void;
		};
		const setPipeline = proto.setPipeline;
		const drawIndexed = proto.drawIndexed;
		const current = new WeakMap<object, GPURenderPipeline>();
		proto.setPipeline = function (this: object, p: GPURenderPipeline) {
			current.set(this, p);
			setPipeline.call(this, p);
		};
		proto.drawIndexed = function (this: object, ...a: number[]) {
			if (current.get(this) === inner.skyReachDepth) discarded++;
			drawIndexed.apply(this, a);
		};
		try {
			const inside = await cellShares(view, [
				[0, 6, 0],
				[-12, 4, 10],
				[12, 14, -10],
				[0, 18, 0],
			]);
			for (const share of inside) expect(share).toBeLessThan(0.1);
			const [open] = await cellShares(view, [[60, 4, 0]]);
			expect(open).toBeGreaterThan(0.7);
			// Up 30 studs over 60 frames, the eye moving every frame.
			const begun = view.nearRefillsBegun();
			const was = view.redraws();
			for (let i = 1; i <= 60; i++) await draw(camera(eye + i / 2));
			expect(view.nearRefillsBegun()).toBe(begun);
			expect(view.redraws().farMaps).toBe(was.farMaps);
			const [moving] = await cellShares(view, [[60, 4, 0]]);
			expect(moving).toBeGreaterThan(0.7);
			// At rest: the maps drawn again for the reach there, the cover within it.
			await draw(camera(eye + 30), 60);
			expect(view.nearRefillsBegun()).toBeGreaterThan(begun);
			const [rested] = await cellShares(view, [[60, 4, 0]]);
			expect(rested).toBeLessThan(0.15);
			expect(discarded).toBe(0);
			expect(view.gpuErrors()).toEqual([]);
		} finally {
			proto.setPipeline = setPipeline;
			proto.drawIndexed = drawIndexed;
			view.destroy();
		}
	}, 180_000);

	/**
	 * skyRestTest's cut at the reach (skyReachClip) brings the corners above
	 * it down onto it: a block square to the axes is cut there exactly, as
	 * skyReachDepth's discard cuts it. A hall whose walls (150 high) cross the
	 * reach of a camera 12 up (128) and whose roof lies past it is drawn the
	 * same, pixel for pixel, with the switch on and off.
	 */
	it("cuts parts across the reach in the vertex stage to the picture the discard drew", async () => {
		const { hall, lighting } = await hallScene();
		const camera: Camera = { eye: [-262, 12, -30], at: [300, 50, 30], near: 0.5, far: 5000 };
		const run = async (on: boolean) => {
			const { view, shot } = await placeView(hall, lighting, camera, { skyRestTest: on });
			const s = await shot();
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
			return s;
		};
		const off = await run(false);
		const on = await run(true);
		expect(lumaShift(off.px, on.px, off.red)).toEqual({
			mean: 0,
			darker: 0,
			brighter: 0,
			p50: 0,
			p95: 0,
			p99: 0,
			max: 0,
		});
	}, 180_000);

	/**
	 * Studio's screen captures of a roof 112 studs above the camera darken
	 * the floor under it as one 64 above does, of one 123 above not at all, and
	 * with the camera raised 60 studs that roof darkens it again (SKY_REACH).
	 * The roof 2.5 times as wide as it is high, as there; the floor's cell
	 * under its middle read from the lighting cells, which the maps fill.
	 */
	it("shades under a roof 112 studs above the camera, not 123, and again with the camera raised", async () => {
		// A cell clear of the floor, which its neighbours' averages would take in.
		const floor = [0, 6, 0];
		const roof = (above: number, eyeY: number): [number[], number[]] => [
			[300, 4, 300],
			[0, eyeY + above + 2, 0],
		];
		const eyeY = 5;
		const camera = (y: number): Camera => ({
			eye: [0, y, -40],
			at: [0, 2, 0],
			near: 0.5,
			far: 5000,
		});
		const ground: [number[], number[]] = [
			[1200, 2, 1200],
			[0, -1, 0],
		];
		const near = await blockPlace([ground, roof(112, eyeY)]);
		const a = await placeView(near.place, near.lighting, camera(eyeY));
		const [under112] = await cellShares(a.view, [floor]);
		expect(a.view.gpuErrors()).toEqual([]);
		a.view.destroy();
		const far = await blockPlace([ground, roof(123, eyeY)]);
		const b = await placeView(far.place, far.lighting, camera(eyeY));
		const [under123] = await cellShares(b.view, [floor]);
		expect(under112).toBeLessThan(0.15);
		expect(under123).toBeGreaterThan(0.85);
		// Raised 60 studs: the maps drawn again for the reach there (SKY_REACH_SLACK).
		await b.draw(camera(eyeY + 30), 4);
		await b.draw(camera(eyeY + 60), 60);
		const [raised] = await cellShares(b.view, [floor]);
		expect(raised).toBeLessThan(0.15);
		expect(b.view.gpuErrors()).toEqual([]);
		b.view.destroy();
	}, 240_000);

	/**
	 * A SurfaceLight's light on a face turned from it (SURFACE_SPREAD): in a
	 * sealed room, under an 8 by 8 face 24 studs up (Angle 90, Range 24), a
	 * board on edge facing the camera, at right angles to the face. Studio's
	 * screen captures of it (7 Dec 2026) are as bright as a board facing the
	 * light 4 studs under the face, and fall off as 3.75 over the distance
	 * below that; the cosine alone left it unlit. The per-pixel lights and the
	 * light grid both, alike. The grid's cells hold the light as the face
	 * turned to it that reads them gets it, half the finest cell further out
	 * (GRID_FILL's lift): read from the cell, the plate 4 studs under the face
	 * had three quarters of its light at 4-stud cells, half at 8, and at 16,
	 * whose cells' middles lay in the light's plane, none (9 Dec 2026).
	 */
	it("lights a board at right angles to a wide SurfaceLight as Studio's captures, per pixel and by the grid", async () => {
		const { LIGHT_STRIDE, LIGHT_SURFACE, SURFACE_SPREAD } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const light = new Array(LIGHT_STRIDE).fill(0);
		light.splice(0, 8, 0, 24, 0, 24, 1, 1, 1, LIGHT_SURFACE);
		light.splice(8, 4, 0, -1, 0, Math.PI / 4);
		light.splice(12, 4, 4, 0, 0, SURFACE_SPREAD * 4);
		light.splice(16, 4, 0, 0, 4, 0);
		const blocks: [number[], number[]][] = [
			...roomBlocks([-30, 0, -30], [30, 30, 30], 8),
			// On edge facing -x: x 0 to 0.4, y 2 to 22 (2 to 22 studs under the face), z -2 to 2.
			[
				[0.4, 20, 4],
				[0.2, 12, 0],
			],
			// Facing up 4 studs under the face, beside it.
			[
				[2, 0.4, 2],
				[-2, 19.8, 3],
			],
		];
		const { place, lighting } = await blockPlace(blocks, light);
		const camera: Camera = { eye: [-24, 26, 0], at: [0, 14, 0], near: 0.5, far: 5000 };
		// LightingStyle Realistic, as the captures' place: Soft lights every face alike.
		const { view, shot, settle, features } = await placeView(
			place,
			{ ...lighting, soft: false },
			camera,
		);
		const luma = (s: { px: Uint8Array; red: number }, p: [number, number]) => {
			const v: number[] = [];
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) {
					const i = ((Math.round(p[1]) + dy) * WIDTH + Math.round(p[0]) + dx) * 4;
					v.push(0.2126 * s.px[i + s.red] + 0.7152 * s.px[i + 1] + 0.0722 * s.px[i + 2 - s.red]);
				}
			return v.sort((x, y) => x - y)[4];
		};
		const at = {
			up: await pixelOf(camera, [-2, 20, 3]),
			board4: await pixelOf(camera, [0, 20, -1]),
			board12: await pixelOf(camera, [0, 12, -1]),
			board20: await pixelOf(camera, [0, 4, -1]),
			// The far wall, out of the light's Range.
			dark: await pixelOf(camera, [30, 14, -20]),
		};
		const read = async () => {
			const s = await shot();
			return Object.fromEntries(Object.entries(at).map(([k, p]) => [k, luma(s, p)])) as Record<
				keyof typeof at,
				number
			>;
		};
		const lightsOn = (on: boolean) =>
			view.setRender({ ...DEFAULT_RENDER, features: { ...features, surfaceLights: on } });
		view.setLightGrid(null);
		lightsOn(false);
		await settle(camera);
		const unlit = await read();
		lightsOn(true);
		await settle(camera);
		const pixel = await read();
		// 4-stud cells last: the spread's switch below is judged by them.
		const cells = {} as Record<4 | 8 | 16, typeof pixel>;
		for (const size of [16, 8, 4] as const) {
			view.setLightGrid(size);
			await settle(camera);
			cells[size] = await read();
		}
		const grid = cells[4];
		expect(view.gpuErrors()).toEqual([]);
		for (const v of [pixel, cells[4], cells[8]]) {
			// Further down, less, but lit: 0.31 at 12, 0.19 at 20.
			expect(v.board12).toBeLessThan(v.board4 - 10);
			expect(v.board20).toBeLessThan(v.board12);
			expect(v.board20).toBeGreaterThan(v.dark + 3);
		}
		// 4 under the face: the spread is 0.94 of the light, as bright as facing it.
		for (const v of [pixel, cells[8]]) expect(Math.abs(v.board4 - v.up)).toBeLessThan(6);
		// The grid's light at a pixel as the per-pixel lights', near enough.
		for (const size of [4, 8] as const)
			for (const k of ["board4", "board12", "board20"] as const)
				expect(Math.abs(cells[size][k] - pixel[k])).toBeLessThan(8);
		expect(Math.abs(cells[8].up - pixel.up)).toBeLessThan(8);
		// At 4-stud cells the plate, a stud inside the face's edge, is read
		// with the cell past the edge, where the cone falls over the 4 studs
		// under the face: about a sixth of its light short (a quarter, read
		// from the cell itself).
		expect(Math.abs(grid.up - pixel.up)).toBeLessThan(16);
		// At 16-stud cells the plate is read 8 studs up, from the cell round
		// the light's plane, twice as wide as its face: lit, if far less.
		expect(cells[16].up).toBeGreaterThan(unlit.up + 10);
		expect(cells[16].up).toBeLessThan(pixel.up);
		// The test switch spreadOffTest: the spread written as 0 into the
		// lights (lightsWithoutSpread), SurfaceLights as before canary.282. The
		// board at right angles to the face goes unlit by it, by the grid and per
		// pixel; the board facing it is as it was; off again, as before.
		const spreadOff = (on: boolean) =>
			view.setRender({ ...DEFAULT_RENDER, features: { ...features, spreadOffTest: on } });
		spreadOff(true);
		await settle(camera);
		const gridOff = await read();
		view.setLightGrid(null);
		await settle(camera);
		const pixelOff = await read();
		for (const [was, now] of [
			[pixel, pixelOff],
			[grid, gridOff],
		] as const) {
			expect(Math.abs(now.up - was.up)).toBeLessThan(2);
			expect(now.board4).toBeLessThan(was.board4 - 20);
			expect(now.board12).toBeLessThan(was.board12);
		}
		spreadOff(false);
		await settle(camera);
		expect(await read()).toEqual(pixel);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * The light grid's test switches, by a SurfaceLight in a sealed room, a
	 * PointLight 2,000 studs off (past the grid, so not every part is drawn
	 * grid-only) and a floor 3,000 studs wide under it all (a part reaching
	 * past the grid). gridOnceTest, on by default, builds the lit pipelines from
	 * gridOnceShader, the lookups after the loop: the same picture, pixel for
	 * pixel. gridOnlyTest, on by default too, draws every part grid-only, the floor too, with no
	 * part left to the pipelines that work each light out: the room the same.
	 */
	it("draws the same light with the grid's lookups after the loop, and every part grid-only", async () => {
		const { LIGHT_STRIDE, LIGHT_SURFACE, LIGHT_POINT, SURFACE_SPREAD } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const { gridOnceShader, placeShaderText } = await import(
			"../src/extensions/placeEditor/app/viewport/webgpu.js"
		);
		// Only gridLamps differs, and the place's own text is untouched.
		for (const half of [false, true]) {
			const text = gridOnceShader(half);
			expect(text).not.toBe(placeShaderText(half));
			expect(text.split("fn gridLamps(").length).toBe(2);
			const without = (t: string) => t.replace(/(\/\/[^\n]*\n)*fn gridLamps\([\s\S]*?\n}\n/, "");
			expect(without(text)).toBe(without(placeShaderText(half)));
		}
		const surface = new Array(LIGHT_STRIDE).fill(0);
		surface.splice(0, 8, 0, 24, 0, 24, 1, 1, 1, LIGHT_SURFACE);
		surface.splice(8, 4, 0, -1, 0, Math.PI / 4);
		surface.splice(12, 4, 4, 0, 0, SURFACE_SPREAD * 4);
		surface.splice(16, 4, 0, 0, 4, 0);
		const point = new Array(LIGHT_STRIDE).fill(0);
		point.splice(0, 8, 2000, 10, 0, 16, 1, 1, 1, LIGHT_POINT);
		const blocks: [number[], number[]][] = [
			...roomBlocks([-30, 0, -30], [30, 30, 30], 8),
			[
				[0.4, 20, 4],
				[0.2, 12, 0],
			],
			[
				[3000, 2, 3000],
				[0, -10, 0],
			],
		];
		const { place, lighting } = await blockPlace(blocks, [...surface, ...point]);
		const camera: Camera = { eye: [-24, 26, 0], at: [0, 14, 0], near: 0.5, far: 5000 };
		const run = async (extra: Partial<RenderFeatures>) => {
			const { view, shot, settle } = await placeView(
				place,
				{ ...lighting, soft: false },
				camera,
				extra,
			);
			view.setLightGrid(4);
			await settle(camera);
			const s = await shot();
			const inner = view as unknown as {
				gridOnlyAll: boolean;
				gridOnceModule?: GPUShaderModule;
				genericFrame: boolean;
				runsGrid: Map<object, number[]>;
				runsRest: Map<object, number[]>;
			};
			// Drawn with the pipelines built for the switches, from gridOnceShader's module where asked.
			expect(inner.genericFrame).toBe(false);
			expect(!!inner.gridOnceModule).toBe(extra.gridOnceTest !== false);
			const count = (m: Map<object, number[]>) => {
				let n = 0;
				for (const runs of m.values()) for (let i = 1; i < runs.length; i += 2) n += runs[i];
				return n;
			};
			const drawn = {
				all: inner.gridOnlyAll,
				grid: count(inner.runsGrid),
				rest: count(inner.runsRest),
			};
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
			return { s, drawn };
		};
		const base = await run({ gridOnceTest: false, gridOnlyTest: false, gridNarrowTest: false });
		// The PointLight lies past the grid: not every part grid-only, the floor
		// drawn with the rest.
		expect(base.drawn.all).toBe(false);
		expect(base.drawn.rest).toBeGreaterThan(0);
		const once = await run({ gridOnceTest: true, gridOnlyTest: false });
		expect(lumaShift(base.s.px, once.s.px, base.s.red)).toEqual({
			mean: 0,
			darker: 0,
			brighter: 0,
			p50: 0,
			p95: 0,
			p99: 0,
			max: 0,
		});
		const only = await run({});
		expect(only.drawn.rest).toBe(0);
		expect(only.drawn.grid).toBe(base.drawn.grid + base.drawn.rest);
		expect(lumaShift(base.s.px, only.s.px, base.s.red)).toEqual({
			mean: 0,
			darker: 0,
			brighter: 0,
			p50: 0,
			p95: 0,
			p99: 0,
			max: 0,
		});
		// gridNarrowTest, on by default, was on in every run but base's: the room
		// lies in the finest cascade, whose blend it never reaches, so with it
		// off the picture is the same.
		const wide = await run({ gridNarrowTest: false });
		expect(lumaShift(base.s.px, wide.s.px, base.s.red).max).toBe(0);
	}, 400_000);

	/**
	 * Atmosphere's haze and the end of the sun's shadows, as fitted to
	 * Studio's screen captures (lighting.ts's hazePerStud, quality.ts's
	 * SHADOW_END): a grey wall 1,000 studs off keeps exp(-1000 * rate) of its
	 * light under a black haze, and a shadow 300 studs off is whole with no
	 * fade, half gone midway through one and gone past its end.
	 */
	it("dims a far wall by the haze's rate and ends the sun's shadows at the fade", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { hazePerStud } = await import("../src/extensions/placeEditor/core/lighting.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const row = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const words = new Uint32Array(row.buffer);
		words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		// Mid grey, opaque.
		words[12] = (128 | (128 << 8) | (128 << 16) | (255 << 24)) >>> 0;
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const blocks = (list: [size: number[], at: number[]][]) => {
			const data = new Float32Array(SCENE_STRIDE * list.length);
			list.forEach(([size, at], i) => {
				const one = row.slice();
				one.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
				one.set(at, 9);
				data.set(one, i * SCENE_STRIDE);
			});
			return {
				...scene,
				kinds: { ...empty(scene.kinds), block: { data, count: list.length } },
				translucent: empty(scene.translucent),
			};
		};
		const wall = blocks([
			[
				[6000, 6000, 1],
				[0, 0, -1000],
			],
		]);
		await view.init(canvas as unknown as HTMLCanvasElement, wall);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = {
			...onThisDevice(top.features),
			bloom: false,
			colourCorrection: false,
			blur: false,
			neonGlow: false,
		};
		view.setShadowMap(top.shadowMap);
		view.setRender({ ...DEFAULT_RENDER, features });
		// The middle of the view: its mean display value, 0 to 255.
		const middle = async (camera: Camera) => {
			for (let i = 0; i < 6; i++) {
				view.draw(camera);
				await view.settled();
			}
			await view.pipelinesReady();
			view.draw(camera);
			await view.settled();
			const drawn = current();
			if (!drawn) return 0;
			const got = await pixels(drawn.device, drawn.texture);
			let sum = 0;
			for (let y = HEIGHT / 2 - 2; y < HEIGHT / 2 + 2; y++)
				for (let x = WIDTH / 2 - 2; x < WIDTH / 2 + 2; x++)
					for (let k = 0; k < 3; k++) sum += got[(y * WIDTH + x) * 4 + k];
			return sum / 48;
		};
		// The view's display curve for a grey, and a display value back to light: see the shaders' display.
		const display = (x: number) => {
			// A grey through the curve's two matrices: each row's sum, then each row's again.
			const w = [1.0, 1.0, 1.0].map(
				(k) =>
					(k * x * (k * x + 0.0245786) - 0.000090537) /
					(k * x * (0.983729 * k * x + 0.432951) + 0.238081),
			);
			return (
				Math.min(1, Math.max(0, 1.60475 * w[0] - 0.53108 * w[1] - 0.07367 * w[2])) ** (1 / 2.2)
			);
		};
		const light = (value: number) => {
			let [lo, hi] = [0, 50];
			for (let i = 0; i < 50; i++) {
				const mid = (lo + hi) / 2;
				if (display(mid) < value / 255) lo = mid;
				else hi = mid;
			}
			return lo;
		};
		const ahead: Camera = { eye: [0, 0, 0], at: [0, 0, -1], near: 0.5, far: 5000 };
		const air = { ...lighting, fog: { ...lighting.fog, on: false }, hazeColour: [0, 0, 0] };
		view.setQuality(viewQuality(top, 1));
		view.setLighting(litFor({ ...air, hazeDensity: 0 }, features));
		const clear = await middle(ahead);
		const rate = hazePerStud(0.26);
		view.setLighting(litFor({ ...air, hazeDensity: rate }, features));
		const hazed = await middle(ahead);
		expect(clear).toBeGreaterThan(40);
		expect(light(hazed) / light(clear)).toBeCloseTo(Math.exp(-1000 * rate), 1);

		// A slab 60 studs over a floor, its shadow 300 studs from the camera, in the middle of the view.
		const sun = [0.3, 0.9, 0.2].map((v) => v / Math.hypot(0.3, 0.9, 0.2));
		const spot = [0, 0, -Math.sqrt(300 * 300 - 150 * 150)];
		const slab = spot.map((v, a) => v + (sun[a] * 60) / sun[1]);
		view.setScene(
			blocks([
				[
					[3000, 2, 3000],
					[0, -1, 0],
				],
				[[60, 2, 60], slab],
			]),
		);
		view.setLighting(litFor({ ...air, hazeDensity: 0, sun, sunShadows: true }, features));
		const down: Camera = { eye: [0, 150, 0], at: spot, near: 0.5, far: 5000 };
		const seen: number[] = [];
		for (const shadowFade of [null, [250, 350], [100, 200]] as const) {
			view.setQuality({ ...viewQuality(top, 1), shadowFade });
			seen.push(await middle(down));
		}
		const [whole, half, none] = seen;
		// Past the fade's end the floor is as with no sun shadows at all.
		view.setLighting(litFor({ ...air, hazeDensity: 0, sun, sunShadows: false }, features));
		expect(Math.abs((await middle(down)) - none)).toBeLessThan(2);
		expect(none - whole).toBeGreaterThan(15);
		expect(half).toBeGreaterThan(whole + 0.2 * (none - whole));
		expect(half).toBeLessThan(none - 0.2 * (none - whole));
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);

	/**
	 * Neon and see-through Glass in the Atmosphere's haze, as fitted to
	 * Studio's screen captures (lighting.ts's neonInHaze and glassHazeLeft):
	 * a full Neon wall 1,000 studs off stays full where a grey one has lost
	 * four tenths of its light, a mid Neon is neonInHaze's, and a wall behind
	 * Glass is dimmed again by the Glass's own distance.
	 */
	it("keeps a bright Neon full in the haze and dims what shows through Glass again", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const { glassHazeLeft, hazePerStud, neonInHaze } = await import(
			"../src/extensions/placeEditor/core/lighting.js"
		);
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		const { scene, lighting } = m103();
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		/** A wall across the view: its material, grey (0 to 255), opacity (0 to 255) and distance. */
		type Wall = [material: string, grey: number, alpha: number, studs: number];
		const pack = (list: Wall[]) => {
			const data = new Float32Array(SCENE_STRIDE * list.length);
			list.forEach(([material, grey, alpha, studs], i) => {
				const one = scene.kinds.block.data.slice(0, SCENE_STRIDE);
				const words = new Uint32Array(one.buffer);
				words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === material);
				words[12] = (grey | (grey << 8) | (grey << 16) | (alpha << 24)) >>> 0;
				one.set([6000, 0, 0, 0, 6000, 0, 0, 0, 1], 0);
				one.set([0, 0, -studs], 9);
				data.set(one, i * SCENE_STRIDE);
			});
			return { data, count: list.length };
		};
		const walls = (solid: Wall[], seeThrough: Wall[] = []) => ({
			...scene,
			kinds: { ...empty(scene.kinds), block: pack(solid) },
			translucent: { ...empty(scene.translucent), block: pack(seeThrough) },
		});
		await view.init(canvas as unknown as HTMLCanvasElement, walls([["Neon", 255, 255, 1000]]));
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features = {
			...onThisDevice(top.features),
			bloom: false,
			colourCorrection: false,
			blur: false,
			neonGlow: false,
			reflections: false,
		};
		view.setShadowMap(top.shadowMap);
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setQuality(viewQuality(top, 1));
		const ahead: Camera = { eye: [0, 0, 0], at: [0, 0, -1], near: 0.5, far: 5000 };
		// The middle of the view: its mean display value, 0 to 255.
		const middle = async () => {
			for (let i = 0; i < 6; i++) {
				view.draw(ahead);
				await view.settled();
			}
			await view.pipelinesReady();
			view.draw(ahead);
			await view.settled();
			const drawn = current();
			if (!drawn) return 0;
			const got = await pixels(drawn.device, drawn.texture);
			let sum = 0;
			for (let y = HEIGHT / 2 - 2; y < HEIGHT / 2 + 2; y++)
				for (let x = WIDTH / 2 - 2; x < WIDTH / 2 + 2; x++)
					for (let k = 0; k < 3; k++) sum += got[(y * WIDTH + x) * 4 + k];
			return sum / 48;
		};
		// The view's display curve for a grey, and a display value back to light: see the shaders' display.
		const display = (x: number) =>
			Math.min(
				1,
				Math.max(
					0,
					(x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081),
				),
			) **
			(1 / 2.2);
		const light = (value: number) => {
			let [lo, hi] = [0, 50];
			for (let i = 0; i < 50; i++) {
				const mid = (lo + hi) / 2;
				if (display(mid) < value / 255) lo = mid;
				else hi = mid;
			}
			return lo;
		};
		const air = { ...lighting, fog: { ...lighting.fog, on: false }, hazeColour: [0, 0, 0] };
		const rate = hazePerStud(0.26);
		const left = Math.exp(-1000 * rate);
		const both = async () => {
			view.setLighting(litFor({ ...air, hazeDensity: 0 }, features));
			const clear = await middle();
			view.setLighting(litFor({ ...air, hazeDensity: rate }, features));
			return [clear, await middle()];
		};

		// A full Neon: all of its face left, where the old rule left 0.61 ** (1 / 2.2) of it.
		const [full, fullHazed] = await both();
		expect(left).toBeLessThan(0.62);
		expect(full).toBeGreaterThan(253);
		expect(fullHazed).toBeGreaterThan(250);

		// A mid Neon: neonInHaze's face, from the face drawn with no haze.
		view.setScene(walls([["Neon", 140, 255, 1000]]));
		const [mid, midHazed] = await both();
		expect(mid).toBeGreaterThan(150);
		expect(mid).toBeLessThan(253);
		const ours = 255 * neonInHaze(mid / 255, (140 / 255) ** 2.2, 0, left);
		expect(Math.abs(midHazed - ours)).toBeLessThan(2);
		expect(midHazed).toBeLessThan(mid - 10);

		// A grey wall, bare and then behind Glass at half its distance.
		view.setScene(walls([["SmoothPlastic", 128, 255, 1000]]));
		const [wall, wallHazed] = await both();
		const alpha = 102 / 255;
		view.setScene(walls([["SmoothPlastic", 128, 255, 1000]], [["Glass", 128, 102, 500]]));
		const [glass, glassHazed] = await both();
		expect(wall).toBeGreaterThan(40);
		// The Glass's own face, from the frame with no haze, then dimmed as any part 500 studs off.
		const face = (glass - wall * (1 - alpha)) / alpha;
		const faceHazed = 255 * display(light(face) * Math.exp(-500 * rate));
		const k = glassHazeLeft(Math.exp(-500 * rate));
		expect(k).toBeLessThan(0.9);
		expect(Math.abs(glassHazed - (faceHazed * alpha + wallHazed * (1 - alpha) * k))).toBeLessThan(
			2,
		);
		// Darker than the wall dimmed once, as it was drawn before.
		expect(glassHazed).toBeLessThan(faceHazed * alpha + wallHazed * (1 - alpha) - 3);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 240_000);
	/**
	 * Lower resolution while moving (motionScale.ts): the place drawn at 70%
	 * across and brought up into the canvas, which stays its size, and the
	 * full size's targets kept while it is smaller (resize's keep), so going
	 * back up makes nothing; the smaller size's are given back at full size.
	 */
	for (const aa of ["off", "taa", "msaa4"] as const)
		it(`draws smaller for a fast move into the same canvas, keeping the full size's targets, ${aa}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const { scene, lighting } = m103();
			const view = new WebGpuView(aa);
			const { canvas, current } = standInCanvas();
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			const top = qualityLevel(TOP_LEVEL);
			const features = onThisDevice(top.features);
			view.setQuality(viewQuality(top, 1));
			view.setLighting(litFor(lighting, features));
			view.setRender({ ...DEFAULT_RENDER, features });
			// As the controller sets it with the setting on: the canvas the output, nothing gathered.
			view.setUpscale({ width: WIDTH, height: HEIGHT }, "still", false);
			for (let i = 0; i < 400 && !view.upscaleReady(); i++)
				await new Promise((r) => setTimeout(r, 10));
			expect(view.upscaleReady()).toBe(true);
			await view.pipelinesReady();
			let yaw = 0;
			const frames = async (n: number) => {
				for (let i = 0; i < n; i++) {
					yaw += 0.05;
					view.draw({
						eye: [Math.sin(yaw) * 80, 40, Math.cos(yaw) * 80],
						at: [0, 0, 0],
						near: 0.5,
						far: 5000,
					});
					await view.settled();
				}
			};
			const inner = view as unknown as Record<string, unknown>;
			const NAMES = [
				"frame",
				"frameAcross",
				"depth",
				"msaa",
				"pickTarget",
				"pickDepth",
				"glowFull",
				"glowDepth",
				"lampLight",
				"aaColour",
				"aaHistory",
				"upIn",
			];
			// Each target by itself, TAA's two histories each: compared object for object, as
			// toEqual finds any two of Dawn's textures alike.
			const targets = () => NAMES.flatMap((n) => inner[n]);
			const same = (a: unknown[], b: unknown[]) =>
				a.length === b.length && a.every((t, i) => t === b[i]);
			const low = [Math.round(WIDTH * 0.7), Math.round(HEIGHT * 0.7)] as const;
			await frames(3);
			const full = targets();
			// The first time down makes the smaller size's targets; the canvas stays.
			view.resize(low[0], low[1], true);
			await frames(3);
			const small = targets();
			// Another size's own: none of them shared.
			expect(small.some((t, i) => t && t === full[i])).toBe(false);
			expect((inner.frame as GPUTexture).width).toBe(low[0]);
			expect((inner.upIn as GPUTexture).width).toBe(low[0]);
			expect(canvas.width).toBe(WIDTH);
			const shown = current();
			expect(shown?.texture.width).toBe(WIDTH);
			expect(shown?.texture.height).toBe(HEIGHT);
			// Drawn, brought up: not black.
			if (shown) expect((await frameFigures(shown.device, shown.texture)).mean).toBeGreaterThan(5);
			// Up and down again, twice: the full size's own targets each time up,
			// nothing kept at full size; each drop makes the smaller ones afresh.
			let before = small;
			for (let round = 0; round < 2; round++) {
				view.resize(WIDTH, HEIGHT, true);
				await frames(2);
				expect(same(targets(), full)).toBe(true);
				expect((inner as { aside: unknown }).aside).toBeNull();
				view.resize(low[0], low[1], true);
				await frames(2);
				const again = targets();
				expect((inner.frame as GPUTexture).width).toBe(low[0]);
				expect(again.some((t, i) => t && (t === full[i] || t === before[i]))).toBe(false);
				before = again;
			}
			// Up for good: a size of its own (a window resized) gives the kept one back.
			view.resize(WIDTH, HEIGHT, true);
			canvas.width = WIDTH + 8;
			view.resize(WIDTH + 8, HEIGHT);
			view.setUpscale({ width: WIDTH + 8, height: HEIGHT }, "still", false);
			expect((inner as { aside: unknown }).aside).toBeNull();
			await frames(2);
			await view.gone();
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}, 180_000);

	/**
	 * A DepthOfFieldEffect, as fitted to Studio's screen captures (view.ts's
	 * dofFar): boards past its far edge blur more the farther they are, those
	 * inside its focus stay as they were, and a sharp part in front of a
	 * blurred wall keeps its edge, with none of it spread round it. Off,
	 * absent, at no intensity, near only with nothing in front of its near
	 * edge, or with its switch off: no pass, and the frame drawn without it.
	 */
	it("blurs by depth for a DepthOfFieldEffect, and draws nothing for one that blurs nothing", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE } = await import("../src/extensions/placeEditor/core/scene.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		// Big enough for the blur to show: sigma at most 7 pixels of a 1042-pixel view.
		const [wide, high] = [800, 520];
		Object.assign(canvas, { width: wide, height: high, clientWidth: wide, clientHeight: high });
		const { scene, lighting } = m103();
		const row = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const words = new Uint32Array(row.buffer);
		words[14] = (words[14] & ~255) | MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		// A view pixel at a distance, in studs: 70 degrees down the view.
		const f = high / 2 / Math.tan((35 * Math.PI) / 180);
		const studs = (px: number, d: number) => (px * d) / f;
		const parts: [number[], number[], number[]][] = [];
		// A row of boards, white then black, the edge between at `edges`' column.
		const distances = [10, 20, 40, 80, 160, 320];
		const edges = distances.map((_, i) => Math.round(66 + i * 133));
		distances.forEach((d, i) => {
			const x = studs(edges[i] - wide / 2, d);
			const y = studs(high / 2 - 150, d);
			const side = studs(100, d);
			parts.push([
				[side / 2, side, 0.05],
				[x - side / 4, y, -d],
				[230, 230, 230],
			]);
			parts.push([
				[side / 2, side, 0.05],
				[x + side / 4, y, -d],
				[0, 0, 0],
			]);
		});
		// A striped wall 200 studs off, and a red post 15 studs off in front of it.
		const wall = 200;
		for (let k = 0; k < 20; k++)
			parts.push([
				[studs(40, wall), studs(160, wall), 1],
				[studs(20 + k * 40 + 20 - wide / 2, wall), studs(high / 2 - 390, wall), -wall],
				k % 2 ? [0, 0, 0] : [230, 230, 230],
			]);
		const post = { at: 400, width: 24, d: 15 };
		parts.push([
			[studs(post.width, post.d), studs(160, post.d), 0.05],
			[studs(post.at - wide / 2, post.d), studs(high / 2 - 390, post.d), -post.d],
			[220, 30, 30],
		]);
		const data = new Float32Array(SCENE_STRIDE * parts.length);
		parts.forEach(([size, at, colour], i) => {
			const one = row.slice();
			new Uint32Array(one.buffer)[12] =
				(colour[0] | (colour[1] << 8) | (colour[2] << 16) | (255 << 24)) >>> 0;
			one.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
			one.set(at, 9);
			data.set(one, i * SCENE_STRIDE);
		});
		const rig = {
			...scene,
			kinds: { ...empty(scene.kinds), block: { data, count: parts.length } },
			translucent: empty(scene.translucent),
		};
		await view.init(canvas as unknown as HTMLCanvasElement, rig);
		view.resize(wide, high);
		const top = qualityLevel(TOP_LEVEL);
		const base = { ...onThisDevice(top.features), atmosphere: false, fog: false, bloom: false };
		view.setQuality(viewQuality(top, 1));
		const camera: Camera = { eye: [0, 0, 0], at: [0, 0, -1], near: 0.5, far: 5000 };
		const drawn = async (
			depthOfField: { far: number; near: number; focus: number; radius: number } | undefined,
			features: object = {},
		) => {
			view.setRender({ ...DEFAULT_RENDER, features: { ...base, ...features } });
			view.setLighting(
				litFor({ ...lighting, post: { ...lighting.post, depthOfField } }, { ...base, ...features }),
			);
			await view.pipelinesReady();
			// Drawn till two frames come out the same: the sky's cells and maps settled.
			let last: Uint8Array | null = null;
			for (let i = 0; i < 40; i++) {
				const before = view.redraws().depthOfField ?? 0;
				view.draw(camera);
				await view.settled();
				const shown = current();
				if (!shown) throw new Error("nothing drawn");
				const px = await pixels(shown.device, shown.texture);
				const passes = (view.redraws().depthOfField ?? 0) - before;
				if (last && px.every((v, k) => v === last?.[k]))
					return { px, passes, red: shown.texture.format === "bgra8unorm" ? 2 : 0 };
				last = px;
			}
			throw new Error("never settled");
		};
		const none = await drawn(undefined);
		expect(none.passes).toBe(0);
		const same = (a: Uint8Array, b: Uint8Array) => a.every((v, i) => v === b[i]);
		// Blurring nothing: no pass, the very frame drawn without it.
		for (const [dof, features] of [
			[{ far: 0, near: 0, focus: 0.05, radius: 30 }, {}],
			[{ far: 0, near: 1, focus: 0.05, radius: 30 }, {}],
			[{ far: 1, near: 0.75, focus: 0.05, radius: 30 }, { depthOfField: false }],
		] as const) {
			const off = await drawn(dof, features);
			expect(off.passes).toBe(0);
			expect(same(off.px, none.px)).toBe(true);
		}
		const on = await drawn({ far: 1, near: 0.75, focus: 0.05, radius: 30 });
		expect(on.passes).toBe(1);
		const luma = (p: Uint8Array, x: number, y: number) => {
			const i = (y * wide + x) * 4;
			return 0.2126 * p[i + none.red] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2 - none.red];
		};
		// The steepest step across a board's edge, rows 140 to 160.
		const steepest = (p: Uint8Array, at: number) => {
			let most = 0;
			for (let y = 140; y <= 160; y++)
				for (let x = at - 20; x < at + 20; x++)
					most = Math.max(most, Math.abs(luma(p, x + 1, y) - luma(p, x, y)));
			return most;
		};
		// Inside the focus (10 and 20 studs): the boards as they were.
		for (const at of edges.slice(0, 2))
			for (let y = 110; y <= 190; y++)
				for (let x = at - 45; x < at + 45; x++) expect(luma(on.px, x, y)).toBe(luma(none.px, x, y));
		// Past the far edge (30 studs): softer the farther.
		const steps = edges.map((at) => steepest(on.px, at));
		const sharp = edges.map((at) => steepest(none.px, at));
		expect(steps[2]).toBeLessThanOrEqual(sharp[2]);
		expect(steps[3]).toBeLessThan(0.8 * sharp[3]);
		expect(steps[4]).toBeLessThan(steps[3]);
		expect(steps[5]).toBeLessThan(steps[4]);
		// The wall's stripes blurred; the post in front of it as it was, edge
		// and all, and none of its red spread over the wall beside it.
		const y = 390;
		const [x0, x1] = [post.at - post.width / 2, post.at + post.width / 2];
		for (let x = x0 + 1; x < x1 - 1; x++) expect(luma(on.px, x, y)).toBe(luma(none.px, x, y));
		const reddish = (p: Uint8Array, x: number) => {
			const i = (y * wide + x) * 4;
			return p[i + none.red] - p[i + 1];
		};
		for (const x of [x0 - 3, x0 - 2, x1 + 2, x1 + 3])
			expect(Math.abs(reddish(on.px, x))).toBeLessThan(8);
		const stripe = (p: Uint8Array) => {
			let most = 0;
			for (let x = 120; x < 160; x++)
				most = Math.max(most, Math.abs(luma(p, x + 1, y) - luma(p, x, y)));
			return most;
		};
		expect(stripe(on.px)).toBeLessThan(0.5 * stripe(none.px));
		const shift = lumaShift(none.px, on.px, none.red);
		expect(shift.p99).toBeGreaterThan(20);
		// The canvas is never made readable, nor a blur left ungathered, with
		// the test switches as they are unless turned on: off.
		const readable = () =>
			((current()?.texture.usage ?? 0) & GPUTextureUsage.TEXTURE_BINDING) !== 0;
		expect(readable()).toBe(false);
		const whole = { far: 1, near: 0.75, focus: 0.05, radius: 30 };
		// A test switch (dofDepthTest): the composite's pass clears the depth
		// where only the depth of field read it. The very frame.
		const cleared = await drawn(whole, { dofDepthTest: true });
		expect(cleared.passes).toBe(1);
		expect(same(cleared.px, on.px)).toBe(true);
		expect(readable()).toBe(false);
		// Slight blurs, with no gather (view.ts's dofBlock), a test switch
		// (dofSlightTest): FarIntensity 0.5 here, about 2 pixels at most, from
		// the quarter-size frame; the hallway's 0.1, about 0.6, from the
		// half-size one. Still inside the focus as they were, softer past it,
		// and the post's red not spread. Off, they are gathered.
		const gatheredOff = view.redraws().depthOfFieldGathered ?? 0;
		const plain = await drawn({ far: 0.5, near: 0.75, focus: 0.05, radius: 30 });
		expect(plain.passes).toBe(1);
		expect(view.redraws().depthOfFieldGathered ?? 0).toBeGreaterThan(gatheredOff);
		const gathered = view.redraws().depthOfFieldGathered ?? 0;
		for (const far of [0.5, 0.1]) {
			const slight = await drawn(
				{ far, near: 0.75, focus: 0.05, radius: 30 },
				{ dofSlightTest: true },
			);
			expect(slight.passes).toBe(1);
			for (const at of edges.slice(0, 2))
				for (let y = 110; y <= 190; y++)
					for (let x = at - 45; x < at + 45; x++)
						expect(luma(slight.px, x, y)).toBe(luma(none.px, x, y));
			for (let x = x0 + 1; x < x1 - 1; x++) expect(luma(slight.px, x, y)).toBe(luma(none.px, x, y));
			for (const x of [x0 - 3, x1 + 3]) expect(Math.abs(reddish(slight.px, x))).toBeLessThan(8);
			const soft = edges.map((at) => steepest(slight.px, at));
			expect(soft[5]).toBeLessThan(sharp[5]);
			expect(soft[5]).toBeGreaterThan(steps[5]);
		}
		expect(view.redraws().depthOfFieldGathered ?? 0).toBe(gathered);
		expect(readable()).toBe(false);
		// A stage of its own in profiles, timed on the GPU where it can be, the
		// composite laying it over the frame, moving or at rest.
		const staged = async (still: boolean) => {
			const waited: Record<string, number>[] = [];
			const gpu: Record<string, number>[] = [];
			view.setProfiling(
				(f) => waited.push(f as Record<string, number>),
				(f) => gpu.push(f as Record<string, number>),
			);
			view.draw(camera, still);
			await view.settled();
			view.setProfiling(null);
			await view.settled();
			await new Promise((r) => setTimeout(r, 100));
			return { waited, gpu };
		};
		await drawn(whole);
		const usual = await staged(false);
		expect(usual.waited.some((f) => "depthOfField" in f && "composite" in f)).toBe(true);
		if (view.deviceFacts().timers) expect(usual.gpu.some((f) => "depthOfField" in f)).toBe(true);
		// A test switch (dofOverTest): moving, the place is drawn straight into
		// the canvas, made readable for it, and the depth of field blended over
		// it, with no frame composited; at rest the place is held, and the
		// composite lays it. The picture as the composite lays it, to a
		// rounding: blended into the canvas's 8 bits, not worked out before them.
		const over = await drawn(whole, { dofOverTest: true });
		expect(over.passes).toBe(1);
		expect(readable()).toBe(true);
		let unlike = 0;
		for (let i = 0; i < on.px.length; i++)
			unlike = Math.max(unlike, Math.abs(over.px[i] - on.px[i]));
		expect(unlike).toBeLessThanOrEqual(2);
		const moving = await staged(false);
		expect(moving.waited.some((f) => "depthOfField" in f)).toBe(true);
		expect(moving.waited.some((f) => "composite" in f)).toBe(false);
		const resting = await staged(true);
		expect(resting.waited.some((f) => "composite" in f && "depthOfField" in f)).toBe(true);
		// Its switch off again: the canvas as it was, and the very frame.
		const back = await drawn(whole);
		expect(readable()).toBe(false);
		expect(same(back.px, on.px)).toBe(true);
		await view.gone();
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 180_000);

	/**
	 * The guard on the depth of field's test switches: canary.281 drew every
	 * moving frame as if the canvas could be read when its configure had
	 * thrown, each refused whole by the GPU, with nothing to stop it. A
	 * canvas that cannot be made readable, and a GPU late with two frames,
	 * each turn the test off for the session, say so among the GPU's errors,
	 * and leave the frame as the composite lays it.
	 */
	it("turns a depth of field test off when the canvas cannot be read or the GPU is late", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { scene, lighting } = m103();
		const top = qualityLevel(TOP_LEVEL);
		const base = { ...onThisDevice(top.features), atmosphere: false, fog: false, bloom: false };
		const whole = { far: 1, near: 0.75, focus: 0.05, radius: 30 };
		const camera: Camera = { eye: [60, 50, 60], at: [0, 0, 0], near: 0.5, far: 5000 };
		const start = async (unreadable: boolean) => {
			const view = new WebGpuView("off");
			const { canvas, current } = standInCanvas(unreadable);
			await view.init(canvas as unknown as HTMLCanvasElement, scene);
			view.resize(WIDTH, HEIGHT);
			view.setQuality(viewQuality(top, 1));
			const drawn = async (features: object) => {
				view.setRender({ ...DEFAULT_RENDER, features: { ...base, ...features } });
				view.setLighting(
					litFor(
						{ ...lighting, post: { ...lighting.post, depthOfField: whole } },
						{ ...base, ...features },
					),
				);
				await view.pipelinesReady();
				let last: Uint8Array | null = null;
				for (let i = 0; i < 40; i++) {
					view.draw(camera);
					await view.settled();
					const shown = current();
					if (!shown) throw new Error("nothing drawn");
					const px = await pixels(shown.device, shown.texture);
					if (last && px.every((v, k) => v === last?.[k])) return px;
					last = px;
				}
				throw new Error("never settled");
			};
			return { view, drawn, current };
		};
		const same = (a: Uint8Array, b: Uint8Array) => a.every((v, i) => v === b[i]);
		// A canvas that cannot be configured to be read: off at once, the frame the composite's.
		{
			const { view, drawn, current } = await start(true);
			const usual = await drawn({});
			const tried = await drawn({ dofOverTest: true });
			expect(same(tried, usual)).toBe(true);
			expect((current()?.texture.usage ?? 0) & GPUTextureUsage.TEXTURE_BINDING).toBe(0);
			const errors = view.gpuErrors();
			expect(errors.length).toBe(1);
			expect(errors[0]).toContain("Depth of field tests turned off for this session");
			expect(errors[0]).toContain("no composite while moving");
			await view.gone();
			view.destroy();
		}
		// The GPU late with two frames drawn with a test: those that drew are
		// off. Late here by its queue never saying a frame is done.
		{
			const { view, drawn, current } = await start(false);
			const usual = await drawn({});
			const both = { dofOverTest: true, dofSlightTest: true };
			await drawn(both);
			expect(view.gpuErrors()).toEqual([]);
			const queue = current()?.device.queue;
			if (!queue) throw new Error("no queue");
			const done = queue.onSubmittedWorkDone;
			view.dofTestLate = 5;
			const before = view.redraws().depthOfFieldGathered ?? 0;
			try {
				queue.onSubmittedWorkDone = () => new Promise<undefined>(() => undefined);
				view.draw(camera);
				await new Promise((r) => setTimeout(r, 50));
				// One late frame is let by: a pipeline's first use may be slow.
				expect(view.gpuErrors()).toEqual([]);
				view.draw(camera);
				await new Promise((r) => setTimeout(r, 50));
			} finally {
				queue.onSubmittedWorkDone = done;
			}
			const errors = view.gpuErrors();
			expect(errors.length).toBe(1);
			expect(errors[0]).toContain("slight blurs not gathered, no composite while moving");
			expect(errors[0]).toContain("the GPU took more than 5 ms over two frames");
			// On in the panel still, and drawn as with them off: gathered, composited.
			const after = await drawn(both);
			expect(same(after, usual)).toBe(true);
			expect((current()?.texture.usage ?? 0) & GPUTextureUsage.TEXTURE_BINDING).toBe(0);
			expect(view.redraws().depthOfFieldGathered ?? 0).toBeGreaterThan(before);
			await view.gone();
			view.destroy();
		}
	}, 180_000);

	/**
	 * 32-bit HDR targets (hdr32Test): the glow's blur in rg11b10ufloat where
	 * the device draws into it (Dawn here does). Neon bars white, cyan and
	 * magenta over a dark wall, lit by a PointLight and a SurfaceLight, on a
	 * Metal floor that reflects them, drawn with the switch off, on, and off
	 * again, moving and still, with the glow at half the view's size and at
	 * a quarter (an iPad's Native): the frame lit, the glow there, every
	 * channel of every pixel within HDR32_MOST of the 16-bit targets' and
	 * their mean within HDR32_MEAN; down the glow's fall under the white bar
	 * no step steeper than the 16-bit fall's by more than one, and no pixel
	 * of it more than one off (banding). Off again is the off frame to the
	 * byte, and the four targets hold half the bytes.
	 */
	it("blurs the glow in 32-bit targets with hdr32Test, within a step of 16-bit's", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { MATERIALS } = await import("../src/extensions/placeEditor/core/materials.js");
		const { SCENE_STRIDE, LIGHT_POINT, LIGHT_STRIDE, LIGHT_SURFACE } = await import(
			"../src/extensions/placeEditor/core/scene.js"
		);
		const width = 480;
		const height = 300;
		const { scene, lighting } = m103();
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const empty = (from: typeof scene.kinds) =>
			Object.fromEntries(
				Object.keys(from).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
			) as typeof scene.kinds;
		const material = (name: string) => MATERIALS.findIndex((m) => m.name === name);
		// Size, where, colour (a b g r, high to low), material.
		const parts: [number[], number[], number, number][] = [
			[[400, 1, 400], [0, -0.5, 0], 0xff303030, material("Metal")],
			[[400, 200, 1], [0, 0, -30], 0xff101010, material("SmoothPlastic")],
			[[30, 0.8, 0.4], [0, 14, -10], 0xffffffff, material("Neon")],
			[[0.8, 12, 0.4], [-18, 8, -10], 0xffffff00, material("Neon")],
			[[4, 4, 4], [16, 2, -6], 0xffff00ff, material("Neon")],
			[[6, 6, 6], [-6, 3, 4], 0xff808080, material("SmoothPlastic")],
		];
		const data = new Float32Array(parts.length * SCENE_STRIDE);
		parts.forEach(([size, at, colour, kind], k) => {
			const row = template.slice();
			const words = new Uint32Array(row.buffer);
			words[14] = (words[14] & ~255) | kind;
			words[12] = colour >>> 0;
			row.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
			row.set(at, 9);
			data.set(row, k * SCENE_STRIDE);
		});
		const light = (at: number[], kind: number, u = [0, 0, 0], v = [0, 0, 0]) => {
			const r = new Array(LIGHT_STRIDE).fill(0);
			r.splice(0, 8, ...at, 30, 1, 0.8, 0.6, kind);
			r.splice(8, 4, 0, -1, 0, Math.PI / 2);
			r.splice(12, 3, ...u);
			r.splice(16, 3, ...v);
			return r;
		};
		const place = {
			...scene,
			kinds: { ...empty(scene.kinds), block: { data, count: parts.length } },
			translucent: empty(scene.translucent),
			lights: [
				...light([8, 10, 6], LIGHT_POINT),
				...light([-8, 12, 0], LIGHT_SURFACE, [3, 0, 0], [0, 0, 3]),
			],
		};
		const top = qualityLevel(TOP_LEVEL);
		const base = onThisDevice(top.features);
		expect(featureOn(base, "sceneReflections")).toBe(true);
		expect(featureOn(base, "neonGlow")).toBe(true);
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		Object.assign(canvas, { width, height, clientWidth: width, clientHeight: height });
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		view.resize(width, height);
		const compact = view.deviceFacts().hdr32 === true;
		// Dawn on this machine draws into rg11b10ufloat; where it cannot, the switch does nothing.
		expect(compact).toBe(!!found?.rg11b10);
		view.setLighting(
			litFor(
				{ ...lighting, post: { notDrawn: [], bloom: { intensity: 1, size: 24, threshold: 2 } } },
				base,
			),
		);
		view.setScene(place);
		const camera: Camera = { eye: [0, 12, 40], at: [0, 6, 0], near: 0.5, far: 5000 };
		const glowOf = () => (view as unknown as { glow?: { format: string } }).glow;
		const frameBytes = () => view.stats().memory?.kinds.find((k) => k.kind === "frame")?.bytes ?? 0;
		const frame = async (features: RenderFeatures, still: boolean) => {
			view.setRender({ ...DEFAULT_RENDER, features });
			const building = (view as unknown as { building: Set<string> }).building;
			for (let i = 0; i < 3 || (building.size > 0 && i < 200); i++) {
				view.draw(camera, still);
				await view.settled();
				if (i >= 3) await new Promise((r) => setTimeout(r, 25));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 12; i++) {
				view.draw(camera, still);
				await view.settled();
			}
			const drawn = current();
			if (!drawn) throw new Error("no frame");
			return {
				px: await pixels(drawn.device, drawn.texture),
				lit: await brightness(drawn.device, drawn.texture),
				format: glowOf()?.format,
				bytes: frameBytes(),
			};
		};
		// Settled first, the switch off: the cube's faces, the cells and the
		// lights' grid filled, so what differs after is the switch's alone.
		view.setQuality(viewQuality(top, 1));
		await frame({ ...base, hdr32Test: false }, false);
		for (const ratio of [1, 2])
			for (const still of [false, true]) {
				view.setQuality(viewQuality(top, ratio));
				const off = await frame({ ...base, hdr32Test: false }, still);
				const on = await frame({ ...base, hdr32Test: true }, still);
				const again = await frame({ ...base, hdr32Test: false }, still);
				const dark = await frame({ ...base, hdr32Test: true, neonGlow: false }, still);
				expect(view.gpuErrors()).toEqual([]);
				// Blur targets made by a flip are cleared at the start of the next
				// frame, before anything can read them (clearNewGlow).
				if (compact) {
					const unwritten = () => (view as unknown as { glowUnwritten: boolean }).glowUnwritten;
					expect(unwritten()).toBe(false);
					view.setRender({ ...DEFAULT_RENDER, features: { ...base, hdr32Test: false } });
					expect(glowOf()?.format).toBe("rgba16float");
					expect(unwritten()).toBe(true);
					view.draw(camera, still);
					await view.settled();
					expect(unwritten()).toBe(false);
					expect(view.gpuErrors()).toEqual([]);
				}
				expect(off.format).toBe("rgba16float");
				expect(on.format).toBe(compact ? "rg11b10ufloat" : "rgba16float");
				expect(again.format).toBe("rgba16float");
				// Lit, not a pipeline that drew nothing.
				expect(on.lit).toBeGreaterThan(0.5);
				// Off again, as off was, to the byte.
				expect(again.px).toEqual(off.px);
				// Half the four targets' bytes: a and b at the glow's size, c and the spare at half that.
				const share = ratio >= 1.25 ? 4 : 2;
				const w = Math.round(width / share);
				const h = Math.round(height / share);
				const four = 2 * (w * h + Math.round(w / 2) * Math.round(h / 2));
				expect(off.bytes - on.bytes).toBe(compact ? four * 4 : 0);
				// The frame, channel by channel (bgra8unorm: blue first).
				const most = [0, 0, 0];
				const sum = [0, 0, 0];
				for (let i = 0; i < off.px.length; i += 4)
					for (let c = 0; c < 3; c++) {
						const diff = Math.abs(on.px[i + c] - off.px[i + c]);
						most[c] = Math.max(most[c], diff);
						sum[c] += diff;
					}
				const mean = sum.map((s) => s / (width * height));
				// The glow there, as much of it: its light over the frame without it.
				let glowOff = 0;
				let glowOn = 0;
				for (let i = 0; i < off.px.length; i++)
					if ((i & 3) !== 3) {
						glowOff += off.px[i] - dark.px[i];
						glowOn += on.px[i] - dark.px[i];
					}
				// Down the middle column from under the white bar, each channel: the glow's fall.
				const x = Math.floor(width / 2);
				const [, barY] = await pixelAt(camera, [0, 14, -10], width, height);
				let steepOff = 0;
				let steepOn = 0;
				let apart = 0;
				let top0 = 255;
				for (let c = 0; c < 3; c++) {
					const fall = (px: Uint8Array) => {
						const out: number[] = [];
						for (let y = Math.ceil(barY) + 3; y < Math.min(height, barY + 80); y++) {
							const i = (y * width + x) * 4 + c;
							out.push(px[i] - dark.px[i]);
						}
						return out;
					};
					const fallOff = fall(off.px);
					const fallOn = fall(on.px);
					top0 = Math.min(top0, fallOff[0]);
					for (let k = 1; k < fallOff.length; k++) {
						steepOff = Math.max(steepOff, Math.abs(fallOff[k] - fallOff[k - 1]));
						steepOn = Math.max(steepOn, Math.abs(fallOn[k] - fallOn[k - 1]));
					}
					for (let k = 0; k < fallOff.length; k++)
						apart = Math.max(apart, Math.abs(fallOn[k] - fallOff[k]));
				}
				expect(glowOff).toBeGreaterThan(0);
				expect(Math.abs(glowOn / glowOff - 1)).toBeLessThan(HDR32_GLOW);
				// A fall to measure: the glow under the bar well lit in every channel.
				expect(top0).toBeGreaterThan(40);
				for (let c = 0; c < 3; c++) {
					expect(most[c]).toBeLessThanOrEqual(HDR32_MOST);
					expect(mean[c]).toBeLessThan(HDR32_MEAN);
				}
				expect(steepOn).toBeLessThanOrEqual(steepOff + 1);
				expect(apart).toBeLessThanOrEqual(HDR32_FALL);
			}
		view.destroy();
	}, 180_000);
});

/** hdr32Test's frame against the 16-bit targets': each channel's most and mean, in 8-bit steps. */
const HDR32_MOST = 6;
const HDR32_MEAN = 0.1;
const HDR32_GLOW = 0.02;
const HDR32_FALL = 1;

/** Where a world point lands in a frame `width` by `height`, in pixels, for `camera`. */
async function pixelAt(
	camera: Camera,
	p: number[],
	width: number,
	height: number,
): Promise<[number, number]> {
	const [x, y] = await pixelOf(camera, p);
	return [(x / WIDTH) * width, (y / HEIGHT) * height];
}
