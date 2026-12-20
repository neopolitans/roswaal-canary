/**
 * What the WebGPU view holds on Dawn as its settings change, again and
 * again: every texture and buffer made on the device counted from its
 * making to its destroy (the device's own methods wrapped, not the view's
 * memory list), and every pipeline, bind group and shader module made.
 * A cycle of changes -- each Quality level up and down, render scales, each
 * antialiasing mode, each Rendering switch, a SketchbookEffect and an
 * SSREffect added, changed and taken away, and the rest of the view's
 * setters -- is run three times: the third holds what the second did, to
 * the byte, and builds no pipeline or shader anew. A view destroyed gives
 * back everything it made. Without an adapter the tests are skipped.
 *
 * SETTINGS_LEAK names a file to write the counts, what grew and what made
 * the pipelines and shaders into; SETTINGS_FULL runs every level and every
 * switch (a few minutes); SETTINGS_CYCLES another number of cycles.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	FEATURES,
	litFor,
	onThisDevice,
	type RenderFeatures,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { SceneEmitter } from "../src/extensions/placeEditor/core/effects.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
	type SsrSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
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
const WIDTH = 320;
const HEIGHT = 200;
const REPORT = process.env.SETTINGS_LEAK;
const FULL = !!process.env.SETTINGS_FULL;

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

/** Bytes a texel takes, for the formats the view makes; 4 for the rest. */
const TEXEL: Record<string, number> = {
	r8unorm: 1,
	r8uint: 1,
	rg8unorm: 2,
	r16float: 2,
	depth16unorm: 2,
	rgba16float: 8,
	rg32float: 8,
	rgba32float: 16,
	rgba32uint: 16,
	"astc-4x4-unorm": 1,
};

/** What the device has made and not destroyed, and how many of each other object it has made. */
interface Census {
	textures: Map<object, { bytes: number; what: string }>;
	buffers: Map<object, { bytes: number; what: string }>;
	made: Record<string, number>;
	/** Pipelines made with the synchronous calls, and where: after `since` only. */
	syncPipelines: string[];
	since: boolean;
	/** Modules and pipelines made, by where. */
	by: Map<string, number>;
}

const census: Census = {
	textures: new Map(),
	buffers: new Map(),
	made: {},
	syncPipelines: [],
	since: false,
	by: new Map(),
};

function caller(): string {
	const lines = (new Error().stack ?? "").split("\n").slice(3, 8);
	return lines
		.map((l) => /at (?:async )?(?:WebGpuView\.)?(\S+)/.exec(l)?.[1] ?? "")
		.filter((n) => n && !n.startsWith("file:"))
		.slice(0, 3)
		.join(" < ");
}

/** The device's makers wrapped, once, on the prototype: every device made after counts. */
function countDevices(globals: Record<string, unknown>): void {
	const Device = (globals.GPUDevice as { prototype: Record<string, unknown> }).prototype;
	if (Device.__counted) return;
	Device.__counted = true;
	const wrap = (name: string, after?: (out: unknown, args: unknown[]) => void) => {
		const original = Device[name] as (...a: unknown[]) => unknown;
		Device[name] = function (this: unknown, ...args: unknown[]) {
			census.made[name] = (census.made[name] ?? 0) + 1;
			const out = original.apply(this, args);
			after?.(out, args);
			return out;
		};
	};
	wrap("createTexture", (t, [desc]) => {
		const d = desc as GPUTextureDescriptor;
		const s = d.size as number[] | GPUExtent3DDict;
		const [w, h, l] = Array.isArray(s)
			? [s[0], s[1] ?? 1, s[2] ?? 1]
			: [
					(s as GPUExtent3DDict).width,
					(s as GPUExtent3DDict).height ?? 1,
					(s as GPUExtent3DDict).depthOrArrayLayers ?? 1,
				];
		let texels = 0;
		for (let m = 0; m < (d.mipLevelCount ?? 1); m++)
			texels += Math.max(1, w >> m) * Math.max(1, h >> m);
		const bytes = texels * l * (d.sampleCount ?? 1) * (TEXEL[d.format] ?? 4);
		census.textures.set(t as object, {
			bytes,
			what: `${d.format} ${w}×${h}×${l} ${d.label ?? caller()}`,
		});
	});
	wrap("createBuffer", (b, [desc]) => {
		const d = desc as GPUBufferDescriptor;
		census.buffers.set(b as object, { bytes: d.size, what: `${d.size} ${d.label ?? caller()}` });
	});
	wrap("createShaderModule", () => {
		const at = caller();
		census.by.set(`module ${at}`, (census.by.get(`module ${at}`) ?? 0) + 1);
	});
	wrap("createRenderPipelineAsync", () => {
		const at = caller();
		census.by.set(`pipeline ${at}`, (census.by.get(`pipeline ${at}`) ?? 0) + 1);
	});
	for (const name of [
		"createBindGroup",
		"createBindGroupLayout",
		"createPipelineLayout",
		"createSampler",
		"createComputePipelineAsync",
	])
		wrap(name);
	for (const name of ["createRenderPipeline", "createComputePipeline"])
		wrap(name, () => {
			if (census.since) census.syncPipelines.push(`${name}: ${caller()}`);
		});
	for (const [cls, map] of [
		["GPUTexture", census.textures],
		["GPUBuffer", census.buffers],
	] as const) {
		const proto = (globals[cls] as { prototype: Record<string, unknown> }).prototype;
		const destroy = proto.destroy as (this: object) => void;
		proto.destroy = function (this: object) {
			map.delete(this);
			destroy.call(this);
		};
	}
}

function liveBytes(): { textures: number; buffers: number; count: number } {
	let textures = 0;
	let buffers = 0;
	for (const t of census.textures.values()) textures += t.bytes;
	for (const b of census.buffers.values()) buffers += b.bytes;
	return { textures, buffers, count: census.textures.size + census.buffers.size };
}

/** What is held now, by what made it: for a report of what grew. */
function holding(): Map<string, { n: number; bytes: number }> {
	const out = new Map<string, { n: number; bytes: number }>();
	for (const m of [census.textures, census.buffers])
		for (const { bytes, what } of m.values()) {
			const e = out.get(what) ?? { n: 0, bytes: 0 };
			e.n++;
			e.bytes += bytes;
			out.set(what, e);
		}
	return out;
}

function grew(
	before: Map<string, { n: number; bytes: number }>,
	after: Map<string, { n: number; bytes: number }>,
): string[] {
	const lines: string[] = [];
	for (const [what, a] of after) {
		const b = before.get(what) ?? { n: 0, bytes: 0 };
		if (a.n !== b.n || a.bytes !== b.bytes)
			lines.push(`  ${a.bytes - b.bytes} bytes, ${a.n - b.n} objects: ${what}`);
	}
	for (const [what, b] of before)
		if (!after.has(what)) lines.push(`  ${-b.bytes} bytes, ${-b.n} objects: ${what}`);
	return lines;
}

/** The page's canvas as the view uses it, its texture made again when it is resized. */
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
			if (types.isProxy(desc.device)) throw new TypeError("configure takes the GPUDevice itself");
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			if (texture && (texture.width !== canvas.width || texture.height !== canvas.height)) {
				texture.destroy();
				texture = null;
			}
			texture ??= device.createTexture({
				size: [canvas.width, canvas.height],
				format,
				usage: usage | 0x01,
				label: "stand-in canvas",
			});
			return texture;
		},
	};
	return { canvas, drop: () => texture?.destroy() };
}

/** A floor, two blocks, a Neon block, a PointLight and a ParticleEmitter, with M103's lighting. */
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
		[[200, 2, 200], [0, -1, 0], 7001, plastic, 0xffa5a2a3],
		[[10, 10, 10], [-9, 5, 0], 7002, plastic, 0xffa5a2a3],
		[[10, 10, 10], [9, 5, 0], 7003, plastic, 0xff3080e0],
		[[4, 4, 4], [0, 2, 9], 7004, neon, 0xffffff00],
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

/** A SketchbookEffect as a place's own reads. */
const SKETCH: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0,
	distanceFade: 0,
	selection: "Ignore",
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	boil: 0,
	boilRate: 8,
};

const SSR: SsrSettings = { intensity: 1, maxDistance: 256, thickness: 1.5, materials: {} };

/** Time as the frames move it: 16 ms a frame. */
let clock = 0;

const CAMERA: Camera = { eye: [0, 22, 42], at: [0, 4, 0], near: 0.5, far: 5000 };

interface Inner {
	building: Set<string>;
	sketch: { passes: { settled(): Promise<void> } } | null;
	cellClock: () => number;
}

async function viewAt(antialias: "off" | "msaa4") {
	const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
	const { place, lighting } = testPlace();
	const view = new WebGpuView(antialias);
	const stand = standInCanvas();
	await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
	view.resize(WIDTH, HEIGHT);
	const inner = view as unknown as Inner;
	let cells = 0;
	inner.cellClock = () => {
		cells += 1000;
		return cells;
	};
	let level = TOP_LEVEL;
	let more: Partial<RenderFeatures> = {};
	let post: LightingParams["post"] = { ...lighting.post };
	const features = () => ({ ...onThisDevice(qualityLevel(level).features), ...more });
	/** The level, the switches and the post effects given to the view as the controller does. */
	const apply = () => {
		const q = qualityLevel(level);
		view.setShadowMap(q.shadowMap);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features: features() });
		view.setLighting(litFor({ ...lighting, post }, features(), true, true));
	};
	apply();
	view.setScene(place);
	const draw = async (n = 1) => {
		for (let i = 0; i < n; i++) {
			clock += 16;
			view.draw(CAMERA);
			await view.settled();
		}
	};
	const settle = async (n = 2) => {
		for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) {
			await draw(1);
			if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 10));
		}
		// A SketchbookEffect's extended page, built on a page's first need.
		await (view as unknown as Inner).sketch?.passes.settled();
		await draw(n);
	};
	const size = async (w: number, h: number, keep = false) => {
		stand.canvas.width = w;
		stand.canvas.height = h;
		view.resize(w, h, keep);
		await settle(1);
	};
	return {
		view,
		stand,
		settle,
		size,
		level: async (l: number) => {
			level = l;
			apply();
			await settle(1);
		},
		switches: async (m: Partial<RenderFeatures>) => {
			more = m;
			apply();
			await settle(1);
		},
		post: async (p: Partial<LightingParams["post"]>) => {
			post = { ...lighting.post, ...p };
			apply();
			await settle(1);
		},
		features,
	};
}

type Made = Awaited<ReturnType<typeof viewAt>>;

/**
 * Every change, ending where it began: the top level, no switches changed,
 * no post effects added. Short: a few levels and switches, the rest whole;
 * `full`, every level and every switch (SETTINGS_FULL, a few minutes).
 */
async function cycle(v: Made, log: (s: string) => void, full: boolean): Promise<void> {
	const step = async (what: string, run: () => Promise<void>) => {
		const was = liveBytes();
		const before = { ...census.made };
		await run();
		const now = liveBytes();
		const pipes =
			(census.made.createRenderPipelineAsync ?? 0) -
			(before.createRenderPipelineAsync ?? 0) +
			(census.made.createComputePipelineAsync ?? 0) -
			(before.createComputePipelineAsync ?? 0) +
			(census.made.createRenderPipeline ?? 0) -
			(before.createRenderPipeline ?? 0);
		log(
			`${what.padEnd(34)} live ${((now.textures + now.buffers) / 1e6).toFixed(2)} MB (${now.textures - was.textures + now.buffers - was.buffers >= 0 ? "+" : ""}${now.textures - was.textures + now.buffers - was.buffers}), pipelines +${pipes}, bind groups +${(census.made.createBindGroup ?? 0) - (before.createBindGroup ?? 0)}, modules +${(census.made.createShaderModule ?? 0) - (before.createShaderModule ?? 0)}`,
		);
	};
	const levels = full ? Array.from({ length: 25 }, (_, i) => i + 1) : [10, 15, 22];
	await step("levels 1 to 25", async () => {
		for (const l of levels) await v.level(l);
	});
	await step("levels 25 to 1", async () => {
		for (const l of [...levels].reverse()) await v.level(l);
	});
	await step("back at the top level", () => v.level(TOP_LEVEL));
	await step("render scales", async () => {
		for (const s of [0.5, 0.75, 1.25, 1.5, 2, 1])
			await v.size(Math.round(WIDTH * s), Math.round(HEIGHT * s));
	});
	await step("motion resolution's sizes", async () => {
		for (const s of [0.5, 1, 0.5, 1])
			await v.size(Math.round(WIDTH * s), Math.round(HEIGHT * s), true);
		v.view.dropKept();
	});
	await step("antialiasing modes", async () => {
		for (const mode of [...v.view.antialiasModes(), v.view.antialias]) {
			v.view.setAntialias(mode);
			await v.settle(2);
		}
	});
	await step("each Rendering switch off and on", async () => {
		const base = v.features();
		const some = ["sunShadows", "bloom", "pointLights", "particles", "sceneReflections"];
		for (const f of full ? FEATURES : FEATURES.filter((f) => some.includes(f.key))) {
			await v.switches({ [f.key]: !base[f.key] });
			await v.switches({});
		}
	});
	await step("SketchbookEffect added", () => v.post({ sketchbook: SKETCH }));
	await step("SketchbookEffect changed", async () => {
		for (const change of [
			{ paperType: "ColdPress" },
			{ paperType: "Toned" },
			{ hatchStyle: "Parallel" },
			{ hatchStyle: "Stipple" },
			{ palette: "Sepia" },
			{ lineStyle: "Pencil" },
			{ lineStyle: "Brush" },
			{ shadingStyle: "Flat" },
			{ intensity: 0.5 },
			{ boil: 1 },
			{ neonBloom: 1 },
			{ reflections: 1 },
			{ focusDistance: 20, inFocusRadius: 5 },
		] as Partial<SketchbookEffectSettings>[])
			await v.post({ sketchbook: { ...SKETCH, ...change } });
	});
	await step("SketchbookEffect at render scales", async () => {
		for (const s of [0.5, 1.5, 1]) await v.size(Math.round(WIDTH * s), Math.round(HEIGHT * s));
	});
	await step("SketchbookEffect taken away", () => v.post({}));
	await step("SSREffect added", () => v.post({ ssr: SSR }));
	await step("SSREffect changed", async () => {
		for (const change of [
			{ thickness: 4 },
			{ materials: { SmoothPlastic: 0.6 } },
			{ intensity: 0.3 },
		])
			await v.post({ ssr: { ...SSR, ...change } });
	});
	await step("SSREffect at levels", async () => {
		for (const l of [15, 21, 22, 25, TOP_LEVEL]) await v.level(l);
	});
	await step("SSR and Sketchbook together", () => v.post({ ssr: SSR, sketchbook: SKETCH }));
	await step("SSR and Sketchbook at scales", async () => {
		for (const s of [0.5, 2, 1]) await v.size(Math.round(WIDTH * s), Math.round(HEIGHT * s));
	});
	await step("SSREffect taken away", () => v.post({}));
	await step("light and sky modes", async () => {
		for (const m of ["half", "quarter", "full"] as const) {
			v.view.setLampMode(m);
			v.view.setSkyMode(m);
			await v.settle(1);
		}
		for (const m of ["half", "full"] as const) {
			v.view.setSunMode(m);
			await v.settle(1);
		}
	});
	await step("particles half and full", async () => {
		v.view.setParticleHalf(true);
		await v.settle(1);
		v.view.setParticleHalf(false);
		await v.settle(1);
	});
	await step("upscale", async () => {
		for (const mode of ["always", "still", "off"] as const) {
			v.view.setUpscale(mode === "off" ? null : { width: WIDTH * 2, height: HEIGHT * 2 }, mode);
			await v.settle(1);
		}
	});
	await step("light grid and reflection grid", async () => {
		for (const g of [4, 8, null, "auto"] as const) {
			v.view.setLightGrid(g);
			await v.settle(1);
		}
		for (const g of [4, null]) {
			v.view.setReflectionGrid(g);
			await v.settle(1);
		}
	});
	await step("texture detail, depth path, post", async () => {
		for (const s of [1, 2, 0]) {
			v.view.setTextureDetail(s);
			await v.settle(1);
		}
		for (const p of ["full", "lean", "auto"] as const) {
			v.view.setDepthPath(p);
			await v.settle(1);
		}
		v.view.setPostEffects(false);
		await v.settle(1);
		v.view.setPostEffects(true);
		await v.settle(3);
	});
}

describe.skipIf(!found)("the WebGPU view's memory as its settings change", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		countDevices(found.globals as unknown as Record<string, unknown>);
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
	 * Three cycles: the first builds what the changes ask for, the second
	 * what the first left set otherwise (Light objects at Full, the grid
	 * Automatic); the third holds what the second did to the byte and makes
	 * no pipeline or shader. Before Dec 2026 each SMAA switch uploaded its
	 * tables again (180 KB a cycle, never destroyed) and each mode and each
	 * SketchbookEffect added compiled its pipelines again.
	 */
	it("holds and builds nothing more for the same changes again, and gives all back", async () => {
		const lines: string[] = [];
		const log = (s: string) => lines.push(s);
		const before = liveBytes();
		const v = await viewAt("off");
		await v.settle(4);
		const start = liveBytes();
		log(
			`start: ${(start.textures / 1e6).toFixed(2)} MB textures, ${(start.buffers / 1e6).toFixed(2)} MB buffers, ${start.count} objects`,
		);
		census.since = true;
		const dump = (title: string) => {
			log(`${title}:`);
			for (const [k, n] of [...census.by].sort((a, b) => b[1] - a[1]).slice(0, 25))
				log(`  ${n} ${k}`);
			census.by.clear();
		};
		dump("made at start");
		const cycles = Number(process.env.SETTINGS_CYCLES ?? 3);
		let heldWas = holding();
		let diff: string[] = [];
		let built = { pipelines: 0, modules: 0 };
		for (let c = 1; c <= cycles; c++) {
			log(`-- cycle ${c}`);
			const madeWas = { ...census.made };
			heldWas = holding();
			const was = liveBytes();
			await cycle(v, log, FULL);
			const now = liveBytes();
			diff = grew(heldWas, holding());
			const made = (k: string) => (census.made[k] ?? 0) - (madeWas[k] ?? 0);
			log(
				`cycle ${c}: ${was.textures + was.buffers} -> ${now.textures + now.buffers} bytes; made pipelines ${made("createRenderPipelineAsync") + made("createComputePipelineAsync") + made("createRenderPipeline") + made("createComputePipeline")}, modules ${made("createShaderModule")}, bind groups ${made("createBindGroup")}, layouts ${made("createBindGroupLayout")}`,
			);
			built = {
				pipelines:
					made("createRenderPipelineAsync") +
					made("createComputePipelineAsync") +
					made("createRenderPipeline") +
					made("createComputePipeline"),
				modules: made("createShaderModule"),
			};
			const kept = v.view as unknown as Record<string, Map<unknown, unknown>>;
			log(
				`pipeline caches: lit sets ${kept.litBuilt?.size}, solid pairs ${kept.solidPairs?.size}, passes ${kept.passBuilt?.size}, far ${kept.farPipes?.size}`,
			);
			log(`grew:\n${diff.join("\n")}`);
			dump(`made in cycle ${c}`);
		}
		log(`sync pipelines after start:\n  ${census.syncPipelines.join("\n  ")}`);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		v.stand.drop();
		const after = liveBytes();
		const left = grew(new Map(), holding());
		log(
			`after destroy: ${after.textures + after.buffers - before.textures - before.buffers} bytes left of the view's:\n${left.join("\n")}`,
		);
		if (REPORT) writeFileSync(REPORT, lines.join("\n"));
		expect(diff).toEqual([]);
		expect(built).toEqual({ pipelines: 0, modules: 0 });
		expect(census.syncPipelines).toEqual([]);
		expect(after.textures + after.buffers).toBe(before.textures + before.buffers);
	}, 900_000);

	/**
	 * What the view holds at a screen's sizes with a SketchbookEffect and an
	 * SSREffect drawn, at Level 21 and 25: for the headroom on an 8 GB Mac.
	 * Only with SETTINGS_SIZES, which names the file to write them into.
	 */
	it.runIf(!!process.env.SETTINGS_SIZES)(
		"holds this much at a screen's sizes",
		async () => {
			const lines: string[] = [];
			const v = await viewAt("off");
			await v.post({ sketchbook: SKETCH, ssr: SSR });
			const mb = (b: number) => `${(b / 2 ** 20).toFixed(0)} MB`;
			for (const level of [21, 25]) {
				await v.level(level);
				for (const [w, h, name] of [
					[1920, 1080, "1080p"],
					[2560, 1600, "2560x1600 (M2 13-inch native)"],
					[3024, 1964, "3024x1964 (14-inch native)"],
					[5120, 3200, "5120x3200 (2560x1600 at 200%)"],
				] as const) {
					await v.size(w, h);
					await v.settle(4);
					const live = liveBytes();
					const use = v.view.stats().memory;
					lines.push(
						`Level ${level}, ${name}: device ${mb(live.textures + live.buffers)} (textures ${mb(live.textures)}), view's estimate ${mb(use?.total ?? 0)}`,
					);
					for (const k of use?.kinds ?? []) lines.push(`    ${k.kind} ${mb(k.bytes)}`);
					if (w === 5120)
						for (const i of (use?.items ?? []).slice(0, 12))
							lines.push(`      ${mb(i.bytes)} ${i.kind} ${i.name} ${i.what} x${i.count}`);
				}
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			writeFileSync(process.env.SETTINGS_SIZES as string, lines.join("\n"));
		},
		900_000,
	);
});
