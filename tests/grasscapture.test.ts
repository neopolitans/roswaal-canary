/**
 * Terrain's grass drawn on Dawn (terrainGrass.ts, grass.ts, webgpu.ts's
 * grassFrame): the public fixture's hills with Decoration on, and a
 * synthetic meadow, lit as M103 is. Each frame is said by luminance: grass
 * changes the ground near the camera and not far off, takes the sun's
 * shadow from a part, stands still at rest whatever the time and sways
 * only with the GlobalWind preview on, is gone again, to the very frame,
 * with Decoration off, and is painted under a SketchbookEffect's page with
 * no blade inked.
 * Without an adapter the tests are skipped.
 *
 * GRASS_CAPTURES names a folder to write each frame into as a PNG, to look at.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { TEXTURE_SIZE } from "../src/extensions/placeEditor/app/viewport/textures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIAL_TEXTURES, MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import type { GrassLook } from "../src/extensions/placeEditor/core/terrainGrass.js";
import {
	packTerrainLook,
	type TerrainBlock,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { dawnGpu } from "./dawnGpu.js";
import { gridOf } from "./terrainGrids.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.GRASS_CAPTURES;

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

/** The canvas's pixels read back as red, green, blue, alpha, rows packed. */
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

/** A frame as a PNG, where GRASS_CAPTURES names a folder. */
function savePng(name: string, rgba: Uint8Array, width: number, height: number): void {
	if (!CAPTURES) return;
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
	mkdirSync(CAPTURES, { recursive: true });
	writeFileSync(
		path.join(CAPTURES, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

const lum = (rgba: Uint8Array, i: number) =>
	(0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;

/** Mean luminance, 0 to 1, of the pixels in a rectangle (fractions of the frame). */
function luminance(rgba: Uint8Array, w: number, h: number, rect = [0, 0, 1, 1]): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			sum += lum(rgba, (y * w + x) * 4);
			n++;
		}
	return sum / Math.max(n, 1);
}

/** Mean difference, 0 to 1, between two frames in a rectangle. */
function differ(a: Uint8Array, b: Uint8Array, w: number, h: number, rect = [0, 0, 1, 1]): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			const i = (y * w + x) * 4;
			for (let k = 0; k < 3; k++) sum += Math.abs(a[i + k] - b[i + k]) / 255;
			n += 3;
		}
	return sum / Math.max(n, 1);
}

/** M103's lighting, and a scene of `parts`: each [size, position, colour, material], as blocks. */
function scene(parts: [number[], number[], number, string][]): {
	place: PlaceScene;
	lighting: LightingParams;
} {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const built = buildPlaceScene(workspace, (i) => index.get(i));
	const template = built.kinds.block.data.slice(0, SCENE_STRIDE);
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	parts.forEach(([size, at, colour, material], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = 9000 + k;
		words[14] = MATERIALS.findIndex((m) => m.name === material);
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(built.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof built.kinds;
	return {
		place: {
			...built,
			kinds: { ...empty, block: { data, count: parts.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting: readLighting(doc),
	};
}

/**
 * A grey detail map of our own, ripples over value noise, each mip the one
 * above averaged four pixels to one, as the browser's are: Dawn reads no
 * image files.
 */
function noiseLevels(seed: number): ImageBitmap[] {
	const levels: ImageBitmap[] = [];
	let size = TEXTURE_SIZE;
	let grey = new Float32Array(size * size);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const u = (x / size) * 6.283;
			const v = (y / size) * 6.283;
			grey[y * size + x] =
				128 +
				40 * Math.sin(2 * u + seed) * Math.cos(3 * v - seed) +
				25 * Math.sin(9 * u + 7 * v + seed * 3) +
				15 * Math.sin(31 * u - 17 * v + seed);
		}
	for (;;) {
		const data = new Uint8Array(size * size * 4);
		for (let i = 0; i < size * size; i++) {
			const c = Math.max(0, Math.min(255, Math.round(grey[i])));
			data.set([c, c, c, 255], i * 4);
		}
		levels.push({ width: size, height: size, data } as unknown as ImageBitmap);
		if (size === 1) break;
		const half = size / 2;
		const next = new Float32Array(half * half);
		for (let y = 0; y < half; y++)
			for (let x = 0; x < half; x++)
				next[y * half + x] =
					(grey[2 * y * size + 2 * x] +
						grey[2 * y * size + 2 * x + 1] +
						grey[(2 * y + 1) * size + 2 * x] +
						grey[(2 * y + 1) * size + 2 * x + 1]) /
					4;
		grey = next;
		size = half;
	}
	return levels;
}

/** A SketchbookEffect at its defaults, painted to the screen's edges: as sketchbookcapture.test.ts's. */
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

const GRASS = TERRAIN_MATERIALS.indexOf("Grass");
const ROCK = TERRAIN_MATERIALS.indexOf("Rock");
const ON: GrassLook = { on: true, length: 0.7 };
const OFF: GrassLook = { on: false, length: 0.7 };

/** The fixture's colours: its Grass is the green Studio gave it. */
function fixtureColours() {
	const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	return { doc, bytes };
}

/** A grid's ground meshed whole at the finest level, as the worker meshes it. */
function ground(grid: Uint8Array, colors: Uint8Array | null, materials: Uint8Array | null) {
	const looks = terrainLooks(colors, materials);
	const solid = new TerrainMesher(grid, Uint32Array.from(looks, packTerrainLook));
	return [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []) as TerrainBlock[];
}

/**
 * A meadow two chunks a side: Grass rolling gently over rock, a strip of
 * Rock along low x where no grass grows.
 */
function meadow(colors: Uint8Array | null) {
	const grid = gridOf([0, 0, 0], [1, 0, 1], (x, y, z) => {
		const h = 6 + 1.5 * Math.sin(x / 11) * Math.cos(z / 13);
		const m = x < 12 ? ROCK : GRASS;
		if (y + 1 <= h) return { m, q: 255 };
		if (y < h) return { m, q: Math.max(0, Math.round((h - y) * 255) - 1) };
		return { m: AIR, q: 0 };
	});
	return ground(grid, colors, null);
}

/**
 * How much the blades' pixels vary from one to the next across: the mean
 * luminance step, 0 to 1, between neighbours in a rectangle that are both a
 * blade's (more than 0.05 from the bare ground's frame). A plain blade is
 * one colour across its width; a textured one is not.
 */
function bladeGrain(
	grown: Uint8Array,
	bare: Uint8Array,
	w: number,
	h: number,
	rect: number[],
): number {
	const blade = (i: number) =>
		Math.abs(grown[i] - bare[i]) +
			Math.abs(grown[i + 1] - bare[i + 1]) +
			Math.abs(grown[i + 2] - bare[i + 2]) >
		0.05 * 255 * 3;
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w) - 1; x++) {
			const i = (y * w + x) * 4;
			if (!blade(i) || !blade(i + 4)) continue;
			sum += Math.abs(lum(grown, i) - lum(grown, i + 4));
			n++;
		}
	return sum / Math.max(n, 1);
}

/** How many pixels in a rectangle are dark as ink: a SketchbookEffect's lines. */
function inked(rgba: Uint8Array, w: number, h: number, rect: number[]): number {
	let n = 0;
	let all = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			if (lum(rgba, (y * w + x) * 4) < 0.3) n++;
			all++;
		}
	return n / Math.max(all, 1);
}

describe.skipIf(!found)("terrain's grass on Dawn", () => {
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

	async function viewOf(place: PlaceScene, size: [number, number], textured = false) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(size[0], size[1]);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(size[0], size[1]);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(place);
		view.grass.makeMs = Infinity;
		if (textured) {
			// Dawn copies no ImageBitmap: each level's bytes written as they are.
			const queue = (view as unknown as { device: GPUDevice }).device.queue;
			(queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
				from: { source: { width: number; data: Uint8Array } },
				to: Parameters<GPUQueue["writeTexture"]>[0],
				s: [number, number],
			) => queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, s);
			const layers = MATERIAL_TEXTURES.map((_, i) => i);
			view.setLookLayers?.(layers);
			for (const layer of layers) view.setLook(layer, noiseLevels(layer));
		}
		const inner = view as unknown as { building: Set<string> };
		return {
			view,
			/** Rendering's switches as Level 21 has them, `more` changed. */
			switches(more: Partial<typeof features>) {
				view.setRender({ ...DEFAULT_RENDER, features: { ...features, ...more } });
			},
			/**
			 * A reach of 60 studs, so the meadow's far ground is past it: Level 21's
			 * is Studio's 240 studs, past the whole meadow.
			 */
			nearReach() {
				view.grass.quality = { ...view.grass.quality!, reach: 60 };
			},
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams, camera: Camera): Promise<Uint8Array> {
				view.setLighting(lighting);
				const frame = async () => {
					view.draw(camera);
					await view.settled();
				};
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
				await view.pipelinesReady();
				for (let i = 0; i < 10; i++) await frame();
				// What those frames first asked for, built too.
				for (let i = 0; i < 300 && inner.building.size > 0; i++) await frame();
				for (let i = 0; i < 60; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
		};
	}

	const { bytes } = fixtureColours();
	const field = meadow(bytes("MaterialColors"));
	/** Low over the meadow, looking along it. */
	const LOW: Camera = { eye: [128, 36, 40], at: [128, 22, 120], near: 0.5, far: 5000, fovY: FOV_Y };
	/** The frame's ground near the camera, and far off. */
	const NEAR = [0.2, 0.75, 0.8, 1];
	const FAR = [0.3, 0.42, 0.7, 0.5];

	it("grows on the Grass near the camera, still at rest, swaying only with the preview on", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.nearReach();
		v.view.setTerrain(field);
		v.view.setGrass(OFF, [0, 0, 0], false);
		const bare = await v.drawn(lighting, LOW);
		v.view.setGrass(ON, [0, 0, 0], false);
		v.view.grass.clock = 1;
		const grown = await v.drawn(lighting, LOW);
		savePng("meadow-bare", bare, ...size);
		savePng("meadow-grass", grown, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		const shown = v.view.grassShown()!;
		expect(shown.tufts).toBeGreaterThan(1000);
		// Near the camera the blades change the ground; far off, past their reach, nothing.
		expect(differ(grown, bare, ...size, NEAR)).toBeGreaterThan(0.01);
		expect(differ(grown, bare, ...size, FAR)).toBeLessThan(differ(grown, bare, ...size, NEAR) / 4);
		// Still at rest, whatever the time, with wind or none, while the preview is off.
		v.view.setGrass(ON, [12, 0, 4], false);
		v.view.grass.clock = 7;
		const later = await v.drawn(lighting, LOW);
		expect(Buffer.from(later).equals(Buffer.from(grown))).toBe(true);
		expect(v.view.animates()).toBe(false);
		// The preview on: it sways, a frame's step less than a second's.
		v.view.setGrass(ON, [12, 0, 4], true);
		const at = async (t: number) => {
			v.view.grass.clock = t;
			return v.drawn(lighting, LOW);
		};
		const s0 = await at(3);
		const s1 = await at(3 + 1 / 30);
		const s2 = await at(3.7);
		savePng("meadow-grass-wind", s2, ...size);
		expect(v.view.animates()).toBe(true);
		const step = differ(s0, s1, ...size, NEAR);
		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(differ(s0, s2, ...size, NEAR));
		// Decoration off: the very frame it drew before.
		v.view.setGrass(OFF, [12, 0, 4], true);
		const again = await v.drawn(lighting, LOW);
		expect(Buffer.from(again).equals(Buffer.from(bare))).toBe(true);
		expect(v.view.animates()).toBe(false);
		v.view.destroy();
	}, 600_000);

	it("draws its blades plain, as Studio's, and in the Grass texture with Textured grass", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(field);
		v.view.setGrass(OFF, [0, 0, 0], false);
		const bare = await v.drawn(lighting, LOW);
		v.view.setGrass(ON, [0, 0, 0], false);
		const plain = await v.drawn(lighting, LOW);
		v.switches({ texturedGrass: true });
		const textured = await v.drawn(lighting, LOW);
		savePng("meadow-grass-plain", plain, ...size);
		savePng("meadow-grass-textured", textured, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		// The same blades, the texture's light and dark over them alone.
		expect(differ(plain, bare, ...size, NEAR)).toBeGreaterThan(0.01);
		expect(differ(textured, plain, ...size, NEAR)).toBeGreaterThan(0.005);
		const flat = bladeGrain(plain, bare, ...size, NEAR);
		const grained = bladeGrain(textured, bare, ...size, NEAR);
		console.log(`blade grain near: ${flat.toFixed(4)} plain, ${grained.toFixed(4)} textured`);
		expect(flat).toBeLessThan(grained * 0.6);
		// Off again: the very frame it drew plain.
		v.switches({ texturedGrass: false });
		expect(Buffer.from(await v.drawn(lighting, LOW)).equals(Buffer.from(plain))).toBe(true);
		v.view.destroy();
	}, 600_000);

	it("takes the sun's shadow from a part, as the ground does", async () => {
		const size: [number, number] = [960, 540];
		const frame = async (parts: Parameters<typeof scene>[0]) => {
			const { place, lighting } = scene(parts);
			const v = await viewOf(place, size, true);
			v.view.setTerrain(field);
			v.view.setGrass(ON, [0, 0, 0], false);
			const got = await v.drawn(lighting, LOW);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			return got;
		};
		// A wide roof high over the meadow near the camera: the grass under it in its shadow.
		const open = await frame([]);
		const roofed = await frame([[[160, 2, 120], [128, 90, 90], 0xff808080, "SmoothPlastic"]]);
		savePng("meadow-grass-open", open, ...size);
		savePng("meadow-grass-shadow", roofed, ...size);
		// Where the roof's shadow falls, grass and ground alike are dark.
		const under = [0.05, 0.5, 0.55, 0.65];
		expect(luminance(roofed, ...size, under)).toBeLessThan(luminance(open, ...size, under) * 0.6);
	}, 600_000);

	it("is painted under a SketchbookEffect's page, no blade inked, and drawn by lines alone is nearly the bare ground", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.nearReach();
		v.view.setTerrain(field);
		const by = (sketchbook: SketchbookEffectSettings) => ({
			...lighting,
			post: { ...lighting.post, sketchbook },
		});
		const paged = by(SKETCH);
		const lines = by({ ...SKETCH, colorTransparency: 1, shadingTransparency: 1 });
		v.view.setGrass(OFF, [0, 0, 0], false);
		const bare = await v.drawn(paged, LOW);
		const bareLines = await v.drawn(lines, LOW);
		v.view.setGrass(ON, [0, 0, 0], false);
		const grown = await v.drawn(paged, LOW);
		const grownLines = await v.drawn(lines, LOW);
		savePng("meadow-sketchbook-bare", bare, ...size);
		savePng("meadow-sketchbook-lines", grownLines, ...size);
		savePng("meadow-sketchbook-grass", grown, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		// The blades are painted near the camera, and not past their reach.
		expect(differ(grown, bare, ...size, NEAR)).toBeGreaterThan(0.01);
		expect(differ(grown, bare, ...size, FAR)).toBeLessThan(differ(grown, bare, ...size, NEAR) / 4);
		// No blade's outline is inked: as few dark pixels as the bare ground's lines.
		const before = inked(bareLines, ...size, NEAR);
		const after = inked(grownLines, ...size, NEAR);
		console.log(`ink near: ${before.toFixed(4)} bare, ${after.toFixed(4)} with grass`);
		expect(after).toBeLessThan(before + 0.01);
		// Decoration off again: the very page it was, and off the page, grass with a depth of its own.
		v.view.setGrass(OFF, [0, 0, 0], false);
		expect(Buffer.from(await v.drawn(paged, LOW)).equals(Buffer.from(bare))).toBe(true);
		v.view.setGrass(ON, [0, 0, 0], false);
		await v.drawn(paged, LOW);
		const plain = await v.drawn(lighting, LOW);
		v.view.setGrass(OFF, [0, 0, 0], false);
		v.view.setGrass(ON, [0, 0, 0], false);
		expect(Buffer.from(await v.drawn(lighting, LOW)).equals(Buffer.from(plain))).toBe(true);
		v.view.destroy();
	}, 600_000);

	it("grows on the fixture's grassy slopes, at 1080p and at an iPad Pro's 2732 x 2048", async () => {
		const { place, lighting } = scene([]);
		const blocks = ground(
			(() => {
				const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
				const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
				return terrain.props.get("SmoothGrid")?.value as Uint8Array;
			})(),
			bytes("MaterialColors"),
			bytes("Materials"),
		);
		const min = [0, 1, 2].map((a) => Math.min(...blocks.map((b) => b.min[a])));
		const max = [0, 1, 2].map((a) => Math.max(...blocks.map((b) => b.max[a])));
		const centre = min.map((c, a) => (c + max[a]) / 2);
		for (const size of [
			[1920, 1080],
			[2732, 2048],
		] as [number, number][]) {
			const [w, h] = size;
			const v = await viewOf(place, size, true);
			v.view.setTerrain(blocks);
			// The lowest ground near the middle, the camera a few studs over it.
			const camera: Camera = {
				eye: [centre[0] + 60, min[1] + 30, centre[2] + 60],
				at: [centre[0], min[1] + 10, centre[2]],
				near: 0.5,
				far: 5000,
				fovY: FOV_Y,
			};
			v.view.setGrass(OFF, [0, 0, 0], false);
			const bare = await v.drawn(lighting, camera);
			v.view.setGrass(ON, [0, 0, 0], false);
			const grown = await v.drawn(lighting, camera);
			savePng(`fixture-bare-${w}x${h}`, bare, w, h);
			savePng(`fixture-grass-${w}x${h}`, grown, w, h);
			expect(v.view.gpuErrors()).toEqual([]);
			console.log(`fixture ${w}x${h}: ${v.view.grassShown()?.tufts} tufts`);
			v.view.destroy();
		}
	}, 900_000);
});
