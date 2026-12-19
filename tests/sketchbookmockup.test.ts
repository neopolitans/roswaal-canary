/**
 * SketchbookEffect's still mock-up (sketchbook.ts): frames of real places
 * drawn on Dawn as the viewer draws them, their colour and depth kept, and
 * the sketchbook's passes run over them, each result written as a PNG to
 * look at. It answers one question before anything is built into the view:
 * does the page read as an illustration, or as a photo filter?
 *
 * The drawing is not part of the suite. SKETCHBOOK_MOCKUP names the folder the
 * images and a README listing them are written into; without it only the
 * uniforms' arithmetic at the file's end is tested.
 *
 * SKETCHBOOK_SCENES: which scenes, by name with commas between; all without.
 * SKETCHBOOK_VARIANTS: which of the harness's pages, by the start of their
 * names with commas between; all without.
 * SKETCHBOOK_PLACE: a place file of one's own to draw too, with
 * SKETCHBOOK_ASSETS a folder of its meshes by asset id and SKETCHBOOK_CAMERA
 * six numbers, the eye then what it looks at. Several, with `;` between.
 * SKETCHBOOK_TIMES: each pass's GPU time on this machine as well, at two sizes.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { RoswaalValue } from "../src/core/rbx/roswaalObjects.js";
import { presetValues, SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import { STATIONS } from "../src/extensions/placeEditor/app/benchmark/stations.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_EDGE_FADE_SHAPES,
	SKETCHBOOK_EDGE_STYLES,
	SKETCHBOOK_LINES_ONLY,
	SKETCHBOOK_PALETTES,
	SKETCHBOOK_PAPER_TYPES,
	type SketchbookFrame,
	type SketchbookSelection,
	type SketchbookSettings,
	type SketchbookStamp,
	sketchbookFocus,
	sketchbookUniforms,
	sketchbookWashes,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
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
import { type FileMesh, readMesh } from "../src/extensions/placeEditor/core/mesh.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.SKETCHBOOK_MOCKUP;
const ONLY = process.env.SKETCHBOOK_SCENES?.split(",").map((s) => s.trim());
const WANTED = process.env.SKETCHBOOK_VARIANTS?.split(",").map((s) => s.trim());
const TIMES = !!process.env.SKETCHBOOK_TIMES;
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const WIDTH = 1920;
const HEIGHT = 1080;
/** Studio's top level: the frame a place's author sees. */
const LEVEL = 21;

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn() {
	if (!OUT) return null;
	try {
		const { create, globals } = await import("webgpu");
		// Its timestamps as the GPU gives them, not rounded to a tenth of a millisecond.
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

/** The page's canvas as the view uses it, its texture one a shader can read too. */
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
					// COPY_SRC and TEXTURE_BINDING besides the view's own.
					usage: usage | 0x01 | 0x04,
				});
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

/** A texture's pixels as red, green, blue, alpha, rows packed. */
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
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	if (texture.format.startsWith("bgra"))
		for (let i = 0; i < out.length; i += 4) [out[i], out[i + 2]] = [out[i + 2], out[i]];
	return out;
}

/**
 * The place's depth, copied out as the frame is drawn. The view keeps its
 * depth only as long as something of its own reads it, and gives it up at
 * the frame's end, so a finished frame has none left to read. Here every
 * pass that stores a depth the size of the frame is followed, in the same
 * commands, by a copy of that depth into `copy`: what the view draws is not
 * touched. A view that draws the effect itself would keep its depth as it
 * does for the depth of field, with no copy.
 */
const keeping: {
	want: { width: number; height: number } | null;
	device: GPUDevice | null;
	copy: GPUTexture | null;
} = { want: null, device: null, copy: null };

function keepDepth(): void {
	const g = globalThis as unknown as Record<string, { prototype: Record<string, unknown> }>;
	const marked = g.GPUTexture.prototype as { sketchbookKept?: boolean };
	if (marked.sketchbookKept) return;
	marked.sketchbookKept = true;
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
		keeping.copy ??= device.createTexture({
			size: [kept.depth.width, kept.depth.height],
			format: "depth32float",
			// COPY_DST, TEXTURE_BINDING and COPY_SRC.
			usage: 0x02 | 0x04 | 0x01,
		});
		kept.encoder.copyTextureToTexture({ texture: kept.depth }, { texture: keeping.copy }, [
			kept.depth.width,
			kept.depth.height,
		]);
	};
}

/** Whether a depth texture holds anything but the sky: a frame whose depth was not kept holds none. */
async function anyDepth(device: GPUDevice, depth: GPUTexture): Promise<boolean> {
	const row = Math.ceil((depth.width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * depth.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer(
		{ texture: depth, aspect: "depth-only" },
		{ buffer, bytesPerRow: row },
		[depth.width, depth.height],
	);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const some = new Float32Array(buffer.getMappedRange().slice(0)).some((d) => d > 0);
	buffer.unmap();
	buffer.destroy();
	return some;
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
	// Eight bits a channel, red green blue: no alpha, so a viewer shows the page whole.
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

/** Two frames of one size as one image: the left half of the first beside the right half of the second. */
function split(a: Uint8Array, b: Uint8Array, width: number, height: number): Uint8Array {
	const out = new Uint8Array(a.length);
	for (let y = 0; y < height; y++) {
		const row = y * width * 4;
		const middle = row + (width >> 1) * 4;
		out.set(a.subarray(row, middle), row);
		out.set(b.subarray(middle, row + width * 4), middle);
		// A rule between them.
		out.set([255, 255, 255, 255, 40, 40, 40, 255], middle - 4);
	}
	return out;
}

/** Two frames of one size, each whole at half size, side by side: an image half as high. */
function sideBySide(a: Uint8Array, b: Uint8Array, width: number, height: number): Uint8Array {
	const w = width >> 1;
	const h = height >> 1;
	const out = new Uint8Array(w * 2 * h * 4);
	[a, b].forEach((from, k) => {
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++)
				for (let c = 0; c < 4; c++) {
					const i = (y * 2 * width + x * 2) * 4 + c;
					const sum = from[i] + from[i + 4] + from[i + width * 4] + from[i + width * 4 + 4];
					out[(y * w * 2 + k * w + x) * 4 + c] = (sum + 2) >> 2;
				}
	});
	return out;
}

/** A scene to draw: the place, what it carries, where it is seen from, and what is selected in it. */
interface Scene {
	name: string;
	/** Not written into the folder's README by name: a place of one's own. */
	own?: boolean;
	place: () => Promise<{
		scene: PlaceScene;
		lighting: LightingParams;
		meshes: Map<number, MeshGeometry>;
	}>;
	camera: Camera;
	/** The selection for the variant that keeps one in colour: a box about `at`, `radius` to each face. */
	selection: { at: number[]; radius: number };
	/** Past about how far the distance variant leaves the page a sketch. */
	distance: number;
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

/** A place's meshes for the view: the ones made here, and those `read` has. */
function geometry(
	scene: PlaceScene,
	read: (asset: string) => FileMesh | null,
): Map<number, MeshGeometry> {
	const out = new Map<number, MeshGeometry>();
	(scene.meshes ?? []).forEach((use, slot) => {
		const mesh = use.made ? null : read(use.asset);
		if (use.made) out.set(slot, madeGeometry(use.made));
		else if (mesh) out.set(slot, meshGeometry(mesh, use));
	});
	return out;
}

/** A place file as the viewer draws it; `assets` a folder of its meshes, named by asset id. */
function fromFile(file: string, assets?: string) {
	return async () => {
		const doc = readRbx(new Uint8Array(readFileSync(file)));
		const { order } = outlinePlace(doc);
		const index = new Map(order.map((inst, i) => [inst, i]));
		const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const scene = buildPlaceScene(workspace, (i) => index.get(i));
		const read = (asset: string) => {
			const id = /\d+/.exec(asset)?.[0];
			const at = assets && id ? path.join(assets, id) : null;
			if (!at || !existsSync(at)) return null;
			try {
				return readMesh(new Uint8Array(readFileSync(at)));
			} catch {
				return null;
			}
		};
		return { scene, lighting: readLighting(doc), meshes: geometry(scene, read) };
	};
}

/** One of the benchmark's stations: a place generated here, with the models it carries. */
function fromStation(id: string) {
	return async () => {
		const station = STATIONS.find((s) => s.id === id);
		if (!station) throw new Error(`no station ${id}`);
		const place = await station.variants[0].place();
		const carried = place.provided?.meshes;
		return {
			scene: place as PlaceScene,
			lighting: place.lighting,
			meshes: geometry(place, (asset) => carried?.get(asset) ?? null),
		};
	};
}

/** A part made here: its three axes with its size in them, its middle, and its colour (red, green, blue and alpha from the least). */
interface Made {
	kind: "block" | "cylinder" | "ball";
	axes: number[];
	at: number[];
	colour: number;
}

/** A block, leaning about z by an angle. */
const box = (size: number[], at: number[], colour: number, lean = 0): Made => {
	const [c, s] = [Math.cos(lean), Math.sin(lean)];
	return {
		kind: "block",
		axes: [size[0] * c, size[0] * s, 0, -size[1] * s, size[1] * c, 0, 0, 0, size[2]],
		at,
		colour,
	};
};

/** A cylinder along a direction, so long and so far across. */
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

/** A place of parts made here, lit as the example is. */
function fromParts(parts: () => Made[]) {
	return async () => {
		const doc = readRbx(new Uint8Array(readFileSync(M103)));
		const { order } = outlinePlace(doc);
		const index = new Map(order.map((inst, i) => [inst, i]));
		const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const scene = buildPlaceScene(workspace, (i) => index.get(i));
		const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
		const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
		const made = parts();
		const kinds = Object.fromEntries(
			Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as typeof scene.kinds;
		for (const kind of ["block", "cylinder", "ball"] as const) {
			const of = made.filter((m) => m.kind === kind);
			const data = new Float32Array(of.length * SCENE_STRIDE);
			of.forEach((m, k) => {
				const part = template.slice();
				const words = new Uint32Array(part.buffer);
				words[12] = m.colour >>> 0;
				words[13] = 7000 + made.indexOf(m);
				words[14] = plastic;
				part.set(m.axes, 0);
				part.set(m.at, 9);
				data.set(part, k * SCENE_STRIDE);
			});
			kinds[kind] = { data, count: of.length };
		}
		const empty = Object.fromEntries(
			Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		) as typeof scene.kinds;
		const place: PlaceScene = {
			...scene,
			kinds,
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		};
		return { scene: place, lighting: readLighting(doc), meshes: new Map<number, MeshGeometry>() };
	};
}

/**
 * Thin parts: a fence of posts and rails, a ladder against a block, lamp
 * posts going off into the distance, and a railing's bars. What two
 * outlines and a crease crowd.
 */
function thinParts(): Made[] {
	const wood = 0xff3f6f9a;
	const iron = 0xff504640;
	const out = [
		box([240, 2, 240], [0, -1, 0], 0xff7fa08a),
		box([10, 9, 8], [14, 4.5, -6], 0xffb8c4cc),
	];
	// The fence: posts four studs apart, two rails through them.
	for (let k = 0; k < 9; k++) out.push(box([0.5, 4, 0.5], [-18 + k * 4, 2, 4], wood));
	out.push(box([32.6, 0.3, 0.3], [-2, 3.2, 4], wood), box([32.6, 0.3, 0.3], [-2, 1.6, 4], wood));
	// The ladder, leaning on the block.
	for (const z of [-7.2, -4.8]) out.push(box([0.3, 10.4, 0.3], [7.6, 4.9, z], wood, -0.26));
	for (let k = 0; k < 8; k++)
		out.push(box([0.2, 0.2, 2.4], [6.5 + k * 0.307, 0.9 + k * 1.15, -6], wood, -0.26));
	// Lamp posts off into the distance, each with an arm.
	for (let k = 0; k < 7; k++) {
		const z = -4 - k * 14;
		out.push(box([0.4, 14, 0.4], [-10, 7, z], iron), box([3, 0.3, 0.3], [-8.6, 13.8, z], iron));
	}
	// A railing: bars a stud apart under a hand rail.
	for (let k = 0; k < 14; k++) out.push(box([0.15, 3, 0.15], [0.5 + k, 1.5, 9], iron));
	out.push(box([13.4, 0.25, 0.25], [7, 3.1, 9], iron));
	return out;
}

/**
 * Round and square forms, near: a column, barrels lying along x, along z
 * and between the two, a ball, and blocks. What hatching wraps round, and
 * what a line's weight is seen on.
 */
function forms(): Made[] {
	return [
		box([240, 2, 240], [0, -1, 0], 0xff8f9aa0),
		rod([0, 1, 0], 12, 4, [-9, 6, -4], 0xff5a78c8),
		rod([1, 0, 0], 9, 4, [0, 2, 2], 0xff4a9a6a),
		rod([0, 0, 1], 9, 4, [9, 2, -2], 0xffb07a4a),
		rod([1, 0, -1], 9, 3, [-2, 1.5, 9], 0xff8a5aa8),
		ball(6, [1, 3, -8], 0xff5a5ad0),
		box([5, 7, 5], [10, 3.5, -11], 0xffc8c8c0),
		box([4, 2, 6], [-10, 1, 6], 0xff3a3a44, 0),
		box([0.4, 8, 0.4], [5, 4, 8], 0xff3f6f9a),
	];
}

/**
 * Light and paint at odds, laid out by the sun's own direction: a tall
 * screen with pale things in its shadow (a block, a column, a ball), and
 * things painted dark standing clear of it in full sun, on a pale floor.
 * What hatching by tone and hatching by light draw differently.
 */
function sunOverExample(): { toward: number[]; beside: number[]; rise: number } {
	const sun = readLighting(readRbx(new Uint8Array(readFileSync(M103)))).sun;
	const level = Math.hypot(sun[0], sun[2]);
	return {
		toward: [sun[0] / level, 0, sun[2] / level],
		beside: [sun[2] / level, 0, -sun[0] / level],
		rise: sun[1] / level,
	};
}

/** A point so far toward the sun along the ground, so far across, and so high. */
function bySun(along: number, across: number, up: number): number[] {
	const { toward, beside } = sunOverExample();
	return [toward[0] * along + beside[0] * across, up, toward[2] * along + beside[2] * across];
}

function lightAndPaint(): Made[] {
	const { toward, beside, rise } = sunOverExample();
	const high = 6 + 16 * rise + 6;
	const pale = 0xffe8ecee;
	const dark = 0xff181010;
	return [
		box([600, 2, 600], [0, -1, 0], 0xffd0d8d0),
		// The screen, square to the sun.
		{
			kind: "block",
			axes: [...beside.map((v) => v * 26), 0, high, 0, ...toward],
			at: bySun(10, 0, high / 2),
			colour: 0xffa8b0a8,
		},
		// In its shadow, pale.
		box([6, 5, 6], bySun(0, -6, 2.5), pale),
		rod([0, 1, 0], 9, 4, bySun(-1, 2, 4.5), 0xffd8e4f0),
		ball(5, bySun(-5, -1, 2.5), 0xffe0f0e0),
		// In the sun, dark.
		box([6, 5, 6], bySun(0, 22, 2.5), dark),
		rod([0, 1, 0], 9, 4, bySun(-1, 30, 4.5), 0xff401810),
		ball(5, bySun(-6, 25, 2.5), 0xff102818),
	];
}

const pose = (id: string) => {
	const p = STATIONS.find((s) => s.id === id)?.pose;
	if (!p) throw new Error(`no station ${id}`);
	return camera(p.eye, p.at);
};

function scenes(): Scene[] {
	const out: Scene[] = [
		{
			name: "example",
			place: fromFile(M103),
			camera: camera([26, 14, 30], [0, 4, 0]),
			selection: { at: [0, 4, 0], radius: 10 },
			distance: 90,
		},
		{
			name: "tanks",
			place: fromStation("meshes"),
			camera: camera([-74, 20, -66], [-30, 5, -35]),
			selection: { at: [-30, 6, -35], radius: 16 },
			distance: 140,
		},
		{
			name: "tanks-field",
			place: fromStation("meshes"),
			camera: pose("meshes"),
			selection: { at: [-30, 6, -35], radius: 40 },
			distance: 420,
		},
		{
			name: "shapes",
			place: fromStation("shapes"),
			camera: pose("shapes"),
			selection: { at: [0, 6, 0], radius: 30 },
			distance: 220,
		},
		{
			name: "shadows",
			place: fromStation("sunShadows"),
			camera: pose("sunShadows"),
			selection: { at: [120, 20, 0], radius: 60 },
			distance: 380,
		},
		{
			name: "materials",
			place: fromStation("materials"),
			camera: pose("materials"),
			selection: { at: [0, 22, 0], radius: 30 },
			distance: 200,
		},
		{
			name: "thin",
			place: fromParts(thinParts),
			camera: camera([-4, 7, 26], [0, 4, -8]),
			selection: { at: [14, 4.5, -6], radius: 6 },
			distance: 90,
		},
		{
			name: "forms",
			place: fromParts(forms),
			camera: camera([-3, 11, 24], [0, 2.5, -2]),
			selection: { at: [1, 3, -8], radius: 4 },
			distance: 60,
		},
		{
			name: "light",
			place: fromParts(lightAndPaint),
			camera: camera(bySun(-34, 12, 16), bySun(0, 12, 3)),
			selection: { at: bySun(0, -6, 2.5), radius: 4 },
			distance: 90,
		},
	];
	const files = process.env.SKETCHBOOK_PLACE?.split(";") ?? [];
	const cameras = process.env.SKETCHBOOK_CAMERA?.split(";") ?? [];
	files.forEach((file, i) => {
		const n = (cameras[i] ?? "").split(",").map(Number);
		if (n.length < 6 || n.some(Number.isNaN)) throw new Error("SKETCHBOOK_CAMERA: six numbers");
		const eye = n.slice(0, 3);
		const at = n.slice(3, 6);
		const far = Math.hypot(...at.map((v, a) => v - eye[a]));
		out.push({
			name: `own${i + 1}`,
			own: true,
			place: fromFile(file.trim(), process.env.SKETCHBOOK_ASSETS),
			camera: camera(eye, at),
			// A seventh number: the selection's radius, about what is looked at.
			selection: { at, radius: n[6] ?? far * 0.25 },
			distance: n[7] ?? far * 2,
		});
	});
	return out.filter((s) => !ONLY || ONLY.includes(s.name));
}

/** A variant of the page: its file's name, what it shows, and its settings beside the defaults. */
interface Variant {
	name: string;
	shows: string;
	settings: (scene: Scene) => Partial<SketchbookSettings>;
	/** Drawn with the scene's selection. */
	selected?: boolean;
	/** The time it is drawn at, in seconds: a boil's step. */
	time?: number;
}

const VARIANTS: Variant[] = [
	{
		name: "lines",
		shows: "The tablet's share: lines, paper and the edge fade over the frame's own colour",
		settings: () => SKETCHBOOK_LINES_ONLY,
	},
	{ name: "full", shows: "Everything, at the defaults", settings: () => ({}) },
	{
		name: "distance",
		shows: "Everything, left as a sketch with distance",
		settings: (s) => ({ distanceFade: s.distance }),
	},
	{
		name: "selection",
		shows: "Everything, the selection left as the place draws it",
		settings: () => ({ ignoreSelection: true }),
		selected: true,
	},
	{
		name: "linewidth-1",
		shows: "Thin lines",
		settings: () => ({ lineWidth: 1 }),
	},
	{
		name: "linewidth-3",
		shows: "Heavy lines",
		settings: () => ({ lineWidth: 3 }),
	},
	{
		name: "wash-light",
		shows: "A light hand: little wash, pigment or lift",
		settings: () => ({ wash: 0.25, pigment: 0.2, lift: 0.2, bands: 0.1 }),
	},
	{
		name: "wash-heavy",
		shows: "A heavy hand: flat, thin, grainy washes",
		settings: () => ({ wash: 1, pigment: 0.8, lift: 0.8, bands: 0.6, saturation: -0.3 }),
	},
	{
		name: "edgefade-0",
		shows: "Painted to the screen's edges",
		settings: () => ({ edgeFade: 0 }),
	},
	{
		name: "edgefade-wide",
		shows: "Much of the page left bare",
		settings: () => ({ edgeFade: 0.7 }),
	},
	{
		name: "ink",
		shows: "A pen drawing: no wash kept, heavy hatching, the colour a tint",
		settings: () => ({ hatching: 1, saturation: -0.7, lift: 1, lineTint: 0.1, pigment: 0.3 }),
	},
	{
		name: "hatch-parallel",
		shows: "Shade in strokes one way",
		settings: () => ({ hatchStyle: "Parallel" }),
	},
	{
		name: "hatch-stipple",
		shows: "Shade in dots",
		settings: () => ({ hatchStyle: "Stipple" }),
	},
	{
		name: "hatch-none",
		shows: "No shade drawn",
		settings: () => ({ hatchStyle: "None" }),
	},
	{
		name: "shading-flat",
		shows: "Colour in flat coats",
		settings: () => ({ shadingStyle: "Flat" }),
	},
	{
		name: "shading-pencil",
		shows: "Colour in pencil",
		settings: () => ({ shadingStyle: "Pencil" }),
	},
];

/** The lines' styles and detail, the hatching's newer styles, and thin parts drawn as any other. */
const LINES_AND_HATCHING: Variant[] = [
	{
		name: "line-pencil",
		shows: "Lines in pencil: grey, grainy, broken",
		settings: () => ({ lineStyle: "Pencil" }),
	},
	{
		name: "line-charcoal",
		shows: "Lines in charcoal: thick, soft, smudged outward",
		settings: () => ({ lineStyle: "Charcoal" }),
	},
	{
		name: "line-brush",
		shows: "Lines by a brush: bold silhouettes, tapering creases, dry in places",
		settings: () => ({ lineStyle: "Brush" }),
	},
	{
		name: "line-technical",
		shows: "Lines by a drafting pen: one width, no waver",
		settings: () => ({ lineStyle: "Technical" }),
	},
	{
		name: "detail-0",
		shows: "LineDetail 0: the silhouettes alone",
		settings: () => ({ lineDetail: 0 }),
	},
	{
		name: "detail-1",
		shows: "LineDetail 1: every fold and change of colour",
		settings: () => ({ lineDetail: 1 }),
	},
	{
		name: "thin-off",
		shows: "Thin parts drawn as any other, as before",
		settings: () => ({ thinParts: 0 }),
	},
	{
		name: "hatch-scribble",
		shows: "Shade in loose loops",
		settings: () => ({ hatchStyle: "Scribble" }),
	},
	{
		name: "hatch-contour",
		shows: "Shade in strokes that wrap round a form",
		settings: () => ({ hatchStyle: "Contour" }),
	},
	{
		name: "hatch-halftone",
		shows: "Shade in a print's screen of dots",
		settings: () => ({ hatchStyle: "Halftone" }),
	},
	{
		name: "hatch-woodcut",
		shows: "Shade in bold tapering cuts",
		settings: () => ({ hatchStyle: "Woodcut" }),
	},
];

/** The ways of laying colour a sheet of every paper is drawn in: the washes, and what covers. */
const SHEET_STYLES = ["Wash", "Gouache", "InkWash", "Marker", "Pastel"] as const;

/**
 * Every paper in each of SHEET_STYLES, every edge, and a few of the three
 * together. Painted to the edge fade's default but for the edges, which
 * are given more of the page to end in.
 */
const PAPER_VARIANTS: Variant[] = [
	...SKETCHBOOK_PAPER_TYPES.flatMap((paperType) =>
		SHEET_STYLES.map((shadingStyle) => ({
			name: `paper-${paperType}-${shadingStyle}`.toLowerCase(),
			shows: `${paperType} paper, colour in ${shadingStyle}`,
			settings: () => ({ paperType, shadingStyle }),
		})),
	),
	...SKETCHBOOK_EDGE_STYLES.map((edgeStyle) => ({
		name: `edge-${edgeStyle}`.toLowerCase(),
		shows: `The painting ended ${edgeStyle}`,
		settings: () => ({ edgeStyle, edgeFade: 0.45 }),
	})),
	{
		name: "sheet-toned-pastel-torn",
		shows: "Pastel on Toned paper, torn",
		settings: () => ({
			paperType: "Toned",
			shadingStyle: "Pastel",
			edgeStyle: "Torn",
			edgeFade: 0.45,
		}),
	},
	{
		name: "sheet-coldpress-wash-brushed",
		shows: "A heavy wash on ColdPress paper, ended in dry brush",
		settings: () => ({
			paperType: "ColdPress",
			edgeStyle: "Brushed",
			edgeFade: 0.45,
			wash: 1,
			pigment: 0.75,
			lift: 0.8,
			bands: 0.5,
		}),
	},
	{
		name: "sheet-newsprint-inkwash-soft",
		shows: "Ink wash on Newsprint, let fade",
		settings: () => ({
			paperType: "Newsprint",
			shadingStyle: "InkWash",
			edgeStyle: "Soft",
			edgeFade: 0.45,
		}),
	},
	{
		name: "sheet-hotpress-marker-torn",
		shows: "Marker on HotPress paper, torn",
		settings: () => ({
			paperType: "HotPress",
			shadingStyle: "Marker",
			edgeStyle: "Torn",
			edgeFade: 0.45,
		}),
	},
	{
		name: "sheet-toned-gouache-brushed",
		shows: "Gouache on Toned paper, ended in dry brush",
		settings: () => ({
			paperType: "Toned",
			shadingStyle: "Gouache",
			edgeStyle: "Brushed",
			edgeFade: 0.45,
		}),
	},
];

/** The edges each shape of edge fade is drawn ended in. */
const SHAPE_EDGES = ["Ragged", "Torn", "Soft"] as const;

/**
 * The three layers, each left out and half left out; the edge fade from none
 * to all of the page; and each of its shapes ended a few ways. A shape from
 * the selection is drawn with the scene's.
 */
const LAYER_VARIANTS: Variant[] = [
	{
		name: "layers-outlines-only",
		shows: "The lines alone: no colour and no hatching",
		settings: () => ({ colorTransparency: 1, shadingTransparency: 1 }),
	},
	{
		name: "layers-drawing",
		shows: "A drawing: lines and hatching, no colour",
		settings: () => ({ colorTransparency: 1 }),
	},
	{
		name: "layers-no-outlines",
		shows: "Colour and hatching, no lines",
		settings: () => ({ outlinesTransparency: 1 }),
	},
	{
		name: "layers-colour-only",
		shows: "The colour alone: no lines and no hatching",
		settings: () => ({ outlinesTransparency: 1, shadingTransparency: 1 }),
	},
	{
		name: "layers-outlines-half",
		shows: "The lines half left out",
		settings: () => ({ outlinesTransparency: 0.5 }),
	},
	{
		name: "layers-shading-half",
		shows: "The hatching half left out",
		settings: () => ({ shadingTransparency: 0.5 }),
	},
	{
		name: "layers-colour-half",
		shows: "The colour half left out",
		settings: () => ({ colorTransparency: 0.5 }),
	},
	...[0, 0.15, 0.3, 0.5, 0.75, 1].map((edgeFade) => ({
		name: `fade-${Math.round(edgeFade * 100)}`,
		shows: `EdgeFade ${edgeFade}`,
		settings: () => ({ edgeFade }),
	})),
	...SKETCHBOOK_EDGE_FADE_SHAPES.flatMap((edgeFadeShape) =>
		SHAPE_EDGES.map((edgeStyle) => ({
			name: `shape-${edgeFadeShape}-${edgeStyle}`.toLowerCase(),
			shows: `EdgeFadeShape ${edgeFadeShape}, ended ${edgeStyle}`,
			settings: () => ({ edgeFadeShape, edgeStyle, edgeFade: 0.4 }),
			selected: edgeFadeShape === "Selection",
		})),
	),
	...[0.3, 0.6, 0.75].map((edgeFade) => ({
		name: `shape-selection-fade-${Math.round(edgeFade * 100)}`,
		shows: `EdgeFadeShape Selection at EdgeFade ${edgeFade}`,
		settings: () => ({ edgeFadeShape: "Selection" as const, edgeFade }),
		selected: true,
	})),
	{
		name: "drawing-margins-torn",
		shows: "A drawing with no colour, in even margins, torn",
		settings: () => ({
			colorTransparency: 1,
			edgeFadeShape: "Margins",
			edgeStyle: "Torn",
			edgeFade: 0.4,
		}),
	},
	{
		name: "outlines-bands-soft",
		shows: "The lines alone between a band top and bottom, let fade",
		settings: () => ({
			colorTransparency: 1,
			shadingTransparency: 1,
			edgeFadeShape: "Bands",
			edgeStyle: "Soft",
			edgeFade: 0.45,
		}),
	},
];

/** A comic page: tone sheets, a flexible nib, spot blacks and focus lines, in black on white. */
const COMIC_PAGE: Partial<SketchbookSettings> = {
	palette: "Monochrome",
	shadingStyle: "Screentone",
	lineStyle: "GPen",
	spotBlacks: 0.5,
	focusLines: 0.6,
};

/** The palettes, and a comic page's own ways: tone sheets, a flexible nib, spot blacks, focus lines. */
const PALETTE_VARIANTS: Variant[] = [
	...SKETCHBOOK_PALETTES.slice(1).map((palette) => ({
		name: `palette-${palette.toLowerCase()}`,
		shows: `Palette ${palette}`,
		settings: () => ({ palette }),
	})),
	{
		name: "palette-duotone-teal",
		shows: "Palette Duotone in two colours of one's own: deep teal and pale yellow",
		settings: () => ({
			palette: "Duotone",
			duotoneDark: [12 / 255, 74 / 255, 82 / 255],
			duotoneLight: [248 / 255, 240 / 255, 200 / 255],
		}),
	},
	// Each palette over a paper, a way of laying colour and a line other than the defaults.
	{
		name: "palette-sepia-coldpress-charcoal",
		shows: "Sepia: a wash on ColdPress paper, lines in charcoal",
		settings: () => ({ palette: "Sepia", paperType: "ColdPress", lineStyle: "Charcoal" }),
	},
	{
		name: "palette-sepia-toned-pastel-torn",
		shows: "Sepia: pastel on Toned paper, torn",
		settings: () => ({
			palette: "Sepia",
			paperType: "Toned",
			shadingStyle: "Pastel",
			edgeStyle: "Torn",
			edgeFade: 0.45,
		}),
	},
	{
		name: "palette-blueprint-technical",
		shows: "A blueprint: Palette Blueprint, lines by a drafting pen",
		settings: () => ({ palette: "Blueprint", lineStyle: "Technical" }),
	},
	{
		name: "palette-blueprint-drawing",
		shows: "A blueprint with no colour: a drafting pen's lines and its hatching, strokes one way",
		settings: () => ({
			palette: "Blueprint",
			lineStyle: "Technical",
			hatchStyle: "Parallel",
			colorTransparency: 1,
			edgeFade: 0,
		}),
	},
	{
		name: "palette-blueprint-flat-toned",
		shows: "Blueprint: flat coats on Toned paper, lines by a brush",
		settings: () => ({
			palette: "Blueprint",
			shadingStyle: "Flat",
			paperType: "Toned",
			lineStyle: "Brush",
		}),
	},
	{
		name: "palette-duotone-marker-hotpress",
		shows: "Duotone: marker on HotPress paper, a halftone's dots for shade",
		settings: () => ({
			palette: "Duotone",
			shadingStyle: "Marker",
			paperType: "HotPress",
			hatchStyle: "Halftone",
		}),
	},
	{
		name: "palette-monochrome-newsprint-inkwash",
		shows: "Monochrome: ink wash on Newsprint, lines in pencil",
		settings: () => ({
			palette: "Monochrome",
			shadingStyle: "InkWash",
			paperType: "Newsprint",
			lineStyle: "Pencil",
		}),
	},
	{
		name: "palette-monochrome-gouache-woodcut",
		shows: "Monochrome: gouache, a woodcut's cuts for shade",
		settings: () => ({ palette: "Monochrome", shadingStyle: "Gouache", hatchStyle: "Woodcut" }),
	},
	{
		name: "shading-screentone",
		shows: "Colour in tone sheets: dots and lines in the ink",
		settings: () => ({ shadingStyle: "Screentone" }),
	},
	{
		name: "shading-screentone-plain",
		shows: "Tone sheets alone: no hatching, a drafting pen's lines, painted to the edges",
		settings: () => ({
			shadingStyle: "Screentone",
			hatchStyle: "None",
			lineStyle: "Technical",
			edgeFade: 0,
		}),
	},
	{
		name: "line-gpen",
		shows: "Lines by a flexible nib: bold near silhouettes, creases a hair that tapers out",
		settings: () => ({ lineStyle: "GPen" }),
	},
	{
		name: "line-gpen-drawing",
		shows: "A flexible nib's lines alone",
		settings: () => ({ lineStyle: "GPen", colorTransparency: 1, shadingTransparency: 1 }),
	},
	...[0.25, 0.5, 0.75, 1].map((spotBlacks) => ({
		name: `spot-${Math.round(spotBlacks * 100)}`,
		shows: `SpotBlacks ${spotBlacks}`,
		settings: () => ({ spotBlacks }),
	})),
	...[0.3, 0.6, 1].map((focusLines) => ({
		name: `focus-${Math.round(focusLines * 100)}`,
		shows: `FocusLines ${focusLines}, toward the middle`,
		settings: () => ({ focusLines }),
	})),
	{
		name: "focus-selection",
		shows: "FocusLines 0.6, toward the selection",
		settings: () => ({ focusLines: 0.6 }),
		selected: true,
	},
	{
		name: "comic-page",
		shows: "A comic page: Monochrome, tone sheets, a flexible nib, spot blacks and focus lines",
		settings: () => COMIC_PAGE,
	},
	{
		name: "comic-page-selection",
		shows: "The comic page, its focus lines toward the selection, painted to the edges",
		settings: () => ({ ...COMIC_PAGE, edgeFade: 0 }),
		selected: true,
	},
	{
		name: "comic-page-drawn",
		shows: "The comic page with no focus lines, hatched one way, more of the shade filled",
		settings: () => ({ ...COMIC_PAGE, focusLines: 0, spotBlacks: 0.7, hatchStyle: "Parallel" }),
	},
	{
		name: "comic-page-sepia",
		shows: "The comic page in Sepia",
		settings: () => ({ ...COMIC_PAGE, palette: "Sepia" }),
	},
];

/**
 * Pages of one size as one image: each a `by`th of its size, `across` to a
 * row, in the order given.
 */
function sheet(pages: Uint8Array[], width: number, height: number, across: number, by: number) {
	const w = Math.floor(width / by);
	const h = Math.floor(height / by);
	const rows = Math.ceil(pages.length / across);
	const out = new Uint8Array(w * across * h * rows * 4).fill(255);
	pages.forEach((page, k) => {
		const left = (k % across) * w;
		const top = Math.floor(k / across) * h;
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++)
				for (let c = 0; c < 3; c++) {
					let sum = 0;
					for (let j = 0; j < by; j++)
						for (let i = 0; i < by; i++) sum += page[((y * by + j) * width + x * by + i) * 4 + c];
					out[((top + y) * w * across + left + x) * 4 + c] = Math.round(sum / (by * by));
				}
	});
	return { rgba: out, width: w * across, height: h * rows };
}

/** How many of a boil's steps are drawn, at its default rate: a second of it. */
const BOIL_STEPS = 8;

/**
 * Light, depth and boil: shade hatched by the sun's light beside the
 * frame's tone; the drawing lightened with distance, a half and wholly; and
 * a boil's steps, each the page at the middle of one.
 */
const LIGHT_VARIANTS: Variant[] = [
	{
		name: "hatchby-light",
		shows: "HatchBy Light: shade where the sun does not reach, whatever the paint",
		settings: () => ({ hatchBy: "Light" }),
	},
	{
		name: "hatchby-tone-drawing",
		shows: "A drawing with no colour, hatched by tone",
		settings: () => ({ colorTransparency: 1, hatching: 1 }),
	},
	{
		name: "hatchby-light-drawing",
		shows: "A drawing with no colour, hatched by light",
		settings: () => ({ hatchBy: "Light", colorTransparency: 1, hatching: 1 }),
	},
	...[0.5, 1].map((aerialPerspective) => ({
		name: `aerial-${aerialPerspective * 100}`,
		shows: `AerialPerspective ${aerialPerspective}`,
		settings: () => ({ aerialPerspective }),
	})),
	{
		name: "aerial-100-light",
		shows: "AerialPerspective 1 and HatchBy Light",
		settings: () => ({ aerialPerspective: 1, hatchBy: "Light" }),
	},
	{
		name: "aerial-100-distance",
		shows: "AerialPerspective 1 before a DistanceFade: pale by where it is left a drawing",
		settings: (s) => ({ aerialPerspective: 1, distanceFade: s.distance }),
	},
	...Array.from({ length: BOIL_STEPS }, (_, step) => ({
		name: `boil-${step}`,
		shows: `Boil 0.6 at 8 a second, step ${step}`,
		settings: () => ({ boil: 0.6 }),
		time: (step + 0.5) / SKETCHBOOK_DEFAULTS.boilRate,
	})),
	...Array.from({ length: BOIL_STEPS }, (_, step) => ({
		name: `boil-pencil-${step}`,
		shows: `Boil 1 at 8 a second with LineStyle Pencil and HatchStyle Scribble, step ${step}`,
		settings: () => ({ boil: 1, lineStyle: "Pencil" as const, hatchStyle: "Scribble" as const }),
		time: (step + 0.5) / SKETCHBOOK_DEFAULTS.boilRate,
	})),
];

/** Each of the three layers half left out. */
const HALF_LAYERS: Partial<SketchbookSettings> = {
	outlinesTransparency: 0.5,
	shadingTransparency: 0.5,
	colorTransparency: 0.5,
};

/** A SketchbookEffect as a place's own reads at its defaults, for the frames the view draws itself. */
const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: SKETCHBOOK_DEFAULTS.lineWidth,
	lineColor: SKETCHBOOK_DEFAULTS.lineColor as [number, number, number],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: SKETCHBOOK_DEFAULTS.wash,
	paperTone: SKETCHBOOK_DEFAULTS.paperColor as [number, number, number],
	edgeFade: SKETCHBOOK_DEFAULTS.edgeFade,
	distanceFade: 0,
	ignoreSelection: true,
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

/** What the view draws itself with a SketchbookEffect in the place: its file's name, what it shows, and the effect. */
const VIEWED: {
	name: string;
	shows: string;
	effect: Partial<SketchbookEffectSettings>;
	selected?: boolean;
}[] = [
	{
		name: "view",
		shows: "The view's own frame with a SketchbookEffect at its defaults",
		effect: {},
	},
	{
		name: "view-selection",
		shows:
			"The view's own frame, the part nearest the selection's middle selected and left as the place draws it",
		effect: {},
		selected: true,
	},
	{
		name: "view-parallel",
		shows: "The view's own frame, HatchStyle Parallel",
		effect: { hatchStyle: "Parallel" },
	},
	{
		name: "view-stipple",
		shows: "The view's own frame, HatchStyle Stipple",
		effect: { hatchStyle: "Stipple" },
	},
	{
		name: "view-flat",
		shows: "The view's own frame, ShadingStyle Flat",
		effect: { shadingStyle: "Flat" },
	},
	{
		name: "view-pencil",
		shows: "The view's own frame, ShadingStyle Pencil",
		effect: { shadingStyle: "Pencil" },
	},
	{
		name: "view-pencil-stipple",
		shows: "The view's own frame, ShadingStyle Pencil and HatchStyle Stipple",
		effect: { shadingStyle: "Pencil", hatchStyle: "Stipple" },
	},
	{
		name: "view-toned-pastel-torn",
		shows: "The view's own frame, ShadingStyle Pastel on PaperType Toned, EdgeStyle Torn",
		effect: { shadingStyle: "Pastel", paperType: "Toned", edgeStyle: "Torn" },
	},
	{
		name: "view-brush-woodcut",
		shows: "The view's own frame, LineStyle Brush, HatchStyle Woodcut and ShadingStyle Flat",
		effect: { lineStyle: "Brush", hatchStyle: "Woodcut", shadingStyle: "Flat" },
	},
	{
		name: "view-technical-halftone",
		shows: "The view's own frame, LineStyle Technical and HatchStyle Halftone",
		effect: { lineStyle: "Technical", hatchStyle: "Halftone" },
	},
	{
		name: "view-pencil-scribble",
		shows: "The view's own frame, LineStyle Pencil, HatchStyle Scribble and ShadingStyle Pencil",
		effect: { lineStyle: "Pencil", hatchStyle: "Scribble", shadingStyle: "Pencil" },
	},
	{
		name: "view-charcoal-contour",
		shows: "The view's own frame, LineStyle Charcoal, HatchStyle Contour and LineDetail 0.2",
		effect: { lineStyle: "Charcoal", hatchStyle: "Contour", lineDetail: 0.2 },
	},
	{
		name: "view-coldpress",
		shows: "The view's own frame, PaperType ColdPress",
		effect: { paperType: "ColdPress" },
	},
	{
		name: "view-outlines-only",
		shows: "The view's own frame, ColorTransparency and ShadingTransparency 1",
		effect: { colorTransparency: 1, shadingTransparency: 1, ignoreSelection: false },
	},
	{
		name: "view-light",
		shows: "The view's own frame, HatchBy Light",
		effect: { hatchBy: "Light" },
	},
	{
		name: "view-aerial",
		shows: "The view's own frame, AerialPerspective 1",
		effect: { aerialPerspective: 1 },
	},
	{
		name: "view-from-selection",
		shows:
			"The view's own frame, EdgeFadeShape Selection, the part nearest the selection's middle selected",
		effect: { edgeFadeShape: "Selection", edgeFade: 0.6, ignoreSelection: false },
		selected: true,
	},
];

/**
 * A SketchbookEffect's settings as the place's attributes would read
 * (`sketchbookEffectSettings`): each setting under its name with a small
 * first letter, and a colour's parts from 0 to 1.
 */
function asEffect(values: Readonly<Record<string, RoswaalValue>>): SketchbookEffectSettings {
	return Object.fromEntries(
		Object.entries(values).map(([name, value]) => [
			name[0].toLowerCase() + name.slice(1),
			Array.isArray(value) ? value.map((part) => part / 255) : value,
		]),
	) as unknown as SketchbookEffectSettings;
}

/**
 * Each of SketchbookEffect's presets as the view draws it, and the effect as
 * it is added beside them: SKETCHBOOK_VARIANTS=preset draws these alone.
 */
const PRESETS_VIEWED: typeof VIEWED = [
	{
		name: "preset-defaults",
		shows: "A SketchbookEffect as it is added: every setting its default",
		effect: asEffect(presetValues("SketchbookEffect", { name: "", description: "", values: {} })),
	},
	...SKETCHBOOK_PRESETS.map((preset) => ({
		name: `preset-${preset.name.toLowerCase().replaceAll(" ", "-")}`,
		shows: `The preset ${preset.name}: ${preset.description}`,
		effect: asEffect(presetValues("SketchbookEffect", preset)),
	})),
];

/** The row of the part whose middle is nearest a point: what a click there would select. */
function nearestRow(place: PlaceScene, at: number[]): Float32Array | null {
	let best: Float32Array | null = null;
	let least = Number.POSITIVE_INFINITY;
	for (const lists of [place.kinds, place.translucent])
		for (const { data, count } of Object.values(lists ?? {}))
			for (let i = 0; i < count; i++) {
				const row = data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE);
				const apart = Math.hypot(row[9] - at[0], row[10] - at[1], row[11] - at[2]);
				if (apart < least) {
					least = apart;
					best = row;
				}
			}
	return best;
}

/** A selection's box as the view gives the page one: a row of SCENE_STRIDE words, picked. */
function selectionBox(device: GPUDevice, { at, radius }: Scene["selection"]): SketchbookSelection {
	const row = new Float32Array(SCENE_STRIDE);
	const side = radius * 2;
	row.set([side, 0, 0, 0, side, 0, 0, 0, side, ...at]);
	new Uint32Array(row.buffer)[12] = 0xffffffff;
	// VERTEX and COPY_DST.
	const buffer = device.createBuffer({ size: row.byteLength, usage: 0x20 | 0x08 });
	device.queue.writeBuffer(buffer, 0, row);
	return { buffer, count: 1 };
}

interface Inner {
	device: GPUDevice;
	frameVp: Float32Array | null;
	building: Set<string>;
	/** The sun's shadow maps as the view keeps them, for a page hatched by light. */
	sunMaps: GPUTexture;
	cascadeUniform: GPUBuffer;
	skyCompare: GPUSampler;
}

/** What was written, for the folder's README. */
const written: { file: string; scene: string; shows: string; settings: string }[] = [];
const timings: string[] = [];
let adapterName = "";

describe.skipIf(!OUT || !found)("SketchbookEffect's mock-up", () => {
	// The benchmark's models, read from the repository rather than fetched.
	beforeAll(() => {
		vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(fileURLToPath(url))));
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
		const info = (found.adapter as unknown as { info?: Record<string, string> }).info;
		adapterName = [info?.vendor, info?.device, info?.architecture, info?.description]
			.filter(Boolean)
			.join(", ");
	});
	afterAll(() => {
		vi.unstubAllGlobals();
		if (!OUT || written.length === 0) return;
		const defaults = JSON.stringify(SKETCHBOOK_DEFAULTS, null, "\t");
		const lines = [
			"# SketchbookEffect: still mock-up",
			"",
			`Drawn on Dawn (${adapterName}) at ${WIDTH}×${HEIGHT}, Level ${LEVEL}, by`,
			"`tests/sketchbookmockup.test.ts` from `sketchbook.ts`. Each `-plain` image is the",
			"viewer's own frame; each `-split` is that frame on the left and the full page on",
			"the right; each `-beside` is both whole. Without a Roblox sign-in the frames carry no material textures.",
			"",
			"| Image | Scene | What it shows | Settings beside the defaults |",
			"|---|---|---|---|",
			...written.map((w) => `| \`${w.file}\` | ${w.scene} | ${w.shows} | ${w.settings} |`),
			"",
			"## The defaults",
			"",
			"```json",
			defaults,
			"```",
			...(timings.length > 0
				? [
						"",
						"## GPU time a pass",
						"",
						`Desktop only: ${adapterName}, on Dawn, by timestamp queries, the median of`,
						"60 frames. It says nothing of a tablet.",
						"",
						"| Size | Variant | Edges | Selection | Wash across | Wash down | Page | Seed | Spread across | Spread down | All |",
						"|---|---|---|---|---|---|---|---|---|---|---|",
						...timings,
					]
				: []),
			"",
		];
		writeFileSync(path.join(OUT, "README.md"), lines.join("\n"));
	});

	/** A scene drawn at a size and held: its frame, its depth, and what the page needs of it. */
	async function drawn(scene: Scene, width: number, height: number) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const { SketchbookPasses } = await import(
			"../src/extensions/placeEditor/app/viewport/sketchbook.js"
		);
		const { scene: place, lighting, meshes } = await scene.place();
		const q = qualityLevel(LEVEL);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		// The view keeps its depth past the place's pass only for what reads it
		// there. A depth of field is one such, and one in focus out to past the
		// view's far end blurs nothing: the frame as it was, its depth left to read.
		const focused = { far: 0.5, near: 0, focus: 1e6, radius: 1e6 };
		const post = { ...lighting.post, depthOfField: lighting.post.depthOfField ?? focused };
		view.setLighting(litFor({ ...lighting, post }, features));
		keepDepth();
		keeping.want = null;
		keeping.copy = null;
		keeping.device = (view as unknown as Inner).device;
		if (meshes.size > 0) view.setMeshes(meshes);
		view.setScene(place);
		const inner = view as unknown as Inner;
		const frame = async () => {
			view.draw(scene.camera);
			await view.settled();
		};
		for (let i = 0; i < 400 && (i < 2 || inner.building.size > 0); i++) await frame();
		await view.pipelinesReady();
		for (let i = 0; i < 60; i++) await frame();
		// One frame more, its depth copied out as it is drawn.
		keeping.want = { width, height };
		await frame();
		keeping.want = null;
		const shown = stand.current();
		const depth = keeping.copy as GPUTexture | null;
		if (!shown || !depth || !inner.frameVp) throw new Error("nothing drawn");
		const device = inner.device;
		if (!(await anyDepth(device, depth))) throw new Error("the frame kept no depth");
		const target = device.createTexture({
			size: [width, height],
			format: "rgba8unorm",
			usage: 0x10 | 0x01,
		});
		// A shader that does not compile is the test's failure, not a blank image.
		device.pushErrorScope("validation");
		const passes = new SketchbookPasses(device, "rgba8unorm");
		const wrong = await device.popErrorScope();
		if (wrong) throw new Error(wrong.message);
		const about: SketchbookFrame = {
			viewProjection: inner.frameVp.slice(),
			eye: scene.camera.eye,
			sun: lighting.sun,
			width,
			height,
		};
		const from = {
			colour: shown.texture.createView(),
			depth: depth.createView({ aspect: "depth-only" }),
			// The sun's maps as the frame's own pass read them: the view gives
			// the page its own the same way.
			sun: {
				maps: inner.sunMaps.createView({ dimension: "2d-array" }),
				block: inner.cascadeUniform,
				compare: inner.skyCompare,
			},
		};
		const selection = selectionBox(device, scene.selection);
		// Where focus lines run to with the scene's selection: its box's place on the screen.
		const side = scene.selection.radius * 2;
		const row = new Float32Array(SCENE_STRIDE);
		row.set([side, 0, 0, 0, side, 0, 0, 0, side, ...scene.selection.at]);
		new Uint32Array(row.buffer)[12] = 0xffffffff;
		const toward = { ...about, focus: sketchbookFocus(row, about.viewProjection, width, height) };
		return {
			device,
			target,
			passes,
			about,
			plain: () => pixels(device, shown.texture),
			/**
			 * The view's own frame with a SketchbookEffect in its lighting, read
			 * from the canvas: what the editor shows. The canvas is the frame
			 * `page` reads, so this comes after every page.
			 */
			async viewed(effect: SketchbookEffectSettings, selected: boolean): Promise<Uint8Array> {
				const sketchbook = { ...lighting.post, sketchbook: effect };
				view.setLighting(litFor({ ...lighting, post: sketchbook }, features, true));
				const row = selected ? nearestRow(place, scene.selection.at) : null;
				// The part's id is its row's fourteenth word: what the view keeps in colour.
				const id = row ? new Uint32Array(row.buffer, row.byteOffset, SCENE_STRIDE)[13] : -1;
				view.setSelection(
					row ? tintedOutline(row, 255) : new Float32Array(0),
					row ? new Set([id]) : undefined,
				);
				// The effect's passes are built away from the frame: drawn once they are.
				await frame();
				await view.pipelinesReady();
				for (let i = 0; i < 8; i++) await frame();
				const refused = view.gpuErrors();
				if (refused.length > 0) throw new Error(refused.join("\n"));
				return pixels(device, shown.texture);
			},
			/** The page for some settings, read back; `selected`, with the scene's selection. */
			async page(settings: SketchbookSettings, selected = false, time = 0): Promise<Uint8Array> {
				// On its own paper from the one frame drawn: a paper is made a part at a time.
				await passes.papered(settings.paperType);
				const encoder = device.createCommandEncoder();
				passes.draw(
					encoder,
					from,
					target.createView(),
					settings,
					{ ...(selected ? toward : about), time },
					selected ? selection : null,
				);
				device.queue.submit([encoder.finish()]);
				return pixels(device, target);
			},
			/** The page drawn and not read back, for timing. */
			draw(
				settings: SketchbookSettings,
				selected: boolean,
				stamp?: SketchbookStamp,
				after?: (e: GPUCommandEncoder) => void,
			) {
				const encoder = device.createCommandEncoder();
				passes.draw(
					encoder,
					from,
					target.createView(),
					settings,
					about,
					selected ? selection : null,
					stamp,
				);
				after?.(encoder);
				device.queue.submit([encoder.finish()]);
			},
		};
	}

	for (const scene of scenes())
		it(`draws ${scene.name}`, { timeout: 1_200_000 }, async () => {
			const made = await drawn(scene, WIDTH, HEIGHT);
			const plain = await made.plain();
			const title = scene.own ? "A place of one's own" : scene.name;
			savePng(`${scene.name}-plain`, plain, WIDTH, HEIGHT);
			written.push({
				file: `${scene.name}-plain.png`,
				scene: title,
				shows: "The frame",
				settings: "",
			});
			const pages = new Map<string, Uint8Array>([["plain", plain]]);
			for (const variant of [
				...VARIANTS,
				...PAPER_VARIANTS,
				...LINES_AND_HATCHING,
				...LAYER_VARIANTS,
				...PALETTE_VARIANTS,
				...LIGHT_VARIANTS,
			].filter((v) => !WANTED || WANTED.some((w) => v.name.startsWith(w)))) {
				const beside = variant.settings(scene);
				const page = await made.page(
					{ ...SKETCHBOOK_DEFAULTS, ...beside },
					variant.selected,
					variant.time,
				);
				const file = `${scene.name}-${variant.name}`;
				pages.set(variant.name, page);
				savePng(file, page, WIDTH, HEIGHT);
				written.push({
					file: `${file}.png`,
					scene: title,
					shows: variant.shows,
					settings: JSON.stringify(beside),
				});
				if (variant.name !== "full") continue;
				savePng(`${scene.name}-split`, split(plain, page, WIDTH, HEIGHT), WIDTH, HEIGHT);
				written.push({
					file: `${scene.name}-split.png`,
					scene: title,
					shows: "The frame's left half, the full page's right half",
					settings: "{}",
				});
				const w = WIDTH >> 1;
				savePng(`${scene.name}-beside`, sideBySide(plain, page, WIDTH, HEIGHT), w * 2, HEIGHT >> 1);
				written.push({
					file: `${scene.name}-beside.png`,
					scene: title,
					shows: "The frame and the full page, each whole at half size",
					settings: "{}",
				});
			}
			// The papers down, the ways of laying colour across; then the edges
			// and the few of all three, in a row or two.
			const contact = (name: string, shows: string, of: string[], across: number, by: number) => {
				// Only where every page of it was drawn: SKETCHBOOK_VARIANTS may leave some out.
				if (of.some((v) => !pages.has(v))) return;
				const all = sheet(
					of.map((v) => pages.get(v) as Uint8Array),
					WIDTH,
					HEIGHT,
					across,
					by,
				);
				savePng(`${scene.name}-${name}`, all.rgba, all.width, all.height);
				written.push({ file: `${scene.name}-${name}.png`, scene: title, shows, settings: "" });
			};
			contact(
				"contact-papers",
				`Every paper (down: ${SKETCHBOOK_PAPER_TYPES.join(", ")}) in each way of laying colour (across: ${SHEET_STYLES.join(", ")}), each a quarter of its size`,
				PAPER_VARIANTS.filter((v) => v.name.startsWith("paper-")).map((v) => v.name),
				SHEET_STYLES.length,
				4,
			);
			contact(
				"contact-edges",
				`Each edge (${SKETCHBOOK_EDGE_STYLES.join(", ")}), each half its size`,
				PAPER_VARIANTS.filter((v) => v.name.startsWith("edge-")).map((v) => v.name),
				2,
				2,
			);
			contact(
				"contact-sheets",
				"A few papers, ways of laying colour and edges together, each a third of its size",
				PAPER_VARIANTS.filter((v) => v.name.startsWith("sheet-")).map((v) => v.name),
				3,
				3,
			);
			contact(
				"contact-layers",
				"The lines alone, a drawing, no lines, the colour alone (top); the lines, the hatching and the colour each half left out, and the page (bottom); each a third of its size",
				[...LAYER_VARIANTS.filter((v) => v.name.startsWith("layers-")).map((v) => v.name), "full"],
				4,
				3,
			);
			contact(
				"contact-fades",
				"EdgeFade 0, 0.15, 0.3 (top), 0.5, 0.75, 1 (bottom), each a third of its size",
				LAYER_VARIANTS.filter((v) => v.name.startsWith("fade-")).map((v) => v.name),
				3,
				3,
			);
			contact(
				"contact-shapes",
				`Each shape of edge fade (down: ${SKETCHBOOK_EDGE_FADE_SHAPES.join(", ")}) ended each way (across: ${SHAPE_EDGES.join(", ")}), each a third of its size`,
				SKETCHBOOK_EDGE_FADE_SHAPES.flatMap((shape) =>
					SHAPE_EDGES.map((edge) => `shape-${shape}-${edge}`.toLowerCase()),
				),
				SHAPE_EDGES.length,
				3,
			);
			contact(
				"contact-lines",
				"The lines: Ink (the defaults), Pencil, Charcoal above; Brush, Technical, LineDetail 0 below; each half its size",
				["full", "line-pencil", "line-charcoal", "line-brush", "line-technical", "detail-0"],
				3,
				2,
			);
			contact(
				"contact-hatching",
				"The hatching: Crosshatch (the defaults), Parallel, Stipple, Scribble above; Contour, Halftone, Woodcut, None below; each half its size",
				[
					"full",
					"hatch-parallel",
					"hatch-stipple",
					"hatch-scribble",
					"hatch-contour",
					"hatch-halftone",
					"hatch-woodcut",
					"hatch-none",
				],
				4,
				2,
			);
			contact(
				"contact-palettes",
				`Each palette (${SKETCHBOOK_PALETTES.join(", ")}) and a comic page, each a third of its size`,
				[
					"full",
					...SKETCHBOOK_PALETTES.slice(1).map((p) => `palette-${p.toLowerCase()}`),
					"comic-page",
				],
				3,
				3,
			);
			contact(
				"contact-palettes-mixed",
				"Each palette over other papers, ways of laying colour and lines: Sepia twice, Blueprint twice (top); Duotone twice, Monochrome twice (bottom); each a third of its size",
				[
					"palette-sepia-coldpress-charcoal",
					"palette-sepia-toned-pastel-torn",
					"palette-blueprint-technical",
					"palette-blueprint-flat-toned",
					"palette-duotone-teal",
					"palette-duotone-marker-hotpress",
					"palette-monochrome-newsprint-inkwash",
					"palette-monochrome-gouache-woodcut",
				],
				4,
				3,
			);
			contact(
				"contact-comic",
				"Tone sheets, a flexible nib, SpotBlacks 0.5, FocusLines 0.6 (top); the comic page, toward the selection, with no focus lines, in Sepia (bottom); each a third of its size",
				[
					"shading-screentone",
					"line-gpen",
					"spot-50",
					"focus-60",
					"comic-page",
					"comic-page-selection",
					"comic-page-drawn",
					"comic-page-sepia",
				],
				4,
				3,
			);
			contact(
				"contact-spot-focus",
				"SpotBlacks 0.25, 0.5, 0.75, 1 (top); FocusLines 0.3, 0.6, 1, and 0.6 toward the selection (bottom); each a third of its size",
				[
					"spot-25",
					"spot-50",
					"spot-75",
					"spot-100",
					"focus-30",
					"focus-60",
					"focus-100",
					"focus-selection",
				],
				4,
				3,
			);
			contact(
				"contact-light",
				"Hatched by tone (the defaults) and by light above; the same as drawings with no colour below; each half its size",
				["full", "hatchby-light", "hatchby-tone-drawing", "hatchby-light-drawing"],
				2,
				2,
			);
			contact(
				"contact-aerial",
				"AerialPerspective 0 (the defaults), 0.5 and 1, each a third of its size",
				["full", "aerial-50", "aerial-100"],
				3,
				3,
			);
			for (const viewed of [...VIEWED, ...PRESETS_VIEWED].filter(
				(v) => !WANTED || WANTED.some((w) => v.name.startsWith(w)),
			)) {
				const frame = await made.viewed({ ...EFFECT, ...viewed.effect }, !!viewed.selected);
				pages.set(viewed.name, frame);
				savePng(`${scene.name}-${viewed.name}`, frame, WIDTH, HEIGHT);
				written.push({
					file: `${scene.name}-${viewed.name}.png`,
					scene: title,
					shows: viewed.shows,
					settings: JSON.stringify(viewed.effect),
				});
			}
			contact(
				"contact-presets",
				`The frame, the effect as it is added, and each preset (${SKETCHBOOK_PRESETS.map((p) => p.name).join(", ")}), each a third of its size`,
				["plain", ...PRESETS_VIEWED.map((v) => v.name)],
				4,
				3,
			);
		});

	it.skipIf(!TIMES)("times each pass", { timeout: 1_200_000 }, async () => {
		const scene = scenes().find((s) => s.name === "tanks") ?? scenes()[0];
		if (!scene) return;
		for (const [width, height] of [
			[1920, 1080],
			[2732, 1876],
		]) {
			const made = await drawn(scene, width, height);
			const { device } = made;
			if (!device.features.has("timestamp-query")) return;
			const names = [
				"edges",
				"kept",
				"washAcross",
				"washDown",
				"page",
				"seed",
				"spreadAcross",
				"spreadDown",
			] as const;
			const queries = device.createQuerySet({ type: "timestamp", count: names.length * 2 });
			const resolved = device.createBuffer({ size: names.length * 16, usage: 0x200 | 0x04 });
			const read = device.createBuffer({ size: names.length * 16, usage: 0x08 | 0x01 });
			const stamp: SketchbookStamp = (pass) => ({
				querySet: queries,
				beginningOfPassWriteIndex: names.indexOf(pass) * 2,
				endOfPassWriteIndex: names.indexOf(pass) * 2 + 1,
			});
			const configs: [string, Partial<SketchbookSettings>, boolean?][] = [
				["lines", SKETCHBOOK_LINES_ONLY],
				["full", {}],
				["full, a selection ignored", { ignoreSelection: true }, true],
				["full, stippled", { hatchStyle: "Stipple" }],
				["full, pencil", { shadingStyle: "Pencil" }],
				["full, flat", { shadingStyle: "Flat" }],
				["full, gouache", { shadingStyle: "Gouache" }],
				["full, ink wash", { shadingStyle: "InkWash" }],
				["full, marker", { shadingStyle: "Marker" }],
				["full, pastel", { shadingStyle: "Pastel" }],
				["full, on ColdPress", { paperType: "ColdPress" }],
				["full, on HotPress", { paperType: "HotPress" }],
				["full, on Toned", { paperType: "Toned" }],
				["full, on Newsprint", { paperType: "Newsprint" }],
				["full, torn", { edgeStyle: "Torn" }],
				["full, brushed", { edgeStyle: "Brushed" }],
				["full, soft", { edgeStyle: "Soft" }],
				[
					"full, pastel on Toned, torn",
					{ shadingStyle: "Pastel", paperType: "Toned", edgeStyle: "Torn" },
				],
				[
					"full, marker on ColdPress, brushed",
					{ shadingStyle: "Marker", paperType: "ColdPress", edgeStyle: "Brushed" },
				],
				["full, thin parts as any other", { thinParts: 0 }],
				...(["Pencil", "Charcoal", "Brush", "Technical"] as const).map(
					(lineStyle): [string, Partial<SketchbookSettings>] => [
						`full, LineStyle ${lineStyle}`,
						{ lineStyle },
					],
				),
				...(["Parallel", "Scribble", "Contour", "Halftone", "Woodcut", "None"] as const).map(
					(hatchStyle): [string, Partial<SketchbookSettings>] => [
						`full, HatchStyle ${hatchStyle}`,
						{ hatchStyle },
					],
				),
				...SKETCHBOOK_PALETTES.slice(1).map((palette): [string, Partial<SketchbookSettings>] => [
					`full, Palette ${palette}`,
					{ palette },
				]),
				["full, Screentone", { shadingStyle: "Screentone" }],
				["full, LineStyle GPen", { lineStyle: "GPen" }],
				["full, SpotBlacks 0.5", { spotBlacks: 0.5 }],
				["full, FocusLines 0.6", { focusLines: 0.6 }],
				["full, FocusLines 1", { focusLines: 1 }],
				["a comic page", COMIC_PAGE],
				["a blueprint, a drafting pen", { palette: "Blueprint", lineStyle: "Technical" }],
				["the lines alone", { colorTransparency: 1, shadingTransparency: 1 }],
				["a drawing, no colour", { colorTransparency: 1 }],
				["no lines", { outlinesTransparency: 1 }],
				["every layer half left out", HALF_LAYERS],
				["full, EdgeFade 0", { edgeFade: 0 }],
				["full, EdgeFade 1", { edgeFade: 1 }],
				["full, Margins", { edgeFadeShape: "Margins" }],
				["full, Corners", { edgeFadeShape: "Corners" }],
				["full, Bands", { edgeFadeShape: "Bands" }],
				["full, HatchBy Light", { hatchBy: "Light" }],
				["full, AerialPerspective 1", { aerialPerspective: 1 }],
				["full, Boil 1", { boil: 1 }],
				[
					"full, HatchBy Light, AerialPerspective 1, Boil 1",
					{ hatchBy: "Light", aerialPerspective: 1, boil: 1 },
				],
				[
					"full, by light, aerial, boiling, stippled",
					{ hatchBy: "Light", aerialPerspective: 1, boil: 1, hatchStyle: "Stipple" },
				],
				["full, from the selection", { edgeFadeShape: "Selection" }, true],
				[
					"full, from the selection, torn, every layer half left out",
					{ ...HALF_LAYERS, edgeFadeShape: "Selection", edgeStyle: "Torn", edgeFade: 0.6 },
					true,
				],
			];
			for (const [label, beside, selected = false] of configs) {
				const settings = { ...SKETCHBOOK_DEFAULTS, ...beside };
				const washes = sketchbookWashes(settings);
				const samples: number[][] = names.map(() => []);
				for (let i = 0; i < 80; i++) {
					await made.passes.papered(settings.paperType);
					made.draw(settings, selected, stamp, (encoder) => {
						encoder.resolveQuerySet(queries, 0, names.length * 2, resolved, 0);
						encoder.copyBufferToBuffer(resolved, 0, read, 0, names.length * 16);
					});
					await read.mapAsync(0x01);
					const stamps = new BigInt64Array(read.getMappedRange().slice(0));
					read.unmap();
					// The first frames compile and warm: left out.
					if (i < 20) continue;
					names.forEach((_, k) => samples[k].push(Number(stamps[k * 2 + 1] - stamps[k * 2]) / 1e6));
				}
				const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
				// A pass not drawn leaves its queries as the last page wrote them.
				const spread = selected && settings.edgeFadeShape === "Selection";
				const masked = spread || (selected && settings.ignoreSelection);
				const ms = names.map((name, k) =>
					(!washes && name.startsWith("wash")) ||
					(!masked && name === "kept") ||
					(!spread && (name === "seed" || name.startsWith("spread")))
						? 0
						: median(samples[k]),
				);
				const show = (v: number) => (v ? v.toFixed(3) : "–");
				timings.push(
					`| ${width}×${height} | ${label} | ${ms.map(show).join(" | ")} | ${ms
						.reduce((a, b) => a + b, 0)
						.toFixed(3)} ms |`,
				);
			}
		}
	});
});

// Not gated: what the shaders are told of a frame is arithmetic, and is in the suite.
describe("sketchbookUniforms", () => {
	const eye = [3, 9, 20];
	const at = [0, 2, -5];
	const view = lookAt(eye, at);
	const vp = multiply(perspective(FOV_Y, WIDTH / HEIGHT, 0.5, 5000, true, true), view);
	const frame = { viewProjection: vp, eye, sun: [0, 1, 0], width: WIDTH, height: HEIGHT };
	const told = sketchbookUniforms(SKETCHBOOK_DEFAULTS, frame);

	it("turns a depth into one over the distance along the view", () => {
		const toward = at.map((v, a) => v - eye[a]);
		const length = Math.hypot(...toward);
		for (const distance of [2, 40, 900]) {
			const p = eye.map((v, a) => v + (toward[a] / length) * distance);
			const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
			const depth = (vp[2] * p[0] + vp[6] * p[1] + vp[10] * p[2] + vp[14]) / w;
			// To the matrix's single precision: a part in a thousand far out, and
			// the same for every pixel, so no line comes of it.
			expect((depth * told[26] + told[27]) * distance).toBeCloseTo(1, 2);
		}
	});

	it("says the angle a pixel covers", () => {
		expect(told[19]).toBeCloseTo((2 * Math.tan(FOV_Y / 2)) / HEIGHT, 6);
	});

	it("skips the wash's passes where nothing reads them", () => {
		expect(sketchbookWashes(SKETCHBOOK_DEFAULTS)).toBe(true);
		expect(sketchbookWashes({ ...SKETCHBOOK_DEFAULTS, ...SKETCHBOOK_LINES_ONLY })).toBe(false);
	});
});
