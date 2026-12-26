/**
 * Terrain's water drawn on Dawn (terrainWater.ts, water.ts, webgpu.ts's
 * drawWater): a synthetic lake, shallow at its shore and deep past it, and
 * the public fixture's hills with water let into their valleys, lit as M103
 * is. Each frame is said by luminance and colour: the water tints more where
 * it is deeper, hides more at a lower Transparency, reflects the sky at its
 * Reflectance, its waves move smoothly and not at all at a WaveSpeed of 0;
 * under it, the view is in its colour; and a place whose water is taken
 * away draws the very frame it drew before. Without an adapter the tests
 * are skipped.
 *
 * WATER_CAPTURES names a folder to write each frame into as a PNG, to look at.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import {
	AIR,
	CHUNK_SIZE,
	CHUNK_VOXELS,
	decodeSmoothGrid,
	encodeSmoothGrid,
	TERRAIN_MATERIALS,
	type TerrainChunk,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { TEXTURE_SIZE } from "../src/extensions/placeEditor/app/viewport/textures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	type RenderMode,
} from "../src/extensions/placeEditor/app/viewport/view.js";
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
import { chooseNodes, type NodeInfo } from "../src/extensions/placeEditor/core/terrainLod.js";
import {
	packTerrainLook,
	type TerrainBlock,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import {
	coarserSides,
	stitchWater,
	WATER_DEFAULT,
	type WaterBlock,
	type WaterLook,
	WaterMesher,
} from "../src/extensions/placeEditor/core/terrainWater.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.WATER_CAPTURES;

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

/** A frame as a PNG, where WATER_CAPTURES names a folder. */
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

/** A grid of chunks `lo` to `hi`, each voxel as `field` has it. */
function gridOf(
	lo: number[],
	hi: number[],
	field: (x: number, y: number, z: number) => { m: number; q: number },
): Uint8Array {
	const chunks: TerrainChunk[] = [];
	for (let cx = lo[0]; cx <= hi[0]; cx++)
		for (let cy = lo[1]; cy <= hi[1]; cy++)
			for (let cz = lo[2]; cz <= hi[2]; cz++) {
				const material = new Uint8Array(CHUNK_VOXELS);
				const occupancy = new Uint8Array(CHUNK_VOXELS);
				for (let y = 0; y < CHUNK_SIZE; y++)
					for (let z = 0; z < CHUNK_SIZE; z++)
						for (let x = 0; x < CHUNK_SIZE; x++) {
							const v = field(cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z);
							const i = voxelIndex(x, y, z);
							material[i] = v.m;
							occupancy[i] = v.m === AIR ? 0 : v.q;
						}
				chunks.push({ x: cx, y: cy, z: cz, uniform: null, material, occupancy, liquid: null });
			}
	return encodeSmoothGrid({ version: 1, chunkShift: 5, chunks });
}

const SAND = TERRAIN_MATERIALS.indexOf("Sand");
/** The lake's water level, voxels: 64 studs. */
const LEVEL = 16;

/**
 * A lake 256 studs square: a beach rising out of the water at low x, the
 * floor falling away past it to 13 voxels (52 studs) under the water.
 */
function lakeGrid(): Uint8Array {
	const floor = (x: number) =>
		x < 10 ? LEVEL - 1 + (10 - x) * 0.8 : Math.max(3, LEVEL - 1 - (x - 10) * 0.25);
	return gridOf([0, 0, 0], [1, 0, 1], (x, y) => {
		const h = floor(x);
		if (y + 1 <= h) return { m: SAND, q: 255 };
		if (y < h) return { m: SAND, q: Math.max(0, Math.round((h - y) * 255) - 1) };
		if (y < LEVEL) return { m: WATER, q: 255 };
		return { m: AIR, q: 0 };
	});
}

/** A grid's solid and water, meshed whole as the worker meshes them. */
function meshed(
	bytes: Uint8Array,
	colors: Uint8Array | null = null,
	materials: Uint8Array | null = null,
) {
	const looks = terrainLooks(colors, materials);
	const solid = new TerrainMesher(bytes, Uint32Array.from(looks, packTerrainLook));
	const water = new WaterMesher(solid.source, solid.cache);
	return {
		blocks: [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []) as TerrainBlock[],
		water: [...water.blocks.keys()].flatMap((k) => water.mesh(k) ?? []) as WaterBlock[],
	};
}

/**
 * The public fixture's hills with water let in below `level` studs: every
 * empty voxel under it filled, as a lake fills a valley.
 */
function fixtureWithWater(level: number) {
	const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const grid = decodeSmoothGrid(bytes("SmoothGrid"));
	for (const c of grid.chunks) {
		if (c.uniform) {
			if (c.uniform.material !== AIR) continue;
			c.material = new Uint8Array(CHUNK_VOXELS);
			c.occupancy = new Uint8Array(CHUNK_VOXELS);
			c.uniform = null;
		}
		for (let y = 0; y < CHUNK_SIZE; y++) {
			if ((c.y * CHUNK_SIZE + y + 1) * 4 > level) continue;
			for (let z = 0; z < CHUNK_SIZE; z++)
				for (let x = 0; x < CHUNK_SIZE; x++) {
					const i = voxelIndex(x, y, z);
					if (c.material![i] !== AIR) continue;
					c.material![i] = WATER;
					c.occupancy![i] = 255;
				}
		}
	}
	return meshed(encodeSmoothGrid(grid), bytes("MaterialColors"), bytes("Materials"));
}

/** Mean colour, 0 to 1 a channel, of a rectangle (fractions of the frame). */
function meanColour(rgba: Uint8Array, w: number, h: number, rect: number[]): number[] {
	const sum = [0, 0, 0];
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			const i = (y * w + x) * 4;
			for (let k = 0; k < 3; k++) sum[k] += rgba[i + k] / 255;
			n++;
		}
	return sum.map((v) => v / Math.max(n, 1));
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

/** How much neighbouring pixels differ in a rectangle: the waves' ripple. */
function ripple(rgba: Uint8Array, w: number, h: number, rect: number[]): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w) - 1; x++) {
			const i = (y * w + x) * 4;
			sum += Math.abs(lum(rgba, i) - lum(rgba, i + 4));
			n++;
		}
	return sum / Math.max(n, 1);
}

const CALM: WaterLook = { ...WATER_DEFAULT, waveSize: 0, waveSpeed: 0 };

/** The fixture's water level, studs. */
const FIXTURE_LEVEL = 40;

describe.skipIf(!found)("terrain water on Dawn", () => {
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

	/** Over the lake from its deep side, looking toward the beach. */
	const CAMERA: Camera = {
		eye: [250, 110, 128],
		at: [60, 50, 128],
		near: 0.5,
		far: 5000,
		fovY: FOV_Y,
	};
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
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams, camera = CAMERA): Promise<Uint8Array> {
				view.setLighting(lighting);
				const frame = async () => {
					view.draw(camera);
					await view.settled();
				};
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
		};
	}

	const lake = meshed(lakeGrid());
	/** The frame's water near (deep, below) and far (shallow, by the beach). */
	const DEEP = [0.3, 0.8, 0.7, 0.98];
	const SHALLOW = [0.3, 0.5, 0.7, 0.56];

	it("is in each of the Rendering panel's views, but the Lighting heatmap, which no light of it is in", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(CALM);
		const features = onThisDevice(qualityLevel(21).features);
		const hazy = { ...lighting, hazeDensity: 0.004 };
		/** The view with the water and without it. */
		const pair = async (mode: RenderMode) => {
			v.view.setRender({ ...DEFAULT_RENDER, features, mode });
			const lit = mode === "haze" ? hazy : lighting;
			v.view.setWater(lake.water);
			await v.drawn(lit);
			// The view's own pipelines are built away from the frame, the first time it is shown.
			const built = v.view as unknown as { deferred: Map<string, { done?: Promise<unknown> }> };
			for (const d of [...built.deferred.values()]) await d.done;
			const wet = await v.drawn(lit);
			v.view.setWater([]);
			const dry = await v.drawn(lit);
			savePng(`lake-view-${mode}`, wet, ...size);
			return [wet, dry] as const;
		};
		const [lit] = await pair("lit");
		for (const mode of ["wireframe", "overdraw", "cost"] as const) {
			const [wet, dry] = await pair(mode);
			expect(luminance(wet, ...size), mode).toBeGreaterThan(luminance(dry, ...size));
		}
		// As a solid part's, its few triangles a square stud: not drawn as the heaviest there is.
		const [dense, ground] = await pair("density");
		expect(differ(dense, ground, ...size, DEEP)).toBeGreaterThan(0.001);
		expect(luminance(dense, ...size, DEEP)).toBeLessThan(0.2);
		// The views that tint the picture tint the water with it.
		for (const mode of ["sunMaps", "skyPath", "reflections"] as const) {
			const [wet] = await pair(mode);
			expect(differ(wet, lit, ...size, SHALLOW), mode).toBeGreaterThan(0.02);
		}
		await pair("haze");
		const [wet, dry] = await pair("lights");
		expect(Buffer.from(wet).equals(Buffer.from(dry))).toBe(true);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 600_000);

	it("draws a lake: less seen through at a lower Transparency, and as much however deep it is", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(lake.blocks);
		const bare = await v.drawn(lighting);
		v.view.setWaterLook({ ...CALM, reflectance: 0 });
		v.view.setWater(lake.water);
		const plain = await v.drawn(lighting);
		v.view.setWaterLook({ ...CALM, reflectance: 0, transparency: 0 });
		const opaque = await v.drawn(lighting);
		v.view.setWaterLook({ ...CALM, reflectance: 0, transparency: 0.8 });
		const clear = await v.drawn(lighting);
		v.view.setWaterLook({ ...CALM, reflectance: 1 });
		const mirror = await v.drawn(lighting);
		savePng("lake-bare", bare, ...size);
		savePng("lake-t0.3-r0", plain, ...size);
		savePng("lake-t0-r0", opaque, ...size);
		savePng("lake-t0.8-r0", clear, ...size);
		savePng("lake-t0.3-r1", mirror, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		// The water over the floor: the deep water changes it more than the shallow.
		const deep = differ(plain, bare, ...size, DEEP);
		const shallow = differ(plain, bare, ...size, SHALLOW);
		expect(deep).toBeGreaterThan(0.03);
		expect(deep).toBeGreaterThan(shallow);
		// The share it hides is Transparency's, in the shallows as in the deep.
		const hides = (rect: number[]) =>
			differ(plain, bare, ...size, rect) / differ(opaque, bare, ...size, rect);
		expect(Math.abs(hides(DEEP) - hides(SHALLOW))).toBeLessThan(0.08);
		// Transparency 0 hides the floor more than 0.3, and 0.8 less.
		expect(differ(opaque, bare, ...size, SHALLOW)).toBeGreaterThan(shallow);
		expect(differ(clear, bare, ...size, SHALLOW)).toBeLessThan(shallow);
		// Deep water at Transparency 0 is the water's colour: more green and blue than red.
		const c = meanColour(opaque, ...size, DEEP);
		expect(c[1]).toBeGreaterThan(c[0]);
		expect(c[2]).toBeGreaterThan(c[0]);
		// Reflectance 1: the sky in it, brighter at a glancing look across it.
		expect(luminance(mirror, ...size, SHALLOW)).toBeGreaterThan(luminance(plain, ...size, SHALLOW));
		// Taken away: the very frame it drew without it.
		v.view.setWater([]);
		const again = await v.drawn(lighting);
		expect(Buffer.from(again).equals(Buffer.from(bare))).toBe(true);
		v.view.destroy();
	}, 600_000);

	it("does not show through see-through Glass, and shows through a see-through Plastic", async () => {
		const size: [number, number] = [960, 540];
		// A pane before the lake, across the middle of the view: with the water and without it.
		const pane = async (material: string) => {
			const { place, lighting } = scene([[[1, 300, 60], [200, 90, 128], 0xb3ece2be, material]]);
			place.translucent = place.kinds;
			place.kinds = scene([]).place.kinds;
			const v = await viewOf(place, size, true);
			v.view.setTerrain(lake.blocks);
			v.view.setWaterLook(CALM);
			v.view.setWater(lake.water);
			const wet = await v.drawn(lighting);
			v.view.setWater([]);
			const dry = await v.drawn(lighting);
			savePng(`lake-behind-${material}`, wet, ...size);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			return [wet, dry] as const;
		};
		const through = [0.42, 0.45, 0.58, 0.75];
		const beside = [0.05, 0.55, 0.15, 0.9];
		const [wet, dry] = await pane("Glass");
		expect(differ(wet, dry, ...size, beside)).toBeGreaterThan(0.03);
		expect(differ(wet, dry, ...size, through)).toBe(0);
		// A Plastic only blends over the water, as ever.
		const [open, floor] = await pane("SmoothPlastic");
		expect(differ(open, floor, ...size, through)).toBeGreaterThan(0.005);
	}, 600_000);

	it("takes the shadow of a part over it on its own colour", async () => {
		const size: [number, number] = [960, 540];
		const look = { ...CALM, reflectance: 0, transparency: 0 };
		const drawn = async (parts: Parameters<typeof scene>[0]) => {
			const { place, lighting } = scene(parts);
			const v = await viewOf(place, size, true);
			v.view.setTerrain(lake.blocks);
			v.view.setWaterLook(look);
			v.view.setWater(lake.water);
			const frame = await v.drawn(lighting);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			return frame;
		};
		const open = await drawn([]);
		const under = await drawn([[[80, 1, 80], [150, 130, 128], 0xffffff, "SmoothPlastic"]]);
		savePng("lake-shade", under, ...size);
		let darker = 0;
		for (let i = 0; i < open.length; i += 4)
			if (under[i + 1] < open[i + 1] * 0.75 && under[i + 2] < open[i + 2] * 0.9) darker++;
		expect(darker / (open.length / 4)).toBeGreaterThan(0.01);
	}, 600_000);

	it("moves its waves smoothly, and not at all at a WaveSpeed of 0", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(lake.blocks);
		v.view.setWater(lake.water);
		const at = async (look: WaterLook, t: number) => {
			v.view.setWaterLook(look);
			v.view.water.clock = t;
			return v.drawn(lighting);
		};
		const calm = await at(CALM, 10);
		const wavy: WaterLook = { ...WATER_DEFAULT, waveSize: 0.6, waveSpeed: 10 };
		const w0 = await at(wavy, 10);
		const w1 = await at(wavy, 10 + 1 / 30);
		const w2 = await at(wavy, 12);
		savePng("waves-calm", calm, ...size);
		savePng("waves-0.6-t10", w0, ...size);
		savePng("waves-0.6-t12", w2, ...size);
		// Waves ripple the water; a frame's step moves them less than two seconds do.
		expect(ripple(w0, ...size, DEEP)).toBeGreaterThan(ripple(calm, ...size, DEEP) * 1.5);
		const step = differ(w0, w1, ...size, DEEP);
		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(differ(w0, w2, ...size, DEEP) * 0.6);
		// At a WaveSpeed of 0 the waves stand still: the same frame at any time.
		const still: WaterLook = { ...WATER_DEFAULT, waveSize: 0.6, waveSpeed: 0 };
		const s0 = await at(still, 10);
		const s1 = await at(still, 50);
		expect(Buffer.from(s0).equals(Buffer.from(s1))).toBe(true);
		expect(v.view.animates()).toBe(false);
		v.view.setWaterLook(wavy);
		expect(v.view.animates()).toBe(true);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 600_000);

	it("is in the water's colour from under it, the sky too", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.setWater(lake.water);
		const under: Camera = { ...CAMERA, eye: [200, 40, 128], at: [120, 55, 128] };
		const above = await v.drawn(lighting, { ...CAMERA, eye: [200, 80, 128], at: [120, 95, 128] });
		const below = await v.drawn(lighting, under);
		savePng("underwater-above", above, ...size);
		savePng("underwater", below, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		// Above, the sky at the top of the frame; under, the water's teal there.
		const sky = meanColour(above, ...size, [0, 0, 1, 0.2]);
		const water = meanColour(below, ...size, [0, 0, 1, 0.2]);
		expect(water[0]).toBeLessThan(sky[0] * 0.7);
		expect(water[1]).toBeGreaterThan(water[0]);
		v.view.destroy();
	}, 600_000);

	it("is drawn over by a SketchbookEffect as a surface on the page", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(lake.blocks);
		const paged = { ...lighting, post: { ...lighting.post, sketchbook: SKETCH } };
		const dry = await v.drawn(paged);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.setWater(lake.water);
		const wet = await v.drawn(paged);
		savePng("lake-sketchbook-dry", dry, ...size);
		savePng("lake-sketchbook", wet, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		expect(differ(wet, dry, ...size, DEEP)).toBeGreaterThan(0.01);
		v.view.destroy();
	}, 600_000);

	it("draws a sea in levels of detail as it draws it whole at the finest, without a seam", async () => {
		// A sea 8 chunks a side, 16 to 48 studs deep over a rolling sand floor.
		const bytes = gridOf([0, 0, 0], [7, 0, 7], (x, y, z) => {
			const h = 4 + 8 * (0.5 + 0.5 * Math.sin(x / 40) * Math.cos(z / 50));
			if (y + 1 <= h) return { m: SAND, q: 255 };
			if (y < h) return { m: SAND, q: Math.max(0, Math.round((h - y) * 255) - 1) };
			if (y < LEVEL) return { m: WATER, q: 255 };
			return { m: AIR, q: 0 };
		});
		const looks = terrainLooks(null, null);
		const solid = new TerrainMesher(bytes, Uint32Array.from(looks, packTerrainLook));
		const water = new WaterMesher(solid.source, solid.cache, solid.pyramid);
		const ground = [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []) as TerrainBlock[];
		const finest = [...water.blocks.keys()].flatMap((k) => water.mesh(k) ?? []) as WaterBlock[];
		// Chosen as the loader chooses them, from a camera low over the sea's corner, with rings
		// half a node wide, so four levels meet in the frame.
		const eye = [60, 90, 60];
		const levels = water.levels.map(
			(l) =>
				new Map(
					[...l].map(([key, n]) => [
						key,
						{ key, level: n.level, at: n.at, chunks: n.chunks.length / 3 },
					]),
				),
		) as Map<string, NodeInfo>[];
		const known = new Map<string, number>();
		const meshes = new Map<string, WaterBlock>();
		let pick = chooseNodes(levels, eye, 1e9, known, 0.5);
		for (let round = 0; round < 12; round++) {
			pick = chooseNodes(levels, eye, 1e9, known, 0.5);
			const missing = pick.nodes.filter((n) => !known.has(n.key));
			if (missing.length === 0) break;
			for (const n of missing) {
				const b = water.mesh(n.key);
				known.set(n.key, b?.triangles ?? 0);
				if (b) meshes.set(n.key, b);
			}
		}
		const drawn = new Set(pick.nodes.map((n) => n.key).filter((k) => meshes.has(k)));
		const mixed = [...drawn].map((k) => {
			const b = meshes.get(k)!;
			const indices = stitchWater(b, coarserSides(k, drawn));
			return { ...b, indices, triangles: indices.length / 3 };
		});
		expect(new Set(mixed.map((b) => b.level)).size).toBeGreaterThan(2);
		const triangles = (list: WaterBlock[]) => list.reduce((s, b) => s + b.triangles, 0);
		expect(triangles(mixed)).toBeLessThan(triangles(finest) / 3);
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(ground);
		v.view.setWaterLook({ ...WATER_DEFAULT, waveSize: 0 });
		v.view.water.clock = 5;
		const camera: Camera = { eye, at: [700, 40, 520], near: 0.5, far: 5000, fovY: FOV_Y };
		v.view.setWater(finest);
		const whole = await v.drawn(lighting, camera);
		v.view.setWater(mixed);
		const lod = await v.drawn(lighting, camera);
		savePng("sea-finest", whole, ...size);
		savePng("sea-levels", lod, ...size);
		const [w, h] = size;
		const map = new Uint8Array(w * h * 4);
		let far = 0;
		for (let i = 0; i < whole.length; i += 4) {
			const d = Math.abs(lum(whole, i) - lum(lod, i));
			map.set([Math.min(255, d * 2550), Math.min(255, d * 2550), Math.min(255, d * 2550), 255], i);
			if (d > 0.1) far++;
		}
		savePng("sea-levels-difference-x10", map, w, h);
		expect(v.view.gpuErrors()).toEqual([]);
		// The same sea: on the whole alike, and no pixel where a gap would show the floor or the sky.
		expect(differ(whole, lod, w, h, [0, 0.45, 1, 1])).toBeLessThan(0.01);
		expect(far / (w * h)).toBeLessThan(0.0005);
		v.view.destroy();
	}, 600_000);

	it("fills the fixture's valleys at 1080p and at an iPad Pro's 2732 x 2048", async () => {
		const { place, lighting } = scene([]);
		const fixture = fixtureWithWater(FIXTURE_LEVEL);
		expect(fixture.water.length).toBeGreaterThan(0);
		const min = [0, 1, 2].map((a) => Math.min(...fixture.blocks.map((b) => b.min[a])));
		const max = [0, 1, 2].map((a) => Math.max(...fixture.blocks.map((b) => b.max[a])));
		const centre = min.map((v, a) => (v + max[a]) / 2);
		const camera: Camera = {
			eye: [centre[0] + 150, max[1] + 30, centre[2] + 150],
			at: [centre[0], (min[1] + max[1]) / 2, centre[2]],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		for (const size of [
			[1920, 1080],
			[2732, 2048],
		] as [number, number][]) {
			const [w, h] = size;
			const v = await viewOf(place, size, true);
			v.view.setTerrain(fixture.blocks);
			const dry = await v.drawn(lighting, camera);
			v.view.setWaterLook(WATER_DEFAULT);
			v.view.water.clock = 5;
			v.view.setWater(fixture.water);
			const wet = await v.drawn(lighting, camera);
			savePng(`fixture-water-${w}x${h}`, wet, w, h);
			expect(v.view.gpuErrors()).toEqual([]);
			let changed = 0;
			for (let i = 0; i < wet.length; i += 4)
				if (Math.abs(lum(wet, i) - lum(dry, i)) > 0.02) changed++;
			expect(changed / (w * h)).toBeGreaterThan(0.01);
			v.view.destroy();
		}
	}, 900_000);
});
