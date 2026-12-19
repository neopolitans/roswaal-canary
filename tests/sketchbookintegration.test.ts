/**
 * SketchbookEffect in the view, past the page itself (webgpu.ts,
 * sketchbook.ts): what it leaves of a selection, when it is first drawn, what
 * it holds across sizes, its own setting, and how steady it is while the
 * camera moves. Drawn on Dawn; without an adapter those tests are skipped.
 *
 * - The selection is its parts' own shapes: a ball is left its own pixels
 *   as the place draws them and not its box's corners, two parts picked
 *   together theirs and not the part that stands between them, and the
 *   floor under each is the page's still.
 * - Its passes are built away from the frame: the frame that first asks is
 *   the frame drawn without it, byte for byte, and no frame is refused.
 * - Drawn smaller for a fast move and back, its targets are the ones it had.
 * - With its own setting off nothing of it is drawn, Roswaal's objects on or not.
 * - A camera sliding past a wall of plates, four pixels a frame: each frame
 *   against the one before it moved those four pixels, which is what the
 *   page changes of its own (a line's waver and the pen's lifts are read
 *   from the screen). Less with the hand steadied than without.
 * - A camera going round a place: how far a pixel's luminance leaves the
 *   mean of the frames before and after it, with the page and without.
 *
 * SKETCHBOOK_CAPTURES names a folder to write each frame into as a PNG;
 * SKETCHBOOK_MOTION, one for a longer move's frames and what was measured.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { IS_CANARY } from "../src/app/channel.js";
import { readPreferences } from "../src/app/preferences.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { STATIONS } from "../src/extensions/placeEditor/app/benchmark/stations.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { STAGES } from "../src/extensions/placeEditor/app/viewport/profile.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { SKETCHBOOK_DEFAULTS } from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type Camera,
	DEFAULT_RENDER,
	type MeshGeometry,
	madeGeometry,
	meshGeometry,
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
const MOTION = process.env.SKETCHBOOK_MOTION;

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

/** A frame as a PNG in a folder. */
function savePng(folder: string | undefined, name: string, rgba: Uint8Array): void {
	if (!folder) return;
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
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		path.join(folder, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

const CAMERA: Camera = { eye: [0, 9, 10], at: [0, 2, -14], near: 0.5, far: 5000, fovY: FOV_Y };

type Box = { size: number[]; at: number[] };
/** A ball, standing on the floor's top at y 0. */
const BALL: Box = { size: [6, 6, 6], at: [-5, 3, -12] };
/** Two blocks picked together, and the blue one that stands between them. */
const LEFT: Box = { size: [3, 4, 3], at: [3, 2, -14] };
const RIGHT: Box = { size: [3, 4, 3], at: [15, 2, -14] };
const BETWEEN: Box = { size: [3, 4, 3], at: [9, 2, -14] };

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
function about(p: number[], across: number, down = across): Rect {
	const [x, y] = pixelOf(p).map(Math.round);
	return { x0: x - across, x1: x + across, y0: y - down, y1: y + down };
}

/** The rectangle a box's corners project into. */
function onScreen(box: Box): Rect {
	const at: number[][] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1])
				at.push(pixelOf([sx, sy, sz].map((s, a) => box.at[a] + (s * box.size[a]) / 2)));
	return {
		x0: Math.ceil(Math.min(...at.map((p) => p[0]))),
		x1: Math.floor(Math.max(...at.map((p) => p[0]))),
		y0: Math.ceil(Math.min(...at.map((p) => p[1]))),
		y1: Math.floor(Math.max(...at.map((p) => p[1]))),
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
 * values as they are, and how coloured it is, the mean over its pixels of
 * the most of red, green and blue less the least, from 0 to 255.
 */
function seenIn(rgba: Uint8Array, r: Rect): { luminance: number; chroma: number } {
	let luminance = 0;
	let chroma = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * WIDTH + x) * 4;
			luminance += (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
			chroma +=
				Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
			n++;
		}
	return { luminance: luminance / Math.max(1, n), chroma: chroma / Math.max(1, n) };
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** Bytes that differ between two frames within a rectangle. */
function differingIn(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let i = (y * WIDTH + r.x0) * 4; i < (y * WIDTH + r.x1) * 4; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** A frame's luminance a pixel, from 0 to 1. */
function luminances(rgba: Uint8Array): Float32Array {
	const out = new Float32Array(rgba.length / 4);
	for (let i = 0; i < out.length; i++)
		out[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
	return out;
}

/**
 * How unsteady a run of frames is, in thousandths of the display's range.
 *
 * `flicker`: the mean over every pixel, and every frame but the first and
 * last, of how far its luminance is from the mean of the frame before and
 * the frame after. What moves steadily across a pixel changes it steadily,
 * and adds little; a mark that comes and goes in a frame adds its whole
 * depth. `still`: the mean change from a frame to the next over the pixels
 * `plain` (the same frames without the page) changes by less than one step
 * of the display there: where nothing in the picture is moving, whatever
 * the page changes is its own doing.
 */
function unsteadiness(
	frames: Float32Array[],
	plain?: Float32Array[],
): { flicker: number; still: number } {
	let flicker = 0;
	let n = 0;
	for (let t = 1; t + 1 < frames.length; t++) {
		const [a, b, c] = [frames[t - 1], frames[t], frames[t + 1]];
		for (let i = 0; i < b.length; i++) flicker += Math.abs(b[i] - (a[i] + c[i]) / 2);
		n += b.length;
	}
	let still = 0;
	let m = 0;
	if (plain)
		for (let t = 1; t < frames.length; t++)
			for (let i = 0; i < frames[t].length; i++) {
				if (Math.abs(plain[t][i] - plain[t - 1][i]) >= 1 / 255) continue;
				still += Math.abs(frames[t][i] - frames[t - 1][i]);
				m++;
			}
	return { flicker: (flicker / Math.max(1, n)) * 1000, still: (still / Math.max(1, m)) * 1000 };
}

/**
 * How far a run of frames is from itself moved: the mean, over the middle
 * of the screen and every frame after the first, of how far each pixel's
 * luminance is from the pixel `shift` to its right in the frame before, in
 * thousandths of the display's range. Nothing where the picture only slid
 * `shift` pixels to the left; what is left is what changed as it slid.
 */
function slidApart(frames: Float32Array[], shift: number): number {
	let sum = 0;
	let n = 0;
	for (let t = 1; t < frames.length; t++)
		for (let y = 80; y < HEIGHT - 80; y++)
			for (let x = 120; x < WIDTH - 120; x++) {
				sum += Math.abs(frames[t][y * WIDTH + x] - frames[t - 1][y * WIDTH + x + shift]);
				n++;
			}
	return (sum / Math.max(1, n)) * 1000;
}

/** A camera going round what it looks at, `degrees` a frame, level. */
function orbit(from: Camera, degrees: number, frames: number): Camera[] {
	const out: Camera[] = [];
	const [dx, dz] = [from.eye[0] - from.at[0], from.eye[2] - from.at[2]];
	for (let k = 0; k < frames; k++) {
		const a = ((k - (frames - 1) / 2) * degrees * Math.PI) / 180;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		out.push({
			...from,
			eye: [from.at[0] + dx * c - dz * s, from.eye[1], from.at[2] + dx * s + dz * c],
		});
	}
	return out;
}

/** The example place's parts and lighting as the viewer reads them. */
function example() {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	return { scene, lighting: readLighting(doc) };
}

/** A row as `template`, with a size, a place, an id and a colour (red, green, blue and alpha from the least byte). */
function rowOf(template: Float32Array, box: Box, id: number, colour: number): Float32Array {
	const part = template.slice();
	const words = new Uint32Array(part.buffer);
	words[12] = colour >>> 0;
	words[13] = id;
	words[14] = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	part.set([box.size[0], 0, 0, 0, box.size[1], 0, 0, 0, box.size[2]], 0);
	part.set(box.at, 9);
	return part;
}

/** How far the plates' faces are from the sliding camera, and how far it slides a frame for four pixels. */
const PLATES_AWAY = 20;
const SLIDE = (4 * PLATES_AWAY * Math.tan(FOV_Y / 2)) / (HEIGHT / 2);

/** A wall square to the camera, and thin plates on it of several sizes and colours: one depth, near enough. */
function plates(): { scene: PlaceScene; lighting: LightingParams } {
	const { scene, lighting } = example();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const wall = { size: [400, 200, 1], at: [0, 5, -PLATES_AWAY - 0.6] };
	const rows = [rowOf(template, wall, 7100, 0xffb0b8b0)];
	const colours = [0xff2020d0, 0xff0c0808, 0xff20a0e0, 0xffd04020, 0xff40a040, 0xff303030];
	for (let k = 0; k < 40; k++) {
		const size = [1.5 + ((k * 7) % 5) * 0.8, 1.2 + ((k * 3) % 4) * 0.9, 0.1];
		const at = [
			-38 + (k % 10) * 7.6 + ((k * 5) % 3),
			-4 + Math.floor(k / 10) * 5.2,
			-PLATES_AWAY - 0.05,
		];
		rows.push(rowOf(template, { size, at }, 7101 + k, colours[k % colours.length]));
	}
	const data = new Float32Array(rows.length * SCENE_STRIDE);
	rows.forEach((row, k) => {
		data.set(row, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		scene: {
			...scene,
			kinds: { ...empty, block: { data, count: rows.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting,
	};
}

const IDS = { floor: 7001, ball: 7002, left: 7003, right: 7004, between: 7005, wall: 7006 };

/** A green floor, a red ball, three blocks in a row and a wall behind, lit as the example place is. */
function place(): {
	place: PlaceScene;
	lighting: LightingParams;
	rows: Record<string, Float32Array>;
} {
	const { scene, lighting } = example();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const rows = {
		floor: rowOf(template, { size: [200, 2, 200], at: [0, -1, 0] }, IDS.floor, 0xff40a040),
		ball: rowOf(template, BALL, IDS.ball, 0xff2020d0),
		left: rowOf(template, LEFT, IDS.left, 0xff20a0e0),
		right: rowOf(template, RIGHT, IDS.right, 0xff20a0e0),
		between: rowOf(template, BETWEEN, IDS.between, 0xffd04020),
		wall: rowOf(template, { size: [80, 30, 2], at: [0, 15, -40] }, IDS.wall, 0xffa0a0a0),
	};
	const list = (...of: Float32Array[]) => {
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((row, k) => {
			data.set(row, k * SCENE_STRIDE);
		});
		return { data, count: of.length };
	};
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		place: {
			...scene,
			kinds: {
				...empty,
				block: list(rows.floor, rows.left, rows.right, rows.between, rows.wall),
				ball: list(rows.ball),
			},
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting,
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

const withEffect = (lighting: LightingParams, effect: Partial<SketchbookEffectSettings> = {}) => ({
	...lighting,
	post: { ...lighting.post, sketchbook: { ...EFFECT, ...effect } },
});

type Sized = { frame: GPUTexture; targets: { edges: GPUTexture }; keptFlat: GPUTexture | null };
type Inner = {
	building: Set<string>;
	sketch: unknown;
	sketchSized: Sized | null;
	aside: { sketch: Sized | null } | null;
};

describe("SketchbookEffect's own setting", () => {
	const original = globalThis.localStorage;
	afterEach(() => {
		Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
	});
	const stored = (value: unknown) =>
		Object.defineProperty(globalThis, "localStorage", {
			value: { getItem: () => JSON.stringify(value), setItem: () => {}, removeItem: () => {} },
			configurable: true,
		});

	it.runIf(!IS_CANARY)("stays off in a stable build, even stored on by a canary one", () => {
		stored({ sketchbookEffect: true, roswaalObjects: true });
		expect(readPreferences().sketchbookEffect).toBe(false);
		stored({});
		expect(readPreferences().sketchbookEffect).toBe(false);
	});

	it.runIf(IS_CANARY)("follows the stored choice in a canary build, on by default", () => {
		stored({ sketchbookEffect: false });
		expect(readPreferences().sketchbookEffect).toBe(false);
		// Its own: Roswaal's other objects stay as they were set.
		expect(readPreferences().roswaalObjects).toBe(true);
		stored({});
		expect(readPreferences().sketchbookEffect).toBe(true);
	});

	it("leaves the effect out of the lighting unless it and Roswaal's objects are both on", () => {
		const { lighting } = example();
		const given = withEffect(lighting);
		const features = qualityLevel(21).features;
		expect(litFor(given, features, true, true).post.sketchbook).toBeDefined();
		expect(litFor(given, features, true, false).post.sketchbook).toBeUndefined();
		expect(litFor(given, features, false, true).post.sketchbook).toBeUndefined();
		expect(litFor(given, features, false, false).post.sketchbook).toBeUndefined();
	});

	it("has a stage of its own in a profile, after the composite", () => {
		expect(STAGES.indexOf("sketchbook")).toBe(STAGES.indexOf("composite") + 1);
	});
});

describe.skipIf(!found)("SketchbookEffect in the view, on Dawn", () => {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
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
	});
	afterAll(() => {
		vi.unstubAllGlobals();
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	/** A view of a place at Level 21, and ways to draw it and read the frame back. */
	async function viewOf(
		scene: PlaceScene,
		antialias: "off" | "msaa4" = "off",
		meshes?: Map<number, MeshGeometry>,
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView(antialias);
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		if (meshes && meshes.size > 0) view.setMeshes(meshes);
		view.setScene(scene);
		const inner = view as unknown as Inner;
		const read = () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		const frame = async (camera = CAMERA) => {
			view.draw(camera);
			await view.settled();
		};
		return {
			view,
			inner,
			features,
			frame,
			read,
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams, camera = CAMERA): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(camera);
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await frame(camera);
				return read();
			},
			/** A few frames more, as they are: after a change that builds nothing. */
			async again(): Promise<Uint8Array> {
				for (let i = 0; i < 4; i++) await frame();
				return read();
			},
		};
	}

	for (const antialias of ["off", "msaa4"] as const)
		it(`leaves the picked parts' own shapes as the place draws them, and nothing else in their boxes (${antialias})`, async () => {
			const { place: scene, lighting, rows } = place();
			const v = await viewOf(scene, antialias);
			const plain = await v.drawn(litFor(lighting, v.features, true, true));
			const all = await v.drawn(litFor(withEffect(lighting), v.features, true, true));
			// The ball alone.
			v.view.setSelection(tintedOutline(rows.ball, 0), new Set([IDS.ball]));
			const ball = await v.again();
			// The two outer blocks, as a Model of them is picked: one box round both.
			const round: Box = { size: [15, 4, 3], at: [9, 2, -14] };
			v.view.setSelection(
				tintedOutline(rowOf(rows.left, round, 0, 0), 0),
				new Set([IDS.left, IDS.right]),
			);
			const pair = await v.again();
			// Something picked that is no part: nothing is left alone for it, and the page is whole.
			v.view.setSelection(tintedOutline(rows.ball, 0), new Set());
			const none = await v.again();
			expect(v.view.gpuErrors()).toEqual([]);
			savePng(CAPTURES, `exact-${antialias}-all`, all);
			savePng(CAPTURES, `exact-${antialias}-ball`, ball);
			savePng(CAPTURES, `exact-${antialias}-pair`, pair);

			const box = onScreen(BALL);
			const middle = about(BALL.at, 14);
			// Within the ball's box on the screen, and outside the ball: its top corners.
			const corners = [
				{ x0: box.x0 + 2, x1: box.x0 + 14, y0: box.y0 + 2, y1: box.y0 + 14 },
				{ x0: box.x1 - 14, x1: box.x1 - 2, y0: box.y0 + 2, y1: box.y0 + 14 },
			];
			// The floor inside the box's footprint, before the ball's foot.
			const floor = about([BALL.at[0], 0, BALL.at[2] + 2.6], 10, 4);
			const said: string[] = [];
			said.push(
				`the ball's middle: ${differingIn(plain, ball, middle)} bytes from the place selected, ${differingIn(plain, all, middle)} with nothing selected`,
			);
			// The ball as the place draws it, which the page of it is not.
			expect(differingIn(plain, ball, middle), said.join("\n")).toBe(0);
			expect(differingIn(plain, all, middle), said.join("\n")).toBeGreaterThan(500);
			for (const [name, r] of [
				["its box's left corner", corners[0]],
				["its box's right corner", corners[1]],
				["the floor in its box", floor],
			] as const) {
				said.push(
					`${name}: ${differingIn(all, ball, r)} bytes from the page with nothing selected`,
				);
				// The page's own still.
				expect(differingIn(all, ball, r), said.join("\n")).toBe(0);
			}

			const of = (at: Box) => inset(onScreen(at), 0.3);
			said.push(
				`two blocks picked: ${differingIn(plain, pair, of(LEFT))} and ${differingIn(plain, pair, of(RIGHT))} bytes from the place; the block between them ${differingIn(all, pair, of(BETWEEN))} bytes from the page`,
			);
			expect(differingIn(plain, pair, of(LEFT)), said.join("\n")).toBe(0);
			expect(differingIn(plain, pair, of(RIGHT)), said.join("\n")).toBe(0);
			expect(differingIn(plain, all, of(LEFT)), said.join("\n")).toBeGreaterThan(500);
			expect(differingIn(all, pair, of(BETWEEN)), said.join("\n")).toBe(0);
			said.push(`no part picked against nothing selected: ${differing(all, none)} bytes differ`);
			expect(differing(all, none), said.join("\n")).toBe(0);
			if (CAPTURES) writeFileSync(path.join(CAPTURES, `exact-${antialias}.txt`), said.join("\n"));
			v.view.destroy();
			await v.view.gone();
		}, 240_000);

	for (const antialias of ["off", "msaa4"] as const)
		it(`paints the picked parts' own shapes alone, and nothing else in their boxes (${antialias})`, async () => {
			const { place: scene, lighting, rows } = place();
			const v = await viewOf(scene, antialias);
			const all = await v.drawn(
				litFor(withEffect(lighting, { selection: "PaintOnly" }), v.features, true, true),
			);
			// The ball alone.
			v.view.setSelection(tintedOutline(rows.ball, 0), new Set([IDS.ball]));
			const ball = await v.again();
			// The two outer blocks, as a Model of them is picked: one box round both.
			const round: Box = { size: [15, 4, 3], at: [9, 2, -14] };
			v.view.setSelection(
				tintedOutline(rowOf(rows.left, round, 0, 0), 0),
				new Set([IDS.left, IDS.right]),
			);
			const pair = await v.again();
			// Something picked that is no part: nothing is kept for it, and the page is whole.
			v.view.setSelection(tintedOutline(rows.ball, 0), new Set());
			const none = await v.again();
			expect(v.view.gpuErrors()).toEqual([]);
			savePng(CAPTURES, `paintonly-${antialias}-all`, all);
			savePng(CAPTURES, `paintonly-${antialias}-ball`, ball);
			savePng(CAPTURES, `paintonly-${antialias}-pair`, pair);

			const box = onScreen(BALL);
			const middle = about(BALL.at, 14);
			// Within the ball's box on the screen, and outside the ball: its top corners.
			const corners = [
				{ x0: box.x0 + 2, x1: box.x0 + 14, y0: box.y0 + 2, y1: box.y0 + 14 },
				{ x0: box.x1 - 14, x1: box.x1 - 2, y0: box.y0 + 2, y1: box.y0 + 14 },
			];
			// The floor inside the box's footprint, before the ball's foot.
			const floor = about([BALL.at[0], 0, BALL.at[2] + 2.6], 10, 4);
			const said: string[] = [];
			const b = seenIn(ball, middle);
			said.push(`the ball's middle, selected: chroma ${b.chroma.toFixed(1)}`);
			expect(b.chroma, said.join("\n")).toBeGreaterThan(60);
			for (const [name, r] of [
				["its box's left corner", corners[0]],
				["its box's right corner", corners[1]],
				["the floor in its box", floor],
			] as const) {
				const [was, now] = [seenIn(all, r), seenIn(ball, r)];
				said.push(
					`${name}: chroma ${was.chroma.toFixed(1)} with nothing selected, ${now.chroma.toFixed(1)} with the ball; luminance ${was.luminance.toFixed(3)} and ${now.luminance.toFixed(3)}`,
				);
				expect(now.chroma, said.join("\n")).toBeLessThan(26);
				expect(now.luminance, said.join("\n")).toBeGreaterThan(0.75);
			}
			// The floor was painted there before anything was selected.
			expect(seenIn(all, floor).chroma, said.join("\n")).toBeGreaterThan(40);

			const of = (frame: Uint8Array, at: Box) => seenIn(frame, inset(onScreen(at), 0.3));
			const [l, r, m] = [of(pair, LEFT), of(pair, RIGHT), of(pair, BETWEEN)];
			said.push(
				`two blocks picked: chroma ${l.chroma.toFixed(1)} and ${r.chroma.toFixed(1)}; the block between them ${m.chroma.toFixed(1)} (${of(all, BETWEEN).chroma.toFixed(1)} with nothing selected), luminance ${m.luminance.toFixed(3)}`,
			);
			expect(l.chroma, said.join("\n")).toBeGreaterThan(60);
			expect(r.chroma, said.join("\n")).toBeGreaterThan(60);
			expect(of(all, BETWEEN).chroma, said.join("\n")).toBeGreaterThan(60);
			expect(m.chroma, said.join("\n")).toBeLessThan(26);
			expect(m.luminance, said.join("\n")).toBeGreaterThan(0.75);
			said.push(`no part picked against nothing selected: ${differing(all, none)} bytes differ`);
			expect(differing(all, none), said.join("\n")).toBe(0);
			if (CAPTURES)
				writeFileSync(path.join(CAPTURES, `paintonly-${antialias}.txt`), said.join("\n"));
			v.view.destroy();
			await v.view.gone();
		}, 240_000);

	it("draws the frame as it was while its passes build, and no frame is refused", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene);
		const plain = await v.drawn(litFor(lighting, v.features, true, true));
		// The first frame with the effect: asked for, building, and not drawn.
		v.view.setLighting(litFor(withEffect(lighting), v.features, true, true));
		v.view.draw(CAMERA);
		const key = [...v.inner.building].find((k) => k.startsWith("SketchbookEffect"));
		expect(key).toBeDefined();
		expect(v.inner.sketch).toBeNull();
		expect(v.inner.sketchSized).toBeNull();
		await v.view.settled();
		const first = await v.read();
		expect(differing(plain, first)).toBe(0);
		await v.view.pipelinesReady();
		expect(v.inner.sketch).not.toBeNull();
		expect(v.inner.building.size).toBe(0);
		const page = await v.again();
		expect(differing(plain, page)).toBeGreaterThan(WIDTH * HEIGHT);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("draws nothing of it with its own setting off", async () => {
		const { place: scene, lighting } = place();
		const v = await viewOf(scene);
		const plain = await v.drawn(litFor(lighting, v.features, true, true));
		const off = await v.drawn(litFor(withEffect(lighting), v.features, true, false));
		expect(v.inner.sketch).toBeNull();
		expect(v.inner.building.size).toBe(0);
		expect(differing(plain, off)).toBe(0);
		const on = await v.drawn(litFor(withEffect(lighting), v.features, true, true));
		expect(differing(plain, on)).toBeGreaterThan(WIDTH * HEIGHT);
		// Turned off again: given back, and the frame as it was.
		const after = await v.drawn(litFor(withEffect(lighting), v.features, true, false));
		expect(v.inner.sketch).toBeNull();
		expect(v.inner.sketchSized).toBeNull();
		expect(differing(plain, after)).toBe(0);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	it("comes back from a smaller size to the targets it had, and draws at any size", async () => {
		const { place: scene, lighting, rows } = place();
		const v = await viewOf(scene);
		v.view.setSelection(tintedOutline(rows.ball, 0), new Set([IDS.ball]));
		const full = await v.drawn(litFor(withEffect(lighting), v.features, true, true));
		const had = v.inner.sketchSized;
		expect(had?.keptFlat).not.toBeNull();
		v.view.setUpscale({ width: WIDTH, height: HEIGHT }, "still", false);
		for (let i = 0; i < 60 && !v.view.upscaleReady(); i++) await v.again();
		// Down and back three times, as a fast move and its end are.
		for (let turn = 0; turn < 3; turn++) {
			v.view.resize(Math.round(WIDTH * 0.7), Math.round(HEIGHT * 0.7), true);
			await v.again();
			// The full size's are kept aside, not given back; the smaller size has its own.
			expect(v.inner.aside?.sketch).toBe(had);
			expect(v.inner.sketchSized).not.toBe(had);
			expect(v.inner.sketchSized?.frame.width).toBe(Math.round(WIDTH * 0.7));
			v.view.resize(WIDTH, HEIGHT, true);
			await v.again();
			expect(v.inner.sketchSized).toBe(had);
			expect(v.inner.sketchSized?.targets.edges).toBe(had?.targets.edges);
			expect(v.inner.aside).toBeNull();
		}
		const back = await v.again();
		const middle = about(BALL.at, 14);
		expect(seenIn(back, middle).chroma).toBeGreaterThan(60);
		expect(Math.abs(seenIn(back, middle).chroma - seenIn(full, middle).chroma)).toBeLessThan(8);
		// A size that is no moment's: made at it, the old given back.
		v.view.resize(800, 500);
		await v.again();
		expect(v.inner.sketchSized?.frame.width).toBe(800);
		v.view.resize(WIDTH, HEIGHT);
		const again = await v.again();
		expect(seenIn(again, middle).chroma).toBeGreaterThan(60);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	}, 240_000);

	/** The benchmark's tanks: a place generated here, with the meshes it carries. */
	async function tanks() {
		const station = STATIONS.find((s) => s.id === "meshes");
		if (!station) throw new Error("no station");
		const made = await station.variants[0].place();
		const carried = made.provided?.meshes;
		const meshes = new Map<number, MeshGeometry>();
		(made.meshes ?? []).forEach((use, slot) => {
			const mesh = use.made ? null : (carried?.get(use.asset) ?? null);
			if (use.made) meshes.set(slot, madeGeometry(use.made));
			else if (mesh) meshes.set(slot, meshGeometry(mesh, use));
		});
		return { scene: made as PlaceScene, lighting: made.lighting as LightingParams, meshes };
	}

	const camera = (eye: number[], at: number[]): Camera => ({
		eye,
		at,
		near: 0.5,
		far: 20000,
		fovY: FOV_Y,
	});

	/**
	 * A camera going round a place: each frame with the page and without,
	 * and how unsteady each run is. `MOTION` writes the page's frames.
	 */
	async function moved(
		name: string,
		from: { scene: PlaceScene; lighting: LightingParams; meshes?: Map<number, MeshGeometry> },
		path_: Camera[],
		effect: Partial<SketchbookEffectSettings> = {},
		save = false,
	) {
		const v = await viewOf(from.scene, "off", from.meshes);
		const run = async (lighting: LightingParams) => {
			await v.drawn(lighting, path_[0]);
			const frames: Float32Array[] = [];
			for (let k = 0; k < path_.length; k++) {
				await v.frame(path_[k]);
				const rgba = await v.read();
				if (save && MOTION && lighting.post.sketchbook)
					savePng(path.join(MOTION, name), `frame-${String(k).padStart(3, "0")}`, rgba);
				frames.push(luminances(rgba));
			}
			return frames;
		};
		const plain = await run(litFor(from.lighting, v.features, true, true));
		const page = await run(
			litFor(withEffect(from.lighting, { edgeFade: 0.3, ...effect }), v.features, true, true),
		);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		return { plain, page };
	}

	/** The camera sliding past the plates, four pixels a frame: see `slidApart`. */
	const slide = (frames: number): Camera[] =>
		Array.from({ length: frames }, (_, k) =>
			camera([k * SLIDE - 6, 5, 0], [k * SLIDE - 6, 5, -PLATES_AWAY]),
		);

	/** The plates slid past with a style, the hand steadied and not: what each run changes of its own. */
	async function slid(effect: Partial<SketchbookEffectSettings>, frames: number, save?: string) {
		const steady = SKETCHBOOK_DEFAULTS.steadyHand;
		try {
			const held = await moved(`${save}-steadied`, plates(), slide(frames), effect, !!save);
			SKETCHBOOK_DEFAULTS.steadyHand = 0;
			const loose = await moved(`${save}-as-at-rest`, plates(), slide(frames), effect, !!save);
			return {
				plain: slidApart(held.plain, 4),
				steadied: slidApart(held.page, 4),
				loose: slidApart(loose.page, 4),
			};
		} finally {
			SKETCHBOOK_DEFAULTS.steadyHand = steady;
		}
	}

	it("changes less of its own while the camera moves, its hand steadied", async () => {
		const said: string[] = [];
		// A wash's grain lies in the paper's valleys and stays with the paper, so
		// most of what a wash changes is the paper's and is left: a flat coat
		// shows the lines' share, and pencil its strokes'.
		for (const [shadingStyle, most] of [
			["Wash", 1],
			["Flat", 0.95],
			["Pencil", 0.6],
		] as const) {
			const m = await slid({ edgeFade: 0, shadingStyle }, 10);
			said.push(
				`${shadingStyle}: ${m.loose.toFixed(2)} as at rest, ${m.steadied.toFixed(2)} steadied; the frame without the page ${m.plain.toFixed(2)}`,
			);
			// The frames slide as the measure takes them to: without the page, nearly nothing is left.
			expect(m.plain, said.join("\n")).toBeLessThan(1);
			expect(m.steadied, said.join("\n")).toBeLessThan(m.loose * most);
		}
		if (CAPTURES) writeFileSync(path.join(CAPTURES, "slide.txt"), said.join("\n"));
	}, 240_000);

	it.runIf(!!MOTION)(
		"measures a longer move, and writes its frames",
		async () => {
			const lines: string[] = [];
			const variants: [string, Partial<SketchbookEffectSettings>][] = [
				["defaults", {}],
				["no hatching", { hatchStyle: "None" }],
				["no lines", { lineWidth: 0 }],
				["no wash", { wash: 0 }],
				["no hatching, lines or wash", { hatchStyle: "None", lineWidth: 0, wash: 0 }],
				["parallel", { hatchStyle: "Parallel" }],
				["stipple", { hatchStyle: "Stipple" }],
				["flat", { shadingStyle: "Flat" }],
				["pencil", { shadingStyle: "Pencil" }],
			];
			const places = [
				["example", example(), camera([26, 14, 30], [0, 4, 0])],
				["tanks", await tanks(), camera([-74, 20, -66], [-30, 5, -35])],
			] as const;
			for (const [name, from, eye] of places)
				for (const [variant, effect] of variants) {
					const m = await moved(
						`${name}-${variant.replace(/[ ,]+/g, "-")}`,
						from,
						orbit(eye, 0.5, 60),
						effect,
						variant === "defaults" || variant === "pencil",
					);
					const [page, plain] = [unsteadiness(m.page, m.plain), unsteadiness(m.plain)];
					lines.push(
						`${name}, ${variant}: flicker ${page.flicker.toFixed(2)} (${plain.flicker.toFixed(2)} without the page); where the frame is still ${page.still.toFixed(2)}`,
					);
				}
			for (const [variant, effect] of variants) {
				const m = await slid(
					{ edgeFade: 0, ...effect },
					40,
					variant === "defaults" || variant === "pencil" ? `slide-${variant}` : undefined,
				);
				lines.push(
					`sliding past the plates, ${variant}: ${m.loose.toFixed(2)} as at rest, ${m.steadied.toFixed(2)} steadied (${m.plain.toFixed(2)} without the page)`,
				);
			}
			mkdirSync(MOTION as string, { recursive: true });
			writeFileSync(path.join(MOTION as string, "motion.txt"), lines.join("\n"));
		},
		1_800_000,
	);
});
