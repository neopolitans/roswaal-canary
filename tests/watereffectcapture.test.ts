/**
 * A WaterEffect's styles drawn on Dawn (waterStyle.ts, waterFoam.ts,
 * waterStyleGpu.ts): watercapture.test.ts's lake with a pier standing in
 * it, and the public fixture's valleys filled with water. No WaterEffect and
 * WaterStyle Realistic draw the very frame the water drew before; each style
 * draws its own look, its foam round the pier's posts; Sketched and Painted
 * take a SketchbookEffect's paper; the styles' foam moves with the waves'
 * clock and stands still with WaveStyle Still; and each style's cost against
 * Realistic's at 1080p and at an iPad Pro's 2732 x 2048. Without an adapter
 * the tests are skipped.
 *
 * WATER_CAPTURES names a folder to write each frame into as a PNG, and the
 * costs and frame hashes into costs.json and hashes.json.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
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
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneKind,
} from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	type TerrainBlock,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import {
	WATER_DEFAULT,
	type WaterBlock,
	WaterMesher,
} from "../src/extensions/placeEditor/core/terrainWater.js";
import type {
	WaterEffectSettings,
	WaterStyle,
} from "../src/extensions/placeEditor/core/waterEffect.js";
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

/** M103's lighting, and a scene of `parts`: each [kind, size, position, colour, material]. */
function scene(parts: [SceneKind, number[], number[], number, string][]): {
	place: PlaceScene;
	lighting: LightingParams;
} {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const built = buildPlaceScene(workspace, (i) => index.get(i));
	const template = built.kinds.block.data.slice(0, SCENE_STRIDE);
	const empty = Object.fromEntries(
		Object.keys(built.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof built.kinds;
	const kinds = { ...empty };
	for (const kind of SCENE_KINDS) {
		const mine = parts.filter((p) => p[0] === kind);
		if (mine.length === 0) continue;
		const data = new Float32Array(mine.length * SCENE_STRIDE);
		mine.forEach(([, size, at, colour, material], k) => {
			const part = template.slice();
			const words = new Uint32Array(part.buffer);
			words[12] = colour >>> 0;
			words[13] = 9000 + k;
			words[14] = MATERIALS.findIndex((m) => m.name === material);
			part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
			part.set(at, 9);
			data.set(part, k * SCENE_STRIDE);
		});
		kinds[kind] = { data, count: mine.length };
	}
	return {
		place: {
			...built,
			kinds,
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

/** The fixture's water level, studs. */
const FIXTURE_LEVEL = 40;
/** M103's lighting with Roswaal objects of `classes` in its Lighting, each at its defaults. */
function lightingWithOwn(classes: string[]): LightingParams {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	const utf8 = new TextEncoder();
	for (const className of classes) {
		const bytes = utf8.encode(className);
		const name = new Uint8Array(4 + bytes.length);
		new DataView(name.buffer).setUint32(0, bytes.length, true);
		name.set(bytes, 4);
		lighting.children.push({
			className: "Folder",
			name: className,
			parent: lighting,
			children: [],
			service: false,
			props: new Map<string, Prop>([
				["Tags", { type: "String", value: encodeTags([ROSWAAL_TAG]) }],
				[
					"AttributesSerialize",
					{
						type: "String",
						value: encodeAttributes([{ name: ROSWAAL_CLASS_ATTRIBUTE, type: 0x02, value: name }]),
					},
				],
			]),
		});
	}
	return readLighting(doc);
}

/** A WaterEffect's settings at its defaults, in `style`, `over` them. */
function effect(style: WaterStyle, over: Partial<WaterEffectSettings> = {}): WaterEffectSettings {
	return {
		style,
		bands: 3,
		outline: 0.5,
		foamColor: [1, 1, 1],
		foamWidth: 1.5,
		still: false,
		waveSpeed: 1,
		...over,
	};
}

const STYLES: WaterStyle[] = ["Anime", "Cartoon", "Sketched", "Painted"];
const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);
const notes: Record<string, unknown> = {};
function note(file: string, key: string, value: unknown): void {
	notes[file] = { ...(notes[file] as object), [key]: value };
	if (!CAPTURES) return;
	mkdirSync(CAPTURES, { recursive: true });
	writeFileSync(path.join(CAPTURES, file), JSON.stringify(notes[file], null, "\t"));
}

const GREY = 0xff8a8a8a;
const WOOD = 0xff4a6a8c;
const RED = 0xff3030d0;
/**
 * A pier from the beach out over the lake (its deck clear of the water),
 * its posts standing in it, a cylinder's piling and a ball's buoy.
 */
const PIER: [SceneKind, number[], number[], number, string][] = [
	["block", [80, 1, 8], [60, 67, 128], WOOD, "WoodPlanks"],
	...[50, 70, 90].flatMap((x): [SceneKind, number[], number[], number, string][] => [
		["block", [1.5, 14, 1.5], [x, 60, 124.5], WOOD, "Wood"],
		["block", [1.5, 14, 1.5], [x, 60, 131.5], WOOD, "Wood"],
	]),
	["cylinder", [12, 3, 3], [120, 62, 150], GREY, "Concrete"],
	["ball", [5, 5, 5], [130, 64, 104], RED, "SmoothPlastic"],
];

describe.skipIf(!found)("WaterEffect on Dawn", () => {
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

	/** Over the lake from its deep side, toward the beach and the pier. */
	const CAMERA: Camera = {
		eye: [128, 80, 170],
		at: [66, 61, 126],
		near: 0.5,
		far: 5000,
		fovY: FOV_Y,
	};
	async function viewOf(place: PlaceScene, size: [number, number], textured = true) {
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
		const inner = view as unknown as {
			building: Set<string>;
			waterStyled: { building: boolean } | null;
		};
		const settle = async (camera: Camera) => {
			view.draw(camera);
			await view.settled();
		};
		return {
			view,
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams, camera = CAMERA): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (
					let i = 0;
					i < 300 && (i < 2 || inner.building.size > 0 || inner.waterStyled?.building);
					i++
				)
					await settle(camera);
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await settle(camera);
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
			/**
			 * The scene pass's GPU time, ms, from its timestamps: the mean of
			 * 200 frames, the camera nudged each so none is kept from the last.
			 */
			async cost(camera = CAMERA): Promise<number> {
				const nudge = { ...camera, eye: [camera.eye[0] + 0.01, camera.eye[1], camera.eye[2]] };
				const times: number[] = [];
				for (let k = 0; k < 220; k++) {
					view.draw(k % 2 ? camera : nudge, false);
					await view.settled();
					await new Promise((done) => setTimeout(done, 2));
					const gpu = view.stats().gpu;
					if (k > 20 && gpu) times.push(gpu.scene);
				}
				// The mean, not the median: the stamps come in steps of 65.5 us here.
				return times.reduce((sum, t) => sum + t, 0) / Math.max(times.length, 1);
			},
		};
	}

	const lake = meshed(lakeGrid());
	/** The water round the posts, and open water past them. */
	const POSTS = [0.3, 0.45, 0.62, 0.75];
	/** The posts' feet. */
	const PIER_FOOT = [0.4, 0.42, 0.68, 0.58];

	it("draws no WaterEffect and WaterStyle Realistic as the water drew before", async () => {
		const { place, lighting } = scene(PIER);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.water.clock = 7;
		v.view.setWater(lake.water);
		const none = await v.drawn(lighting);
		const realistic = await v.drawn({ ...lighting, water: effect("Realistic") });
		savePng("pier-none", none, ...size);
		expect(v.view.gpuErrors()).toEqual([]);
		expect(Buffer.from(realistic).equals(Buffer.from(none))).toBe(true);
		// Realistic's waves as WaveStyle says: Still stands, WaveSpeed 2 at 7 s is the default at 14 s.
		const still = await v.drawn({ ...lighting, water: effect("Realistic", { still: true }) });
		expect(Buffer.from(still).equals(Buffer.from(none))).toBe(false);
		const twice = await v.drawn({ ...lighting, water: effect("Realistic", { waveSpeed: 2 }) });
		v.view.water.clock = 14;
		const later = await v.drawn(lighting);
		expect(differ(twice, later, ...size)).toBeLessThan(0.002);
		v.view.destroy();
	}, 600_000);

	it("draws each style on the lake, with foam round the pier's posts", async () => {
		const { place, lighting } = scene(PIER);
		const size: [number, number] = [1280, 720];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.water.clock = 7;
		v.view.setWater(lake.water);
		const none = await v.drawn(lighting);
		savePng("pier-realistic", none, ...size);
		const frames: Record<string, Uint8Array> = {};
		for (const style of STYLES) {
			frames[style] = await v.drawn({ ...lighting, water: effect(style) });
			savePng(`pier-${style.toLowerCase()}`, frames[style], ...size);
			expect(v.view.gpuErrors()).toEqual([]);
			// Its own look: unlike the water drawn before, and unlike the other styles.
			expect(differ(frames[style], none, ...size, POSTS)).toBeGreaterThan(0.02);
		}
		for (const a of STYLES)
			for (const b of STYLES)
				if (a < b) expect(differ(frames[a], frames[b], ...size, POSTS)).toBeGreaterThan(0.01);
		// The foam: Anime with none and with it, round the posts.
		const bare = await v.drawn({ ...lighting, water: effect("Anime", { foamWidth: 0 }) });
		const wide = await v.drawn({ ...lighting, water: effect("Anime", { foamWidth: 4 }) });
		savePng("pier-anime-foam0", bare, ...size);
		savePng("pier-anime-foam4", wide, ...size);
		const foamed = {
			wide: luminance(wide, ...size, PIER_FOOT),
			bare: luminance(bare, ...size, PIER_FOOT),
		};
		note("foam.json", "posts", { ...foamed, differ: differ(wide, bare, ...size, PIER_FOOT) });
		expect(foamed.wide).toBeGreaterThan(foamed.bare);
		expect(differ(wide, bare, ...size, PIER_FOOT)).toBeGreaterThan(0.003);
		// Colours of its own: a red shallow and deep turn the water red.
		const red = await v.drawn({
			...lighting,
			water: effect("Cartoon", { colors: { shallow: [0.9, 0.2, 0.2], deep: [0.5, 0.05, 0.05] } }),
		});
		savePng("pier-cartoon-red", red, ...size);
		const c = meanColour(red, ...size, [0.55, 0.75, 0.9, 0.95]);
		expect(c[0]).toBeGreaterThan(c[2] * 1.5);
		v.view.destroy();
	}, 900_000);

	it("keeps the bands where the lake's depth puts them, however level the eye looks", async () => {
		const { place, lighting } = scene([]);
		const size: [number, number] = [640, 360];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.water.clock = 7;
		v.view.setWater(lake.water);
		// One point of deep water in the frame's middle, from over it and from low
		// across it: the deepest band both times (the lens and the air shift it a little).
		const at = [170, 64, 128];
		const over: Camera = { ...CAMERA, eye: [171, 124, 128], at };
		const low: Camera = { ...CAMERA, eye: [124, 84, 90], at };
		const middle = [0.47, 0.47, 0.53, 0.53];
		for (const style of ["Anime", "Cartoon"] as const) {
			const water = effect(style, { foamWidth: 0, outline: 0, still: true });
			const lit = { ...lighting, water };
			const a = meanColour(await v.drawn(lit, over), ...size, middle);
			const b = meanColour(await v.drawn(lit, low), ...size, middle);
			for (let k = 0; k < 3; k++) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.06);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 600_000);

	it("draws Sketched and Painted on a SketchbookEffect's paper", async () => {
		const { place, lighting } = scene(PIER);
		const size: [number, number] = [1280, 720];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.water.clock = 7;
		v.view.setWater(lake.water);
		const pink: SketchbookEffectSettings = { ...SKETCH, paperTone: [1, 0.82, 0.86] };
		for (const style of ["Sketched", "Painted"] as const) {
			const off = await v.drawn({ ...lighting, water: effect(style) });
			const page = await v.drawn({
				...lighting,
				water: effect(style),
				post: { ...lighting.post, sketchbook: SKETCH },
			});
			const pinkPage = await v.drawn({
				...lighting,
				water: effect(style),
				post: { ...lighting.post, sketchbook: pink },
			});
			const realisticPage = await v.drawn({
				...lighting,
				post: { ...lighting.post, sketchbook: SKETCH },
			});
			savePng(`pier-${style.toLowerCase()}-sketchbook-off`, off, ...size);
			savePng(`pier-${style.toLowerCase()}-sketchbook`, page, ...size);
			savePng(`pier-${style.toLowerCase()}-sketchbook-pink`, pinkPage, ...size);
			if (style === "Sketched") savePng("pier-realistic-sketchbook", realisticPage, ...size);
			expect(v.view.gpuErrors()).toEqual([]);
			expect(differ(page, realisticPage, ...size, POSTS)).toBeGreaterThan(0.01);
			// The page's paper in the water: pinker on the pink page.
			const a = meanColour(page, ...size, POSTS);
			const b = meanColour(pinkPage, ...size, POSTS);
			expect(b[0] - b[1]).toBeGreaterThan(a[0] - a[1]);
		}
		v.view.destroy();
	}, 900_000);

	it("is drawn under a WeatherEffect's rain and a MistEffect", async () => {
		const { place } = scene(PIER);
		const size: [number, number] = [1280, 720];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.water.clock = 7;
		v.view.setWater(lake.water);
		const both = lightingWithOwn(["WeatherEffect", "MistEffect"]);
		expect(both.weather).toBeDefined();
		expect(both.mist).toBeDefined();
		for (const style of ["Anime", "Painted"] as const) {
			const plain = await v.drawn({
				...both,
				weather: undefined,
				mist: undefined,
				water: effect(style),
			});
			const wet = await v.drawn({ ...both, water: effect(style) });
			savePng(`pier-${style.toLowerCase()}-rain-mist`, wet, ...size);
			expect(v.view.gpuErrors()).toEqual([]);
			// The rain's streaks over the water, and the mist in the distance.
			expect(differ(wet, plain, ...size)).toBeGreaterThan(0.002);
		}
		v.view.destroy();
	}, 600_000);

	it("moves its foam with the waves' clock, smoothly, and holds it with WaveStyle Still", async () => {
		const { place, lighting } = scene(PIER);
		const size: [number, number] = [960, 540];
		const v = await viewOf(place, size);
		v.view.setTerrain(lake.blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.setWater(lake.water);
		for (const style of STYLES) {
			const lit = { ...lighting, water: effect(style) };
			const at = async (t: number, l = lit) => {
				v.view.water.clock = t;
				return v.drawn(l);
			};
			const f0 = await at(10);
			const f1 = await at(10 + 1 / 30);
			const f2 = await at(12);
			if (style === "Anime") {
				savePng("motion-anime-t10", f0, ...size);
				savePng("motion-anime-t12", f2, ...size);
			}
			const step = differ(f0, f1, ...size, POSTS);
			const span = differ(f0, f2, ...size, POSTS);
			note("motion.json", style, { step, span });
			expect(step).toBeGreaterThan(0);
			expect(step).toBeLessThan(span * 0.6);
			const still = { ...lighting, water: effect(style, { still: true }) };
			const s0 = await at(10, still);
			const s1 = await at(50, still);
			expect(Buffer.from(s0).equals(Buffer.from(s1))).toBe(true);
			expect(v.view.animates()).toBe(false);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 900_000);

	it("draws the fixture's water in each style, its cost against Realistic's, at 1080p and 2732 x 2048", async () => {
		const { place, lighting } = scene(PIER);
		/** Down over the lake, the frame all water but its top: the most a style can cost. */
		const OVER: Camera = {
			eye: [170, 90, 128],
			at: [110, 64, 128],
			near: 0.5,
			far: 5000,
			fovY: FOV_Y,
		};
		const fixture = fixtureWithWater(FIXTURE_LEVEL);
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
			const v = await viewOf(place, size);
			v.view.setTerrain(fixture.blocks);
			v.view.setWaterLook(WATER_DEFAULT);
			v.view.water.clock = 5;
			v.view.setWater(fixture.water);
			const none = await v.drawn(lighting, camera);
			note("hashes.json", `fixture-none-${w}x${h}`, hash(none));
			const costs: Record<string, number> = {};
			// Each measured twice, apart, and the less taken: the GPU is shared.
			const twice = async (at: Camera) => Math.min(await v.cost(at), await v.cost(at));
			costs.Realistic = await twice(camera);
			for (const style of STYLES) {
				const lit = { ...lighting, water: effect(style) };
				const frame = await v.drawn(lit, camera);
				savePng(`fixture-${style.toLowerCase()}-${w}x${h}`, frame, w, h);
				expect(v.view.gpuErrors()).toEqual([]);
				costs[style] = await twice(camera);
			}
			v.view.setLighting(lighting);
			costs.RealisticAgain = await twice(camera);
			const field = v.view.water.foam.current;
			note("costs.json", `fixture-${w}x${h}`, { ...costs, fieldMs: field?.took });
			// Over the lake, all water.
			v.view.setTerrain(lake.blocks);
			v.view.setWater(lake.water);
			const over: Record<string, number> = {};
			await v.drawn(lighting, OVER);
			over.Realistic = await twice(OVER);
			for (const style of STYLES) {
				const frame = await v.drawn({ ...lighting, water: effect(style) }, OVER);
				savePng(`over-${style.toLowerCase()}-${w}x${h}`, frame, w, h);
				over[style] = await twice(OVER);
			}
			v.view.setLighting(lighting);
			over.RealisticAgain = await twice(OVER);
			note("costs.json", `lake-${w}x${h}`, over);
			v.view.destroy();
		}
	}, 1_800_000);
});
