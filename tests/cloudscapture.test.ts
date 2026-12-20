/**
 * Terrain's Clouds drawn on Dawn (clouds.ts, cloudsGpu.ts): over a baseplate
 * with a cube on it, under a blank place's Lighting (Studio's own). The
 * layer fills more of the sky as Cover rises, is behind the parts, holds
 * still at rest, shimmers no more than the bare sky while the camera
 * turns, and costs what the budget allows. Without an adapter the tests
 * are skipped.
 *
 * CLOUDS_OUT names a folder for the figures, the frames and the numbers.
 * CLOUDS_BASE: only the frames without Clouds, hashed, for a run on the
 * release candidate's sources to be held against (they must be the same).
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	litFor,
	onThisDevice,
	type RenderFeatures,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.CLOUDS_OUT;
const BASE_ONLY = !!process.env.CLOUDS_BASE;
const FOV_Y = (70 * Math.PI) / 180;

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

function standInCanvas(width: number, height: number) {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	const canvas = {
		width,
		height,
		clientWidth: width,
		clientHeight: height,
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
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

async function pixels(shown: {
	device: GPUDevice;
	texture: GPUTexture;
	format: GPUTextureFormat;
}): Promise<Uint8Array> {
	const { device, texture, format } = shown;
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
	if (format.startsWith("bgra"))
		for (let i = 0; i < out.length; i += 4) [out[i], out[i + 2]] = [out[i + 2], out[i]];
	return out;
}

function savePng(name: string, rgba: Uint8Array, width: number, height: number): void {
	if (!OUT) return;
	const chunk = (type: string, data: Uint8Array) => {
		const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++)
		raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
	mkdirSync(OUT, { recursive: true });
	writeFileSync(
		path.join(OUT, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

/** A property as Studio's file holds it. */
const float = (value: number) => ({ type: "Float32" as const, value });

/**
 * A blank place's Lighting (Studio's own: 14:30, latitude 0, an Atmosphere),
 * at `time`, with a Terrain under Workspace and, with `clouds`, its Clouds.
 */
function lightingWith(
	clouds: { cover?: number; density?: number; colour?: number[] } | null,
	time = "14:30:00",
): LightingParams {
	const doc = blankPlace();
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.props.set("TimeOfDay", { type: "String", value: new TextEncoder().encode(time) });
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const terrain: RbxInstance = {
		className: "Terrain",
		name: "Terrain",
		parent: workspace,
		children: [],
		props: new Map(),
		service: false,
	};
	workspace.children.push(terrain);
	if (clouds) {
		const props = new Map();
		if (clouds.cover !== undefined) props.set("Cover", float(clouds.cover));
		if (clouds.density !== undefined) props.set("Density", float(clouds.density));
		if (clouds.colour) props.set("Color", { type: "Color3", value: clouds.colour });
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props,
			service: false,
		});
	}
	return readLighting(doc);
}

/** A baseplate 2048 studs across with a cube on it: the empty place. */
function cubeOnBaseplate(): PlaceScene {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const template =
		scene.kinds.block.count > 0
			? scene.kinds.block.data.slice(0, SCENE_STRIDE)
			: new Float32Array(SCENE_STRIDE);
	const row = (size: number[], at: number[], id: number, colour: number) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		return part;
	};
	const rows = [
		row([2048, 16, 2048], [0, -8, 0], 9000, 0xff5b5b5b),
		row([8, 8, 8], [0, 4, -40], 9001, 0xff3c7ad0),
	];
	const data = new Float32Array(rows.length * SCENE_STRIDE);
	rows.forEach((r, k) => {
		data.set(r, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		...scene,
		kinds: { ...empty, block: { data, count: rows.length } },
		translucent: empty,
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

/** Studio's capture pose: 800 studs up, looking along +x and a little up, as its captures were taken. */
const HIGH = camera([0, 800, 0], [1000, 950, 0]);
/** Standing by the cube, the sky over most of the view. */
const LOW = camera([0, 6, 0], [0, 30, -60]);
/** Toward the sun at 17:36 (Studio's sun there: -0.912, 0.096, -0.399). */
const SUNWARD = camera([0, 800, 0], [-912, 1050, -399]);

/** A camera turning slowly about where it stands, `degrees` a frame. */
function pan(from: Camera, degrees: number, frames: number): Camera[] {
	const [dx, dz] = [from.at[0] - from.eye[0], from.at[2] - from.eye[2]];
	return Array.from({ length: frames }, (_, k) => {
		const a = (k * degrees * Math.PI) / 180;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		return {
			...from,
			at: [from.eye[0] + dx * c - dz * s, from.at[1], from.eye[2] + dx * s + dz * c],
		};
	});
}

const EFFECT: SketchbookEffectSettings = {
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

/** Rows `y0` to `y1` (shares of the height) of a frame, as a mask. */
function rows(width: number, height: number, y0: number, y1: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	for (let y = Math.round(height * y0); y < Math.round(height * y1); y++)
		mask.fill(1, y * width, (y + 1) * width);
	return mask;
}

/** The share of a mask's pixels that are cloud: far less saturated than the clear sky (as the Studio captures were measured). */
function cloudShare(rgba: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let cloud = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
		const hi = Math.max(r, g, b);
		n++;
		if ((hi - Math.min(r, g, b)) / Math.max(hi, 1) < 0.3) cloud++;
	}
	return cloud / Math.max(1, n);
}

function luminances(rgba: Uint8Array): Float32Array {
	const out = new Float32Array(rgba.length / 4);
	for (let i = 0; i < out.length; i++)
		out[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
	return out;
}

/** Frame-to-frame flicker over a mask, thousandths of the display's range: as sketchbooksky.test.ts's. */
function unsteady(frames: Float32Array[], mask: Uint8Array): { flicker: number; change: number } {
	let flicker = 0;
	let change = 0;
	let n = 0;
	let m = 0;
	for (let t = 1; t < frames.length; t++) {
		const [a, b] = [frames[t - 1], frames[t]];
		for (let i = 0; i < b.length; i++) {
			if (!mask[i]) continue;
			change += Math.abs(b[i] - a[i]);
			m++;
			if (t + 1 < frames.length) {
				flicker += Math.abs(b[i] - (a[i] + frames[t + 1][i]) / 2);
				n++;
			}
		}
	}
	return { flicker: (flicker / Math.max(1, n)) * 1000, change: (change / Math.max(1, m)) * 1000 };
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

describe.skipIf(!found)("Terrain's Clouds on Dawn", () => {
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

	async function viewOf(width: number, height: number, level = 21) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features: RenderFeatures = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = cubeOnBaseplate();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as {
			building: Set<string>;
			clouds?: { ready(made: () => void): boolean; drawn: number };
		};
		const frame = async (c: Camera) => {
			view.draw(c, false);
			await view.settled();
		};
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		/** Frames along `path_` under `lighting`, once everything it needs is built. */
		const run = async (lighting: LightingParams, path_: Camera[], sketch = false) => {
			view.setLighting(litFor(lighting, features, sketch, sketch));
			for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
				await frame(path_[0]);
				// The noise made at once, not a few rows a turn, as tests wait for nothing.
				await new Promise((done) => setTimeout(done, 0));
			}
			await view.pipelinesReady();
			// The clouds' noise, made a few rows a turn, and their pipelines.
			for (let i = 0; i < 2000 && lighting.clouds && !inner.clouds?.ready(() => undefined); i++) {
				await frame(path_[0]);
				await new Promise((done) => setTimeout(done, 5));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 8; i++) {
				await frame(path_[0]);
				await new Promise((done) => setTimeout(done, 0));
			}
			const frames: Uint8Array[] = [];
			for (const c of path_) {
				await frame(c);
				frames.push(await read());
			}
			return frames;
		};
		return { view, features, run, inner };
	}

	it("draws nothing new where there are no Clouds (frames hashed for the release candidate's)", {
		timeout: 900_000,
	}, async () => {
		const said: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		] as const) {
			const v = await viewOf(w, h);
			for (const [name, pose] of [
				["high", HIGH],
				["low", LOW],
			] as const) {
				const [rgba] = await v.run(lightingWith(null), [pose]);
				said.push(`${w}x${h} ${name} no Clouds: ${hash(rgba)}`);
				savePng(`base-${w}x${h}-${name}`, rgba, w, h);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		if (OUT) {
			mkdirSync(OUT, { recursive: true });
			writeFileSync(path.join(OUT, `base-${BASE_ONLY ? "rc" : "branch"}.txt`), said.join("\n"));
		}
	});

	it.skipIf(BASE_ONLY)(
		"fills more sky as Cover rises, stays behind the parts, and holds still at rest",
		{ timeout: 900_000 },
		async () => {
			const said: string[] = [];
			const w = 1920;
			const h = 831;
			const v = await viewOf(w, h);
			const sky = rows(w, h, 0, 0.5);
			const shares: number[] = [];
			const [bare] = await v.run(lightingWith(null), [HIGH]);
			for (const cover of [0.2, 0.5, 0.7, 0.9]) {
				const frames = await v.run(lightingWith({ cover }), [HIGH, HIGH, HIGH]);
				const share = cloudShare(frames[0], sky);
				shares.push(share);
				said.push(`Cover ${cover}: cloud share of the sky rows ${share.toFixed(3)}`);
				savePng(`studio-pose-c${cover}`, frames[0], w, h);
				// Wind still: the same pixels every frame.
				expect(hash(frames[1])).toBe(hash(frames[0]));
				expect(hash(frames[2])).toBe(hash(frames[0]));
			}
			for (let k = 1; k < shares.length; k++) expect(shares[k]).toBeGreaterThan(shares[k - 1]);
			// Overcast at 0.9, and a few wisps at most at 0.2 (Studio: 0.999 and nearly none).
			expect(shares[3]).toBeGreaterThan(0.85);
			expect(shares[0]).toBeLessThan(shares[1]);
			for (const density of [0.3, 1]) {
				const [rgba] = await v.run(lightingWith({ cover: 0.7, density }), [HIGH]);
				savePng(`studio-pose-c0.7-d${density}`, rgba, w, h);
				said.push(`Cover 0.7 Density ${density}: share ${cloudShare(rgba, sky).toFixed(3)}`);
			}
			const [red] = await v.run(lightingWith({ cover: 0.7, colour: [1, 0.4, 0.4] }), [HIGH]);
			savePng("studio-pose-c0.7-red", red, w, h);
			for (const [time, name] of [
				["17:36:00", "t1760"],
				["17:57:00", "t1795"],
			] as const) {
				const [rgba] = await v.run(lightingWith({ cover: 0.7 }, time), [SUNWARD]);
				savePng(`studio-pose-c0.7-${name}-tosun`, rgba, w, h);
			}
			const [up] = await v.run(lightingWith({ cover: 0.7 }), [camera([0, 800, 0], [1, 1800, 0])]);
			savePng("studio-pose-c0.7-up", up, w, h);
			// Behind the parts: the ground and the cube as they were without Clouds.
			const [low] = await v.run(lightingWith({ cover: 0.7 }), [LOW]);
			savePng("low-c0.7", low, w, h);
			const [lowBare] = await v.run(lightingWith(null), [LOW]);
			const ground = rows(w, h, 0.84, 1);
			let groundDiff = 0;
			for (let i = 0; i < ground.length; i++)
				if (ground[i])
					for (let c = 0; c < 3; c++) groundDiff += Math.abs(low[i * 4 + c] - lowBare[i * 4 + c]);
			said.push(`Ground rows, Clouds against none: summed difference ${groundDiff}`);
			expect(groundDiff).toBe(0);
			expect(cloudShare(bare, sky)).toBeLessThan(0.1);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			if (OUT) writeFileSync(path.join(OUT, "cover.txt"), said.join("\n"));
		},
	);

	it.skipIf(BASE_ONLY)(
		"shimmers no more than the bare sky as the camera turns",
		{ timeout: 900_000 },
		async () => {
			const w = 1280;
			const h = 720;
			const v = await viewOf(w, h);
			const sky = rows(w, h, 0, 0.45);
			const said: string[] = [];
			const turns = pan(HIGH, 0.05, 16);
			const out: Record<string, { flicker: number; change: number }> = {};
			for (const [name, lit] of [
				["none", lightingWith(null)],
				["c0.7", lightingWith({ cover: 0.7 })],
				["c0.9", lightingWith({ cover: 0.9 })],
			] as const) {
				const frames = (await v.run(lit, turns)).map(luminances);
				out[name] = unsteady(frames, sky);
				said.push(
					`${name}: flicker ${out[name].flicker.toFixed(3)}, change ${out[name].change.toFixed(3)} (thousandths)`,
				);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			if (OUT) {
				mkdirSync(OUT, { recursive: true });
				writeFileSync(path.join(OUT, "motion.txt"), said.join("\n"));
			}
			// A turn of 0.05° a frame moves the sky about a pixel: clouds' edges
			// change a little, but no more than a thousandth of the range on
			// average beyond the bare sky's, which is what shimmer would add.
			expect(out["c0.7"].flicker - out.none.flicker, said.join("\n")).toBeLessThan(1);
			expect(out["c0.9"].flicker - out.none.flicker, said.join("\n")).toBeLessThan(1);
		},
	);

	it.skipIf(BASE_ONLY)(
		"costs what the budget allows: the layer and the sky laid over",
		{
			timeout: 900_000,
		},
		async () => {
			const said: string[] = [
				"GPU time by timestamps, median of 60, ms: the layer pass alone, and the sky's full-screen draw with the layer over it less the bare sky's.",
			];
			for (const [w, h] of [
				[1920, 1080],
				[2732, 2048],
			] as const) {
				const v = await viewOf(w, h);
				await v.run(lightingWith({ cover: 0.7 }), [HIGH]);
				const inner = v.view as unknown as {
					device: GPUDevice;
					bind: GPUBindGroup;
					format: GPUTextureFormat;
					samples: number;
					frameVp: Float32Array;
					lighting: LightingParams;
					skyPipeline: GPURenderPipeline;
					cloudPipes: {
						layer?: GPURenderPipeline;
						flat?: GPURenderPipeline;
						over?: GPURenderPipeline;
					};
					clouds: {
						drawLayer(...args: unknown[]): boolean;
						overGroup(): GPUBindGroup | undefined;
					};
				};
				const d = inner.device;
				if (!d.features.has("timestamp-query")) {
					said.push(`${w}x${h}: no timestamps on this adapter`);
					v.view.destroy();
					await v.view.gone();
					continue;
				}
				const set = d.createQuerySet({ type: "timestamp", count: 2 });
				const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
				const read = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
				const stamps = { querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
				const timed = async (encode: (e: GPUCommandEncoder) => void) => {
					const times: number[] = [];
					for (let k = 0; k < 60; k++) {
						const e = d.createCommandEncoder();
						encode(e);
						e.resolveQuerySet(set, 0, 2, resolve, 0);
						e.copyBufferToBuffer(resolve, 0, read, 0, 16);
						d.queue.submit([e.finish()]);
						await read.mapAsync(0x01);
						const t = new BigUint64Array(read.getMappedRange().slice(0));
						read.unmap();
						times.push(Number(t[1] - t[0]) / 1e6);
					}
					times.sort((a, b) => a - b);
					return times[30];
				};
				// Each pass draws its triangle REPEAT times, so its time is well above
				// the timer's step (Dawn rounds timestamps), and is divided by it.
				const REPEAT = 40;
				const view = { width: w, height: h, viewProj: inner.frameVp };
				const clouds = inner.lighting.clouds;
				// The layer's texture and groups, as the view drew them last.
				inner.clouds.drawLayer(
					d.createCommandEncoder(),
					inner.cloudPipes.layer,
					inner.bind,
					view,
					true,
					clouds,
					inner.lighting,
					0,
				);
				const gpu = inner.clouds as unknown as { layerGroup: GPUBindGroup; target: GPUTexture };
				const layer = async (detail: boolean) => {
					const [lw, lh] = detail
						? [Math.ceil(w / 2), Math.ceil(h / 2)]
						: [Math.ceil(w / 4), Math.ceil(h / 4)];
					const target = d.createTexture({ size: [lw, lh], format: "rgba8unorm", usage: 0x10 });
					const ms = await timed((e) => {
						const pass = e.beginRenderPass({
							timestampWrites: stamps,
							colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
						});
						pass.setPipeline(
							(detail ? inner.cloudPipes.layer : inner.cloudPipes.flat) as GPURenderPipeline,
						);
						pass.setBindGroup(0, inner.bind);
						pass.setBindGroup(1, gpu.layerGroup);
						for (let k = 0; k < REPEAT; k++) pass.draw(3);
						pass.end();
					});
					target.destroy();
					return ms / REPEAT;
				};
				const detailMs = await layer(true);
				const flatMs = await layer(false);
				const colour = d.createTexture({
					size: [w, h],
					format: inner.format,
					sampleCount: inner.samples,
					usage: 0x10,
				});
				const depth = d.createTexture({
					size: [w, h],
					format: "depth32float",
					sampleCount: inner.samples,
					usage: 0x10,
				});
				const sky = async (over: boolean) =>
					(await timed((e) => {
						const pass = e.beginRenderPass({
							timestampWrites: stamps,
							colorAttachments: [{ view: colour.createView(), loadOp: "clear", storeOp: "store" }],
							depthStencilAttachment: {
								view: depth.createView(),
								depthClearValue: 0,
								depthLoadOp: "clear",
								depthStoreOp: "discard",
							},
						});
						pass.setBindGroup(0, inner.bind);
						if (over) {
							pass.setPipeline(inner.cloudPipes.over as GPURenderPipeline);
							pass.setBindGroup(1, inner.clouds.overGroup() as GPUBindGroup);
						} else pass.setPipeline(inner.skyPipeline);
						for (let k = 0; k < REPEAT; k++) pass.draw(3);
						pass.end();
					})) / REPEAT;
				const bare = await sky(false);
				const over = await sky(true);
				said.push(
					`${w}x${h}: layer, detail (half size, 3 reads) ${detailMs.toFixed(3)}; flat (quarter, 2 reads) ${flatMs.toFixed(3)}; sky bare ${bare.toFixed(3)}, with the layer ${over.toFixed(3)} (+${(over - bare).toFixed(3)}); total added ${(detailMs + over - bare).toFixed(3)}`,
				);
				expect(v.view.gpuErrors()).toEqual([]);
				// The budget: 0.3 ms at 1080p on a desktop GPU, the layer and its laying over together.
				if (w === 1920)
					expect(detailMs + Math.max(0, over - bare), said.join("\n")).toBeLessThan(0.3);
				colour.destroy();
				depth.destroy();
				v.view.destroy();
				await v.view.gone();
			}
			if (OUT) {
				mkdirSync(OUT, { recursive: true });
				writeFileSync(path.join(OUT, "cost.txt"), said.join("\n"));
			}
		},
	);

	it.skipIf(BASE_ONLY)(
		"captures at 1080p and 2732×2048, Sketchbook on",
		{ timeout: 900_000 },
		async () => {
			for (const [w, h] of [
				[1920, 1080],
				[2732, 2048],
			] as const) {
				const v = await viewOf(w, h);
				for (const cover of [0.2, 0.5, 0.9])
					for (const density of cover === 0.5 ? [0.3, 0.7, 1] : [0.7]) {
						const [rgba] = await v.run(lightingWith({ cover, density }), [LOW]);
						savePng(`${w}x${h}-low-c${cover}-d${density}`, rgba, w, h);
					}
				const [red] = await v.run(lightingWith({ cover: 0.7, colour: [0.55, 0.75, 1] }), [HIGH]);
				savePng(`${w}x${h}-high-c0.7-blue`, red, w, h);
				const [sunset] = await v.run(lightingWith({ cover: 0.7 }, "17:45:00"), [SUNWARD]);
				savePng(`${w}x${h}-sunset-c0.7`, sunset, w, h);
				for (const skyStyle of ["Scene", "Wash", "Paper"] as const) {
					const lit = lightingWith({ cover: 0.7 });
					const [page] = await v.run(
						{ ...lit, post: { ...lit.post, sketchbook: { ...EFFECT, skyStyle } } },
						[LOW],
						true,
					);
					savePng(`${w}x${h}-sketchbook-${skyStyle}`, page, w, h);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
		},
	);
});
