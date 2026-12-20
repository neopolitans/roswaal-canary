/**
 * SketchbookEffect's line controls and per-part styles, the concept
 * (sketchStrokes.ts): pages drawn on Dawn as the mock-up draws them
 * (tests/sketchbookmockup.test.ts), with today's lines, method A's strokes
 * and method B's box estimate, laid out as labelled contact sheets of 1:1
 * crops; a moving check; and each method's GPU time.
 *
 * Not part of the suite: SKETCHBOOK_MOCKUP names the folder the sheets and
 * their notes are written into. SKETCHBOOK_STROKES picks what is drawn, by
 * name with commas between (sheets, instances, motion, cost); all without.
 * Without SKETCHBOOK_MOCKUP only the arithmetic at the file's end runs.
 *
 * A per-part LineStyle, LineWidth or page look is mocked by drawing a page
 * for each and taking each pixel from the page of the part nearest the eye
 * within three pixels: what a page reading each pixel's slot would draw.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { meshFor } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	type SketchbookFrame,
	type SketchbookSettings,
	type SketchbookStamp,
	type SketchbookTargets,
	sketchbookTargets,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	kindChains,
	LINES_FLOATS,
	linesUniforms,
	partBlock,
	resolveStroke,
	STROKE_DEFAULTS,
	STROKE_FLOATS,
	STROKE_STYLES,
	type StrokeOverrides,
	type StrokePart,
	StrokePasses,
	type StrokeResolved,
	type StrokeStyle,
	sceneStrokes,
	strokeKept,
	strokeSlots,
	strokeStyleBlock,
	unitChains,
} from "../src/extensions/placeEditor/app/viewport/sketchStrokes.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneKind,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.SKETCHBOOK_MOCKUP;
const PARTS = process.env.SKETCHBOOK_STROKES?.split(",").map((s) => s.trim());
const wants = (what: string) => !PARTS || PARTS.includes(what);
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const LEVEL = 21;
const held: unknown[] = [];

async function dawn() {
	if (!OUT) return null;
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
// Frames, as the mock-up draws them.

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

const keeping: {
	want: { width: number; height: number } | null;
	device: GPUDevice | null;
	copy: GPUTexture | null;
} = { want: null, device: null, copy: null };

/** The place's depth copied out as the frame is drawn: see the mock-up's keepDepth. */
function keepDepth(): void {
	const g = globalThis as unknown as Record<string, { prototype: Record<string, unknown> }>;
	const marked = g.GPUTexture.prototype as { strokesKept?: boolean };
	if (marked.strokesKept) return;
	marked.strokesKept = true;
	const of = new WeakMap<object, GPUTexture>();
	const stored = new WeakMap<object, { encoder: GPUCommandEncoder; depth: GPUTexture }>();
	const createView = g.GPUTexture.prototype.createView as GPUTexture["createView"];
	g.GPUTexture.prototype.createView = function (this: GPUTexture, desc?: GPUTextureViewDescriptor) {
		const view = createView.call(this, desc);
		of.set(view, this);
		return view;
	};
	const begin = g.GPUCommandEncoder.prototype
		.beginRenderPass as GPUCommandEncoder["beginRenderPass"];
	g.GPUCommandEncoder.prototype.beginRenderPass = function (
		this: GPUCommandEncoder,
		desc: GPURenderPassDescriptor,
	) {
		const pass = begin.call(this, desc);
		const at = desc.depthStencilAttachment;
		const depth = at ? of.get(at.view as object) : undefined;
		const want = keeping.want;
		if (
			at?.depthStoreOp === "store" &&
			depth &&
			want &&
			depth.format === "depth32float" &&
			depth.sampleCount === 1 &&
			depth.width === want.width &&
			depth.height === want.height
		)
			stored.set(pass, { encoder: this, depth });
		return pass;
	};
	const end = g.GPURenderPassEncoder.prototype.end as GPURenderPassEncoder["end"];
	g.GPURenderPassEncoder.prototype.end = function (this: GPURenderPassEncoder) {
		end.call(this);
		const kept = stored.get(this);
		const device = keeping.device;
		if (!kept || !device) return;
		if (keeping.copy && keeping.copy.width !== kept.depth.width) keeping.copy = null;
		keeping.copy ??= device.createTexture({
			size: [kept.depth.width, kept.depth.height],
			format: "depth32float",
			usage: 0x02 | 0x04 | 0x01,
		});
		kept.encoder.copyTextureToTexture({ texture: kept.depth }, { texture: keeping.copy }, [
			kept.depth.width,
			kept.depth.height,
		]);
	};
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

/** A place of made parts, lit as the example is; parts kept in SCENE_KINDS' order, as the id pass draws them. */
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
	for (const kind of SCENE_KINDS) {
		const of = sorted.filter((m) => m.kind === kind);
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((m, k) => {
			const part = template.slice();
			const words = new Uint32Array(part.buffer);
			words[12] = m.colour >>> 0;
			words[13] = 7000 + sorted.indexOf(m);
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
	};
	return { place, lighting: readLighting(doc), sorted };
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

// ---------------------------------------------------------------------------
// Drawing.

/** today: the detector alone; A: strokes; B: box estimate on blocks; Ball: box estimate on every kind. */
type Method = "today" | "A" | "B" | "Ball";
type Timer = (name: string) => GPURenderPassTimestampWrites | undefined;

interface Drawn {
	device: GPUDevice;
	sorted: Made[];
	segments: number;
	/** The frame redrawn from another camera. */
	at(cam: Camera): Promise<void>;
	colour(): Promise<Uint8Array>;
	/** A page by a method, with the parts' style slots and each slot's style; null where timed. */
	page(
		settings: SketchbookSettings,
		method: Method,
		styles: readonly StrokeStyle[],
		slots?: Uint8Array,
		time?: Timer,
	): Promise<Uint8Array | null>;
	/** Each pixel's owner: the part nearest the eye within `radius` pixels, -1 for none (from the last page's id pass). */
	owners(radius: number): Promise<Int32Array>;
}

async function drawScene(made: Made[], cam: Camera, width: number, height: number): Promise<Drawn> {
	const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
	const { SketchbookPasses } = await import(
		"../src/extensions/placeEditor/app/viewport/sketchbook.js"
	);
	const { place, lighting, sorted } = await placeOf(made);
	const q = qualityLevel(LEVEL);
	const features = onThisDevice(q.features);
	const view: WebGpuView = new WebGpuView("off");
	const stand = standInCanvas(width, height);
	await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
	view.resize(width, height);
	view.setQuality(viewQuality(q, 1));
	view.setRender({ ...DEFAULT_RENDER, features });
	const focused = { far: 0.5, near: 0, focus: 1e6, radius: 1e6 };
	const post = { ...lighting.post, depthOfField: lighting.post.depthOfField ?? focused };
	view.setLighting(litFor({ ...lighting, post }, features));
	keepDepth();
	keeping.want = null;
	keeping.copy = null;
	const inner = view as unknown as {
		device: GPUDevice;
		frameVp: Float32Array | null;
		building: Set<string>;
	};
	keeping.device = inner.device;
	view.setScene(place);
	const device = inner.device;
	let current = cam;
	const frame = async () => {
		view.draw(current);
		await view.settled();
	};
	for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) await frame();
	await view.pipelinesReady();
	const passes = new SketchbookPasses(device, "rgba8unorm");
	device.pushErrorScope("validation");
	const strokes = new StrokePasses(device);
	const refused = await device.popErrorScope();
	if (refused) throw new Error(refused.message);
	const target = device.createTexture({
		size: [width, height],
		format: "rgba8unorm",
		usage: 0x10 | 0x01,
	});
	// The page's targets, their edges one a copy can be made of and made into.
	const targets: SketchbookTargets = sketchbookTargets(device, width, height);
	targets.edges.destroy();
	targets.edges = device.createTexture({
		size: [width, height],
		format: "rgba8unorm",
		usage: 0x10 | 0x04 | 0x01 | 0x02,
	});
	const foundLines = device.createTexture({
		size: [width, height],
		format: "rgba8unorm",
		usage: 0x04 | 0x02,
	});
	const strokeTarget = device.createTexture({
		size: [width, height],
		format: "rgba16float",
		usage: 0x10 | 0x04 | 0x01,
	});
	const idTarget = device.createTexture({
		size: [width, height],
		format: "rgba32float",
		usage: 0x10 | 0x04 | 0x01,
	});
	const idDepth = device.createTexture({
		size: [width, height],
		format: "depth32float",
		usage: 0x10,
	});
	const lines = device.createBuffer({ size: LINES_FLOATS * 4, usage: 0x40 | 0x08 });
	const styleBuffer = device.createBuffer({ size: STROKE_STYLES * 8 * 4, usage: 0x40 | 0x08 });
	const strokeParts: StrokePart[] = sorted.map((m) => ({
		kind: m.kind,
		axes: m.axes,
		at: m.at,
		style: 0,
	}));
	const partBuffer = device.createBuffer({
		size: partBlock(strokeParts).byteLength,
		usage: 0x80 | 0x08,
	});
	const segs = sceneStrokes(strokeParts);
	const segBuffer = device.createBuffer({
		size: Math.max(16, segs.data.byteLength),
		usage: 0x80 | 0x08,
	});
	device.queue.writeBuffer(segBuffer, 0, segs.data as Float32Array<ArrayBuffer>);
	const firsts = new Map<SceneKind, [number, number]>();
	let first = 0;
	for (const kind of SCENE_KINDS) {
		const count = sorted.filter((m) => m.kind === kind).length;
		firsts.set(kind, [first, count]);
		first += count;
	}
	let about: SketchbookFrame | null = null;
	const at = async (next: Camera) => {
		current = next;
		for (let i = 0; i < 12; i++) await frame();
		keeping.want = { width, height };
		await frame();
		keeping.want = null;
		if (!inner.frameVp || !keeping.copy) throw new Error("nothing drawn");
		about = {
			viewProjection: inner.frameVp.slice(),
			eye: next.eye,
			sun: lighting.sun,
			width,
			height,
		};
	};
	await at(cam);
	return {
		device,
		sorted,
		segments: segs.count,
		at,
		colour: async () => pixels(device, stand.current()?.texture as GPUTexture),
		async owners(radius: number) {
			const ids = new Float32Array((await readBack(device, idTarget, 16)).buffer);
			const depth = new Float32Array(
				(await readBack(device, keeping.copy as GPUTexture, 4, "depth-only")).buffer,
			);
			const out = new Int32Array(width * height).fill(-1);
			for (let y = 0; y < height; y++)
				for (let x = 0; x < width; x++) {
					let best = -1;
					let bestD = -1;
					for (let dy = -radius; dy <= radius; dy++)
						for (let dx = -radius; dx <= radius; dx++) {
							const xx = Math.min(width - 1, Math.max(0, x + dx));
							const yy = Math.min(height - 1, Math.max(0, y + dy));
							const k = yy * width + xx;
							if (ids[k * 4] > 0.5 && depth[k] > bestD) {
								bestD = depth[k];
								best = Math.round(ids[k * 4]) - 1;
							}
						}
					out[y * width + x] = best;
				}
			return out;
		},
		async page(settings, method, styles, slots, time) {
			const now = about as SketchbookFrame;
			const shown = stand.current();
			if (!shown || !keeping.copy) return null;
			const sk = sketchbookUniforms(settings, now);
			device.queue.writeBuffer(
				lines,
				0,
				linesUniforms({
					viewProjection: now.viewProjection,
					inverse: sk.slice(0, 16),
					eye: now.eye,
					pixelAngle: sk[19],
					width,
					height,
					lineWidth: settings.lineWidth,
					boxAll: method === "Ball",
					brush: settings.lineStyle === "Brush",
					nearness: [sk[26], sk[27]],
				}) as Float32Array<ArrayBuffer>,
			);
			device.queue.writeBuffer(
				styleBuffer,
				0,
				strokeStyleBlock(styles) as Float32Array<ArrayBuffer>,
			);
			strokeParts.forEach((p, i) => {
				p.style = slots?.[i] ?? 0;
			});
			device.queue.writeBuffer(partBuffer, 0, partBlock(strokeParts) as Float32Array<ArrayBuffer>);
			await passes.papered(settings.paperType);
			const encoder = device.createCommandEncoder();
			const depthView = () => (keeping.copy as GPUTexture).createView({ aspect: "depth-only" });
			const from = { colour: shown.texture.createView(), depth: depthView() };
			const stamp: SketchbookStamp = (name) => (name === "edges" ? time?.("edges") : undefined);
			passes.prepare(encoder, from, settings, now, null, stamp, targets);
			const common: GPUBindGroupEntry[] = [
				{ binding: 0, resource: { buffer: lines } },
				{ binding: 1, resource: { buffer: styleBuffer } },
				{ binding: 2, resource: { buffer: partBuffer } },
			];
			// The id pass: method B's, and what the per-part pages are put together by.
			if (method === "B" || method === "Ball" || !time) {
				const pass = encoder.beginRenderPass({
					colorAttachments: [
						{
							view: idTarget.createView(),
							clearValue: [0, 0, 0, 0],
							loadOp: "clear",
							storeOp: "store",
						},
					],
					depthStencilAttachment: {
						view: idDepth.createView(),
						depthClearValue: 0,
						depthLoadOp: "clear",
						depthStoreOp: "discard",
					},
					timestampWrites: time?.("id"),
				});
				pass.setPipeline(strokes.id);
				pass.setBindGroup(
					0,
					device.createBindGroup({
						layout: strokes.id.getBindGroupLayout(0),
						entries: [common[0], common[2]],
					}),
				);
				for (const kind of SCENE_KINDS) {
					const mesh = strokes.meshes.get(kind);
					const [start, count] = firsts.get(kind) ?? [0, 0];
					if (!mesh || count === 0) continue;
					pass.setVertexBuffer(0, mesh.vertices);
					pass.setIndexBuffer(mesh.indices, "uint32");
					pass.drawIndexed(mesh.count, count, 0, 0, start);
				}
				pass.end();
			}
			if (method !== "today") {
				encoder.copyTextureToTexture({ texture: targets.edges }, { texture: foundLines }, [
					width,
					height,
				]);
				if (method === "A") {
					const pass = encoder.beginRenderPass({
						colorAttachments: [
							{
								view: strokeTarget.createView(),
								clearValue: [0, 0, 0, 0],
								loadOp: "clear",
								storeOp: "store",
							},
						],
						timestampWrites: time?.("strokes"),
					});
					pass.setPipeline(strokes.strokes);
					pass.setBindGroup(
						0,
						device.createBindGroup({
							layout: strokes.strokes.getBindGroupLayout(0),
							entries: [
								...common,
								{ binding: 3, resource: { buffer: segBuffer } },
								{ binding: 4, resource: depthView() },
								{ binding: 5, resource: foundLines.createView() },
							],
						}),
					);
					pass.draw(6, segs.count);
					pass.end();
					const combine = encoder.beginRenderPass({
						colorAttachments: [
							{ view: targets.edges.createView(), loadOp: "clear", storeOp: "store" },
						],
						timestampWrites: time?.("combine"),
					});
					combine.setPipeline(strokes.combine);
					combine.setBindGroup(
						0,
						device.createBindGroup({
							layout: strokes.combine.getBindGroupLayout(0),
							entries: [
								{ binding: 0, resource: foundLines.createView() },
								{ binding: 1, resource: strokeTarget.createView() },
							],
						}),
					);
					combine.draw(3);
					combine.end();
				} else {
					const pass = encoder.beginRenderPass({
						colorAttachments: [
							{ view: targets.edges.createView(), loadOp: "clear", storeOp: "store" },
						],
						timestampWrites: time?.("approx"),
					});
					pass.setPipeline(strokes.approx);
					pass.setBindGroup(
						0,
						device.createBindGroup({
							layout: strokes.approx.getBindGroupLayout(0),
							entries: [
								...common,
								{ binding: 3, resource: foundLines.createView() },
								{ binding: 4, resource: idTarget.createView() },
								{ binding: 5, resource: depthView() },
							],
						}),
					);
					pass.draw(3);
					pass.end();
				}
			}
			const pass = encoder.beginRenderPass({
				colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
				timestampWrites: time?.("page"),
			});
			passes.lay(pass);
			pass.end();
			device.queue.submit([encoder.finish()]);
			if (process.env.SKETCH_DEBUG && method === "A") await debugStrokes(device, strokeTarget);
			if (time) {
				await device.queue.onSubmittedWorkDone();
				return null;
			}
			return pixels(device, target);
		},
	};
}

// ---------------------------------------------------------------------------
// Settings for the sheets.

/** The lines alone on paper: what the line controls change, and nothing over them. */
const DRAWING: Partial<SketchbookSettings> = {
	colorTransparency: 1,
	shadingTransparency: 1,
	edgeFade: 0,
};
const ink = (more: Partial<SketchbookSettings> = {}): SketchbookSettings => ({
	...SKETCHBOOK_DEFAULTS,
	...DRAWING,
	...more,
});
const brush = (more: Partial<SketchbookSettings> = {}) => ink({ lineStyle: "Brush", ...more });
const fullPage = (more: Partial<SketchbookSettings> = {}): SketchbookSettings => ({
	...SKETCHBOOK_DEFAULTS,
	edgeFade: 0,
	...more,
});
const st = (more: Partial<StrokeStyle>): StrokeStyle => ({ ...STROKE_DEFAULTS, ...more });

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

/** One object's overrides in the cascade: the line controls, and per-part page settings. */
interface Over {
	stroke?: StrokeOverrides;
	look?: Partial<SketchbookSettings>;
}

const W = 1920;
const H = 1080;
/** The middle quarter at 1:1: where each scene's camera puts its shapes. */
const MID: [number, number, number, number] = [480, 270, 960, 540];
const WIDE = MID;

describe.skipIf(!OUT || !found)("SketchbookEffect's line controls: the concept's sheets", () => {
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

	it.skipIf(!wants("sheets"))("draws the still sheets", { timeout: 1_800_000 }, async () => {
		const s = await drawScene(shapes(), camera([-3, 13, 30], [-1.5, 1.5, -2]), W, H);
		savePng("pages/shapes-plain", await s.colour(), W, H);
		const go = (
			settings: SketchbookSettings,
			method: Method,
			style: StrokeStyle = STROKE_DEFAULTS,
		) => s.page(settings, method, [style]) as Promise<Uint8Array>;
		const sheet = async (
			name: string,
			shows: string,
			tiles: [string, SketchbookSettings, Method, StrokeStyle?][],
		) => {
			const pages: Tile[] = [];
			for (const [text, settings, method, style] of tiles)
				pages.push({ page: await go(settings, method, style), text, crop: MID });
			contact(name, pages, 2, W);
			note(`${name}.png — ${shows}`);
		};
		await sheet("01-today", "Today's lines: Ink and Brush alone, then on the full page", [
			["Today Ink", ink(), "today"],
			["Today Brush", brush(), "today"],
			["Today Ink, full page", fullPage(), "today"],
			["Today Brush, full page", fullPage({ lineStyle: "Brush" }), "today"],
		]);
		for (const m of ["A", "B"] as const) {
			const pre = (k: number) => String(k + 2 + (m === "A" ? 0 : 5)).padStart(2, "0");
			const none = m === "B" ? " (none in B)" : "";
			await sheet(`${pre(0)}-${m}-extent`, `Method ${m}: LineExtent 1, 0.8, 0.6, 0.4 (Ink)`, [
				[`${m} LineExtent 1`, ink(), m, st({ extent: 1 })],
				[`${m} LineExtent 0.8`, ink(), m, st({ extent: 0.8 })],
				[`${m} LineExtent 0.6`, ink(), m, st({ extent: 0.6 })],
				[`${m} LineExtent 0.4`, ink(), m, st({ extent: 0.4 })],
			]);
			await sheet(
				`${pre(1)}-${m}-fade`,
				`Method ${m}: LineFade Ends at 15% and 40%; Centre at LineFadeLength 0 and 0.5 (Ink)`,
				[
					[`${m} LineFade Ends 15%`, ink(), m, st({ fade: "Ends", fadeLength: 0.15 })],
					[`${m} LineFade Ends 40%`, ink(), m, st({ fade: "Ends", fadeLength: 0.4 })],
					[`${m} LineFade Centre 0`, ink(), m, st({ fade: "Centre", fadeLength: 0 })],
					[`${m} LineFade Centre 0.5`, ink(), m, st({ fade: "Centre", fadeLength: 0.5 })],
				],
			);
			await sheet(
				`${pre(2)}-${m}-overshoot-pressure`,
				`Method ${m}: LineOvershoot 8 and 16 px; LinePressure Taper and Swell (Ink)`,
				[
					[`${m} LineOvershoot 8${none}`, ink(), m, st({ overshoot: 8 })],
					[`${m} LineOvershoot 16${none}`, ink(), m, st({ overshoot: 16 })],
					[`${m} LinePressure Taper`, ink(), m, st({ pressure: "Taper" })],
					[`${m} LinePressure Swell`, ink(), m, st({ pressure: "Swell" })],
				],
			);
			await sheet(
				`${pre(3)}-${m}-brush`,
				`Method ${m}: LineStyle Brush with BrushTexture Dry, Wet, Bristle; Dry + Taper`,
				[
					[`${m} Brush, BrushTexture Dry`, brush(), m, st({ brush: "Dry" })],
					[`${m} Brush, BrushTexture Wet${none}`, brush(), m, st({ brush: "Wet" })],
					[`${m} Brush, BrushTexture Bristle${none}`, brush(), m, st({ brush: "Bristle" })],
					[`${m} Brush, Dry + Taper`, brush(), m, st({ brush: "Dry", pressure: "Taper" })],
				],
			);
			await sheet(`${pre(4)}-${m}-combined`, `Method ${m}: a few together, two on the full page`, [
				[`${m} LineExtent .85 + Overshoot 10`, ink(), m, st({ extent: 0.85, overshoot: 10 })],
				[
					`${m} Ends 30% + Swell`,
					ink(),
					m,
					st({ fade: "Ends", fadeLength: 0.3, pressure: "Swell" }),
				],
				[
					`${m} Full page, Extent .7 Ends 20%`,
					fullPage(),
					m,
					st({ extent: 0.7, fade: "Ends", fadeLength: 0.2 }),
				],
				[
					`${m} Full page, Brush Wet + Taper`,
					fullPage({ lineStyle: "Brush" }),
					m,
					st({ brush: "Wet", pressure: "Taper" }),
				],
			]);
		}
		const six = st({ extent: 0.6 });
		const a6 = await go(ink(), "A", six);
		const b6 = await go(ink(), "B", six);
		const all6 = await go(ink(), "Ball", six);
		const today = await go(ink(), "today");
		const stair: [number, number, number, number] = [540, 400, 480, 270];
		const round: [number, number, number, number] = [850, 380, 480, 270];
		const four = st({ extent: 0.4 });
		const a4 = await go(ink(), "A", four);
		const all4 = await go(ink(), "Ball", four);
		contact(
			"12-B-breaks",
			[
				{ page: a6, text: "A LineExtent 0.6", crop: MID },
				{ page: b6, text: "B LineExtent 0.6 (blocks only)", crop: MID },
				{ page: all6, text: "B, every kind by its box", crop: MID },
				{ page: today, text: "Today", crop: MID },
			],
			2,
			W,
		);
		note(
			"12-B-breaks.png — LineExtent 0.6: A; B on blocks only (other kinds whole); B with every kind taken as its box; today",
		);
		contact(
			"13-A-vs-B-zoom",
			[
				{ page: a6, text: "A: stair, ladder (2x)", crop: stair, zoom: 2 },
				{ page: b6, text: "B: stair, ladder (2x)", crop: stair, zoom: 2 },
				{ page: a4, text: "A LineExtent 0.4: wedges, cylinders, ball (2x)", crop: round, zoom: 2 },
				{ page: all4, text: "B by box, 0.4: the same (2x)", crop: round, zoom: 2 },
			],
			2,
			W,
		);
		note(
			"13-A-vs-B-zoom.png — At 2x: A then B at LineExtent 0.6 on the stair and ladder; A then B-by-box at LineExtent 0.4 on the wedge, corner wedge, cylinders and ball",
		);
		note(`(shapes: ${s.sorted.length} parts, ${s.segments} stroke segments)`);
	});

	it.skipIf(!wants("instances"))("draws the per-part sheets", { timeout: 1_800_000 }, async () => {
		const effect: StrokeResolved = {
			...STROKE_DEFAULTS,
			lineStyle: "Ink",
			lineWidth: SKETCHBOOK_DEFAULTS.lineWidth,
		};
		/**
		 * A page with per-part styles: each part's settings resolved through the
		 * cascade (its own style, its Models' innermost first, its material's,
		 * the effect's), a slot for each distinct set, and a page drawn for each
		 * distinct look, each pixel taken from its owner's.
		 */
		const perPart = async (
			s: Drawn,
			method: Method,
			cascade: {
				models?: Record<string, Over>;
				parts?: Record<string, Over>;
				materials?: Record<string, Over>;
			},
			base: (more: Partial<SketchbookSettings>) => SketchbookSettings,
		) => {
			const resolved = s.sorted.map((m) => {
				const part = m.models && m.name ? cascade.parts?.[`${m.models[0]}.${m.name}`] : undefined;
				const models = (m.models ?? [])
					.map((n) => cascade.models?.[n])
					.filter((o): o is Over => !!o);
				const material = m.material ? cascade.materials?.[m.material] : undefined;
				const stroke = resolveStroke(
					effect,
					material?.stroke,
					[part, ...models].filter((o): o is Over => !!o).map((o) => o.stroke ?? {}),
				);
				const look = Object.assign(
					{},
					material?.look,
					...[...models].reverse().map((o) => o.look ?? {}),
					part?.look,
				) as Partial<SketchbookSettings>;
				return { ...stroke, look };
			});
			const { slots, byPart } = strokeSlots(effect, resolved);
			const lookOf = (x: StrokeResolved & { look?: Partial<SketchbookSettings> }) =>
				JSON.stringify({ lineStyle: x.lineStyle, lineWidth: x.lineWidth, ...(x.look ?? {}) });
			const looks = [...new Set(slots.map(lookOf))];
			const pages = new Map<string, Uint8Array>();
			for (const look of looks)
				pages.set(
					look,
					(await s.page(base(JSON.parse(look)), method, slots, byPart)) as Uint8Array,
				);
			if (looks.length === 1) return pages.get(looks[0]) as Uint8Array;
			// A surface is its own part's look; a line on it, where the nearer part
			// within three pixels draws one, that part's: the rule where two styles meet.
			const own = await s.owners(0);
			const near = await s.owners(3);
			const pageOf = (o: number) =>
				pages.get(o >= 0 ? lookOf(slots[byPart[o]]) : lookOf(effect)) as Uint8Array;
			const L = (p: Uint8Array, i: number) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
			const out = new Uint8Array(W * H * 4);
			for (let i = 0; i < W * H; i++) {
				const mine = pageOf(own[i]);
				const nearer = pageOf(near[i]);
				const from = nearer !== mine && L(nearer, i * 4) < L(mine, i * 4) - 30 ? nearer : mine;
				out.set(from.subarray(i * 4, i * 4 + 4), i * 4);
			}
			return out;
		};
		const two = await drawScene(houses([-6, 6]), camera([0, 9, 19], [0, 3.2, -3]), W, H);
		const twoModels = {
			models: {
				HouseA: { stroke: { extent: 0.7, fade: "Ends", fadeLength: 0.2 } } as Over,
				HouseB: { stroke: { lineStyle: "Brush", brush: "Dry", pressure: "Taper" } } as Over,
			},
		};
		const today = (await two.page(ink(), "today", [STROKE_DEFAULTS])) as Uint8Array;
		contact(
			"14-per-instance",
			[
				{ page: today, text: "Today: no styles", crop: WIDE },
				{
					page: await perPart(two, "A", twoModels, ink),
					text: "A: HouseA Extent .7 Ends 20%; HouseB Brush Dry Taper",
					crop: WIDE,
				},
				{ page: await perPart(two, "B", twoModels, ink), text: "B: the same styles", crop: WIDE },
				{
					page: await perPart(two, "A", twoModels, fullPage),
					text: "A: the same, full page",
					crop: WIDE,
				},
			],
			2,
			W,
		);
		note(
			"14-per-instance.png — Two Models, each with a SketchbookStyle: HouseA LineExtent 0.7 + LineFade Ends 20%; HouseB LineStyle Brush + BrushTexture Dry + LinePressure Taper. Today, A, B, A on the full page",
		);
		const cascade = {
			models: { HouseB: { stroke: { extent: 0.6 } } as Over },
			parts: { "HouseB.Chimney": { stroke: { lineWidth: 4 } } as Over },
			materials: { Wood: { stroke: { fade: "Centre", fadeLength: 0.3 } } as Over },
		};
		const aCas = await perPart(two, "A", cascade, ink);
		contact(
			"15-cascade",
			[
				{ page: aCas, text: "A cascade", crop: WIDE },
				{ page: await perPart(two, "B", cascade, ink), text: "B cascade", crop: WIDE },
				{
					page: await perPart(two, "A", cascade, fullPage),
					text: "A cascade, full page",
					crop: WIDE,
				},
				{ page: aCas, text: "A: HouseB at 2x", crop: [905, 395, 480, 270], zoom: 2 },
			],
			2,
			W,
		);
		note(
			"15-cascade.png — The effect: Ink, whole edges. HouseB's Model style overrides only LineExtent (0.6); its Chimney's own style overrides only LineWidth (4); both doors are Wood, whose SketchbookMaterialProperties overrides only LineFade (Centre 0.3). A, B, A on the full page, HouseB at 2x",
		);
		const three = await drawScene(houses([-10, 0, 10]), camera([0, 11, 25], [0, 3.2, -3]), W, H);
		const mixed = {
			models: {
				HouseA: {
					look: { lineStyle: "Charcoal", hatchStyle: "Stipple", shadingStyle: "Pastel" },
				} as Over,
				HouseB: { look: { lineStyle: "Ink", hatchStyle: "Crosshatch" } } as Over,
				HouseC: {
					look: {
						palette: "Sepia",
						lineStyle: "Pencil",
						hatchStyle: "Parallel",
						shadingStyle: "Pencil",
					},
					stroke: { extent: 0.85, overshoot: 8 },
				} as Over,
			},
		};
		const todayThree = (await three.page(fullPage(), "today", [STROKE_DEFAULTS])) as Uint8Array;
		const mixedA = await perPart(three, "A", mixed, fullPage);
		contact(
			"17-mixed-styles",
			[
				{ page: todayThree, text: "Today: the effect's look everywhere", crop: WIDE },
				{
					page: mixedA,
					text: "Charcoal+Stipple+Pastel / Ink+Crosshatch / Sepia Pencil",
					crop: WIDE,
				},
				{ page: mixedA, text: "HouseA and HouseB at 2x", crop: [580, 380, 480, 270], zoom: 2 },
				{ page: mixedA, text: "HouseC at 2x", crop: [965, 380, 480, 270], zoom: 2 },
			],
			2,
			W,
		);
		note(
			"17-mixed-styles.png — Whole looks per Model, full page: HouseA LineStyle Charcoal + HatchStyle Stipple + ShadingStyle Pastel; HouseB Ink + Crosshatch (the effect's); HouseC Palette Sepia + LineStyle Pencil + HatchStyle Parallel + ShadingStyle Pencil, LineExtent 0.85 and LineOvershoot 8 (method A). Paper, edge fade and sky stay the effect's. Mocked: each pixel from its owner's page",
		);
	});

	for (const [speed, step, drop] of [
		["fast", 0.006, 0.04],
		["slow", 0.0004, 0.003],
	] as const)
		it.skipIf(!wants("motion"))(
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
				const s = await drawScene(shapes(), orbit(0), W, H);
				const style = st({ extent: 0.7, fade: "Ends", fadeLength: 0.2 });
				const runs: [string, Method, SketchbookSettings, StrokeStyle][] = [
					["Today Ink", "today", ink(), STROKE_DEFAULTS],
					["A Ink, Extent .7 Ends 20%", "A", ink(), style],
					["B Ink, Extent .7 Ends 20%", "B", ink(), style],
					["Today Brush", "today", brush(), STROKE_DEFAULTS],
					["A Brush, Dry + Taper", "A", brush(), st({ brush: "Dry", pressure: "Taper" })],
					["B Brush, Dry + Taper", "B", brush(), st({ brush: "Dry", pressure: "Taper" })],
				];
				const frames = new Map<string, Uint8Array[]>();
				for (let k = 0; k < 6; k++) {
					await s.at(orbit(k));
					for (const [name, method, settings, sty] of runs) {
						const list = frames.get(name) ?? [];
						list.push((await s.page(settings, method, [sty])) as Uint8Array);
						frames.set(name, list);
					}
				}
				note("");
				note(
					`Motion, ${speed}: 6 frames, the camera orbiting ${((step * 180) / Math.PI).toFixed(3)}° and dropping ${drop} studs a frame (about ${speed === "fast" ? "6" : "0.4"} px of movement at the shapes), each frame at rest (no trail). ΔL in 0–255 luminance, the mean of the 5 frame pairs.`,
				);
				note("| Lines | mean ΔL, whole frame | mean ΔL, line pixels | 99.9th percentile ΔL |");
				note("|---|---|---|---|");
				for (const [name] of runs) {
					const list = frames.get(name) as Uint8Array[];
					const ds = list.slice(1).map((f, k) => difference(list[k], f));
					const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
					note(
						`| ${name} | ${mean(ds.map((d) => d.mean)).toFixed(3)} | ${mean(ds.map((d) => d.lines)).toFixed(2)} | ${mean(ds.map((d) => d.p999)).toFixed(1)} |`,
					);
				}
				note("");
				for (const group of [runs.slice(0, 3), runs.slice(3)]) {
					const tiles: Tile[] = [];
					const crop: [number, number, number, number] = [700, 420, 320, 180];
					for (const [name] of group) {
						const list = frames.get(name) as Uint8Array[];
						list.forEach((page, k) => {
							tiles.push({ page, text: k === 0 ? name.split(",")[0] : `${k + 1}`, crop });
						});
						list.slice(1).forEach((page, k) => {
							const d = new Uint8Array(page.length);
							for (let i = 0; i < page.length; i += 4) {
								const v = Math.min(
									255,
									Math.abs(page[i] + page[i + 1] - list[k][i] - list[k][i + 1]) * 2,
								);
								d.set([255 - v, 255 - v, 255 - v, 255], i);
							}
							tiles.push({ page: d, text: `${k + 1}-${k + 2}`, crop });
						});
						tiles.push({ page: new Uint8Array(W * H * 4).fill(255), text: " ", crop });
					}
					const which = group[0][0].includes("Brush") ? "brush" : "ink";
					contact(`16-motion-${speed}-${which}`, tiles, 6, W);
					note(
						`16-motion-${speed}-${which}.png — ${group.map((g) => g[0]).join(" / ")}: each two rows, six consecutive frames, then the five differences ×4 (white: no change); a 320×180 crop at 1:1`,
					);
				}
			},
		);

	it.skipIf(!wants("cost"))("times each method", { timeout: 1_800_000 }, async () => {
		note("");
		note(
			"GPU time: Dawn on this desktop's GPU, timestamp queries, median of 40 frames. Today's: the edges and page passes. A adds its strokes and combine passes; B its id pass (every part drawn again) and its estimate.",
		);
		note(
			"| Scene | Size | Today (edges + page) | A adds (strokes + combine) | B adds (id + estimate) | A's segments | A's segment memory, prototype |",
		);
		note("|---|---|---|---|---|---|---|");
		for (const [name, made, cam] of [
			["shapes", shapes(), camera([-3, 13, 30], [-1.5, 1.5, -2])],
			["city of 19,600 blocks", city(), camera([-430, 150, -430], [0, 0, 0])],
		] as [string, Made[], Camera][])
			for (const [width, height] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const s = await drawScene(made, cam, width, height);
				const device = s.device;
				if (!device.features.has("timestamp-query")) {
					note("No timestamp queries on this adapter.");
					return;
				}
				if (width === 1920 && name.startsWith("city"))
					savePng("pages/city-plain", await s.colour(), width, height);
				const names = ["edges", "page", "id", "strokes", "combine", "approx"];
				const queries = device.createQuerySet({ type: "timestamp", count: names.length * 2 });
				const resolved = device.createBuffer({ size: names.length * 16, usage: 0x200 | 0x04 });
				const read = device.createBuffer({ size: names.length * 16, usage: 0x08 | 0x01 });
				const time: Timer = (pass) => ({
					querySet: queries,
					beginningOfPassWriteIndex: names.indexOf(pass) * 2,
					endOfPassWriteIndex: names.indexOf(pass) * 2 + 1,
				});
				const style = st({ extent: 0.7, fade: "Ends", fadeLength: 0.2 });
				const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
				const ms: Record<string, number> = {};
				for (const method of ["A", "B"] as const) {
					const samples: number[][] = names.map(() => []);
					for (let i = 0; i < 50; i++) {
						await s.page(ink(), method, [style], undefined, time);
						const encoder = device.createCommandEncoder();
						encoder.resolveQuerySet(queries, 0, names.length * 2, resolved, 0);
						encoder.copyBufferToBuffer(resolved, 0, read, 0, names.length * 16);
						device.queue.submit([encoder.finish()]);
						await read.mapAsync(0x01);
						const stamps = new BigInt64Array(read.getMappedRange().slice(0));
						read.unmap();
						if (i < 10) continue;
						names.forEach((_, k) => {
							samples[k].push(Number(stamps[k * 2 + 1] - stamps[k * 2]) / 1e6);
						});
					}
					const keep = method === "A" ? ["edges", "page", "strokes", "combine"] : ["id", "approx"];
					names.forEach((n, k) => {
						if (keep.includes(n)) ms[n] = median(samples[k]);
					});
				}
				const mb = (s.segments * STROKE_FLOATS * 4) / 1e6;
				note(
					`| ${name} | ${width}×${height} | ${(ms.edges + ms.page).toFixed(3)} ms | +${(ms.strokes + ms.combine).toFixed(3)} ms (${ms.strokes.toFixed(3)} + ${ms.combine.toFixed(3)}) | +${(ms.id + ms.approx).toFixed(3)} ms (${ms.id.toFixed(3)} + ${ms.approx.toFixed(3)}) | ${s.segments.toLocaleString("en-GB")} | ${mb.toFixed(2)} MB |`,
				);
			}
	});
});

// Not gated: the concept's arithmetic.
describe("the line controls' arithmetic", () => {
	it("leaves today's lines whole at the defaults", () => {
		for (const u of [0, 0.001, 0.2, 0.5, 0.999, 1]) expect(strokeKept(STROKE_DEFAULTS, u)).toBe(1);
	});

	it("draws the middle share of an edge for LineExtent", () => {
		const s = { ...STROKE_DEFAULTS, extent: 0.6 };
		expect(strokeKept(s, 0.5)).toBe(1);
		expect(strokeKept(s, 0.19)).toBe(0);
		expect(strokeKept(s, 0.81)).toBe(0);
	});

	it("fades the ends over LineFadeLength", () => {
		const s = { ...STROKE_DEFAULTS, fade: "Ends" as const, fadeLength: 0.2 };
		expect(strokeKept(s, 0)).toBe(0);
		expect(strokeKept(s, 0.5)).toBe(1);
		expect(strokeKept(s, 0.1)).toBeCloseTo(0.5, 5);
	});

	it("finds a block's twelve edges, a wedge's nine, a corner wedge's eight, a cylinder's two rims, a ball's none", () => {
		expect(kindChains("block")).toHaveLength(12);
		expect(kindChains("wedge")).toHaveLength(9);
		expect(kindChains("cornerWedge")).toHaveLength(8);
		const rims = kindChains("cylinder");
		expect(rims).toHaveLength(2);
		expect(rims.every((c) => c.closed && c.points.length === 32)).toBe(true);
		expect(kindChains("ball")).toHaveLength(0);
		expect(unitChains(meshFor("block")).every((c) => !c.closed && c.points.length === 2)).toBe(
			true,
		);
	});

	it("resolves each setting from the most specific object that overrides it", () => {
		const effect: StrokeResolved = { ...STROKE_DEFAULTS, lineStyle: "Ink", lineWidth: 1.6 };
		const material: StrokeOverrides = { fade: "Centre", extent: 0.9 };
		const model: StrokeOverrides = { extent: 0.6 };
		const outer: StrokeOverrides = { extent: 0.5, lineStyle: "Brush" };
		const part: StrokeOverrides = { lineWidth: 4 };
		expect(resolveStroke(effect, material, [part, model, outer])).toMatchObject({
			lineWidth: 4,
			extent: 0.6,
			lineStyle: "Brush",
			fade: "Centre",
			pressure: "Even",
		});
	});

	it("gives each distinct resolved style one slot, the effect's slot 0", () => {
		const effect: StrokeResolved = { ...STROKE_DEFAULTS, lineStyle: "Ink", lineWidth: 1.6 };
		const a = { ...effect, extent: 0.5 };
		const { slots, byPart, over } = strokeSlots(effect, [effect, a, { ...a }, effect], 2);
		expect(slots).toHaveLength(2);
		expect([...byPart]).toEqual([0, 1, 1, 0]);
		expect(over).toBe(0);
		expect(strokeSlots(effect, [a, { ...a, extent: 0.4 }], 2).over).toBe(1);
	});

	it("lays a block's edges out as segments, u from 0 to 1 along each", () => {
		const { data, count } = sceneStrokes([
			{ kind: "block", axes: [2, 0, 0, 0, 2, 0, 0, 0, 2], at: [0, 0, 0], style: 0 },
		]);
		expect(count).toBe(12);
		expect(data.length).toBe(12 * STROKE_FLOATS);
		expect(data[3]).toBe(0);
		expect(data[7]).toBe(1);
		expect(data[8]).toBeCloseTo(2, 5);
	});
});

/** The strokes' target as an image, for looking into the prototype: red kept, green claimed, blue own ink. */
async function debugStrokes(device: GPUDevice, texture: GPUTexture): Promise<void> {
	const half = new Uint16Array((await readBack(device, texture, 8)).buffer);
	const f16 = (h: number) => {
		const e = (h >> 10) & 31;
		const m = h & 1023;
		return e === 0 ? m / 16777216 : (1 + m / 1024) * 2 ** (e - 15);
	};
	const out = new Uint8Array((half.length / 4) * 4);
	for (let i = 0; i < half.length; i += 4)
		out.set([f16(half[i]) * 255, f16(half[i + 1]) * 255, f16(half[i + 2]) * 255, 255], i);
	savePng(`debug/strokes-${Date.now()}`, out, texture.width, texture.height);
}
