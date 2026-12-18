/**
 * Particle resolution Half on Dawn: with the camera inside many large
 * see-through particles, their fragments are counted pass by pass (each
 * pass's particle draws drawn again into a target that adds one a
 * fragment), so Half is seen to move every one into the quarter-size layer,
 * on the CPU path and on the GPU path (particlesGpuTest), whether or not the
 * frame has a glow pass to lay it in (canary.309 drew them at full size
 * where it had none). And the air's share worked out once a particle where
 * that is within 1/255 of every pixel's (fxAirFlat). Without an adapter the
 * tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { PARTICLE_INSTANCE } from "../src/extensions/placeEditor/app/viewport/effects.js";
import { EFFECT_SHADER } from "../src/extensions/placeEditor/app/viewport/effectsGpu.js";
import {
	PARTICLE_HALF_FROM,
	PARTICLE_HALF_HOLD_MS,
	PARTICLE_HALF_UNTIL,
} from "../src/extensions/placeEditor/app/viewport/particleAuto.js";
import { ringShader } from "../src/extensions/placeEditor/app/viewport/particlesGpu.js";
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
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";
import {
	hazePerStud,
	type LightingParams,
	readLighting,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 320;
const HEIGHT = 200;
const HALF = [Math.ceil(WIDTH / 2), Math.ceil(HEIGHT / 2)];
/** Full against Half, the mean difference of a channel, in steps of 1/255: the layer smoothed. */
const MEAN_BY_HALF = 2;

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

/** Pixels of two frames differing by more than `by` in any channel. */
function differingPixels(a: Uint8Array, b: Uint8Array, by = 2): number {
	let n = 0;
	for (let i = 0; i < a.length; i += 4)
		if (
			Math.abs(a[i] - b[i]) > by ||
			Math.abs(a[i + 1] - b[i + 1]) > by ||
			Math.abs(a[i + 2] - b[i + 2]) > by
		)
			n++;
	return n;
}

/** The mean difference of two frames' colour channels, in steps of 1/255. */
function meanDifference(a: Uint8Array, b: Uint8Array): number {
	let sum = 0;
	for (let i = 0; i < a.length; i += 4)
		sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
	return sum / ((a.length / 4) * 3);
}

/** The most any channel of any pixel differs between two frames, in steps of 1/255. */
function maxDifference(a: Uint8Array, b: Uint8Array): number {
	let most = 0;
	for (let i = 0; i < a.length; i += 4)
		for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(a[i + k] - b[i + k]));
	return most;
}

/** A large see-through particle emitter, its particles 10 to 14 studs across (Size 5 to 7). */
function bigEmitter(id: number, position: number[], rate = 30): SceneEmitter {
	return {
		id,
		frame: { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], position },
		box: [6, 6, 6],
		shape: 0,
		shapeStyle: 0,
		shapeInOut: 0,
		shapePartial: 1,
		direction: 1,
		rate,
		lifetime: [2, 2],
		speed: [1, 2],
		spread: [180, 180],
		acceleration: [0, 0, 0],
		drag: 0,
		rotation: [0, 360],
		rotSpeed: [0, 0],
		// Size is the half width, as Studio draws it.
		size: [
			[0, 5, 1],
			[1, 7, 0],
		],
		transparency: [
			[0, 0.6, 0],
			[1, 0.8, 0],
		],
		squash: [
			[0, 0, 0],
			[1, 0, 0],
		],
		// Dim: since particles' light is scaled by their opacity after the curve,
		// as Studio draws them, this cloud at full colour came out about 6 levels
		// brighter at Half than at Full, over MEAN_BY_HALF.
		color: [
			[0, 0.4, 0.2, 0.08, 0],
			[1, 0.16, 0.16, 0.4, 0],
		],
		lightEmission: 0.5,
		lightInfluence: 0,
		brightness: 1,
		orientation: 0,
		zOffset: 0,
		timeScale: 1,
		flipbook: { layout: 0, columns: 1, rows: 1, mode: 0, framerate: [1, 1], startRandom: false },
	};
}

/**
 * A floor and two blocks, no Neon (so no glow pass), and twelve emitters of
 * large particles round the camera: the camera inside them, the screen
 * covered many times over, as inside an engine's exhaust.
 */
function cloudPlace(neon = false, rate = 30): { place: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const lighting = readLighting(doc);
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const neonLook = MATERIALS.findIndex((m) => m.name === "Neon");
	const blocks: [number[], number[], number, number, number][] = [
		[[200, 2, 200], [0, -1, 0], 7001, plastic, 0xffa5a2a3],
		[[10, 10, 10], [-9, 5, -20], 7002, plastic, 0xffa5a2a3],
		[[10, 10, 10], [9, 5, -20], 7003, plastic, 0xff3080e0],
		...(neon ? [[[4, 4, 4], [0, 2, -14], 7004, neonLook, 0xffffff00]] : []),
	] as [number[], number[], number, number, number][];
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
	const emitters: SceneEmitter[] = [];
	for (let i = 0; i < 12; i++) {
		const a = (i / 12) * Math.PI * 2;
		emitters.push(bigEmitter(i + 1, [Math.cos(a) * 6, 6 + (i % 3) * 2, Math.sin(a) * 6 - 4], rate));
	}
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const place: PlaceScene = {
		...scene,
		kinds: { ...empty, block: { data, count: blocks.length } },
		translucent: empty,
		lights: [],
		effects: { beams: [], emitters },
		images: [],
		meshes: [],
		highlights: undefined,
	};
	return { place, lighting };
}

/** Inside the cloud, looking along it. */
const CAMERA: Camera = { eye: [0, 7, 2], at: [0, 6, -20], near: 0.5, far: 5000 };

/** What these tests read of the view's own. */
interface Inner {
	device: GPUDevice;
	building: Set<string>;
	fxLayer: GPUTexture | null;
	imageLayout: GPUBindGroupLayout;
	effects?: {
		layout: GPUBindGroupLayout;
		ringLayout: GPUBindGroupLayout | null;
		particlePipe?: GPURenderPipeline;
		halfParticlePipe?: GPURenderPipeline | null;
		ringPipe?: GPURenderPipeline | null;
		ringHalfPipe?: GPURenderPipeline | null;
		last: { particles: number; draws: number; cover: number };
	};
}

/** Particle fragments counted by the size of the pass they were drawn in, "320x200": n; and airOnce, those with their particle's own air. */
type Fragments = Record<string, number>;

/** A half float's value. */
function halfFloat(h: number): number {
	const e = (h >> 10) & 0x1f;
	const m = h & 0x3ff;
	const v = e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15);
	return h & 0x8000 ? -v : v;
}

/** Each texture view's texture's size, as made: see viewSizes. */
const viewSize = new WeakMap<GPUTextureView, [number, number]>();

/**
 * Every texture view made from here noted with its texture's size, so a
 * pass's target's size is known (the view keeps views it makes: see viewOf).
 * Returns the undoing.
 */
function viewSizes(): () => void {
	const texProto = (found!.globals as Record<string, { prototype: unknown }>).GPUTexture
		.prototype as GPUTexture;
	const origView = texProto.createView;
	texProto.createView = function (this: GPUTexture, desc?: GPUTextureViewDescriptor) {
		const v = origView.call(this, desc);
		viewSize.set(v, [this.width, this.height]);
		return v;
	};
	return () => {
		texProto.createView = origView;
	};
}

/**
 * Every particle draw in every render pass counted: once the pass ends, the
 * pass's particle draws are drawn again, as they were (their groups, their
 * instances, the same vertex stage), into a target of the pass's own size
 * that adds 1 a fragment, and its pixels summed by the size of the pass they
 * were drawn in. (Dawn's occlusion queries say only whether any passed.)
 * Returns a reader of the frames since the last read.
 */
function countParticleFragments(inner: Inner) {
	const g = found!.globals as Record<string, { prototype: unknown }>;
	const enc = g.GPUCommandEncoder.prototype as GPUCommandEncoder;
	const passProto = g.GPURenderPassEncoder.prototype as GPURenderPassEncoder;
	const d = inner.device;
	const fx = inner.effects!;
	// Each fragment 1, and 1 again in green where the air's share is the particle's own (fxAirFlat).
	const COUNT_FS =
		"\n@fragment fn fsCountFx(i: FxOut) -> @location(0) vec4f { return vec4f(1.0, select(0.0, 1.0, i.air >= 0.0), 0.0, 0.0); }\n";
	const target: GPUColorTargetState = {
		format: "rgba16float",
		blend: {
			color: { srcFactor: "one", dstFactor: "one" },
			alpha: { srcFactor: "one", dstFactor: "one" },
		},
	};
	const cpuModule = d.createShaderModule({ code: EFFECT_SHADER + COUNT_FS });
	const stride = PARTICLE_INSTANCE * 4;
	const cpuCount = d.createRenderPipeline({
		layout: d.createPipelineLayout({ bindGroupLayouts: [fx.layout, inner.imageLayout] }),
		vertex: {
			module: cpuModule,
			entryPoint: "vsParticle",
			buffers: [
				{
					arrayStride: stride,
					stepMode: "instance",
					attributes: [
						{ shaderLocation: 0, offset: 0, format: "float32x4" },
						{ shaderLocation: 1, offset: 16, format: "float32x4" },
						{ shaderLocation: 2, offset: 32, format: "float32x4" },
						{ shaderLocation: 3, offset: 48, format: "float32" },
						{ shaderLocation: 4, offset: 52, format: "uint32x2" },
					],
				},
			],
		},
		fragment: { module: cpuModule, entryPoint: "fsCountFx", targets: [target] },
		primitive: { topology: "triangle-list", cullMode: "none" },
	});
	let ringCount: GPURenderPipeline | null = null;
	const ringCounter = () => {
		if (ringCount || !fx.ringLayout) return ringCount;
		const module = d.createShaderModule({ code: ringShader(EFFECT_SHADER) + COUNT_FS });
		ringCount = d.createRenderPipeline({
			layout: d.createPipelineLayout({ bindGroupLayouts: [fx.ringLayout, inner.imageLayout] }),
			vertex: { module, entryPoint: "vsRing" },
			fragment: { module, entryPoint: "fsCountFx", targets: [target] },
			primitive: { topology: "triangle-strip", cullMode: "none" },
		});
		return ringCount;
	};
	const origBegin = enc.beginRenderPass;
	const origSet = passProto.setPipeline;
	const origGroup = passProto.setBindGroup;
	const origVertex = passProto.setVertexBuffer;
	const origDraw = passProto.draw;
	const origEnd = passProto.end;
	type Draw = {
		ring: boolean;
		groups: GPUBindGroup[];
		vertex: GPUBuffer | null;
		args: [number, number, number, number];
	};
	type PassState = {
		encoder: GPUCommandEncoder;
		size: [number, number] | null;
		pipe: GPURenderPipeline | null;
		groups: GPUBindGroup[];
		vertex: GPUBuffer | null;
		draws: Draw[];
	};
	const states = new WeakMap<GPURenderPassEncoder, PassState>();
	const pending: { buffer: GPUBuffer; row: number; size: [number, number] }[] = [];
	enc.beginRenderPass = function (this: GPUCommandEncoder, desc: GPURenderPassDescriptor) {
		const colour = [...(desc.colorAttachments ?? [])][0];
		const view = colour ? (colour.resolveTarget ?? colour.view) : null;
		const pass = origBegin.call(this, desc);
		states.set(pass, {
			encoder: this,
			size: view ? (viewSize.get(view as GPUTextureView) ?? null) : null,
			pipe: null,
			groups: [],
			vertex: null,
			draws: [],
		});
		return pass;
	};
	passProto.setPipeline = function (this: GPURenderPassEncoder, pipe: GPURenderPipeline) {
		const s = states.get(this);
		if (s) s.pipe = pipe;
		return origSet.call(this, pipe);
	};
	passProto.setBindGroup = function (
		this: GPURenderPassEncoder,
		index: number,
		group: GPUBindGroup | null,
		...rest: unknown[]
	) {
		const s = states.get(this);
		if (s && group) s.groups[index] = group;
		return (origGroup as (...a: unknown[]) => undefined).call(this, index, group, ...rest);
	};
	passProto.setVertexBuffer = function (
		this: GPURenderPassEncoder,
		slot: number,
		buffer: GPUBuffer | null,
		...rest: unknown[]
	) {
		const s = states.get(this);
		if (s && slot === 0) s.vertex = buffer;
		return (origVertex as (...a: unknown[]) => undefined).call(this, slot, buffer, ...rest);
	};
	passProto.draw = function (
		this: GPURenderPassEncoder,
		vertexCount: number,
		instanceCount = 1,
		firstVertex = 0,
		firstInstance = 0,
	) {
		const s = states.get(this);
		if (s?.pipe) {
			const cpu = s.pipe === fx.particlePipe || s.pipe === fx.halfParticlePipe;
			const ring = s.pipe === fx.ringPipe || s.pipe === fx.ringHalfPipe;
			if (cpu || ring)
				s.draws.push({
					ring,
					groups: [s.groups[0], s.groups[1]],
					vertex: s.vertex,
					args: [vertexCount, instanceCount, firstVertex, firstInstance],
				});
		}
		return origDraw.call(this, vertexCount, instanceCount, firstVertex, firstInstance);
	};
	passProto.end = function (this: GPURenderPassEncoder) {
		const out = origEnd.call(this);
		const s = states.get(this);
		if (s && s.draws.length > 0 && s.size) {
			const [w, h] = s.size;
			const tex = d.createTexture({
				size: [w, h],
				format: "rgba16float",
				usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
			});
			const count = origBegin.call(s.encoder, {
				colorAttachments: [
					{
						view: tex.createView(),
						clearValue: { r: 0, g: 0, b: 0, a: 0 },
						loadOp: "clear",
						storeOp: "store",
					},
				],
			});
			for (const draw of s.draws) {
				const pipe = draw.ring ? ringCounter() : cpuCount;
				if (!pipe) continue;
				origSet.call(count, pipe);
				count.setBindGroup(0, draw.groups[0]);
				count.setBindGroup(1, draw.groups[1]);
				if (!draw.ring && draw.vertex) origVertex.call(count, 0, draw.vertex);
				origDraw.call(count, ...draw.args);
			}
			origEnd.call(count);
			const row = Math.ceil((w * 8) / 256) * 256;
			const buffer = d.createBuffer({
				size: row * h,
				usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
			});
			s.encoder.copyTextureToBuffer({ texture: tex }, { buffer, bytesPerRow: row }, [w, h]);
			pending.push({ buffer, row, size: s.size });
		}
		return out;
	};
	const read = async (): Promise<Fragments> => {
		const out: Fragments = {};
		for (const p of pending.splice(0)) {
			await p.buffer.mapAsync(GPUMapMode.READ);
			const v = new Uint16Array(p.buffer.getMappedRange());
			const [w, h] = p.size;
			let sum = 0;
			let flat = 0;
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					sum += halfFloat(v[(y * p.row) / 2 + x * 4]);
					flat += halfFloat(v[(y * p.row) / 2 + x * 4 + 1]);
				}
			const key = `${w}x${h}`;
			out[key] = (out[key] ?? 0) + sum;
			out.airOnce = (out.airOnce ?? 0) + flat;
			p.buffer.unmap();
			p.buffer.destroy();
		}
		return out;
	};
	const restore = () => {
		enc.beginRenderPass = origBegin;
		passProto.setPipeline = origSet;
		passProto.setBindGroup = origGroup;
		passProto.setVertexBuffer = origVertex;
		passProto.draw = origDraw;
		passProto.end = origEnd;
	};
	return { read, restore };
}

describe.skipIf(!found)("Particle resolution Half, inside a cloud of large particles", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	let clock = 0;
	let unsize: (() => void) | null = null;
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
		unsize = viewSizes();
		clock = performance.now();
		vi.spyOn(performance, "now").mockImplementation(() => clock);
	});
	afterAll(() => {
		vi.restoreAllMocks();
		unsize?.();
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	async function cloudView(
		extra: Partial<RenderFeatures> = {},
		neon = false,
		antialias: "off" | "msaa4" = "off",
		rate = 30,
		air: (lit: LightingParams) => LightingParams = (lit) => lit,
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { place, lighting } = cloudPlace(neon, rate);
		const view: WebGpuView = new WebGpuView(antialias);
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place);
		view.resize(WIDTH, HEIGHT);
		const top = qualityLevel(TOP_LEVEL);
		const features: RenderFeatures = { ...onThisDevice(top.features), ...extra };
		view.setQuality(viewQuality(top, 1));
		const render = (more: Partial<RenderFeatures> = {}) =>
			view.setRender({ ...DEFAULT_RENDER, features: { ...features, ...more } });
		render();
		view.setLighting(air(litFor(lighting, features)));
		view.setScene(place);
		const inner = view as unknown as Inner;
		/** Frames a thirtieth of a second apart, the particles born and moving on; none once `hold`. */
		let held = false;
		let camera = CAMERA;
		const draw = async (n = 1, still = true) => {
			for (let i = 0; i < n; i++) {
				if (!held) clock += 1000 / 30;
				view.draw(camera, still);
				await view.settled();
			}
		};
		const settle = async (n = 3, still = true) => {
			for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) {
				await draw(1, still);
				if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 25));
			}
			await view.pipelinesReady();
			await draw(n, still);
		};
		// Every pipeline built at one moment, then two seconds from it: every
		// emitter's particles at their full count, and the same in every view.
		clock = 1_000_000;
		held = true;
		await settle(3);
		held = false;
		await draw(60);
		/** Time held from here: every frame after draws the same particles. */
		const hold = () => {
			held = true;
		};
		/** One more frame, its pixels. */
		const shot = async (still = true) => {
			await draw(1, still);
			await view.gone();
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture);
		};
		/** The camera from here. */
		const look = (c: Camera) => {
			camera = c;
		};
		return { view, inner, render, draw, settle, hold, shot, look };
	}

	/** Each way a frame is drawn: the glow's composite, or straight into the screen. */
	const CASES: {
		name: string;
		ring?: boolean;
		neon?: boolean;
		moving?: boolean;
		antialias?: "off" | "msaa4";
		/** Particles a second from each emitter: 30, or fewer to see the place through them. */
		rate?: number;
		/** How the frame lays the glow, where there is one: RenderStats.glowFrames. */
		glow?: "laidAfter" | "moving";
	}[] = [
		{ name: "on the CPU, no glow pass" },
		{ name: "kept on the GPU (particlesGpuTest), no glow pass", ring: true },
		{ name: "on the CPU, Neon's glow laid by the composite", neon: true, glow: "laidAfter" },
		{
			name: "on the CPU, the camera moving, Neon's glow laid in the place's pass",
			neon: true,
			moving: true,
			glow: "moving",
		},
		{ name: "kept on the GPU, the camera moving", ring: true, neon: true, moving: true },
		{ name: "on the CPU, 4 samples a pixel", antialias: "msaa4" },
		{ name: "on the CPU, 4 samples a pixel, the place seen through", antialias: "msaa4", rate: 3 },
		{ name: "on the CPU, the place seen through", rate: 3 },
	];

	for (const c of CASES)
		it(`draws the particles into the quarter-size layer at Half: ${c.name}`, async () => {
			const ring = c.ring ? { particlesGpuTest: true } : {};
			const rate = c.rate ?? 30;
			const v = await cloudView(ring, c.neon, c.antialias, rate);
			const { view, inner } = v;
			const still = !c.moving;
			const count = countParticleFragments(inner);
			try {
				// The particles as they are now, in every frame from here.
				v.hold();
				await v.draw(2, still);
				await count.read();
				// Full: every particle fragment in the frame's own size.
				await v.draw(1, still);
				const full = await count.read();
				const fullShot = await v.shot(still);
				await count.read();
				// Twelve emitters, two seconds each particle.
				expect(inner.effects?.last.particles ?? 0).toBeGreaterThan(rate * 12 * 2 * 0.8);
				const fullFrags = full[`${WIDTH}x${HEIGHT}`] ?? 0;
				// The screen many times over, the camera inside them.
				expect(fullFrags).toBeGreaterThan(WIDTH * HEIGHT * (rate / 10));
				expect(full[`${HALF[0]}x${HALF[1]}`] ?? 0).toBe(0);
				// Half: none at full size, a quarter as many in the layer.
				view.setParticleHalf(true);
				await v.settle(3, still);
				await count.read();
				const glowWas = { ...(view.stats().glowFrames ?? {}) } as Record<string, number>;
				await v.draw(1, still);
				const half = await count.read();
				const glowNow = (view.stats().glowFrames ?? {}) as Record<string, number>;
				if (c.glow) expect(glowNow[c.glow]).toBe((glowWas[c.glow] ?? 0) + 1);
				const halfShot = await v.shot(still);
				await count.read();
				expect(inner.fxLayer).not.toBeNull();
				expect(half[`${WIDTH}x${HEIGHT}`] ?? 0).toBe(0);
				const halfFrags = half[`${HALF[0]}x${HALF[1]}`] ?? 0;
				expect(halfFrags).toBeGreaterThan(fullFrags * 0.24);
				expect(halfFrags).toBeLessThan(fullFrags * 0.26);
				// The same picture but for the layer's softer edges; and the particles in it.
				expect(meanDifference(fullShot, halfShot)).toBeLessThan(MEAN_BY_HALF);
				v.render({ particles: false });
				const without = await v.shot(still);
				const particlesDrawn = differingPixels(fullShot, without, 8);
				expect(particlesDrawn).toBeGreaterThan(WIDTH * HEIGHT * 0.5);
				expect(differingPixels(halfShot, without, 8)).toBeGreaterThan(particlesDrawn * 0.9);
				expect(view.gpuErrors()).toEqual([]);
			} finally {
				count.restore();
				view.destroy();
			}
		}, 240_000);

	/**
	 * The air's share once a particle (fxAirFlat) against pixel by pixel, as
	 * every particle had it until canary.309: the same view, its particles the
	 * same, drawn with the shader as it is and with its once-a-particle path
	 * taken out (every share worked out pixel by pixel). Haze of four
	 * Atmosphere densities and Lighting's fog of three ranges, inside the
	 * cloud and in a thin one: no channel of any pixel more than 1/255 apart.
	 */
	const AIRS: { name: string; air: (lit: LightingParams) => LightingParams }[] = [
		...[0.2, 0.35, 0.5, 0.8].map((density) => ({
			name: `haze, Atmosphere density ${density}`,
			air: (lit: LightingParams) => ({
				...lit,
				hazeDensity: hazePerStud(density),
				hazeColour: [0.55, 0.6, 0.7],
				fog: { ...lit.fog, on: false },
			}),
		})),
		...[
			[0, 200],
			[15, 40],
			[100, 500],
		].map(([start, end]) => ({
			name: `fog from ${start} to ${end} studs`,
			air: (lit: LightingParams) => ({
				...lit,
				fog: { start, end, colour: [0.6, 0.5, 0.4], on: true },
			}),
		})),
	];
	/**
	 * Each effects shader with fxAirFlat's test never passed: the share pixel
	 * by pixel. (Drawn with canary.309's shader text in its place, every case
	 * here was the same to the byte, 9 Dec 2026.)
	 */
	const reference = (code: string) => code.replace(/far - near > [0-9.]+\)/, "true)");

	/** The device's shader modules made from `rewrite`'s text, until the undoing returned is called. */
	function rewriting(rewrite: (code: string) => string) {
		const proto = (found!.globals as Record<string, { prototype: unknown }>).GPUDevice
			.prototype as GPUDevice;
		const was = proto.createShaderModule;
		proto.createShaderModule = function (this: GPUDevice, desc: GPUShaderModuleDescriptor) {
			const code = rewrite(desc.code);
			return was.call(this, code === desc.code ? desc : { ...desc, code });
		};
		return () => {
			proto.createShaderModule = was;
		};
	}

	for (const ring of [false, true])
		for (const rate of [30, 3])
			it(`lays the air once a particle where that is within 1/255: ${ring ? "kept on the GPU" : "on the CPU"}, ${rate === 30 ? "inside the cloud" : "a thin cloud"}`, async () => {
				const features = ring ? { particlesGpuTest: true } : {};
				const shots = async (air: (lit: LightingParams) => LightingParams, ref: boolean) => {
					const undo = ref ? rewriting(reference) : () => undefined;
					try {
						const v = await cloudView(features, false, "off", rate, air);
						v.hold();
						const count = countParticleFragments(v.inner);
						try {
							await v.draw(2);
							await count.read();
							await v.draw(1);
							const frags = await count.read();
							const shot = await v.shot();
							expect(v.view.gpuErrors()).toEqual([]);
							return { frags, shot, particles: v.inner.effects?.last.particles ?? 0 };
						} finally {
							count.restore();
							v.view.destroy();
						}
					} finally {
						undo();
					}
				};
				const once: number[] = [];
				for (const { name, air } of AIRS) {
					const now = await shots(air, false);
					const was = await shots(air, true);
					expect(now.particles, name).toBe(was.particles);
					expect(now.particles, name).toBeGreaterThan(rate * 12 * 2 * 0.8);
					// The reference worked out every share pixel by pixel.
					expect(was.frags.airOnce ?? 0, name).toBe(0);
					expect(maxDifference(now.shot, was.shot), name).toBeLessThanOrEqual(1);
					const all = now.frags[`${WIDTH}x${HEIGHT}`] ?? 0;
					expect(all, name).toBeGreaterThan(0);
					once.push((now.frags.airOnce ?? 0) / all);
				}
				// Some particles somewhere took their own share: the test is not vacuous.
				expect(Math.max(...once)).toBeGreaterThan(0.5);
			}, 240_000);

	/**
	 * Automatic's cover estimate, a few particles an emitter on the CPU,
	 * against the fragments the particles really drew, counted on the GPU:
	 * the screens they cover one over another, inside the cloud and in a thin
	 * one, on both paths. Within a fifth either way (about 5% on Dawn, 9 Dec 2026).
	 */
	for (const ring of [false, true])
		for (const rate of [30, 3])
			it(`estimates the screens the particles cover: ${ring ? "kept on the GPU" : "on the CPU"}, ${rate === 30 ? "inside the cloud" : "a thin cloud"}`, async () => {
				const v = await cloudView(ring ? { particlesGpuTest: true } : {}, false, "off", rate);
				const { view, inner } = v;
				view.setParticleAuto(true);
				v.hold();
				const count = countParticleFragments(inner);
				try {
					await v.settle(2);
					await count.read();
					await v.draw(1);
					const frags = await count.read();
					// The screens drawn, at whichever size Automatic took.
					const drawn = Object.entries(frags)
						.filter(([k]) => k.includes("x"))
						.reduce((sum, [k, n]) => {
							const [w, h] = k.split("x").map(Number);
							return sum + n / (w * h);
						}, 0);
					const cover = inner.effects?.last.cover ?? 0;
					expect(drawn).toBeGreaterThan(rate === 30 ? 50 : 5);
					expect(cover / drawn).toBeGreaterThan(0.8);
					expect(cover / drawn).toBeLessThan(1.25);
					expect(view.stats().particleFrames?.cover).toBe(cover);
				} finally {
					count.restore();
					view.destroy();
				}
			}, 240_000);

	/**
	 * Automatic: inside the cloud, half size from the next frame (the layer
	 * made, every particle fragment in it), and the Profiler told; looking
	 * away from it, full size again once a second has passed under one
	 * screen, the layer given back; and not before.
	 */
	it("draws them at half size while they cover much of the screen, Automatic", async () => {
		const v = await cloudView();
		const { view, inner } = v;
		const count = countParticleFragments(inner);
		try {
			view.setParticleAuto(true);
			await v.settle(2);
			await count.read();
			await v.draw(1);
			const inside = await count.read();
			expect(inner.fxLayer).not.toBeNull();
			expect(inside[`${WIDTH}x${HEIGHT}`] ?? 0).toBe(0);
			expect(inside[`${HALF[0]}x${HALF[1]}`] ?? 0).toBeGreaterThan(HALF[0] * HALF[1] * 3);
			const frames = view.stats().particleFrames;
			expect(frames?.half).toBeGreaterThan(0);
			expect(frames?.cover).toBeGreaterThan(PARTICLE_HALF_FROM);
			// Away from the cloud: a few thin particles at the edge of the view at most.
			v.look({ eye: [0, 40, 60], at: [0, 40, 200], near: 0.5, far: 5000 });
			await v.draw(3);
			expect(inner.effects?.last.cover ?? 0).toBeLessThan(PARTICLE_HALF_UNTIL);
			// Under one screen for less than a second: still at half size.
			expect(inner.fxLayer).not.toBeNull();
			await v.draw(Math.ceil((PARTICLE_HALF_HOLD_MS / 1000) * 30) + 2);
			expect(inner.fxLayer).toBeNull();
			// Back into the cloud: half size again at once.
			v.look(CAMERA);
			await v.draw(2);
			expect(inner.fxLayer).not.toBeNull();
			// Automatic off, Full: the layer given back, every frame at full size.
			view.setParticleAuto(false);
			await count.read();
			await v.draw(1);
			const after = await count.read();
			expect(inner.fxLayer).toBeNull();
			expect(after[`${WIDTH}x${HEIGHT}`] ?? 0).toBeGreaterThan(WIDTH * HEIGHT * 3);
			expect(view.stats().particleFrames).toBeUndefined();
			expect(view.gpuErrors()).toEqual([]);
		} finally {
			count.restore();
			view.destroy();
		}
	}, 240_000);
});
