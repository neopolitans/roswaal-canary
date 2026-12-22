/**
 * SketchbookEffect's regions (sketchbook.ts): which parts of the page are
 * painted in full colour and which are left a drawing, and how the two meet.
 * Selection PaintExcept: the selection left a drawing and the rest painted.
 * FocusShape: a ball about the point ahead, or a band of distances.
 * TransitionStyle and TransitionWidth: how the two meet at the selection,
 * a focus and DistanceFade; Automatic each as it was.
 * As settings: listed after the others and told to the shaders by their
 * place. On Dawn, drawn by the view over synthetic blocks: nothing picked
 * is Selection None's page to the byte; the selection's colour gone and the
 * rest as None paints it.
 *
 * SKETCHBOOK_REGIONS names a folder: sheets at 1920×1080 are written into it
 * as PNGs, with notes.txt (luminance, the page pass's GPU time). Not part of
 * the suite. With SKETCHBOOK_REGIONS_BASE naming a copy of an earlier
 * tree's `src`, its view draws the defaults and each earlier Selection to
 * compare against byte for byte, at 1920×1080 and 2732×2048.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
} from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FOCUS_SHAPES,
	SKETCHBOOK_SELECTION_STYLES,
	SKETCHBOOK_TRANSITION_STYLES,
	type SketchbookPasses,
	type SketchbookSettings,
	type SketchbookStamp,
	sketchbookHaloed,
	sketchbookKeeping,
	sketchbookSettings,
	sketchbookUniforms,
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
	readPostEffects,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneKind,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.SKETCHBOOK_REGIONS;
const BASE = process.env.SKETCHBOOK_REGIONS_BASE;
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const held: unknown[] = [];

async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		// Timestamps as the GPU gives them, not rounded to a tenth of a millisecond.
		const exact = (flags: string[]) => {
			const off = flags
				.filter((f) => f.startsWith("disable-dawn-features="))
				.map((f) => f.slice("disable-dawn-features=".length));
			return create([`disable-dawn-features=${["timestamp_quantization", ...off].join(",")}`]);
		};
		const gpu = await dawnGpu(exact, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter ? { gpu, globals, adapter } : null;
	} catch {
		return null;
	}
}
const found = await dawn();

// ---------------------------------------------------------------------------
// Frames.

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
					usage: usage | 0x01 | 0x04,
				});
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

async function pixels(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const all = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(all.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	if (texture.format.startsWith("bgra"))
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
	head.set([8, 2, 0, 0, 0], 8);
	const raw = Buffer.alloc((width * 3 + 1) * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++)
			raw.set(
				rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3),
				y * (width * 3 + 1) + 1 + x * 3,
			);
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

/** A line for the folder's notes. */
function note(text: string): void {
	if (!OUT) return;
	mkdirSync(OUT, { recursive: true });
	appendFileSync(path.join(OUT, "notes.txt"), `${text}\n`);
}

/** A 5×7 font for the sheets' labels. */
const GLYPHS: Record<string, number[]> = {
	A: [14, 17, 17, 31, 17, 17, 17],
	B: [30, 17, 17, 30, 17, 17, 30],
	C: [14, 17, 16, 16, 16, 17, 14],
	D: [30, 17, 17, 17, 17, 17, 30],
	E: [31, 16, 16, 30, 16, 16, 31],
	F: [31, 16, 16, 30, 16, 16, 16],
	G: [14, 17, 16, 23, 17, 17, 15],
	H: [17, 17, 17, 31, 17, 17, 17],
	I: [14, 4, 4, 4, 4, 4, 14],
	K: [17, 18, 20, 24, 20, 18, 17],
	L: [16, 16, 16, 16, 16, 16, 31],
	M: [17, 27, 21, 21, 17, 17, 17],
	N: [17, 17, 25, 21, 19, 17, 17],
	O: [14, 17, 17, 17, 17, 17, 14],
	P: [30, 17, 17, 30, 16, 16, 16],
	R: [30, 17, 17, 30, 20, 18, 17],
	S: [15, 16, 16, 14, 1, 1, 30],
	T: [31, 4, 4, 4, 4, 4, 4],
	U: [17, 17, 17, 17, 17, 17, 14],
	V: [17, 17, 17, 17, 17, 10, 4],
	W: [17, 17, 17, 21, 21, 21, 10],
	X: [17, 17, 10, 4, 10, 17, 17],
	Y: [17, 17, 10, 4, 4, 4, 4],
	Z: [31, 1, 2, 4, 8, 16, 31],
	"0": [14, 17, 19, 21, 25, 17, 14],
	"1": [4, 12, 4, 4, 4, 4, 14],
	"2": [14, 17, 1, 2, 4, 8, 31],
	"3": [31, 2, 4, 2, 1, 17, 14],
	"4": [2, 6, 10, 18, 31, 2, 2],
	"5": [31, 16, 30, 1, 1, 17, 14],
	"6": [6, 8, 16, 30, 17, 17, 14],
	"7": [31, 1, 2, 4, 8, 8, 8],
	"8": [14, 17, 17, 14, 17, 17, 14],
	"9": [14, 17, 17, 15, 1, 2, 12],
	".": [0, 0, 0, 0, 0, 12, 12],
	",": [0, 0, 0, 0, 12, 4, 8],
	"-": [0, 0, 0, 31, 0, 0, 0],
	":": [0, 12, 12, 0, 12, 12, 0],
	"/": [0, 1, 2, 4, 8, 16, 0],
	"(": [2, 4, 8, 8, 8, 4, 2],
	")": [8, 4, 2, 2, 2, 4, 8],
	" ": [0, 0, 0, 0, 0, 0, 0],
};

function label(rgba: Uint8Array, width: number, x0: number, y0: number, text: string): void {
	const scale = 2;
	const chars = text.toUpperCase().split("");
	const w = Math.min(chars.length * 6 * scale + 6, width - x0);
	for (let y = 0; y < 7 * scale + 8; y++)
		for (let x = 0; x < w; x++) rgba.set([255, 255, 255, 255], ((y0 + y) * width + x0 + x) * 4);
	chars.forEach((c, k) => {
		const g = GLYPHS[c] ?? GLYPHS[" "];
		for (let r = 0; r < 7; r++)
			for (let b = 0; b < 5; b++)
				if ((g[r] >> (4 - b)) & 1)
					for (let sy = 0; sy < scale; sy++)
						for (let sx = 0; sx < scale; sx++) {
							const x = x0 + 3 + k * 6 * scale + b * scale + sx;
							if (x < width)
								rgba.set([20, 20, 30, 255], ((y0 + 4 + r * scale + sy) * width + x) * 4);
						}
	});
}

/** A page's tile for a sheet: all of it at half its size, or a part of it at its own. */
interface Tile {
	page: Uint8Array;
	width: number;
	height: number;
	text: string;
	/** Left, top, width and height in the page; at its own size. Left out: the whole page, halved. */
	crop?: [number, number, number, number];
}

/** Tiles, `across` to a row, each the same size, labelled. */
function sheet(name: string, tiles: Tile[], across = 2): void {
	if (!OUT) return;
	const size = (t: Tile) => (t.crop ? [t.crop[2], t.crop[3]] : [t.width >> 1, t.height >> 1]);
	const [tw, th] = size(tiles[0]);
	const W = tw * across;
	const H = th * Math.ceil(tiles.length / across);
	const out = new Uint8Array(W * H * 4).fill(255);
	tiles.forEach((t, k) => {
		const left = (k % across) * tw;
		const top = Math.floor(k / across) * th;
		for (let y = 0; y < th; y++)
			for (let x = 0; x < tw; x++) {
				const o = ((top + y) * W + left + x) * 4;
				if (t.crop) {
					const s = ((t.crop[1] + y) * t.width + t.crop[0] + x) * 4;
					out.set(t.page.subarray(s, s + 4), o);
				} else
					for (let c = 0; c < 3; c++) {
						let sum = 0;
						for (const [dx, dy] of [
							[0, 0],
							[1, 0],
							[0, 1],
							[1, 1],
						])
							sum += t.page[((y * 2 + dy) * t.width + x * 2 + dx) * 4 + c];
						out[o + c] = sum >> 2;
					}
			}
		for (let y = 0; y < th; y++) out.set([60, 60, 60, 255], ((top + y) * W + left) * 4);
		for (let x = 0; x < tw; x++) out.set([60, 60, 60, 255], (top * W + left + x) * 4);
		label(out, W, left + 6, top + 6, t.text);
	});
	savePng(name, out, W, H);
}

// ---------------------------------------------------------------------------
// Scenes: synthetic, made of blocks.

interface Made {
	kind: SceneKind;
	axes: number[];
	at: number[];
	/** Red, green, blue, alpha from the least byte. */
	colour: number;
	size: number[];
}

const box = (size: number[], at: number[], colour: number, kind: SceneKind = "block"): Made => ({
	kind,
	axes: [size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]],
	at,
	colour,
	size,
});

/** A green floor, blocks of a few colours, a ball and a wall: the sky above them. The orange block (3) is what is picked. */
function blocks(): Made[] {
	return [
		box([400, 2, 400], [0, -1, 0], 0xff509a5a),
		box([6, 6, 6], [-9, 3, -8], 0xff2a2ad0),
		box([5, 10, 5], [7, 5, -12], 0xff181010),
		box([8, 4, 5], [1, 2, -2], 0xff3a8ac0),
		box([4, 4, 4], [-3, 2, 6], 0xffe0c040, "ball"),
		box([3, 7, 3], [14, 3.5, 2], 0xff8050b0),
		box([40, 14, 2], [-12, 7, -40], 0xffb0c0d8),
		box([3, 3, 3], [-16, 1.5, 4], 0xff3070e0),
	];
}
const PICKED = 3;

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const BLOCKS_AT = camera([0, 9, 26], [0, 3, -6]);

/**
 * A floor and a grid of posts, nine across and seven deep, eight studs apart:
 * a ball about a point ahead and a band of distances paint different posts.
 * Post (i, j) is made[1 + j * 9 + i], i from the left, j from the front.
 */
function posts(): Made[] {
	const colours = [0xff3a8ac0, 0xff4040d0, 0xffc07a30, 0xff50b050, 0xffb050b0];
	const made = [box([600, 2, 600], [0, -1, 0], 0xff8ab0c8)];
	for (let j = 0; j < 7; j++)
		for (let i = 0; i < 9; i++)
			made.push(box([2, 6, 2], [(i - 4) * 8, 3, -j * 8], colours[(i + j) % colours.length]));
	return made;
}
const POSTS_AT = camera([0, 14, 22], [0, 0, -16]);
const POST = (i: number, j: number) => 1 + j * 9 + i;

/** A made part's rectangle on the screen, from its eight corners. */
function onScreen(
	m: Made,
	at: Camera,
	W: number,
	H: number,
): { x0: number; x1: number; y0: number; y1: number } {
	const vp = multiply(
		perspective(FOV_Y, W / H, at.near, at.far, true, true),
		lookAt(at.eye, at.at),
	);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const p = [sx, sy, sz].map((s, a) => m.at[a] + (s * m.size[a]) / 2);
				const clip = [0, 1, 3].map(
					(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
				);
				xs.push((clip[0] / clip[2] / 2 + 0.5) * W);
				ys.push((0.5 - clip[1] / clip[2] / 2) * H);
			}
	return {
		x0: Math.ceil(Math.min(...xs)),
		x1: Math.floor(Math.max(...xs)),
		y0: Math.ceil(Math.min(...ys)),
		y1: Math.floor(Math.max(...ys)),
	};
}

async function placeOf(made: Made[]) {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const empty = () =>
		Object.fromEntries(
			SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	const kinds = empty();
	// Each made part's row and id, by its place in `made`.
	const rows: { row: Float32Array; id: number }[] = [];
	let id = 7000;
	for (const kind of SCENE_KINDS) {
		const of = made.map((m, k) => [m, k] as const).filter(([m]) => m.kind === kind);
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach(([m, k], j) => {
			const part = template.slice();
			const words = new Uint32Array(part.buffer);
			words[12] = m.colour >>> 0;
			words[13] = id;
			words[14] = plastic;
			part.set(m.axes, 0);
			part.set(m.at, 9);
			data.set(part, j * SCENE_STRIDE);
			rows[k] = { row: part, id: id++ };
		});
		kinds[kind] = { data, count: of.length };
	}
	const place: PlaceScene = {
		...scene,
		kinds,
		translucent: empty(),
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
		sketchStyles: undefined,
		sketchIgnore: undefined,
	};
	return { place, lighting: readLighting(doc), rows };
}

/** A SketchbookEffect at the class's defaults. */
const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	distanceFade: 0,
	selection: "None",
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
	seed: 0.37,
};

// ---------------------------------------------------------------------------
// Measures: luminance from 0 to 1 of the display's values.

const L = (p: Uint8Array, i: number) =>
	(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;

/** How far from grey a pixel is: its most of red, green and blue less its least, 0 to 1. */
const chroma = (p: Uint8Array, i: number) =>
	(Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2])) / 255;

type Within = (x: number, y: number) => boolean;
const inRect =
	(r: { x0: number; x1: number; y0: number; y1: number }): Within =>
	(x, y) =>
		x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

/** Mean luminance and mean chroma over the pixels `within` says. */
function seen(page: Uint8Array, w: number, h: number, within: Within) {
	let l = 0;
	let c = 0;
	let n = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			if (!within(x, y)) continue;
			const i = (y * w + x) * 4;
			l += L(page, i);
			c += chroma(page, i);
			n++;
		}
	return { luma: n ? l / n : 0, chroma: n ? c / n : 0, n };
}

/** The mean move in luminance between two frames, 0 to 255, over the pixels `within` says. */
function moved(a: Uint8Array, b: Uint8Array, w: number, h: number, within: Within = () => true) {
	let sum = 0;
	let n = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			if (!within(x, y)) continue;
			const i = (y * w + x) * 4;
			sum += Math.abs(L(a, i) - L(b, i)) * 255;
			n++;
		}
	return n ? sum / n : 0;
}

function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

// ---------------------------------------------------------------------------
// As settings.

const setting = (name: string) =>
	ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name) as unknown as {
		items: string[];
		default: string | number;
		min?: number;
		max?: number;
		description: string;
	};
const FRAME = {
	viewProjection: multiply(
		perspective(FOV_Y, 1.5, 0.5, 5000, true, true),
		lookAt([0, 9, 26], [0, 3, -6]),
	),
	eye: [0, 9, 26],
	sun: [0.3, 0.8, 0.4],
	width: 960,
	height: 640,
};

describe("SketchbookEffect's Selection PaintExcept, as a setting", () => {
	it("is listed after the others, None still the default", () => {
		expect(setting("Selection").items).toEqual(["None", "PaintOnly", "Ignore", "PaintExcept"]);
		expect(setting("Selection").default).toBe("None");
		expect([...SKETCHBOOK_SELECTION_STYLES]).toEqual(setting("Selection").items);
	});

	it("is told to the page as 3, and as nothing with nothing picked", () => {
		expect(sketchbookKeeping("PaintExcept", true)).toBe(3);
		expect(sketchbookKeeping("PaintExcept", false)).toBe(0);
		expect(sketchbookKeeping("PaintOnly", true)).toBe(1);
		expect(sketchbookKeeping("Ignore", true)).toBe(2);
		expect(sketchbookKeeping("None", true)).toBe(0);
		const told = sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, selection: "PaintExcept" }, FRAME, 3);
		expect(told[50]).toBe(3);
	});
});

describe("SketchbookEffect's FocusShape, as a setting", () => {
	it("is a ball by default, listed under Depth after InFocusRadius, and does nothing with no focus", () => {
		const shape = setting("FocusShape");
		expect(shape.items).toEqual(["Sphere", "Band"]);
		expect(shape.default).toBe("Sphere");
		expect([...SKETCHBOOK_FOCUS_SHAPES]).toEqual(shape.items);
		const depth = ROSWAAL_CLASSES.SketchbookEffect.categories?.find((c) => c.name === "Depth");
		expect(depth?.settings.slice(0, 3)).toEqual(["FocusDistance", "InFocusRadius", "FocusShape"]);
		expect(
			ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === "FocusShape")?.appliesWhen,
		).toEqual([{ setting: "FocusDistance", above: 0 }]);
		// An effect that says nothing of it: a ball.
		expect(sketchbookSettings(EFFECT).focusShape).toBe("Sphere");
		expect(sketchbookSettings({ ...EFFECT, focusShape: "Band" }).focusShape).toBe("Band");
	});

	it("is read from a place: a ball where it says nothing, a band where it says Band", () => {
		const text = (value: string) => {
			const bytes = new TextEncoder().encode(value);
			const out = new Uint8Array(4 + bytes.length);
			new DataView(out.buffer).setUint32(0, bytes.length, true);
			out.set(bytes, 4);
			return { type: 0x02, value: out };
		};
		const inst = (className: string, props: Record<string, unknown>, children: RbxInstance[]) =>
			({
				className,
				name: className,
				ref: className,
				props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
				children,
				parent: null,
			}) as unknown as RbxInstance;
		const lightingWith = (attrs: Record<string, { type: number; value: Uint8Array }>) =>
			inst("Lighting", {}, [
				inst(
					"Folder",
					{
						Tags: encodeTags([ROSWAAL_TAG]),
						AttributesSerialize: encodeAttributes(
							Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("SketchbookEffect"), ...attrs }).map(
								([name, v]) => ({ name, ...v }),
							),
						),
					},
					[],
				),
			]);
		expect(readPostEffects([lightingWith({})]).sketchbook?.focusShape).toBe("Sphere");
		expect(
			readPostEffects([lightingWith({ FocusShape: text("Band") })]).sketchbook?.focusShape,
		).toBe("Band");
	});

	it("tells the page the ball's middle, FocusDistance along the view's middle ray, and nothing for a band", () => {
		const told = (more: Partial<typeof SKETCHBOOK_DEFAULTS>) =>
			Array.from(sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...more }, FRAME).subarray(136, 140));
		expect(told({})).toEqual([0, 0, 0, 0]);
		expect(told({ focusDistance: 20, focusShape: "Band" })).toEqual([0, 0, 0, 0]);
		const ball = told({ focusDistance: 20 });
		const look = [0, 3 - 9, -6 - 26];
		const n = Math.hypot(...look);
		const middle = FRAME.eye.map((v, a) => v + (look[a] / n) * 20);
		for (let a = 0; a < 3; a++) expect(ball[a]).toBeCloseTo(middle[a], 3);
		expect(ball[3]).toBe(1);
		// The band's numbers as they were: the distance and the radius.
		const band = sketchbookUniforms(
			{ ...SKETCHBOOK_DEFAULTS, focusDistance: 20, inFocusRadius: 6, focusShape: "Band" },
			FRAME,
		);
		expect([band[85], band[86]]).toEqual([20, 6]);
	});
});

describe("SketchbookEffect's TransitionStyle and TransitionWidth, as settings", () => {
	it("are listed under Transitions, each border as it was by default", () => {
		expect(setting("TransitionStyle").items).toEqual([
			"Automatic",
			"Soft",
			"Ragged",
			"Hard",
			"Hatched",
		]);
		expect(setting("TransitionStyle").default).toBe("Automatic");
		expect([...SKETCHBOOK_TRANSITION_STYLES]).toEqual(setting("TransitionStyle").items);
		expect(setting("TransitionWidth")).toMatchObject({ default: 0.25, min: 0, max: 1 });
		expect(
			ROSWAAL_CLASSES.SketchbookEffect.categories?.find((c) => c.name === "Transitions")?.settings,
		).toEqual(["TransitionStyle", "TransitionWidth"]);
		expect(sketchbookSettings(EFFECT)).toMatchObject({
			transitionStyle: "Automatic",
			transitionWidth: 0.25,
		});
	});

	it("tells the page the style by its place and the width, and nothing for Automatic", () => {
		const told = (more: Partial<SketchbookSettings>, keeping: 0 | 1 | 2 | 3 = 0) =>
			Array.from(
				sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...more }, FRAME, keeping).subarray(140, 144),
			);
		expect(told({})).toEqual([0, 0, 0, 0]);
		expect(told({ transitionWidth: 0.7 })).toEqual([0, 0, 0, 0]);
		expect(told({ transitionStyle: "Soft", transitionWidth: 0.5 })).toEqual([1, 0.5, 0, 0]);
		expect(told({ transitionStyle: "Hatched", transitionWidth: 3 })).toEqual([4, 1, 0, 0]);
		// The selection's spread, where it is met by it: PaintOnly or PaintExcept, a style with a width.
		expect(told({ transitionStyle: "Ragged", transitionWidth: 0.5 }, 1)).toEqual([2, 0.5, 1, 0]);
		expect(told({ transitionStyle: "Ragged", transitionWidth: 0.5 }, 3)).toEqual([2, 0.5, 1, 0]);
		expect(told({ transitionStyle: "Ragged", transitionWidth: 0.5 }, 2)).toEqual([2, 0.5, 0, 0]);
		expect(told({ transitionStyle: "Hard", transitionWidth: 0.5 }, 1)).toEqual([3, 0.5, 0, 0]);
		const at = (more: Partial<SketchbookSettings>, keeping: 0 | 1 | 2 | 3) =>
			sketchbookHaloed({ ...SKETCHBOOK_DEFAULTS, ...more }, keeping);
		expect(at({}, 1)).toBe(false);
		expect(at({ transitionStyle: "Soft" }, 1)).toBe(true);
		expect(at({ transitionStyle: "Soft", transitionWidth: 0 }, 1)).toBe(false);
		expect(at({ transitionStyle: "Soft" }, 0)).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// On Dawn.

type Inner = {
	building: Set<string>;
	device: GPUDevice;
	sketch: { passes: SketchbookPasses } | null;
	sketchSized: { frame: GPUTexture } | null;
	depth: GPUTexture | null;
	frameVp: Float32Array | null;
};

describe.skipIf(!found)("SketchbookEffect's regions, drawn by the view on Dawn", () => {
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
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

	/** A view of made parts at Level 21: this tree's, or `from`'s (another tree's src). */
	async function viewOf(made: Made[], width: number, height: number, from?: string) {
		const module = (await import(
			from
				? `${from}/extensions/placeEditor/app/viewport/webgpu.ts`
				: "../src/extensions/placeEditor/app/viewport/webgpu.js"
		)) as { WebGpuView: new (aa: string) => WebGpuView };
		const { place, lighting, rows } = await placeOf(made);
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view = new module.WebGpuView("off");
		const stand = standInCanvas(width, height);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(place);
		const inner = view as unknown as Inner;
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown.device, shown.texture);
		};
		const lit = (effect?: Partial<SketchbookEffectSettings>): LightingParams =>
			litFor(
				effect
					? {
							...lighting,
							post: {
								...lighting.post,
								sketchbook: { ...EFFECT, ...effect } as SketchbookEffectSettings,
							},
						}
					: lighting,
				features,
				true,
				true,
			);
		const frame = async (at: Camera) => {
			view.draw(at);
			await view.settled();
		};
		return {
			view,
			inner,
			lighting,
			frame,
			read,
			/** Picks a made part by its place in `made`, or nothing. */
			pick(k: number | null) {
				if (k === null) view.setSelection(new Float32Array(0));
				else view.setSelection(tintedOutline(rows[k].row, 255), new Set([rows[k].id]));
			},
			/** The frame with an effect (or none), once nothing is left building and the hand is at rest. */
			async drawn(
				effect: Partial<SketchbookEffectSettings> | undefined,
				at: Camera,
			): Promise<Uint8Array> {
				view.setLighting(lit(effect));
				for (let round = 0; round < 8; round++) {
					for (let i = 0; i < 600 && (i < 2 || inner.building.size > 0); i++) {
						await frame(at);
						if (inner.building.size > 0) await new Promise((r) => setTimeout(r, 20));
					}
					await view.pipelinesReady();
					await frame(at);
					if (inner.building.size === 0) break;
				}
				for (let i = 0; i < 24; i++) await frame(at);
				return read();
			},
		};
	}

	it("leaves the selection alone a drawing under PaintExcept, and with nothing picked is None", {
		timeout: 600_000,
	}, async () => {
		const [W, H] = [960, 640];
		const made = blocks();
		const v = await viewOf(made, W, H);
		const none = await v.drawn({ selection: "None" }, BLOCKS_AT);
		const unpicked = await v.drawn({ selection: "PaintExcept" }, BLOCKS_AT);
		v.pick(PICKED);
		const outlined = await v.drawn({ selection: "None" }, BLOCKS_AT);
		const except = await v.drawn({ selection: "PaintExcept" }, BLOCKS_AT);
		const only = await v.drawn({ selection: "PaintOnly" }, BLOCKS_AT);
		expect(v.view.gpuErrors()).toEqual([]);
		const rect = onScreen(made[PICKED], BLOCKS_AT, W, H);
		// The block's middle, clear of its outline and of the floor round its corners.
		const [dx, dy] = [(rect.x1 - rect.x0) * 0.3, (rect.y1 - rect.y0) * 0.3];
		const inset = { x0: rect.x0 + dx, x1: rect.x1 - dx, y0: rect.y0 + dy, y1: rect.y1 - dy };
		const margin = { x0: rect.x0 - 40, x1: rect.x1 + 40, y0: rect.y0 - 40, y1: rect.y1 + 40 };
		const away: Within = (x, y) => !inRect(margin)(x, y);
		const said = [
			`PaintExcept with nothing picked against None: ${differing(none, unpicked)} bytes differ`,
			`the picked block, chroma: None ${seen(outlined, W, H, inRect(inset)).chroma.toFixed(3)}, PaintExcept ${seen(except, W, H, inRect(inset)).chroma.toFixed(3)}, PaintOnly ${seen(only, W, H, inRect(inset)).chroma.toFixed(3)}`,
			`away from it, chroma: None ${seen(outlined, W, H, away).chroma.toFixed(3)}, PaintExcept ${seen(except, W, H, away).chroma.toFixed(3)}, PaintOnly ${seen(only, W, H, away).chroma.toFixed(3)}; PaintExcept against None there ${moved(except, outlined, W, H, away).toFixed(3)} ΔL`,
		];
		note(said.join("\n"));
		const report = said.join("\n");
		expect(differing(none, unpicked), report).toBe(0);
		// The block: grey, as everything but it is under PaintOnly.
		expect(seen(except, W, H, inRect(inset)).chroma, report).toBeLessThan(
			seen(outlined, W, H, inRect(inset)).chroma * 0.4,
		);
		// Everything well away from it: as None paints it, to the byte.
		let off = 0;
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++)
				if (away(x, y))
					for (let c = 0; c < 4; c++)
						if (except[(y * W + x) * 4 + c] !== outlined[(y * W + x) * 4 + c]) off++;
		expect(off, report).toBe(0);
		expect(seen(only, W, H, away).chroma, report).toBeLessThan(
			seen(except, W, H, away).chroma * 0.5,
		);
		savePng("paintexcept-check", except, W, H);
		v.view.destroy();
	});

	it("paints a ball about the point ahead for a Sphere, and every distance for a Band", {
		timeout: 600_000,
	}, async () => {
		const [W, H] = [960, 640];
		const made = posts();
		const v = await viewOf(made, W, H);
		// The middle post of the fourth row is about 47 studs ahead.
		const ahead = Math.hypot(...[0, 3 - 14, -24 - 22]);
		const focus = { focusDistance: ahead, inFocusRadius: 7, edgeFade: 0 };
		const sphere = await v.drawn(focus, POSTS_AT);
		const band = await v.drawn({ ...focus, focusShape: "Band" }, POSTS_AT);
		const none = await v.drawn({ edgeFade: 0 }, POSTS_AT);
		expect(v.view.gpuErrors()).toEqual([]);
		const middleOf = (k: number) => {
			const r = onScreen(made[k], POSTS_AT, W, H);
			const [dx, dy] = [(r.x1 - r.x0) * 0.3, (r.y1 - r.y0) * 0.3];
			return inRect({ x0: r.x0 + dx, x1: r.x1 - dx, y0: r.y0 + dy, y1: r.y1 - dy });
		};
		// The middle post, in the ball and the band; one at the side the same
		// distance from the camera, in the band and not the ball; and the
		// front middle one, nearer than either.
		const centre = middleOf(POST(4, 3));
		const side = middleOf(POST(0, 2));
		const front = middleOf(POST(4, 0));
		const c = (page: Uint8Array, at: Within) => seen(page, W, H, at).chroma;
		const said = [
			`Focus ${ahead.toFixed(1)} studs, radius 7. Chroma of a post's middle (painted ≈ None's): ` +
				`centre None ${c(none, centre).toFixed(3)} Sphere ${c(sphere, centre).toFixed(3)} Band ${c(band, centre).toFixed(3)}; ` +
				`side None ${c(none, side).toFixed(3)} Sphere ${c(sphere, side).toFixed(3)} Band ${c(band, side).toFixed(3)}; ` +
				`front None ${c(none, front).toFixed(3)} Sphere ${c(sphere, front).toFixed(3)} Band ${c(band, front).toFixed(3)}`,
		];
		note(said.join("\n"));
		const report = said.join("\n");
		expect(c(sphere, centre), report).toBeGreaterThan(c(none, centre) * 0.8);
		expect(c(band, centre), report).toBeGreaterThan(c(none, centre) * 0.8);
		expect(c(band, side), report).toBeGreaterThan(c(none, side) * 0.8);
		expect(c(sphere, side), report).toBeLessThan(c(none, side) * 0.4);
		expect(c(sphere, front), report).toBeLessThan(c(none, front) * 0.4);
		expect(c(band, front), report).toBeLessThan(c(none, front) * 0.4);
		v.view.destroy();
	});

	it("leaves a wall just past a large ball's edge bare at Automatic, not in patches", {
		timeout: 600_000,
	}, async () => {
		// A wall facing the eye between it and a ball far bigger than the view,
		// as Cliffside Haven was drawn with (FocusDistance 496, InFocusRadius
		// 380), its middle 5% past where Automatic ends the ball. Its depth
		// hardly changes across it, so all of it is past the edge: a drawing.
		// The edge was broken by a noise in studs, and a wall lying within
		// that noise's reach was painted in screen-sized patches.
		const [W, H] = [960, 640];
		const v = await viewOf([box([200, 100, 2], [0, 6, -1], 0xff3a8ac0)], W, H);
		const at = camera([0, 6, 40], [0, 6, 0]);
		const radius = 300;
		const ahead = 431.2;
		const page = await v.drawn({ focusDistance: ahead, inFocusRadius: radius, edgeFade: 0 }, at);
		const none = await v.drawn({ edgeFade: 0 }, at);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		// In cells of 16 pixels, painted where its colour is half the plain page's or more.
		const CELL = 16;
		const colour = (px: Uint8Array, cx: number, cy: number) => {
			let sum = 0;
			for (let y = cy * CELL; y < (cy + 1) * CELL; y++)
				for (let x = cx * CELL; x < (cx + 1) * CELL; x++) {
					const i = (y * W + x) * 4;
					sum += Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
				}
			return sum / (CELL * CELL * 255);
		};
		let painted = 0;
		let cells = 0;
		// The middle of the frame, all wall, clear of the page's ragged rim.
		for (let cx = 10; cx < W / CELL - 10; cx++)
			for (let cy = 8; cy < H / CELL - 8; cy++) {
				cells++;
				if (colour(page, cx, cy) >= colour(none, cx, cy) * 0.5) painted++;
			}
		const report = `${painted} of ${cells} cells of the wall painted`;
		note(report);
		expect(painted / cells, report).toBeLessThan(0.02);
	});

	it("is each border as it was at Automatic, whatever the width", {
		timeout: 600_000,
	}, async () => {
		const [W, H] = [960, 640];
		const v = await viewOf(blocks(), W, H);
		v.pick(PICKED);
		const said: string[] = [];
		for (const [name, effect] of [
			["DistanceFade 30", { distanceFade: 30 }],
			["a ball, FocusDistance 30, radius 6", { focusDistance: 30, inFocusRadius: 6 }],
			["PaintOnly", { selection: "PaintOnly" }],
			["PaintExcept", { selection: "PaintExcept" }],
		] as [string, Partial<SketchbookEffectSettings>][]) {
			const before = await v.drawn(effect, BLOCKS_AT);
			const wide = await v.drawn(
				{ ...effect, transitionStyle: "Automatic", transitionWidth: 0.9 },
				BLOCKS_AT,
			);
			// Hard at the selection is its cut as it was.
			const hard =
				effect.selection !== undefined
					? await v.drawn({ ...effect, transitionStyle: "Hard", transitionWidth: 0.9 }, BLOCKS_AT)
					: before;
			said.push(
				`${name}: Automatic at width 0.9 ${differing(before, wide)} bytes differ; Hard ${differing(before, hard)}`,
			);
			expect(differing(before, wide), said.join("\n")).toBe(0);
			expect(differing(before, hard), said.join("\n")).toBe(0);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	});

	it("meets a ball's drawing each style its own way", { timeout: 600_000 }, async () => {
		const [W, H] = [960, 640];
		const v = await viewOf(posts(), W, H);
		const ahead = Math.hypot(...[0, 3 - 14, -24 - 22]);
		const focus = { focusDistance: ahead, inFocusRadius: 10, edgeFade: 0 };
		const none = await v.drawn({ edgeFade: 0 }, POSTS_AT);
		const pages = new Map<string, Uint8Array>();
		for (const transitionStyle of SKETCHBOOK_TRANSITION_STYLES)
			pages.set(
				transitionStyle,
				await v.drawn({ ...focus, transitionStyle, transitionWidth: 0.3 }, POSTS_AT),
			);
		expect(v.view.gpuErrors()).toEqual([]);
		// Each pixel's chroma against the unfocused page's, where that has colour: 1 painted, 0 not.
		const share = (page: Uint8Array) => {
			let partway = 0;
			let painted = 0;
			let n = 0;
			for (let i = 0; i < page.length; i += 4) {
				// The posts' strong colours alone: bare paper is about a fifth of theirs.
				const c = chroma(none, i);
				if (c < 0.3) continue;
				const r = chroma(page, i) / c;
				if (r > 0.35 && r < 0.75) partway++;
				if (r >= 0.75) painted++;
				n++;
			}
			return { partway: partway / n, painted: painted / n };
		};
		const said: string[] = [];
		const of = new Map<string, { partway: number; painted: number }>();
		for (const [name, page] of pages) {
			of.set(name, share(page));
			said.push(
				`${name}: ${(share(page).painted * 100).toFixed(1)}% of coloured pixels painted, ${(share(page).partway * 100).toFixed(1)}% partway; moved ${moved(page, pages.get("Automatic") as Uint8Array, W, H).toFixed(2)} ΔL from Automatic`,
			);
		}
		const report = said.join("\n");
		note(
			`Each TransitionStyle at a ball (FocusDistance ${ahead.toFixed(1)}, radius 10, width 0.3), 960×640:\n${report}`,
		);
		const get = (k: string) => of.get(k) as { partway: number; painted: number };
		// Soft the most partway, Hard and Hatched (the colour cut) the least.
		expect(get("Soft").partway, report).toBeGreaterThan(get("Hard").partway * 2);
		expect(get("Soft").partway, report).toBeGreaterThan(get("Ragged").partway);
		// Each its own page.
		const names = [...pages.keys()];
		for (let a = 0; a < names.length; a++)
			for (let b = a + 1; b < names.length; b++)
				expect(
					moved(pages.get(names[a]) as Uint8Array, pages.get(names[b]) as Uint8Array, W, H),
					`${names[a]} against ${names[b]}\n${report}`,
				).toBeGreaterThan(0.05);
		// Hatched: the pen carried past the colour, darker there than Hard's drawing.
		const pastColour = (x: number, y: number) => {
			const i = (y * W + x) * 4;
			const hard = pages.get("Hard") as Uint8Array;
			return chroma(none, i) > 0.3 && chroma(hard, i) < chroma(none, i) * 0.3;
		};
		const hatchedPast = seen(pages.get("Hatched") as Uint8Array, W, H, pastColour).luma;
		const hardPast = seen(pages.get("Hard") as Uint8Array, W, H, pastColour).luma;
		said.push(`past the colour: Hatched L ${hatchedPast.toFixed(3)}, Hard ${hardPast.toFixed(3)}`);
		expect(hatchedPast, said.join("\n")).toBeLessThan(hardPast - 0.005);
		v.view.destroy();
	});

	it("meets the selection's drawing a width out from it", { timeout: 600_000 }, async () => {
		const [W, H] = [960, 640];
		const made = blocks();
		const v = await viewOf(made, W, H);
		v.pick(PICKED);
		const only = await v.drawn({ selection: "PaintOnly" }, BLOCKS_AT);
		const onlySoft = await v.drawn(
			{ selection: "PaintOnly", transitionStyle: "Soft", transitionWidth: 0.25 },
			BLOCKS_AT,
		);
		const except = await v.drawn({ selection: "PaintExcept" }, BLOCKS_AT);
		const exceptSoft = await v.drawn(
			{ selection: "PaintExcept", transitionStyle: "Soft", transitionWidth: 0.25 },
			BLOCKS_AT,
		);
		expect(v.view.gpuErrors()).toEqual([]);
		// The floor just below the block, and the floor far to the left.
		const r = onScreen(made[PICKED], BLOCKS_AT, W, H);
		const below = inRect({ x0: r.x0, x1: r.x1, y0: r.y1 + 6, y1: r.y1 + 40 });
		const far = inRect({ x0: 20, x1: 140, y0: H - 140, y1: H - 60 });
		const c = (page: Uint8Array, at: Within) => seen(page, W, H, at).chroma;
		const said = [
			`floor below the block, chroma: PaintOnly ${c(only, below).toFixed(3)}, Soft ${c(onlySoft, below).toFixed(3)}; PaintExcept ${c(except, below).toFixed(3)}, Soft ${c(exceptSoft, below).toFixed(3)}`,
			`floor far to the left, chroma: PaintOnly ${c(only, far).toFixed(3)}, Soft ${c(onlySoft, far).toFixed(3)}; PaintExcept ${c(except, far).toFixed(3)}, Soft ${c(exceptSoft, far).toFixed(3)}`,
		];
		const report = said.join("\n");
		note(report);
		expect(c(onlySoft, below), report).toBeGreaterThan(c(only, below) + 0.05);
		expect(c(exceptSoft, below), report).toBeLessThan(c(except, below) - 0.05);
		expect(Math.abs(c(onlySoft, far) - c(only, far)), report).toBeLessThan(0.01);
		expect(Math.abs(c(exceptSoft, far) - c(except, far)), report).toBeLessThan(0.01);
		v.view.destroy();
	});

	it("does not swim where regions meet as the camera slides, in any style", {
		timeout: 1_800_000,
	}, async () => {
		const [W, H] = [960, 640];
		const ahead = Math.hypot(...[0, 3 - 14, -24 - 22]);
		const said = [
			"Motion: 6 frames as the camera slides sideways (the view's own moving frames), 960×640, width 0.3. ΔL: luminance 0–255, mean over the last three frame pairs, over the whole frame. Each style against Automatic, the border as it was.",
		];
		const scenes: [
			string,
			Made[],
			(x: number) => Camera,
			Partial<SketchbookEffectSettings>,
			number | null,
		][] = [
			[
				"an even floor, a ball 40 studs ahead, radius 12 (the ball goes with the camera)",
				[box([4000, 2, 4000], [0, -1, 0], 0xff3a80c0)],
				(x) => camera([x, 30, 18], [x, 0, -14]),
				// No hatching: Hatched's strokes are the place's, and slide with the floor as any do.
				{ focusDistance: 40, inFocusRadius: 12, lineWidth: 0, hatchStyle: "None" },
				null,
			],
			[
				"the posts, a ball at the fourth row, radius 10 (the posts cross its edge)",
				posts(),
				(x) => camera([x, 14, 22], [x, 0, -16]),
				{ focusDistance: ahead, inFocusRadius: 10 },
				null,
			],
			[
				"the blocks, PaintOnly, the orange block picked (the meeting goes with it)",
				blocks(),
				(x) => camera([x, 9, 26], [x, 3, -6]),
				{ selection: "PaintOnly" },
				PICKED,
			],
		];
		for (const [name, made, at, effect, picked] of scenes) {
			const v = await viewOf(made, W, H);
			v.pick(picked);
			const result = new Map<string, number>();
			for (const transitionStyle of SKETCHBOOK_TRANSITION_STYLES) {
				await v.drawn({ ...effect, edgeFade: 0, transitionStyle, transitionWidth: 0.3 }, at(0));
				const list: Uint8Array[] = [];
				for (let k = 0; k < 6; k++) {
					await v.frame(at(0.4 * (k + 1)));
					list.push(await v.read());
				}
				const pairs = list.slice(1).map((f, k) => moved(list[k], f, W, H));
				result.set(transitionStyle, pairs.slice(2).reduce((a, b) => a + b, 0) / 3);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			said.push(`${name}: ${[...result].map(([k, d]) => `${k} ${d.toFixed(3)}`).join(", ")}`);
			const base = result.get("Automatic") as number;
			for (const [style, late] of result)
				expect(late, `${name}, ${style}\n${said.join("\n")}`).toBeLessThan(base * 1.15 + 0.3);
		}
		note(said.join("\n"));
	});

	// -------------------------------------------------------------------------
	// For the folder: sheets, byte for byte against an earlier tree.

	it.skipIf(!OUT)("draws the PaintExcept sheet", { timeout: 1_800_000 }, async () => {
		const [W, H] = [1920, 1080];
		const v = await viewOf(blocks(), W, H);
		v.pick(PICKED);
		const tiles: Tile[] = [];
		for (const selection of ["None", "PaintOnly", "Ignore", "PaintExcept"] as const)
			tiles.push({
				page: await v.drawn({ selection }, BLOCKS_AT),
				width: W,
				height: H,
				text: `Selection ${selection}, the orange block picked`,
			});
		sheet("selection-paintexcept", tiles);
		v.view.destroy();
	});

	it.skipIf(!OUT)("draws the Sphere and Band sheet", { timeout: 1_800_000 }, async () => {
		const [W, H] = [1920, 1080];
		const v = await viewOf(posts(), W, H);
		const ahead = Math.hypot(...[0, 3 - 14, -24 - 22]);
		const tiles: Tile[] = [];
		const lines = [
			`Focus: FocusDistance ${ahead.toFixed(1)} (the middle post of the fourth row), EdgeFade 0. Whole-frame mean L / chroma.`,
		];
		for (const radius of [4, 10, 20])
			for (const focusShape of ["Sphere", "Band"] as const) {
				const page = await v.drawn(
					{ focusDistance: ahead, inFocusRadius: radius, focusShape, edgeFade: 0 },
					POSTS_AT,
				);
				const all = seen(page, W, H, () => true);
				lines.push(
					`${focusShape}, radius ${radius}: L ${all.luma.toFixed(3)}, chroma ${all.chroma.toFixed(3)}`,
				);
				tiles.push({ page, width: W, height: H, text: `${focusShape}, InFocusRadius ${radius}` });
			}
		sheet("focus-sphere-band", tiles);
		note(lines.join("\n"));
		v.view.destroy();
	});

	it.skipIf(!OUT)("draws the TransitionStyle sheets", { timeout: 3_600_000 }, async () => {
		const [W, H] = [1920, 1080];
		const lines = ["", "TransitionStyle sheets, 1920×1080. Whole-frame mean L / chroma."];
		const styles = SKETCHBOOK_TRANSITION_STYLES.filter((t) => t !== "Automatic");
		const widths = [0.1, 0.25, 0.5];
		const v = await viewOf(posts(), W, H);
		const ahead = Math.hypot(...[0, 3 - 14, -24 - 22]);
		// The middle third of the page, at its own size: where the ball's edge is.
		const middle: Tile["crop"] = [480, 270, 960, 540];
		const runs: [string, Partial<SketchbookEffectSettings>][] = [
			["focus", { focusDistance: ahead, inFocusRadius: 10, edgeFade: 0 }],
			["distance", { distanceFade: 45, edgeFade: 0 }],
		];
		for (const [kind, effect] of runs) {
			const automatic = await v.drawn(effect, POSTS_AT);
			for (const transitionStyle of styles) {
				const tiles: Tile[] = [
					{ page: automatic, width: W, height: H, text: `${kind}, Automatic` },
					{ page: automatic, width: W, height: H, text: "Automatic, 1:1", crop: middle },
				];
				for (const transitionWidth of widths) {
					const page = await v.drawn({ ...effect, transitionStyle, transitionWidth }, POSTS_AT);
					const all = seen(page, W, H, () => true);
					lines.push(
						`${kind}, ${transitionStyle}, width ${transitionWidth}: L ${all.luma.toFixed(3)}, chroma ${all.chroma.toFixed(3)}`,
					);
					tiles.push({
						page,
						width: W,
						height: H,
						text: `${transitionStyle}, width ${transitionWidth}`,
					});
					tiles.push({ page, width: W, height: H, text: "1:1", crop: middle });
				}
				sheet(`transition-${kind}-${transitionStyle}`, tiles);
			}
		}
		v.view.destroy();
		const b = await viewOf(blocks(), W, H);
		b.pick(PICKED);
		for (const selection of ["PaintOnly", "PaintExcept"] as const) {
			const tiles: Tile[] = [
				{
					page: await b.drawn({ selection }, BLOCKS_AT),
					width: W,
					height: H,
					text: `${selection}, Automatic`,
				},
			];
			for (const transitionStyle of styles) {
				const page = await b.drawn(
					{ selection, transitionStyle, transitionWidth: 0.25 },
					BLOCKS_AT,
				);
				const all = seen(page, W, H, () => true);
				lines.push(
					`${selection}, ${transitionStyle}, width 0.25: L ${all.luma.toFixed(3)}, chroma ${all.chroma.toFixed(3)}`,
				);
				tiles.push({ page, width: W, height: H, text: `${selection}, ${transitionStyle}, 0.25` });
			}
			const wide = await b.drawn(
				{ selection, transitionStyle: "Soft", transitionWidth: 0.6 },
				BLOCKS_AT,
			);
			tiles.push({ page: wide, width: W, height: H, text: `${selection}, Soft, 0.6` });
			sheet(`transition-selection-${selection}`, tiles);
		}
		b.view.destroy();
		// At an iPad's size.
		const [IW, IH] = [2732, 2048];
		const ipad = await viewOf(posts(), IW, IH);
		const tiles: Tile[] = [];
		for (const transitionStyle of ["Automatic", "Ragged", "Hatched", "Soft"] as const) {
			const page = await ipad.drawn(
				{
					focusDistance: ahead,
					inFocusRadius: 10,
					edgeFade: 0,
					transitionStyle,
					transitionWidth: 0.25,
				},
				POSTS_AT,
			);
			tiles.push({ page, width: IW, height: IH, text: `${transitionStyle}, 2732x2048` });
		}
		sheet("transition-ipad", tiles);
		ipad.view.destroy();
		note(lines.join("\n"));
	});

	it.skipIf(!OUT)("times the page pass", { timeout: 1_800_000 }, async () => {
		const lines = [
			"",
			"The page pass's GPU time (and the spread's three passes, where drawn), Dawn, timestamp queries, median of 60 frames after 20 (the blocks, the effect's defaults beside what is named; a selection mask of a rectangle in the middle where named).",
			"| Settings | 1920×1080 | 2732×2048 |",
			"|---|---|---|",
		];
		const configs: [string, Partial<SketchbookSettings>, boolean][] = [
			["the defaults", {}, false],
			["Selection PaintOnly", { selection: "PaintOnly" }, true],
			["Selection PaintExcept", { selection: "PaintExcept" }, true],
			[
				"focus Band (FocusDistance 20, radius 6)",
				{ focusDistance: 20, inFocusRadius: 6, focusShape: "Band" },
				false,
			],
			["focus Sphere", { focusDistance: 20, inFocusRadius: 6 }, false],
			...(["Soft", "Ragged", "Hard", "Hatched"] as const).map(
				(transitionStyle) =>
					[
						`${transitionStyle}: Sphere, DistanceFade 40, PaintExcept`,
						{
							focusDistance: 20,
							inFocusRadius: 6,
							distanceFade: 40,
							selection: "PaintExcept",
							transitionStyle,
							transitionWidth: 0.25,
						},
						true,
					] as [string, Partial<SketchbookSettings>, boolean],
			),
		];
		const times = new Map<string, string[]>();
		for (const [width, height] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(blocks(), width, height);
			await v.drawn({}, BLOCKS_AT);
			const { device } = v.inner;
			const sized = v.inner.sketchSized;
			if (!device.features.has("timestamp-query") || !sized || !v.inner.depth || !v.inner.frameVp) {
				note("No timestamp queries on this adapter.");
				return;
			}
			const { SketchbookPasses } = await import(
				"../src/extensions/placeEditor/app/viewport/sketchbook.js"
			);
			const passes = new SketchbookPasses(device, "rgba8unorm");
			const target = device.createTexture({
				size: [width, height],
				format: "rgba8unorm",
				usage: 0x10,
			});
			// A mask: a rectangle in the middle of the page, as a selection's.
			const mask = device.createTexture({
				size: [width, height],
				format: "r8unorm",
				usage: 0x04 | 0x02,
			});
			const texels = new Uint8Array(width * height);
			for (let y = Math.round(height * 0.4); y < Math.round(height * 0.6); y++)
				texels.fill(255, y * width + Math.round(width * 0.4), y * width + Math.round(width * 0.6));
			device.queue.writeTexture({ texture: mask }, texels, { bytesPerRow: width }, [width, height]);
			// A query set of each settings' own: one a pass leaves unwritten reads as zero.
			let queries = device.createQuerySet({ type: "timestamp", count: 8 });
			const resolved = device.createBuffer({ size: 64, usage: 0x200 | 0x04 });
			const back = device.createBuffer({ size: 64, usage: 0x08 | 0x01 });
			const slot: Record<string, number> = { page: 0, seed: 2, spreadAcross: 4, spreadDown: 6 };
			const stamp: SketchbookStamp = (pass) =>
				pass in slot
					? {
							querySet: queries,
							beginningOfPassWriteIndex: slot[pass],
							endOfPassWriteIndex: slot[pass] + 1,
						}
					: undefined;
			const from = {
				colour: sized.frame.createView(),
				depth: v.inner.depth.createView({ aspect: "depth-only" }),
			};
			const about = {
				viewProjection: v.inner.frameVp.slice(),
				eye: BLOCKS_AT.eye,
				sun: v.lighting.sun,
				width,
				height,
			};
			for (const [name, more, picked] of configs) {
				queries.destroy();
				queries = device.createQuerySet({ type: "timestamp", count: 8 });
				const settings = { ...sketchbookSettings(EFFECT), ...more };
				const page: number[] = [];
				const spread: number[] = [];
				for (let i = 0; i < 80; i++) {
					const encoder = device.createCommandEncoder();
					passes.draw(
						encoder,
						from,
						target.createView(),
						settings,
						about,
						picked ? { mask: mask.createView() } : null,
						stamp,
					);
					encoder.resolveQuerySet(queries, 0, 8, resolved, 0);
					encoder.copyBufferToBuffer(resolved, 0, back, 0, 64);
					device.queue.submit([encoder.finish()]);
					await back.mapAsync(0x01);
					const t = new BigInt64Array(back.getMappedRange().slice(0));
					back.unmap();
					if (i < 20) continue;
					page.push(Number(t[1] - t[0]) / 1e6);
					spread.push(t[3] > t[2] ? Number(t[3] - t[2] + t[5] - t[4] + t[7] - t[6]) / 1e6 : 0);
				}
				const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
				const ms = median(page);
				const sp = median(spread);
				times.set(name, [
					...(times.get(name) ?? []),
					`${ms.toFixed(3)} ms${sp > 0 ? ` (+ spread ${sp.toFixed(3)} ms)` : ""}`,
				]);
			}
			mask.destroy();
			passes.destroy();
			v.view.destroy();
		}
		for (const [name] of configs)
			lines.push(`| ${name} | ${(times.get(name) ?? []).join(" | ")} |`);
		note(lines.join("\n"));
	});

	it.skipIf(!BASE)(
		"draws the earlier tree's frames byte for byte at the defaults and with each earlier Selection",
		{ timeout: 3_600_000 },
		async () => {
			for (const [width, height] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const base = await viewOf(blocks(), width, height, BASE);
				const ours = await viewOf(blocks(), width, height);
				// Each: a name, the effect, whether the block is picked, and what this
				// tree is told beside the effect to draw as the earlier did.
				const runs: [
					string,
					Partial<SketchbookEffectSettings> | undefined,
					boolean,
					Partial<SketchbookEffectSettings>?,
				][] = [
					["no effect", undefined, false],
					["the effect at its defaults", {}, false],
					["no effect, the block picked", undefined, true],
					["the defaults, the block picked", {}, true],
					["Selection PaintOnly, picked", { selection: "PaintOnly" }, true],
					["Selection Ignore, picked", { selection: "Ignore" }, true],
					[
						"Selection PaintOnly, EdgeFadeShape Selection",
						{ selection: "PaintOnly", edgeFadeShape: "Selection", edgeFade: 0.45 },
						true,
					],
					["DistanceFade 30", { distanceFade: 30 }, false],
					[
						"FocusDistance 18, InFocusRadius 6, FocusShape Band",
						{ focusDistance: 18, inFocusRadius: 6 },
						false,
						{ focusShape: "Band" },
					],
					[
						"FocusDistance 30, InFocusRadius 2, DistanceFade 40, FocusShape Band",
						{ focusDistance: 30, inFocusRadius: 2, distanceFade: 40 },
						false,
						{ focusShape: "Band" },
					],
				];
				let same = 0;
				for (const [name, effect, picked, more] of runs) {
					base.pick(picked ? PICKED : null);
					ours.pick(picked ? PICKED : null);
					const a = await base.drawn(effect, BLOCKS_AT);
					const b = await ours.drawn(effect && { ...effect, ...more }, BLOCKS_AT);
					const by = differing(a, b);
					if (by === 0) same++;
					else note(`NOT byte-identical ${width}×${height}, ${name}: ${by} bytes differ`);
					expect(by, `${width}×${height}, ${name}`).toBe(0);
				}
				note(
					`byte-identical ${width}×${height}: ${same} of ${runs.length} (${runs.map((r) => r[0]).join("; ")})`,
				);
				base.view.destroy();
				ours.view.destroy();
			}
		},
	);
});
