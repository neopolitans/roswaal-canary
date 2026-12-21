/**
 * Terrain drawn on Dawn (terrainScene.ts, webgpu.ts's shade): the public
 * fixture's hills, meshed as the place editor's worker meshes them, lit as
 * M103 is. Each frame is said by luminance: the terrain is drawn where the
 * camera looks, lit by the sun and shaded where it faces away; it casts a
 * shadow onto a part beside it and takes one from a part over it; a
 * SketchbookEffect and an SSREffect draw over it; and a place whose terrain
 * is taken away draws the very frame it drew before terrain was given.
 * Synthetic ground too: a border between two materials blended rather than
 * stepped, and wide hills drawn in levels of detail without a hole.
 * Without an adapter the tests are skipped.
 *
 * TERRAIN_CAPTURES names a folder to write each frame into as a PNG, to look at.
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
import {
	type ChunkFill,
	TerrainFill,
} from "../src/extensions/placeEditor/app/viewport/terrainFill.js";
import { TEXTURE_SIZE } from "../src/extensions/placeEditor/app/viewport/textures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
	type SsrSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIAL_TEXTURES, MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { chooseNodes, type NodeInfo } from "../src/extensions/placeEditor/core/terrainLod.js";
import {
	BLEND_ONE,
	BLEND_SHIFT,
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
const CAPTURES = process.env.TERRAIN_CAPTURES;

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

/** A frame as a PNG, where TERRAIN_CAPTURES names a folder. */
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

/** The fixture's terrain, meshed block by block as the worker meshes it, and its box. */
function fixtureTerrain(): { blocks: TerrainBlock[]; min: number[]; max: number[] } {
	const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	const min = [0, 1, 2].map((a) => Math.min(...blocks.map((b) => b.min[a])));
	const max = [0, 1, 2].map((a) => Math.max(...blocks.map((b) => b.max[a])));
	return { blocks, min, max };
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

const SSR: SsrSettings = { intensity: 1, maxDistance: 256, thickness: 1.5, materials: {} };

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

describe.skipIf(!found)("terrain on Dawn", () => {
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

	const terrain = fixtureTerrain();
	const centre = terrain.min.map((v, a) => (v + terrain.max[a]) / 2);
	/** Looking down on the hills from a corner. */
	const CAMERA: Camera = {
		eye: [centre[0] + 150, terrain.max[1] + 30, centre[2] + 150],
		at: [centre[0], (terrain.min[1] + terrain.max[1]) / 2, centre[2]],
		near: 0.5,
		far: 5000,
		fovY: FOV_Y,
	};

	async function viewOf(place: PlaceScene, size: [number, number], textured = false, level = 21) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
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

	it("draws the fixture's hills lit and shaded, at 1080p and at an iPad Pro's 2732 x 2048", async () => {
		const { place, lighting } = scene([]);
		for (const size of [
			[1920, 1080],
			[2732, 2048],
		] as [number, number][]) {
			const [w, h] = size;
			const v = await viewOf(place, size, true);
			const bare = await v.drawn(lighting);
			v.view.setTerrain(terrain.blocks);
			const shown = await v.drawn(lighting);
			savePng(`terrain-${w}x${h}`, shown, w, h);
			expect(v.view.gpuErrors()).toEqual([]);
			// A good share of the frame is the hills now, not the sky.
			let changed = 0;
			let dark = 0;
			let light = 0;
			let sum = 0;
			for (let i = 0; i < shown.length; i += 4) {
				if (Math.abs(lum(shown, i) - lum(bare, i)) < 0.02) continue;
				changed++;
				sum += lum(shown, i);
			}
			const hills = sum / Math.max(changed, 1);
			expect(changed / (w * h)).toBeGreaterThan(0.1);
			expect(hills).toBeGreaterThan(0.08);
			expect(hills).toBeLessThan(0.9);
			// Not flat: faces to the sun and faces from it.
			for (let i = 0; i < shown.length; i += 16) {
				if (Math.abs(lum(shown, i) - lum(bare, i)) < 0.02) continue;
				if (lum(shown, i) < hills * 0.8) dark++;
				if (lum(shown, i) > hills * 1.2) light++;
			}
			expect(dark).toBeGreaterThan(200);
			expect(light).toBeGreaterThan(200);
			// Taken away again: the very frame it drew without it.
			v.view.setTerrain([]);
			const again = await v.drawn(lighting);
			expect(Buffer.from(again).equals(Buffer.from(bare))).toBe(true);
			v.view.destroy();
		}
	}, 600_000);

	it("casts the sun's shadow onto a part, and takes one from a part over it", async () => {
		const size: [number, number] = [960, 540];
		// A pale slab under the hills, wider than them: their shadow falls on it.
		const floorY = terrain.min[1] - 1;
		const { place: slab, lighting } = scene([
			[[900, 2, 900], [centre[0], floorY, centre[2]], 0xffd8d8d8, "SmoothPlastic"],
		]);
		const wide: Camera = {
			eye: [centre[0] + 330, terrain.max[1] + 260, centre[2] + 330],
			at: [centre[0], floorY, centre[2]],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const v = await viewOf(slab, size);
		const before = await v.drawn(lighting, wide);
		v.view.setTerrain(terrain.blocks);
		const after = await v.drawn(lighting, wide);
		savePng("terrain-casts-before", before, ...size);
		savePng("terrain-casts", after, ...size);
		// Pixels of the pale slab now darker, and grey or the sky's blue: the hills' shadow on it.
		let shaded = 0;
		for (let i = 0; i < before.length; i += 4) {
			const a = lum(before, i);
			const b = lum(after, i);
			const sky = after[i + 2] - after[i];
			const grey = sky > -24 && sky < 60 && after[i + 1] <= Math.max(after[i], after[i + 2]) + 4;
			if (a > 0.45 && b < a * 0.75 && grey) shaded++;
		}
		expect(shaded).toBeGreaterThan(150);
		v.view.destroy();

		// A wide roof high over the hills, seen from under it: the ground is in its shade.
		const top: Camera = {
			eye: [centre[0] + 40, terrain.max[1] + 25, centre[2] + 40],
			at: [centre[0] - 40, terrain.min[1], centre[2] - 40],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const shadeOf = async (parts: [number[], number[], number, string][]) => {
			const { place } = scene(parts);
			const w = await viewOf(place, size);
			w.view.setTerrain(terrain.blocks);
			const frame = await w.drawn(lighting, top);
			w.view.destroy();
			return frame;
		};
		const away: [number[], number[], number, string] = [
			[1, 1, 1],
			[0, -3000, 0],
			0xff404040,
			"SmoothPlastic",
		];
		const open = await shadeOf([away]);
		const roofed = await shadeOf([
			away,
			[[1200, 4, 1200], [centre[0], terrain.max[1] + 120, centre[2]], 0xff404040, "SmoothPlastic"],
		]);
		savePng("terrain-receives-open", open, ...size);
		savePng("terrain-receives", roofed, ...size);
		const region = [0.1, 0.5, 0.9, 0.95];
		expect(luminance(roofed, ...size, region)).toBeLessThan(
			luminance(open, ...size, region) * 0.85,
		);
	}, 600_000);

	it("is drawn over by a SketchbookEffect and an SSREffect as a surface", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(terrain.blocks);
		const plain = await v.drawn(lighting);
		const paged = await v.drawn({ ...lighting, post: { ...lighting.post, sketchbook: SKETCH } });
		const ssr = await v.drawn({ ...lighting, post: { ...lighting.post, ssr: SSR } });
		savePng("terrain-plain", plain, ...size);
		savePng("terrain-sketchbook", paged, ...size);
		savePng("terrain-ssr", ssr, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		const region = [0, 0.55, 1, 0.95];
		// The page over the hills: paper-light, with their edges inked in.
		expect(luminance(paged, ...size, region)).toBeGreaterThan(luminance(plain, ...size, region));
		let inked = 0;
		for (let i = 0; i < paged.length; i += 4) if (lum(paged, i) < 0.3) inked++;
		expect(inked).toBeGreaterThan(200);
		// An SSREffect over rough ground: much as it was, nothing broken.
		const d = Math.abs(luminance(ssr, ...size, region) - luminance(plain, ...size, region));
		expect(d).toBeLessThan(0.08);
		v.view.destroy();
	}, 600_000);

	const material = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);

	it("blends a border between two materials instead of stepping along the triangles", async () => {
		// Flat ground, Grass to x 128 studs and Sand past it, a little rolling so triangles show.
		const grid = gridOf([0, 0, 0], [1, 0, 1], (x, y, z) => {
			const top = 10.5 + Math.sin(z / 5) * 0.6;
			if (y >= top) return { m: AIR, q: 0 };
			const f = Math.min(1, top - y);
			const q = f >= 1 ? 255 : Math.max(0, Math.round(f * 255) - 1);
			return { m: x + Math.sin(z / 3) * 1.5 < 32 ? material("Grass") : material("Sand"), q };
		});
		// Green grass, pale sand: MaterialColors' 23 colours by grid id.
		const colors = new Uint8Array(69);
		colors.set([70, 140, 50], material("Grass") * 3);
		colors.set([225, 205, 150], material("Sand") * 3);
		const looks = Uint32Array.from(terrainLooks(colors, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const blocks = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		// The same, each triangle in its first vertex's material alone: stepped.
		const hard = blocks.map((b) => {
			const blend = b.blend.slice();
			for (let v = 0; v < blend.length; v += 2)
				blend[v] = (blend[v] & 0xffffff) | (BLEND_ONE << BLEND_SHIFT);
			return { ...b, key: `${b.key}-hard`, blend };
		});
		const { place, lighting } = scene([]);
		const size: [number, number] = [960, 540];
		const camera: Camera = {
			eye: [128, 120, 168],
			at: [128, 42, 128],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const between = async (given: TerrainBlock[], name: string) => {
			const v = await viewOf(place, size, false);
			v.view.setTerrain(given);
			const frame = await v.drawn(lighting, camera);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			savePng(name, frame, ...size);
			// Each side's mean hue, red against green whatever the texture's light
			// and dark, well away from the border; then the pixels near it between.
			const hue = (i: number) =>
				(frame[i] - frame[i + 1]) / (frame[i] + frame[i + 1] + frame[i + 2] + 1);
			const mean = (x0: number, x1: number) => {
				let sum = 0;
				let n = 0;
				for (let y = 100; y < 440; y++)
					for (let x = Math.floor(x0 * 960); x < Math.floor(x1 * 960); x++) {
						sum += hue((y * 960 + x) * 4);
						n++;
					}
				return sum / n;
			};
			const left = mean(0.05, 0.2);
			const right = mean(0.8, 0.95);
			const apart = Math.abs(right - left);
			let unlike = 0;
			for (let y = 100; y < 440; y++)
				for (let x = 300; x < 660; x++) {
					const t = (hue((y * 960 + x) * 4) - left) / (right - left);
					if (t > 0.2 && t < 0.8) unlike++;
				}
			return { unlike, apart };
		};
		const soft = await between(blocks, "terrain-blend");
		const stepped = await between(hard, "terrain-blend-hard");
		expect(soft.apart).toBeGreaterThan(0.1);
		expect(soft.unlike).toBeGreaterThan(stepped.unlike * 1.5 + 200);
	}, 600_000);

	it("lays a steep face's texture from its own side where its smooth normals lean up", async () => {
		// A cliff facing +z, its normals leant nearly straight up, as the
		// voxels' gradient has them on a sharp spur: mapped from above, each
		// texel would run down the face as a streak.
		const grid = gridOf([0, 0, 0], [0, 0, 0], (_x, y, z) =>
			y < 26 && z < 12 ? { m: material("Ground"), q: 255 } : { m: AIR, q: 0 },
		);
		const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const blocks = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		for (const b of blocks)
			for (let v = 0; v < b.vertices.length; v += 6) b.vertices.set([0, 0.754], v + 3);
		const { place, lighting } = scene([]);
		const size: [number, number] = [640, 360];
		const v = await viewOf(place, size, true);
		v.view.setTerrain(blocks);
		const frame = await v.drawn(lighting, {
			eye: [64, 56, 86],
			at: [64, 56, 48],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		});
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		savePng("terrain-spur", frame, ...size);
		let down = 0;
		let across = 0;
		for (let y = 60; y < 300; y++)
			for (let x = 100; x < 540; x++) {
				const i = (y * size[0] + x) * 4;
				down += Math.abs(lum(frame, i) - lum(frame, i + size[0] * 4 * 4));
				across += Math.abs(lum(frame, i) - lum(frame, i + 4 * 4));
			}
		expect(across).toBeGreaterThan(0);
		expect(down / across).toBeGreaterThan(0.5);
	}, 600_000);

	it("draws wide hills in levels of detail, coarser away from the camera, without a hole", async () => {
		// 12 x 12 chunks of rolling hills, Grass with Sand in stripes, Rock under them.
		const grid = gridOf([0, 0, 0], [11, 1, 11], (x, y, z) => {
			const top = 28 + 14 * Math.sin(x / 37) * Math.cos(z / 29) + 6 * Math.sin(x / 9 + z / 13);
			if (y >= top) return { m: AIR, q: 0 };
			const f = Math.min(1, top - y);
			const q = f >= 1 ? 255 : Math.max(0, Math.round(f * 255) - 1);
			const skin = Math.floor((x + z) / 40) % 3 === 0 ? material("Sand") : material("Grass");
			return { m: y > top - 3 ? skin : material("Rock"), q };
		});
		const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const levels = mesher.levels.map(
			(l) =>
				new Map(
					[...l].map(([key, n]) => [
						key,
						{ key, level: n.level, at: n.at, chunks: n.chunks.length / 3 } as NodeInfo,
					]),
				),
		);
		const camera: Camera = {
			eye: [90, 230, 90],
			at: [900, 40, 900],
			near: 0.5,
			far: 8000,
			fovY: FOV_Y,
		};
		// Chosen as a tablet's loader chooses: meshed, then chosen again with what is known.
		const known = new Map<string, number>();
		const meshes = new Map<string, TerrainBlock | null>();
		let pick = chooseNodes(levels, camera.eye, 400_000, known, undefined, 128);
		for (let round = 0; round < 6; round++) {
			for (const n of pick.nodes)
				if (!meshes.has(n.key)) {
					const b = mesher.mesh(n.key);
					meshes.set(n.key, b);
					known.set(n.key, b?.triangles ?? 0);
				}
			pick = chooseNodes(levels, camera.eye, 400_000, known, undefined, 128);
		}
		const lod = pick.nodes.flatMap((n) => meshes.get(n.key) ?? []);
		const full = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		const tris = (bs: TerrainBlock[]) => bs.reduce((s, b) => s + b.triangles, 0);
		expect(new Set(lod.map((b) => b.level)).size).toBeGreaterThanOrEqual(3);
		expect(tris(lod)).toBeLessThan(400_000);
		expect(tris(lod)).toBeLessThan(tris(full) / 2);
		// Each level in its own colour, to see the bands.
		const palette = [0xff3a8f3a, 0xff2f6fd6, 0xffd6a32f, 0xffc0392b, 0xff8e44ad, 0xff16a085];
		const banded = pick.nodes.flatMap((n) => {
			const tinted = Uint32Array.from(looks, (k, i) =>
				i < 2
					? k
					: packTerrainLook({
							row: k & 63,
							color: [
								palette[n.level] & 255,
								(palette[n.level] >> 8) & 255,
								(palette[n.level] >> 16) & 255,
							],
						}),
			);
			const b = new TerrainMesher(grid, tinted).mesh(n.key);
			return b ? [b] : [];
		});
		const { place, lighting } = scene([]);
		const size: [number, number] = [1280, 720];
		// Untextured: a texture's fine light and dark would differ pixel by pixel between any two meshes.
		const frameOf = async (
			given: TerrainBlock[],
			name: string,
			mode: "lit" | "wireframe" = "lit",
		) => {
			const v = await viewOf(place, size, false);
			if (mode !== "lit")
				v.view.setRender({
					...DEFAULT_RENDER,
					mode,
					features: onThisDevice(qualityLevel(21).features),
				});
			v.view.setTerrain(given);
			const frame = await v.drawn(lighting, camera);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			savePng(name, frame, ...size);
			return frame;
		};
		const bare = await frameOf([], "terrain-lod-none");
		const whole = await frameOf(full, "terrain-lod-full");
		const shown = await frameOf(lod, "terrain-lod");
		await frameOf(banded, "terrain-lod-bands");
		await frameOf(lod, "terrain-lod-wireframe", "wireframe");
		// Ground wherever the full detail has ground, but along the far hills'
		// outlines, which coarser levels draw a little lower and the haze all
		// but hides: the sky through the ground, ground over and under it,
		// would be a hole.
		const ground = (f: Uint8Array, i: number) => Math.abs(lum(f, i) - lum(bare, i)) > 0.02;
		const [w, h] = size;
		let covered = 0;
		let holes = 0;
		const seen = shown.slice();
		for (let y = 4; y < h - 4; y++)
			for (let x = 0; x < w; x++) {
				const i = (y * w + x) * 4;
				if (!ground(whole, i)) continue;
				covered++;
				// Far off, in the haze, ground and sky come within a hair: outlines, not holes.
				if (Math.abs(lum(whole, i) - lum(bare, i)) < 0.08) continue;
				if (!ground(shown, i) && ground(shown, i - 4 * w * 4) && ground(shown, i + 4 * w * 4)) {
					holes++;
					seen.set([255, 255, 0, 255], i);
				}
			}
		savePng("terrain-lod-holes", seen, ...size);
		expect(covered).toBeGreaterThan(w * h * 0.3);
		expect(holes).toBeLessThan(covered * 0.0005);
		// Nor a skirt's shade through a crack: pixels much darker than the full detail's there.
		let dark = 0;
		const marked = shown.slice();
		for (let i = 0; i < shown.length; i += 4)
			if (ground(whole, i) && lum(shown, i) < lum(whole, i) * 0.6) {
				dark++;
				marked.set([255, 0, 255, 255], i);
			}
		savePng("terrain-lod-dark", marked, ...size);
		expect(dark).toBeLessThan(covered * 0.002);
	}, 900_000);

	it("keeps a point light from shining through a hill, in the light grid", async () => {
		// Ground 16 studs deep, a ridge along z from x 112 to 144 studs, 64 high.
		const grid = gridOf([0, 0, 0], [2, 0, 1], (x, y) => {
			const top = x >= 28 && x < 36 ? 16 : 4;
			return y < top ? { m: material("Rock"), q: 255 } : { m: AIR, q: 0 };
		});
		const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const blocks = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		const { place: plain, lighting } = scene([]);
		// A warm point light west of the ridge, 8 studs over the ground, Range 60.
		const light = new Array(LIGHT_STRIDE).fill(0);
		light.splice(0, 8, 96, 24, 128, 60, 4, 2.4, 1.2, 0);
		const place = { ...plain, lights: light };
		// Night: the light alone, and a little fill to see the ground by.
		const night: LightingParams = {
			...lighting,
			sunColour: [0, 0, 0],
			ambient: [0.02, 0.02, 0.02],
			indoor: [0.02, 0.02, 0.02],
			skyFill: 0,
		};
		const size: [number, number] = [960, 540];
		// From the east, near the ridge's far face: the finest cascade, the one
		// that reads what is filled, round the camera, the face within it.
		const camera: Camera = {
			eye: [176, 56, 128],
			at: [140, 30, 128],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const frameOf = async (blocked: boolean, name: string) => {
			const v = await viewOf(place, size, false);
			v.view.setLightGrid(4);
			v.view.setTerrain(blocks);
			const cells: TerrainFill = new TerrainFill(
				(chunks) => {
					const fills: ChunkFill[] = [];
					for (let i = 0; i < chunks.length; i += 3)
						fills.push(mesher.fill(chunks[i], chunks[i + 1], chunks[i + 2]));
					queueMicrotask(() => cells.put(chunks, fills));
				},
				() => v.view.terrainFillChanged(),
			);
			if (blocked) v.view.setTerrainFill(cells);
			const frame = await v.drawn(night, camera);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			savePng(name, frame, ...size);
			return frame;
		};
		const through = await frameOf(false, "terrain-light-through");
		const blocked = await frameOf(true, "terrain-light-blocked");
		// The ground east of the ridge, under the camera: lit through the hill, then not.
		const region = [0.2, 0.62, 0.8, 0.98];
		const lit = luminance(through, ...size, region);
		const dark = luminance(blocked, ...size, region);
		expect(lit).toBeGreaterThan(dark * 1.5);
		expect(lit - dark).toBeGreaterThan(0.03);
	}, 600_000);

	it("gives CrackedLava ground a halo at night from Level 22, as a CrackedLava part's, and none under it", async () => {
		// Flat Rock, a band of CrackedLava across it from z 160 studs on, seen low from before it.
		const grid = gridOf([0, 0, 0], [1, 0, 1], (_, y, z) =>
			y < 8 ? { m: material(z >= 40 ? "CrackedLava" : "Rock"), q: 255 } : { m: AIR, q: 0 },
		);
		const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const blocks = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		const { place, lighting } = scene([]);
		const night: LightingParams = {
			...lighting,
			sunColour: [0, 0, 0],
			ambient: [0.02, 0.02, 0.02],
			indoor: [0.02, 0.02, 0.02],
			skyFill: 0,
		};
		const size: [number, number] = [960, 540];
		const camera: Camera = {
			eye: [128, 60, 60],
			at: [128, 34, 170],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const frames: Uint8Array[] = [];
		for (const level of [21, 22]) {
			const v = await viewOf(place, size, false, level);
			v.view.setTerrain(blocks);
			frames.push(await v.drawn(night, camera));
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			savePng(`terrain-lava-level${level}`, frames[frames.length - 1], ...size);
		}
		const [plain, halo] = frames;
		// How much brighter each row is: the Rock just before the band is lit by its halo, the Rock at the camera's feet is not.
		const more = Array.from({ length: 27 }, (_, k) => {
			const rect = [0.3, k / 27, 0.7, (k + 1) / 27];
			return luminance(halo, ...size, rect) - luminance(plain, ...size, rect);
		});
		expect(Math.max(...more)).toBeGreaterThan(0.02);
		expect(Math.abs(more[26])).toBeLessThan(0.004);
	}, 600_000);
});
