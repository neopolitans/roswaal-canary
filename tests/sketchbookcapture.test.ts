/**
 * SketchbookEffect drawn by the view on Dawn (sketchbook.ts, webgpu.ts): a
 * green floor, a red block, a dark block and a wall. Without the effect,
 * with Roswaal's own objects off, or at a level that draws none, the frame
 * is the very frame drawn before there was such an effect. With it, the
 * page: bare paper at the screen's edges, the selection left as the place
 * draws it where the effect ignores it, and each style of hatching and of
 * shading, each paper and each edge its own; its lines, hatching and colour
 * each left out; and its edge fade from none of the page to all of it, in
 * each shape.
 * What changes is said by luminance and by how coloured a region is.
 * Without an adapter the tests are skipped.
 *
 * SKETCHBOOK_CAPTURES names a folder to write each frame into as a PNG.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { AntialiasMode } from "../src/extensions/placeEditor/app/viewport/antialias.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_EDGE_FADE_SHAPES,
	SKETCHBOOK_EDGE_STYLES,
	SKETCHBOOK_FROM_LEVEL,
	SKETCHBOOK_PAPER_TYPES,
	SKETCHBOOK_SHADING_STYLES,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type Camera,
	DEFAULT_RENDER,
	tintedOutline,
} from "../src/extensions/placeEditor/app/viewport/view.js";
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

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 960;
const HEIGHT = 640;
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.SKETCHBOOK_CAPTURES;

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

/** A frame as a PNG, where SKETCHBOOK_CAPTURES names a folder. */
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

const CAMERA: Camera = { eye: [0, 9, 10], at: [0, 2, -14], near: 0.5, far: 5000, fovY: FOV_Y };
/** The red block, standing on the floor's top at y 0. */
const RED = { size: [6, 6, 6], at: [-4, 3, -14] };
/** The dark block beside it: what is hatched. */
const DARK = { size: [5, 10, 5], at: [7, 5, -16] };

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** The rectangle a box's corners project into. */
function onScreen(box: { size: number[]; at: number[] }): Rect {
	const vp = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, CAMERA.near, CAMERA.far, true, true),
		lookAt(CAMERA.eye, CAMERA.at),
	);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const p = [sx, sy, sz].map((s, a) => box.at[a] + (s * box.size[a]) / 2);
				const clip = [0, 1, 3].map(
					(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
				);
				xs.push((clip[0] / clip[2] / 2 + 0.5) * WIDTH);
				ys.push((0.5 - clip[1] / clip[2] / 2) * HEIGHT);
			}
	return {
		x0: Math.ceil(Math.min(...xs)),
		x1: Math.floor(Math.max(...xs)),
		y0: Math.ceil(Math.min(...ys)),
		y1: Math.floor(Math.max(...ys)),
	};
}

/** A rectangle drawn in by a share of its width and height on every side. */
function inset(r: Rect, by: number): Rect {
	const [dx, dy] = [(r.x1 - r.x0) * by, (r.y1 - r.y0) * by];
	return {
		x0: Math.ceil(r.x0 + dx),
		x1: Math.floor(r.x1 - dx),
		y0: Math.ceil(r.y0 + dy),
		y1: Math.floor(r.y1 - dy),
	};
}

/**
 * What a rectangle shows: its mean luminance from 0 to 1, of the display's
 * values as they are; how coloured it is, the mean over its pixels of the
 * most of red, green and blue less the least, from 0 to 255; and its mean colour.
 */
function seenIn(
	rgba: Uint8Array,
	r: Rect,
): { luminance: number; chroma: number; colour: number[] } {
	const sum = [0, 0, 0];
	let chroma = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * WIDTH + x) * 4;
			for (let k = 0; k < 3; k++) sum[k] += rgba[i + k];
			chroma +=
				Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
			n++;
		}
	const colour = sum.map((v) => v / n);
	return {
		luminance: (0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]) / 255,
		chroma: chroma / n,
		colour: colour.map((v) => Math.round(v)),
	};
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** The mean move in luminance between two frames over a rectangle, from 0 to 1. */
function apart(a: Uint8Array, b: Uint8Array, r: Rect): number {
	const luma = (p: Uint8Array, i: number) =>
		(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			sum += Math.abs(luma(a, (y * WIDTH + x) * 4) - luma(b, (y * WIDTH + x) * 4));
			n++;
		}
	return sum / Math.max(1, n);
}

/** The floor, the two blocks and a wall behind, lit as M103 is; and each part's row. */
function place(): { place: PlaceScene; lighting: LightingParams; rows: Float32Array[] } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	// A colour's bytes are red, green, blue and alpha from the least.
	const blocks: [number[], number[], number, number][] = [
		[[200, 2, 200], [0, -1, 0], 7001, 0xff40a040],
		[RED.size, RED.at, 7002, 0xff2020d0],
		[DARK.size, DARK.at, 7003, 0xff0c0808],
		[[80, 30, 2], [0, 15, -40], 7004, 0xffa0a0a0],
	];
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	const rows = blocks.map(([size, at, id, colour], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = plastic;
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		data.set(part, k * SCENE_STRIDE);
		return part;
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		place: {
			...scene,
			kinds: { ...empty, block: { data, count: blocks.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting: readLighting(doc),
		rows,
	};
}

/** A SketchbookEffect as a place's own reads: its defaults, painted to the screen's edges. */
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

/** The mean move of red, green and blue between two frames over a rectangle, from 0 to 1. */
function moved(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * WIDTH + x) * 4;
			sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
			n++;
		}
	return sum / Math.max(1, n) / (3 * 255);
}

type Inner = { building: Set<string>; sketch: unknown };

describe.skipIf(!found)("SketchbookEffect on Dawn", () => {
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

	/** A view of the place at a level, and a way to draw it with a lighting and read the frame back. */
	async function viewOf(scene: PlaceScene, level: number, antialias: AntialiasMode = "off") {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView(antialias);
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as Inner;
		const frame = async () => {
			view.draw(CAMERA);
			await view.settled();
		};
		return {
			view,
			inner,
			features,
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
			/** A few frames more, as they are: after a change that builds nothing. */
			async again(): Promise<Uint8Array> {
				for (let i = 0; i < 4; i++) await frame();
				const shown = stand.current();
				if (!shown) throw new Error("nothing drawn");
				return pixels(shown);
			},
		};
	}

	const withEffect = (
		lighting: LightingParams,
		effect: Partial<SketchbookEffectSettings> = {},
	) => ({
		...lighting,
		post: { ...lighting.post, sketchbook: { ...EFFECT, ...effect } },
	});

	it("draws the page with one, and the frame as it was without", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene, 21);
		// None in the place; one, with Roswaal's own objects off; one, drawn; and none again.
		const none = await v.drawn(litFor(lighting, v.features, true));
		expect(v.inner.sketch).toBeNull();
		const off = await v.drawn(litFor(withEffect(lighting), v.features));
		expect(v.inner.sketch).toBeNull();
		const on = await v.drawn(litFor(withEffect(lighting, { edgeFade: 0.3 }), v.features, true));
		expect(v.inner.sketch).not.toBeNull();
		const half = await v.drawn(
			litFor(withEffect(lighting, { edgeFade: 0.3, intensity: 0.5 }), v.features, true),
		);
		const after = await v.drawn(litFor(lighting, v.features, true));
		// Given back once no SketchbookEffect is drawn.
		expect(v.inner.sketch).toBeNull();
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("page-none", none);
		savePng("page-on", on);
		savePng("page-half", half);

		// The screen's corner is past the edge fade: bare paper, whatever was there.
		const corner = { x0: 4, x1: 28, y0: 4, y1: 28 };
		const [was, now, between] = [seenIn(none, corner), seenIn(on, corner), seenIn(half, corner)];
		// The floor's middle: painted, so still green, and paler than it was.
		const floor = { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 };
		const [floorWas, floorNow] = [seenIn(none, floor), seenIn(on, floor)];
		const said = [
			`the screen's corner: luminance ${was.luminance.toFixed(3)} without, ${now.luminance.toFixed(3)} with, ${between.luminance.toFixed(3)} at Intensity 0.5; colour with ${now.colour}`,
			`the floor: colour ${floorWas.colour} without, ${floorNow.colour} with; chroma ${floorWas.chroma.toFixed(1)} and ${floorNow.chroma.toFixed(1)}`,
			`bytes differing: off against none ${differing(none, off)}, none again against none ${differing(none, after)}, on against none ${differing(none, on)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "page.txt"), said);
		// Off, absent, and absent again: the same frame, byte for byte.
		expect(differing(none, off), said).toBe(0);
		expect(differing(none, after), said).toBe(0);
		expect(differing(none, on), said).toBeGreaterThan(WIDTH * HEIGHT);
		// Paper: the PaperTone, near enough, under its tooth.
		for (let k = 0; k < 3; k++)
			expect(Math.abs(now.colour[k] - [244, 238, 226][k]), said).toBeLessThan(14);
		// Half of it is half way there.
		expect(between.luminance, said).toBeGreaterThan(Math.min(was.luminance, now.luminance) + 0.02);
		expect(between.luminance, said).toBeLessThan(Math.max(was.luminance, now.luminance) - 0.02);
		expect(floorNow.colour[1], said).toBeGreaterThan(floorNow.colour[0] + 20);
		expect(floorNow.luminance, said).toBeGreaterThan(floorWas.luminance);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("draws none below its first level, and draws with several samples a pixel and at a lowered size", async () => {
		const { place: scene, lighting } = place();
		const low = await viewOf(scene, SKETCHBOOK_FROM_LEVEL - 1);
		const none = await low.drawn(litFor(lighting, low.features, true));
		const asked = await low.drawn(litFor(withEffect(lighting), low.features, true));
		expect(low.inner.sketch).toBeNull();
		expect(differing(none, asked)).toBe(0);
		low.view.destroy();
		await low.view.gone();

		const many = await viewOf(scene, 21, "msaa4");
		const plain = await many.drawn(litFor(lighting, many.features, true));
		const off = await many.drawn(litFor(withEffect(lighting), many.features));
		const page = await many.drawn(
			litFor(withEffect(lighting, { edgeFade: 0.3 }), many.features, true),
		);
		expect(many.view.gpuErrors()).toEqual([]);
		savePng("page-msaa4", page);
		expect(differing(plain, off)).toBe(0);
		const corner = seenIn(page, { x0: 4, x1: 28, y0: 4, y1: 28 });
		expect(corner.luminance).toBeGreaterThan(0.85);
		expect(differing(plain, page)).toBeGreaterThan(WIDTH * HEIGHT);
		many.view.destroy();
		await many.view.gone();

		// Drawn smaller and brought up to the canvas, as a fast move of the camera
		// is: the frame, its depth and the page are all the smaller size.
		const lowered = await viewOf(scene, 21);
		const effect = litFor(withEffect(lighting, { edgeFade: 0.3 }), lowered.features, true);
		const full = await lowered.drawn(effect);
		lowered.view.setUpscale({ width: WIDTH, height: HEIGHT }, "still", false);
		for (let i = 0; i < 60 && !lowered.view.upscaleReady(); i++) await lowered.again();
		lowered.view.resize(Math.round(WIDTH * 0.7), Math.round(HEIGHT * 0.7), true);
		const small = await lowered.again();
		expect(lowered.view.gpuErrors()).toEqual([]);
		savePng("page-lowered", small);
		expect(small.length).toBe(full.length);
		// The same page, softer: paper at the corner, and the floor's green where it was.
		expect(seenIn(small, { x0: 4, x1: 28, y0: 4, y1: 28 }).luminance).toBeGreaterThan(0.85);
		const floor = { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 };
		const [a, b] = [seenIn(full, floor), seenIn(small, floor)];
		for (let k = 0; k < 3; k++) expect(Math.abs(a.colour[k] - b.colour[k])).toBeLessThan(12);
		lowered.view.destroy();
		await lowered.view.gone();
	}, 240_000);

	it("paints the selection alone, and not the floor under it", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene, 21);
		const lit = litFor(withEffect(lighting, { selection: "PaintOnly" }), v.features, true);
		const all = await v.drawn(lit);
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const picked = await v.again();
		// Pointed at and not picked: nothing is kept for it.
		v.view.setSelection(tintedOutline(rows[1], 105));
		const pointed = await v.again();
		v.view.setSelection(new Float32Array(0));
		const cleared = await v.again();
		// Selection None: the selection changes nothing but its outline.
		await v.drawn(litFor(withEffect(lighting, { selection: "None" }), v.features, true));
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const outlined = await v.again();
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("selection-none", all);
		savePng("selection-paintonly", picked);
		savePng("selection-none", outlined);

		const box = onScreen(RED);
		const block = inset(box, 0.25);
		// The floor before the block, a few pixels clear of its foot, and the dark block beside it.
		const before = { x0: block.x0, x1: block.x1, y0: box.y1 + 8, y1: box.y1 + 50 };
		const other = inset(onScreen(DARK), 0.3);
		expect(block.x1 - block.x0).toBeGreaterThan(20);
		expect(before.y1).toBeLessThan(HEIGHT);
		const of = (frame: Uint8Array) => ({
			block: seenIn(frame, block),
			floor: seenIn(frame, before),
			other: seenIn(frame, other),
		});
		const [a, p, o, h] = [of(all), of(picked), of(outlined), of(pointed)];
		const said = [
			`the red block, x ${block.x0}-${block.x1}, y ${block.y0}-${block.y1}: chroma ${a.block.chroma.toFixed(1)} with nothing selected, ${p.block.chroma.toFixed(1)} selected, ${o.block.chroma.toFixed(1)} selected and not kept`,
			`the floor before it: chroma ${a.floor.chroma.toFixed(1)}, ${p.floor.chroma.toFixed(1)}, ${o.floor.chroma.toFixed(1)}; luminance ${a.floor.luminance.toFixed(3)}, ${p.floor.luminance.toFixed(3)}, ${o.floor.luminance.toFixed(3)}`,
			`the dark block: luminance ${a.other.luminance.toFixed(3)}, ${p.other.luminance.toFixed(3)}, ${o.other.luminance.toFixed(3)}`,
			`pointed at and not picked: the floor's chroma ${h.floor.chroma.toFixed(1)}`,
			`bytes differing: cleared against nothing selected ${differing(all, cleared)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "selection-paintonly.txt"), said);
		// The block still red, under its outline; the floor before it left bare paper.
		expect(p.block.chroma, said).toBeGreaterThan(60);
		expect(p.block.colour[0], said).toBeGreaterThan(p.block.colour[1] + 60);
		expect(a.floor.chroma, said).toBeGreaterThan(40);
		expect(p.floor.chroma, said).toBeLessThan(26);
		expect(p.floor.luminance, said).toBeGreaterThan(0.8);
		// And what else stood in colour is a drawing now: lighter.
		expect(p.other.luminance, said).toBeGreaterThan(a.other.luminance + 0.1);
		expect(Math.abs(h.floor.chroma - a.floor.chroma), said).toBeLessThan(3);
		expect(differing(all, cleared), said).toBe(0);
		// Not kept: the floor painted as with nothing selected.
		expect(Math.abs(o.floor.chroma - a.floor.chroma), said).toBeLessThan(3);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("leaves the selection as the place draws it, and the page round it as it was", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene, 21);
		const plain = await v.drawn(litFor(lighting, v.features, true));
		const lit = litFor(withEffect(lighting), v.features, true);
		const all = await v.drawn(lit);
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const picked = await v.again();
		// Pointed at and not picked: nothing is left alone for it.
		v.view.setSelection(tintedOutline(rows[1], 105));
		const pointed = await v.again();
		v.view.setSelection(new Float32Array(0));
		const cleared = await v.again();
		// Selection None: the selection changes nothing but its outline.
		await v.drawn(litFor(withEffect(lighting, { selection: "None" }), v.features, true));
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const outlined = await v.again();
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("selection-none", all);
		savePng("selection-ignored", picked);
		savePng("selection-not-ignored", outlined);

		const box = onScreen(RED);
		const block = inset(box, 0.25);
		// The floor before the block, a few pixels clear of its foot, and the dark block beside it.
		const before = { x0: block.x0, x1: block.x1, y0: box.y1 + 8, y1: box.y1 + 50 };
		const other = inset(onScreen(DARK), 0.3);
		expect(block.x1 - block.x0).toBeGreaterThan(20);
		expect(before.y1).toBeLessThan(HEIGHT);
		const of = (frame: Uint8Array) => ({
			block: seenIn(frame, block),
			floor: seenIn(frame, before),
			other: seenIn(frame, other),
		});
		const [f, a, p, o, h] = [of(plain), of(all), of(picked), of(outlined), of(pointed)];
		const apart = (x: number[], y: number[]) => Math.max(...x.map((c, k) => Math.abs(c - y[k])));
		const said = [
			`the red block, x ${block.x0}-${block.x1}, y ${block.y0}-${block.y1}: colour ${f.block.colour} in the place, ${a.block.colour} on the page, ${p.block.colour} selected, ${o.block.colour} selected and not ignored`,
			`the floor before it: colour ${a.floor.colour} on the page, ${p.floor.colour} with the block selected`,
			`the dark block: colour ${a.other.colour} on the page, ${p.other.colour} with the red one selected`,
			`pointed at and not picked: the block's colour ${h.block.colour}`,
			`bytes differing: cleared against nothing selected ${differing(all, cleared)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "selection.txt"), said);
		// The block as the place draws it, under the selection's tint, which the page of it is not.
		expect(apart(a.block.colour, f.block.colour), said).toBeGreaterThan(40);
		expect(apart(p.block.colour, f.block.colour), said).toBeLessThan(25);
		expect(apart(p.block.colour, a.block.colour), said).toBeGreaterThan(40);
		// The floor before it and the block beside it are the page's still.
		expect(apart(p.floor.colour, a.floor.colour), said).toBeLessThanOrEqual(1);
		expect(apart(p.other.colour, a.other.colour), said).toBeLessThanOrEqual(1);
		expect(apart(h.block.colour, a.block.colour), said).toBeLessThan(25);
		expect(differing(all, cleared), said).toBe(0);
		// Not ignored: the block painted as with nothing selected.
		expect(apart(o.block.colour, a.block.colour), said).toBeLessThan(25);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("keeps what the selection makes of the page in a capture, which hides its outline alone", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene, 21);
		const outline = tintedOutline(rows[1], 255);
		const parts = new Set([7002]);
		const box = onScreen(RED);
		const block = inset(box, 0.25);
		// The floor before the block, a few pixels clear of its foot.
		const floor = { x0: block.x0, x1: block.x1, y0: box.y1 + 8, y1: box.y1 + 50 };
		// Where the outline can be: the block's rectangle on the screen and a few pixels round it.
		const reach = { x0: box.x0 - 8, x1: box.x1 + 8, y0: box.y0 - 8, y1: box.y1 + 8 };
		const luma = (p: Uint8Array, i: number) =>
			(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
		const said: string[] = [];
		for (const [name, effect] of [
			["PaintOnly", { selection: "PaintOnly" }],
			["PaintExcept", { selection: "PaintExcept" }],
			["Ignore", { selection: "Ignore" }],
			["Selection fade", { selection: "None", edgeFade: 0.4, edgeFadeShape: "Selection" }],
			["FocusLines", { selection: "None", focusLines: 0.6 }],
		] as const) {
			v.view.setSelection(new Float32Array(0));
			// Nothing picked: as a capture drew the page before, whatever was.
			const bare = await v.drawn(litFor(withEffect(lighting, effect), v.features, true));
			v.view.setSelection(outline, parts);
			const shown = await v.again();
			// As the controller tells the view in a capture: no outline, the parts and their boxes.
			v.view.setSelection(new Float32Array(0), parts, outline);
			const captured = await v.again();
			// The page on the screen less its outline: one drawn with nothing of it seen.
			v.view.setSelection(tintedOutline(rows[1], 0), parts, outline);
			const unoutlined = await v.again();
			// Nothing picked in a capture: as nothing picked anywhere.
			v.view.setSelection(new Float32Array(0), new Set(), new Float32Array(0));
			const none = await v.again();
			expect(v.view.gpuErrors()).toEqual([]);
			savePng(`capture-${name}-shown`, shown);
			savePng(`capture-${name}-captured`, captured);

			let lines = 0;
			let astray = 0;
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					const i = (y * WIDTH + x) * 4;
					if (Math.abs(luma(shown, i) - luma(captured, i)) <= 0.1) continue;
					lines++;
					if (x < reach.x0 || x >= reach.x1 || y < reach.y0 || y >= reach.y1) astray++;
				}
			const [s, c, b] = [seenIn(shown, block), seenIn(captured, block), seenIn(bare, block)];
			const [sf, cf, bf] = [seenIn(shown, floor), seenIn(captured, floor), seenIn(bare, floor)];
			said.push(
				[
					`${name}: the outline's pixels ${lines}, ${astray} of them outside the block's reach`,
					`  captured against the page less its outline: ${differing(captured, unoutlined)} bytes differ; against nothing picked ${differing(captured, bare)}`,
					`  the red block: luminance ${s.luminance.toFixed(3)} shown, ${c.luminance.toFixed(3)} captured, ${b.luminance.toFixed(3)} nothing picked; chroma ${s.chroma.toFixed(1)}, ${c.chroma.toFixed(1)}, ${b.chroma.toFixed(1)}`,
					`  the floor before it: chroma ${sf.chroma.toFixed(1)}, ${cf.chroma.toFixed(1)}, ${bf.chroma.toFixed(1)}`,
					`  nothing picked in a capture against nothing picked: ${differing(none, bare)} bytes`,
				].join("\n"),
			);
			const text = said.join("\n");
			// The capture is the page on the screen, its outline alone left out.
			expect(lines, text).toBeGreaterThan(100);
			expect(astray, text).toBe(0);
			expect(differing(captured, unoutlined), text).toBe(0);
			// And not the page with nothing picked, which a capture drew before.
			expect(differing(captured, bare), text).toBeGreaterThan(2000);
			expect(differing(none, bare), text).toBe(0);
			if (name === "PaintOnly") {
				// The block alone in colour: the floor before it bare paper, as on the screen.
				expect(c.chroma, text).toBeGreaterThan(60);
				expect(cf.chroma, text).toBeLessThan(26);
				expect(bf.chroma, text).toBeGreaterThan(40);
			}
			if (name === "Ignore") {
				// The block as the place draws it, as on the screen; with nothing picked, the page's.
				const apart = Math.max(...c.colour.map((k, i) => Math.abs(k - b.colour[i])));
				expect(apart, text).toBeGreaterThan(40);
			}
			if (name === "PaintExcept") {
				// The block a drawing, as on the screen; with nothing picked, all of the page in colour.
				expect(b.chroma, text).toBeGreaterThan(c.chroma + 20);
			}
		}
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "capture-selection.txt"), said.join("\n"));
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("ends what it leaves as the place draws it where the page ends", async () => {
		const { place: scene, lighting, rows } = place();
		// A block across each side of the screen, its inner face a fifth of the
		// width in: the left tagged to be left alone, the right of a material
		// kept. Each is in the page and past its edge.
		const vp = multiply(
			perspective(FOV_Y, WIDTH / HEIGHT, CAMERA.near, CAMERA.far, true, true),
			lookAt(CAMERA.eye, CAMERA.at),
		);
		const screenX = (p: number[]) => {
			const c = [0, 3].map((r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]);
			return (c[0] / c[1] / 2 + 0.5) * WIDTH;
		};
		const across = (side: -1 | 1) => {
			let [lo, hi] = [-200, 200];
			for (let i = 0; i < 60; i++) {
				const mid = (lo + hi) / 2;
				if (screenX([mid, 6, -10]) < (side < 0 ? WIDTH * 0.2 : WIDTH * 0.8)) lo = mid;
				else hi = mid;
			}
			return { size: [40, 12, 6], at: [lo + side * 20, 6, -10] };
		};
		const brick = MATERIALS.findIndex((m) => m.name === "Brick");
		const sides = ([-1, 1] as const).map((side, k) => {
			const box = across(side);
			const row = rows[0].slice();
			const words = new Uint32Array(row.buffer);
			words[12] = side < 0 ? 0xffd04020 : 0xff20c0d0;
			words[13] = 7005 + k;
			if (side > 0) words[14] = brick;
			row.set([box.size[0], 0, 0, 0, box.size[1], 0, 0, 0, box.size[2]], 0);
			row.set(box.at, 9);
			return { box, row, rect: onScreen(box) };
		});
		const data = new Float32Array(scene.kinds.block.data.length + 2 * SCENE_STRIDE);
		data.set(scene.kinds.block.data);
		sides.forEach((s, k) => data.set(s.row, scene.kinds.block.data.length + k * SCENE_STRIDE));
		const both: PlaceScene = {
			...scene,
			kinds: { ...scene.kinds, block: { data, count: scene.kinds.block.count + 2 } },
			sketchIgnore: [7005],
		};
		const v = await viewOf(both, 21);
		const plain = await v.drawn(litFor(lighting, v.features, true));
		const keeping = litFor(
			withEffect(lighting, {
				edgeFade: 0.3,
				selection: "None",
				materials: { Brick: { keep: true } },
			}),
			v.features,
			true,
		);
		// The page that reads the slots is asked for by a frame, and built away from it.
		await v.drawn(keeping);
		const kept = await v.drawn(keeping);
		// The right block selected and left as the place draws it, or painted alone: nothing kept else.
		v.view.setScene({ ...both, sketchIgnore: undefined });
		v.view.setSelection(tintedOutline(sides[1].row, 255), new Set([7006]));
		const ignored = await v.drawn(
			litFor(withEffect(lighting, { edgeFade: 0.3 }), v.features, true),
		);
		const painted = await v.drawn(
			litFor(withEffect(lighting, { edgeFade: 0.3, selection: "PaintOnly" }), v.features, true),
		);
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("kept-at-the-edge", kept);
		savePng("ignored-at-the-edge", ignored);
		savePng("paintonly-at-the-edge", painted);

		// Each block's band across the screen's edge, and a band of it well inside the page.
		const band = (r: Rect, x0: number, x1: number): Rect => ({
			x0: Math.max(r.x0, x0),
			x1: Math.min(r.x1, x1),
			y0: Math.round(r.y0 + (r.y1 - r.y0) * 0.35),
			y1: Math.round(r.y1 - (r.y1 - r.y0) * 0.35),
		});
		const [left, right] = sides.map((s) => s.rect);
		const out = [band(left, 0, 16), band(right, WIDTH - 16, WIDTH)];
		const inside = [
			band(left, WIDTH * 0.2 - 36, WIDTH * 0.2 - 12),
			band(right, WIDTH * 0.8 + 12, WIDTH * 0.8 + 36),
		];
		const said: string[] = [];
		const of = (name: string, frame: Uint8Array, r: Rect) => {
			const s = seenIn(frame, r);
			said.push(
				`${name}, x ${r.x0}-${r.x1}: luminance ${s.luminance.toFixed(3)}, chroma ${s.chroma.toFixed(1)}`,
			);
			return s;
		};
		const report = () => said.join("\n");
		for (const [k, name] of ["tagged", "kept material"].entries()) {
			// Past the page's edge: the paper, as everything else is there.
			const outer = of(`${name} past the edge, on the page`, kept, out[k]);
			const was = of(`${name} past the edge, in the place`, plain, out[k]);
			// In the page: the place's own pixels.
			const within = of(`${name} in the page, on the page`, kept, inside[k]);
			const placed = of(`${name} in the page, in the place`, plain, inside[k]);
			expect(was.chroma, report()).toBeGreaterThan(80);
			expect(outer.chroma, report()).toBeLessThan(26);
			expect(outer.luminance, report()).toBeGreaterThan(0.85);
			expect(Math.abs(within.luminance - placed.luminance), report()).toBeLessThan(0.01);
			expect(Math.abs(within.chroma - placed.chroma), report()).toBeLessThan(3);
		}
		// The selection, left alone or painted alone, ends at the page's edge as well.
		const ignoredOut = of("selected, Ignore, past the edge", ignored, out[1]);
		const paintedOut = of("selected, PaintOnly, past the edge", painted, out[1]);
		const ignoredIn = of("selected, Ignore, in the page", ignored, inside[1]);
		const placedIn = of("selected, in the place", plain, inside[1]);
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "kept-at-the-edge.txt"), report());
		// The selection's outline is drawn over the page, so a little colour is left.
		for (const s of [ignoredOut, paintedOut]) {
			expect(s.chroma, report()).toBeLessThan(40);
			expect(s.luminance, report()).toBeGreaterThan(0.85);
		}
		expect(Math.abs(ignoredIn.luminance - placedIn.luminance), report()).toBeLessThan(0.03);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("draws each style of hatching and of shading its own way", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene, 21);
		const whole = { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT };
		const dark = inset(onScreen(DARK), 0.2);
		const hatches = ["Crosshatch", "Parallel", "Stipple", "None"] as const;
		const shadings = ["Wash", "Flat", "Pencil"] as const;
		const frames = new Map<string, Uint8Array>();
		for (const hatchStyle of hatches)
			frames.set(
				hatchStyle,
				await v.drawn(litFor(withEffect(lighting, { hatchStyle }), v.features, true)),
			);
		for (const shadingStyle of shadings.slice(1))
			frames.set(
				shadingStyle,
				await v.drawn(litFor(withEffect(lighting, { shadingStyle }), v.features, true)),
			);
		frames.set("Wash", frames.get("Crosshatch")!);
		expect(v.view.gpuErrors()).toEqual([]);
		for (const [name, frame] of frames) if (name !== "Wash") savePng(`style-${name}`, frame);

		const said: string[] = [];
		// Each hatching against each other, on the dark block, where shade is drawn.
		for (let i = 0; i < hatches.length; i++)
			for (let j = i + 1; j < hatches.length; j++) {
				const by = apart(frames.get(hatches[i])!, frames.get(hatches[j])!, dark);
				said.push(`${hatches[i]} against ${hatches[j]}, the dark block: ${by.toFixed(4)}`);
				expect(by, said.join("\n")).toBeGreaterThan(0.005);
			}
		// Each shading against each other, over the whole frame.
		for (let i = 0; i < shadings.length; i++)
			for (let j = i + 1; j < shadings.length; j++) {
				const by = apart(frames.get(shadings[i])!, frames.get(shadings[j])!, whole);
				said.push(`${shadings[i]} against ${shadings[j]}, the frame: ${by.toFixed(4)}`);
				expect(by, said.join("\n")).toBeGreaterThan(0.01);
			}
		// No hatching leaves the dark block lighter than any that draws some.
		const bare = seenIn(frames.get("None")!, dark).luminance;
		for (const name of hatches.slice(0, 3)) {
			const hatched = seenIn(frames.get(name)!, dark).luminance;
			said.push(
				`the dark block's luminance: ${name} ${hatched.toFixed(3)}, None ${bare.toFixed(3)}`,
			);
			expect(hatched, said.join("\n")).toBeLessThan(bare - 0.02);
		}
		// A flat coat keeps the floor's colour; a wash thins it; pencil is the lightest.
		const floor = { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 };
		const [wash, flat, pencil] = shadings.map((name) => seenIn(frames.get(name)!, floor));
		said.push(
			`the floor's chroma: Wash ${wash.chroma.toFixed(1)}, Flat ${flat.chroma.toFixed(1)}, Pencil ${pencil.chroma.toFixed(1)}`,
		);
		expect(flat.chroma, said.join("\n")).toBeGreaterThan(wash.chroma + 3);
		expect(pencil.chroma, said.join("\n")).toBeLessThan(wash.chroma);
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "styles.txt"), said.join("\n"));
		v.view.destroy();
		await v.view.gone();
	}, 360_000);

	it("draws each paper, each way of laying colour and each edge its own way", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene, 21);
		const whole = { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT };
		const corner = { x0: 4, x1: 28, y0: 4, y1: 28 };
		const floor = { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 };
		const frames = new Map<string, Uint8Array>();
		const draw = async (name: string, effect: Partial<SketchbookEffectSettings>) => {
			const lit = litFor(withEffect(lighting, effect), v.features, true);
			frames.set(name, await v.drawn(lit));
			if (effect.shadingStyle === "Oil") {
				// Gouache until its own page and its strokes are made.
				const { sketch } = v.view as unknown as {
					sketch: { passes: { settled(): Promise<void> } };
				};
				await sketch.passes.settled();
				frames.set(name, await v.drawn(lit));
			}
			savePng(`sheet-${name}`, frames.get(name)!);
		};
		// Within an edge fade, so the corner is bare paper and there is an edge to end at.
		const base = { edgeFade: 0.4 };
		await draw("Sketchbook", base);
		for (const paperType of SKETCHBOOK_PAPER_TYPES.slice(1))
			await draw(paperType, { ...base, paperType });
		for (const shadingStyle of SKETCHBOOK_SHADING_STYLES.slice(1))
			await draw(shadingStyle, { ...base, shadingStyle });
		for (const edgeStyle of SKETCHBOOK_EDGE_STYLES.slice(1))
			await draw(edgeStyle, { ...base, edgeStyle });
		// The first of each is the one page: the defaults.
		for (const first of ["Wash", "Ragged"]) frames.set(first, frames.get("Sketchbook")!);
		// Set back to its defaults, the page is the page it was: nothing of a paper is left behind.
		const again = await v.drawn(litFor(withEffect(lighting, base), v.features, true));
		expect(v.view.gpuErrors()).toEqual([]);

		const said: string[] = [];
		const each = (names: readonly string[], least: number, what: string) => {
			for (let i = 0; i < names.length; i++)
				for (let j = i + 1; j < names.length; j++) {
					const by = moved(frames.get(names[i])!, frames.get(names[j])!, whole);
					said.push(`${names[i]} against ${names[j]}, ${what}: ${by.toFixed(4)}`);
					expect(by, said.join("\n")).toBeGreaterThan(least);
				}
		};
		each(SKETCHBOOK_PAPER_TYPES, 0.004, "the frame's colour");
		each(SKETCHBOOK_SHADING_STYLES, 0.004, "the frame's colour");
		each(SKETCHBOOK_EDGE_STYLES, 0.004, "the frame's colour");
		said.push(
			`bytes differing: the defaults again against the defaults ${differing(frames.get("Sketchbook")!, again)}`,
		);
		expect(differing(frames.get("Sketchbook")!, again), said.join("\n")).toBe(0);

		// Bare paper: a mid-tone sheet much the darkest, newsprint greyer than the sketchbook's.
		const bare = Object.fromEntries(
			SKETCHBOOK_PAPER_TYPES.map((type) => [type, seenIn(frames.get(type)!, corner)]),
		);
		said.push(
			...SKETCHBOOK_PAPER_TYPES.map(
				(type) =>
					`bare ${type} paper: luminance ${bare[type].luminance.toFixed(3)}, colour ${bare[type].colour}`,
			),
		);
		for (const type of SKETCHBOOK_PAPER_TYPES.filter((t) => t !== "Toned"))
			expect(bare.Toned.luminance, said.join("\n")).toBeLessThan(bare[type].luminance - 0.15);
		expect(bare.Newsprint.luminance, said.join("\n")).toBeLessThan(
			bare.Sketchbook.luminance - 0.04,
		);
		// How rough the painted floor is: the mean step in luminance from a pixel to the next.
		const rough = (frame: Uint8Array) => {
			let sum = 0;
			let n = 0;
			const luma = (i: number) => 0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2];
			for (let y = floor.y0; y < floor.y1; y++)
				for (let x = floor.x0; x < floor.x1; x++) {
					sum += Math.abs(luma((y * WIDTH + x) * 4) - luma((y * WIDTH + x + 1) * 4));
					n++;
				}
			return sum / n / 255;
		};
		const grain = Object.fromEntries(
			SKETCHBOOK_PAPER_TYPES.map((type) => [type, rough(frames.get(type)!)]),
		);
		said.push(
			`the painted floor's grain: ${SKETCHBOOK_PAPER_TYPES.map((t) => `${t} ${grain[t].toFixed(4)}`).join(", ")}`,
		);
		// Pigment granulates on rough paper and lies even on smooth.
		expect(grain.ColdPress, said.join("\n")).toBeGreaterThan(grain.Sketchbook * 1.3);
		expect(grain.HotPress, said.join("\n")).toBeLessThan(grain.Sketchbook * 0.8);

		// Ink wash is the tones alone; a marker's colour is as strong as a
		// wash's on a floor as vivid as this; gouache is not thinned as a wash is, so its floor is darker.
		const laid = Object.fromEntries(
			SKETCHBOOK_SHADING_STYLES.map((style) => [style, seenIn(frames.get(style)!, floor)]),
		);
		said.push(
			`the floor's chroma: ${SKETCHBOOK_SHADING_STYLES.map((s) => `${s} ${laid[s].chroma.toFixed(1)}`).join(", ")}`,
			`the floor's luminance: ${SKETCHBOOK_SHADING_STYLES.map((s) => `${s} ${laid[s].luminance.toFixed(3)}`).join(", ")}`,
		);
		expect(laid.InkWash.chroma, said.join("\n")).toBeLessThan(laid.Wash.chroma * 0.5);
		expect(laid.Gouache.luminance, said.join("\n")).toBeLessThan(laid.Wash.luminance - 0.03);
		expect(laid.Marker.chroma, said.join("\n")).toBeGreaterThan(laid.Wash.chroma - 4);
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "sheets.txt"), said.join("\n"));
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	/** Pixels of a frame darker than a luminance from 0 to 1: a line's, or a dark tone's. */
	const darker = (frame: Uint8Array, than: number) => {
		let n = 0;
		for (let i = 0; i < frame.length; i += 4)
			if ((0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2]) / 255 < than) n++;
		return n;
	};
	/** Pixels of a frame with colour in them: more between the most and the least of red, green and blue than paper or ink has. */
	const coloured = (frame: Uint8Array) => {
		let n = 0;
		for (let i = 0; i < frame.length; i += 4)
			if (
				Math.max(frame[i], frame[i + 1], frame[i + 2]) -
					Math.min(frame[i], frame[i + 1], frame[i + 2]) >
				40
			)
				n++;
		return n;
	};

	it("lays its lines, its hatching and its colour as three layers, each left out by its transparency", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene, 21);
		const frames = new Map<string, Uint8Array>();
		const draw = async (name: string, effect: Partial<SketchbookEffectSettings>) => {
			const lit = withEffect(lighting, { selection: "None", ...effect });
			frames.set(name, await v.drawn(litFor(lit, v.features, true)));
			savePng(`layers-${name}`, frames.get(name)!);
			return frames.get(name)!;
		};
		const all = await draw("all", {});
		const noColour = await draw("no-colour", { colorTransparency: 1 });
		const noShading = await draw("no-shading", { shadingTransparency: 1 });
		const noLines = await draw("no-lines", { outlinesTransparency: 1 });
		const lines = await draw("lines-alone", { colorTransparency: 1, shadingTransparency: 1 });
		const shading = await draw("shading-alone", { colorTransparency: 1, outlinesTransparency: 1 });
		const gone = { colorTransparency: 1, shadingTransparency: 1, outlinesTransparency: 1 };
		const none = await draw("none", gone);
		const halfColour = await draw("half-colour", { colorTransparency: 0.5 });
		const halfShading = await draw("half-shading", { shadingTransparency: 0.5 });
		const halfLines = await draw("half-lines", { ...gone, outlinesTransparency: 0.5 });
		const unhatched = await draw("hatch-none", { hatchStyle: "None" });
		const again = await draw("all-again", {});
		expect(v.view.gpuErrors()).toEqual([]);

		const whole = { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT };
		const block = inset(onScreen(RED), 0.25);
		const dark = inset(onScreen(DARK), 0.2);
		const floor = { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 };
		const chroma = (frame: Uint8Array, r: Rect) => seenIn(frame, r).chroma;
		const luminance = (frame: Uint8Array, r: Rect) => seenIn(frame, r).luminance;
		const said = [
			`the red block's chroma: all ${chroma(all, block).toFixed(1)}, colour half left out ${chroma(halfColour, block).toFixed(1)}, colour left out ${chroma(noColour, block).toFixed(1)}`,
			`the floor's chroma: all ${chroma(all, floor).toFixed(1)}, colour left out ${chroma(noColour, floor).toFixed(1)}; the frame's: ${chroma(all, whole).toFixed(1)} and ${chroma(noColour, whole).toFixed(1)}`,
			`pixels with colour in them: all ${coloured(all)}, colour left out ${coloured(noColour)}, the lines alone ${coloured(lines)}, nothing laid ${coloured(none)}`,
			`pixels darker than 0.5: the lines alone ${darker(lines, 0.5)}, lines half left out ${darker(halfLines, 0.5)}, the hatching alone ${darker(shading, 0.5)}, nothing laid ${darker(none, 0.5)}; darker than 0.8, nothing laid: ${darker(none, 0.8)}`,
			`the frame's luminance: the lines alone ${luminance(lines, whole).toFixed(4)}, lines half left out ${luminance(halfLines, whole).toFixed(4)}, nothing laid ${luminance(none, whole).toFixed(4)}`,
			`the dark block's luminance: all ${luminance(all, dark).toFixed(3)}, hatching half left out ${luminance(halfShading, dark).toFixed(3)}, hatching left out ${luminance(noShading, dark).toFixed(3)}`,
			`the dark block, colour left out: luminance ${luminance(noColour, dark).toFixed(3)} with hatching, ${luminance(lines, dark).toFixed(3)} without`,
			`bytes differing: hatching left out against HatchStyle None ${differing(noShading, unhatched)}, all again against all ${differing(all, again)}`,
			`the frame's move: no lines against all ${moved(all, noLines, whole).toFixed(4)}`,
		].join("\n");
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "layers.txt"), said);

		// The colour left out: no pixel has more colour than paper and ink have, where a quarter of the frame had.
		expect(coloured(all), said).toBeGreaterThan((WIDTH * HEIGHT) / 4);
		expect(coloured(noColour), said).toBe(0);
		expect(chroma(all, block), said).toBeGreaterThan(60);
		expect(chroma(noColour, block), said).toBeLessThan(24);
		// Half left out is between the two.
		expect(chroma(halfColour, block), said).toBeGreaterThan(chroma(noColour, block) + 15);
		expect(chroma(halfColour, block), said).toBeLessThan(chroma(all, block) - 15);
		// A drawing still: its lines, and its hatching on the dark block.
		expect(darker(lines, 0.5), said).toBeGreaterThan(300);
		expect(luminance(noColour, dark), said).toBeLessThan(luminance(lines, dark) - 0.02);
		// The hatching left out is the page with no hatching drawn, to the byte.
		expect(differing(noShading, unhatched), said).toBe(0);
		expect(luminance(noShading, dark), said).toBeGreaterThan(luminance(all, dark) + 0.02);
		expect(luminance(halfShading, dark), said).toBeGreaterThan(luminance(all, dark) + 0.008);
		expect(luminance(halfShading, dark), said).toBeLessThan(luminance(noShading, dark) - 0.008);
		// The lines left out with the rest: bare paper, not one dark pixel in it.
		expect(darker(none, 0.8), said).toBe(0);
		expect(coloured(none), said).toBe(0);
		// And with the hatching kept, no pixel as dark as a line.
		expect(darker(shading, 0.5), said).toBeLessThan(darker(lines, 0.5) / 20);
		// Half left out: the lines lighter, none of them as dark.
		expect(darker(halfLines, 0.5), said).toBe(0);
		expect(luminance(halfLines, whole), said).toBeGreaterThan(luminance(lines, whole));
		expect(luminance(halfLines, whole), said).toBeLessThan(luminance(none, whole));
		// With the colour kept, the lines left out change the page where they were.
		expect(moved(all, noLines, whole), said).toBeGreaterThan(0.001);
		// Set back, the page is the page it was.
		expect(differing(all, again), said).toBe(0);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("fades from none of the page to all of it, in each shape", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene, 21);
		const frames = new Map<string, Uint8Array>();
		const draw = async (name: string, effect: Partial<SketchbookEffectSettings>) => {
			const lit = withEffect(lighting, { selection: "None", ...effect });
			frames.set(name, await v.drawn(litFor(lit, v.features, true)));
			savePng(`fade-${name}`, frames.get(name)!);
			return frames.get(name)!;
		};
		const shapes = SKETCHBOOK_EDGE_FADE_SHAPES;
		// Each shape but Selection, which is drawn with the block picked.
		const unpicked = shapes.filter((s) => s !== "Selection");
		const pick = () => v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const unpick = () => v.view.setSelection(new Float32Array(0));
		// None of the page, in each shape; then some of it, with the red block picked for Selection.
		for (const edgeFadeShape of shapes)
			await draw(`${edgeFadeShape}-0`, { edgeFade: 0, edgeFadeShape });
		for (const edgeFadeShape of unpicked)
			await draw(edgeFadeShape, { edgeFade: 0.4, edgeFadeShape });
		const nothingPicked = await draw("Selection-unpicked", {
			edgeFade: 0.4,
			edgeFadeShape: "Selection",
		});
		pick();
		frames.set("Selection", await v.again());
		savePng("fade-Selection", frames.get("Selection")!);
		// All of it: from the selection, then (nothing picked) in each other shape and ended each way.
		const allFromPicked = await draw("Selection-1", { edgeFade: 1, edgeFadeShape: "Selection" });
		unpick();
		for (const edgeFadeShape of unpicked)
			await draw(`${edgeFadeShape}-1`, { edgeFade: 1, edgeFadeShape });
		for (const edgeStyle of SKETCHBOOK_EDGE_STYLES.slice(1))
			await draw(`${edgeStyle}-1`, { edgeFade: 1, edgeStyle });
		// And more of it, by steps.
		const steps = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
		for (const edgeFade of steps.slice(1, -1)) await draw(`Ellipse-at-${edgeFade}`, { edgeFade });
		frames.set("Ellipse-at-0", frames.get("Ellipse-0")!);
		frames.set("Ellipse-at-1", frames.get("Ellipse-1")!);
		expect(v.view.gpuErrors()).toEqual([]);

		const whole = { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT };
		const places: Record<string, Rect> = {
			corner: { x0: 4, x1: 28, y0: 4, y1: 28 },
			top: { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: 3, y1: 15 },
			bottom: { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 15, y1: HEIGHT - 3 },
			left: { x0: 3, x1: 15, y0: HEIGHT - 300, y1: HEIGHT - 200 },
			right: { x0: WIDTH - 15, x1: WIDTH - 3, y0: HEIGHT - 300, y1: HEIGHT - 200 },
			farCorner: { x0: WIDTH - 28, x1: WIDTH - 4, y0: HEIGHT - 28, y1: HEIGHT - 4 },
			floor: { x0: WIDTH / 2 - 60, x1: WIDTH / 2 + 60, y0: HEIGHT - 160, y1: HEIGHT - 100 },
		};
		const unfaded = frames.get("Ellipse-0")!;
		/** How far a place of a frame is from the bare paper's tone: the most of red, green and blue's. */
		const offPaper = (frame: Uint8Array, r: Rect) =>
			Math.max(...seenIn(frame, r).colour.map((c, k) => Math.abs(c - [244, 238, 226][k])));
		/** Bare paper there, and not as the page is with no fade. */
		const bare = (name: string, at: string) => offPaper(frames.get(name)!, places[at]) < 14;
		/** Painted there as the page is with no fade. */
		const painted = (name: string, at: string) =>
			moved(frames.get(name)!, unfaded, places[at]) < 0.03;
		const said: string[] = [];
		for (const [at, r] of Object.entries(places))
			said.push(`with no fade, ${at} is ${offPaper(unfaded, r).toFixed(0)} off the paper's tone`);
		for (const shape of shapes)
			said.push(
				`${shape} at 0.4, off the paper's tone and moved from the page with no fade: ${Object.entries(
					places,
				)
					.map(
						([at, r]) =>
							`${at} ${offPaper(frames.get(shape)!, r).toFixed(0)} and ${moved(frames.get(shape)!, unfaded, r).toFixed(3)}`,
					)
					.join(", ")}`,
			);
		const report = () => said.join("\n");

		// No fade: the same frame whatever the shape, painted to every edge.
		for (const shape of shapes) {
			said.push(
				`bytes differing, ${shape} at 0 against Ellipse at 0: ${differing(unfaded, frames.get(`${shape}-0`)!)}`,
			);
			expect(differing(unfaded, frames.get(`${shape}-0`)!), report()).toBe(0);
		}
		for (const at of Object.keys(places))
			expect(offPaper(unfaded, places[at]), report()).toBeGreaterThan(20);

		// Each shape leaves its own part of the page bare, and paints the rest.
		const leaves: Record<string, { bare: string[]; painted: string[] }> = {
			Ellipse: {
				bare: ["corner", "top", "bottom", "left", "right", "farCorner"],
				painted: ["floor"],
			},
			Margins: {
				bare: ["corner", "top", "bottom", "left", "right", "farCorner"],
				painted: ["floor"],
			},
			Corners: {
				bare: ["corner", "farCorner"],
				painted: ["top", "bottom", "left", "right", "floor"],
			},
			Bands: {
				bare: ["corner", "top", "bottom", "farCorner"],
				painted: ["left", "right", "floor"],
			},
			Grounded: {
				bare: ["corner", "top"],
				painted: ["bottom", "floor"],
			},
		};
		for (const [shape, each] of Object.entries(leaves)) {
			for (const at of each.bare)
				expect(bare(shape, at), `${shape}, ${at}\n${report()}`).toBe(true);
			for (const at of each.painted)
				expect(painted(shape, at), `${shape}, ${at}\n${report()}`).toBe(true);
		}
		for (let i = 0; i < shapes.length; i++)
			for (let j = i + 1; j < shapes.length; j++) {
				const by = moved(frames.get(shapes[i])!, frames.get(shapes[j])!, whole);
				said.push(`${shapes[i]} against ${shapes[j]}, the frame's colour: ${by.toFixed(4)}`);
				expect(by, report()).toBeGreaterThan(0.004);
			}

		// From the selection: the picked block painted and the floor before it,
		// the far corner bare; with nothing picked, the first shape's page.
		const picked = frames.get("Selection")!;
		const box = onScreen(RED);
		const block = inset(box, 0.25);
		const before = { x0: block.x0, x1: block.x1, y0: box.y1 + 8, y1: box.y1 + 50 };
		said.push(
			`from the selection: the block's chroma ${seenIn(picked, block).chroma.toFixed(1)}, the floor before it ${seenIn(picked, before).chroma.toFixed(1)} (${seenIn(unfaded, before).chroma.toFixed(1)} with no fade), the far corner ${offPaper(picked, places.farCorner).toFixed(0)} off the paper's tone`,
			`bytes differing, Selection with nothing picked against Ellipse: ${differing(nothingPicked, frames.get("Ellipse")!)}`,
		);
		expect(seenIn(picked, block).chroma, report()).toBeGreaterThan(60);
		expect(seenIn(picked, before).chroma, report()).toBeGreaterThan(40);
		expect(offPaper(picked, places.farCorner), report()).toBeLessThan(14);
		expect(differing(nothingPicked, frames.get("Ellipse")!), report()).toBe(0);
		// And bare at the screen's edges near it, as every other shape is: the
		// floor before the block does not run into the frame's bottom.
		said.push(
			`from the selection: the bottom edge ${offPaper(picked, places.bottom).toFixed(0)} off the paper's tone, moved ${moved(picked, unfaded, places.floor).toFixed(3)} from no fade on the floor above it`,
		);
		expect(bare("Selection", "bottom"), report()).toBe(true);
		expect(painted("Selection", "floor"), report()).toBe(true);

		// All of the page: no colour and no line left, in any shape or ended any way.
		const names = [...unpicked, ...SKETCHBOOK_EDGE_STYLES.slice(1)].map((n) => `${n}-1`);
		for (const name of names) {
			const frame = frames.get(name)!;
			said.push(
				`${name}: ${coloured(frame)} pixels with colour in them, ${darker(frame, 0.7)} darker than 0.7`,
			);
			expect(coloured(frame), report()).toBe(0);
			expect(darker(frame, 0.7), report()).toBe(0);
		}
		// From the selection the block is as bare. The selection's own outline
		// is drawn over the page, and is blue: the block's red is what is counted.
		const red = (frame: Uint8Array) => {
			let n = 0;
			for (let y = block.y0; y < block.y1; y++)
				for (let x = block.x0; x < block.x1; x++) {
					const i = (y * WIDTH + x) * 4;
					if (frame[i] - Math.max(frame[i + 1], frame[i + 2]) > 40) n++;
				}
			return n;
		};
		said.push(
			`Selection-1: ${red(allFromPicked)} of the block's pixels red (${red(picked)} at 0.4), the floor before it ${offPaper(allFromPicked, before).toFixed(0)} off the paper's tone`,
		);
		expect(red(picked), report()).toBeGreaterThan(1000);
		expect(red(allFromPicked), report()).toBe(0);
		expect(offPaper(allFromPicked, before), report()).toBeLessThan(14);

		// More of it leaves less painted, at every step.
		const counts = steps.map((s) => coloured(frames.get(`Ellipse-at-${s}`)!));
		said.push(`pixels with colour in them at EdgeFade ${steps.join(", ")}: ${counts.join(", ")}`);
		for (let k = 1; k < counts.length; k++)
			expect(counts[k], report()).toBeLessThan(counts[k - 1] || 1);
		expect(counts[counts.length - 1], report()).toBe(0);
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "fades.txt"), report());
		v.view.destroy();
		await v.view.gone();
	}, 600_000);
});
