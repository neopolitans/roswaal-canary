/**
 * A LensEffect drawn on Dawn (viewport/lens.ts, lensGpu.ts): a baseplate
 * with blocks on it, one of them Neon, under a blank place's Lighting.
 * Without a LensEffect the frames are rc.9's, byte for byte (the hashes
 * are written to `default-<LENS_TAG>.txt` for a run of the other tree to be
 * compared with). With one: each setting alone does what it says where it
 * says (the vignette's corners darker and the middle as it was, the bars
 * black and the picture between them as it was, the grain still at rest and
 * moving with the camera, the aberration and the distortion away from the
 * middle, the dirt lit by the sun and the Neon's glow), a SketchbookEffect's
 * page gets no grain, a screenshot and a video's frames have it, and the
 * pass costs what the budget allows. Without an adapter the tests are
 * skipped.
 *
 * LENS_OUT names a folder for the frames and the numbers. LENS_TAG names
 * the default frames' file.
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { captureStill } from "../src/extensions/placeEditor/app/viewport/capture.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { type LightingParams, readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import { buildPlaceScene, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.LENS_OUT;
const TAG = process.env.LENS_TAG ?? "branch";
const FOV_Y = (70 * Math.PI) / 180;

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

/** The page's canvas as the view uses it, with a size that can be set as a canvas's can. */
function standInCanvas(w0: number, h0: number) {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	let [width, height] = [w0, h0];
	const drop = () => {
		texture?.destroy();
		texture = null;
	};
	const canvas = {
		get width() {
			return width;
		},
		set width(w: number) {
			width = w;
			drop();
		},
		get height() {
			return height;
		},
		set height(h: number) {
			height = h;
			drop();
		},
		clientWidth: w0,
		clientHeight: h0,
		getContext: () => context,
	};
	const context = {
		canvas,
		configure(desc: GPUCanvasConfiguration) {
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			drop();
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			texture ??= device.createTexture({ size: [width, height], format, usage: usage | 0x01 });
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

interface Picture {
	width: number;
	height: number;
	rgba: Uint8Array;
}

async function pixels(shown: {
	device: GPUDevice;
	texture: GPUTexture;
	format: GPUTextureFormat;
}): Promise<Picture> {
	const { device, texture, format } = shown;
	const { width, height } = texture;
	const row = Math.ceil((width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [width, height]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const rgba = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++)
		rgba.set(bytes.subarray(y * row, y * row + width * 4), y * width * 4);
	if (format.startsWith("bgra"))
		for (let i = 0; i < rgba.length; i += 4) [rgba[i], rgba[i + 2]] = [rgba[i + 2], rgba[i]];
	return { width, height, rgba };
}

function savePng(name: string, p: Picture): void {
	if (!OUT) return;
	const { width, height, rgba } = p;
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
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++)
		raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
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

function note(file: string, lines: string[]): void {
	if (!OUT) return;
	mkdirSync(OUT, { recursive: true });
	writeFileSync(path.join(OUT, file), lines.join("\n"));
}

const hash = (p: Picture) => createHash("sha256").update(p.rgba).digest("hex").slice(0, 16);

const luma = (p: Picture, i: number) =>
	(0.2126 * p.rgba[i * 4] + 0.7152 * p.rgba[i * 4 + 1] + 0.0722 * p.rgba[i * 4 + 2]) / 255;

/** Mean luminance over a box of the picture, in shares of its width and height. */
function boxLight(p: Picture, x0: number, y0: number, x1: number, y1: number): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(p.height * y0); y < Math.ceil(p.height * y1); y++)
		for (let x = Math.floor(p.width * x0); x < Math.ceil(p.width * x1); x++) {
			sum += luma(p, y * p.width + x);
			n++;
		}
	return sum / Math.max(1, n);
}

/** The mean move in luminance, 0 to 1, between two pictures over a box (shares), or all. */
function apart(a: Picture, b: Picture, box = [0, 0, 1, 1]): number {
	let sum = 0;
	let n = 0;
	for (let y = Math.floor(a.height * box[1]); y < Math.ceil(a.height * box[3]); y++)
		for (let x = Math.floor(a.width * box[0]); x < Math.ceil(a.width * box[2]); x++) {
			const i = y * a.width + x;
			sum += Math.abs(luma(a, i) - luma(b, i));
			n++;
		}
	return sum / Math.max(1, n);
}

/** The share of pixels over a box whose colour differs at all between two pictures. */
function differing(a: Picture, b: Picture, box = [0, 0, 1, 1]): number {
	let d = 0;
	let n = 0;
	for (let y = Math.floor(a.height * box[1]); y < Math.ceil(a.height * box[3]); y++)
		for (let x = Math.floor(a.width * box[0]); x < Math.ceil(a.width * box[2]); x++) {
			const i = (y * a.width + x) * 4;
			n++;
			if (
				a.rgba[i] !== b.rgba[i] ||
				a.rgba[i + 1] !== b.rgba[i + 1] ||
				a.rgba[i + 2] !== b.rgba[i + 2]
			)
				d++;
		}
	return d / Math.max(1, n);
}

/** The most any channel is over a box (shares), 0 to 255. */
function brightest(p: Picture, box: number[]): number {
	let most = 0;
	for (let y = Math.floor(p.height * box[1]); y < Math.ceil(p.height * box[3]); y++)
		for (let x = Math.floor(p.width * box[0]); x < Math.ceil(p.width * box[2]); x++) {
			const i = (y * p.width + x) * 4;
			most = Math.max(most, p.rgba[i], p.rgba[i + 1], p.rgba[i + 2]);
		}
	return most;
}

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
/** A Color3 attribute, from 0 to 255 a channel. */
const colour3 = (c: number[]) => {
	const out = new Uint8Array(12);
	const v = new DataView(out.buffer);
	c.forEach((x, k) => v.setFloat32(k * 4, x / 255, true));
	return { type: 0x0f, value: out };
};

/** Roswaal objects' settings by name: a string for an enum, an array for a colour, else a number. */
type Settings = Record<string, string | number | number[]>;

/** A blank place's Lighting at `time`, with Roswaal objects of each class given. */
function lightingWith(own: Record<string, Settings> = {}, time = "14:30:00"): LightingParams {
	const doc = blankPlace();
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.props.set("TimeOfDay", { type: "String", value: utf8.encode(time) });
	for (const [className, settings] of Object.entries(own)) {
		const attrs = Object.entries(settings).map(([name, v]) => ({
			name,
			...(typeof v === "string" ? text(v) : Array.isArray(v) ? colour3(v) : double(v)),
		}));
		lighting.children.push({
			className: "Folder",
			name: className,
			parent: lighting,
			children: [],
			service: false,
			props: new Map<string, Prop>([
				["Tags", { type: "String", value: encodeTags([ROSWAAL_TAG]) }],
				[
					"AttributesSerialize",
					{
						type: "String",
						value: encodeAttributes([
							{ name: ROSWAAL_CLASS_ATTRIBUTE, ...text(className) },
							...attrs,
						]),
					},
				],
			]),
		});
	}
	return readLighting(doc);
}

/** A baseplate with grey, blue and white blocks on it and a Neon one. */
function blocksOnBaseplate() {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const template =
		scene.kinds.block.count > 0
			? scene.kinds.block.data.slice(0, SCENE_STRIDE)
			: new Float32Array(SCENE_STRIDE);
	const look = (name: string) => MATERIALS.findIndex((m: { name: string }) => m.name === name);
	const row = (
		s: number[],
		at: number[],
		id: number,
		colour: number,
		material = "SmoothPlastic",
	) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = look(material);
		part.set([s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]], 0);
		part.set(at, 9);
		return part;
	};
	const rows = [
		row([2048, 16, 2048], [0, -8, 0], 9000, 0xff5b5b5b),
		row([8, 8, 8], [0, 4, -40], 9001, 0xffd07a3c),
		row([40, 40, 40], [60, 20, -120], 9002, 0xffd0d0d0),
		row([6, 30, 6], [-30, 15, -70], 9003, 0xffffcc33, "Neon"),
		row([200, 60, 4], [0, 30, -220], 9004, 0xff2a2a2a),
	];
	const data = new Float32Array(rows.length * SCENE_STRIDE);
	rows.forEach((r, k) => {
		data.set(r, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		...scene,
		kinds: { ...empty, block: { data, count: rows.length } },
		translucent: empty,
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

type Camera = { eye: number[]; at: number[]; near: number; far: number; fovY: number };
const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
/** Over the blocks, the Neon one and the wall ahead, a little sky above. */
const AHEAD = camera([0, 14, 30], [0, 10, -100]);
/** Low, towards the late sun, which is on the screen. */
const SUNWARD = camera([0, 6, 40], [-912, 96, -359]);
/** Somewhere else, for the camera to have moved. */
const ASIDE = camera([20, 18, 34], [10, 10, -100]);
const SUN_TIME = "17:36:00";

/** The lens's settings for each capture: each setting alone, then together. */
const ALONE: [string, Settings][] = [
	["vignette-round", { Vignette: 0.7 }],
	["vignette-wide", { Vignette: 0.7, VignetteShape: "Wide" }],
	["vignette-colour", { Vignette: 0.8, VignetteColor: [90, 30, 20] }],
	["grain-fine", { Vignette: 0, Grain: 0.8 }],
	["grain-coarse", { Vignette: 0, Grain: 0.8, GrainSize: "Coarse" }],
	["aberration", { Vignette: 0, ChromaticAberration: 1 }],
	["distortion-barrel", { Vignette: 0, Distortion: 1 }],
	["distortion-pincushion", { Vignette: 0, Distortion: -1 }],
	["dirt", { Vignette: 0, LensDirt: 1 }],
	["letterbox-2.39", { Vignette: 0, LetterBox: "2.39" }],
	["letterbox-1.85", { Vignette: 0, LetterBox: "1.85" }],
	["letterbox-square", { Vignette: 0, LetterBox: "Square" }],
];
const FILM: Settings = {
	Vignette: 0.45,
	Grain: 0.35,
	ChromaticAberration: 0.35,
	Distortion: 0.2,
	LensDirt: 0.6,
	LetterBox: "2.39",
};

describe.skipIf(!found)("LensEffect on Dawn", () => {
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

	async function viewOf(width: number, height: number, level = 21) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = blocksOnBaseplate();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as { building: Set<string> };
		const frame = async (c: Camera) => {
			view.draw(c, false);
			await view.settled();
		};
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		const settle = async (pose: Camera) => {
			for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 8; i++) await frame(pose);
		};
		/** The frame under `lighting`, Roswaal's objects and the Sketchbook effect on, from `pose`. */
		const run = async (lighting: LightingParams, pose: Camera): Promise<Picture> => {
			view.setLighting(litFor(lighting, features, true, true));
			await settle(pose);
			await frame(pose);
			return read();
		};
		return { view, stand, q, features, frame, read, settle, run, inner };
	}

	it("draws the default frames as rc.9 did, with no LensEffect", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			for (const [name, lit, pose] of [
				["plain-ahead", lightingWith(), AHEAD],
				["plain-sunward", lightingWith({}, SUN_TIME), SUNWARD],
				["sketchbook-ahead", lightingWith({ SketchbookEffect: {} }), AHEAD],
			] as const) {
				const p = await v.run(lit, pose);
				lines.push(`${w}x${h} ${name}: ${hash(p)}`);
				if (w === 1920) savePng(`default-${TAG}-${name}`, p);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note(`default-${TAG}.txt`, lines);
	});

	it("draws each setting alone where it says, and a film look", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		const v = await viewOf(1920, 1080);
		const base = await v.run(lightingWith(), AHEAD);
		const baseSun = await v.run(lightingWith({}, SUN_TIME), SUNWARD);
		savePng("none-ahead", base);
		savePng("none-sunward", baseSun);
		const shots: Record<string, Picture> = {};
		for (const [name, settings] of ALONE) {
			const p = await v.run(lightingWith({ LensEffect: settings }), AHEAD);
			shots[name] = p;
			savePng(name, p);
		}
		const dirtSun = await v.run(
			lightingWith({ LensEffect: { Vignette: 0, LensDirt: 1 } }, SUN_TIME),
			SUNWARD,
		);
		savePng("dirt-sunward", dirtSun);
		const film = await v.run(lightingWith({ LensEffect: FILM }), AHEAD);
		savePng("film-ahead", film);
		const filmSun = await v.run(lightingWith({ LensEffect: FILM }, SUN_TIME), SUNWARD);
		savePng("film-sunward", filmSun);
		const corners = (p: Picture) =>
			(boxLight(p, 0, 0, 0.06, 0.08) + boxLight(p, 0.94, 0.92, 1, 1)) / 2;
		const centre = [0.45, 0.45, 0.55, 0.55];
		const sides = (p: Picture) =>
			boxLight(p, 0, 0.45, 0.04, 0.55) + boxLight(p, 0.96, 0.45, 1, 0.55);
		const tops = (p: Picture) =>
			boxLight(p, 0.45, 0, 0.55, 0.04) + boxLight(p, 0.45, 0.96, 0.55, 1);

		// Vignette: corners darker, the middle as it was; Round darker at the sides, Wide above and below.
		for (const name of ["vignette-round", "vignette-wide"]) {
			const p = shots[name];
			lines.push(
				`${name}: corners ${corners(base).toFixed(3)} -> ${corners(p).toFixed(3)}, sides ${sides(base).toFixed(3)} -> ${sides(p).toFixed(3)}, top and bottom ${tops(base).toFixed(3)} -> ${tops(p).toFixed(3)}, middle moved ${apart(base, p, centre).toFixed(4)}`,
			);
			expect(corners(p)).toBeLessThan(corners(base) - 0.15);
			expect(apart(base, p, centre)).toBeLessThan(0.002);
		}
		expect(sides(shots["vignette-round"])).toBeLessThan(sides(shots["vignette-wide"]));
		expect(tops(shots["vignette-wide"])).toBeLessThan(tops(shots["vignette-round"]));
		// Its colour: the corner goes red.
		const red = shots["vignette-colour"].rgba;
		expect(red[0]).toBeGreaterThan(red[1] + 20);

		// Grain: the picture as light as it was, every pixel moved a little.
		for (const name of ["grain-fine", "grain-coarse"]) {
			const p = shots[name];
			const mean = boxLight(p, 0, 0, 1, 1) - boxLight(base, 0, 0, 1, 1);
			lines.push(
				`${name}: pixels changed ${differing(base, p).toFixed(3)}, mean move ${apart(base, p).toFixed(4)}, mean light ${mean.toFixed(4)}`,
			);
			expect(differing(base, p)).toBeGreaterThan(0.5);
			expect(Math.abs(mean)).toBeLessThan(0.01);
		}
		expect(differing(shots["grain-fine"], shots["grain-coarse"])).toBeGreaterThan(0.5);

		// ChromaticAberration: none in the middle, red and blue apart at the edges.
		const ab = shots.aberration;
		lines.push(
			`aberration: middle moved ${apart(base, ab, centre).toFixed(4)}, left fifth ${apart(base, ab, [0, 0, 0.2, 1]).toFixed(4)}`,
		);
		expect(apart(base, ab, centre)).toBeLessThan(0.001);
		expect(differing(base, ab, [0, 0.3, 0.45, 0.7])).toBeGreaterThan(0.02);

		// Distortion: the middle swells (barrel) or shrinks (pincushion); the corners read the corners.
		for (const name of ["distortion-barrel", "distortion-pincushion"]) {
			const p = shots[name];
			lines.push(
				`${name}: moved ${apart(base, p).toFixed(4)}, pixels changed ${differing(base, p).toFixed(3)}`,
			);
			expect(differing(base, p, [0.3, 0.3, 0.7, 0.7])).toBeGreaterThan(0.2);
			const corner = (q: Picture) => luma(q, 0);
			expect(Math.abs(corner(p) - corner(base))).toBeLessThan(0.02);
		}

		// LensDirt: lit by the glow round the Neon, and by the sun.
		const dirt = shots.dirt;
		const neon = [0.3, 0.3, 0.45, 0.65];
		lines.push(
			`dirt: by the Neon ${boxLight(base, ...(neon as [number, number, number, number])).toFixed(4)} -> ${boxLight(dirt, ...(neon as [number, number, number, number])).toFixed(4)}; sunward whole ${boxLight(baseSun, 0, 0, 1, 1).toFixed(4)} -> ${boxLight(dirtSun, 0, 0, 1, 1).toFixed(4)}`,
		);
		expect(differing(base, dirt, neon)).toBeGreaterThan(0.05);
		expect(boxLight(dirtSun, 0, 0, 1, 1)).toBeGreaterThan(boxLight(baseSun, 0, 0, 1, 1));

		// LetterBox: black bars, the picture between them as it was.
		for (const [name, bars] of [
			["letterbox-2.39", [0, Math.round((1080 - 1920 / 2.39) / 2)]],
			["letterbox-1.85", [0, Math.round((1080 - 1920 / 1.85) / 2)]],
			["letterbox-square", [(1920 - 1080) / 2, 0]],
		] as const) {
			const p = shots[name];
			const [bx, by] = [bars[0] / 1920, bars[1] / 1080];
			const box = [bx + 0.002, by + 0.002, 1 - bx - 0.002, 1 - by - 0.002];
			lines.push(
				`${name}: bars ${bars.join(" x ")} px, inside moved ${apart(base, p, box).toFixed(5)}`,
			);
			if (by > 0) expect(brightest(p, [0, 0, 1, by - 0.002])).toBe(0);
			if (bx > 0) expect(brightest(p, [0, 0, bx - 0.002, 1])).toBe(0);
			expect(apart(base, p, box)).toBeLessThan(0.0005);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("alone.txt", lines);
	});

	it("holds the grain still at rest, moves it with the camera, and leaves it off a SketchbookEffect's page", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const v = await viewOf(1280, 720);
		const lit = lightingWith({ LensEffect: { Vignette: 0, Grain: 1 } });
		const first = await v.run(lit, AHEAD);
		for (let i = 0; i < 5; i++) await v.frame(AHEAD);
		const rested = await v.read();
		await v.frame(ASIDE);
		await v.frame(AHEAD);
		const back = await v.read();
		lines.push(
			`at rest: ${hash(first)} ${hash(rested)}; moved away and back, pixels changed ${differing(first, back).toFixed(3)}`,
		);
		expect(hash(rested)).toBe(hash(first));
		expect(differing(first, back)).toBeGreaterThan(0.3);
		// One that draws nothing, every amount 0: the frame without one.
		const plain = await v.run(lightingWith(), AHEAD);
		const nothing = await v.run(lightingWith({ LensEffect: { Vignette: 0 } }), AHEAD);
		expect(hash(nothing)).toBe(hash(plain));
		// Under a page: no grain, the pass laying the page as it was.
		const page = await v.run(lightingWith({ SketchbookEffect: {} }), AHEAD);
		const paged = await v.run(
			lightingWith({ SketchbookEffect: {}, LensEffect: { Vignette: 0, Grain: 1 } }),
			AHEAD,
		);
		lines.push(`page: ${hash(page)}, with grain asked ${hash(paged)}`);
		expect(hash(paged)).toBe(hash(page));
		const filmPage = await v.run(lightingWith({ SketchbookEffect: {}, LensEffect: FILM }), AHEAD);
		savePng("film-sketchbook", filmPage);
		savePng("sketchbook", page);
		// At a low level too.
		const low = await viewOf(1280, 720, 3);
		const lowNone = await low.run(lightingWith(), AHEAD);
		const lowFilm = await low.run(lightingWith({ LensEffect: FILM }), AHEAD);
		savePng("film-level3", lowFilm);
		lines.push(`Level 3: film moved ${apart(lowNone, lowFilm).toFixed(4)}`);
		expect(apart(lowNone, lowFilm)).toBeGreaterThan(0.02);
		for (const x of [v, low]) {
			expect(x.view.gpuErrors()).toEqual([]);
			x.view.destroy();
			await x.view.gone();
		}
		note("grain.txt", lines);
	});

	it("is in a screenshot and in a video's frames", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		const [w, h] = [960, 540];
		const v = await viewOf(w, h);
		const lit = lightingWith({ LensEffect: { Vignette: 0.6, LetterBox: "2.39" } });
		const seen = await v.run(lit, AHEAD);
		const shot = await captureStill<Picture>(
			{
				hide: () => undefined,
				resize: (to) => {
					const s = to ?? { width: w, height: h };
					v.stand.canvas.width = s.width;
					v.stand.canvas.height = s.height;
					v.view.setQuality(viewQuality(v.q, s.height / h));
					v.view.resize(s.width, s.height);
				},
				settle: () => v.settle(AHEAD),
				read: async () => {
					await v.frame(AHEAD);
					return v.read();
				},
			},
			{ width: w * 2, height: h * 2 },
		);
		savePng("screenshot-2x", shot);
		const bar = (p: Picture) => Math.round((p.height - p.width / 2.39) / 2) / p.height;
		lines.push(
			`screenshot ${shot.width}x${shot.height}: bar ${(bar(shot) * shot.height).toFixed(0)} px`,
		);
		expect([shot.width, shot.height]).toEqual([w * 2, h * 2]);
		expect(brightest(shot, [0, 0, 1, bar(shot) - 0.004])).toBe(0);
		expect(corners(shot)).toBeLessThan(boxLight(shot, 0.4, 0.4, 0.6, 0.6));
		// The view as it was after.
		await v.settle(AHEAD);
		await v.frame(AHEAD);
		expect(hash(await v.read())).toBe(hash(seen));

		// A video, 16:9 at 1280 x 720: its frames have the bars; the view shows them fitted.
		const video = standInCanvas(1280, 720);
		v.view.setRecordTarget(video.canvas as unknown as HTMLCanvasElement);
		v.view.setQuality(viewQuality(v.q, 720 / h));
		v.view.resize(1280, 720);
		await v.settle(AHEAD);
		await v.frame(AHEAD);
		const now = video.current();
		if (!now) throw new Error("nothing recorded");
		const film = await pixels(now);
		savePng("video-frame", film);
		lines.push(
			`video ${film.width}x${film.height}: bar ${(bar(film) * film.height).toFixed(0)} px`,
		);
		expect(brightest(film, [0, 0, 1, bar(film) - 0.004])).toBe(0);
		expect(boxLight(film, 0.4, 0.4, 0.6, 0.6)).toBeGreaterThan(0.1);
		v.view.setRecordTarget(null);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("capture.txt", lines);

		function corners(p: Picture) {
			const b = bar(p) + 0.01;
			return (boxLight(p, 0, b, 0.05, b + 0.05) + boxLight(p, 0.95, 1 - b - 0.05, 1, 1 - b)) / 2;
		}
	});

	it("costs what the budget allows", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		const v = await viewOf(1280, 720);
		const d = (v.view as unknown as { device: GPUDevice }).device;
		if (!d.features.has("timestamp-query")) {
			note("cost.txt", ["no timestamps on this adapter"]);
			return;
		}
		const set = d.createQuerySet({ type: "timestamp", count: 2 });
		const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
		const readBack = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
		for (const [label, settings] of [
			["vignette alone", { Vignette: 0.5 }],
			["film (every part)", FILM],
		] as const) {
			await v.run(lightingWith({ LensEffect: settings }), AHEAD);
			const lens = (
				v.view as unknown as {
					lens?: { timing(): { pipeline: GPURenderPipeline; group: GPUBindGroup } | null };
				}
			).lens;
			const t = lens?.timing();
			expect(t).toBeTruthy();
			if (!t) continue;
			for (const [tw, th] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const target = d.createTexture({ size: [tw, th], format: "bgra8unorm", usage: 0x10 });
				// 20 draws in a pass: one alone reads 0 on Dawn's timestamps here.
				for (const draws of [20]) {
					const times: number[] = [];
					for (let k = 0; k < 60; k++) {
						const e = d.createCommandEncoder();
						const pass = e.beginRenderPass({
							timestampWrites: {
								querySet: set,
								beginningOfPassWriteIndex: 0,
								endOfPassWriteIndex: 1,
							},
							colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
						});
						pass.setPipeline(t.pipeline);
						pass.setBindGroup(0, t.group);
						for (let r = 0; r < draws; r++) pass.draw(3);
						pass.end();
						e.resolveQuerySet(set, 0, 2, resolve, 0);
						e.copyBufferToBuffer(resolve, 0, readBack, 0, 16);
						d.queue.submit([e.finish()]);
						await readBack.mapAsync(0x01);
						const ns = new BigUint64Array(readBack.getMappedRange().slice(0));
						readBack.unmap();
						times.push(Number(ns[1] - ns[0]) / 1e6 / draws);
					}
					times.sort((a, b) => a - b);
					lines.push(
						`${label} at ${tw}x${th}: ${times[30].toFixed(4)} ms a draw (median of 60, 20 draws in a pass)`,
					);
				}
				target.destroy();
			}
		}
		note("cost.txt", lines);
		v.view.destroy();
		await v.view.gone();
	});
});
