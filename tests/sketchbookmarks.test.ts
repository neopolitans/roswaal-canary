/**
 * SketchbookEffect's later marks and palettes (sketchbook.ts): the
 * HatchStyles Wavy, Zigzag, Engraving, CrossContour and Dashed, and the
 * Palettes Sanguine, Risograph, Pastel, Moonlight and Vintage. As settings:
 * listed after the others and told to the shaders by their place. On Dawn,
 * drawn by the view: each its own way; a hatching darker than none and
 * still on its surface as the camera slides past it; a palette's colours
 * its own, whatever the frame's.
 *
 * SKETCHBOOK_MARKS names a folder: sheets of each at 1920×1080 are written
 * into it as PNGs, with notes.txt (luminance, motion, the page pass's GPU
 * time). Not part of the suite. With SKETCHBOOK_MARKS_BASE naming a copy of
 * an earlier tree's \`src\`, its view draws the defaults and the earlier
 * styles to compare against byte for byte.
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
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_HATCH_STYLES,
	SKETCHBOOK_PALETTE_COLOURS,
	SKETCHBOOK_PALETTES,
	type SketchbookPasses,
	type SketchbookSettings,
	type SketchbookStamp,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
	type SketchbookHatchStyle,
	type SketchbookPalette,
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

const OUT = process.env.SKETCHBOOK_MARKS;
const BASE = process.env.SKETCHBOOK_MARKS_BASE;
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const held: unknown[] = [];

const OLD_HATCHES: SketchbookHatchStyle[] = [
	"Crosshatch",
	"Parallel",
	"Stipple",
	"Scribble",
	"Contour",
	"Halftone",
	"Woodcut",
	"None",
];
const NEW_HATCHES: SketchbookHatchStyle[] = [
	"Wavy",
	"Zigzag",
	"Engraving",
	"CrossContour",
	"Dashed",
];
const OLD_PALETTES: SketchbookPalette[] = [
	"Natural",
	"Sepia",
	"Cyanotype",
	"Duotone",
	"Monochrome",
];
const NEW_PALETTES: SketchbookPalette[] = [
	"Sanguine",
	"Risograph",
	"Pastel",
	"Moonlight",
	"Vintage",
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
	V: [17, 17, 17, 17, 17, 10, 4],
	J: [7, 2, 2, 2, 2, 18, 12],
	Q: [14, 17, 17, 17, 21, 18, 13],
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

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const BLOCKS_AT = camera([0, 9, 26], [0, 3, -6]);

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

describe.skipIf(!found)(
	"SketchbookEffect's later marks and palettes, drawn by the view on Dawn",
	() => {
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
						| (SketchbookPasses & { bled?: () => Promise<void> })
						| undefined;
					if (
						effect &&
						passes?.bled &&
						(effect.edgeStyle === "Bleed" || effect.edgeStyle === "Taped")
					)
						await passes.bled();
					for (let i = 0; i < 24; i++) await frame(at);
					return read();
				},
			};
		}

		/** A dark wall square to the camera, a few studs off, and a darker plate on it: what is hatched. */
		const WALL_AWAY = 24;
		const wall = (): Made[] => [
			box([400, 2, 400], [0, -1, 0], 0xff509a5a),
			box([200, 60, 1], [0, 20, -WALL_AWAY - 0.5], 0xff3a3446),
			box([30, 12, 0.2], [0, 8, -WALL_AWAY + 0.1], 0xff201c26),
		];
		/** Looking square at the wall, moved along it: four pixels of a view 640 high a frame. */
		const SLIDE = (4 * WALL_AWAY * Math.tan(FOV_Y / 2)) / 320;
		const WALL_AT = (k: number) => camera([k * SLIDE, 8, 0], [k * SLIDE, 8, -WALL_AWAY]);

		it("draws each new hatching its own way, and darker than none", {
			timeout: 900_000,
		}, async () => {
			const [W, H] = [960, 640];
			const v = await viewOf(blocks(), W, H);
			const pages = new Map<string, Uint8Array>();
			for (const hatchStyle of [...OLD_HATCHES, ...NEW_HATCHES])
				pages.set(hatchStyle, await v.drawn({ edgeFade: 0, hatchStyle }, BLOCKS_AT));
			expect(v.view.gpuErrors()).toEqual([]);
			const said: string[] = [];
			const bare = pages.get("None") as Uint8Array;
			const none = lumaOver(bare, W, H, () => true).mean;
			// Where there is shade to hatch: what the page with none leaves darker than a half.
			const shaded = (x: number, y: number) => L(bare, (y * W + x) * 4) < 0.5;
			const apart: number[] = [];
			for (const style of NEW_HATCHES) {
				const page = pages.get(style) as Uint8Array;
				const mean = lumaOver(page, W, H, () => true).mean;
				said.push(`${style}: mean L ${mean.toFixed(4)} (None ${none.toFixed(4)})`);
				expect(mean, said.join("\n")).toBeLessThan(none - 0.001);
				for (const other of [...OLD_HATCHES, ...NEW_HATCHES]) {
					if (other === style || other === "None") continue;
					const by = moved(page, pages.get(other) as Uint8Array, W, H, shaded);
					said.push(`  against ${other}, in the shade: moved ${by.toFixed(3)}`);
					apart.push(by);
				}
			}
			note(said.join("\n"));
			expect(Math.min(...apart), said.join("\n")).toBeGreaterThan(0.3);
			v.view.destroy();
		});

		it("keeps each new hatching on its surface as the camera slides past it", {
			timeout: 900_000,
		}, async () => {
			const [W, H] = [960, 640];
			const v = await viewOf(wall(), W, H);
			/** The frames of a slide, each pixel's luminance. */
			const slide = async (hatchStyle: SketchbookHatchStyle) => {
				await v.drawn({ edgeFade: 0, lineWidth: 0, hatchStyle }, WALL_AT(0));
				const frames: Float32Array[] = [];
				for (let k = 1; k <= 6; k++) {
					await v.frame(WALL_AT(k));
					const rgba = await v.read();
					const l = new Float32Array(W * H);
					for (let i = 0; i < l.length; i++) l[i] = L(rgba, i * 4);
					frames.push(l);
				}
				return frames;
			};
			const bare = await slide("None");
			/**
			 * How far the marks (the page less the page with none) are from
			 * themselves four pixels on in the frame before, 0–255 over the wall's
			 * middle: nothing for marks that go with the wall.
			 */
			const swim = (frames: Float32Array[]) => {
				let sum = 0;
				let n = 0;
				for (let t = 1; t < frames.length; t++)
					for (let y = 140; y < H - 200; y++)
						for (let x = 120; x < W - 120; x++) {
							const now = frames[t][y * W + x] - bare[t][y * W + x];
							const was = frames[t - 1][y * W + x + 4] - bare[t - 1][y * W + x + 4];
							sum += Math.abs(now - was) * 255;
							n++;
						}
				return sum / n;
			};
			/** How much there is of the marks, 0–255, to measure the swim against. */
			const ink = (frames: Float32Array[]) => {
				let sum = 0;
				let n = 0;
				for (let y = 140; y < H - 200; y++)
					for (let x = 120; x < W - 120; x++) {
						sum += Math.abs(frames[3][y * W + x] - bare[3][y * W + x]) * 255;
						n++;
					}
				return sum / n;
			};
			const said = [
				"Motion: 6 frames as the camera slides along a dark wall square to it, 4 px a frame, 960×640, no lines. Marks: the page less the page with HatchStyle None. Swim: mean |marks − the frame before's marks 4 px on|, 0–255; ink: mean |marks|.",
			];
			const result = new Map<string, number>();
			for (const style of [
				"Crosshatch",
				"Parallel",
				"Contour",
				...NEW_HATCHES,
			] as SketchbookHatchStyle[]) {
				const frames = await slide(style);
				const [s, i] = [swim(frames), ink(frames)];
				result.set(style, s / Math.max(i, 1e-3));
				said.push(
					`${style}: swim ${s.toFixed(3)}, ink ${i.toFixed(3)}, swim over ink ${(s / i).toFixed(3)}`,
				);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			note(said.join("\n"));
			const worst = Math.max(
				result.get("Crosshatch") as number,
				result.get("Parallel") as number,
				result.get("Contour") as number,
			);
			for (const style of NEW_HATCHES)
				expect(result.get(style), said.join("\n")).toBeLessThan(Math.max(worst * 1.25, 0.05));
			v.view.destroy();
		});

		it("draws each new palette its own way, in its own colours", { timeout: 900_000 }, async () => {
			const [W, H] = [960, 640];
			const v = await viewOf(blocks(), W, H);
			const natural = await v.drawn({ edgeFade: 0 }, BLOCKS_AT);
			const said: string[] = [];
			const pages = new Map<string, Uint8Array>();
			for (const palette of [...OLD_PALETTES.slice(1), ...NEW_PALETTES])
				pages.set(palette, await v.drawn({ edgeFade: 0, palette }, BLOCKS_AT));
			expect(v.view.gpuErrors()).toEqual([]);
			for (const palette of NEW_PALETTES) {
				const page = pages.get(palette) as Uint8Array;
				said.push(`${palette}: moved ${moved(page, natural, W, H).toFixed(2)} from Natural`);
				expect(moved(page, natural, W, H), said.join("\n")).toBeGreaterThan(1);
				for (const other of [...OLD_PALETTES.slice(1), ...NEW_PALETTES]) {
					if (other === palette) continue;
					expect(
						moved(page, pages.get(other) as Uint8Array, W, H),
						`${palette}/${other}`,
					).toBeGreaterThan(1);
				}
			}
			// Two-colour palettes: every pixel on its own colours' line.
			for (const palette of ["Sanguine", "Moonlight"] as const) {
				const off = offLine(pages.get(palette) as Uint8Array, palette);
				said.push(`${palette}: ${off} pixels more than 10/255 from its colours' line`);
				expect(off, said.join("\n")).toBeLessThan(W * H * 0.001);
			}
			note(said.join("\n"));
			v.view.destroy();
		});

		it.skipIf(!OUT)("draws the sheets", { timeout: 1_800_000 }, async () => {
			const [W, H] = [1920, 1080];
			const v = await viewOf(blocks(), W, H);
			const tile = (page: Uint8Array, text: string, crop?: Tile["crop"]): Tile => ({
				page,
				width: W,
				height: H,
				text,
				crop,
			});
			// The dark tower and the ball's corner at their own size.
			const near: Tile["crop"] = [880, 300, 960, 540];
			const crosshatch = await v.drawn({}, BLOCKS_AT);
			const lines: string[] = [
				"",
				"Sheets, 1920×1080, the effect's defaults but for what is named. L: luminance 0–1.",
			];
			for (const hatchStyle of NEW_HATCHES) {
				const p = await v.drawn({ hatchStyle }, BLOCKS_AT);
				sheet(`hatch-${hatchStyle}`, [
					tile(crosshatch, "Crosshatch"),
					tile(p, hatchStyle),
					tile(crosshatch, "Crosshatch, 1:1", near),
					tile(p, `${hatchStyle}, 1:1`, near),
				]);
				lines.push(
					`hatch-${hatchStyle}: whole frame mean L ${lumaOver(p, W, H, () => true).mean.toFixed(4)} (Crosshatch ${lumaOver(crosshatch, W, H, () => true).mean.toFixed(4)})`,
				);
			}
			for (const palette of NEW_PALETTES) {
				const p = await v.drawn({ palette }, BLOCKS_AT);
				const q = await v.drawn(
					{ palette, shadingStyle: "Flat", hatchStyle: "Engraving" },
					BLOCKS_AT,
				);
				sheet(`palette-${palette}`, [
					tile(crosshatch, "Natural"),
					tile(p, palette),
					tile(q, `${palette}, Flat, Engraving`),
					tile(p, `${palette}, 1:1`, near),
				]);
				lines.push(
					`palette-${palette}: whole frame mean L ${lumaOver(p, W, H, () => true).mean.toFixed(4)}`,
				);
			}
			v.view.destroy();
			// A floor running off: the marks as they go to their mean tone, no beats.
			const f = await viewOf([box([4000, 2, 4000], [0, -1, 0], 0xff302a2a)], W, H);
			const low = camera([0, 6, 0], [0, 2, -60]);
			const floors: Tile[] = [];
			for (const hatchStyle of ["Crosshatch", ...NEW_HATCHES] as SketchbookHatchStyle[]) {
				const p = await f.drawn({ hatchStyle, edgeFade: 0, lineWidth: 0 }, low);
				floors.push(tile(p, `${hatchStyle}, floor, 1:1`, [480, 420, 960, 400]));
			}
			sheet("hatch-floor", floors);
			f.view.destroy();
			note(lines.join("\n"));
		});

		it.skipIf(!BASE)(
			"draws the earlier tree's frames byte for byte at the defaults and with the earlier styles",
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
						...OLD_HATCHES.slice(1).map(
							(hatchStyle) =>
								[hatchStyle, { hatchStyle }] as [string, Partial<SketchbookEffectSettings>],
						),
						...OLD_PALETTES.slice(1).map(
							(palette) => [palette, { palette }] as [string, Partial<SketchbookEffectSettings>],
						),
					];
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
						`byte-identical ${width}×${height}: ${same} of ${runs.length} (no effect, the defaults, the earlier hatch styles and palettes)`,
					);
					base.view.destroy();
					ours.view.destroy();
				}
			},
		);

		it.skipIf(!OUT)("times the page's passes", { timeout: 1_800_000 }, async () => {
			const lines = [
				"",
				"GPU time, Dawn, timestamp queries, median of 60 frames after 20 (the blocks, the defaults but for what is named): the page pass, and all the page's passes (edges, washes, page).",
				"| Settings | page 1920×1080 | all 1920×1080 | page 2732×2048 | all 2732×2048 |",
				"|---|---|---|---|---|",
			];
			const configs: [string, Partial<SketchbookSettings>][] = [
				["Crosshatch, Natural (defaults)", {}],
				...NEW_HATCHES.map(
					(hatchStyle) => [hatchStyle, { hatchStyle }] as [string, Partial<SketchbookSettings>],
				),
				...NEW_PALETTES.map(
					(palette) => [palette, { palette }] as [string, Partial<SketchbookSettings>],
				),
			];
			const times = new Map<string, string[]>();
			const order = ["edges", "washAcross", "washDown", "page"] as const;
			for (const [width, height] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const v = await viewOf(blocks(), width, height);
				await v.drawn({}, BLOCKS_AT);
				const { device } = v.inner;
				const sized = v.inner.sketchSized;
				if (
					!device.features.has("timestamp-query") ||
					!sized ||
					!v.inner.depth ||
					!v.inner.frameVp
				) {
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
				const queries = device.createQuerySet({ type: "timestamp", count: 8 });
				const resolved = device.createBuffer({ size: 64, usage: 0x200 | 0x04 });
				const back = device.createBuffer({ size: 64, usage: 0x08 | 0x01 });
				const stamp: SketchbookStamp = (pass) => {
					const k = order.indexOf(pass as (typeof order)[number]);
					return k < 0
						? undefined
						: {
								querySet: queries,
								beginningOfPassWriteIndex: k * 2,
								endOfPassWriteIndex: k * 2 + 1,
							};
				};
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
					const settings = { ...sketchbookSettings(EFFECT), ...more };
					const page: number[] = [];
					const all: number[] = [];
					for (let i = 0; i < 80; i++) {
						const encoder = device.createCommandEncoder();
						passes.draw(encoder, from, target.createView(), settings, about, null, stamp);
						encoder.resolveQuerySet(queries, 0, 8, resolved, 0);
						encoder.copyBufferToBuffer(resolved, 0, back, 0, 64);
						device.queue.submit([encoder.finish()]);
						await back.mapAsync(0x01);
						const t = new BigInt64Array(back.getMappedRange().slice(0));
						back.unmap();
						if (i < 20) continue;
						page.push(Number(t[7] - t[6]) / 1e6);
						let sum = 0;
						for (let k = 0; k < 4; k++) sum += Number(t[k * 2 + 1] - t[k * 2]) / 1e6;
						all.push(sum);
					}
					const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
					times.set(name, [
						...(times.get(name) ?? []),
						`${median(page).toFixed(3)} ms`,
						`${median(all).toFixed(3)} ms`,
					]);
				}
				passes.destroy();
				v.view.destroy();
			}
			for (const [name] of configs)
				lines.push(`| ${name} | ${(times.get(name) ?? []).join(" | ")} |`);
			note(lines.join("\n"));
		});
	},
);

/**
 * Pixels of a two-colour page more than 10/255 (in any part) from its
 * colours' line: dark to light (through Moonlight's blue between), and on to
 * white for what is lighter than the paper.
 */
function offLine(page: Uint8Array, palette: "Sanguine" | "Moonlight"): number {
	const { dark, light } = SKETCHBOOK_PALETTE_COLOURS[palette];
	const stops: number[][] =
		palette === "Moonlight"
			? [[...dark], [0.25 * 255, 0.35 * 255, 0.56 * 255], [...light], [255, 255, 255]]
			: [[...dark], [...light], [255, 255, 255]];
	let off = 0;
	for (let i = 0; i < page.length; i += 4) {
		const c = [page[i], page[i + 1], page[i + 2]];
		let best = Number.POSITIVE_INFINITY;
		for (let s = 0; s + 1 < stops.length; s++) {
			const [a, b] = [stops[s], stops[s + 1]];
			const ab = b.map((v, k) => v - a[k]);
			const t = Math.min(
				1,
				Math.max(
					0,
					ab.reduce((sum, v, k) => sum + v * (c[k] - a[k]), 0) /
						ab.reduce((sum, v) => sum + v * v, 0),
				),
			);
			best = Math.min(best, Math.max(...c.map((v, k) => Math.abs(v - (a[k] + ab[k] * t)))));
		}
		if (best > 10) off++;
	}
	return off;
}

// ---------------------------------------------------------------------------
// As settings.

describe("SketchbookEffect's later marks and palettes, as settings", () => {
	const setting = (cls: string, name: string) =>
		(ROSWAAL_CLASSES as unknown as Record<string, { settings: { name: string }[] }>)[
			cls
		].settings.find((s) => s.name === name) as unknown as {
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
		expect(setting("SketchbookEffect", "HatchStyle").items).toEqual([
			...OLD_HATCHES,
			...NEW_HATCHES,
		]);
		expect(setting("SketchbookEffect", "HatchStyle").default).toBe("Crosshatch");
		expect([...SKETCHBOOK_HATCH_STYLES]).toEqual([...OLD_HATCHES, ...NEW_HATCHES]);
		for (const cls of ["SketchbookMaterialProperties", "SketchbookStyle"])
			expect(setting(cls, "HatchStyle").items).toEqual(["Inherit", ...OLD_HATCHES, ...NEW_HATCHES]);
		expect(setting("SketchbookEffect", "Palette").items).toEqual([
			...OLD_PALETTES,
			...NEW_PALETTES,
		]);
		expect(setting("SketchbookEffect", "Palette").default).toBe("Natural");
		expect([...SKETCHBOOK_PALETTES]).toEqual([...OLD_PALETTES, ...NEW_PALETTES]);
		expect(SKETCHBOOK_DEFAULTS.hatchStyle).toBe("Crosshatch");
		expect(SKETCHBOOK_DEFAULTS.palette).toBe("Natural");
	});

	it("tells the shaders each by its place, and a palette's two colours", () => {
		const told = (more: Partial<SketchbookSettings>) =>
			sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...more }, frame);
		for (const hatchStyle of NEW_HATCHES)
			expect(told({ hatchStyle })[52]).toBe(SKETCHBOOK_HATCH_STYLES.indexOf(hatchStyle));
		const bytes = (c: readonly number[]) => c[0] + c[1] * 256 + c[2] * 65536;
		for (const palette of NEW_PALETTES) {
			const { dark, light } =
				SKETCHBOOK_PALETTE_COLOURS[palette as keyof typeof SKETCHBOOK_PALETTE_COLOURS];
			expect(Array.from(told({ palette }).subarray(88, 91))).toEqual([
				SKETCHBOOK_PALETTES.indexOf(palette),
				bytes(dark),
				bytes(light),
			]);
		}
	});

	it("names what each draws in its setting's description", () => {
		const hatch = setting("SketchbookEffect", "HatchStyle").description;
		for (const words of ["wave", "zigzag", "engrav", "both ways", "dash"])
			expect(hatch.toLowerCase()).toContain(words);
		const palette = setting("SketchbookEffect", "Palette").description;
		for (const words of ["red-brown", "pink and teal", "chalk", "moon", "faded"])
			expect(palette.toLowerCase()).toContain(words);
	});
});
