/**
 * SketchbookEffect's line controls and per-part looks (sketchStrokes.ts,
 * sketchbook.ts's SketchbookSlotTable, webgpu.ts): how a part's look is
 * worked out (its SketchbookStyle overrides, its material's
 * SketchbookMaterialProperties, the effect's own settings), the strokes'
 * chains and joins, and on Dawn, drawn by the view: no stroke and the frame
 * the one drawn before at the defaults; each control changing the lines and
 * nothing else; the cascade, Keep and Paint.
 *
 * SKETCHBOOK_STROKES names a folder: sheets of each control and the cascade
 * at 1920×1080 and 2732×2048 are written into it as PNGs, with notes.txt
 * (luminance, GPU time, motion). Not part of the suite. With
 * SKETCHBOOK_STROKES_BASE naming a copy of an earlier tree's `src` (git
 * archive), its view draws the same frames to compare against byte for byte.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { RoswaalValue } from "../src/core/rbx/roswaalObjects.js";
import { meshFor } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_KEPT_SLOT,
	SKETCHBOOK_LINE_STYLES,
	SKETCHBOOK_SLOT_FLOATS,
	type SketchbookSettings,
	SketchbookSlotTable,
	sketchbookLineControls,
	sketchbookLinesWhole,
	sketchbookPageWgsl,
	sketchbookSlots,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	chainsOf,
	JOIN_FLOATS,
	runsWithin,
	SEGMENT_FLOATS,
	SketchStrokes,
	segmentTable,
	strokeJoins,
	strokeKept,
	unitChains,
} from "../src/extensions/placeEditor/app/viewport/sketchStrokes.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
	sketchbookStyleOf,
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

const OUT = process.env.SKETCHBOOK_STROKES;
const BASE = process.env.SKETCHBOOK_STROKES_BASE;
const PICK = process.env.SKETCHBOOK_STROKES_PICK?.split(",").map((s) => s.trim());
const wants = (what: string) => !PICK || PICK.includes(what);
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const held: unknown[] = [];

async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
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

async function readBack(
	device: GPUDevice,
	texture: GPUTexture,
	bytes: number,
	aspect?: GPUTextureAspect,
): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * bytes) / 256) * 256;
	const buffer = device.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer(
		{ texture, ...(aspect ? { aspect } : {}) },
		{ buffer, bytesPerRow: row },
		[texture.width, texture.height],
	);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const all = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * bytes);
	for (let y = 0; y < texture.height; y++)
		out.set(all.subarray(y * row, y * row + texture.width * bytes), y * texture.width * bytes);
	return out;
}

async function pixels(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const out = await readBack(device, texture, 4);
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
	const file = path.join(OUT, `${name}.png`);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(
		file,
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

/** A line for the folder's notes, kept as each test writes it. */
function note(text: string): void {
	if (!OUT) return;
	mkdirSync(OUT, { recursive: true });
	appendFileSync(path.join(OUT, "notes.txt"), `${text}\n`);
}

// ---------------------------------------------------------------------------
// Sheets: crops at 1:1 (or larger), each with a label.

/** A 5×7 font, each glyph seven rows of five bits. */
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
	J: [7, 2, 2, 2, 2, 18, 12],
	K: [17, 18, 20, 24, 20, 18, 17],
	L: [16, 16, 16, 16, 16, 16, 31],
	M: [17, 27, 21, 21, 17, 17, 17],
	N: [17, 17, 25, 21, 19, 17, 17],
	O: [14, 17, 17, 17, 17, 17, 14],
	P: [30, 17, 17, 30, 16, 16, 16],
	Q: [14, 17, 17, 17, 21, 18, 13],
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
	"%": [24, 25, 2, 4, 8, 19, 3],
	"-": [0, 0, 0, 31, 0, 0, 0],
	":": [0, 12, 12, 0, 12, 12, 0],
	";": [0, 12, 12, 0, 12, 4, 8],
	"/": [0, 1, 2, 4, 8, 16, 0],
	"=": [0, 0, 31, 0, 31, 0, 0],
	"(": [2, 4, 8, 8, 8, 4, 2],
	")": [8, 4, 2, 2, 2, 4, 8],
	"+": [0, 4, 4, 31, 4, 4, 0],
	">": [8, 4, 2, 1, 2, 4, 8],
	" ": [0, 0, 0, 0, 0, 0, 0],
};

function label(rgba: Uint8Array, width: number, x0: number, y0: number, text: string): void {
	const scale = 2;
	const chars = text.toUpperCase().split("");
	const w = Math.min(chars.length * 6 * scale + 6, width - x0);
	const h = 7 * scale + 8;
	for (let y = 0; y < h; y++)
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

interface Tile {
	page: Uint8Array;
	text: string;
	/** The crop's left, top, width and height in the page. */
	crop: [number, number, number, number];
	/** How many times larger the crop is drawn. */
	zoom?: number;
}

/** Tiles in a grid, `across` to a row, each its crop at its zoom, labelled. */
function contact(name: string, tiles: Tile[], across: number, pageWidth: number): void {
	const tw = tiles[0].crop[2] * (tiles[0].zoom ?? 1);
	const th = tiles[0].crop[3] * (tiles[0].zoom ?? 1);
	const rows = Math.ceil(tiles.length / across);
	const W = tw * across;
	const H = th * rows;
	const out = new Uint8Array(W * H * 4).fill(255);
	tiles.forEach((t, k) => {
		const [cx, cy, cw, ch] = t.crop;
		const z = t.zoom ?? 1;
		const left = (k % across) * tw;
		const top = Math.floor(k / across) * th;
		for (let y = 0; y < ch * z; y++)
			for (let x = 0; x < cw * z; x++) {
				const s = ((cy + Math.floor(y / z)) * pageWidth + cx + Math.floor(x / z)) * 4;
				out.set(t.page.subarray(s, s + 4), ((top + y) * W + left + x) * 4);
			}
		for (let y = 0; y < th; y++) out.set([60, 60, 60, 255], ((top + y) * W + left) * 4);
		for (let x = 0; x < tw; x++) out.set([60, 60, 60, 255], (top * W + left + x) * 4);
		if (t.text.trim()) label(out, W, left + 6, top + 6, t.text);
	});
	savePng(name, out, W, H);
}

// ---------------------------------------------------------------------------
// Scenes.

interface Made {
	kind: SceneKind;
	axes: number[];
	at: number[];
	colour: number;
	/** The Models it is in, innermost first, by name: for the cascade. */
	models?: string[];
	material?: string;
	name?: string;
	/** Its SketchbookStyle overrides, a part's and its Models' as one set: see SketchStyles. */
	style?: Record<string, RoswaalValue>;
	/** The SketchbookIgnore tag. */
	tagged?: boolean;
}

/** A block: leaned about z, then turned about y. */
const box = (size: number[], at: number[], colour: number, lean = 0, turn = 0): Made => {
	const [c, s] = [Math.cos(lean), Math.sin(lean)];
	const [ct, st] = [Math.cos(turn), Math.sin(turn)];
	const ty = (v: number[]) => [v[0] * ct + v[2] * st, v[1], -v[0] * st + v[2] * ct];
	return {
		kind: "block",
		axes: [
			...ty([size[0] * c, size[0] * s, 0]),
			...ty([-size[1] * s, size[1] * c, 0]),
			...ty([0, 0, size[2]]),
		],
		at,
		colour,
	};
};
const shaped = (kind: SceneKind, size: number[], at: number[], colour: number, turn = 0): Made => ({
	...box(size, at, colour, 0, turn),
	kind,
});
const rod = (
	along: number[],
	length: number,
	across: number,
	at: number[],
	colour: number,
): Made => {
	const n = Math.hypot(...along);
	const a = along.map((v) => v / n);
	const side = Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
	const cross = (p: number[], q: number[]) => [
		p[1] * q[2] - p[2] * q[1],
		p[2] * q[0] - p[0] * q[2],
		p[0] * q[1] - p[1] * q[0],
	];
	const u = cross(a, side);
	const un = Math.hypot(...u);
	const v = cross(
		a,
		u.map((x) => x / un),
	);
	return {
		kind: "cylinder",
		axes: [
			...a.map((x) => x * length),
			...u.map((x) => (x / un) * across),
			...v.map((x) => x * across),
		],
		at,
		colour,
	};
};
const ball = (across: number, at: number[], colour: number): Made => ({
	kind: "ball",
	axes: [across, 0, 0, 0, across, 0, 0, 0, across],
	at,
	colour,
});

/** Every shape the strokes know, a stair of touching steps, a fence of posts, a leaning ladder. */
function shapes(): Made[] {
	const wood = 0xff3f6f9a;
	const out: Made[] = [
		box([300, 2, 300], [0, -1, 0], 0xffa8b4b8),
		box([6, 5, 6], [-9, 2.5, -7], 0xffc8c8c0),
		shaped("wedge", [5, 4, 6], [-1.5, 2, -8], 0xff5a78c8, Math.PI / 2),
		shaped("cornerWedge", [4, 4, 4], [5, 2, -9], 0xff4a9a6a, 0.4),
		rod([1, 0, 0.3], 6, 3, [-2.5, 1.5, -1.5], 0xffb07a4a),
		rod([0, 1, 0], 7, 2.4, [10, 3.5, -4], 0xff8a5aa8),
		ball(3.5, [4.5, 1.75, -1], 0xff5a5ad0),
		box([3, 2, 3], [10, 1, 2], 0xffd0c070, 0, 0.6),
	];
	for (let k = 0; k < 5; k++)
		out.push(box([4, 0.8 * (k + 1), 1.2], [-14, 0.4 * (k + 1), 3 - k * 1.2], 0xffb8c4cc));
	for (let k = 0; k < 7; k++) out.push(box([0.4, 3, 0.4], [-5 + k * 2, 1.5, 5], wood));
	out.push(box([12.6, 0.25, 0.25], [1, 2.4, 5], wood), box([12.6, 0.25, 0.25], [1, 1.2, 5], wood));
	for (const z of [-4.3, -2.5]) out.push(box([0.25, 6.5, 0.25], [-6, 3, z], wood, -0.32));
	for (let k = 0; k < 5; k++) {
		const y = 0.8 + k * 1.1;
		out.push(box([0.15, 0.15, 1.8], [-6.95 + y * Math.tan(0.32), y, -3.4], wood, -0.32));
	}
	return out;
}

/** Houses, each a Model: a body, a roof of two wedges, a door of wood, a chimney, a window, a bush. */
function houses(xs: number[]): Made[] {
	const out: Made[] = [box([300, 2, 300], [0, -1, 0], 0xffa8b4b8)];
	const tints = [0xffc8c0b0, 0xffb0c0c8, 0xffb8c8a8];
	xs.forEach((x, k) => {
		const model = `House${"ABC"[k]}`;
		const parts: Made[] = [
			{ ...box([7, 4, 5], [x, 2, -4], tints[k]), name: "Body" },
			{
				...shaped("wedge", [7, 2.2, 2.5], [x, 5.1, -2.75], 0xff6a5a8a, Math.PI),
				name: "RoofFront",
			},
			{ ...shaped("wedge", [7, 2.2, 2.5], [x, 5.1, -5.25], 0xff6a5a8a), name: "RoofBack" },
			{
				...box([1.4, 2.6, 0.3], [x - 1.5, 1.3, -1.4], 0xff2a3a5a),
				name: "Door",
				material: "Wood",
			},
			{ ...box([0.9, 2.4, 0.9], [x + 2.2, 6.2, -5], 0xff8a8a8a), name: "Chimney" },
			{ ...box([1.4, 1.2, 0.2], [x + 1.6, 2.6, -1.45], 0xfff0e0d0), name: "Window" },
			{ ...ball(1.6, [x - 4.6, 0.8, -1], 0xff40a060), name: "Bush" },
		];
		for (const p of parts) out.push({ ...p, models: [model] });
	});
	return out;
}

/** About twenty thousand blocks: a city of 140 by 140. */
function city(): Made[] {
	const out: Made[] = [box([1200, 2, 1200], [0, -1, 0], 0xffa8b4b8)];
	let seed = 7;
	const rand = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	for (let i = 0; i < 140; i++)
		for (let j = 0; j < 140; j++) {
			const h = 3 + rand() * rand() * 40;
			const grey = Math.floor(rand() * 40);
			out.push(box([5, h, 5], [(i - 70) * 8, h / 2, (j - 70) * 8], 0xffb0b8c0 - grey * 0x010101));
		}
	return out;
}

/** Mean and line-pixel luminance difference between two pages, 0 to 255. */
function difference(a: Uint8Array, b: Uint8Array): { mean: number; lines: number; p999: number } {
	const L = (p: Uint8Array, i: number) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
	let sum = 0;
	let lineSum = 0;
	let lineCount = 0;
	const hist = new Uint32Array(256);
	const n = a.length / 4;
	for (let i = 0; i < a.length; i += 4) {
		const la = L(a, i);
		const lb = L(b, i);
		const d = Math.abs(la - lb);
		sum += d;
		hist[Math.min(255, Math.round(d))]++;
		// A line pixel: darker than the bare paper by much, in either frame.
		if (Math.min(la, lb) < 180) {
			lineSum += d;
			lineCount++;
		}
	}
	let acc = 0;
	let p999 = 0;
	for (let v = 0; v < 256; v++) {
		acc += hist[v];
		if (acc >= n * 0.999) {
			p999 = v;
			break;
		}
	}
	return { mean: sum / n, lines: lineCount ? lineSum / lineCount : 0, p999 };
}

/** A place of made parts, lit as the example is, with their SketchbookStyle sets and tags as the scene's builder gives them. */
async function placeOf(made: Made[]) {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const sorted = SCENE_KINDS.flatMap((k) => made.filter((m) => m.kind === k));
	const empty = () =>
		Object.fromEntries(
			SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	const kinds = empty();
	const ids = new Map(sorted.map((m, k) => [m, 7000 + k]));
	const idOf = (m: Made) => ids.get(m) as number;
	for (const kind of SCENE_KINDS) {
		const of = sorted.filter((m) => m.kind === kind);
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((m, k) => {
			const part = template.slice();
			const words = new Uint32Array(part.buffer);
			words[12] = m.colour >>> 0;
			words[13] = idOf(m);
			const material = m.material ? MATERIALS.findIndex((x) => x.name === m.material) : plastic;
			words[14] = material >= 0 ? material : plastic;
			part.set(m.axes, 0);
			part.set(m.at, 9);
			data.set(part, k * SCENE_STRIDE);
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
	return { place, lighting: readLighting(doc), sorted, idOf };
}

/** The scene's SketchStyles and tagged parts for made parts, as the scene's builder gives them. */
function stylesOf(sorted: Made[], idOf: (m: Made) => number) {
	const sets: Record<string, RoswaalValue>[] = [];
	const setKeys = new Map<string, number>();
	const rows: number[] = [];
	for (const m of sorted) {
		if (!m.style) continue;
		const key = JSON.stringify(m.style);
		let set = setKeys.get(key);
		if (set === undefined) {
			set = sets.length;
			sets.push(m.style);
			setKeys.set(key, set);
		}
		rows.push(idOf(m), set);
	}
	const ignored = sorted.filter((m) => m.tagged).map(idOf);
	return {
		styles: rows.length > 0 ? { sets, rows } : undefined,
		ignore: ignored.length > 0 ? ignored : undefined,
	};
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

/** A SketchbookEffect at its defaults, painted to the screen's edges. */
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
};
/** Lines alone: no colour and no hatching, so the lines are all that shows. */
const LINES: Partial<SketchbookEffectSettings> = { colorTransparency: 1, shadingTransparency: 1 };

/** Mean luminance of a page, 0 to 255, and of its line pixels (darker than 180 here or in `other`). */
function luminance(page: Uint8Array, other?: Uint8Array): { mean: number; lines: number } {
	const L = (p: Uint8Array, i: number) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
	let sum = 0;
	let lineSum = 0;
	let lines = 0;
	for (let i = 0; i < page.length; i += 4) {
		const l = L(page, i);
		sum += l;
		if (Math.min(l, other ? L(other, i) : l) < 180) {
			lineSum += l;
			lines++;
		}
	}
	return { mean: sum / (page.length / 4), lines: lines ? lineSum / lines : 0 };
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

const controls = (more: Partial<SketchbookSettings> = {}) =>
	sketchbookLineControls({ ...SKETCHBOOK_DEFAULTS, ...more });

describe("SketchbookEffect's line controls, worked out", () => {
	it("leaves a line whole at the defaults, and draws no stroke for them", () => {
		for (const u of [0, 0.001, 0.2, 0.5, 0.999, 1]) expect(strokeKept(controls(), u)).toBe(1);
		expect(sketchbookLinesWhole(controls())).toBe(true);
		// A brush's texture is a brush's alone.
		expect(sketchbookLinesWhole(controls({ brushTexture: "Dry" }))).toBe(true);
		expect(sketchbookLinesWhole(controls({ brushTexture: "Dry", lineStyle: "Brush" }))).toBe(false);
		for (const more of [
			{ lineExtent: 0.9 },
			{ lineFade: "Ends" as const },
			{ lineOvershoot: 4 },
			{ linePressure: "Swell" as const },
		])
			expect(sketchbookLinesWhole(controls(more))).toBe(false);
		expect(new SketchbookSlotTable(SKETCHBOOK_DEFAULTS).pageStrokes).toBe(false);
		expect(
			new SketchbookSlotTable({ ...SKETCHBOOK_DEFAULTS, lineFade: "Centre" }).pageStrokes,
		).toBe(true);
	});

	it("draws the middle share of an edge for LineExtent, and fades its ends", () => {
		const c = controls({ lineExtent: 0.6 });
		expect(strokeKept(c, 0.5)).toBe(1);
		expect(strokeKept(c, 0.19)).toBe(0);
		expect(strokeKept(c, 0.81)).toBe(0);
		const f = controls({ lineFade: "Ends", lineFadeLength: 0.2 });
		expect(strokeKept(f, 0)).toBe(0);
		expect(strokeKept(f, 0.5)).toBe(1);
		expect(strokeKept(f, 0.1)).toBeCloseTo(0.5, 5);
		// Centre the other way about: whole at both ends, clear at the middle,
		// fading over its share of each half either side of it.
		const c2 = controls({ lineFade: "Centre", lineFadeLength: 0.2 });
		expect(strokeKept(c2, 0)).toBe(1);
		expect(strokeKept(c2, 1)).toBe(1);
		expect(strokeKept(c2, 0.5)).toBe(0);
		expect(strokeKept(c2, 0.3)).toBe(1);
		expect(strokeKept(c2, 0.45)).toBeCloseTo(0.5, 5);
		const long = controls({ lineFade: "Centre", lineFadeLength: 0.8 });
		expect(strokeKept(long, 0.05)).toBeGreaterThan(0.95);
		expect(strokeKept(long, 0.35)).toBeLessThan(0.4);
		// Held to the settings' ranges.
		expect(controls({ lineExtent: 0 }).extent).toBe(0.05);
		expect(controls({ lineOvershoot: 99 }).overshoot).toBe(24);
	});

	it("finds each shape's chains: a block's twelve edges, a wedge's nine, a corner wedge's eight, a cylinder's two rims, a ball's none", () => {
		const of = (kind: SceneKind) => chainsOf(meshFor(kind));
		expect(of("block")).toHaveLength(12);
		expect(of("wedge")).toHaveLength(9);
		expect(of("cornerWedge")).toHaveLength(8);
		const rims = of("cylinder");
		expect(rims).toHaveLength(2);
		expect(rims.every((c) => c.closed && c.points.length === 32)).toBe(true);
		expect(of("ball")).toHaveLength(0);
		expect(unitChains(meshFor("block")).every((c) => !c.closed && c.points.length === 2)).toBe(
			true,
		);
	});

	it("lays a shape's chains out as segments: u along each, a loop's marked, a straight one joinable", () => {
		const block = segmentTable(chainsOf(meshFor("block")));
		expect(block.length / SEGMENT_FLOATS).toBe(12);
		expect([block[3], block[7], block[8], block[9], block[11]]).toEqual([0, 1, 1, 0, 1]);
		const cylinder = segmentTable(chainsOf(meshFor("cylinder")));
		expect(cylinder.length / SEGMENT_FLOATS).toBe(64);
		expect(cylinder[9]).toBe(1);
		expect(cylinder[11]).toBe(0);
		// Around a loop u runs from 0 to 1.
		expect(cylinder[31 * SEGMENT_FLOATS + 7]).toBeCloseTo(1, 5);
	});

	it("joins the collinear edges of touching parts of one look, and no others", () => {
		const block = chainsOf(meshFor("block"));
		const part = (id: number, at: number[], slot = 1) => ({
			id,
			axes: [4, 0, 0, 0, 1, 0, 0, 0, 1],
			at,
			slot,
			chains: block,
		});
		// Three blocks end to end along x, one apart from them, one of another look.
		const { at, table, joined } = strokeJoins([
			part(1, [0, 0, 0]),
			part(2, [4, 0, 0]),
			part(3, [8, 0, 0]),
			part(4, [20, 0, 0]),
			part(5, [12, 0, 0], 2),
		]);
		expect(at.has(4)).toBe(false);
		expect(at.has(5)).toBe(false);
		// Each of the three: its edges along x are one stroke 12 studs long, its own third of it.
		const alongX = block.findIndex(
			(c) =>
				Math.abs(c.points[0][0] - c.points[1][0]) > 0.5 && c.points[0][1] < 0 && c.points[0][2] < 0,
		);
		const entry = (id: number) => {
			const base = ((at.get(id) as number) + alongX) * JOIN_FLOATS;
			return Array.from(table.subarray(base, base + JOIN_FLOATS));
		};
		const u = (id: number) =>
			entry(id)
				.slice(0, 2)
				.sort((a, b) => a - b);
		expect(u(1)[0]).toBeCloseTo(0, 5);
		expect(u(1)[1]).toBeCloseTo(1 / 3, 5);
		expect(u(2)[0]).toBeCloseTo(1 / 3, 5);
		expect(u(3)[1]).toBeCloseTo(1, 5);
		expect(entry(2)[2]).toBeCloseTo(12, 4);
		// One seed for the whole: it tapers one way.
		expect(entry(1)[3]).toBe(entry(3)[3]);
		expect(joined).toBeGreaterThanOrEqual(12);
	});

	it("draws the runs of instances both lists hold", () => {
		expect(runsWithin(null, null)).toBe(null);
		expect(runsWithin([0, 10], null)).toEqual([0, 10]);
		expect(runsWithin([0, 10, 20, 5], [5, 20])).toEqual([5, 5, 20, 5]);
		expect(runsWithin([0, 4], [4, 4])).toEqual([]);
		expect(runsWithin([0, 2, 2, 2], [0, 10])).toEqual([0, 4]);
	});

	it("reads a level's overrides: Keep and Paint, colours, the line controls", () => {
		expect(
			sketchbookStyleOf({
				Keep: "Keep",
				LineColor: [255, 0, 51],
				ShadingStyle: "Marker",
				LineFadeLength: 0.3,
				LineFade: "Ends",
				BrushTexture: "Bristle",
			}),
		).toEqual({
			keep: true,
			lineColor: [1, 0, 0.2],
			shadingStyle: "Marker",
			lineFadeLength: 0.3,
			lineFade: "Ends",
		});
		expect(sketchbookStyleOf({ Keep: "Paint" })).toEqual({ keep: false });
		// On a material Paint is Inherit: the effect paints.
		expect(sketchbookStyleOf({ Keep: "Paint" }, false)).toEqual({});
		expect(sketchbookStyleOf({ Keep: true }, false)).toEqual({ keep: true });
		expect(
			sketchbookStyleOf({ LineExtent: 0.7, LineFade: "Ends", Keep: "Keep", LineStyle: "Brush" }),
		).toEqual({ lineExtent: 0.7, lineFade: "Ends", keep: true, lineStyle: "Brush" });
	});

	it("works out a part's look setting by setting: its own, its material's, the effect's", () => {
		const page: SketchbookSettings = {
			...SKETCHBOOK_DEFAULTS,
			lineExtent: 0.8,
			materials: [{ row: 5, lineFade: "Centre", lineExtent: 0.9, hatchStyle: "Stipple" }],
		};
		const table = new SketchbookSlotTable(page, [{ lineExtent: 0.6 }, { lineStyle: "Brush" }]);
		const at = (slot: number) =>
			Array.from(
				table.block.subarray(slot * SKETCHBOOK_SLOT_FLOATS, (slot + 1) * SKETCHBOOK_SLOT_FLOATS),
			);
		// No set, no material's settings: the page's own.
		expect(table.slotFor(-1, 0)).toBe(0);
		expect(table.pageStrokes).toBe(true);
		expect(at(0).slice(16, 19)).toEqual([Math.fround(0.8), 0, Math.fround(0.15)]);
		// The material's: its fade and extent, its hatching.
		const wood = table.slotFor(-1, 5);
		expect(wood).toBe(1);
		expect(at(wood)[4]).toBe(2);
		expect(at(wood).slice(16, 18)).toEqual([Math.fround(0.9), 2]);
		// A set over the material: its extent, the material's fade and hatching still.
		const both = table.slotFor(0, 5);
		expect(at(both).slice(16, 18)).toEqual([Math.fround(0.6), 2]);
		expect(at(both)[4]).toBe(2);
		// A set alone: its line style, the page's controls.
		const brush = table.slotFor(1, 0);
		expect(at(brush)[12]).toBe(SKETCHBOOK_LINE_STYLES.indexOf("Brush"));
		expect(at(brush)[16]).toBe(Math.fround(0.8));
		// Alike, one slot.
		expect(table.slotFor(1, 7)).toBe(brush);
		expect(table.looks).toBe(3);
	});

	it("keeps what Keep or the tag says, and paints what a nearer Paint says", () => {
		const page: SketchbookSettings = {
			...SKETCHBOOK_DEFAULTS,
			materials: [{ row: 5, keep: true }],
		};
		const table = new SketchbookSlotTable(page, [
			{ keep: false },
			{ keep: true },
			{ lineExtent: 0.5 },
		]);
		expect(table.slotFor(-1, 5)).toBe(SKETCHBOOK_KEPT_SLOT);
		// Paint in its own style un-keeps a kept material.
		expect(table.slotFor(0, 5)).toBe(0);
		expect(table.slotFor(1, 0)).toBe(SKETCHBOOK_KEPT_SLOT);
		// The tag keeps; a set that says nothing of Keep does not undo it, Paint does.
		expect(table.slotFor(-1, 0, true)).toBe(SKETCHBOOK_KEPT_SLOT);
		expect(table.slotFor(2, 0, true)).toBe(SKETCHBOOK_KEPT_SLOT);
		expect(table.slotFor(0, 0, true)).toBe(0);
		// A kept part draws no stroke.
		expect(table.strokes(SKETCHBOOK_KEPT_SLOT)).toBe(false);
	});

	it("gives thirty looks a slot, and counts the looks past them, drawn as the page", () => {
		const sets = Array.from({ length: 40 }, (_, k) => ({ lineExtent: 0.5 + k / 100 }));
		const table = new SketchbookSlotTable(SKETCHBOOK_DEFAULTS, sets);
		const slots = sets.map((_, k) => table.slotFor(k, 0));
		expect(slots.slice(0, 30)).toEqual(Array.from({ length: 30 }, (_, k) => k + 1));
		expect(slots.slice(30)).toEqual(new Array(10).fill(0));
		expect(table.over).toBe(10);
		expect(table.looks).toBe(30);
		// Asked again, counted once.
		table.slotFor(35, 3);
		expect(table.over).toBe(10);
		// Materials alike share one.
		const many = Array.from({ length: 40 }, (_, row) => ({ row, hatchStyle: "Stipple" as const }));
		const { byRow } = sketchbookSlots({ ...SKETCHBOOK_DEFAULTS, materials: many });
		expect(new Set(byRow.subarray(0, 40))).toEqual(new Set([1]));
	});

	it("reads a line's ink and style at its owner, and the rest at the pixel, in the extended page", () => {
		const wide = sketchbookPageWgsl(true);
		const lines = wide.slice(wide.indexOf("let pen = i32("), wide.indexOf("// The lines' layer"));
		expect(lines).toContain("i32(penNow + 0.5)");
		// The owner's ink, as LineInk has it (lineHere), is the lines' throughout.
		expect(lines).toContain("var lineHere = lineInk;");
		expect(lines).toContain("mix(lineHere, under, lineTint)");
		// And its boil, its aerial perspective and LineInk; how much of it is laid, and its palette, after.
		for (const own of ["lineStray", "lineAerial", "lineContrast", "paletteNow = linePalette;"])
			expect(lines).toContain(own);
		expect(lines).not.toContain("sk.ink.rgb");
		expect(lines).not.toContain("inkNow");
		// The hatching's ink is the pixel's own.
		expect(wide).toContain("var hatchInk = inkNow;");
		expect(wide).toContain("var lead = mix(hatchInk,");
		// The page with no slots reads neither.
		expect(sketchbookPageWgsl(false)).not.toContain("penNow");
	});
});

// ---------------------------------------------------------------------------
// On Dawn, drawn by the view.

type Inner = {
	building: Set<string>;
	sketchStrokes: unknown;
	device: GPUDevice;
	sketchSized: { strokes?: unknown } | null;
};

const SIZES: [number, number][] = [
	[1920, 1080],
	[2732, 2048],
];
const SHAPES_AT = camera([-3, 13, 30], [-1.5, 1.5, -2]);
const HOUSES_AT = camera([0, 11, 25], [0, 3.2, -3]);
const CITY_AT = camera([-430, 150, -430], [0, 0, 0]);

describe.skipIf(!found)("SketchbookEffect's line controls, drawn by the view on Dawn", () => {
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
		const { place, lighting, sorted, idOf } = await placeOf(made);
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view = new module.WebGpuView("off");
		const stand = standInCanvas(width, height);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		const { styles, ignore } = stylesOf(sorted, idOf);
		view.setScene({ ...place, sketchStyles: styles, sketchIgnore: ignore });
		const inner = view as unknown as Inner;
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown.device, shown.texture);
		};
		const lit = (effect?: Partial<SketchbookEffectSettings>): LightingParams =>
			litFor(
				effect
					? { ...lighting, post: { ...lighting.post, sketchbook: { ...EFFECT, ...effect } } }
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
			sorted,
			idOf,
			frame,
			read,
			/** The frame with an effect (or none), once nothing is left building and the hand is at rest. */
			async drawn(
				effect: Partial<SketchbookEffectSettings> | undefined,
				at: Camera,
			): Promise<Uint8Array> {
				view.setLighting(lit(effect));
				// Until nothing is left building: a pipeline built away from the
				// frame may take longer than many frames do.
				// A build done may ask for the next (the strokes, once the page's
				// passes are built): again until a frame asks for none.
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
			/** The scene with made parts' styles given again. */
			restyle(parts: Made[]) {
				// Each made part again, by its place in the list.
				const again = stylesOf(parts, (m) => idOf(made[parts.indexOf(m)]));
				view.setScene({ ...place, sketchStyles: again.styles, sketchIgnore: again.ignore });
			},
		};
	}

	it("draws no stroke at the defaults, and shapes the lines and nothing else with a control", {
		timeout: 600_000,
	}, async () => {
		const v = await viewOf(shapes(), 960, 640);
		const plain = await v.drawn({ ...LINES }, SHAPES_AT);
		expect(v.view.stats().sketchStyles).toBeUndefined();
		expect(v.inner.sketchStrokes).toBe(null);
		// Said at their defaults: the same frame.
		const said = await v.drawn(
			{
				...LINES,
				lineExtent: 1,
				lineFade: "None",
				lineOvershoot: 0,
				linePressure: "Even",
				brushTexture: "Dry",
			},
			SHAPES_AT,
		);
		expect(differing(plain, said)).toBe(0);
		// Shorter lines: lighter lines.
		const shorter = await v.drawn({ ...LINES, lineExtent: 0.5 }, SHAPES_AT);
		expect(v.view.stats().sketchStyles?.stroked).toBeGreaterThan(20);
		const was = luminance(plain, shorter);
		const now = luminance(shorter, plain);
		expect(now.lines).toBeGreaterThan(was.lines + 5);
		expect(now.mean).toBeGreaterThan(was.mean);
		expect(v.inner.sketchSized?.strokes).toBeTruthy();
		// No lines at all, no strokes: and their targets given back.
		await v.drawn({ ...LINES, lineExtent: 0.5, outlinesTransparency: 1 }, SHAPES_AT);
		expect(v.view.stats().sketchStyles).toBeUndefined();
		expect(v.inner.sketchSized?.strokes ?? null).toBe(null);
		// Stroked again, made again.
		await v.drawn({ ...LINES, lineExtent: 0.5 }, SHAPES_AT);
		expect(v.inner.sketchSized?.strokes).toBeTruthy();
		v.view.destroy();
	});

	it("draws a part's own style, keeps what is kept and paints what a nearer Paint says", {
		timeout: 600_000,
	}, async () => {
		const made = houses([-10, 0, 10]);
		const v = await viewOf(made, 960, 640);
		const plain = await v.drawn(undefined, HOUSES_AT);
		const page = await v.drawn({}, HOUSES_AT);
		const inA = (m: Made) => m.models?.[0] === "HouseA";
		// HouseA's every part kept: the frame's own pixels there, and the page elsewhere.
		v.restyle(made.map((m) => (inA(m) ? { ...m, style: { Keep: "Keep" } } : m)));
		const kept = await v.drawn({}, HOUSES_AT);
		expect(v.view.stats().sketchStyles?.looks).toBe(0);
		const body = made.find((m) => inA(m) && m.name === "Body") as Made;
		const r = onScreen(body, HOUSES_AT, 960, 640, 0.25);
		expect(differingIn(kept, plain, r, 960)).toBe(0);
		expect(differingIn(page, plain, r, 960)).toBeGreaterThan(0);
		// Its door painted again by a style of its own: the page's door.
		v.restyle(
			made.map((m) =>
				inA(m) ? { ...m, style: { Keep: m.name === "Door" ? "Paint" : "Keep" } } : m,
			),
		);
		const painted = await v.drawn({}, HOUSES_AT);
		const door = made.find((m) => inA(m) && m.name === "Door") as Made;
		const d = onScreen(door, HOUSES_AT, 960, 640, 0.25);
		expect(differingIn(painted, page, d, 960)).toBe(0);
		// The rest of the house still the frame's own, but round the door, whose line is the page's.
		expect(differingIn(painted, plain, r, 960, onScreen(door, HOUSES_AT, 960, 640, -0.3))).toBe(0);
		// HouseB's own ink and line style: its lines change, HouseA's do not.
		v.restyle(
			made.map((m) =>
				m.models?.[0] === "HouseB"
					? { ...m, style: { LineColor: [200, 30, 30], LineStyle: "Technical" } }
					: m,
			),
		);
		const red = await v.drawn({ ...LINES }, HOUSES_AT);
		v.restyle(made);
		const ink = await v.drawn({ ...LINES }, HOUSES_AT);
		const bodyB = made.find((m) => m.models?.[0] === "HouseB" && m.name === "Body") as Made;
		const around = onScreen(bodyB, HOUSES_AT, 960, 640, -0.08);
		expect(redness(red, around, 960)).toBeGreaterThan(redness(ink, around, 960) + 2);
		const aroundA = onScreen(body, HOUSES_AT, 960, 640, -0.08);
		// But for HouseB's bush, which stands by HouseA's side.
		const bush = made.find((m) => m.models?.[0] === "HouseB" && m.name === "Bush") as Made;
		expect(differingIn(red, ink, aroundA, 960, onScreen(bush, HOUSES_AT, 960, 640, -0.3))).toBe(0);
		v.view.destroy();
	});

	it.skipIf(!BASE)(
		"draws the earlier tree's frames byte for byte at the defaults",
		{ timeout: 1_800_000 },
		async () => {
			for (const [scene, made, at] of [
				["shapes", shapes(), SHAPES_AT],
				["houses", houses([-10, 0, 10]), HOUSES_AT],
				["city", city(), CITY_AT],
			] as [string, Made[], Camera][])
				for (const [width, height] of SIZES) {
					const base = await viewOf(made, width, height, BASE);
					const ours = await viewOf(made, width, height);
					for (const [name, effect] of [
						["no effect", undefined],
						["the effect at its defaults", {}],
						["lines alone", LINES],
					] as [string, Partial<SketchbookEffectSettings> | undefined][]) {
						const a = await base.drawn(effect, at);
						const b = await ours.drawn(effect, at);
						const same = differing(a, b);
						note(
							`byte-identical ${scene} ${width}×${height}, ${name}: ${same === 0 ? "yes" : `NO (${same} bytes differ)`}; mean luminance ${luminance(a).mean.toFixed(3)} / ${luminance(b).mean.toFixed(3)}`,
						);
						expect(same).toBe(0);
					}
					base.view.destroy();
					ours.view.destroy();
				}
		},
	);

	const ONE = (more: Partial<SketchbookEffectSettings>) => ({ ...LINES, ...more });
	const BRUSH = (more: Partial<SketchbookEffectSettings>) => ({
		...LINES,
		lineStyle: "Brush" as const,
		...more,
	});
	const CONTROLS: [string, Partial<SketchbookEffectSettings>][] = [
		["Today Ink", ONE({})],
		["LineExtent 0.6", ONE({ lineExtent: 0.6 })],
		["LineFade Ends 30%", ONE({ lineFade: "Ends", lineFadeLength: 0.3 })],
		["LineFade Centre 0.5", ONE({ lineFade: "Centre", lineFadeLength: 0.5 })],
		["LineOvershoot 12", ONE({ lineOvershoot: 12 })],
		["LinePressure Taper", ONE({ linePressure: "Taper" })],
		["LinePressure Swell", ONE({ linePressure: "Swell" })],
		["Extent .85 + Overshoot 10", ONE({ lineExtent: 0.85, lineOvershoot: 10 })],
		["Today Brush", BRUSH({})],
		["Brush Dry", BRUSH({ brushTexture: "Dry" })],
		["Brush Wet", BRUSH({ brushTexture: "Wet" })],
		["Brush Dry + Taper", BRUSH({ brushTexture: "Dry", linePressure: "Taper" })],
	];

	it.skipIf(!OUT || !wants("sheets"))(
		"draws each control's sheet",
		{ timeout: 3_600_000 },
		async () => {
			for (const [width, height] of SIZES) {
				const v = await viewOf(shapes(), width, height);
				const tiles: Tile[] = [];
				const crop: [number, number, number, number] = [
					Math.round(width * 0.25),
					Math.round(height * 0.25),
					Math.round(width * 0.5),
					Math.round(height * 0.5),
				];
				note("");
				note(
					`Controls on the shapes, lines alone, ${width}×${height}: mean luminance of the frame / of its line pixels (0–255), against today's`,
				);
				let today: Uint8Array | null = null;
				let todayBrush: Uint8Array | null = null;
				for (const [name, effect] of CONTROLS) {
					const page = await v.drawn(effect, SHAPES_AT);
					if (name === "Today Ink") today = page;
					if (name === "Today Brush") todayBrush = page;
					const against = (
						name.startsWith("Brush") || name === "Today Brush" ? todayBrush : today
					) as Uint8Array;
					const was = luminance(against, page);
					const now = luminance(page, against);
					note(
						`| ${name} | ${now.mean.toFixed(2)} (today ${was.mean.toFixed(2)}) | ${now.lines.toFixed(2)} (today ${was.lines.toFixed(2)}) | stroked parts ${v.view.stats().sketchStyles?.stroked ?? 0} |`,
					);
					tiles.push({ page, text: name, crop });
				}
				contact(`controls-${width}x${height}`, tiles, 4, width);
				note(`controls-${width}x${height}.png — ${CONTROLS.map((c) => c[0]).join(" / ")}`);
				v.view.destroy();
			}
		},
	);

	it.skipIf(!OUT || !wants("centre"))(
		"draws LineFade Centre's sheet",
		{ timeout: 1_800_000 },
		async () => {
			const [width, height] = SIZES[0];
			const v = await viewOf(shapes(), width, height);
			const crop: [number, number, number, number] = [
				Math.round(width * 0.25),
				Math.round(height * 0.25),
				Math.round(width * 0.5),
				Math.round(height * 0.5),
			];
			const runs: [string, Partial<SketchbookEffectSettings>][] = [
				["Today Ink", ONE({})],
				["Ends 0.3", ONE({ lineFade: "Ends", lineFadeLength: 0.3 })],
				["Centre 0.2", ONE({ lineFade: "Centre", lineFadeLength: 0.2 })],
				["Centre 0.5", ONE({ lineFade: "Centre", lineFadeLength: 0.5 })],
				["Centre 0.8", ONE({ lineFade: "Centre", lineFadeLength: 0.8 })],
			];
			const tiles: Tile[] = [];
			note("");
			note(`LineFade Centre on the shapes, lines alone, ${width}×${height}: mean luminance`);
			for (const [name, effect] of runs) {
				const page = await v.drawn(effect, SHAPES_AT);
				note(`| ${name} | ${luminance(page).mean.toFixed(2)} |`);
				tiles.push({ page, text: name, crop });
			}
			contact(`centre-${width}x${height}`, tiles, 3, width);
			v.view.destroy();
		},
	);

	it.skipIf(!OUT || !wants("cascade"))(
		"draws the cascade's sheet",
		{ timeout: 3_600_000 },
		async () => {
			const base = houses([-10, 0, 10]);
			// HouseA: its Model's style, Extent .7 + Ends 20%. HouseB: Brush, Dry, Taper,
			// its Chimney's own Keep. HouseC: tagged, its Door painted by a style of its own.
			// Wood's SketchbookMaterialProperties: LineFade Centre (every door).
			const made = base.map((m): Made => {
				const house = m.models?.[0];
				if (house === "HouseA")
					return { ...m, style: { LineExtent: 0.7, LineFade: "Ends", LineFadeLength: 0.2 } };
				if (house === "HouseB")
					return {
						...m,
						style:
							m.name === "Chimney"
								? { LineStyle: "Brush", BrushTexture: "Dry", LinePressure: "Taper", Keep: "Keep" }
								: {
										LineStyle: "Brush",
										BrushTexture: "Dry",
										LinePressure: "Taper",
										LineColor: [120, 40, 30],
									},
					};
				if (house === "HouseC")
					return m.name === "Door"
						? { ...m, tagged: true, style: { Keep: "Paint" } }
						: { ...m, tagged: true, style: { Keep: "Keep" } };
				return m;
			});
			const wood = { Wood: { lineFade: "Centre" as const, lineFadeLength: 0.5 } };
			for (const [width, height] of SIZES) {
				const v = await viewOf(made, width, height);
				const tiles: Tile[] = [];
				const crop: [number, number, number, number] = [
					0,
					Math.round(height * 0.2),
					width,
					Math.round(height * 0.6),
				];
				const plainView = await viewOf(base, width, height);
				const today = await plainView.drawn({}, HOUSES_AT);
				plainView.view.destroy();
				const lines = await v.drawn({ ...LINES, materials: wood }, HOUSES_AT);
				const statsLines = v.view.stats().sketchStyles;
				const full = await v.drawn({ materials: wood }, HOUSES_AT);
				const statsFull = v.view.stats().sketchStyles;
				tiles.push({ page: today, text: "Today, full page", crop });
				tiles.push({ page: lines, text: "Cascade, lines alone", crop });
				tiles.push({ page: full, text: "Cascade, full page", crop });
				contact(`cascade-${width}x${height}`, tiles, 1, width);
				note("");
				note(
					`cascade-${width}x${height}.png — today; the cascade lines alone; full page. HouseA Extent .7 + Ends 20% (Model style); HouseB Brush Dry Taper, red-brown ink, its Chimney kept; HouseC tagged, its Door painted (Keep Paint); Wood: LineFade Centre .5. Looks ${statsFull?.looks}, stroked parts ${statsFull?.stroked}, joined edges ${statsFull?.joined}; lines alone: ${JSON.stringify(statsLines)}. Mean luminance today ${luminance(today).mean.toFixed(2)}, cascade ${luminance(full).mean.toFixed(2)}.`,
				);
				v.view.destroy();
			}
		},
	);

	it.skipIf(!OUT || !wants("cost"))("times the strokes", { timeout: 3_600_000 }, async () => {
		const proto = SketchStrokes.prototype as unknown as { draw: (...args: unknown[]) => unknown };
		const draw = proto.draw;
		let stamps: [GPURenderPassTimestampWrites, GPURenderPassTimestampWrites] | null = null;
		proto.draw = function (this: unknown, ...args: unknown[]) {
			if (stamps) {
				args[6] = stamps[0];
				args[7] = stamps[1];
			}
			return draw.apply(this, args);
		};
		note("");
		note(
			"GPU time, Dawn, timestamp queries, median of 40 frames at rest. Post: the frame's post passes (composite, the page's steps, the page). Strokes: the strokes and combine passes alone.",
		);
		note(
			"| Scene | Size | Lines by | Post today | Post with | Strokes + combine | Stroked parts | Segments drawn |",
		);
		note("|---|---|---|---|---|---|---|---|");
		const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
		try {
			for (const [scene, made, at] of [
				["shapes", shapes(), SHAPES_AT],
				["city of 19,600 blocks", city(), CITY_AT],
			] as [string, Made[], Camera][])
				for (const [width, height] of SIZES) {
					const styled = made.map((m, k) =>
						k % 7 === 3
							? { ...m, style: { LineExtent: 0.7, LineFade: "Ends", LineFadeLength: 0.2 } }
							: m,
					);
					for (const [by, parts, effect] of [
						["the effect", made, { lineExtent: 0.7, lineFade: "Ends", lineFadeLength: 0.2 }],
						["styles on a seventh", styled, {}],
					] as [string, Made[], Partial<SketchbookEffectSettings>][]) {
						const v = await viewOf(parts, width, height);
						const device = v.inner.device;
						if (!device.features.has("timestamp-query")) {
							note("No timestamp queries on this adapter.");
							return;
						}
						const queries = device.createQuerySet({ type: "timestamp", count: 4 });
						const resolved = device.createBuffer({ size: 32, usage: 0x200 | 0x04 });
						const readOut = device.createBuffer({ size: 32, usage: 0x08 | 0x01 });
						const post = async (e: Partial<SketchbookEffectSettings>, timed: boolean) => {
							await v.drawn(e, at);
							const posts: number[] = [];
							const strokes: number[] = [];
							stamps = timed
								? [
										{ querySet: queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
										{ querySet: queries, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 },
									]
								: null;
							for (let i = 0; i < 50; i++) {
								await v.frame(at);
								const gpu = v.view.stats().gpu;
								if (timed) {
									const encoder = device.createCommandEncoder();
									encoder.resolveQuerySet(queries, 0, 4, resolved, 0);
									encoder.copyBufferToBuffer(resolved, 0, readOut, 0, 32);
									device.queue.submit([encoder.finish()]);
									await readOut.mapAsync(0x01);
									const t = new BigInt64Array(readOut.getMappedRange().slice(0));
									readOut.unmap();
									if (i >= 10) strokes.push(Number(t[1] - t[0] + t[3] - t[2]) / 1e6);
								}
								if (i >= 10 && gpu) posts.push(gpu.post);
							}
							stamps = null;
							return { post: median(posts), strokes: strokes.length ? median(strokes) : 0 };
						};
						const today = await post({ ...LINES }, false);
						const withIt = await post({ ...LINES, ...effect }, true);
						const stats = v.view.stats().sketchStyles;
						const segments = (v.inner.sketchStrokes as SketchStrokes | null)?.segments ?? 0;
						note(
							`| ${scene} | ${width}×${height} | ${by} | ${today.post.toFixed(3)} ms | ${withIt.post.toFixed(3)} ms | ${withIt.strokes.toFixed(3)} ms | ${stats?.stroked ?? 0} | ${segments.toLocaleString("en-GB")} |`,
						);
						v.view.destroy();
					}
				}
		} finally {
			proto.draw = draw;
		}
	});

	for (const [speed, step, drop] of [
		["fast", 0.006, 0.04],
		["slow", 0.0004, 0.003],
	] as const)
		it.skipIf(!OUT || !wants("motion"))(
			`checks strokes in motion (${speed})`,
			{ timeout: 1_800_000 },
			async () => {
				const target = [-1.5, 1.5, -2];
				const orbit = (k: number) => {
					const a = -0.1 + k * step;
					const r = Math.hypot(1.5, 32);
					return camera(
						[target[0] + Math.sin(a) * r, 13 - k * drop, target[2] + Math.cos(a) * r],
						target,
					);
				};
				const runs: [string, Partial<SketchbookEffectSettings>][] = [
					["Today Ink", ONE({})],
					[
						"Ink, Extent .7 Ends 20%",
						ONE({ lineExtent: 0.7, lineFade: "Ends", lineFadeLength: 0.2 }),
					],
					["Today Brush", BRUSH({})],
					["Brush, Dry + Taper", BRUSH({ brushTexture: "Dry", linePressure: "Taper" })],
				];
				note("");
				note(
					`Motion, ${speed}: 6 frames drawn in turn as the camera orbits ${((step * 180) / Math.PI).toFixed(3)}° and drops ${drop} studs a frame (the view's own moving frames: steadied hand and trail), 1920×1080. ΔL: luminance 0–255, the mean of the 5 frame pairs.`,
				);
				note("| Lines | mean ΔL, whole frame | mean ΔL, line pixels | 99.9th percentile ΔL |");
				note("|---|---|---|---|");
				const v = await viewOf(shapes(), 1920, 1080);
				for (const [name, effect] of runs) {
					await v.drawn(effect, orbit(0));
					const list: Uint8Array[] = [];
					for (let k = 0; k < 6; k++) {
						await v.frame(orbit(k));
						list.push(await v.read());
					}
					const ds = list.slice(1).map((f, k) => difference(list[k], f));
					const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
					note(
						`| ${name} | ${mean(ds.map((d) => d.mean)).toFixed(3)} | ${mean(ds.map((d) => d.lines)).toFixed(2)} | ${mean(ds.map((d) => d.p999)).toFixed(1)} |`,
					);
				}
				v.view.destroy();
			},
		);
});

/** Where a made part is on the screen: its box's corners' rectangle, drawn in by `inset` of its size each side (out, under 0). */
function onScreen(m: Made, at: Camera, width: number, height: number, inset: number) {
	const f = 1 / Math.tan((at.fovY ?? FOV_Y) / 2);
	const fwd = at.at.map((v, k) => v - at.eye[k]);
	const n = Math.hypot(...fwd);
	const z = fwd.map((v) => v / n);
	const xr = [z[2] * 1 - 0, 0, -z[0]];
	const xn = Math.hypot(...xr);
	const x = [-xr[0] / xn, 0, -xr[2] / xn];
	const y = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]];
	const xs: number[] = [];
	const ys: number[] = [];
	for (let c = 0; c < 8; c++) {
		const local = [(c & 1) - 0.5, ((c >> 1) & 1) - 0.5, ((c >> 2) & 1) - 0.5];
		const p = [0, 1, 2].map(
			(k) => m.at[k] + m.axes[k] * local[0] + m.axes[3 + k] * local[1] + m.axes[6 + k] * local[2],
		);
		const d = p.map((v, k) => v - at.eye[k]);
		const dz = d[0] * z[0] + d[1] * z[1] + d[2] * z[2];
		const dx = d[0] * x[0] + d[1] * x[1] + d[2] * x[2];
		const dy = d[0] * y[0] + d[1] * y[1] + d[2] * y[2];
		xs.push(((dx / dz) * f * (height / width) * 0.5 + 0.5) * width);
		ys.push((0.5 - (dy / dz) * f * 0.5) * height);
	}
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const [dx, dy] = [(x1 - x0) * inset, (y1 - y0) * inset];
	const clamp = (v: number, most: number) => Math.min(most, Math.max(0, Math.round(v)));
	return {
		x0: clamp(x0 + dx, width),
		x1: clamp(x1 - dx, width),
		y0: clamp(y0 + dy, height),
		y1: clamp(y1 - dy, height),
	};
}

type Rect = ReturnType<typeof onScreen>;

/** Bytes that differ between two frames within a rectangle. */
function differingIn(a: Uint8Array, b: Uint8Array, r: Rect, width: number, but?: Rect): number {
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			if (but && x >= but.x0 && x < but.x1 && y >= but.y0 && y < but.y1) continue;
			for (let i = (y * width + x) * 4; i < (y * width + x) * 4 + 4; i++) if (a[i] !== b[i]) n++;
		}
	return n;
}

/** How much redder than green a rectangle is, its mean over the pixels, 0 to 255. */
function redness(rgba: Uint8Array, r: Rect, width: number): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * width + x) * 4;
			sum += Math.max(0, rgba[i] - rgba[i + 1]);
			n++;
		}
	return sum / Math.max(1, n);
}
