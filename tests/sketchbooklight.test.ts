/**
 * SketchbookEffect's light, depth and boil (sketchbook.ts, webgpu.ts):
 * HatchBy, shade hatched by the sun's light and not by the frame's tone;
 * AerialPerspective, the drawing lightened with distance; and Boil, the
 * lines drawn anew a few times a second. First as they are set, read and
 * told to the shaders, which is arithmetic; then drawn by the view on Dawn,
 * where what changes is said by luminance. And two marks that lay on the
 * screen and now lie on the place, a coloured pencil's strokes and a
 * halftone's dots: how much of each changes as the camera slides.
 * Without an adapter the drawn tests are skipped.
 *
 * SKETCHBOOK_CAPTURES names a folder to write each frame into as a PNG.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
} from "../src/core/rbx/attributes.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { newRoswaalObject, settingWrite } from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
	roswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_HATCH_BY,
	SKETCHBOOK_PAGE_WGSL,
	SKETCHBOOK_SUN_BLOCK,
	sketchbookAerialReach,
	sketchbookBoil,
	sketchbookBoilWait,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	CASCADE_BLOCK,
	type Camera,
	DEFAULT_RENDER,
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
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 960;
const HEIGHT = 640;
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.SKETCHBOOK_CAPTURES;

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
type Attribute = { type: number; value: Uint8Array };

function inst(
	className: string,
	props: Record<string, unknown> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	return {
		className,
		name: className,
		ref: className,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
		children,
		parent: null,
	} as unknown as RbxInstance;
}

/** A place's SketchbookEffect with some attributes set, as read. */
function read(attrs: Record<string, Attribute> = {}): SketchbookEffectSettings {
	const effect = inst("Folder", {
		Tags: encodeTags([ROSWAAL_TAG]),
		AttributesSerialize: encodeAttributes(
			Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("SketchbookEffect"), ...attrs }).map(
				([name, v]) => ({ name, ...v }),
			),
		),
	});
	return readPostEffects([inst("Lighting", {}, [effect])]).sketchbook as SketchbookEffectSettings;
}

const setting = (name: string) =>
	ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name) as RoswaalSetting;

const vp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0];
const frame = { viewProjection: vp, eye: [0, 0, 0], sun: [0, 1, 0], width: 1920, height: 1080 };
const told = (beside: Partial<typeof SKETCHBOOK_DEFAULTS> = {}, time?: number, shadowed = false) =>
	sketchbookUniforms(
		{ ...SKETCHBOOK_DEFAULTS, ...beside },
		{ ...frame, time },
		false,
		false,
		null,
		shadowed,
	);
const f = Math.fround;

describe("SketchbookEffect's light, depth and boil, as settings", () => {
	it("has HatchBy, by tone unless set, and by light", () => {
		const by = setting("HatchBy") as Extract<RoswaalSetting, { kind: "enum" }>;
		expect(SKETCHBOOK_HATCH_BY).toEqual(["Tone", "Light"]);
		expect(by.kind).toBe("enum");
		expect(by.items).toEqual([...SKETCHBOOK_HATCH_BY]);
		expect(by.default).toBe("Tone");
		expect(SKETCHBOOK_DEFAULTS.hatchBy).toBe("Tone");
		expect(read().hatchBy).toBe("Tone");
		expect(read({ HatchBy: text("Light") }).hatchBy).toBe("Light");
		for (const other of ["light", "Sun", "", 1, true, null, undefined])
			expect(roswaalValue(by, other)).toBe("Tone");
		expect(read({ HatchBy: double(1) }).hatchBy).toBe("Tone");
		expect(settingWrite(by, "Light")).toEqual({ name: "HatchBy", set: "string", value: "Light" });
	});

	it("has AerialPerspective and Boil from 0 to 1, each nothing unless set, and BoilRate in steps a second", () => {
		for (const [name, key] of [
			["AerialPerspective", "aerialPerspective"],
			["Boil", "boil"],
		] as const) {
			expect(setting(name)).toMatchObject({ kind: "number", default: 0, min: 0, max: 1 });
			expect(SKETCHBOOK_DEFAULTS[key]).toBe(0);
			expect(read()[key]).toBe(0);
			expect(read({ [name]: double(0.35) })[key]).toBe(0.35);
			expect(read({ [name]: double(4) })[key]).toBe(1);
			expect(read({ [name]: double(-2) })[key]).toBe(0);
			expect(read({ [name]: text("half") })[key]).toBe(0);
		}
		expect(setting("BoilRate")).toMatchObject({ kind: "number", default: 8, min: 1, max: 30 });
		expect(SKETCHBOOK_DEFAULTS.boilRate).toBe(8);
		expect(read().boilRate).toBe(8);
		expect(read({ BoilRate: double(12) }).boilRate).toBe(12);
		expect(read({ BoilRate: double(0) }).boilRate).toBe(1);
		expect(read({ BoilRate: double(240) }).boilRate).toBe(30);
	});

	it("writes all four when one is made, each at its default", () => {
		const made = newRoswaalObject("SketchbookEffect", "Lighting");
		if (typeof made === "string") throw new Error(made);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		const written = Object.fromEntries(entries.map((e) => [e.name, attributeEdit(e)?.value]));
		expect(written.HatchBy).toBe("Tone");
		expect(written.AerialPerspective).toBe(0);
		expect(written.Boil).toBe(0);
		expect(written.BoilRate).toBe(8);
	});

	it("reaches the page's settings as it is set", () => {
		const s = sketchbookSettings({
			...read(),
			hatchBy: "Light",
			aerialPerspective: 0.6,
			boil: 0.4,
			boilRate: 12,
		});
		expect(s).toMatchObject({ hatchBy: "Light", aerialPerspective: 0.6, boil: 0.4, boilRate: 12 });
		// What a place does not set of them is the page's own.
		expect(s.aerialReach).toBe(SKETCHBOOK_DEFAULTS.aerialReach);
		expect(s.boilHatching).toBe(SKETCHBOOK_DEFAULTS.boilHatching);
	});
});

describe("SketchbookEffect's light, depth and boil, as the shaders are told them", () => {
	it("tells them in two fours of its own, and nothing at the defaults", () => {
		expect(SKETCHBOOK_FLOATS).toBeGreaterThanOrEqual(104);
		const page = told();
		expect(page.length).toBe(SKETCHBOOK_FLOATS);
		// By tone, no maps read, no lightening; then one over the reach, read
		// only with some lightening; and no boil, no shift, nothing of the hatching's.
		expect(Array.from(page.subarray(96, 104))).toEqual([0, 0, 0, f(1 / 320), 0, 0, 0, 0]);
		// A place's own effect with nothing set is told the same.
		expect(Array.from(sketchbookUniforms(sketchbookSettings(read()), frame))).toEqual(
			Array.from(page),
		);
	});

	it("changes nothing told before them, whatever they are set to", () => {
		const before = Array.from(told().subarray(0, 96));
		const all = told(
			{ hatchBy: "Light", aerialPerspective: 1, boil: 1, boilRate: 24, distanceFade: 0 },
			3.7,
			true,
		);
		expect(Array.from(all.subarray(0, 96))).toEqual(before);
	});

	it("is the same page at any time and any rate while nothing boils", () => {
		const still = Array.from(told());
		for (const time of [0, 0.01, 1, 59.99, 86400])
			for (const boilRate of [1, 8, 24])
				expect(Array.from(told({ boilRate }, time))).toEqual(still);
	});

	it("tells by light, and the sun's maps only for a page by light that is given them", () => {
		expect(Array.from(told({ hatchBy: "Light" }).subarray(96, 98))).toEqual([1, 0]);
		expect(Array.from(told({ hatchBy: "Light" }, 0, true).subarray(96, 98))).toEqual([1, 1]);
		// By tone the maps are not read, given or not.
		expect(Array.from(told({}, 0, true).subarray(96, 98))).toEqual([0, 0]);
		// A way that is neither, as a test's may be: by tone.
		expect(told({ hatchBy: "Shade" as never }, 0, true)[96]).toBe(0);
		// The block the page reads the maps by is the view's own, float for float.
		expect(SKETCHBOOK_SUN_BLOCK).toBe(CASCADE_BLOCK);
		expect(SKETCHBOOK_PAGE_WGSL).toContain("textureSampleCompareLevel(sunMaps");
		// One lookup: the map is chosen first, and read once.
		expect(SKETCHBOOK_PAGE_WGSL.split("textureSampleCompareLevel(").length - 1).toBe(1);
	});

	it("tells the aerial perspective within its range, over its own reach or half the distance fade", () => {
		expect(told({ aerialPerspective: 0.5 })[98]).toBe(0.5);
		expect(told({ aerialPerspective: 3 })[98]).toBe(1);
		expect(told({ aerialPerspective: -1 })[98]).toBe(0);
		expect(sketchbookAerialReach(SKETCHBOOK_DEFAULTS)).toBe(320);
		expect(sketchbookAerialReach({ ...SKETCHBOOK_DEFAULTS, aerialReach: 90 })).toBe(90);
		// With a distance fade, the far is pale by where it is left a drawing.
		expect(sketchbookAerialReach({ ...SKETCHBOOK_DEFAULTS, distanceFade: 400 })).toBe(200);
		expect(told({ aerialPerspective: 1, distanceFade: 400 })[99]).toBe(f(1 / 200));
		// Never a reach of nothing.
		expect(sketchbookAerialReach({ ...SKETCHBOOK_DEFAULTS, aerialReach: 0 })).toBe(1);
	});

	it("steps a boil by the clock: one drawing a step, the same for the same time, another the next", () => {
		const boiling = { ...SKETCHBOOK_DEFAULTS, boil: 1, boilRate: 8 };
		// Eight steps a second: the first eighth is step 0.
		expect(sketchbookBoil(boiling, 0).step).toBe(0);
		expect(sketchbookBoil(boiling, 0.124).step).toBe(0);
		expect(sketchbookBoil(boiling, 0.126).step).toBe(1);
		expect(sketchbookBoil(boiling, 2).step).toBe(16);
		expect(sketchbookBoil({ ...boiling, boilRate: 24 }, 2).step).toBe(48);
		// Within a step, the same drawing; a time is always the same drawing.
		expect(sketchbookBoil(boiling, 0.3)).toEqual(sketchbookBoil(boiling, 0.37));
		expect(Array.from(told({ boil: 1 }, 0.3))).toEqual(Array.from(told({ boil: 1 }, 0.37)));
		expect(sketchbookBoil(boiling, 5.01)).toEqual(sketchbookBoil(boiling, 5.01));
		// From a step to the next, another: over many steps no two shifts alike.
		const shifts = Array.from(
			{ length: 200 },
			(_, k) => sketchbookBoil(boiling, k / 8 + 0.01).shift,
		);
		expect(new Set(shifts.map((s) => s.join(","))).size).toBe(200);
		// Each within the boil's reach, both ways, and about the middle.
		const xs = shifts.map((s) => s[0]);
		expect(Math.max(...shifts.flat().map(Math.abs))).toBeLessThanOrEqual(3);
		expect(Math.max(...xs)).toBeGreaterThan(2);
		expect(Math.min(...xs)).toBeLessThan(-2);
		expect(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length)).toBeLessThan(0.5);
	});

	it("moves the drawing less for less of a boil, and not at all for none", () => {
		const at = (boil: number) => sketchbookBoil({ ...SKETCHBOOK_DEFAULTS, boil }, 1.3).shift;
		expect(at(0)).toEqual([0, 0]);
		expect(at(0.5)[0]).toBeCloseTo(at(1)[0] / 2, 9);
		expect(at(0.5)[1]).toBeCloseTo(at(1)[1] / 2, 9);
		expect(at(7)).toEqual(at(1));
		const page = told({ boil: 0.5 }, 1.3);
		expect(page[100]).toBe(0.5);
		expect(Array.from(page.subarray(101, 103))).toEqual(at(0.5).map(f));
		// The hatching's share, told only while something boils.
		expect(page[103]).toBe(SKETCHBOOK_DEFAULTS.boilHatching);
		expect(told({ boil: 0.5, boilHatching: 0 }, 1.3)[103]).toBe(0);
		expect(told({ boilHatching: 1 }, 1.3)[103]).toBe(0);
	});

	it("waits for a boiling page's next step, and for nothing while none boils", () => {
		expect(sketchbookBoilWait(SKETCHBOOK_DEFAULTS, 0.3)).toBeNull();
		const boiling = { ...SKETCHBOOK_DEFAULTS, boil: 0.2, boilRate: 8 };
		expect(sketchbookBoilWait(boiling, 0)).toBeCloseTo(125, 6);
		expect(sketchbookBoilWait(boiling, 0.1)).toBeCloseTo(25, 6);
		expect(sketchbookBoilWait(boiling, 0.126)).toBeCloseTo(124, 6);
		expect(sketchbookBoilWait({ ...boiling, boilRate: 24 }, 0)).toBeCloseTo(1000 / 24, 6);
		// Never a wait of less than nothing, nor more than a step.
		for (let t = 0; t < 3; t += 0.0137) {
			const wait = sketchbookBoilWait(boiling, t) as number;
			expect(wait).toBeGreaterThanOrEqual(0);
			expect(wait).toBeLessThanOrEqual(125.0001);
		}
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

const said = (name: string, lines: string[]) => {
	if (CAPTURES) writeFileSync(path.join(CAPTURES, `${name}.txt`), lines.join("\n"));
};

type Rect = { x0: number; y0: number; x1: number; y1: number };

const cameraAt = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 5000,
	fovY: FOV_Y,
});

/** Where a point of the place is on the screen, in pixels. */
function pixelOf(p: number[], camera: Camera): number[] {
	const m = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, camera.near, camera.far, true, true),
		lookAt(camera.eye, camera.at),
	);
	const clip = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
	return [(clip[0] / clip[2] / 2 + 0.5) * WIDTH, (0.5 - clip[1] / clip[2] / 2) * HEIGHT];
}

/** A square about a point of the place, so many pixels each way. */
function about(p: number[], camera: Camera, by: number): Rect {
	const [x, y] = pixelOf(p, camera).map(Math.round);
	return { x0: x - by, x1: x + by, y0: y - by, y1: y + by };
}

/** The rectangle an upright box's corners project into. */
function onScreen(box: { size: number[]; at: number[] }, camera: Camera): Rect {
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const [x, y] = pixelOf(
					[sx, sy, sz].map((s, a) => box.at[a] + (s * box.size[a]) / 2),
					camera,
				);
				xs.push(x);
				ys.push(y);
			}
	return {
		x0: Math.ceil(Math.min(...xs)),
		x1: Math.floor(Math.max(...xs)),
		y0: Math.ceil(Math.min(...ys)),
		y1: Math.floor(Math.max(...ys)),
	};
}

/** A rectangle grown by so many pixels on every side (drawn in, by less than none), held to the screen. */
function grown(r: Rect, by: number): Rect {
	return {
		x0: Math.max(0, r.x0 - by),
		x1: Math.min(WIDTH, r.x1 + by),
		y0: Math.max(0, r.y0 - by),
		y1: Math.min(HEIGHT, r.y1 + by),
	};
}

const luma = (p: Uint8Array, i: number) =>
	(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;

/** A rectangle's mean luminance, from 0 to 1. */
function luminance(rgba: Uint8Array, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			sum += luma(rgba, (y * WIDTH + x) * 4);
			n++;
		}
	return sum / Math.max(1, n);
}

/** The mean move in luminance between two frames over a rectangle, from 0 to 1. */
function apart(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			sum += Math.abs(luma(a, (y * WIDTH + x) * 4) - luma(b, (y * WIDTH + x) * 4));
			n++;
		}
	return sum / Math.max(1, n);
}

/** Bytes that differ between two frames. */
function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** A part made here: three axes with its size in them, its middle, and its colour (red, green, blue and alpha from the least byte). */
interface Made {
	axes: number[];
	at: number[];
	colour: number;
}

const upright = (size: number[], at: number[], colour: number): Made => ({
	axes: [size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]],
	at,
	colour,
});

/** A place of blocks made here, lit as the example is. */
function placeOf(blocks: Made[]): { scene: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((i, k) => [i, k]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach((block, k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = block.colour >>> 0;
		words[13] = 7001 + k;
		words[14] = plastic;
		part.set(block.axes, 0);
		part.set(block.at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		scene: {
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
	};
}

/**
 * Light and paint at odds. A screen stands between the sun and a pale
 * block, which is wholly in its shadow; a block painted nearly black stands
 * clear of it in full sun, on a pale floor. Seen from the shadow's side and
 * above, so both blocks' tops are in view. Where everything lies is worked
 * out from the sun's own direction.
 */
function lightAndPaint() {
	const { lighting } = placeOf([]);
	const sun = lighting.sun.map((v) => v / Math.hypot(...lighting.sun));
	const level = Math.hypot(sun[0], sun[2]);
	// Toward the sun along the ground, and square to that.
	const toward = [sun[0] / level, 0, sun[2] / level];
	const beside = [toward[2], 0, -toward[0]];
	const rise = sun[1] / level;
	const on = (along: number, across: number, up: number) => [
		toward[0] * along + beside[0] * across,
		up,
		toward[2] * along + beside[2] * across,
	];
	const high = 4 + 12 * rise + 6;
	const pale: Made = upright([6, 4, 6], on(0, 0, 2), 0xffe8e8e8);
	const dark: Made = upright([6, 4, 6], on(0, 16, 2), 0xff0c0808);
	const screen: Made = {
		axes: [...beside.map((v) => v * 18), 0, high, 0, ...toward.map((v) => v * 1)],
		at: on(8, 0, high / 2),
		colour: 0xffa0a8a0,
	};
	const made = placeOf([upright([600, 2, 600], [0, -1, 0], 0xffd0d8d0), pale, dark, screen]);
	const camera = cameraAt(on(-26, 8, 18), on(0, 8, 2));
	return {
		...made,
		rise,
		camera,
		// The two blocks' tops; the floor in the screen's shadow beside the
		// pale block; and the floor in the sun, out past the dark one.
		paleTop: about(on(0, 0, 4), camera, 10),
		darkTop: about(on(0, 16, 4), camera, 10),
		floorShaded: about(on(-1, -6, 0), camera, 10),
		floorSunlit: about(on(2, 24, 0), camera, 10),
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
	ignoreSelection: false,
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

type Inner = {
	building: Set<string>;
	sketch: unknown;
	sketchClock: () => number;
	sketchTimer: unknown;
};

/** A frame's luminance a pixel, from 0 to 1. */
function luminances(rgba: Uint8Array): Float32Array {
	const out = new Float32Array(rgba.length / 4);
	for (let i = 0; i < out.length; i++) out[i] = luma(rgba, i * 4);
	return out;
}

/**
 * How far a run of frames is from itself moved, in thousandths of the
 * display's range: sketchbookintegration.test.ts's measure. Nothing where
 * the picture only slid `shift` pixels to the left; what is left is what
 * changed as it slid.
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

/** How far the plates' faces are from the sliding camera, and how far it slides a frame for four pixels. */
const PLATES_AWAY = 20;
const SLIDE = (4 * PLATES_AWAY * Math.tan(FOV_Y / 2)) / (HEIGHT / 2);

/** A wall square to the camera, and thin plates on it of several sizes and colours: one depth, near enough. */
function plates() {
	const blocks = [upright([400, 200, 1], [0, 5, -PLATES_AWAY - 0.6], 0xffb0b8b0)];
	const colours = [0xff2020d0, 0xff0c0808, 0xff20a0e0, 0xffd04020, 0xff40a040, 0xff303030];
	for (let k = 0; k < 40; k++)
		blocks.push(
			upright(
				[1.5 + ((k * 7) % 5) * 0.8, 1.2 + ((k * 3) % 4) * 0.9, 0.1],
				[-38 + (k % 10) * 7.6 + ((k * 5) % 3), -4 + Math.floor(k / 10) * 5.2, -PLATES_AWAY - 0.05],
				colours[k % colours.length],
			),
		);
	return placeOf(blocks);
}

describe.skipIf(!found)("SketchbookEffect's light, depth and boil on Dawn", () => {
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

	/** A view of a place at Level 21 from a camera, and ways to draw it and read the frame back. */
	async function viewOf(scene: PlaceScene, camera: Camera) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as Inner;
		const read = () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		const frame = async (from = camera) => {
			view.draw(from);
			await view.settled();
		};
		return {
			view,
			inner,
			features,
			frame,
			read,
			/** The frame once nothing is left building and its maps have settled. */
			async drawn(lighting: LightingParams, from = camera): Promise<Uint8Array> {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(from);
				await view.pipelinesReady();
				for (let i = 0; i < 60; i++) await frame(from);
				return read();
			},
			/** A few frames more, as they are: after a change that builds nothing. */
			async again(): Promise<Uint8Array> {
				for (let i = 0; i < 4; i++) await frame();
				return read();
			},
			async done() {
				expect(view.gpuErrors()).toEqual([]);
				view.destroy();
				await view.gone();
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

	it("hatches by light what is in shade whatever its paint, and by tone what is painted dark", async () => {
		const from = lightAndPaint();
		// The sun neither overhead nor on the horizon: the place is laid out by it.
		expect(from.rise).toBeGreaterThan(0.3);
		expect(from.rise).toBeLessThan(4);
		const v = await viewOf(from.scene, from.camera);
		const draw = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(litFor(withEffect(from.lighting, effect), v.features, true, true));
		const tone = await draw({});
		const toneBare = await draw({ hatchStyle: "None" });
		const light = await draw({ hatchBy: "Light" });
		const lightBare = await draw({ hatchBy: "Light", hatchStyle: "None" });
		await v.done();
		savePng("hatchby-tone", tone);
		savePng("hatchby-light", light);
		savePng("hatchby-none", toneBare);

		// How much of a place is hatching: the page against the same page with none drawn.
		const places = ["paleTop", "darkTop", "floorShaded", "floorSunlit"] as const;
		const byTone = Object.fromEntries(places.map((p) => [p, apart(tone, toneBare, from[p])]));
		const byLight = Object.fromEntries(places.map((p) => [p, apart(light, lightBare, from[p])]));
		const lines = [
			"hatching's share of the luminance, by tone and by light:",
			`the pale block's top, in the screen's shadow: ${byTone.paleTop.toFixed(4)}, ${byLight.paleTop.toFixed(4)}`,
			`the dark block's top, in full sun: ${byTone.darkTop.toFixed(4)}, ${byLight.darkTop.toFixed(4)}`,
			`the pale floor in the screen's shadow: ${byTone.floorShaded.toFixed(4)}, ${byLight.floorShaded.toFixed(4)}`,
			`the pale floor in the sun: ${byTone.floorSunlit.toFixed(4)}, ${byLight.floorSunlit.toFixed(4)}`,
			`luminance of the page with no hatching: pale top ${luminance(toneBare, from.paleTop).toFixed(3)}, dark top ${luminance(toneBare, from.darkTop).toFixed(3)}`,
		];
		said("hatchby", lines);
		const all = lines.join("\n");
		// With no hatching drawn the two are the same page: the light is the hatching's alone.
		expect(differing(toneBare, lightBare), all).toBe(0);
		// By tone: dark paint is hatched in full sun, and pale paint in shadow is not.
		expect(byTone.darkTop, all).toBeGreaterThan(0.015);
		expect(byTone.paleTop, all).toBeLessThan(0.004);
		// By light, the reverse: and the floor with them, pale in both.
		expect(byLight.paleTop, all).toBeGreaterThan(0.03);
		expect(byLight.darkTop, all).toBeLessThan(0.004);
		expect(byLight.floorShaded, all).toBeGreaterThan(0.03);
		expect(byLight.floorSunlit, all).toBeLessThan(0.004);
	}, 240_000);

	it("lightens what is far with aerial perspective: its lines, its wash and its hatching, and leaves the near", async () => {
		// Two dark blocks that look one size: one near, one twenty-five times as far and as large.
		const NEAR = { size: [4, 8, 4], at: [-7, 4, -20] };
		const FAR = { size: [100, 200, 100], at: [175, 100, -500] };
		const camera = cameraAt([0, 6, 0], [0, 6, -100]);
		const from = placeOf([
			upright([6000, 2, 6000], [0, -1, 0], 0xffd0d8d0),
			upright(NEAR.size, NEAR.at, 0xff503028),
			upright(FAR.size, FAR.at, 0xff503028),
		]);
		const v = await viewOf(from.scene, camera);
		const draw = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(litFor(withEffect(from.lighting, effect), v.features, true, true));
		const pages = new Map<
			string,
			{ all: Uint8Array; unlined: Uint8Array; unhatched: Uint8Array }
		>();
		for (const aerialPerspective of [0, 0.5, 1]) {
			pages.set(String(aerialPerspective), {
				all: await draw({ aerialPerspective }),
				unlined: await draw({ aerialPerspective, outlinesTransparency: 1 }),
				unhatched: await draw({ aerialPerspective, shadingTransparency: 1 }),
			});
			savePng(`aerial-${aerialPerspective * 100}`, pages.get(String(aerialPerspective))!.all);
		}
		await v.done();
		const [near, far] = [onScreen(NEAR, camera), onScreen(FAR, camera)];
		const measured = (rect: Rect) =>
			[0, 0.5, 1].map((amount) => {
				const p = pages.get(String(amount))!;
				const within = grown(rect, -Math.round((rect.x1 - rect.x0) * 0.25));
				return {
					// The lines: what they darken, over the block and a little round it.
					lines: apart(p.all, p.unlined, grown(rect, 6)),
					hatching: apart(p.all, p.unhatched, within),
					wash: luminance(p.unhatched, within),
				};
			});
		const [n, fr] = [measured(near), measured(far)];
		const lines = [0, 1, 2].map(
			(k) =>
				`AerialPerspective ${[0, 0.5, 1][k]}: lines near ${n[k].lines.toFixed(4)} far ${fr[k].lines.toFixed(4)}; hatching near ${n[k].hatching.toFixed(4)} far ${fr[k].hatching.toFixed(4)}; wash's luminance near ${n[k].wash.toFixed(3)} far ${fr[k].wash.toFixed(3)}`,
		);
		said("aerial", lines);
		const all = lines.join("\n");
		// With none, the far block's lines are no lighter than the near one's.
		expect(fr[0].lines, all).toBeGreaterThan(n[0].lines);
		// With it, far lines are lighter than near, and lighter the more of it.
		expect(fr[2].lines, all).toBeLessThan(n[2].lines * 0.8);
		expect(fr[2].lines, all).toBeLessThan(fr[1].lines * 0.8);
		expect(fr[1].lines, all).toBeLessThan(fr[0].lines * 0.85);
		// The far wash nearer the paper, and its hatching less.
		expect(fr[2].wash, all).toBeGreaterThan(fr[0].wash + 0.1);
		expect(fr[1].wash, all).toBeGreaterThan(fr[0].wash + 0.04);
		expect(fr[2].hatching, all).toBeLessThan(fr[0].hatching * 0.6);
		// The near block is hardly touched.
		expect(n[2].lines, all).toBeGreaterThan(n[0].lines * 0.85);
		expect(Math.abs(n[2].wash - n[0].wash), all).toBeLessThan(0.05);
		expect(n[2].hatching, all).toBeGreaterThan(n[0].hatching * 0.8);
	}, 240_000);

	it("boils in steps: the same page within a step, another the next, and the same again for the same time", async () => {
		const from = lightAndPaint();
		const v = await viewOf(from.scene, from.camera);
		let now = 10;
		v.inner.sketchClock = () => now;
		let asked = 0;
		const still = await v.drawn(litFor(withEffect(from.lighting), v.features, true, true));
		// At rest and not boiling: no frame is asked for, however many are drawn, and none is waited for.
		v.view.onRedraw = () => {
			asked++;
		};
		now = 400;
		const later = await v.again();
		expect(asked).toBe(0);
		expect(v.inner.sketchTimer).toBeUndefined();
		// Not boiling, the clock and the rate are nothing to the page.
		expect(differing(still, later)).toBe(0);
		v.view.setLighting(litFor(withEffect(from.lighting, { boilRate: 24 }), v.features, true, true));
		expect(differing(still, await v.again())).toBe(0);
		expect(asked).toBe(0);

		// Boiling, eight steps a second: 10 ms and 100 ms are one step, 130 ms the next.
		const boiling = litFor(withEffect(from.lighting, { boil: 0.6 }), v.features, true, true);
		now = 10;
		v.view.setLighting(boiling);
		const first = await v.again();
		now = 100;
		const within = await v.again();
		now = 130;
		const next = await v.again();
		now = 10;
		const back = await v.again();
		// The next step's frame is waited for, and asked for when it is due.
		expect(v.inner.sketchTimer).toBeDefined();
		const before = asked;
		await new Promise((done) => setTimeout(done, 260));
		expect(asked).toBe(before + 1);
		// And no more than that one: the page asks again only when it is drawn again.
		await new Promise((done) => setTimeout(done, 200));
		expect(asked).toBe(before + 1);

		// Boiling stopped: the page as it was before, and nothing waited for.
		v.view.setLighting(litFor(withEffect(from.lighting), v.features, true, true));
		const stopped = await v.again();
		expect(v.inner.sketchTimer).toBeUndefined();
		const after = asked;
		await new Promise((done) => setTimeout(done, 200));
		expect(asked).toBe(after);
		await v.done();
		savePng("boil-still", still);
		savePng("boil-step-0", first);
		savePng("boil-step-1", next);

		const whole = { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT };
		const lines = [
			`bytes differing: within a step ${differing(first, within)}; the next step ${differing(first, next)}; the same time again ${differing(first, back)}; boiling stopped against never boiled ${differing(still, stopped)}`,
			`mean move in luminance: the next step against this ${apart(first, next, whole).toFixed(4)}; boiling against still ${apart(first, still, whole).toFixed(4)}`,
		];
		said("boil", lines);
		const all = lines.join("\n");
		expect(differing(first, within), all).toBe(0);
		expect(differing(first, back), all).toBe(0);
		expect(differing(still, stopped), all).toBe(0);
		expect(differing(first, next), all).toBeGreaterThan(20_000);
		// A step is another drawing of the same picture, not another picture.
		expect(apart(first, next, whole), all).toBeGreaterThan(0.002);
		expect(apart(first, next, whole), all).toBeLessThan(0.05);
	}, 240_000);

	it("keeps a boil whole while the camera moves, where a still hand is steadied", async () => {
		const from = plates();
		const slide = (k: number) => cameraAt([k * SLIDE - 6, 5, 0], [k * SLIDE - 6, 5, -PLATES_AWAY]);
		const v = await viewOf(from.scene, slide(0));
		let now = 10;
		v.inner.sketchClock = () => now;
		// A flat coat with no hatching, so the lines are what there is to
		// change: the frame a move of six ends on.
		const moving = async (effect: Partial<SketchbookEffectSettings>) => {
			const lit = withEffect(from.lighting, {
				shadingStyle: "Flat",
				hatchStyle: "None",
				...effect,
			});
			await v.drawn(litFor(lit, v.features, true, true), slide(0));
			for (let k = 1; k <= 6; k++) await v.frame(slide(k));
			return v.read();
		};
		const stillOn = await moving({});
		const boilOn = await moving({ boil: 1 });
		now = 140;
		const boilNext = await moving({ boil: 1 });
		await v.done();
		const middle = { x0: 120, x1: WIDTH - 120, y0: 80, y1: HEIGHT - 80 };
		const lines = [
			`moving, the last frame: a boil's two steps apart by ${apart(boilOn, boilNext, middle).toFixed(4)}; boiling against still ${apart(boilOn, stillOn, middle).toFixed(4)}`,
		];
		said("boil-moving", lines);
		// Moving, the still hand's waver is steadied away; the boil's is there, and still steps.
		expect(apart(boilOn, boilNext, middle), lines.join("\n")).toBeGreaterThan(0.001);
		expect(apart(boilOn, stillOn, middle), lines.join("\n")).toBeGreaterThan(0.001);
	}, 240_000);

	it("lays a coloured pencil's strokes and a halftone's dots on the place: sliding past, they change little of their own", async () => {
		const path_ = Array.from({ length: 10 }, (_, k) =>
			cameraAt([k * SLIDE - 6, 5, 0], [k * SLIDE - 6, 5, -PLATES_AWAY]),
		);
		const slid = async (effect: Partial<SketchbookEffectSettings>, save?: string) => {
			const from = plates();
			const v = await viewOf(from.scene, path_[0]);
			await v.drawn(litFor(withEffect(from.lighting, effect), v.features, true, true), path_[0]);
			const frames: Float32Array[] = [];
			for (let k = 0; k < path_.length; k++) {
				await v.frame(path_[k]);
				const rgba = await v.read();
				if (save && (k === 4 || k === 5)) savePng(`${save}-${k}`, rgba);
				frames.push(luminances(rgba));
			}
			await v.done();
			return slidApart(frames, 4);
		};
		// Each beside a mark that was on the place from the first: a wash for
		// pencil's colour, a stipple for a halftone. The hatching by light on
		// a pale wall turned from the sun, so it is hatched all over, and over
		// a flat coat, so the marks are most of what there is to change.
		const marks = { hatchBy: "Light", shadingStyle: "Flat" } as const;
		const wash = await slid({});
		const pencil = await slid({ shadingStyle: "Pencil" }, "slide-pencil");
		const stipple = await slid({ ...marks, hatchStyle: "Stipple" });
		const halftone = await slid({ ...marks, hatchStyle: "Halftone" }, "slide-halftone");
		const bare = await slid({ ...marks, hatchStyle: "None" });
		const lines = [
			"what the page changes of its own sliding four pixels a frame, in thousandths of the display's range:",
			`Wash ${wash.toFixed(2)}, Pencil ${pencil.toFixed(2)}`,
			`a flat coat with no hatching ${bare.toFixed(2)}, with Stipple ${stipple.toFixed(2)}, with Halftone ${halftone.toFixed(2)}`,
		];
		said("slide", lines);
		const all = lines.join("\n");
		// On the screen, the same slide measured 43.9 for pencil beside a
		// wash's 11.4, and 56.6 for a halftone hatched by tone beside a
		// stipple's 2.8 (19 Dec 2026, before either lay on the place). What
		// is left of pencil's is the paper's tooth its strokes skip over, let
		// down while moving and not out; a halftone's dots are pressed on
		// whole, and leave nothing.
		expect(pencil, all).toBeLessThan(wash * 2);
		expect(halftone, all).toBeLessThan(stipple);
		expect(halftone, all).toBeLessThan(bare + 1);
	}, 480_000);
});
