/**
 * SketchbookEffect's later page edges (sketchbook.ts): the EdgeStyles Bleed,
 * Taped, Dry, Hatched, Stipple and Watercolour, and the EdgeFadeShapes Splash, Diagonal,
 * Horizon and Grounded. As settings: listed after the others and told to
 * the shaders by their place; the horizon's line from the camera's pitch;
 * Splash's seed the effect's own; the bleed texture repeating at its edges.
 * On Dawn, drawn by the view: at no fade every one the page with none; each
 * its own way; at all of it nothing painted; and the edges that are the
 * screen's own (Splash, Bleed, Dry, Stipple, Watercolour) still on it as the camera
 * slides over an even floor.
 *
 * SKETCHBOOK_EDGES names a folder: sheets of each at 1920×1080 (and Bleed
 * and Splash at 2732×2048) are written into it as PNGs, with notes.txt
 * (luminance, the page pass's GPU time). Not part of the suite. With
 * SKETCHBOOK_EDGES_BASE naming a copy of an earlier tree's `src`, its view
 * draws the defaults and the earlier edges to compare against byte for byte.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { ROSWAAL_CLASSES } from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_BLEED_SIZE,
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_EDGE_FADE_SHAPES,
	SKETCHBOOK_EDGE_STYLES,
	type SketchbookPasses,
	type SketchbookSettings,
	type SketchbookStamp,
	sketchbookBleed,
	sketchbookEdgeFade,
	sketchbookHorizon,
	sketchbookPageWgsl,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEdgeFadeShape,
	type SketchbookEdgeStyle,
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

const OUT = process.env.SKETCHBOOK_EDGES;
const BASE = process.env.SKETCHBOOK_EDGES_BASE;
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const held: unknown[] = [];

const NEW_STYLES: SketchbookEdgeStyle[] = [
	"Bleed",
	"Taped",
	"Dry",
	"Hatched",
	"Stipple",
	"Watercolour",
];
const NEW_SHAPES: SketchbookEdgeFadeShape[] = ["Splash", "Diagonal", "Horizon", "Grounded"];
const OLD_STYLES: SketchbookEdgeStyle[] = ["Ragged", "Torn", "Brushed", "Soft"];
const OLD_SHAPES: SketchbookEdgeFadeShape[] = [
	"Ellipse",
	"Margins",
	"Corners",
	"Bands",
	"Selection",
];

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
	text: string;
	/** Left, top, width and height in the page; at its own size. Left out: the whole page, halved. */
	crop?: [number, number, number, number];
	height: number;
}

/** Tiles, two to a row, each the same size, labelled. */
function sheet(name: string, tiles: Tile[]): void {
	if (!OUT) return;
	const size = (t: Tile) => (t.crop ? [t.crop[2], t.crop[3]] : [t.width >> 1, t.height >> 1]);
	const [tw, th] = size(tiles[0]);
	const across = 2;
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
}

const box = (size: number[], at: number[], colour: number, kind: SceneKind = "block"): Made => ({
	kind,
	axes: [size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]],
	at,
	colour,
});

/** A green floor, blocks of a few colours, a ball and a dark tower: the sky above them. */
function blocks(): Made[] {
	return [
		box([400, 2, 400], [0, -1, 0], 0xff509a5a),
		box([6, 6, 6], [-9, 3, -8], 0xff2a2ad0),
		box([5, 10, 5], [7, 5, -12], 0xff181010),
		box([8, 4, 5], [1, 2, -2], 0xffc08a3a),
		box([4, 4, 4], [-3, 2, 6], 0xff40c0e0, "ball"),
		box([3, 7, 3], [14, 3.5, 2], 0xff8050b0),
		box([40, 14, 2], [-12, 7, -40], 0xffb0c0d8),
		box([3, 3, 3], [-16, 1.5, 4], 0xff3070e0),
	];
}

/** An even floor and nothing on it: what the page makes of it is the same anywhere along it. */
function floor(): Made[] {
	return [box([4000, 2, 4000], [0, -1, 0], 0xff3a80c0)];
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const BLOCKS_AT = camera([0, 9, 26], [0, 3, -6]);
/** Looking steeply down at the even floor, from x along it. */
const FLOOR_AT = (x: number) => camera([x, 60, 18], [x, 0, 0]);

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
	let id = 7000;
	for (const kind of SCENE_KINDS) {
		const of = made.filter((m) => m.kind === kind);
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((m, k) => {
			const part = template.slice();
			const words = new Uint32Array(part.buffer);
			words[12] = m.colour >>> 0;
			words[13] = id++;
			words[14] = plastic;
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
	return { place, lighting: readLighting(doc) };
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

/** The bare paper's luminance. */
const PAPER = (0.2126 * 244 + 0.7152 * 238 + 0.0722 * 226) / 255;

/** Ellipse's measure at a pixel, as the page works it out: 1 in the middle, 0 at the screen's edges. */
function ellipseField(x: number, y: number, w: number, h: number): number {
	const ox = Math.abs(((x + 0.5) / w) * 2 - 1);
	const oy = Math.abs(((y + 0.5) / h) * 2 - 1);
	return 1 - (ox ** 4 + oy ** 4) ** 0.25;
}

/**
 * Where an edge fade's border lies in a shape's measure, as the page works it
 * out: Ragged's edge on average, and a band's width past it and within it.
 */
function bandsOf(fade: number): { past: [number, number]; within: [number, number]; edge: number } {
	const { border, push } = sketchbookEdgeFade(fade);
	const band = border * 0.6;
	const edge = push + band * 0.66;
	return {
		edge,
		past: [edge - band * 1.1, edge - band * 0.15],
		within: [edge + band * 0.35, edge + band * 1.2],
	};
}

/** Mean luminance, and its tenth percentile, over the pixels `within` says. */
function lumaOver(
	page: Uint8Array,
	w: number,
	h: number,
	within: (x: number, y: number) => boolean,
): { mean: number; p10: number; n: number } {
	const hist = new Uint32Array(256);
	let sum = 0;
	let n = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			if (!within(x, y)) continue;
			const l = L(page, (y * w + x) * 4);
			sum += l;
			hist[Math.round(l * 255)]++;
			n++;
		}
	let acc = 0;
	let p10 = 0;
	for (let v = 0; v < 256; v++) {
		acc += hist[v];
		if (acc >= n * 0.1) {
			p10 = v / 255;
			break;
		}
	}
	return { mean: n ? sum / n : 0, p10, n };
}

/** The mean move in luminance between two frames, 0 to 255, over the pixels `within` says. */
function moved(
	a: Uint8Array,
	b: Uint8Array,
	w: number,
	h: number,
	within: (x: number, y: number) => boolean = () => true,
): number {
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

/** Pixels with colour in them: their most of red, green and blue less their least past 30. */
function coloured(page: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < page.length; i += 4)
		if (
			Math.max(page[i], page[i + 1], page[i + 2]) - Math.min(page[i], page[i + 1], page[i + 2]) >
			30
		)
			n++;
	return n;
}

/** Pixels darker than a luminance. */
function darker(page: Uint8Array, than: number): number {
	let n = 0;
	for (let i = 0; i < page.length; i += 4) if (L(page, i) < than) n++;
	return n;
}

// ---------------------------------------------------------------------------
// As settings.

describe("SketchbookEffect's later edges, as settings", () => {
	const setting = (name: string) =>
		ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name) as unknown as {
			items: string[];
			default: string;
			description: string;
		};
	const frame = {
		viewProjection: multiply(
			perspective(FOV_Y, 1.5, 0.5, 5000, true, true),
			lookAt([0, 9, 26], [0, 3, -6]),
		),
		eye: [0, 9, 26],
		sun: [0.3, 0.8, 0.4],
		width: 960,
		height: 640,
	};

	it("lists each after the ones before, the first still the default", () => {
		expect(setting("EdgeStyle").items).toEqual([...OLD_STYLES, ...NEW_STYLES]);
		expect(setting("EdgeStyle").default).toBe("Ragged");
		expect(setting("EdgeFadeShape").items).toEqual([...OLD_SHAPES, ...NEW_SHAPES]);
		expect(setting("EdgeFadeShape").default).toBe("Ellipse");
		expect([...SKETCHBOOK_EDGE_STYLES]).toEqual(setting("EdgeStyle").items);
		expect([...SKETCHBOOK_EDGE_FADE_SHAPES]).toEqual(setting("EdgeFadeShape").items);
	});

	it("tells the shaders each by its place, and a shape's own number beside it", () => {
		const told = (more: Partial<SketchbookSettings>) =>
			sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, edgeFade: 0.4, ...more }, frame);
		NEW_STYLES.forEach((edgeStyle) =>
			expect(told({ edgeStyle })[75]).toBe(SKETCHBOOK_EDGE_STYLES.indexOf(edgeStyle)),
		);
		NEW_SHAPES.forEach((edgeFadeShape) =>
			expect(told({ edgeFadeShape })[84]).toBe(SKETCHBOOK_EDGE_FADE_SHAPES.indexOf(edgeFadeShape)),
		);
		// Nothing beside the shapes before: the block as it was.
		for (const edgeFadeShape of OLD_SHAPES) expect(told({ edgeFadeShape })[87]).toBe(0);
		expect(told({ edgeFadeShape: "Splash", seed: 0.25 })[87]).toBe(0.25);
		expect(told({ edgeFadeShape: "Splash" })[87]).toBe(0);
		// The camera looks down a little: the horizon above the middle.
		const line = told({ edgeFadeShape: "Horizon" })[87];
		expect(line).toBeGreaterThan(0.05);
		expect(line).toBeLessThan(0.5);
	});

	it("finds the horizon from the camera's pitch", () => {
		const at = (eye: number[], target: number[]) => {
			const vp = multiply(perspective(FOV_Y, 1.5, 0.5, 5000, true, true), lookAt(eye, target));
			return sketchbookHorizon(
				vp,
				target.map((v, k) => v - eye[k]),
			);
		};
		// Level: the middle. Looking down: above it, by the pitch's share of the view.
		expect(at([0, 5, 0], [0, 5, -10])).toBeCloseTo(0.5, 5);
		const down = (12 * Math.PI) / 180;
		const expected = 0.5 - Math.tan(down) / Math.tan(FOV_Y / 2) / 2;
		expect(at([0, 5, 0], [0, 5 - Math.tan(down) * 10, -10])).toBeCloseTo(expected, 4);
		// Up: below it. Straight down or up: far off the screen that way.
		expect(at([0, 5, 0], [0, 7, -10])).toBeGreaterThan(0.5);
		expect(at([0, 50, 0], [0, 0, 0])).toBe(-4);
		expect(at([0, 0, 0], [0, 50, 0])).toBe(5);
	});

	it("passes the effect's seed to the page, and reads none as 0", () => {
		expect(sketchbookSettings({ ...EFFECT, seed: 0.6 }).seed).toBe(0.6);
		const { seed: _, ...without } = EFFECT;
		expect(sketchbookSettings(without).seed).toBeUndefined();
	});

	it("makes the bleed texture repeat at every edge, and as the same texture a part at a time", () => {
		const n = SKETCHBOOK_BLEED_SIZE;
		const whole = sketchbookBleed();
		const parts = new Uint8Array(n * n);
		for (let from = 0; from < n; from += 100) sketchbookBleed(parts, from, Math.min(n, from + 100));
		expect(differing(whole, parts)).toBe(0);
		// Its first and last rows and columns as near as two rows within it are.
		let seam = 0;
		let within = 0;
		for (let k = 0; k < n; k++) {
			seam +=
				Math.abs(whole[k] - whole[(n - 1) * n + k]) + Math.abs(whole[k * n] - whole[k * n + n - 1]);
			within +=
				Math.abs(whole[n * 200 + k] - whole[n * 201 + k]) +
				Math.abs(whole[k * n + 200] - whole[k * n + 201]);
		}
		expect(seam).toBeLessThan(within * 1.5);
		// Channels: a few texels high, most low.
		const high = whole.filter((v) => v > 190).length / whole.length;
		expect(high).toBeGreaterThan(0.005);
		expect(high).toBeLessThan(0.1);
	});

	it("reads the bleed texture in the page alone", () => {
		expect(sketchbookPageWgsl()).toContain("@binding(14) var bleedIn");
		expect(sketchbookPageWgsl(true)).toContain("@binding(14) var bleedIn");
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

describe.skipIf(!found)("SketchbookEffect's later edges, drawn by the view on Dawn", () => {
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
		const { place, lighting } = await placeOf(made);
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
			lighting,
			frame,
			read,
			/** The frame with an effect (or none), once nothing is left building, its textures made and the hand at rest. */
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
				// The bleed texture, made away from the frame the first time an edge asks.
				const passes = inner.sketch?.passes as
					| (SketchbookPasses & { bled?: () => Promise<void>; wetted?: () => Promise<void> })
					| undefined;
				if (
					effect &&
					passes?.bled &&
					(effect.edgeStyle === "Bleed" || effect.edgeStyle === "Taped")
				)
					await passes.bled();
				// And the droplets, for Watercolour.
				if (effect?.edgeStyle === "Watercolour" && passes?.wetted) await passes.wetted();
				for (let i = 0; i < 24; i++) await frame(at);
				return read();
			},
		};
	}

	it("is the page with no fade at EdgeFade 0, whatever its edge, and leaves nothing at 1", {
		timeout: 600_000,
	}, async () => {
		const [W, H] = [960, 640];
		const v = await viewOf(blocks(), W, H);
		const none = await v.drawn({ edgeFade: 0 }, BLOCKS_AT);
		const said: string[] = [];
		for (const edgeStyle of NEW_STYLES) {
			const page = await v.drawn({ edgeFade: 0, edgeStyle }, BLOCKS_AT);
			said.push(`${edgeStyle} at 0: ${differing(none, page)} bytes differ`);
			expect(differing(none, page), said.join("\n")).toBe(0);
		}
		for (const edgeFadeShape of NEW_SHAPES) {
			const page = await v.drawn({ edgeFade: 0, edgeFadeShape }, BLOCKS_AT);
			said.push(`${edgeFadeShape} at 0: ${differing(none, page)} bytes differ`);
			expect(differing(none, page), said.join("\n")).toBe(0);
		}
		for (const [name, effect] of [
			...NEW_STYLES.map((edgeStyle) => [edgeStyle, { edgeStyle }] as const),
			...NEW_SHAPES.map((edgeFadeShape) => [edgeFadeShape, { edgeFadeShape }] as const),
			["Splash, Bleed", { edgeFadeShape: "Splash", edgeStyle: "Bleed" }] as const,
			["Horizon, Hatched", { edgeFadeShape: "Horizon", edgeStyle: "Hatched" }] as const,
		] as [string, Partial<SketchbookEffectSettings>][]) {
			const page = await v.drawn({ ...effect, edgeFade: 1 }, BLOCKS_AT);
			said.push(
				`${name} at 1: ${coloured(page)} pixels coloured, ${darker(page, 0.7)} darker than 0.7`,
			);
			expect(coloured(page), said.join("\n")).toBe(0);
			expect(darker(page, 0.7), said.join("\n")).toBe(0);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	});

	it("draws each edge and each shape its own way", { timeout: 600_000 }, async () => {
		const [W, H] = [960, 640];
		const v = await viewOf(blocks(), W, H);
		const unfaded = await v.drawn({ edgeFade: 0 }, BLOCKS_AT);
		const fade = 0.45;
		const frames = new Map<string, Uint8Array>();
		for (const shape of ["Ellipse", "Margins"] as const)
			for (const edgeStyle of ["Ragged", ...NEW_STYLES] as const)
				frames.set(
					`${edgeStyle}/${shape}`,
					await v.drawn({ edgeFade: fade, edgeStyle, edgeFadeShape: shape }, BLOCKS_AT),
				);
		for (const edgeFadeShape of NEW_SHAPES)
			frames.set(
				`Ragged/${edgeFadeShape}`,
				await v.drawn({ edgeFade: fade, edgeFadeShape }, BLOCKS_AT),
			);
		expect(v.view.gpuErrors()).toEqual([]);
		const said: string[] = [];
		const report = () => said.join("\n");
		const ragged = frames.get("Ragged/Ellipse") as Uint8Array;
		// Ellipse's measure: the band the edge lies across, past it, and the wash within it.
		const at = (lo: number, hi: number) => (x: number, y: number) => {
			const f = ellipseField(x, y, W, H);
			return f >= lo && f < hi;
		};
		const bands = bandsOf(fade);
		const outer = at(...bands.past);
		const inner = at(...bands.within);
		for (const edgeStyle of NEW_STYLES) {
			const page = frames.get(`${edgeStyle}/Ellipse`) as Uint8Array;
			const by = moved(page, ragged, W, H);
			const o = lumaOver(page, W, H, outer);
			const i = lumaOver(page, W, H, inner);
			said.push(
				`${edgeStyle}, Ellipse: moved ${by.toFixed(2)} from Ragged; past the edge mean L ${o.mean.toFixed(3)} (p10 ${o.p10.toFixed(3)}), within it ${i.mean.toFixed(3)}`,
			);
			expect(by, report()).toBeGreaterThan(0.3);
		}
		const r = { o: lumaOver(ragged, W, H, outer), i: lumaOver(ragged, W, H, inner) };
		said.push(
			`Ragged, Ellipse: past the edge mean L ${r.o.mean.toFixed(3)} (p10 ${r.o.p10.toFixed(3)}), within it ${r.i.mean.toFixed(3)}; bare paper ${PAPER.toFixed(3)}`,
		);
		// Bleed: colour past Ragged's edge, so less paper there; Hatched: pen
		// work there, darker but no more coloured.
		const bleed = lumaOver(frames.get("Bleed/Ellipse") as Uint8Array, W, H, outer);
		expect(bleed.mean, report()).toBeLessThan(r.o.mean - 0.003);
		// Watercolour: its drops carry the colour past Ragged's edge too.
		const water = lumaOver(frames.get("Watercolour/Ellipse") as Uint8Array, W, H, outer);
		expect(water.mean, report()).toBeLessThan(r.o.mean - 0.003);
		const hatched = lumaOver(frames.get("Hatched/Ellipse") as Uint8Array, W, H, outer);
		expect(hatched.p10, report()).toBeLessThan(r.o.p10 - 0.02);
		// The rim: where Bleed's wash dried, darker than the page with no fade there.
		const rimmed = (page: Uint8Array) => {
			let sum = 0;
			let n = 0;
			const ratios: number[] = [];
			for (let y = 0; y < H; y++)
				for (let x = 0; x < W; x++) {
					const f = ellipseField(x, y, W, H);
					if (f < bands.past[0] || f >= bands.within[0]) continue;
					const k = (y * W + x) * 4;
					// Painted here, as far as the paper shows.
					if (L(page, k) > PAPER - 0.06 || L(unfaded, k) > PAPER - 0.06) continue;
					sum += L(page, k) / L(unfaded, k);
					ratios.push(L(page, k) / L(unfaded, k));
					n++;
				}
			ratios.sort((a, b) => a - b);
			const at = (share: number) => ratios[Math.floor(ratios.length * share)] ?? 1;
			return { ratio: sum / Math.max(1, n), p02: at(0.02), p05: at(0.05), n };
		};
		const [rb, rr] = [rimmed(frames.get("Bleed/Ellipse") as Uint8Array), rimmed(ragged)];
		const rw = rimmed(frames.get("Watercolour/Ellipse") as Uint8Array);
		said.push(
			`painted pixels across the edge, luminance over the page with no fade's: Bleed mean ${rb.ratio.toFixed(3)}, 2nd and 5th percentiles ${rb.p02.toFixed(3)} ${rb.p05.toFixed(3)} (${rb.n} px); Ragged ${rr.ratio.toFixed(3)}, ${rr.p02.toFixed(3)} ${rr.p05.toFixed(3)} (${rr.n} px)`,
		);
		// Its darkest pixels there darker than Ragged's: the rim where it dried.
		expect(rb.p02, report()).toBeLessThan(rr.p02 - 0.03);
		// Watercolour's too, where a bloom's pigment dried at its rim.
		said.push(
			`Watercolour across the edge: mean ${rw.ratio.toFixed(3)}, 2nd and 5th percentiles ${rw.p02.toFixed(3)} ${rw.p05.toFixed(3)} (${rw.n} px)`,
		);
		expect(rw.p02, report()).toBeLessThan(rr.p02 - 0.03);
		// Taped on Margins: the paper to the wash in a pixel or two, along the left margin.
		const crisp = (page: Uint8Array) => {
			let widest = 0;
			for (let y = Math.round(H * 0.35); y < Math.round(H * 0.65); y += 8) {
				const row = Array.from({ length: 160 }, (_, x) => L(page, (y * W + x) * 4));
				const first = row.findIndex((l) => l < PAPER - 0.04);
				if (first < 0) continue;
				const settled = row.findIndex(
					(l, k) => k > first && Math.abs(l - row[Math.min(159, k + 4)]) < 0.02,
				);
				widest = Math.max(widest, settled - first);
			}
			return widest;
		};
		const taped = crisp(frames.get("Taped/Margins") as Uint8Array);
		said.push(
			`Margins' left edge, pixels from paper to wash (the most over rows): Taped ${taped}, Ragged ${crisp(frames.get("Ragged/Margins") as Uint8Array)}`,
		);
		// Each shape its own page, and none of them Ellipse's.
		for (let a = 0; a < NEW_SHAPES.length; a++) {
			const page = frames.get(`Ragged/${NEW_SHAPES[a]}`) as Uint8Array;
			const by = moved(page, ragged, W, H);
			said.push(`${NEW_SHAPES[a]}: moved ${by.toFixed(2)} from Ellipse`);
			expect(by, report()).toBeGreaterThan(0.5);
			for (let b = a + 1; b < NEW_SHAPES.length; b++)
				expect(
					moved(page, frames.get(`Ragged/${NEW_SHAPES[b]}`) as Uint8Array, W, H),
					report(),
				).toBeGreaterThan(0.5);
		}
		// Where each leaves the paper bare: rows and corners.
		const rows = (page: Uint8Array, y0: number, y1: number, x0 = 0, x1 = W) =>
			lumaOver(page, W, H, (x, y) => y >= y0 && y < y1 && x >= x0 && x < x1).mean;
		const g = frames.get("Ragged/Grounded") as Uint8Array;
		const d = frames.get("Ragged/Diagonal") as Uint8Array;
		said.push(
			`Grounded: top rows L ${rows(g, 0, 20).toFixed(3)}, bottom rows ${rows(g, H - 20, H).toFixed(3)}; Diagonal: upper right ${rows(d, 0, 40, W - 60, W).toFixed(3)}, lower left ${rows(d, H - 40, H, 0, 60).toFixed(3)}`,
		);
		expect(rows(g, 0, 20), report()).toBeGreaterThan(PAPER - 0.03);
		expect(rows(g, H - 20, H), report()).toBeLessThan(PAPER - 0.1);
		expect(rows(d, 0, 40, W - 60, W), report()).toBeGreaterThan(PAPER - 0.03);
		expect(rows(d, H - 40, H, 0, 60), report()).toBeLessThan(PAPER - 0.1);
		note(report());
		v.view.destroy();
	});

	it("keeps the screen's own edges still as the camera slides over an even floor", {
		timeout: 600_000,
	}, async () => {
		const [W, H] = [960, 640];
		const v = await viewOf(floor(), W, H);
		const runs: [string, Partial<SketchbookEffectSettings>][] = [
			["Ragged", {}],
			["Splash", { edgeFadeShape: "Splash" }],
			["Bleed", { edgeStyle: "Bleed" }],
			["Dry", { edgeStyle: "Dry" }],
			["Stipple", { edgeStyle: "Stipple" }],
			["Splash, Bleed", { edgeFadeShape: "Splash", edgeStyle: "Bleed" }],
			["Watercolour", { edgeStyle: "Watercolour" }],
			["Splash, Watercolour", { edgeFadeShape: "Splash", edgeStyle: "Watercolour" }],
		];
		const said: string[] = [
			"Motion: 6 frames as the camera slides 0.8 studs a frame along an even floor (the view's own moving frames), 960×640. ΔL: luminance 0–255, mean over the frame pairs; the last three pairs are at full steadying.",
		];
		const result = new Map<string, { all: number; late: number; band: number }>();
		for (const [name, effect] of runs) {
			await v.drawn({ edgeFade: 0.45, lineWidth: 0, ...effect }, FLOOR_AT(0));
			const list: Uint8Array[] = [];
			for (let k = 0; k < 6; k++) {
				await v.frame(FLOOR_AT(0.8 * (k + 1)));
				list.push(await v.read());
			}
			const band = (x: number, y: number) => ellipseField(x, y, W, H) < 0.35;
			const pairs = list.slice(1).map((f, k) => moved(list[k], f, W, H));
			const pairsBand = list.slice(1).map((f, k) => moved(list[k], f, W, H, band));
			const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
			const r = { all: mean(pairs), late: mean(pairs.slice(2)), band: mean(pairsBand.slice(2)) };
			result.set(name, r);
			said.push(
				`${name}: ΔL ${r.all.toFixed(3)} over all pairs, ${r.late.toFixed(3)} over the last three, ${r.band.toFixed(3)} in the edge's band over the last three`,
			);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		note(said.join("\n"));
		const base = result.get("Ragged") as { late: number; band: number };
		for (const [name] of runs) {
			const r = result.get(name) as { late: number; band: number };
			expect(r.late, said.join("\n")).toBeLessThan(base.late + 0.3);
			expect(r.band, said.join("\n")).toBeLessThan(base.band + 0.3);
		}
		v.view.destroy();
	});

	// -------------------------------------------------------------------------
	// For the folder: sheets, byte for byte against an earlier tree, the page pass's time.

	it.skipIf(!OUT)("draws the sheets", { timeout: 1_800_000 }, async () => {
		const [W, H] = [1920, 1080];
		const v = await viewOf(blocks(), W, H);
		const fade = 0.45;
		const tile = (page: Uint8Array, text: string, crop?: Tile["crop"]): Tile => ({
			page,
			width: W,
			height: H,
			text,
			crop,
		});
		// The upper left of the page at its own size: where Ellipse's and Margins' edges are.
		const corner: Tile["crop"] = [0, 0, 960, 540];
		const unfaded = await v.drawn({ edgeFade: 0 }, BLOCKS_AT);
		const pages = new Map<string, Uint8Array>();
		const page = async (edgeStyle: SketchbookEdgeStyle, edgeFadeShape: SketchbookEdgeFadeShape) => {
			const key = `${edgeStyle}/${edgeFadeShape}`;
			if (!pages.has(key))
				pages.set(key, await v.drawn({ edgeFade: fade, edgeStyle, edgeFadeShape }, BLOCKS_AT));
			return pages.get(key) as Uint8Array;
		};
		const lines: string[] = [
			"",
			`Sheets, 1920×1080, EdgeFade ${fade}. L: luminance 0–1; bare paper ${PAPER.toFixed(3)}.`,
		];
		const bands = bandsOf(fade);
		const outer = (x: number, y: number) => {
			const f = ellipseField(x, y, W, H);
			return f >= bands.past[0] && f < bands.past[1];
		};
		const inner = (x: number, y: number) => {
			const f = ellipseField(x, y, W, H);
			return f >= bands.within[0] && f < bands.within[1];
		};
		for (const edgeStyle of ["Ragged", ...NEW_STYLES] as SketchbookEdgeStyle[]) {
			const e = await page(edgeStyle, "Ellipse");
			const m = await page(edgeStyle, "Margins");
			sheet(`edge-${edgeStyle}`, [
				tile(e, `${edgeStyle}, Ellipse`),
				tile(m, `${edgeStyle}, Margins`),
				tile(e, `${edgeStyle}, Ellipse, 1:1`, corner),
				tile(m, `${edgeStyle}, Margins, 1:1`, corner),
			]);
			const o = lumaOver(e, W, H, outer);
			const i = lumaOver(e, W, H, inner);
			lines.push(
				`edge-${edgeStyle}: Ellipse, past Ragged's edge mean L ${o.mean.toFixed(3)} (p10 ${o.p10.toFixed(3)}), within ${i.mean.toFixed(3)}; whole frame ${lumaOver(e, W, H, () => true).mean.toFixed(3)}; Margins whole frame ${lumaOver(m, W, H, () => true).mean.toFixed(3)}`,
			);
		}
		// Bleed's rim against the wash: painted pixels across the edge, over the unfaded page's.
		for (const edgeStyle of ["Ragged", "Bleed"] as SketchbookEdgeStyle[]) {
			const e = await page(edgeStyle, "Ellipse");
			const step = (bands.within[1] - bands.past[0]) / 5;
			const bins = [0, 1, 2, 3, 4].map((k) => {
				const [lo, hi] = [bands.past[0] + k * step, bands.past[0] + (k + 1) * step];
				let sum = 0;
				let n = 0;
				for (let y = 0; y < H; y++)
					for (let x = 0; x < W; x++) {
						const f = ellipseField(x, y, W, H);
						if (f < lo || f >= hi) continue;
						const k = (y * W + x) * 4;
						if (L(e, k) > PAPER - 0.06 || L(unfaded, k) > PAPER - 0.06) continue;
						sum += L(e, k) / L(unfaded, k);
						n++;
					}
				return `${lo.toFixed(3)}–${hi.toFixed(3)}: ${(sum / Math.max(1, n)).toFixed(3)} (${n} px)`;
			});
			lines.push(
				`${edgeStyle}, painted pixels' L over the unfaded page's, by Ellipse's measure (Ragged's edge at ${bands.edge.toFixed(3)}): ${bins.join("; ")}`,
			);
		}
		for (const edgeFadeShape of NEW_SHAPES) {
			const r = await page("Ragged", edgeFadeShape);
			const b = await page("Bleed", edgeFadeShape);
			sheet(`shape-${edgeFadeShape}`, [
				tile(r, `${edgeFadeShape}, Ragged`),
				tile(b, `${edgeFadeShape}, Bleed`),
				tile(r, `${edgeFadeShape}, Ragged, 1:1`, corner),
				tile(b, `${edgeFadeShape}, Bleed, 1:1`, corner),
			]);
			const rows = (p: Uint8Array, y0: number, y1: number) =>
				lumaOver(p, W, H, (_, y) => y >= y0 && y < y1).mean;
			lines.push(
				`shape-${edgeFadeShape}: mean L by fifths of the height, Ragged ${[0, 1, 2, 3, 4].map((k) => rows(r, (k * H) / 5, ((k + 1) * H) / 5).toFixed(3)).join(" ")}; Bleed ${[0, 1, 2, 3, 4].map((k) => rows(b, (k * H) / 5, ((k + 1) * H) / 5).toFixed(3)).join(" ")}`,
			);
		}
		v.view.destroy();
		// At an iPad's size.
		const [IW, IH] = [2732, 2048];
		const ipad = await viewOf(blocks(), IW, IH);
		for (const [name, effect] of [
			["ipad-Bleed", { edgeStyle: "Bleed" }],
			["ipad-Splash", { edgeFadeShape: "Splash" }],
		] as [string, Partial<SketchbookEffectSettings>][]) {
			const p = await ipad.drawn({ edgeFade: fade, ...effect }, BLOCKS_AT);
			sheet(name, [
				{ page: p, width: IW, height: IH, text: `${name.slice(5)}, 2732x2048` },
				{ page: p, width: IW, height: IH, text: "1:1", crop: [0, 0, 1366, 1024] },
			]);
			lines.push(`${name}: whole frame mean L ${lumaOver(p, IW, IH, () => true).mean.toFixed(3)}`);
		}
		ipad.view.destroy();
		note(lines.join("\n"));
	});

	it.skipIf(!BASE)(
		"draws the earlier tree's frames byte for byte at the defaults and with the earlier edges",
		{ timeout: 3_600_000 },
		async () => {
			for (const [width, height] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const base = await viewOf(blocks(), width, height, BASE);
				const ours = await viewOf(blocks(), width, height);
				const runs: [string, Partial<SketchbookEffectSettings> | undefined][] = [
					["no effect", undefined],
					["the effect at its defaults", {}],
				];
				for (const edgeStyle of OLD_STYLES)
					for (const edgeFadeShape of OLD_SHAPES)
						runs.push([
							`${edgeStyle}, ${edgeFadeShape}, 0.45`,
							{ edgeFade: 0.45, edgeStyle, edgeFadeShape },
						]);
				let same = 0;
				for (const [name, effect] of runs) {
					const a = await base.drawn(effect, BLOCKS_AT);
					const b = await ours.drawn(effect, BLOCKS_AT);
					const by = differing(a, b);
					if (by === 0) same++;
					else note(`NOT byte-identical ${width}×${height}, ${name}: ${by} bytes differ`);
					expect(by, `${width}×${height}, ${name}`).toBe(0);
				}
				note(
					`byte-identical ${width}×${height}: ${same} of ${runs.length} (no effect, the defaults, ${OLD_STYLES.length}×${OLD_SHAPES.length} earlier styles and shapes)`,
				);
				base.view.destroy();
				ours.view.destroy();
			}
		},
	);

	it.skipIf(!OUT)("times the page pass", { timeout: 1_800_000 }, async () => {
		const lines = [
			"",
			"The page pass's GPU time, Dawn, timestamp queries, median of 60 frames after 20 (the blocks, EdgeFade 0.45).",
			"| Edge | 1920×1080 | 2732×2048 |",
			"|---|---|---|",
		];
		const configs: [string, Partial<SketchbookSettings>][] = [
			["Ragged, Ellipse", {}],
			...NEW_STYLES.map(
				(edgeStyle) =>
					[`${edgeStyle}, Ellipse`, { edgeStyle }] as [string, Partial<SketchbookSettings>],
			),
			...NEW_SHAPES.map(
				(edgeFadeShape) =>
					[`Ragged, ${edgeFadeShape}`, { edgeFadeShape }] as [string, Partial<SketchbookSettings>],
			),
			["Bleed, Splash", { edgeStyle: "Bleed", edgeFadeShape: "Splash" }],
		];
		const times = new Map<string, string[]>();
		for (const [width, height] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(blocks(), width, height);
			await v.drawn({ edgeFade: 0.45 }, BLOCKS_AT);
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
			await passes.bled();
			const target = device.createTexture({
				size: [width, height],
				format: "rgba8unorm",
				usage: 0x10,
			});
			const queries = device.createQuerySet({ type: "timestamp", count: 2 });
			const resolved = device.createBuffer({ size: 16, usage: 0x200 | 0x04 });
			const back = device.createBuffer({ size: 16, usage: 0x08 | 0x01 });
			const stamp: SketchbookStamp = (pass) =>
				pass === "page"
					? { querySet: queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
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
			for (const [name, more] of configs) {
				const settings = { ...sketchbookSettings({ ...EFFECT, edgeFade: 0.45 }), ...more };
				const samples: number[] = [];
				for (let i = 0; i < 80; i++) {
					const encoder = device.createCommandEncoder();
					passes.draw(encoder, from, target.createView(), settings, about, null, stamp);
					encoder.resolveQuerySet(queries, 0, 2, resolved, 0);
					encoder.copyBufferToBuffer(resolved, 0, back, 0, 16);
					device.queue.submit([encoder.finish()]);
					await back.mapAsync(0x01);
					const t = new BigInt64Array(back.getMappedRange().slice(0));
					back.unmap();
					if (i >= 20) samples.push(Number(t[1] - t[0]) / 1e6);
				}
				const ms = [...samples].sort((a, b) => a - b)[samples.length >> 1];
				times.set(name, [...(times.get(name) ?? []), `${ms.toFixed(3)} ms`]);
			}
			passes.destroy();
			v.view.destroy();
		}
		for (const [name] of configs)
			lines.push(`| ${name} | ${(times.get(name) ?? []).join(" | ")} |`);
		note(lines.join("\n"));
	});
});
