/**
 * SSREffect drawn on Dawn (ssr.ts, webgpu.ts's ssrSees): a floor under a
 * Neon block, seen so that the block's mirror image lies on the floor in
 * view. With an SSREffect the floor shows the block there, by the floor's
 * Reflectance or by the effect's weight for its material alone; without
 * one, with Roswaal's own objects off, or at a level that draws none, the
 * frame is the very frame drawn before there was such an effect. What
 * changes is said by the luminance of the floor where the image lies.
 * Without an adapter the tests are skipped.
 *
 * SSR_CAPTURES names a folder to write each frame into as a PNG, to look at.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SsrSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	faceImages,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 480;
const HEIGHT = 320;
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.SSR_CAPTURES;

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
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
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

/** A frame as a PNG, where SSR_CAPTURES names a folder. */
function savePng(name: string, rgba: Uint8Array): void {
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
	head.writeUInt32BE(WIDTH, 0);
	head.writeUInt32BE(HEIGHT, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
	for (let y = 0; y < HEIGHT; y++)
		raw.set(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), y * (WIDTH * 4 + 1) + 1);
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

/** The Neon block: 4 studs a side, its underside 2 studs over the floor's top at y 0. */
const BLOCK = { size: [4, 4, 4], at: [0, 4, -14] };
const CAMERA: Camera = { eye: [0, 7, 6], at: [0, 0, -12], near: 0.5, far: 5000, fovY: FOV_Y };

/** The floor's Texture, where it has one: the asset its image is given the view as. */
const TILES = "78";

/**
 * A Texture's image: a checker of dark tiles and tiles seen through, so the
 * floor under it shows between tiles that hide it.
 */
function tiles(): ImageBitmap {
	const n = 64;
	const data = new Uint8Array(n * n * 4);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++)
			data.set(((x >> 4) + (y >> 4)) & 1 ? [40, 44, 52, 255] : [0, 0, 0, 0], (y * n + x) * 4);
	return { width: n, height: n, data } as unknown as ImageBitmap;
}

/**
 * A dark floor, the Neon block over it and a grey wall behind, lit as M103
 * is. `floor`: the floor's material, and its Reflectance from 0 to 1.
 * `textured`: the floor alone under the sky, a Texture of `tiles` on its top.
 */
function place(
	floor: { material: string; reflectance: number },
	textured = false,
): {
	place: PlaceScene;
	lighting: LightingParams;
} {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const row = (name: string) => MATERIALS.findIndex((m) => m.name === name);
	// A part's look: its material's row, and its Reflectance in the byte above.
	const floorLook = row(floor.material) | (Math.round(floor.reflectance * 255) << 8);
	const blocks: [number[], number[], number, number, number][] = [
		[[200, 2, 200], [0, -1, 0], 7001, floorLook, 0xff181818],
		[BLOCK.size, BLOCK.at, 7002, row("Neon"), 0xff00ffff],
		[[60, 30, 2], [0, 15, -40], 7003, row("SmoothPlastic"), 0xff606060],
	];
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach(([size, at, id, look, colour], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = look;
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const texture = {
		className: "Texture",
		children: [],
		props: new Map<string, { value: unknown }>([
			["Texture", { value: `rbxassetid://${TILES}` }],
			// The top face.
			["Face", { value: 1 }],
			["StudsPerTileU", { value: 8 }],
			["StudsPerTileV", { value: 8 }],
		]),
	} as unknown as RbxInstance;
	const [size, at, id] = blocks[0];
	const images = textured
		? faceImages(
				{ children: [texture] } as unknown as RbxInstance,
				id,
				[1, 0, 0, 0, 1, 0, 0, 0, 1],
				at,
				size,
			).map((q) => ({ ...q, layer: "solid" as const }))
		: [];
	return {
		place: {
			...scene,
			kinds: {
				...empty,
				block: textured
					? { data: data.slice(0, SCENE_STRIDE), count: 1 }
					: { data, count: blocks.length },
			},
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images,
			meshes: [],
			highlights: undefined,
		},
		lighting: readLighting(doc),
	};
}

/**
 * Where the block's mirror image in the floor lies on the screen: the
 * rectangle its eight corners, mirrored in y 0, project into, drawn in by a
 * quarter on every side so every pixel of it is the image's.
 */
function mirrored(): { x0: number; y0: number; x1: number; y1: number } {
	const vp = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, CAMERA.near, CAMERA.far, true, true),
		lookAt(CAMERA.eye, CAMERA.at),
	);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const p = [
					BLOCK.at[0] + (sx * BLOCK.size[0]) / 2,
					-(BLOCK.at[1] + (sy * BLOCK.size[1]) / 2),
					BLOCK.at[2] + (sz * BLOCK.size[2]) / 2,
				];
				const clip = [0, 1, 3].map(
					(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
				);
				xs.push((clip[0] / clip[2] / 2 + 0.5) * WIDTH);
				ys.push((0.5 - clip[1] / clip[2] / 2) * HEIGHT);
			}
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const [dx, dy] = [(x1 - x0) / 4, (y1 - y0) / 4];
	return {
		x0: Math.ceil(x0 + dx),
		x1: Math.floor(x1 - dx),
		y0: Math.ceil(y0 + dy),
		y1: Math.floor(y1 - dy),
	};
}

/** A rectangle's mean luminance, 0 to 1, of the display's values as they are, and its mean colour, 0 to 255. */
function seenIn(
	rgba: Uint8Array,
	r: { x0: number; y0: number; x1: number; y1: number },
): { luminance: number; colour: number[] } {
	const sum = [0, 0, 0];
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			for (let k = 0; k < 3; k++) sum[k] += rgba[(y * WIDTH + x) * 4 + k];
			n++;
		}
	const colour = sum.map((v) => v / n);
	return {
		luminance: (0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]) / 255,
		colour: colour.map((v) => Math.round(v)),
	};
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

const SSR: SsrSettings = { intensity: 1, maxDistance: 256, thickness: 1.5, materials: {} };

type Inner = { building: Set<string>; ssrSeen: unknown; ssrSeenFrom: unknown };

describe.skipIf(!found)("SSREffect on Dawn", () => {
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

	/**
	 * A view of the place at a level, and a way to draw it with a lighting
	 * until it is settled and read the frame back.
	 */
	async function viewOf(scene: PlaceScene, level: number, image?: ImageBitmap) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		if (image) {
			// Dawn copies no ImageBitmap: the image's bytes written as they are.
			const queue = (view as unknown as { device: GPUDevice }).device.queue;
			(queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
				from: { source: { width: number; data: Uint8Array } },
				to: Parameters<GPUQueue["writeTexture"]>[0],
				size: [number, number],
			) => queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, size);
			view.setImage(TILES, image);
		}
		const inner = view as unknown as Inner;
		const frame = async () => {
			view.draw(CAMERA);
			await view.settled();
		};
		return {
			view,
			inner,
			features,
			/** The frame once nothing is left building and its maps and its kept frame have settled. */
			async drawn(lighting: LightingParams): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
				// The set for these switches, an SSREffect's own among them, not what stands in.
				await view.pipelinesReady();
				for (let i = 0; i < 90; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
		};
	}

	it("shows the Neon block in a floor with Reflectance, and nothing else changes without it", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 1 });
		const v = await viewOf(scene, 21);
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
		const region = mirrored();
		expect(region.x1 - region.x0).toBeGreaterThan(20);
		expect(region.y1 - region.y0).toBeGreaterThan(20);
		expect(region.y1).toBeLessThan(HEIGHT);

		// None in the place; one, with Roswaal's own objects off; one, drawn; and none again.
		const none = await v.drawn(litFor(lighting, v.features, true));
		expect(v.inner.ssrSeen).toBeNull();
		const off = await v.drawn(litFor(withSsr, v.features));
		expect(v.inner.ssrSeen).toBeNull();
		const on = await v.drawn(litFor(withSsr, v.features, true));
		expect(v.inner.ssrSeen).not.toBeNull();
		expect(v.inner.ssrSeenFrom).not.toBeNull();
		expect(v.view.redraws().ssrKept).toBeGreaterThan(0);
		const after = await v.drawn(litFor(lighting, v.features, true));
		// Given back once no SSREffect is drawn.
		expect(v.inner.ssrSeen).toBeNull();
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("reflectance-none", none);
		savePng("reflectance-on", on);

		const [was, now] = [seenIn(none, region), seenIn(on, region)];
		// The block itself, as the screen shows it: what its image is to look like.
		const block = seenIn(on, {
			x0: WIDTH / 2 - 8,
			x1: WIDTH / 2 + 8,
			y0: region.y0 - (region.y1 - region.y0) * 3,
			y1: region.y0 - (region.y1 - region.y0) * 2,
		});
		const said = [
			`the floor where the block's image lies, x ${region.x0}-${region.x1}, y ${region.y0}-${region.y1}:`,
			`  without an SSREffect: luminance ${was.luminance.toFixed(3)}, colour ${was.colour}`,
			`  with one:             luminance ${now.luminance.toFixed(3)}, colour ${now.colour}`,
			`  the block itself:     luminance ${block.luminance.toFixed(3)}, colour ${block.colour}`,
			`bytes differing: off against none ${differing(none, off)}, none again against none ${differing(none, after)}, on against none ${differing(none, on)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "reflectance.txt"), said);
		// Off, absent, and absent again: the same frame, byte for byte.
		expect(differing(none, off), said).toBe(0);
		expect(differing(none, after), said).toBe(0);
		// A mirror of a floor shows the block as the screen does: yellow Neon, no blue in it.
		expect(Math.abs(now.luminance - block.luminance), said).toBeLessThan(0.08);
		expect(now.colour[2], said).toBeLessThan(was.colour[2] - 60);
		expect(Math.abs(now.luminance - was.luminance), said).toBeGreaterThan(0.1);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("shows it by the material's weight alone, and not at a level that draws none", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 0 });
		const region = mirrored();
		const weighted = {
			...lighting,
			post: { ...lighting.post, ssr: { ...SSR, materials: { SmoothPlastic: 0.6 } } },
		};
		const other = {
			...lighting,
			post: { ...lighting.post, ssr: { ...SSR, materials: { Concrete: 1 } } },
		};
		const v = await viewOf(scene, 21);
		const none = await v.drawn(litFor(lighting, v.features, true));
		const on = await v.drawn(litFor(weighted, v.features, true));
		// Another material's weight: the floor reflects nothing, as it did.
		const others = await v.drawn(litFor(other, v.features, true));
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("weight-none", none);
		savePng("weight-on", on);
		const [was, now, same] = [seenIn(none, region), seenIn(on, region), seenIn(others, region)];
		v.view.destroy();
		await v.view.gone();

		// Level 5: no SSREffect is drawn, and the frame is the one without.
		const low = await viewOf(scene, 5);
		const lowNone = await low.drawn(litFor(lighting, low.features, true));
		const lowOn = await low.drawn(litFor(weighted, low.features, true));
		expect(low.inner.ssrSeen).toBeNull();
		expect(low.view.gpuErrors()).toEqual([]);
		low.view.destroy();
		await low.view.gone();

		const said = [
			`the floor where the block's image lies, SmoothPlastic at Reflectance 0:`,
			`  without an SSREffect:          luminance ${was.luminance.toFixed(3)}, colour ${was.colour}`,
			`  Materials SmoothPlastic=0.6:   luminance ${now.luminance.toFixed(3)}, colour ${now.colour}`,
			`  Materials Concrete=1:          luminance ${same.luminance.toFixed(3)}, colour ${same.colour}`,
			`bytes differing at Level 5, with against without: ${differing(lowNone, lowOn)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "weight.txt"), said);
		expect(now.luminance, said).toBeGreaterThan(was.luminance + 0.1);
		expect(Math.abs(same.luminance - was.luminance), said).toBeLessThan(0.01);
		expect(differing(lowNone, lowOn), said).toBe(0);
	}, 240_000);

	/**
	 * An SSRMaterialProperties' Tint: what the floor's material reflects is
	 * multiplied by it. The Neon block is yellow, so in a floor tinted red
	 * its image keeps its red and loses its green; a tint on a material the
	 * place has none of changes nothing.
	 */
	it("multiplies a material's reflection by its tint, and leaves the others' as they were", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 1 });
		const region = mirrored();
		const lit = (tints?: SsrSettings["tints"]) =>
			litFor(
				{ ...lighting, post: { ...lighting.post, ssr: { ...SSR, ...(tints ? { tints } : {}) } } },
				v.features,
				true,
			);
		const v = await viewOf(scene, 21);
		const plain = await v.drawn(lit());
		const tinted = await v.drawn(lit({ SmoothPlastic: [1, 0, 0] }));
		const other = await v.drawn(lit({ Concrete: [1, 0, 0] }));
		const white = await v.drawn(lit({ SmoothPlastic: [1, 1, 1] }));
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		savePng("tint-plain", plain);
		savePng("tint-red", tinted);
		const [was, now] = [seenIn(plain, region), seenIn(tinted, region)];
		const said = [
			`the floor where the block's image lies, a mirror of SmoothPlastic:`,
			`  untinted:            luminance ${was.luminance.toFixed(3)}, colour ${was.colour}`,
			`  Tint 255, 0, 0:      luminance ${now.luminance.toFixed(3)}, colour ${now.colour}`,
			`bytes differing from untinted: Concrete tinted ${differing(plain, other)}, SmoothPlastic tinted white ${differing(plain, white)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "tint.txt"), said);
		// Yellow's red is kept and most of its green gone: as bright a red as Neon's shows some yet (113 of 253).
		expect(was.colour[1], said).toBeGreaterThan(150);
		expect(now.colour[1], said).toBeLessThan(was.colour[1] * 0.5);
		expect(Math.abs(now.colour[0] - was.colour[0]), said).toBeLessThan(12);
		expect(differing(plain, other), said).toBe(0);
		expect(differing(plain, white), said).toBe(0);
	}, 240_000);

	/**
	 * A mirror of a floor with a Texture on it, alone under the sky: no ray
	 * from it meets anything, so with an SSREffect it shows what it shows
	 * without one. An image writes its depth nearer than its face by a
	 * margin that grows with the face's slant (IMAGE_DEPTH_BIAS), and the
	 * kept frame's distances were read from that depth: under each tile the
	 * floor was kept nearer than it is, a ray from the floor beside it went
	 * behind that at once, and the floor reflected its own tiles in broken
	 * bands (the author's capture, 18 Dec 2026).
	 */
	it("reflects nothing of a floor's own Texture in the floor", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 1 }, true);
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: { ...SSR, thickness: 4 } } };
		const v = await viewOf(scene, 21, tiles());
		const none = await v.drawn(litFor(lighting, v.features, true));
		const on = await v.drawn(litFor(withSsr, v.features, true));
		expect(v.inner.ssrSeen).not.toBeNull();
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		savePng("texture-none", none);
		savePng("texture-on", on);
		// The floor in view, clear of the frame's edges and of the horizon.
		const floor = { x0: 40, x1: WIDTH - 40, y0: Math.round(HEIGHT * 0.5), y1: HEIGHT - 20 };
		const luma = (p: Uint8Array, i: number) =>
			(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
		let changed = 0;
		let sum = 0;
		let n = 0;
		for (let y = floor.y0; y < floor.y1; y++)
			for (let x = floor.x0; x < floor.x1; x++) {
				const by = Math.abs(luma(on, (y * WIDTH + x) * 4) - luma(none, (y * WIDTH + x) * 4));
				sum += by;
				if (by > 0.03) changed++;
				n++;
			}
		const [was, now] = [seenIn(none, floor), seenIn(on, floor)];
		const said = [
			`the textured floor, x ${floor.x0}-${floor.x1}, y ${floor.y0}-${floor.y1}:`,
			`  without an SSREffect: luminance ${was.luminance.toFixed(3)}`,
			`  with one:             luminance ${now.luminance.toFixed(3)}`,
			`  pixels whose luminance moved by over 0.03: ${changed} of ${n} (${((100 * changed) / n).toFixed(2)}%)`,
			`  mean move: ${(sum / n).toFixed(4)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "texture.txt"), said);
		// As it was: 449 of the 56,000 moved, a mean move of 0.0024.
		expect(changed, said).toBeLessThan(40);
		expect(sum / n, said).toBeLessThan(0.0005);
	}, 240_000);
});
