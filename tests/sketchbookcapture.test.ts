/**
 * SketchbookEffect drawn by the view on Dawn (sketchbook.ts, webgpu.ts): a
 * green floor, a red block, a dark block and a wall. Without the effect,
 * with Roswaal's own objects off, or at a level that draws none, the frame
 * is the very frame drawn before there was such an effect. With it, the
 * page: bare paper at the screen's edges, the selection alone in colour
 * when one is kept, and each style of hatching and of shading, each paper
 * and each edge its own.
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
	keepSelection: true,
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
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

	it("keeps the selection in colour, and not the floor under it", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene, 21);
		const lit = litFor(withEffect(lighting), v.features, true);
		const all = await v.drawn(lit);
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const picked = await v.again();
		// Pointed at and not picked: nothing is kept for it.
		v.view.setSelection(tintedOutline(rows[1], 105));
		const pointed = await v.again();
		v.view.setSelection(new Float32Array(0));
		const cleared = await v.again();
		// KeepSelection off: the selection changes nothing but its outline.
		await v.drawn(litFor(withEffect(lighting, { keepSelection: false }), v.features, true));
		v.view.setSelection(tintedOutline(rows[1], 255), new Set([7002]));
		const outlined = await v.again();
		expect(v.view.gpuErrors()).toEqual([]);
		savePng("selection-none", all);
		savePng("selection-kept", picked);
		savePng("selection-not-kept", outlined);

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
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "selection.txt"), said);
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
		expect(flat.chroma, said.join("\n")).toBeGreaterThan(wash.chroma + 5);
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
			frames.set(name, await v.drawn(litFor(withEffect(lighting, effect), v.features, true)));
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

		// Ink wash is the tones alone; a marker's colour is stronger than a
		// wash's; gouache is not thinned as a wash is, so its floor is darker.
		const laid = Object.fromEntries(
			SKETCHBOOK_SHADING_STYLES.map((style) => [style, seenIn(frames.get(style)!, floor)]),
		);
		said.push(
			`the floor's chroma: ${SKETCHBOOK_SHADING_STYLES.map((s) => `${s} ${laid[s].chroma.toFixed(1)}`).join(", ")}`,
			`the floor's luminance: ${SKETCHBOOK_SHADING_STYLES.map((s) => `${s} ${laid[s].luminance.toFixed(3)}`).join(", ")}`,
		);
		expect(laid.InkWash.chroma, said.join("\n")).toBeLessThan(laid.Wash.chroma * 0.5);
		expect(laid.Gouache.luminance, said.join("\n")).toBeLessThan(laid.Wash.luminance - 0.03);
		expect(laid.Marker.chroma, said.join("\n")).toBeGreaterThan(laid.Wash.chroma);
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "sheets.txt"), said.join("\n"));
		v.view.destroy();
		await v.view.gone();
	}, 480_000);
});
