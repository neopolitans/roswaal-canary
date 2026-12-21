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
import {
	SSR_LINGER_FRAMES,
	type SsrQuality,
} from "../src/extensions/placeEditor/app/viewport/ssr.js";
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
	LIGHT_POINT,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 480;
const HEIGHT = 320;
const SIZE: readonly [number, number] = [WIDTH, HEIGHT];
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
function standInCanvas(width = WIDTH, height = HEIGHT) {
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
function savePng(name: string, rgba: Uint8Array, [WIDTH, HEIGHT] = SIZE): void {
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
 * `thin`: poles and rails a fifth of a stud across between the block and
 * the wall, and a sheet edge on beside the camera: what a ray's samples
 * step over, and pass behind.
 */
function place(
	floor: { material: string; reflectance: number },
	textured = false,
	thin = false,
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
	if (thin) {
		for (let k = 0; k < 9; k++)
			blocks.push([
				[0.2, 12, 0.2],
				[-16 + k * 4, 6, -20 - (k % 3) * 4],
				7100 + k,
				row("SmoothPlastic"),
				k % 2 ? 0xff2060e0 : 0xffe0e0e0,
			]);
		for (let k = 0; k < 4; k++)
			blocks.push([[40, 0.15, 0.15], [0, 2 + k * 2.5, -22 - k], 7200 + k, row("Neon"), 0xff40ff40]);
		blocks.push([[0.1, 6, 8], [-6, 3, -8], 7300, row("SmoothPlastic"), 0xffc04040]);
	}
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

/** A part of `panels`: its size, where it is, and its turn about X in degrees. */
interface Panel {
	size: number[];
	at: number[];
	lean: number;
}

/** Two panels that carry `tiles` on the face toward the camera: one upright, one leaning back. */
const UPRIGHT: Panel = { size: [10, 8, 1], at: [6, 4, -14], lean: 0 };
const LEANING: Panel = { size: [10, 8, 1], at: [-7, 4, -14], lean: -40 };

/** A panel's turn, row-major: its axes are the columns. */
function turnOf(panel: Panel): number[] {
	const turn = (panel.lean * Math.PI) / 180;
	const [c, s] = [Math.cos(turn), Math.sin(turn)];
	return [1, 0, 0, 0, c, -s, 0, s, c];
}

/**
 * The two panels, Neon and textured, over a dark floor, lit as M103 is.
 * `seeThrough`: the panels at Transparency 0.5, drawn with the see-through
 * parts after their Textures. `floor`: the floor's material, and its
 * Reflectance from 0 to 1; SmoothPlastic at 0 where not said.
 */
function panels(
	seeThrough: boolean,
	floor = { material: "SmoothPlastic", reflectance: 0 },
): { place: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const row = (name: string) => MATERIALS.findIndex((m) => m.name === name);
	const part = (panel: Panel, id: number, look: number, colour: number) => {
		const out = template.slice();
		const words = new Uint32Array(out.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = look;
		const r = turnOf(panel);
		for (let axis = 0; axis < 3; axis++)
			out.set(
				[0, 1, 2].map((a) => r[a * 3 + axis] * panel.size[axis]),
				axis * 3,
			);
		out.set(panel.at, 9);
		return out;
	};
	const ground = part(
		{ size: [200, 2, 200], at: [0, -1, 0], lean: 0 },
		7001,
		row(floor.material) | (Math.round(floor.reflectance * 255) << 8),
		0xff181818,
	);
	const lit = new Float32Array(2 * SCENE_STRIDE);
	const images: NonNullable<PlaceScene["images"]> = [];
	[UPRIGHT, LEANING].forEach((panel, k) => {
		lit.set(
			part(panel, 7002 + k, row("Neon"), seeThrough ? 0x80ff9020 : 0xffff9020),
			k * SCENE_STRIDE,
		);
		const texture = {
			className: "Texture",
			children: [],
			props: new Map<string, { value: unknown }>([
				["Texture", { value: `rbxassetid://${TILES}` }],
				// The back face, which is the one toward the camera.
				["Face", { value: 2 }],
				["StudsPerTileU", { value: 4 }],
				["StudsPerTileV", { value: 4 }],
			]),
		} as unknown as RbxInstance;
		for (const q of faceImages(
			{ children: [texture] } as unknown as RbxInstance,
			7002 + k,
			turnOf(panel),
			panel.at,
			panel.size,
		))
			images.push({ ...q, layer: seeThrough ? "seeThrough" : "solid" });
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const solid = new Float32Array((seeThrough ? 1 : 3) * SCENE_STRIDE);
	solid.set(ground);
	if (!seeThrough) solid.set(lit, SCENE_STRIDE);
	return {
		place: {
			...scene,
			kinds: { ...empty, block: { data: solid, count: seeThrough ? 1 : 3 } },
			translucent: seeThrough ? { ...empty, block: { data: lit, count: 2 } } : empty,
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
 * The rectangle a panel's textured face projects into, or with `inFloor`
 * that of its mirror image in the floor's top at y 0: drawn in by `inset`
 * of its width and height on every side.
 */
function faceOnScreen(
	panel: Panel,
	inFloor = false,
	inset = 0.1,
): { x0: number; y0: number; x1: number; y1: number } {
	const vp = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, CAMERA.near, CAMERA.far, true, true),
		lookAt(CAMERA.eye, CAMERA.at),
	);
	const r = turnOf(panel);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1]) {
			const local = [(sx * panel.size[0]) / 2, (sy * panel.size[1]) / 2, panel.size[2] / 2];
			const p = [0, 1, 2].map(
				(a) =>
					panel.at[a] + r[a * 3] * local[0] + r[a * 3 + 1] * local[1] + r[a * 3 + 2] * local[2],
			);
			if (inFloor) p[1] = -p[1];
			const clip = [0, 1, 3].map(
				(k) => vp[k] * p[0] + vp[4 + k] * p[1] + vp[8 + k] * p[2] + vp[12 + k],
			);
			xs.push((clip[0] / clip[2] / 2 + 0.5) * WIDTH);
			ys.push((0.5 - clip[1] / clip[2] / 2) * HEIGHT);
		}
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const [dx, dy] = [(x1 - x0) * inset, (y1 - y0) * inset];
	return {
		x0: Math.max(0, Math.ceil(x0 + dx)),
		x1: Math.min(WIDTH, Math.floor(x1 - dx)),
		y0: Math.max(0, Math.ceil(y0 + dy)),
		y1: Math.min(HEIGHT, Math.floor(y1 - dy)),
	};
}

/** How a rectangle's pixels moved between two frames: those whose luminance moved by over `by`, and the mean move. */
function moved(
	a: Uint8Array,
	b: Uint8Array,
	r: { x0: number; y0: number; x1: number; y1: number },
	by: number,
): { changed: number; mean: number; of: number } {
	const luma = (p: Uint8Array, i: number) =>
		(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
	let changed = 0;
	let sum = 0;
	let of = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const d = Math.abs(luma(a, (y * WIDTH + x) * 4) - luma(b, (y * WIDTH + x) * 4));
			sum += d;
			if (d > by) changed++;
			of++;
		}
	return { changed, mean: sum / Math.max(1, of), of };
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

type Inner = {
	building: Set<string>;
	ssrSeen: unknown;
	ssrSeenFrom: unknown;
	/** ssrShader's modules, by whether over gridOnceShader's text: none until a pipeline asks. */
	/** ownShader's modules, by "once ssr shade". */
	ownModules: Map<string, unknown>;
};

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
	 * until it is settled and read the frame back. `ssr`: what of the
	 * level's SSR is otherwise, as its reads where a ray lands. `size`: the
	 * view's, where not the file's.
	 */
	async function viewOf(
		scene: PlaceScene,
		level: number,
		image?: ImageBitmap,
		ssr?: Partial<SsrQuality>,
		size = SIZE,
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(size[0], size[1]);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(size[0], size[1]);
		const quality = viewQuality(q, 1);
		view.setQuality(ssr && quality.ssr ? { ...quality, ssr: { ...quality.ssr, ...ssr } } : quality);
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
			/** What the screen shows now. */
			shown(): Promise<Uint8Array> {
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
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
		const keptBefore = v.view.redraws().ssrKept ?? 0;
		const others = await v.drawn(litFor(other, v.features, true));
		// And with no part in the place that can, no frame is kept for it past
		// the first few, and the frame is the one without the effect, byte for byte.
		expect((v.view.redraws().ssrKept ?? 0) - keptBefore).toBeLessThanOrEqual(SSR_LINGER_FRAMES);
		expect(v.inner.ssrSeenFrom).toBeNull();
		expect(differing(none, others)).toBe(0);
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

	/** The author's SSREffect, 18 Dec 2026: faint, and deep. */
	const FAINT: SsrSettings = {
		intensity: 0.2,
		maxDistance: 256,
		thickness: 13,
		materials: { SmoothPlastic: 0.31, Metal: 0.08 },
	};

	/**
	 * A see-through part is drawn after its Textures, and is hidden under
	 * them by the depth they wrote, a margin before its face. While an
	 * SSREffect kept its frame the images' depth had no margin at all, so
	 * the part's face and its Texture were at one depth to a rounding, and
	 * the face came through the Texture in stripes, more the more the part
	 * leaned. With the margin's fixed part alone the Texture is whole, as
	 * without an SSREffect.
	 */
	it("leaves a see-through part's Texture whole", async () => {
		const { place: scene, lighting } = panels(true);
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: FAINT } };
		const v = await viewOf(scene, 25, tiles());
		const none = await v.drawn(litFor(lighting, v.features, true));
		const on = await v.drawn(litFor(withSsr, v.features, true));
		expect(v.inner.ssrSeen).not.toBeNull();
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		savePng("seethrough-none", none);
		savePng("seethrough-on", on);
		// A tile against the Neon under it is half the range apart; what shows through the gaps moves little.
		const [upright, leaning] = [UPRIGHT, LEANING].map((p) =>
			moved(none, on, faceOnScreen(p), 0.15),
		);
		const said = [
			`pixels of a see-through panel's textured face whose luminance moved by over 0.15 with an SSREffect:`,
			`  upright: ${upright.changed} of ${upright.of}, mean move ${upright.mean.toFixed(4)}`,
			`  leaning: ${leaning.changed} of ${leaning.of}, mean move ${leaning.mean.toFixed(4)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "seethrough.txt"), said);
		expect(upright.of, said).toBeGreaterThan(2000);
		expect(leaning.of, said).toBeGreaterThan(2000);
		// As it was: 1932 of the leaning panel's 6798, a mean move of 0.1448.
		expect(upright.changed, said).toBe(0);
		expect(leaning.changed, said).toBe(0);
	}, 240_000);

	/**
	 * Roswaal's own levels read the kept frame three times where a ray
	 * lands, along its way across the screen, to draw a reflection out into
	 * a streak. The outer two were a level's texel and a half from the
	 * middle one, too far for the three to run together: a Texture's
	 * pattern was reflected as three copies of itself, a step apart. Half
	 * a texel away, the streak is one read made softer.
	 */
	it("draws a reflection out into a streak, not into copies of itself", async () => {
		const { place: scene, lighting } = panels(false);
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: FAINT } };
		const frames: Uint8Array[] = [];
		for (const taps of [undefined, 1]) {
			const v = await viewOf(scene, 25, tiles(), taps ? { taps } : undefined);
			frames.push(await v.drawn(litFor(withSsr, v.features, true)));
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		const [streak, single] = frames;
		savePng("streak-three", streak);
		savePng("streak-one", single);
		const image = faceOnScreen(UPRIGHT, true);
		const by = moved(single, streak, image, 0.08);
		const said = [
			`the upright panel's image in the floor, x ${image.x0}-${image.x1}, y ${image.y0}-${image.y1}:`,
			`  three reads against one: ${by.changed} of ${by.of} pixels' luminance apart by over 0.08, mean ${by.mean.toFixed(4)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "streak.txt"), said);
		expect(by.of, said).toBeGreaterThan(2000);
		// As it was: 1170 of the 5073, a mean of 0.0521. Now 99, and 0.0193.
		expect(by.changed / by.of, said).toBeLessThan(0.08);
		expect(by.mean, said).toBeLessThan(0.03);
	}, 240_000);

	/**
	 * A smooth material's reflection is as sharp as a mirror's (SSR_SMOOTH):
	 * the upright panel's checker in a SmoothPlastic floor at Reflectance 1
	 * has as much detail, the luminance step from each pixel to the next, as
	 * in a Glass floor; in Concrete, rough, it is blurred. By its gloss,
	 * SmoothPlastic's spread read the kept frame's third level and turned
	 * its rays enough to ripple: soft blots.
	 */
	it("reflects as sharply in a smooth material as in Glass, and softly in a rough one", async () => {
		const detail: Record<string, number> = {};
		const region = faceOnScreen(UPRIGHT, true);
		for (const material of ["Glass", "SmoothPlastic", "Concrete"]) {
			const { place: scene, lighting } = panels(false, { material, reflectance: 1 });
			const v = await viewOf(scene, 22, tiles());
			const on = await v.drawn(
				litFor({ ...lighting, post: { ...lighting.post, ssr: SSR } }, v.features, true),
			);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			savePng(`sharp-${material}`, on);
			const luma = (x: number, y: number) => {
				const i = (y * WIDTH + x) * 4;
				return (0.2126 * on[i] + 0.7152 * on[i + 1] + 0.0722 * on[i + 2]) / 255;
			};
			let sum = 0;
			let n = 0;
			for (let y = region.y0; y < region.y1 - 1; y++)
				for (let x = region.x0; x < region.x1 - 1; x++) {
					const l = luma(x, y);
					sum += Math.abs(luma(x + 1, y) - l) + Math.abs(luma(x, y + 1) - l);
					n++;
				}
			detail[material] = sum / n;
		}
		const said = `the upright panel's image, x ${region.x0}-${region.x1}, y ${region.y0}-${region.y1}: mean luminance step to the next pixel ${Object.entries(
			detail,
		)
			.map(([m, d]) => `${m} ${d.toFixed(4)}`)
			.join(", ")}`;
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "sharp.txt"), said);
		// As it was: SmoothPlastic 0.0894, 0.69 of Glass's 0.1287. Now both 0.1494.
		expect(detail.SmoothPlastic / detail.Glass, said).toBeGreaterThan(0.95);
		expect(detail.Concrete / detail.Glass, said).toBeLessThan(0.5);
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

	/**
	 * The effect's frame work, the frame kept and the composite, is done
	 * only while a part that can reflect is drawn. The camera past the
	 * floor's edge and turned away, every part behind it: no frame is kept
	 * once the floor has been gone SSR_LINGER_FRAMES frames, and the frame
	 * is the one a place without the effect draws. Back where it was, a
	 * frame is kept at once and the reflection is there again. (Turned up
	 * to the sky from above the floor would not do: a box that wide under
	 * the eye is behind no one side of the view, so culling keeps it.)
	 */
	it("keeps no frame while no part in view reflects, and has its reflection back when one is", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 1 });
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
		const region = mirrored();
		const v = await viewOf(scene, 21);
		const kept = () => v.view.redraws().ssrKept ?? 0;
		// Never still, so no frame is held and each is drawn: a hair's turn a frame.
		let n = 0;
		const look = async (from: Camera) => {
			n++;
			const at = [from.at[0] + Math.sin(n) * 0.01, from.at[1], from.at[2]];
			v.view.draw({ ...from, at });
			await v.view.settled();
		};
		const SKY: Camera = { ...CAMERA, eye: [0, 7, 300], at: [0, 7, 600] };
		const DOWN = CAMERA;

		// Without the effect: the sky, and the floor.
		await v.drawn(litFor(lighting, v.features, true));
		for (let i = 0; i < 4; i++) await look(SKY);
		n = 1000;
		await look(SKY);
		const skyNone = await v.shown();
		expect(kept()).toBe(0);

		const on = await v.drawn(litFor(withSsr, v.features, true));
		const withFloor = seenIn(on, region);
		const start = kept();
		expect(start).toBeGreaterThan(0);
		// The floor in view and the camera moving: every frame kept.
		for (let i = 0; i < 5; i++) await look(DOWN);
		expect(kept() - start).toBe(5);

		// Up to the sky: kept a while longer, then no more, and what was kept forgotten.
		const up = kept();
		for (let i = 0; i < SSR_LINGER_FRAMES + 20; i++) await look(SKY);
		expect(kept() - up).toBe(SSR_LINGER_FRAMES - 1);
		expect(v.inner.ssrSeenFrom).toBeNull();
		expect(v.inner.ssrSeen).not.toBeNull();
		n = 1000;
		await look(SKY);
		const skyOn = await v.shown();
		expect(kept() - up).toBe(SSR_LINGER_FRAMES - 1);
		// The frame a place without the effect draws there, byte for byte.
		expect(differing(skyNone, skyOn)).toBe(0);

		// Back down: kept from the first frame, which itself read none.
		const back = kept();
		await look(DOWN);
		expect(kept() - back).toBe(1);
		expect(v.inner.ssrSeenFrom).not.toBeNull();
		for (let i = 0; i < 3; i++) await look(DOWN);
		expect(kept() - back).toBe(4);
		for (let i = 0; i < 6; i++) {
			v.view.draw(CAMERA);
			await v.view.settled();
		}
		const again = seenIn(await v.shown(), region);
		const said = [
			`the block's image in the floor: luminance ${withFloor.luminance.toFixed(3)} before the camera turned away,`,
			`${again.luminance.toFixed(3)} once it turned back; bytes differing at the sky, with against without: ${differing(skyNone, skyOn)}`,
		].join(" ");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "away.txt"), said);
		expect(Math.abs(again.luminance - withFloor.luminance), said).toBeLessThan(0.01);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	/**
	 * A faint reflection is followed with fewer samples than a mirror's
	 * (ssrSteps): at Level 22 a floor reflecting a tenth, with a quarter of
	 * them. The block's image is still in it.
	 */
	it("still shows the block in a floor that reflects a tenth", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 0.1 });
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
		const region = mirrored();
		const v = await viewOf(scene, 22);
		const none = await v.drawn(litFor(lighting, v.features, true));
		const on = await v.drawn(litFor(withSsr, v.features, true));
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		savePng("faint-none", none);
		savePng("faint-on", on);
		const [was, now] = [seenIn(none, region), seenIn(on, region)];
		const said = [
			`the floor where the block's image lies, SmoothPlastic at Reflectance 0.1, Level 22:`,
			`  without an SSREffect: luminance ${was.luminance.toFixed(3)}, colour ${was.colour}`,
			`  with one:             luminance ${now.luminance.toFixed(3)}, colour ${now.colour}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "faint.txt"), said);
		// Yellow Neon over the sky's blue: brighter, and its blue gone.
		expect(now.luminance, said).toBeGreaterThan(was.luminance + 0.1);
		expect(now.colour[2], said).toBeLessThan(was.colour[2] - 15);
	}, 240_000);

	/**
	 * A ray's samples are taken in groups, each passed over where one read of
	 * a smaller level of the kept frame says the ray is in front of
	 * everything near it (ssrSees, fsHalve): the frame is to be the one the
	 * samples drew one by one, byte for byte, or a group was passed over
	 * that held what the ray met. A mirror of a floor, under the block and
	 * under thin poles and rails, which a level's nearest distance must
	 * still hold; at Level 22 and at Level 21, whose kept frame is half the
	 * size with a level fewer; and at a size no level of which halves
	 * evenly, where a level's last row and column are covered by no texel
	 * of the next but through the ring round it.
	 * Each view is taken the same way to the frame that is read: the place
	 * drawn without the effect until settled, then with it, its pipelines
	 * ready and ninety frames drawn (`drawn`). A view that drew the place
	 * bare first and one that began with the effect came to frames two bytes
	 * apart, by 1 of 255, at Level 21 (18 Dec 2026): what a frame holds over
	 * from the ones before is part of it.
	 */
	it("draws the frame its samples drew one by one when they are taken in groups", async () => {
		const ODD: readonly [number, number] = [477, 317];
		const said: string[] = [];
		for (const thin of [false, true]) {
			const { place: scene, lighting } = place(
				{ material: "SmoothPlastic", reflectance: 1 },
				false,
				thin,
			);
			const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
			for (const [level, size] of [
				[22, SIZE],
				[21, SIZE],
				[22, ODD],
				[21, ODD],
			] as const) {
				const frames: Uint8Array[] = [];
				// One by one; the level's own groups; and more to a group than it takes.
				for (const group of [1, undefined, 32]) {
					const v = await viewOf(scene, level, undefined, group ? { group } : undefined, size);
					const bare = await v.drawn(litFor(lighting, v.features, true));
					if (group === 1) frames.push(bare);
					else expect(differing(frames[0], bare)).toBe(0);
					frames.push(await v.drawn(litFor(withSsr, v.features, true)));
					expect(v.view.gpuErrors()).toEqual([]);
					v.view.destroy();
					await v.view.gone();
				}
				const [none, single, grouped, wide] = frames;
				const name = `${thin ? "thin" : "block"}-L${level}-${size[0]}`;
				savePng(`groups-${name}-single`, single, size);
				savePng(`groups-${name}-grouped`, grouped, size);
				const line = `${name}: bytes differing, in groups against one by one ${differing(single, grouped)}, 32 to a group ${differing(single, wide)}; one by one against no SSREffect ${differing(none, single)} of ${single.length}`;
				said.push(line);
				// Something is reflected: the comparison is of a reflection, not of two bare floors.
				expect(differing(none, single), line).toBeGreaterThan(single.length / 50);
				expect(differing(single, grouped), line).toBe(0);
				expect(differing(single, wide), line).toBe(0);
			}
		}
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "groups.txt"), said.join("\n"));
	}, 600_000);

	/**
	 * Where what a ray meets nears the kept frame's edge, the reflection
	 * gives way to the one round the camera (SSR_EDGE_FADE), so it runs out
	 * softly where the screen does, not in a line. The grey wall behind the
	 * block runs off the top of the screen; a mirror of a floor shows it
	 * from the floor's horizon down to where its rays leave the frame, and
	 * then the sky. Down a column clear of the block, the rows over which
	 * the floor goes from the wall's luminance to the sky's.
	 */
	it("fades a reflection out toward the frame's edge, not in a line", async () => {
		const { place: scene, lighting } = place({ material: "SmoothPlastic", reflectance: 1 });
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
		const v = await viewOf(scene, 21);
		const on = await v.drawn(litFor(withSsr, v.features, true));
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		savePng("edge-on", on);
		const x = Math.round(WIDTH * 0.3);
		const luma = (y: number) => {
			const i = (y * WIDTH + x) * 4;
			return (0.2126 * on[i] + 0.7152 * on[i + 1] + 0.0722 * on[i + 2]) / 255;
		};
		const column = Array.from({ length: HEIGHT }, (_, y) => luma(y));
		const sky = column[HEIGHT - 4];
		// The wall's reflection: the darkest of the floor's rows, below the horizon.
		const from = Math.round(HEIGHT * 0.45);
		let wall = from;
		for (let y = from; y < HEIGHT; y++) if (column[y] < column[wall]) wall = y;
		const at = (share: number) => {
			const level = column[wall] + (sky - column[wall]) * share;
			for (let y = wall; y < HEIGHT; y++) if (column[y] >= level) return y;
			return HEIGHT;
		};
		const rows = at(0.9) - at(0.1);
		const said = [
			`down x ${x}: the wall's reflection at luminance ${column[wall].toFixed(3)} (row ${wall}), the sky's ${sky.toFixed(3)};`,
			`from a tenth of the way to nine tenths in ${rows} rows (${at(0.1)} to ${at(0.9)})`,
		].join(" ");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "edge.txt"), said);
		// Something to fade: the wall is plain in the floor, well under the sky.
		expect(sky - column[wall], said).toBeGreaterThan(0.15);
		// As it was, at 0.06 of the frame's height: 6 rows. Now 19.
		expect(rows, said).toBeGreaterThanOrEqual(12);
	}, 240_000);

	/**
	 * A place with a light in the light grid and no SSREffect is drawn by
	 * the place's own pipelines: none is built from ssrShader. The bit that
	 * keeps the grid's once-read pipelines apart (LIT_GRID_ONCE) was the
	 * SSREffect's own (FEATURE_BIT.ssr), so every such place had its parts
	 * drawn by an SSREffect's shader, with its ray's code compiled in and its
	 * group bound, whether Roswaal's own objects were on or not. With an
	 * SSREffect the same place is drawn by its shader, over the once-read
	 * text, and the floor shows the block.
	 */
	it("builds none of its shader for a lit place that has no SSREffect", async () => {
		const { place: bare, lighting } = place({ material: "SmoothPlastic", reflectance: 1 });
		const light = new Array(LIGHT_STRIDE).fill(0);
		light.splice(0, 8, 0, 10, -14, 30, 3, 3, 3, LIGHT_POINT);
		const scene = { ...bare, lights: light };
		const v = await viewOf(scene, 21);
		v.view.setLightGrid(4);
		expect(v.features.gridOnceTest).toBe(true);
		const withSsr = { ...lighting, post: { ...lighting.post, ssr: SSR } };
		const region = mirrored();

		const none = await v.drawn(litFor(lighting, v.features, true));
		expect([...v.inner.ownModules.keys()]).toEqual([]);
		// One in the place, and Roswaal's own objects off: as a stable build draws it.
		const off = await v.drawn(litFor(withSsr, v.features));
		expect([...v.inner.ownModules.keys()]).toEqual([]);
		expect(v.inner.ssrSeen).toBeNull();
		expect(differing(none, off)).toBe(0);

		const on = await v.drawn(litFor(withSsr, v.features, true));
		// Over gridOnceShader's text, as the place's own pipelines are with a light in the grid.
		expect([...v.inner.ownModules.keys()]).toEqual(["true true false"]);
		expect(v.inner.ssrSeen).not.toBeNull();
		expect(v.view.gpuErrors()).toEqual([]);
		const [was, now] = [seenIn(none, region), seenIn(on, region)];
		expect(
			now.luminance,
			`the floor where the block's image lies: luminance ${was.luminance.toFixed(3)} without an SSREffect, ${now.luminance.toFixed(3)} with one`,
		).toBeGreaterThan(was.luminance + 0.1);
		v.view.destroy();
		await v.view.gone();
	}, 120_000);
});
