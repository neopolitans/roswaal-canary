/**
 * What a SketchbookEffect's page makes of reflections, of strong colour
 * under a coat, and of a focus (sketchbook.ts, webgpu.ts's U.page).
 *
 * The place is a dark hall open to a deep blue Sky of images: a Metal floor
 * and Metal pillars, SmoothPlastic walls and a ball with Reflectance, an
 * orange block and a navy one, and an SSREffect that has Metal and
 * SmoothPlastic reflect. Drawn as it is, the Sky's blue is in every metal.
 *
 * - Reflections, FocusDistance and InFocusRadius are settings of the class,
 *   read from a place and told to the page.
 * - Under a page a reflection sees the page's own tone for a sky, not the
 *   Sky's images: another Sky of the same mean changes nothing of a metal.
 * - Less Reflections, less of what a metal reflects.
 * - A frame without a page is the frame there was, whatever the effect says.
 * - A coat (Flat, Gouache, Marker) is nowhere more coloured than the frame
 *   under it, pixel by pixel.
 * - A focus paints its band whole and leaves the near and the far a drawing.
 * - A bloom of Neon's glow is laid only where the page is painted.
 * - SkyStyle: the sky as the frame has it, bare paper, or one soft wash.
 *
 * Drawn on Dawn; without an adapter those tests are skipped.
 * SKETCHBOOK_CAPTURES names a folder to write the frames into as PNGs.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
} from "../src/core/rbx/roswaalObjects.js";
import { STATIONS } from "../src/extensions/placeEditor/app/benchmark/stations.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	sketchbookReflected,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type Camera,
	DEFAULT_RENDER,
	type MeshGeometry,
	madeGeometry,
	meshGeometry,
	SKY_GAIN,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	readPostEffects,
	type SketchbookEffectSettings,
	type SsrSettings,
	skyImagesMean,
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
	reflections: 0.3,
};

describe("SketchbookEffect's Reflections and focus, the settings", () => {
	const known = ROSWAAL_CLASSES.SketchbookEffect;
	const setting = (name: string) => known.settings.find((s) => s.name === name);

	const utf8 = new TextEncoder();
	const text = (s: string) => {
		const bytes = utf8.encode(s);
		const out = new Uint8Array(4 + bytes.length);
		new DataView(out.buffer).setUint32(0, bytes.length, true);
		out.set(bytes, 4);
		return { type: 0x02, value: out };
	};
	const double = (n: number) => {
		const out = new Uint8Array(8);
		new DataView(out.buffer).setFloat64(0, n, true);
		return { type: 0x06, value: out };
	};
	/** Lighting with a SketchbookEffect in it as Roswaal writes one, `attrs` its own. */
	const lightingWith = (attrs: Record<string, { type: number; value: Uint8Array }>) => {
		const inst = (className: string, props: Record<string, unknown>, children: RbxInstance[]) =>
			({
				className,
				name: className,
				ref: className,
				props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
				children,
				parent: null,
			}) as unknown as RbxInstance;
		const effect = inst(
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
		);
		return inst("Lighting", {}, [effect]);
	};

	it("has Reflections from 0 to 1, under 1 by default, and a focus that is off by default", () => {
		expect(setting("Reflections")).toMatchObject({ kind: "number", default: 0.3, min: 0, max: 1 });
		expect(setting("FocusDistance")).toMatchObject({ kind: "number", default: 0, min: 0 });
		expect(setting("InFocusRadius")).toMatchObject({ kind: "number", default: 10, min: 0 });
	});

	it("reads them from a place: its defaults where it says nothing, and what it says", () => {
		const plain = readPostEffects([lightingWith({})]).sketchbook;
		expect(plain?.reflections).toBe(0.3);
		expect(plain?.focusDistance).toBe(0);
		expect(plain?.inFocusRadius).toBe(10);
		const said = readPostEffects([
			lightingWith({
				Reflections: double(0.75),
				FocusDistance: double(40),
				InFocusRadius: double(6),
			}),
		]).sketchbook;
		expect(said?.reflections).toBe(0.75);
		expect(said?.focusDistance).toBe(40);
		expect(said?.inFocusRadius).toBe(6);
		// Within its range, as every setting is read.
		const over = readPostEffects([lightingWith({ Reflections: double(3) })]).sketchbook;
		expect(over?.reflections).toBe(1);
	});

	it("tells the page a focus, and nothing of one where there is none", () => {
		const frame = {
			viewProjection: multiply(
				perspective(FOV_Y, 16 / 9, 0.5, 5000, true, true),
				lookAt([0, 0, 0], [0, 0, -1]),
			),
			eye: [0, 0, 0],
			sun: [0, 1, 0],
			width: 1920,
			height: 1080,
		};
		const told = (effect: Partial<SketchbookEffectSettings>) =>
			Array.from(
				sketchbookUniforms(sketchbookSettings({ ...EFFECT, ...effect }), frame).subarray(84, 88),
			);
		expect(told({})).toEqual([0, 0, 0, 0]);
		expect(told({ focusDistance: 0, inFocusRadius: 25 })).toEqual([0, 0, 0, 0]);
		expect(told({ focusDistance: 40, inFocusRadius: 6 })).toEqual([0, 40, 6, 0]);
		// The sky's style and its wash's tone: nothing told for the frame's own sky.
		const sky = (effect: Partial<SketchbookEffectSettings>) =>
			Array.from(
				sketchbookUniforms(sketchbookSettings({ ...EFFECT, ...effect }), {
					...frame,
					sky: [0.004, 0.02, 0.5],
				}).subarray(112, 116),
			);
		expect(sky({})).toEqual([0, 0, 0, 0]);
		expect(sky({ skyStyle: "Scene" })).toEqual([0, 0, 0, 0]);
		expect(sky({ skyStyle: "Paper" })[3]).toBe(1);
		const wash = sky({ skyStyle: "Wash" });
		expect(wash[3]).toBe(2);
		// Light, and a little blue: the display's values of sketchbookSkyTone.
		expect(Math.min(...wash.slice(0, 3))).toBeGreaterThan(0.6);
		expect(wash[2]).toBeGreaterThan(wash[0]);
		// An effect from before there was a focus: none.
		expect(sketchbookSettings(EFFECT).focusDistance).toBe(SKETCHBOOK_DEFAULTS.focusDistance);
		expect(SKETCHBOOK_DEFAULTS.focusDistance).toBe(0);
	});

	it("gives a reflection a soft tone for a sky: lighter than a dark one, and little of its colour", () => {
		const space = [0.004, 0.02, 0.5];
		const { tone, share } = sketchbookReflected(EFFECT, space);
		const coloured = (c: readonly number[]) => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
		const light = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
		expect(coloured(space)).toBeGreaterThan(0.99);
		expect(coloured(tone)).toBeLessThan(0.35);
		expect(light(tone)).toBeGreaterThan(light(space) * 5);
		// Still the sky's own hue: blue its most part.
		expect(tone[2]).toBeGreaterThan(tone[0]);
		expect(share).toBeCloseTo(0.3, 6);
		// A white sky on white paper is white: nothing is added.
		expect(sketchbookReflected({ ...EFFECT, paperTone: [1, 1, 1] }, [1, 1, 1]).tone).toEqual([
			1, 1, 1,
		]);
	});

	it("draws a part with Reflections of its reflections, all of them where none is said, and by Intensity", () => {
		const share = (effect: Partial<SketchbookEffectSettings>) =>
			sketchbookReflected({ ...EFFECT, ...effect }, [0, 0, 0]).share;
		expect(share({ reflections: 1 })).toBe(1);
		expect(share({ reflections: 0 })).toBe(0);
		expect(share({ reflections: undefined })).toBe(1);
		expect(share({ reflections: 7 })).toBe(1);
		// A faint page is over the place's own frame: half a page, half the change.
		expect(share({ reflections: 0, intensity: 0.5 })).toBeCloseTo(0.5, 6);
	});
});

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

/** A texture's pixels read back as red, green, blue, alpha, rows packed. */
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

/** A frame as a PNG in the captures' folder, where one is named. */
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

/** What was measured, beside the captures. */
function saveText(name: string, said: string[]): void {
	if (!CAPTURES) return;
	mkdirSync(CAPTURES, { recursive: true });
	writeFileSync(path.join(CAPTURES, `${name}.txt`), said.join("\n"));
}

const CAMERA: Camera = { eye: [0, 6, 16], at: [0, 3, -20], near: 0.5, far: 5000, fovY: FOV_Y };

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Where a point of the place is on the screen, in pixels. */
function pixelOf(p: number[], camera = CAMERA): number[] {
	const vp = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, camera.near, camera.far, true, true),
		lookAt(camera.eye, camera.at),
	);
	const clip = [0, 1, 3].map(
		(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
	);
	return [(clip[0] / clip[2] / 2 + 0.5) * WIDTH, (0.5 - clip[1] / clip[2] / 2) * HEIGHT];
}

/** The rectangle `across` by `down` each way about where a point of the place is on the screen. */
function about(p: number[], across: number, down = across, camera = CAMERA): Rect {
	const [x, y] = pixelOf(p, camera).map(Math.round);
	return { x0: x - across, x1: x + across, y0: y - down, y1: y + down };
}

/**
 * What a rectangle shows: its mean luminance from 0 to 1, of the display's
 * values as they are; how coloured it is, the mean over its pixels of the
 * most of red, green and blue less the least, from 0 to 255; and how blue,
 * the mean of blue less the greater of the other two.
 */
function seenIn(rgba: Uint8Array, r: Rect): { luminance: number; chroma: number; blue: number } {
	let luminance = 0;
	let chroma = 0;
	let blue = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * WIDTH + x) * 4;
			luminance += (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
			chroma +=
				Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
			blue += rgba[i + 2] - Math.max(rgba[i], rgba[i + 1]);
			n++;
		}
	const of = Math.max(1, n);
	return { luminance: luminance / of, chroma: chroma / of, blue: blue / of };
}

/** The mean a byte two frames differ by within a rectangle, over red, green and blue. */
function apartIn(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * WIDTH + x) * 4;
			for (let k = 0; k < 3; k++) sum += Math.abs(a[i + k] - b[i + k]);
			n += 3;
		}
	return sum / Math.max(1, n);
}

/** A rectangle's bytes of a frame, rows packed. */
function crop(frame: Uint8Array, r: Rect): Uint8Array {
	const out = new Uint8Array((r.x1 - r.x0) * (r.y1 - r.y0) * 4);
	for (let y = r.y0; y < r.y1; y++)
		out.set(
			frame.subarray((y * WIDTH + r.x0) * 4, (y * WIDTH + r.x1) * 4),
			(y - r.y0) * (r.x1 - r.x0) * 4,
		);
	return out;
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

/**
 * A Sky's six images as the view is handed them, 64 across: deep blue with
 * brighter clouds of it and a few stars (`plain` false), or the one flat
 * colour that is the same mean in linear light.
 */
function spaceSky(plain: boolean): { faces: ImageBitmap[]; mean: number[] } {
	const n = 64;
	const noise = (x: number, y: number, f: number) => {
		const h = Math.sin(x * 12.9898 + y * 78.233 + f * 37.719) * 43758.5453;
		return h - Math.floor(h);
	};
	const made = Array.from({ length: 6 }, (_, f) => {
		const data = new Uint8Array(n * n * 4);
		for (let y = 0; y < n; y++)
			for (let x = 0; x < n; x++) {
				const cloud =
					0.5 +
					0.5 * Math.sin(x * 0.21 + f) * Math.cos(y * 0.17 - f * 2) * Math.sin((x + y) * 0.09);
				const star = noise(x, y, f) > 0.992 ? 1 : 0;
				data.set(
					star
						? [235, 240, 255, 255]
						: [6 + cloud * 30, 20 + cloud * 70, 120 + cloud * 135, 255].map(Math.round),
					(y * n + x) * 4,
				);
			}
		return data;
	});
	const mean = skyImagesMean(made, SKY_GAIN);
	if (plain) {
		const flat = mean.map((v) => Math.round((v / SKY_GAIN) ** (1 / 2.2) * 255));
		for (const data of made)
			for (let i = 0; i < data.length; i += 4) data.set([flat[0], flat[1], flat[2], 255], i);
	}
	return {
		faces: made.map((data) => ({ width: n, height: n, data }) as unknown as ImageBitmap),
		mean: skyImagesMean(made, SKY_GAIN),
	};
}

const IDS = { floor: 7001, ball: 7002, orange: 7003, navy: 7004 };
/** The ball, the orange block and the navy one: where each is. */
const BALL = [0, 4, -22];
const ORANGE = [-9, 2.5, -8];
const NAVY = [9, 2.5, -8];

/**
 * The hall: a dark Metal floor, Metal pillars, SmoothPlastic walls with some
 * Reflectance, a low wall at its far end with the Sky above it, a ball that
 * reflects, an orange block and a navy one, under a dim sun.
 */
function hall(neon = false): { place: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const row = (name: string) => MATERIALS.findIndex((m) => m.name === name);
	// A part's look: its material's row, and its Reflectance in the byte above.
	const look = (material: string, reflectance = 0) =>
		row(material) | (Math.round(reflectance * 255) << 8);
	const part = (size: number[], at: number[], id: number, looks: number, colour: number) => {
		const made = template.slice();
		const words = new Uint32Array(made.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = looks;
		made.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		made.set(at, 9);
		return made;
	};
	// Colours are alpha, blue, green, red from the top byte.
	const blocks = [
		part([120, 2, 200], [0, -1, -40], IDS.floor, look("Metal"), 0xff383634),
		part([2, 26, 200], [-34, 13, -40], 7010, look("SmoothPlastic", 0.5), 0xff30282a),
		part([2, 26, 200], [34, 13, -40], 7011, look("SmoothPlastic", 0.5), 0xff30282a),
		part([70, 9, 2], [0, 4.5, -90], 7012, look("SmoothPlastic"), 0xff484040),
		part([5, 5, 5], ORANGE, IDS.orange, look("SmoothPlastic"), 0xff1878e8),
		part([5, 5, 5], NAVY, IDS.navy, look("SmoothPlastic"), 0xff601008),
	];
	for (let k = 0; k < 6; k++)
		blocks.push(
			part(
				[4, 24, 4],
				[k % 2 ? 16 : -16, 12, -14 - Math.floor(k / 2) * 24],
				7020 + k,
				look("Metal"),
				0xff605c58,
			),
		);
	// Cyan Neon strips along the walls and across the floor, out to the screen's edges.
	if (neon)
		for (const [size, at] of [
			[
				[0.6, 0.6, 120],
				[-32.6, 20, -30],
			],
			[
				[0.6, 0.6, 120],
				[32.6, 20, -30],
			],
			[
				[0.6, 0.6, 120],
				[-32.6, 2, -30],
			],
			[
				[0.6, 0.6, 120],
				[32.6, 2, -30],
			],
			[
				[60, 0.4, 0.6],
				[0, 0.2, 9],
			],
		])
			blocks.push(part(size, at, 7040 + blocks.length, look("Neon"), 0xffffff00));
	const list = (of: Float32Array[]) => {
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((made, k) => {
			data.set(made, k * SCENE_STRIDE);
		});
		return { data, count: of.length };
	};
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const lighting = readLighting(doc);
	const dim = (c: number[] | undefined, by: number) => c?.map((v) => v * by);
	return {
		place: {
			...scene,
			kinds: {
				...empty,
				block: list(blocks),
				ball: list([part([8, 8, 8], BALL, IDS.ball, look("SmoothPlastic", 0.7), 0xff909090)]),
			},
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting: {
			...lighting,
			sunColour: dim(lighting.sunColour, 0.35) ?? lighting.sunColour,
			ambient: dim(lighting.ambient, 0.5) ?? lighting.ambient,
		},
	};
}

/** An SSREffect that has the hall's metals and its plastic reflect, as the place that showed the fault had. */
const SSR: SsrSettings = {
	intensity: 1,
	maxDistance: 256,
	thickness: 1.5,
	materials: { Metal: 0.5, SmoothPlastic: 0.25 },
};

/** A page with nothing over its colour: no lines, no hatching, white paper to its edges, the frame's colour as it is. */
const BARE: Partial<SketchbookEffectSettings> = {
	wash: 0,
	paperTone: [1, 1, 1],
	paperType: "HotPress",
	hatchStyle: "None",
	outlinesTransparency: 1,
	shadingTransparency: 1,
};

type Inner = {
	building: Set<string>;
	device: GPUDevice;
	sketchSized: { frame: GPUTexture } | null;
};

describe.skipIf(!found)("SketchbookEffect's reflections, coats and focus on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	let createTexture: GPUDevice["createTexture"] | null = null;
	beforeAll(() => {
		// The benchmark's models, read from the repository rather than fetched.
		vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(fileURLToPath(url))));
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
		// The frame a page is drawn from, made so that it can be read back: by
		// every device, before a view has one and keeps its own way to make textures.
		const made = GPUDevice.prototype;
		createTexture = made.createTexture;
		const create = createTexture;
		made.createTexture = function (this: GPUDevice, desc: GPUTextureDescriptor) {
			return create.call(
				this,
				desc.label?.includes("the frame a SketchbookEffect reads")
					? { ...desc, usage: desc.usage | 0x01 }
					: desc,
			);
		};
	});
	afterAll(() => {
		vi.unstubAllGlobals();
		if (createTexture) GPUDevice.prototype.createTexture = createTexture;
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	/**
	 * A view of the hall at a level under the space Sky, and ways to draw it
	 * and read back the frame, and the frame a page was drawn from.
	 */
	async function viewOf(scene: PlaceScene, level = 21, meshes?: Map<number, MeshGeometry>) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		const inner = view as unknown as Inner;
		const device = inner.device;
		// Dawn copies no ImageBitmap: a Sky's image's bytes written as they are.
		(device.queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
			from: { source: { width: number; data: Uint8Array } },
			to: Parameters<GPUQueue["writeTexture"]>[0],
			size: [number, number],
		) =>
			device.queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, size);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		if (meshes?.size) view.setMeshes(meshes);
		view.setScene(scene);
		const frame = async (camera: Camera) => {
			view.draw(camera);
			await view.settled();
		};
		const read = () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		return {
			view,
			inner,
			features,
			/** The Sky's images, and their mean into `lighting` as the controller gives it. */
			under(lighting: LightingParams, sky: ReturnType<typeof spaceSky>): LightingParams {
				view.setSky(sky.faces);
				return { ...lighting, skyMean: sky.mean };
			},
			/** The frame once nothing is left building and its maps and kept frame have settled. */
			async drawn(lighting: LightingParams, camera = CAMERA): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(camera);
				await view.pipelinesReady();
				for (let i = 0; i < 90; i++) await frame(camera);
				// A page with a bloom is asked for by a frame, and built away from it.
				await view.pipelinesReady();
				for (let i = 0; i < 4; i++) await frame(camera);
				return read();
			},
			/** The frame the page last drawn was drawn from. */
			under_page(): Promise<Uint8Array> {
				const sized = inner.sketchSized;
				if (!sized) throw new Error("no page drawn");
				return pixels({
					device,
					texture: sized.frame,
					format: stand.current()?.format ?? "bgra8unorm",
				});
			},
		};
	}

	const lit = (
		lighting: LightingParams,
		features: ReturnType<typeof onThisDevice>,
		effect?: Partial<SketchbookEffectSettings> | null,
		ssr: SsrSettings | null = SSR,
	) =>
		litFor(
			{
				...lighting,
				post: {
					...lighting.post,
					...(ssr ? { ssr } : {}),
					...(effect ? { sketchbook: { ...EFFECT, ...effect } } : {}),
				},
			},
			features,
			true,
			true,
		);

	/** The Metal floor where it shows the Sky: before the camera, clear of the blocks and their shade. */
	const FLOOR = () => about([0, 0, -2], 60, 14);
	/** A pillar's face toward the camera. */
	const PILLAR = () => about([-16, 9, -12], 10, 40);

	it("shows a metal the page's own tone for a sky, not the Sky's images", async () => {
		const { place: scene, lighting } = hall();
		const v = await viewOf(scene);
		const said: string[] = [];
		const frames: Record<string, Uint8Array> = {};
		for (const [name, plain] of [
			["space", false],
			["flat", true],
		] as const) {
			const under = v.under(lighting, spaceSky(plain));
			frames[`${name}-place`] = await v.drawn(lit(under, v.features));
			frames[`${name}-page`] = await v.drawn(lit(under, v.features, { ...BARE, reflections: 1 }));
			frames[`${name}-under`] = await v.under_page();
		}
		expect(v.view.gpuErrors()).toEqual([]);
		for (const [name, frame] of Object.entries(frames)) savePng(`sky-${name}`, frame);
		for (const [name, r] of [
			["the floor", FLOOR()],
			["a pillar", PILLAR()],
		] as const) {
			const place = apartIn(frames["space-place"], frames["flat-place"], r);
			const page = apartIn(frames["space-under"], frames["flat-under"], r);
			const was = seenIn(frames["space-place"], r);
			const now = seenIn(frames["space-under"], r);
			said.push(
				`${name}: the two Skies ${place.toFixed(2)} of a byte apart in the place, ${page.toFixed(2)} under a page; blue ${was.blue.toFixed(1)} in the place, ${now.blue.toFixed(1)} under a page (chroma ${was.chroma.toFixed(1)} and ${now.chroma.toFixed(1)}, luminance ${was.luminance.toFixed(3)} and ${now.luminance.toFixed(3)})`,
			);
		}
		saveText("sky", said);
		// The Sky's pattern is in the place's metal, and not in the page's.
		const floorPlace = apartIn(frames["space-place"], frames["flat-place"], FLOOR());
		const floorPage = apartIn(frames["space-under"], frames["flat-under"], FLOOR());
		expect(floorPlace, said.join("\n")).toBeGreaterThan(1.5);
		expect(floorPage, said.join("\n")).toBeLessThan(0.25);
		// And the Sky's blue with it: a metal under the page is nearly grey.
		const [was, now] = [
			seenIn(frames["space-place"], FLOOR()),
			seenIn(frames["space-under"], FLOOR()),
		];
		expect(was.blue, said.join("\n")).toBeGreaterThan(40);
		expect(now.blue, said.join("\n")).toBeLessThan(was.blue * 0.3);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("draws less of a reflection with less Reflections, and the frame as it was without a page", async () => {
		const { place: scene, lighting } = hall();
		const v = await viewOf(scene);
		const under = v.under(lighting, spaceSky(false));
		const said: string[] = [];
		const place = await v.drawn(lit(under, v.features));
		// The effect in the place and not drawn: Roswaal's objects off, and a page of nothing.
		const off = await v.drawn(
			litFor(
				{ ...under, post: { ...under.post, ssr: SSR, sketchbook: { ...EFFECT } } },
				v.features,
				true,
				false,
			),
		);
		expect(differing(place, off)).toBe(0);
		const none = await v.drawn(lit(under, v.features, { intensity: 0 }));
		expect(differing(place, none)).toBe(0);
		const frames: [number, Uint8Array][] = [];
		for (const reflections of [1, 0.6, 0.3, 0]) {
			await v.drawn(lit(under, v.features, { ...BARE, reflections }));
			frames.push([reflections, await v.under_page()]);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		// What a metal reflects: how far it is from the same metal reflecting nothing.
		const bare = frames[frames.length - 1][1];
		const from = frames.map(([reflections, frame]) => {
			const [floor, pillar, ball] = [FLOOR(), PILLAR(), about(BALL, 16)].map((r) =>
				apartIn(frame, bare, r),
			);
			said.push(
				`Reflections ${reflections}: the floor ${floor.toFixed(2)} of a byte from none, a pillar ${pillar.toFixed(2)}, the ball ${ball.toFixed(2)}; the floor's luminance ${seenIn(frame, FLOOR()).luminance.toFixed(3)}`,
			);
			return { floor, pillar, ball };
		});
		saveText("reflections", said);
		for (let k = 1; k < from.length; k++) {
			expect(from[k].floor, said.join("\n")).toBeLessThan(from[k - 1].floor);
			expect(from[k].ball, said.join("\n")).toBeLessThan(from[k - 1].ball);
		}
		expect(from[0].floor, said.join("\n")).toBeGreaterThan(8);
		// At the default, under half of what the whole reflection adds.
		expect(from[2].floor, said.join("\n")).toBeLessThan(from[0].floor * 0.5);
		expect(from[2].floor, said.join("\n")).toBeGreaterThan(from[0].floor * 0.1);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("lays no coat more coloured than the frame under it", async () => {
		const { place: scene, lighting } = hall();
		const v = await viewOf(scene);
		const under = v.under(lighting, spaceSky(false));
		const said: string[] = [];
		for (const shadingStyle of ["Flat", "Gouache", "Marker"] as const) {
			// Reflections whole, so the frame has the strongest colour it can.
			const page = await v.drawn(lit(under, v.features, { ...BARE, shadingStyle, reflections: 1 }));
			const frame = await v.under_page();
			savePng(`coat-${shadingStyle}`, page);
			let [over, most, raised, n] = [0, 0, 0, 0];
			for (let i = 0; i < page.length; i += 4) {
				const [a, b] = [page.subarray(i, i + 3), frame.subarray(i, i + 3)];
				const [top, was] = [Math.max(...a), Math.max(...b)];
				const [now, then] = [top - Math.min(...a), was - Math.min(...b)];
				// A byte's rounding each way, in the frame and in the page.
				const slack = 3;
				const more = now - then;
				most = Math.max(most, more);
				const saturated =
					Math.min(top, was) >= 32 && now / top > then / was + 0.02 + slack / Math.min(top, was);
				if (more > slack || saturated) over++;
				if (top > was + 8) raised++;
				n++;
			}
			const navy = about(NAVY, 12);
			said.push(
				`${shadingStyle}: ${over} of ${n} pixels more coloured than the frame (the most, ${most} of 255 more); ${raised} raised to a lighter step; the navy block's chroma ${seenIn(frame, navy).chroma.toFixed(1)} in the frame, ${seenIn(page, navy).chroma.toFixed(1)} on the page`,
			);
			expect(over, said.join("\n")).toBe(0);
			// The steps are still taken: dark pixels are raised to theirs.
			if (shadingStyle !== "Gouache") expect(raised, said.join("\n")).toBeGreaterThan(n * 0.02);
		}
		saveText("coats", said);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("paints a focus's band whole, and leaves what is nearer and farther a drawing", async () => {
		const { place: scene, lighting } = hall();
		const v = await viewOf(scene);
		// Under the made sky, and a floor of one strong colour to tell paint by.
		const green = scene.kinds.block.data.slice();
		new Uint32Array(green.buffer)[12] = 0xff40a040;
		new Uint32Array(green.buffer)[14] = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		v.view.setScene({
			...scene,
			kinds: { ...scene.kinds, block: { ...scene.kinds.block, data: green } },
		});
		const page = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(lit(lighting, v.features, effect, null));
		const whole = await page({});
		const off = await page({ focusDistance: 0, inFocusRadius: 80 });
		const focused = await page({ focusDistance: 40, inFocusRadius: 6 });
		const cut = await page({ focusDistance: 40, inFocusRadius: 6, distanceFade: 38 });
		savePng("focus-none", whole);
		savePng("focus-40-6", focused);
		savePng("focus-40-6-distancefade-38", cut);
		expect(v.view.gpuErrors()).toEqual([]);
		// The floor left of the middle, clear of the ball and the blocks, by its distance from the eye.
		const at = (away: number) => {
			const x = away > 60 ? -11 : -6;
			const along = Math.sqrt(away * away - CAMERA.eye[1] ** 2 - x * x);
			return about([x, 0, CAMERA.eye[2] - along], 8, 3);
		};
		const said: string[] = [];
		const chroma = (frame: Uint8Array, away: number) => seenIn(frame, at(away)).chroma;
		for (const away of [18, 36, 40, 44, 80])
			said.push(
				`${away} studs away: chroma ${chroma(whole, away).toFixed(1)} with no focus, ${chroma(focused, away).toFixed(1)} with a focus of 40 and 6, ${chroma(cut, away).toFixed(1)} with a DistanceFade of 38 too`,
			);
		saveText("focus", said);
		// No focus: the page as it was, byte for byte, whatever the radius.
		expect(differing(whole, off)).toBe(0);
		// Within the band, the very pixels of the page without a focus.
		for (const away of [36, 40, 44])
			expect(apartIn(whole, focused, at(away)), said.join("\n")).toBe(0);
		for (const away of [18, 80]) {
			expect(chroma(whole, away), said.join("\n")).toBeGreaterThan(40);
			expect(chroma(focused, away), said.join("\n")).toBeLessThan(26);
		}
		// A DistanceFade beside it is still a far cut: the band's far side goes, its near side stays.
		expect(chroma(cut, 44), said.join("\n")).toBeLessThan(26);
		expect(apartIn(whole, cut, at(30)), said.join("\n")).toBeLessThan(apartIn(whole, cut, at(44)));
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("leaves the paper past the edge clean of Neon's glow", async () => {
		const { place: scene, lighting } = hall(true);
		const v = await viewOf(scene);
		const said: string[] = [];
		const page = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(lit(lighting, v.features, { shadingStyle: "InkWash", ...effect }));
		/** Pixels bluer than they are red by more than the paper's grain, in the whole page or its border alone. */
		const blue = (frame: Uint8Array, border: boolean) => {
			let n = 0;
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					if (border && x > 110 && x < WIDTH - 110 && y > 80 && y < HEIGHT - 80) continue;
					const i = (y * WIDTH + x) * 4;
					if (frame[i + 2] - frame[i] > 6) n++;
				}
			return n;
		};
		// Painted to the screen's edges, a bloom is painted wherever the glow reaches.
		const whole = await page({ edgeFade: 0, neonBloom: 1 });
		savePng("neon-edgefade-0", whole);
		said.push(
			`EdgeFade 0: ${blue(whole, false)} pixels bluer than red, ${blue(whole, true)} of them in the border`,
		);
		expect(blue(whole, true), said.join("\n")).toBeGreaterThan(5000);
		// Within an edge fade the border is bare paper, however the painting ends.
		for (const edgeStyle of ["Ragged", "Torn", "Brushed", "Soft"] as const) {
			const faded = await page({ edgeFade: 0.6, edgeStyle, neonBloom: 1 });
			savePng(`neon-edgefade-0.6-${edgeStyle.toLowerCase()}`, faded);
			said.push(
				`EdgeFade 0.6, ${edgeStyle}: ${blue(faded, false)} pixels bluer than red, ${blue(faded, true)} of them in the border`,
			);
			expect(blue(faded, true), said.join("\n")).toBe(0);
			expect(blue(faded, false), said.join("\n")).toBeGreaterThan(500);
		}
		// With nothing painted there is no bloom anywhere: the page with none asked for.
		const bare = await page({ edgeFade: 1, neonBloom: 1 });
		const none = await page({ edgeFade: 1, neonBloom: 0 });
		savePng("neon-edgefade-1", bare);
		said.push(
			`EdgeFade 1: ${blue(bare, false)} pixels bluer than red; ${differing(bare, none)} bytes from the page with no NeonBloom`,
		);
		saveText("neon", said);
		expect(blue(bare, false), said.join("\n")).toBe(0);
		// But for a rounding step.
		expect(differing(bare, none), said.join("\n")).toBeLessThan(4);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("blooms only round Neon on the benchmark's materials, and nowhere on bare paper", async () => {
		const station = STATIONS.find((st) => st.id === "materials");
		if (!station) throw new Error("no materials station");
		const made = await station.variants[0].place();
		const meshes = new Map<number, MeshGeometry>();
		(made.meshes ?? []).forEach((use, slot) => {
			const mesh = use.made ? null : (made.provided?.meshes?.get(use.asset) ?? null);
			if (use.made) meshes.set(slot, madeGeometry(use.made));
			else if (mesh) meshes.set(slot, meshGeometry(mesh, use));
		});
		const v = await viewOf(made as PlaceScene, 21, meshes);
		const camera: Camera = { ...station.pose, near: 0.5, far: 5000, fovY: FOV_Y };
		// With a BloomEffect besides, whose blurs the glow's are made beside.
		const lighting = {
			...made.lighting,
			post: { ...made.lighting.post, bloom: { intensity: 1, size: 24, threshold: 0.8 } },
		};
		const page = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(lit(lighting, v.features, { edgeFade: 0.3, ...effect }, null), camera);
		const plain = await v.drawn(lit(lighting, v.features, null, null), camera);
		const none = await page({});
		const bloomed = await page({ neonBloom: 0.6 });
		// Nothing painted anywhere: the bare paper, pixel for pixel.
		const bare = await page({ edgeFade: 1, neonBloom: 0.6 });
		savePng("materials-plain", plain);
		savePng("materials-bloom-0", none);
		savePng("materials-bloom-0.6", bloomed);
		expect(v.view.gpuErrors()).toEqual([]);
		// Where the bloom changed the page: by more than a byte or two of each colour.
		let [changed, left, right, top, bottom] = [0, WIDTH, 0, HEIGHT, 0];
		for (let y = 0; y < HEIGHT; y++)
			for (let x = 0; x < WIDTH; x++) {
				const i = (y * WIDTH + x) * 4;
				let by = 0;
				for (let k = 0; k < 3; k++) by += Math.abs(none[i + k] - bloomed[i + k]);
				if (by <= 12) continue;
				changed++;
				[left, right, top, bottom] = [
					Math.min(left, x),
					Math.max(right, x),
					Math.min(top, y),
					Math.max(bottom, y),
				];
			}
		// The page's four corners, past its edge fade.
		const corners = [
			{ x0: 0, x1: 60, y0: 0, y1: 40 },
			{ x0: WIDTH - 60, x1: WIDTH, y0: 0, y1: 40 },
			{ x0: 0, x1: 60, y0: HEIGHT - 40, y1: HEIGHT },
			{ x0: WIDTH - 60, x1: WIDTH, y0: HEIGHT - 40, y1: HEIGHT },
		];
		const off = corners.map((r) => differing(crop(bloomed, r), crop(bare, r)));
		const said = [
			`${changed} of ${WIDTH * HEIGHT} pixels changed by the bloom, within x ${left}-${right}, y ${top}-${bottom}`,
			`bytes of the corners from the bare paper: ${off.join(", ")}`,
		];
		saveText("materials-bloom", said);
		// A bloom, and only round the Neon: one column of the wall, a small part of the page.
		expect(changed, said.join("\n")).toBeGreaterThan(500);
		expect(changed, said.join("\n")).toBeLessThan(WIDTH * HEIGHT * 0.03);
		expect(right - left, said.join("\n")).toBeLessThan(WIDTH * 0.2);
		expect(bottom - top, said.join("\n")).toBeLessThan(HEIGHT * 0.4);
		// Past the edge the paper is the bare paper, the very pixels.
		expect(off, said.join("\n")).toEqual([0, 0, 0, 0]);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it("draws the sky as the frame has it, as bare paper, or as one soft wash", async () => {
		const { place: scene, lighting } = hall();
		const v = await viewOf(scene);
		// The made sky, strongly blue.
		const blue = { ...lighting, zenith: [0.05, 0.2, 0.9], horizon: [0.2, 0.4, 0.9] };
		const page = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(lit(blue, v.features, effect, null));
		const left = await page({});
		const asScene = await page({ skyStyle: "Scene" });
		const paper = await page({ skyStyle: "Paper" });
		const wash = await page({ skyStyle: "Wash" });
		// Nothing painted anywhere: the bare paper, pixel for pixel.
		const bare = await page({ edgeFade: 1 });
		for (const [name, frame] of [
			["scene", asScene],
			["paper", paper],
			["wash", wash],
		] as const)
			savePng(`sky-style-${name}`, frame);
		expect(v.view.gpuErrors()).toEqual([]);
		// The sky over the far wall, between the pillars, and the floor before the eye.
		const above = { x0: 400, x1: 560, y0: 20, y1: 90 };
		const floor = FLOOR();
		const colour = (frame: Uint8Array, r: Rect) => {
			const sum = [0, 0, 0];
			for (let y = r.y0; y < r.y1; y++)
				for (let x = r.x0; x < r.x1; x++)
					for (let k = 0; k < 3; k++) sum[k] += frame[(y * WIDTH + x) * 4 + k];
			return sum.map((c) => Math.round(c / ((r.x1 - r.x0) * (r.y1 - r.y0))));
		};
		const said = [
			`the sky: ${colour(asScene, above)} as the frame has it (chroma ${seenIn(asScene, above).chroma.toFixed(1)}), ${colour(paper, above)} as paper, ${colour(wash, above)} as a wash (chroma ${seenIn(wash, above).chroma.toFixed(1)}); the bare paper there ${colour(bare, above)}`,
			`bytes of the sky from the bare paper: ${differing(crop(paper, above), crop(bare, above))} as paper`,
			`bytes of the floor from the frame's own sky's page: ${differing(crop(paper, floor), crop(asScene, floor))} as paper, ${differing(crop(wash, floor), crop(asScene, floor))} as a wash`,
		];
		saveText("sky-style", said);
		// Scene is the page as it was.
		expect(differing(left, asScene), said.join("\n")).toBe(0);
		expect(seenIn(asScene, above).chroma, said.join("\n")).toBeGreaterThan(60);
		// Paper: the bare paper, the very pixels.
		expect(differing(crop(paper, above), crop(bare, above)), said.join("\n")).toBe(0);
		// Wash: neither, and little of the sky's colour.
		expect(apartIn(wash, bare, above), said.join("\n")).toBeGreaterThan(4);
		expect(seenIn(wash, above).chroma, said.join("\n")).toBeLessThan(
			seenIn(asScene, above).chroma * 0.4,
		);
		// What is no sky is painted as it was, whatever the sky's style.
		expect(differing(crop(paper, floor), crop(asScene, floor)), said.join("\n")).toBe(0);
		expect(differing(crop(wash, floor), crop(asScene, floor)), said.join("\n")).toBe(0);
		v.view.destroy();
		await v.view.gone();
	}, 480_000);

	it.runIf(CAPTURES)(
		"writes the hall as a place and as pages, for the captures",
		async () => {
			const { place: scene, lighting } = hall();
			const v = await viewOf(scene, 25);
			const under = v.under(lighting, spaceSky(false));
			savePng("place", await v.drawn(lit(under, v.features)));
			for (const shadingStyle of ["Flat", "Wash"] as const)
				for (const reflections of [0, 0.3, 1])
					savePng(
						`${shadingStyle.toLowerCase()}-reflections-${reflections}`,
						await v.drawn(
							lit(under, v.features, { shadingStyle, paperType: "HotPress", reflections }),
						),
					);
			for (const shadingStyle of [
				"Gouache",
				"Marker",
				"Pastel",
				"Screentone",
				"InkWash",
				"Pencil",
			] as const)
				savePng(
					`${shadingStyle.toLowerCase()}-reflections-0.3`,
					await v.drawn(lit(under, v.features, { shadingStyle, paperType: "HotPress" })),
				);
			savePng(
				"flat-focus-40-10",
				await v.drawn(
					lit(under, v.features, {
						shadingStyle: "Flat",
						paperType: "HotPress",
						focusDistance: 40,
						inFocusRadius: 10,
					}),
				),
			);
			savePng(
				"wash-focus-40-10",
				await v.drawn(lit(under, v.features, { focusDistance: 40, inFocusRadius: 10 })),
			);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		},
		900_000,
	);
});
