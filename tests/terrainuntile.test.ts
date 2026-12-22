/**
 * Terrain's textures varied so their copies do not repeat in rows
 * (terrainUntile.ts), drawn on Dawn: a flat field of Grass and one of Rock
 * seen from straight above, where a copy of the texture spans as many pixels
 * everywhere, plain and varied. The varied field keeps the plain one's mean
 * luminance, chroma and spread of light and dark, and its likeness to itself
 * one copy across falls. Below UNTILE_LEVEL (UNTILE_TOUCH_LEVEL on a touch
 * screen) the shaders carry none of it.
 * Without an adapter the drawing tests are skipped.
 *
 * TERRAIN_CAPTURES names a folder to write each frame into as a PNG, to look at.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { AIR, TERRAIN_MATERIALS, VOXEL_STUDS } from "../src/core/rbx/terrain.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	UNTILE_LEVEL,
	UNTILE_TOUCH_LEVEL,
	untileAtLevel,
	untiledPattern,
} from "../src/extensions/placeEditor/app/viewport/terrainUntile.js";
import { TEXTURE_SIZE } from "../src/extensions/placeEditor/app/viewport/textures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import { mainSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import {
	MATERIAL_PATTERN,
	MATERIAL_TEXTURES,
	MATERIALS,
} from "../src/extensions/placeEditor/core/materials.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { dawnGpu } from "./dawnGpu.js";
import { gridOf } from "./terrainGrids.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const CAPTURES = process.env.TERRAIN_CAPTURES;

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

/**
 * A grey detail map of our own that repeats plainly: a dark blotch and a
 * light one in each copy, fine ripples over them, averaging middle grey as
 * every map does (materials.ts). Each mip the one above averaged four
 * pixels to one, as the browser's are: Dawn reads no image files.
 */
function blotchLevels(seed: number): ImageBitmap[] {
	const levels: ImageBitmap[] = [];
	let size = TEXTURE_SIZE;
	let grey = new Float32Array(size * size);
	const blob = (x: number, y: number, cx: number, cy: number, r: number) => {
		const dx = Math.abs(x - cx);
		const dy = Math.abs(y - cy);
		const d = Math.min(dx, 1 - dx) ** 2 + Math.min(dy, 1 - dy) ** 2;
		return Math.exp(-d / (r * r));
	};
	let sum = 0;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const u = x / size;
			const v = y / size;
			const g =
				-22 * blob(u, v, 0.3, 0.25, 0.16) +
				18 * blob(u, v, 0.72, 0.7, 0.14) +
				5 * Math.sin(6.283 * (7 * u + 5 * v) + seed) +
				4 * Math.sin(6.283 * (19 * u - 13 * v) + seed * 2);
			grey[y * size + x] = g;
			sum += g;
		}
	const mean = sum / (size * size);
	for (let i = 0; i < grey.length; i++) grey[i] = 128 + grey[i] - mean;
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

/** Mean luminance, chroma and luminance's spread, 0 to 1, of a rectangle (fractions of the frame). */
function measure(rgba: Uint8Array, w: number, h: number, rect: number[]) {
	let n = 0;
	let lum = 0;
	let lum2 = 0;
	let chroma = 0;
	const rgb = [0, 0, 0];
	for (let y = Math.floor(rect[1] * h); y < Math.floor(rect[3] * h); y++)
		for (let x = Math.floor(rect[0] * w); x < Math.floor(rect[2] * w); x++) {
			const i = (y * w + x) * 4;
			const [r, g, b] = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
			const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
			lum += l;
			lum2 += l * l;
			chroma += Math.max(r, g, b) - Math.min(r, g, b);
			rgb[0] += r;
			rgb[1] += g;
			rgb[2] += b;
			n++;
		}
	const mean = lum / n;
	return {
		lum: mean,
		chroma: chroma / n,
		spread: Math.sqrt(Math.max(lum2 / n - mean * mean, 0)),
		rgb: rgb.map((c) => c / n),
	};
}

/**
 * How like itself a rectangle's luminance is `period` pixels across and down,
 * -1 to 1: the strongest within a pixel either way of it, as a copy's span
 * need not be a whole number of pixels.
 */
function likeness(rgba: Uint8Array, w: number, h: number, rect: number[], period: number) {
	const x0 = Math.floor(rect[0] * w);
	const x1 = Math.floor(rect[2] * w);
	const y0 = Math.floor(rect[1] * h);
	const y1 = Math.floor(rect[3] * h);
	const lum = (x: number, y: number) => {
		const i = (y * w + x) * 4;
		return 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
	};
	const at = (sx: number, sy: number) => {
		let a = 0;
		let b = 0;
		let ab = 0;
		let aa = 0;
		let bb = 0;
		let n = 0;
		for (let y = y0; y < y1 - sy; y++)
			for (let x = x0; x < x1 - sx; x++) {
				const p = lum(x, y);
				const q = lum(x + sx, y + sy);
				a += p;
				b += q;
				ab += p * q;
				aa += p * p;
				bb += q * q;
				n++;
			}
		const cov = ab / n - (a / n) * (b / n);
		return cov / Math.sqrt(Math.max((aa / n - (a / n) ** 2) * (bb / n - (b / n) ** 2), 1e-9));
	};
	let best = -1;
	for (let s = Math.floor(period) - 1; s <= Math.ceil(period) + 1; s++)
		best = Math.max(best, (at(s, 0) + at(0, s)) / 2);
	return best;
}

describe("terrain's textures varied", () => {
	it("from UNTILE_LEVEL, on a touch screen from UNTILE_TOUCH_LEVEL, and only natural materials", () => {
		expect(untileAtLevel(UNTILE_LEVEL - 1, false)).toBe(false);
		expect(untileAtLevel(UNTILE_LEVEL, false)).toBe(true);
		expect(untileAtLevel(UNTILE_TOUCH_LEVEL - 1, true)).toBe(false);
		expect(untileAtLevel(UNTILE_TOUCH_LEVEL, true)).toBe(true);
		expect(UNTILE_TOUCH_LEVEL).toBeGreaterThan(UNTILE_LEVEL);
		expect(viewQuality(qualityLevel(UNTILE_LEVEL - 1)).terrainUntile).toBe(false);
		expect(viewQuality(qualityLevel(25)).terrainUntile).toBe(true);
		const varied = (name: string) =>
			untiledPattern(MATERIAL_PATTERN[MATERIALS.find((m) => m.name === name)!.pattern]);
		for (const name of ["Grass", "LeafyGrass", "Rock", "Sand", "Ground", "Slate", "Snow", "Mud"])
			expect(varied(name)).toBe(true);
		for (const name of ["Brick", "Cobblestone", "Pavement", "WoodPlanks", "CrackedLava"])
			expect(varied(name)).toBe(false);
	});

	it("is WebGL2's terrain program's own with UNTILE, two lookups a side", () => {
		const plain = mainSources(0x7fffffff, true).fs;
		const varied = mainSources(0x7fffffff, true, false, false, true).fs;
		expect(mainSources(0x7fffffff, false, false, false, true).fs).not.toContain("#define UNTILE");
		expect(plain).not.toContain("#define UNTILE");
		expect(varied).toContain("#define UNTILE");
		// sideLook's two, the second under the define; terrainLook calls it from its three sides.
		expect(varied.split("textureGrad(looks").length - 1).toBe(2);
		expect(varied.split("sideLook(").length - 1).toBe(4);
	});
});

describe.skipIf(!found)("terrain's textures varied, on Dawn", () => {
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

	/** M103's lighting over no parts at all. */
	function emptyPlace(): { place: PlaceScene; lighting: ReturnType<typeof readLighting> } {
		const doc = readRbx(new Uint8Array(readFileSync(M103)));
		const { order } = outlinePlace(doc);
		const index = new Map(order.map((inst, i) => [inst, i]));
		const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const built = buildPlaceScene(workspace, (i) => index.get(i));
		const empty = Object.fromEntries(
			Object.keys(built.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as typeof built.kinds;
		return {
			place: {
				...built,
				kinds: empty,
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

	const material = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);
	/** The ground's top, in voxels, and where Grass gives way to Rock. */
	const TOP = 10.5;
	const ROCK_FROM = 96;

	it("keeps the mean colour and spread and drops the repeat, Grass and Rock", async () => {
		const grid = gridOf([0, 0, 0], [5, 0, 3], (x, y) => {
			if (y >= TOP) return { m: AIR, q: 0 };
			const f = Math.min(1, TOP - y);
			const q = f >= 1 ? 255 : Math.max(0, Math.round(f * 255) - 1);
			return { m: x < ROCK_FROM ? material("Grass") : material("Rock"), q };
		});
		const looks = Uint32Array.from(terrainLooks(null, null), packTerrainLook);
		const mesher = new TerrainMesher(grid, looks);
		const blocks = [...mesher.levels[0].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		const { place, lighting } = emptyPlace();
		const size: [number, number] = [960, 540];
		const [w, h] = size;
		const fovY = (40 * Math.PI) / 180;
		const height = 110;
		const ground = TOP * VOXEL_STUDS;
		// A copy's span in pixels, straight down on the flat ground: as wide everywhere.
		const pxPerStud = h / 2 / Math.tan(fovY / 2) / height;
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const frame = async (untile: boolean, x: number) => {
			const view: WebGpuView = new WebGpuView("off");
			const stand = standInCanvas(w, h);
			await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
			view.resize(w, h);
			view.setQuality({ ...viewQuality(q, 1), terrainUntile: untile });
			view.setRender({ ...DEFAULT_RENDER, features: onThisDevice(q.features) });
			view.setScene(place);
			const queue = (view as unknown as { device: GPUDevice }).device.queue;
			(queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
				from: { source: { width: number; data: Uint8Array } },
				to: Parameters<GPUQueue["writeTexture"]>[0],
				s: [number, number],
			) => queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, s);
			const layers = MATERIAL_TEXTURES.map((_, i) => i);
			view.setLookLayers?.(layers);
			for (const layer of layers) view.setLook(layer, blotchLevels(layer));
			view.setTerrain(blocks);
			view.setLighting(lighting);
			// Straight down, a hair off so the camera's up is still up.
			const camera: Camera = {
				eye: [x, ground + height, 256 + 0.01],
				at: [x, ground, 256],
				near: 0.5,
				far: 5000,
				fovY,
			};
			const inner = view as unknown as { building: Set<string> };
			const draw = async () => {
				view.draw(camera);
				await view.settled();
			};
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await draw();
			await view.pipelinesReady();
			for (let i = 0; i < 20; i++) await draw();
			expect(view.gpuErrors()).toEqual([]);
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			const rgba = await pixels(shown);
			view.destroy();
			return rgba;
		};
		const rect = [0.15, 0.1, 0.85, 0.9];
		for (const [name, x] of [
			["Grass", (ROCK_FROM * VOXEL_STUDS) / 2],
			["Rock", ROCK_FROM * VOXEL_STUDS + 192],
		] as const) {
			const studs = MATERIAL_TEXTURES.find((t) => t.material === name)!.studs;
			const period = studs * pxPerStud;
			const plain = await frame(false, x);
			const varied = await frame(true, x);
			savePng(`untile-${name}-plain`, plain, w, h);
			savePng(`untile-${name}-varied`, varied, w, h);
			const a = measure(plain, w, h, rect);
			const b = measure(varied, w, h, rect);
			// Like itself one to four copies across: within a patch a copy still
			// repeats once or twice, but the rows running on across the field are gone.
			const repeat = (f: Uint8Array) =>
				[1, 2, 3, 4].reduce((s, k) => s + likeness(f, w, h, rect, period * k), 0) / 4;
			const repeatA = repeat(plain);
			const repeatB = repeat(varied);
			if (CAPTURES)
				writeFileSync(
					path.join(CAPTURES, `untile-${name}.json`),
					JSON.stringify({
						period,
						plain: { ...a, repeat: repeatA },
						varied: { ...b, repeat: repeatB },
					}),
				);
			// The colour fitted to Studio held: mean luminance and chroma within 1%.
			expect(Math.abs(b.lum - a.lum) / a.lum).toBeLessThan(0.01);
			expect(Math.abs(b.chroma - a.chroma) / a.chroma).toBeLessThan(0.01);
			// Not washed out: the spread of light and dark within a tenth.
			expect(Math.abs(b.spread - a.spread) / a.spread).toBeLessThan(0.1);
			// The repeat, plain from straight above, mostly gone. Rock's bumps
			// shade it unevenly, so its own repeat is the weaker.
			expect(repeatA).toBeGreaterThan(0.5);
			expect(repeatB).toBeLessThan(repeatA * 0.5);
		}
	}, 600_000);
});
