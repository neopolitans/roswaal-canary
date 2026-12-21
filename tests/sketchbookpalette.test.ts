/**
 * SketchbookEffect's palettes and a comic page's own ways (sketchbook.ts):
 * Palette and Duotone's two colours, the shading's Screentone, the lines'
 * GPen, SpotBlacks and FocusLines. As settings: set, read, and told to the
 * shaders, the defaults telling them nothing. Then on Dawn, over a frame
 * made here (a floor, a dark block and a light one, each pixel's colour and
 * depth worked out by following its ray): what each does to the page, said
 * by luminance. Without an adapter the drawing is skipped.
 */

import { describe, expect, it } from "vitest";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
} from "../src/core/rbx/attributes.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { newRoswaalObject, settingWrite } from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
	roswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_FOCUS_MIDDLE,
	SKETCHBOOK_LINE_STYLES,
	SKETCHBOOK_PALETTE_COLOURS,
	SKETCHBOOK_PALETTES,
	SKETCHBOOK_PAPERS,
	SKETCHBOOK_SHADING_STYLES,
	type SketchbookFrame,
	SketchbookPasses,
	type SketchbookSettings,
	sketchbookFocus,
	sketchbookPalette,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	readPostEffects,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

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
const listed = (name: string) => setting(name) as Extract<RoswaalSetting, { kind: "enum" }>;

const WIDTH = 960;
const HEIGHT = 540;
const FOV_Y = (70 * Math.PI) / 180;
const NEAR = 0.5;
const FAR = 5000;
const EYE = [0, 6, 0];
const SUN = [0.45, 0.78, 0.43].map((v) => v / Math.hypot(0.45, 0.78, 0.43));
const VP = multiply(
	perspective(FOV_Y, WIDTH / HEIGHT, NEAR, FAR, true, true),
	lookAt(EYE, [EYE[0], EYE[1], EYE[2] - 1]),
);
const ABOUT: SketchbookFrame = {
	viewProjection: VP,
	eye: EYE,
	sun: SUN,
	width: WIDTH,
	height: HEIGHT,
};
const told = (beside: Partial<SketchbookSettings> = {}, frame = ABOUT) =>
	sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...beside }, frame);
const f = Math.fround;
const bytes = (c: readonly number[]) => c[0] + c[1] * 256 + c[2] * 65536;
const luminanceOf = (c: readonly number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

describe("SketchbookEffect's palette and comic settings", () => {
	it("lists the palettes, the first the page's own colours, and the two new styles last in their lists", () => {
		expect(SKETCHBOOK_PALETTES).toEqual([
			"Natural",
			"Sepia",
			"Cyanotype",
			"Duotone",
			"Monochrome",
			"Sanguine",
			"Risograph",
			"Pastel",
			"Moonlight",
			"Vintage",
		]);
		expect(listed("Palette")).toMatchObject({
			kind: "enum",
			items: [...SKETCHBOOK_PALETTES],
			default: "Natural",
		});
		expect(SKETCHBOOK_DEFAULTS.palette).toBe("Natural");
		// After every style a place may already keep, so none of theirs changes its place.
		expect(SKETCHBOOK_SHADING_STYLES.slice(-2)).toEqual(["Screentone", "Oil"]);
		expect(SKETCHBOOK_SHADING_STYLES.indexOf("Pastel")).toBe(6);
		expect(SKETCHBOOK_LINE_STYLES.at(-1)).toBe("GPen");
		expect(SKETCHBOOK_LINE_STYLES.indexOf("Technical")).toBe(4);
		expect(listed("ShadingStyle").items).toEqual([...SKETCHBOOK_SHADING_STYLES]);
		expect(listed("LineStyle").items).toEqual([...SKETCHBOOK_LINE_STYLES]);
	});

	it("has Duotone's two colours, and SpotBlacks and FocusLines from 0 to 1 and 0 unless set", () => {
		expect(setting("DuotoneDark")).toMatchObject({ kind: "color", default: [38, 34, 84] });
		expect(setting("DuotoneLight")).toMatchObject({ kind: "color", default: [250, 226, 196] });
		for (const [name, key] of [
			["SpotBlacks", "spotBlacks"],
			["FocusLines", "focusLines"],
		] as const) {
			expect(setting(name)).toMatchObject({ kind: "number", default: 0, min: 0, max: 1 });
			expect(SKETCHBOOK_DEFAULTS[key]).toBe(0);
			expect(read()[key]).toBe(0);
			expect(read({ [name]: double(0.35) })[key]).toBe(0.35);
			expect(read({ [name]: double(4) })[key]).toBe(1);
			expect(read({ [name]: double(-2) })[key]).toBe(0);
			expect(read({ [name]: text("some") })[key]).toBe(0);
			expect(settingWrite(setting(name), 0.5)).toEqual({ name, set: "number", value: 0.5 });
		}
	});

	it("reads each palette and each new style from a place, and anything else as the first", () => {
		for (const item of SKETCHBOOK_PALETTES) {
			expect(roswaalValue(listed("Palette"), item)).toBe(item);
			expect(read({ Palette: text(item) }).palette).toBe(item);
			expect(settingWrite(setting("Palette"), item)).toEqual({
				name: "Palette",
				set: "string",
				value: item,
			});
		}
		for (const other of ["Lithograph", "sepia", "", 2, true, null, undefined])
			expect(roswaalValue(listed("Palette"), other)).toBe("Natural");
		expect(read({ Palette: double(2) }).palette).toBe("Natural");
		// One made before there were such settings.
		expect(read()).toMatchObject({ palette: "Natural", spotBlacks: 0, focusLines: 0 });
		expect(read({ ShadingStyle: text("Screentone") }).shadingStyle).toBe("Screentone");
		expect(read({ LineStyle: text("GPen") }).lineStyle).toBe("GPen");
		expect(read({ LineStyle: text("Gpen") }).lineStyle).toBe("Ink");
	});

	it("reads Duotone's colours from 0 to 1, and the defaults as the page's own have them", () => {
		const effect = read();
		effect.duotoneDark.forEach((c, k) => expect(c).toBeCloseTo([38, 34, 84][k] / 255, 6));
		effect.duotoneLight.forEach((c, k) => expect(c).toBeCloseTo([250, 226, 196][k] / 255, 6));
		expect(SKETCHBOOK_DEFAULTS.duotoneDark).toEqual([...effect.duotoneDark]);
		expect(SKETCHBOOK_DEFAULTS.duotoneLight).toEqual([...effect.duotoneLight]);
	});

	it("writes all five when one is made, each at its default", () => {
		const made = newRoswaalObject("SketchbookEffect", "Lighting");
		if (typeof made === "string") throw new Error(made);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		const written = Object.fromEntries(entries.map((e) => [e.name, attributeEdit(e)?.value]));
		expect(written.Palette).toBe("Natural");
		expect(written.SpotBlacks).toBe(0);
		expect(written.FocusLines).toBe(0);
		expect(written.DuotoneDark).toBeDefined();
		expect(written.DuotoneLight).toBeDefined();
	});

	it("reaches the page's settings as it is set", () => {
		const s = sketchbookSettings({
			...read(),
			palette: "Duotone",
			duotoneDark: [0.1, 0.2, 0.3],
			duotoneLight: [0.9, 0.8, 0.7],
			spotBlacks: 0.4,
			focusLines: 0.7,
			shadingStyle: "Screentone",
			lineStyle: "GPen",
		});
		expect(s).toMatchObject({
			palette: "Duotone",
			duotoneDark: [0.1, 0.2, 0.3],
			duotoneLight: [0.9, 0.8, 0.7],
			spotBlacks: 0.4,
			focusLines: 0.7,
			shadingStyle: "Screentone",
			lineStyle: "GPen",
		});
	});
});

describe("SketchbookEffect's palette and comic settings, as the shaders are told them", () => {
	it("tells them nothing at the defaults, and nothing before it differently", () => {
		const page = told();
		expect(page.length).toBe(SKETCHBOOK_FLOATS);
		expect(Array.from(page.subarray(88, 96))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
		// Duotone's colours are no part of a page in another palette.
		expect(Array.from(told({ duotoneDark: [1, 0, 0], duotoneLight: [0, 1, 0] }))).toEqual(
			Array.from(page),
		);
		// A palette, the fills and the focus lines change their own eight numbers alone.
		const all = told({ palette: "Sepia", spotBlacks: 0.5, focusLines: 0.5 });
		expect(Array.from(all.subarray(0, 88))).toEqual(Array.from(page.subarray(0, 88)));
		expect(Array.from(sketchbookUniforms(sketchbookSettings(read()), ABOUT))).toEqual(
			Array.from(page),
		);
	});

	it("tells a palette by its place and its two colours, three bytes to a number", () => {
		expect(sketchbookPalette(SKETCHBOOK_DEFAULTS)).toBeNull();
		for (const palette of ["Sepia", "Cyanotype", "Monochrome"] as const) {
			const page = told({ palette });
			const { dark, light } = SKETCHBOOK_PALETTE_COLOURS[palette];
			expect(page[88]).toBe(SKETCHBOOK_PALETTES.indexOf(palette));
			expect(page[89]).toBe(bytes(dark));
			expect(page[90]).toBe(bytes(light));
			// Every colour is whole bytes, and a single float holds three of them.
			for (const part of [...dark, ...light]) expect(Number.isInteger(part)).toBe(true);
			expect(f(bytes(light))).toBe(bytes(light));
		}
		expect(f(bytes([255, 255, 255]))).toBe(16777215);
		const two = told({ palette: "Duotone", duotoneDark: [0.2, 0, 1], duotoneLight: [1, 2, -1] });
		expect(two[88]).toBe(3);
		expect(two[89]).toBe(bytes([51, 0, 255]));
		// Held to the range a colour has.
		expect(two[90]).toBe(bytes([255, 255, 0]));
		// A palette that is none of them, as a test's may be: the page's own.
		expect(Array.from(told({ palette: "Neon" as never }).subarray(88, 91))).toEqual([0, 0, 0]);
	});

	it("tells a palette what it reads as bare paper: the paper as set, and a blueprint the type's own", () => {
		const set = luminanceOf(SKETCHBOOK_DEFAULTS.paperColor);
		expect(told({ palette: "Sepia" })[95]).toBeCloseTo(set, 6);
		// A darker type of paper is a darker sheet in a palette's colours.
		expect(told({ palette: "Monochrome", paperType: "Toned" })[95]).toBeCloseTo(set, 6);
		const toned = SKETCHBOOK_DEFAULTS.paperColor.map((c, k) => c * SKETCHBOOK_PAPERS.Toned.tint[k]);
		expect(told({ palette: "Cyanotype", paperType: "Toned" })[95]).toBeCloseTo(
			luminanceOf(toned),
			6,
		);
		// Never nothing, which the page divides by.
		expect(told({ palette: "Sepia", paperColor: [0, 0, 0] })[95]).toBe(f(0.05));
	});

	it("tells the fills and the focus lines, each within its range, and where the lines run to", () => {
		expect(told({ spotBlacks: 0.4 })[91]).toBe(f(0.4));
		expect(told({ spotBlacks: 3 })[91]).toBe(1);
		expect(told({ spotBlacks: -1 })[91]).toBe(0);
		const middle = told({ focusLines: 0.6 });
		expect(middle[92]).toBe(f(0.6));
		// The middle of the screen, exactly: 2047 of 4094 steps each way.
		expect(middle[93]).toBe(2047 * 4096 + 2047);
		expect(middle[94]).toBe(f(SKETCHBOOK_FOCUS_MIDDLE.radius));
		const aside = told({ focusLines: 1 }, { ...ABOUT, focus: { x: 0.25, y: 1, radius: 0.4 } });
		expect(aside[93]).toBe(Math.round(0.375 * 4094) * 4096 + Math.round(0.75 * 4094));
		expect(aside[94]).toBe(f(0.4));
		// Half a screen past the screen at most.
		const far = told({ focusLines: 1 }, { ...ABOUT, focus: { x: 9, y: -9, radius: 0.4 } });
		expect(far[93]).toBe(4094 * 4096);
		// With no lines, nothing of where they would run to.
		const none = told({}, { ...ABOUT, focus: { x: 0.25, y: 1, radius: 0.4 } });
		expect(Array.from(none.subarray(92, 95))).toEqual([0, 0, 0]);
	});
});

describe("where focus lines run to for a selection", () => {
	const row = (at: number[], side: number, alpha = 255) => {
		const out = new Float32Array(SCENE_STRIDE);
		out.set([side, 0, 0, 0, side, 0, 0, 0, side, ...at]);
		new Uint32Array(out.buffer)[12] = (0xffffff | (alpha << 24)) >>> 0;
		return out;
	};

	it("is the middle of its boxes on the screen, and round it as far as they reach", () => {
		const ahead = sketchbookFocus(row([0, 6, -20], 4), VP, WIDTH, HEIGHT)!;
		expect(ahead.x).toBeCloseTo(0.5, 2);
		expect(ahead.y).toBeCloseTo(0.5, 1);
		// Left of the middle and below it for a box to the left on the floor.
		const aside = sketchbookFocus(row([-10, 1, -20], 2), VP, WIDTH, HEIGHT)!;
		expect(aside.x).toBeLessThan(0.4);
		expect(aside.y).toBeGreaterThan(0.55);
		// A larger box leaves more clear; never under a third nor over the whole half height.
		const large = sketchbookFocus(row([0, 6, -20], 12), VP, WIDTH, HEIGHT)!;
		expect(large.radius).toBeGreaterThan(ahead.radius);
		expect(sketchbookFocus(row([0, 6, -900], 1), VP, WIDTH, HEIGHT)!.radius).toBeCloseTo(1 / 3, 6);
		expect(sketchbookFocus(row([0, 6, -6], 40), VP, WIDTH, HEIGHT)!.radius).toBe(1);
		// Two boxes: between them.
		const both = new Float32Array(SCENE_STRIDE * 2);
		both.set(row([-10, 6, -20], 2), 0);
		both.set(row([10, 6, -20], 2), SCENE_STRIDE);
		expect(sketchbookFocus(both, VP, WIDTH, HEIGHT)!.x).toBeCloseTo(0.5, 2);
	});

	it("is nothing with nothing picked: no boxes, the pointer's alone, or all behind the camera", () => {
		expect(sketchbookFocus(null, VP, WIDTH, HEIGHT)).toBeNull();
		expect(sketchbookFocus(new Float32Array(0), VP, WIDTH, HEIGHT)).toBeNull();
		expect(sketchbookFocus(row([0, 6, -20], 4, 120), VP, WIDTH, HEIGHT)).toBeNull();
		expect(sketchbookFocus(row([0, 6, 50], 4), VP, WIDTH, HEIGHT)).toBeNull();
	});
});

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn(): Promise<GPUDevice | null> {
	try {
		const { create, globals } = await import("webgpu");
		Object.assign(globalThis, globals);
		const gpu = await dawnGpu(create, held);
		const adapter = await gpu.requestAdapter();
		if (!adapter) return null;
		const device = await adapter.requestDevice();
		held.push(adapter, device);
		return device;
	} catch {
		return null;
	}
}
const device = await dawn();

/** An upright block: its middle, half its size, and its colour from 0 to 255. */
interface Block {
	at: number[];
	half: number[];
	colour: number[];
}
const FLOOR = 0;
const DARK = 1;
const LIGHT = 2;
const SCENE: Block[] = [
	{ at: [0, -1, 0], half: [400, 1, 400], colour: [150, 160, 150] },
	{ at: [-9, 4, -18], half: [3, 4, 3], colour: [30, 28, 36] },
	{ at: [9, 3, -18], half: [3, 3, 3], colour: [232, 222, 202] },
];

/** The frame: each pixel's colour, its depth (reversed, 0 the sky), and which block it shows (-1 the sky). */
function frame(): { colour: Uint8Array; depth: Float32Array; shown: Int8Array } {
	const colour = new Uint8Array(WIDTH * HEIGHT * 4);
	const depth = new Float32Array(WIDTH * HEIGHT);
	const shown = new Int8Array(WIDTH * HEIGHT).fill(-1);
	const scale = Math.tan(FOV_Y / 2);
	for (let y = 0; y < HEIGHT; y++)
		for (let x = 0; x < WIDTH; x++) {
			const ray = [
				(((x + 0.5) / WIDTH) * 2 - 1) * (WIDTH / HEIGHT) * scale,
				(1 - ((y + 0.5) / HEIGHT) * 2) * scale,
				-1,
			];
			let nearest = Number.POSITIVE_INFINITY;
			let hit = -1;
			let facing = 0;
			SCENE.forEach((b, k) => {
				let enter = Number.NEGATIVE_INFINITY;
				let leave = Number.POSITIVE_INFINITY;
				let face = 0;
				for (let a = 0; a < 3; a++) {
					const t0 = (b.at[a] - b.half[a] - EYE[a]) / ray[a];
					const t1 = (b.at[a] + b.half[a] - EYE[a]) / ray[a];
					if (Math.min(t0, t1) > enter) {
						enter = Math.min(t0, t1);
						face = a;
					}
					leave = Math.min(leave, Math.max(t0, t1));
				}
				if (enter > leave || enter <= 0 || enter >= nearest) return;
				nearest = enter;
				hit = k;
				facing = Math.max(0, (ray[face] > 0 ? -1 : 1) * SUN[face]);
			});
			const i = y * WIDTH + x;
			if (hit < 0) {
				colour.set([150, 190, 232, 255], i * 4);
				continue;
			}
			// The ray's z is -1, so how far along it is how far along the view.
			depth[i] = (NEAR * FAR) / (FAR - NEAR) / nearest - NEAR / (FAR - NEAR);
			shown[i] = hit;
			const lit = 0.72 + 0.28 * facing;
			colour.set([...SCENE[hit].colour.map((v) => Math.round(v * lit)), 255], i * 4);
		}
	return { colour, depth, shown };
}

/** The frame's depth as a depth texture: drawn, since a 32-bit depth cannot be written. */
function depthTexture(gpu: GPUDevice, depth: Float32Array): GPUTexture {
	const from = gpu.createTexture({ size: [WIDTH, HEIGHT], format: "r32float", usage: 0x04 | 0x02 });
	gpu.queue.writeTexture(
		{ texture: from },
		depth as Float32Array<ArrayBuffer>,
		{ bytesPerRow: WIDTH * 4 },
		[WIDTH, HEIGHT],
	);
	const to = gpu.createTexture({
		size: [WIDTH, HEIGHT],
		format: "depth32float",
		usage: 0x10 | 0x04,
	});
	const module = gpu.createShaderModule({
		code: /* wgsl */ `
@group(0) @binding(0) var depthFrom: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
	return textureLoad(depthFrom, vec2i(at.xy), 0).r;
}`,
	});
	const pipeline = gpu.createRenderPipeline({
		layout: gpu.createPipelineLayout({
			bindGroupLayouts: [
				gpu.createBindGroupLayout({
					entries: [{ binding: 0, visibility: 0x2, texture: { sampleType: "unfilterable-float" } }],
				}),
			],
		}),
		vertex: { module, entryPoint: "vs" },
		fragment: { module, entryPoint: "fs", targets: [] },
		depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "always" },
	});
	const encoder = gpu.createCommandEncoder();
	const pass = encoder.beginRenderPass({
		colorAttachments: [],
		depthStencilAttachment: {
			view: to.createView(),
			depthClearValue: 0,
			depthLoadOp: "clear",
			depthStoreOp: "store",
		},
	});
	pass.setPipeline(pipeline);
	pass.setBindGroup(
		0,
		gpu.createBindGroup({
			layout: pipeline.getBindGroupLayout(0),
			entries: [{ binding: 0, resource: from.createView() }],
		}),
	);
	pass.draw(3);
	pass.end();
	gpu.queue.submit([encoder.finish()]);
	held.push(from, to);
	return to;
}

async function pixels(gpu: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = gpu.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = gpu.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	gpu.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const got = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(got.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	return out;
}

const luma = (p: Uint8Array, i: number) =>
	(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;

/** A page's mean colour and luminance over the pixels a test keeps, each from 0 to 1. */
function mean(page: Uint8Array, keep: (x: number, y: number, i: number) => boolean) {
	const sum = [0, 0, 0, 0];
	let n = 0;
	for (let y = 0; y < HEIGHT; y++)
		for (let x = 0; x < WIDTH; x++) {
			const i = y * WIDTH + x;
			if (!keep(x, y, i)) continue;
			for (let c = 0; c < 3; c++) sum[c] += page[i * 4 + c] / 255;
			sum[3] += luma(page, i * 4);
			n++;
		}
	return { rgb: sum.slice(0, 3).map((v) => v / n), luminance: sum[3] / n, pixels: n };
}

/** Lines alone on bare, smooth paper, unwavering, in the ink's own colour, to the screen's edges. */
const LINES_ALONE: Partial<SketchbookSettings> = {
	hatching: 0,
	wash: 0,
	pigment: 0,
	bands: 0,
	lift: 0,
	paperTexture: 0,
	lineWobble: 0,
	lineTint: 0,
	colorEdges: 0,
	edgeFade: 0,
	colorTransparency: 1,
};

describe.skipIf(!device)("SketchbookEffect's palettes and comic page on Dawn", () => {
	const gpu = device as GPUDevice;
	const made = frame();
	let drawing: {
		passes: SketchbookPasses;
		from: { colour: GPUTextureView; depth: GPUTextureView };
		target: GPUTexture;
	} | null = null;

	/** A page for some settings beside the defaults. */
	async function page(
		beside: Partial<SketchbookSettings> = {},
		about: SketchbookFrame = ABOUT,
	): Promise<Uint8Array> {
		if (!drawing) {
			const colour = gpu.createTexture({
				size: [WIDTH, HEIGHT],
				format: "rgba8unorm",
				usage: 0x04 | 0x02,
			});
			gpu.queue.writeTexture(
				{ texture: colour },
				made.colour as Uint8Array<ArrayBuffer>,
				{ bytesPerRow: WIDTH * 4 },
				[WIDTH, HEIGHT],
			);
			const depth = depthTexture(gpu, made.depth);
			const target = gpu.createTexture({
				size: [WIDTH, HEIGHT],
				format: "rgba8unorm",
				usage: 0x10 | 0x01,
			});
			// A shader that does not compile is the test's failure, not a blank page.
			gpu.pushErrorScope("validation");
			const passes = new SketchbookPasses(gpu, "rgba8unorm");
			const wrong = await gpu.popErrorScope();
			if (wrong) throw new Error(wrong.message);
			held.push(colour, target, passes);
			drawing = {
				passes,
				from: { colour: colour.createView(), depth: depth.createView({ aspect: "depth-only" }) },
				target,
			};
		}
		const { passes, from, target } = drawing;
		gpu.pushErrorScope("validation");
		const encoder = gpu.createCommandEncoder();
		passes.draw(encoder, from, target.createView(), { ...SKETCHBOOK_DEFAULTS, ...beside }, about);
		gpu.queue.submit([encoder.finish()]);
		const wrong = await gpu.popErrorScope();
		if (wrong) throw new Error(wrong.message);
		return pixels(gpu, target);
	}

	const everywhere = () => true;
	/** A corner the edge fade leaves bare at its default. */
	const corner = (x: number, y: number) => x < 24 && y < 24;
	const on = (block: number, grown = 0) => {
		if (grown === 0) return (_x: number, _y: number, i: number) => made.shown[i] === block;
		// Within `grown` pixels of the block, each way.
		const near = new Uint8Array(WIDTH * HEIGHT);
		for (let y = 0; y < HEIGHT; y++)
			for (let x = 0; x < WIDTH; x++) {
				if (made.shown[y * WIDTH + x] !== block) continue;
				for (let j = -grown; j <= grown; j++)
					for (let k = -grown; k <= grown; k++) {
						const [u, v] = [x + k, y + j];
						if (u >= 0 && u < WIDTH && v >= 0 && v < HEIGHT) near[v * WIDTH + u] = 1;
					}
			}
		return (_x: number, _y: number, i: number) => near[i] === 1;
	};

	it("draws the same page whatever Duotone's colours are, in another palette", async () => {
		const plain = await page();
		const other = await page({ duotoneDark: [1, 0, 0], duotoneLight: [0, 1, 0] });
		expect(Buffer.compare(Buffer.from(plain), Buffer.from(other))).toBe(0);
		// And the same page twice: nothing in it is the frame's count or the clock's.
		expect(Buffer.compare(Buffer.from(plain), Buffer.from(await page()))).toBe(0);
	}, 120_000);

	it("draws each palette its own page", async () => {
		const pages = new Map<string, Uint8Array>();
		for (const palette of SKETCHBOOK_PALETTES) pages.set(palette, await page({ palette }));
		const names = [...SKETCHBOOK_PALETTES];
		const lines: string[] = [];
		for (let a = 0; a < names.length; a++)
			for (let b = a + 1; b < names.length; b++) {
				const [p, q] = [pages.get(names[a])!, pages.get(names[b])!];
				let apart = 0;
				for (let i = 0; i < p.length; i++) apart += Math.abs(p[i] - q[i]);
				const by = apart / p.length / 255;
				lines.push(`${names[a]} against ${names[b]}: ${by.toFixed(4)}`);
				expect(by, lines.join("\n")).toBeGreaterThan(0.01);
			}
	}, 120_000);

	it("draws Monochrome in greys on white paper, and Sepia in browns", async () => {
		const grey = await page({ palette: "Monochrome" });
		let off = 0;
		for (let i = 0; i < grey.length; i += 4)
			off = Math.max(off, Math.abs(grey[i] - grey[i + 1]), Math.abs(grey[i + 1] - grey[i + 2]));
		expect(off).toBeLessThanOrEqual(1);
		expect(mean(grey, corner).luminance).toBeGreaterThan(0.94);
		// Its lines are black: far darker than any the page's own ink draws.
		const inked = await page({ ...LINES_ALONE, palette: "Monochrome" });
		let darkest = 1;
		for (let i = 0; i < inked.length; i += 4) darkest = Math.min(darkest, luma(inked, i));
		expect(darkest).toBeLessThan(0.15);
		const brown = await page({ palette: "Sepia" });
		for (let i = 0; i < brown.length; i += 4) {
			expect(brown[i]).toBeGreaterThanOrEqual(brown[i + 1]);
			expect(brown[i + 1]).toBeGreaterThanOrEqual(brown[i + 2]);
		}
		const paper = mean(brown, corner).rgb;
		expect(paper[0] - paper[2]).toBeGreaterThan(0.1);
	}, 120_000);

	it("draws Duotone in its two colours and nothing off the line between them", async () => {
		const dark = [12 / 255, 74 / 255, 82 / 255];
		const light = [248 / 255, 240 / 255, 200 / 255];
		const two = await page({ palette: "Duotone", duotoneDark: dark, duotoneLight: light });
		const along = light.map((v, k) => v - dark[k]);
		const length = Math.hypot(...along);
		let furthest = 0;
		let [least, most] = [1, 0];
		for (let i = 0; i < two.length; i += 4) {
			const from = [0, 1, 2].map((k) => two[i + k] / 255 - dark[k]);
			const t = (from[0] * along[0] + from[1] * along[1] + from[2] * along[2]) / length ** 2;
			furthest = Math.max(furthest, Math.hypot(...from.map((v, k) => v - along[k] * t)));
			least = Math.min(least, t);
			most = Math.max(most, t);
		}
		expect(furthest).toBeLessThan(0.01);
		// From nearly the dark colour (the dark block, its lines) to nearly the light (the paper).
		expect(least).toBeGreaterThan(-0.01);
		expect(least).toBeLessThan(0.2);
		expect(most).toBeGreaterThan(0.93);
		expect(most).toBeLessThan(1.01);
		const paper = mean(two, corner).rgb;
		paper.forEach((v, k) => expect(Math.abs(v - light[k])).toBeLessThan(0.04));
	}, 120_000);

	it("draws Cyanotype's paper blue and its lines light on it", async () => {
		const print = await page({ palette: "Cyanotype" });
		const paper = mean(print, corner);
		expect(paper.rgb[2]).toBeGreaterThan(paper.rgb[0] * 3);
		expect(paper.rgb[2]).toBeGreaterThan(paper.rgb[1] * 1.5);
		expect(paper.luminance).toBeLessThan(0.3);
		// Lines alone, by a drafting pen: where the page's own are darker than its paper, a blueprint's are lighter.
		const lines = { ...LINES_ALONE, lineStyle: "Technical" as const };
		const own = await page(lines);
		const blue = await page({ ...lines, palette: "Cyanotype" });
		const none = await page({ ...lines, palette: "Cyanotype", lineWidth: 0 });
		// The pixels the page's own lines ink outright.
		const inked = (_x: number, _y: number, i: number) => luma(own, i * 4) < 0.35;
		const count = mean(own, inked).pixels;
		expect(count).toBeGreaterThan(1500);
		const lit = mean(blue, inked);
		expect(lit.luminance).toBeGreaterThan(0.8);
		expect(lit.luminance).toBeGreaterThan(mean(none, inked).luminance + 0.5);
		// And every pixel of it is blue paper or lighter: nothing is darker than the paper.
		const blank = mean(none, corner).luminance;
		let darker = 0;
		for (let i = 0; i < blue.length; i += 4) if (luma(blue, i) < blank - 0.02) darker++;
		expect(darker).toBe(0);
		// The colour is a faint wash of the same white: the light block's is lighter than bare paper, by a little.
		const washed = mean(print, on(LIGHT)).luminance;
		const dark = mean(print, on(DARK)).luminance;
		expect(dark).toBeGreaterThan(paper.luminance + 0.03);
		expect(dark).toBeLessThan(0.75);
		expect(washed).toBeLessThan(dark);
	}, 120_000);

	it("fills the darkest shade with ink, and nothing that is light", async () => {
		// No hatching or lines, a flat tone to each surface: what changes is the fill's.
		const plain = { hatching: 0, lineWidth: 0, edgeFade: 0, paperTexture: 0 };
		const none = await page(plain);
		const some = await page({ ...plain, spotBlacks: 0.6 });
		const all = await page({ ...plain, spotBlacks: 1 });
		const changed = (to: Uint8Array) => (_x: number, _y: number, i: number) =>
			Math.abs(luma(to, i * 4) - luma(none, i * 4)) > 0.01;
		const nearDark = on(DARK, 4);
		// Every pixel it changes is on the dark block or beside it, and is darker for it.
		let stray = 0;
		let lighter = 0;
		let filled = 0;
		for (let i = 0; i < WIDTH * HEIGHT; i++) {
			if (!changed(some)(0, 0, i)) continue;
			filled++;
			if (!nearDark(0, 0, i)) stray++;
			if (luma(some, i * 4) > luma(none, i * 4)) lighter++;
		}
		const block = mean(none, on(DARK)).pixels;
		expect(stray).toBe(0);
		expect(lighter).toBe(0);
		expect(filled).toBeGreaterThan(block * 0.9);
		// The block is ink; the light block, the floor and the sky are the bytes they were.
		expect(mean(some, on(DARK)).luminance).toBeLessThan(0.2);
		expect(mean(none, on(DARK)).luminance).toBeGreaterThan(mean(some, on(DARK)).luminance + 0.1);
		for (const kept of [LIGHT, -1]) {
			const where = on(kept);
			let moved = 0;
			for (let i = 0; i < WIDTH * HEIGHT; i++)
				if (where(0, 0, i) && !nearDark(0, 0, i))
					for (let c = 0; c < 4; c++) if (some[i * 4 + c] !== none[i * 4 + c]) moved++;
			expect(moved).toBe(0);
		}
		// To a hard edge: of what is filled, little is part filled.
		let part = 0;
		for (let i = 0; i < WIDTH * HEIGHT; i++) {
			const by = luma(none, i * 4) - luma(some, i * 4);
			if (by > 0.01 && luma(some, i * 4) > 0.3) part++;
		}
		expect(part).toBeLessThan(filled * 0.05);
		// All of it fills no less, and still nothing of the light block or the sky.
		expect(mean(all, changed(all)).pixels).toBeGreaterThanOrEqual(filled);
		expect(mean(all, on(LIGHT)).luminance).toBeGreaterThan(0.6);
		// None of it is the hatching's layer left out with it.
		const left = await page({ ...plain, spotBlacks: 0.6, shadingTransparency: 1 });
		expect(Buffer.compare(Buffer.from(left), Buffer.from(none))).toBe(0);
	}, 120_000);

	it("runs focus lines in from the edges and leaves what they run to clear", async () => {
		const none = await page();
		const count = (to: Uint8Array, keep: (x: number, y: number) => boolean) => {
			let n = 0;
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					if (!keep(x, y)) continue;
					const i = (y * WIDTH + x) * 4;
					if (to[i] !== none[i] || to[i + 1] !== none[i + 1] || to[i + 2] !== none[i + 2]) n++;
				}
			return n;
		};
		const within = (cx: number, cy: number, radius: number) => (x: number, y: number) =>
			Math.hypot(x + 0.5 - cx * WIDTH, y + 0.5 - cy * HEIGHT) < radius * (HEIGHT / 2);
		const middle = within(0.5, 0.5, SKETCHBOOK_FOCUS_MIDDLE.radius);
		const outside = (x: number, y: number) => !middle(x, y);
		const drawn: number[] = [];
		for (const focusLines of [0.3, 0.6, 1]) {
			const lined = await page({ focusLines });
			// Not a byte of the middle is touched.
			expect(count(lined, middle)).toBe(0);
			drawn.push(count(lined, outside));
		}
		// More of them with more asked for, and a good many at the most.
		expect(drawn[0]).toBeGreaterThan(2000);
		expect(drawn[1]).toBeGreaterThan(drawn[0] * 1.5);
		expect(drawn[2]).toBeGreaterThan(drawn[1] * 1.3);
		// In the ink, on the bare corners too, where nothing else is drawn.
		const full = await page({ focusLines: 1 });
		expect(mean(full, corner).luminance).toBeLessThan(mean(none, corner).luminance - 0.05);
		// Thin where they begin and heavier at the edges: more ink in the outer ring than the inner.
		const ring = (from: number, to: number) => (x: number, y: number) =>
			!within(0.5, 0.5, from)(x, y) && within(0.5, 0.5, to)(x, y);
		const share = (from: number, to: number) =>
			count(full, ring(from, to)) /
			count(
				full.map(() => 0),
				ring(from, to),
			);
		expect(share(0.55, 0.75)).toBeLessThan(share(0.8, 1));
		// Toward a selection: clear round it, and the middle no longer.
		const focus = { x: 0.25, y: 0.6, radius: 0.4 };
		const aside = await page({ focusLines: 1 }, { ...ABOUT, focus });
		expect(count(aside, within(focus.x, focus.y, focus.radius))).toBe(0);
		expect(count(aside, within(0.62, 0.4, 0.2))).toBeGreaterThan(200);
		// They stand still while the camera moves: the page with them and without changes the same.
		const moving = { ...ABOUT, moving: 1 };
		const still = await page({ focusLines: 1, lineWidth: 0, hatching: 0 });
		const moved = await page({ focusLines: 1, lineWidth: 0, hatching: 0 }, moving);
		const rim = (x: number, y: number) => !within(0.5, 0.5, 1.2)(x, y) && corner(x % 936, y % 516);
		let differs = 0;
		for (let y = 0; y < HEIGHT; y++)
			for (let x = 0; x < WIDTH; x++)
				if (rim(x, y) && luma(still, (y * WIDTH + x) * 4) !== luma(moved, (y * WIDTH + x) * 4))
					differs++;
		expect(differs).toBe(0);
	}, 120_000);

	it("lays tone sheets in the ink: no colour, a few fixed densities, each dot whole", async () => {
		const sheets = {
			shadingStyle: "Screentone" as const,
			hatching: 0,
			lineWidth: 0,
			edgeFade: 0,
			paperTexture: 0,
		};
		const toned = await page(sheets);
		const paper = SKETCHBOOK_DEFAULTS.paperColor;
		const ink = SKETCHBOOK_DEFAULTS.lineColor;
		// Every pixel is the paper, the ink, or between the two: none of the frame's colour.
		const along = ink.map((v, k) => v - paper[k]);
		const length = Math.hypot(...along);
		let furthest = 0;
		for (let i = 0; i < toned.length; i += 4) {
			const from = [0, 1, 2].map((k) => toned[i + k] / 255 - paper[k]);
			const t = (from[0] * along[0] + from[1] * along[1] + from[2] * along[2]) / length ** 2;
			furthest = Math.max(furthest, Math.hypot(...from.map((v, k) => v - along[k] * t)));
		}
		expect(furthest).toBeLessThan(0.03);
		// How much of a surface its sheet covers, from the paper's luminance to the ink's.
		const [white, black] = [paper, ink].map((c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
		const cover = (where: (x: number, y: number, i: number) => boolean) =>
			(white - mean(toned, where).luminance) / (white - black);
		// The sky and the light block's lit faces have no sheet; the floor a light
		// one; the dark block the darkest, most of it ink.
		expect(cover(on(-1))).toBeLessThan(0.03);
		const near = (_x: number, y: number, i: number) => made.shown[i] === FLOOR && y > 400;
		const floor = cover(near);
		expect(floor).toBeGreaterThan(0.05);
		expect(floor).toBeLessThan(0.3);
		const block = cover(on(DARK));
		expect(block).toBeGreaterThan(0.45);
		expect(block).toBeLessThan(0.72);
		// Dots, not a grey: much of the near floor is bare paper, and its
		// pixels are far from one tone, as the dark block's are.
		const spread = (where: (x: number, y: number, i: number) => boolean) => {
			const all: number[] = [];
			for (let y = 0; y < HEIGHT; y++)
				for (let x = 0; x < WIDTH; x++) {
					const i = y * WIDTH + x;
					if (where(x, y, i)) all.push((white - luma(toned, i * 4)) / (white - black));
				}
			const middle = all.reduce((a, b) => a + b, 0) / all.length;
			return {
				bare: all.filter((t) => t < 0.15).length / all.length,
				deviation: Math.sqrt(all.reduce((a, t) => a + (t - middle) ** 2, 0) / all.length),
			};
		};
		expect(spread(near).bare).toBeGreaterThan(0.45);
		expect(spread(near).deviation).toBeGreaterThan(0.12);
		expect(spread(on(DARK)).deviation).toBeGreaterThan(0.2);
		// On the place and not on the page: seen from a step to one side, the
		// sheet's dots have moved with the floor, as the frame under them would.
		// (The frame here is the same one, so only where the dots lie can differ.)
		const stepped = lookAt([EYE[0] + 0.37, EYE[1], EYE[2]], [EYE[0] + 0.37, EYE[1], EYE[2] - 1]);
		const from = {
			...ABOUT,
			eye: [EYE[0] + 0.37, EYE[1], EYE[2]],
			viewProjection: multiply(perspective(FOV_Y, WIDTH / HEIGHT, NEAR, FAR, true, true), stepped),
		};
		const aside = await page(sheets, from);
		let moved = 0;
		let floorPixels = 0;
		for (let y = 400; y < HEIGHT; y++)
			for (let x = 0; x < WIDTH; x++) {
				const i = y * WIDTH + x;
				if (made.shown[i] !== FLOOR) continue;
				floorPixels++;
				if (Math.abs(luma(toned, i * 4) - luma(aside, i * 4)) > 0.2) moved++;
			}
		expect(moved).toBeGreaterThan(floorPixels * 0.05);
	}, 120_000);

	it("lets a tone sheet go to its mean tone where a floor packs its cells finer than a pixel", async () => {
		const toned = await page({
			shadingStyle: "Screentone",
			hatching: 0,
			lineWidth: 0,
			edgeFade: 0,
			paperTexture: 0,
		});
		const [white, black] = [SKETCHBOOK_DEFAULTS.paperColor, SKETCHBOOK_DEFAULTS.lineColor].map(
			(c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
		);
		// Along each row of the floor its tone is one, so what changes along a
		// row is the sheet's dots: whole dots near, and toward the floor's far
		// edge, seen nearly edge-on with several cells to a pixel up and down,
		// what was left of them beat with the pixels in bands (moiré).
		const uneven = (y0: number, y1: number) => {
			let [sum, rows] = [0, 0];
			for (let y = y0; y < y1; y++) {
				const row: number[] = [];
				for (let x = 0; x < WIDTH; x++)
					if (made.shown[y * WIDTH + x] === FLOOR)
						row.push((white - luma(toned, (y * WIDTH + x) * 4)) / (white - black));
				if (row.length < WIDTH / 2) continue;
				const middle = row.reduce((a, b) => a + b, 0) / row.length;
				sum += row.reduce((a, t) => a + Math.abs(t - middle), 0) / row.length;
				rows++;
			}
			return sum / rows;
		};
		const [edgeOn, leaning, near] = [uneven(278, 292), uneven(292, 320), uneven(440, 540)];
		const said = `along a row, the mean move from the row's tone: ${edgeOn.toFixed(3)} where the floor is nearly edge-on, ${leaning.toFixed(3)} a little nearer, ${near.toFixed(3)} near`;
		expect(near, said).toBeGreaterThan(0.12);
		expect(edgeOn, said).toBeLessThan(0.02);
		expect(leaning, said).toBeLessThan(0.05);
	}, 120_000);

	it("draws a flexible nib's line in whole ink, bolder near a silhouette than a pen's", async () => {
		const bare = await page({ ...LINES_ALONE, lineWidth: 0 });
		const nib = await page({ ...LINES_ALONE, lineStyle: "GPen" });
		const pen = await page({ ...LINES_ALONE, lineStyle: "Ink" });
		const round = on(LIGHT, 8);
		const laid = (to: Uint8Array) => mean(bare, round).luminance - mean(to, round).luminance;
		expect(laid(nib)).toBeGreaterThan(laid(pen) * 1.1);
		// High contrast: its darkest is darker than the ink's own colour, and
		// of the pixels it marks more are ink outright than a pen's are.
		const marked = (to: Uint8Array) => {
			let [any, whole, darkest] = [0, 0, 1];
			for (let i = 0; i < WIDTH * HEIGHT; i++) {
				if (!round(0, 0, i)) continue;
				const by = luma(bare, i * 4) - luma(to, i * 4);
				darkest = Math.min(darkest, luma(to, i * 4));
				if (by > 0.05) any++;
				if (by > 0.6) whole++;
			}
			return { share: whole / any, darkest };
		};
		expect(marked(nib).darkest).toBeLessThan(marked(pen).darkest - 0.03);
		expect(marked(nib).share).toBeGreaterThan(marked(pen).share);
		expect(marked(nib).share).toBeGreaterThan(0.6);
	}, 120_000);

	it("draws a comic page in every palette, and each palette over every way of laying colour and every line", async () => {
		// Nothing here is measured but that each draws, differs from the page's own, and is not blank.
		const natural = await page();
		for (const palette of SKETCHBOOK_PALETTES.slice(1)) {
			for (const shadingStyle of SKETCHBOOK_SHADING_STYLES) {
				const drawn = await page({ palette, shadingStyle });
				expect(Buffer.compare(Buffer.from(drawn), Buffer.from(natural))).not.toBe(0);
				const all = mean(drawn, everywhere);
				expect(Number.isFinite(all.luminance)).toBe(true);
				// The blocks are told from the floor: neither is lost in the palette.
				const apart = Math.abs(mean(drawn, on(DARK)).luminance - mean(drawn, on(LIGHT)).luminance);
				expect(apart, `${palette} ${shadingStyle}`).toBeGreaterThan(0.04);
			}
			for (const lineStyle of SKETCHBOOK_LINE_STYLES) {
				const lined = await page({ ...LINES_ALONE, palette, lineStyle });
				const blank = await page({ ...LINES_ALONE, palette, lineStyle, lineWidth: 0 });
				const round = on(LIGHT, 8);
				const by = Math.abs(mean(lined, round).luminance - mean(blank, round).luminance);
				expect(by, `${palette} ${lineStyle}`).toBeGreaterThan(0.004);
			}
		}
	}, 300_000);
});
