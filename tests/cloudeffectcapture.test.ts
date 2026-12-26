/**
 * Preview GlobalWind and a CloudEffect drawn on Dawn (clouds.ts, webgpu.ts's
 * ownShader): a baseplate with a cube on it under a blank place's Lighting,
 * Terrain's Clouds over it, and the fixture's hills for the shadows on
 * terrain. Without the preview and without a CloudEffect the frames are
 * rc.8's, byte for byte, and hold still as time passes; with the preview,
 * or Wind Always, the clouds drift with GlobalWind, and not with Wind Off;
 * Drift Custom moves them with no wind; Evolve changes their shapes in
 * place, Cover holding; Height moves the sheet; Shadows darken the sunlit
 * ground, parts and terrain where the clouds cross the sun. Without an
 * adapter the tests are skipped.
 *
 * CLOUDFX_OUT names a folder for the frames and the numbers. CLOUDFX_SRC
 * names another tree's src (a release candidate's, extracted), for the
 * default frames to be hashed against: only that test runs then, writing
 * `default-<CLOUDFX_TAG>.txt`.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { dawnGpu } from "./dawnGpu.js";
import { heldClock } from "./heldClock.js";

const OUT = process.env.CLOUDFX_OUT;
const ROOT = process.env.CLOUDFX_SRC ?? "../src";
const TAG = process.env.CLOUDFX_TAG ?? "branch";
const OTHER_TREE = !!process.env.CLOUDFX_SRC;
const FOV_Y = (70 * Math.PI) / 180;
const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");

// The tree's own modules, this branch's or the one named.
const from = (p: string) => import(/* @vite-ignore */ `${ROOT}/${p}`);
const { blankPlace } = await from("core/rbx/blankPlace.js");
const { qualityLevel, viewQuality } = await from("extensions/placeEditor/app/viewport/quality.js");
const { litFor, onThisDevice } = await from(
	"extensions/placeEditor/app/viewport/renderFeatures.js",
);
const { DEFAULT_RENDER } = await from("extensions/placeEditor/app/viewport/view.js");
const { readLighting } = await from("extensions/placeEditor/core/lighting.js");
const { MATERIALS } = await from("extensions/placeEditor/core/materials.js");
const { buildPlaceScene, SCENE_STRIDE } = await from("extensions/placeEditor/core/scene.js");
const { packTerrainLook, TerrainMesher, terrainLooks } = await from(
	"extensions/placeEditor/core/terrainScene.js",
);

type Camera = { eye: number[]; at: number[]; near: number; far: number; fovY: number };
// biome-ignore lint/suspicious/noExplicitAny: the other tree's types are its own.
type Lighting = any;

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
					usage: usage | 0x01,
				});
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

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

const said: string[] = [];
function note(file: string, lines: string[]): void {
	if (!OUT) return;
	mkdirSync(OUT, { recursive: true });
	writeFileSync(path.join(OUT, file), lines.join("\n"));
}

const float = (value: number): Prop => ({ type: "Float32", value });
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

/** A CloudEffect's settings by name: a string for an enum, a number for the rest. */
type EffectSettings = Record<string, string | number>;

/**
 * A blank place's Lighting (Studio's own, an Atmosphere) at `time`, with a
 * Terrain under Workspace, its Clouds (Cover `cover`, null none), GlobalWind
 * and, with `effect`, a CloudEffect in Lighting.
 */
function lightingWith(
	cover: number | null,
	opts: {
		wind?: number[];
		effect?: EffectSettings;
		time?: string;
		density?: number;
		/** No Atmosphere: far ground seen clearly, for the shadows. */
		clear?: boolean;
		/** An SSREffect in Lighting too, SmoothPlastic reflecting a little. */
		ssr?: boolean;
	} = {},
): Lighting {
	const doc = blankPlace();
	const lighting = doc.roots.find((r: RbxInstance) => r.className === "Lighting") as RbxInstance;
	if (opts.clear) lighting.children = lighting.children.filter((c) => c.className !== "Atmosphere");
	lighting.props.set("TimeOfDay", {
		type: "String",
		value: new TextEncoder().encode(opts.time ?? "14:30:00"),
	});
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	if (opts.wind) workspace.props.set("GlobalWind", { type: "Vector3", value: opts.wind });
	const terrain: RbxInstance = {
		className: "Terrain",
		name: "Terrain",
		parent: workspace,
		children: [],
		props: new Map(),
		service: false,
	};
	workspace.children.push(terrain);
	if (cover !== null) {
		const props = new Map<string, Prop>([["Cover", float(cover)]]);
		if (opts.density !== undefined) props.set("Density", float(opts.density));
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props,
			service: false,
		});
	}
	const own = (className: string, settings: EffectSettings) => {
		const attrs = Object.entries(settings).map(([name, v]) => ({
			name,
			...(typeof v === "string" ? text(v) : double(v)),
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
	};
	if (opts.ssr) own("SSREffect", { Materials: "SmoothPlastic=0.3" });
	if (opts.effect) {
		const attrs = Object.entries(opts.effect).map(([name, v]) => ({
			name,
			...(typeof v === "string" ? text(v) : double(v)),
		}));
		lighting.children.push({
			className: "Folder",
			name: "CloudEffect",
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
							{ name: ROSWAAL_CLASS_ATTRIBUTE, ...text("CloudEffect") },
							...attrs,
						]),
					},
				],
			]),
		});
	}
	return readLighting(doc);
}

/** A baseplate `size` studs across with a cube on it. */
function cubeOnBaseplate(size = 2048) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const template =
		scene.kinds.block.count > 0
			? scene.kinds.block.data.slice(0, SCENE_STRIDE)
			: new Float32Array(SCENE_STRIDE);
	const row = (s: number[], at: number[], id: number, colour: number) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = MATERIALS.findIndex((m: { name: string }) => m.name === "SmoothPlastic");
		part.set([s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]], 0);
		part.set(at, 9);
		return part;
	};
	const rows = [
		row([size, 16, size], [0, -8, 0], 9000, 0xff5b5b5b),
		row([8, 8, 8], [0, 4, -40], 9001, 0xff3c7ad0),
		row([40, 40, 40], [300, 20, 0], 9002, 0xffd0d0d0),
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

/** The fixture's hills, meshed as the worker meshes them, and their box. */
function fixtureTerrain() {
	const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
	const blocks = [...mesher.blocks.keys()].flatMap((k: any) => mesher.mesh(k) ?? []);
	const min = [0, 1, 2].map((a) => Math.min(...blocks.map((b: { min: number[] }) => b.min[a])));
	const max = [0, 1, 2].map((a) => Math.max(...blocks.map((b: { max: number[] }) => b.max[a])));
	return { blocks, min, max };
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const HIGH = camera([0, 800, 0], [1000, 950, 0]);
const LOW = camera([0, 6, 0], [0, 30, -60]);
const SUNWARD = camera([0, 800, 0], [-912, 1050, -399]);
/** Over the baseplate, looking down at it: the ground and the parts, for the shadows. */
const DOWN = camera([-1800, 1300, -1800], [900, 0, 900]);

/** Rows `y0` to `y1` of a frame, as a mask. */
function rows(width: number, height: number, y0: number, y1: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	for (let y = Math.round(height * y0); y < Math.round(height * y1); y++)
		mask.fill(1, y * width, (y + 1) * width);
	return mask;
}

/** The share of a mask's pixels that are cloud: far less saturated than the clear sky. */
function cloudShare(rgba: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let cloud = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
		const hi = Math.max(r, g, b);
		n++;
		if ((hi - Math.min(r, g, b)) / Math.max(hi, 1) < 0.3) cloud++;
	}
	return cloud / Math.max(1, n);
}

/** Mean luminance over a mask, 0 to 1. */
function luminance(rgba: Uint8Array, mask: Uint8Array): number {
	let sum = 0;
	let n = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		sum += (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
		n++;
	}
	return sum / Math.max(1, n);
}

/** The share of a mask's pixels that differ between two frames. */
function changed(a: Uint8Array, b: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let d = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		n++;
		if (
			Math.abs(a[i * 4] - b[i * 4]) +
				Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) +
				Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) >
			6
		)
			d++;
	}
	return d / Math.max(1, n);
}

/**
 * The layer pass's GPU time, ms, median of 60, by timestamps (as
 * cloudscapture.test.ts times it): with and without Evolve's reads, at the
 * view's half size (Cloud detail). Each pass draws its triangle 40 times.
 */
async function layerCost(view: unknown, w: number, h: number): Promise<string[]> {
	const inner = view as {
		device: GPUDevice;
		bind: GPUBindGroup;
		cloudPipes: Record<string, GPURenderPipeline | undefined>;
		clouds: { layerGroup: GPUBindGroup };
	};
	const d = inner.device;
	if (!d.features.has("timestamp-query")) return ["no timestamps on this adapter"];
	const set = d.createQuerySet({ type: "timestamp", count: 2 });
	const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
	const read = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
	const out: string[] = [];
	for (const [lw, lh] of [
		[w, h],
		[1920, 1080],
	]) {
		const target = d.createTexture({
			size: [Math.ceil(lw / 2), Math.ceil(lh / 2)],
			format: "rgba8unorm",
			usage: 0x10,
		});
		const time = async (pipe: GPURenderPipeline | undefined) => {
			if (!pipe) return Number.NaN;
			const times: number[] = [];
			for (let k = 0; k < 60; k++) {
				const e = d.createCommandEncoder();
				const pass = e.beginRenderPass({
					timestampWrites: { querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
					colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
				});
				pass.setPipeline(pipe);
				pass.setBindGroup(0, inner.bind);
				pass.setBindGroup(1, inner.clouds.layerGroup);
				for (let r = 0; r < 40; r++) pass.draw(3);
				pass.end();
				e.resolveQuerySet(set, 0, 2, resolve, 0);
				e.copyBufferToBuffer(resolve, 0, read, 0, 16);
				d.queue.submit([e.finish()]);
				await read.mapAsync(0x01);
				const t = new BigUint64Array(read.getMappedRange().slice(0));
				read.unmap();
				times.push(Number(t[1] - t[0]) / 1e6 / 40);
			}
			times.sort((a, b) => a - b);
			return times[30];
		};
		const plain = await time(inner.cloudPipes.layer);
		const evolving = await time(inner.cloudPipes.layerEvolve);
		const flat = await time(inner.cloudPipes.flat);
		const flatEvolving = await time(inner.cloudPipes.flatEvolve);
		out.push(
			`layer at ${lw}x${lh}: detail ${plain.toFixed(3)} ms, with Evolve ${evolving.toFixed(3)} ms; quarter ${flat.toFixed(3)}, with Evolve ${flatEvolving.toFixed(3)}`,
		);
		target.destroy();
	}
	return out;
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

describe.skipIf(!found)("Preview GlobalWind and a CloudEffect on Dawn", () => {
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

	async function viewOf(width: number, height: number, level = 21, baseplate = 2048) {
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = cubeOnBaseplate(baseplate);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as {
			building: Set<string>;
			clouds?: { ready(made: () => void): boolean };
			cloudsFrom: number;
		};
		const made = performance.now();
		/** Seconds since the view was made, as the clouds count them: set, not waited for. */
		const at = (seconds: number) => {
			inner.cloudsFrom = performance.now() - seconds * 1000;
		};
		const frame = async (c: Camera) => {
			view.draw(c, false);
			await view.settled();
		};
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		/**
		 * Frames under `lighting` as the view is given it (Roswaal's objects
		 * on, the preview as said) at each of `times`, seconds, from `pose`.
		 */
		const run = async (
			lighting: Lighting,
			pose: Camera,
			times: number[] = [0],
			preview = false,
		): Promise<Uint8Array[]> => {
			view.setLighting(litFor(lighting, features, true, true, preview));
			at(0);
			for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 2000 && lighting.clouds && !inner.clouds?.ready(() => undefined); i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 5));
			}
			// What the noise asks for once made: the shadows' pipelines, and Evolve's.
			for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			await view.pipelinesReady();
			for (let i = 0; i < 8; i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			const frames: Uint8Array[] = [];
			for (const t of times) {
				await heldClock(async () => {
					at(t);
					await frame(pose);
					await frame(pose);
				});
				frames.push(await read());
			}
			return frames;
		};
		void made;
		return { view, features, run, inner };
	}

	it("draws the default frames as rc.8 did, still as time passes, the preview off and no CloudEffect", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const wind = [20, 0, 10];
		for (const [name, lit, pose] of [
			["none-high", lightingWith(null, { wind }), HIGH],
			["none-low", lightingWith(null, { wind }), LOW],
			["c0.7-high", lightingWith(0.7, { wind }), HIGH],
			["c0.7-low", lightingWith(0.7, { wind }), LOW],
			["c0.9-high", lightingWith(0.9, { wind }), HIGH],
			["c0.7-sunward", lightingWith(0.7, { wind, time: "17:36:00" }), SUNWARD],
			["c0.7-down", lightingWith(0.7, { wind }), DOWN],
		] as const) {
			const [now, later] = await v.run(lit, pose, [0, 60]);
			lines.push(`${name}: ${hash(now)} later ${hash(later)}`);
			savePng(`default-${TAG}-${name}`, now, w, h);
			// Still: GlobalWind moves them only with the preview.
			expect(hash(later)).toBe(hash(now));
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note(`default-${TAG}.txt`, lines);
	});

	it.skipIf(OTHER_TREE)(
		"drifts with GlobalWind under the preview or Wind Always, not with Wind Off, and by Drift Custom",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const sky = rows(w, h, 0, 0.5);
			const wind = [20, 0, 10];
			const cases: [string, Lighting, boolean, boolean][] = [
				["preview-off", lightingWith(0.7, { wind }), false, false],
				["preview-on", lightingWith(0.7, { wind }), true, true],
				["wind-off-preview-on", lightingWith(0.7, { wind, effect: { Wind: "Off" } }), true, false],
				[
					"wind-always-preview-off",
					lightingWith(0.7, { wind, effect: { Wind: "Always" } }),
					false,
					true,
				],
				[
					"drift-custom-no-wind",
					lightingWith(0.7, { effect: { Drift: "Custom", Speed: 40, Direction: 90 } }),
					false,
					true,
				],
			];
			for (const [name, lit, preview, moves] of cases) {
				const [a, b] = await v.run(lit, HIGH, [0, 60], preview);
				const share = changed(a, b, sky);
				lines.push(`${name}: sky pixels changed over 60 s ${share.toFixed(3)}`);
				savePng(`wind-${name}-0s`, a, w, h);
				savePng(`wind-${name}-60s`, b, w, h);
				if (moves) expect(share, name).toBeGreaterThan(0.05);
				else expect(hash(b), name).toBe(hash(a));
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("wind.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"changes shapes in place with Evolve, Cover holding, and moves the sheet by Height",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const sky = rows(w, h, 0, 0.5);
			const times = [0, 2.5, 5, 7.5, 10, 20];
			const evolving = await v.run(lightingWith(0.7, { effect: { Evolve: 1 } }), HIGH, times);
			const [still] = await v.run(lightingWith(0.7), HIGH);
			const shares = evolving.map((f) => cloudShare(f, sky));
			lines.push(`Evolve 1, still sky's cloud share ${cloudShare(still, sky).toFixed(3)}`);
			evolving.forEach((f, k) => {
				savePng(`evolve-${times[k]}s`, f, w, h);
				lines.push(
					`  at ${times[k]} s: share ${shares[k].toFixed(3)}, changed from 0 s ${changed(evolving[0], f, sky).toFixed(3)}`,
				);
			});
			// Starts as the sky without it, then changes; as cloudy throughout.
			expect(changed(still, evolving[0], sky)).toBeLessThan(0.01);
			expect(changed(evolving[0], evolving[2], sky)).toBeGreaterThan(0.05);
			for (const s of shares) expect(Math.abs(s - shares[0])).toBeLessThan(0.12);
			lines.push(...(await layerCost(v.view, w, h)));
			for (const [height, name] of [
				[-12000, "low"],
				[15000, "high"],
			] as const) {
				const [f] = await v.run(lightingWith(0.7, { effect: { Height: height } }), HIGH);
				savePng(`height-${name}`, f, w, h);
				const c = changed(still, f, sky);
				lines.push(`Height ${height}: sky changed from the default ${c.toFixed(3)}`);
				expect(c).toBeGreaterThan(0.05);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("evolve-height.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"darkens the sunlit ground, parts and terrain under the clouds with Shadows, and costs what the budget allows",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h, 21, 8192);
			const ground = rows(w, h, 0.35, 1);
			const drifting = { Drift: "Custom", Speed: 25, Direction: 30 };
			const times = [0, 40, 80, 120, 160, 200];
			const bare = await v.run(lightingWith(0.7, { effect: drifting, clear: true }), DOWN, times);
			const shaded = await v.run(
				lightingWith(0.7, { effect: { ...drifting, Shadows: 1 }, clear: true }),
				DOWN,
				times,
			);
			let darkest = 1;
			times.forEach((t, k) => {
				const drop = 1 - luminance(shaded[k], ground) / luminance(bare[k], ground);
				darkest = Math.min(darkest, 1 - drop);
				lines.push(
					`parts at ${t} s: ground luminance ${luminance(bare[k], ground).toFixed(4)} -> ${luminance(shaded[k], ground).toFixed(4)} (${(drop * 100).toFixed(1)}% darker), pixels changed ${changed(bare[k], shaded[k], ground).toFixed(3)}`,
				);
				savePng(`shadows-parts-${t}s`, shaded[k], w, h);
				savePng(`shadows-parts-${t}s-none`, bare[k], w, h);
			});
			note("shadows.txt", lines);
			// Shadows somewhere, never lighter, and moving with the drift.
			expect(darkest).toBeLessThan(0.97);
			times.forEach((_, k) =>
				expect(luminance(shaded[k], ground)).toBeLessThanOrEqual(luminance(bare[k], ground) + 1e-6),
			);
			expect(changed(shaded[0], shaded[3], ground)).toBeGreaterThan(0.01);
			// Below Level 10 (no Cloud detail): none.
			const low = await viewOf(w, h, 8, 8192);
			const [l0] = await low.run(lightingWith(0.7, { effect: drifting, clear: true }), DOWN, [120]);
			const [l1] = await low.run(
				lightingWith(0.7, { effect: { ...drifting, Shadows: 1 }, clear: true }),
				DOWN,
				[120],
			);
			// The ground alone: the sky drifts on between the two by the clock's few ms.
			const unshaded = changed(l0, l1, ground);
			lines.push(`Level 8: ground pixels changed by Shadows ${unshaded.toFixed(4)}`);
			expect(unshaded).toBeLessThan(0.001);
			low.view.destroy();
			await low.view.gone();

			// With an SSREffect too: its pipelines and group with the shadows' noise.
			const [both] = await v.run(
				lightingWith(0.7, { effect: { ...drifting, Shadows: 1 }, clear: true, ssr: true }),
				DOWN,
				[120],
			);
			const [ssrOnly] = await v.run(
				lightingWith(0.7, { effect: drifting, clear: true, ssr: true }),
				DOWN,
				[120],
			);
			savePng("shadows-with-ssr-120s", both, w, h);
			const modules = [
				...(v.inner as unknown as { ownModules: Map<string, unknown> }).ownModules.keys(),
			];
			lines.push(`own modules built: ${modules.join("; ")}`);
			lines.push(
				`with an SSREffect at 120 s: ground ${(100 * (1 - luminance(both, ground) / luminance(ssrOnly, ground))).toFixed(1)}% darker with Shadows`,
			);
			note("shadows.txt", lines);
			expect(
				modules.some((k) => k.endsWith("true true")),
				modules.join("; "),
			).toBe(true);
			expect(luminance(both, ground)).toBeLessThan(luminance(ssrOnly, ground));
			expect(v.view.gpuErrors()).toEqual([]);

			// Terrain: the fixture's hills, looked at from above.
			const terrain = fixtureTerrain();
			const centre = terrain.min.map((x, a) => (x + terrain.max[a]) / 2);
			lines.push(`terrain box ${terrain.min.map(Math.round)} to ${terrain.max.map(Math.round)}`);
			const over = camera(
				[centre[0] + 260, terrain.max[1] + 220, centre[2] + 260],
				[centre[0], terrain.min[1], centre[2]],
			);
			v.view.setTerrain(terrain.blocks);
			const terrainTimes = [0, 30, 60, 90, 120, 150];
			const tb = await v.run(
				lightingWith(0.7, { effect: drifting, clear: true }),
				over,
				terrainTimes,
			);
			const ts = await v.run(
				lightingWith(0.7, { effect: { ...drifting, Shadows: 1 }, clear: true }),
				over,
				terrainTimes,
			);
			const whole = rows(w, h, 0, 1);
			let deepest = 0;
			terrainTimes.forEach((t, k) => {
				const drop = 1 - luminance(ts[k], whole) / luminance(tb[k], whole);
				deepest = Math.max(deepest, drop);
				lines.push(`terrain at ${t} s: ${(drop * 100).toFixed(1)}% darker`);
				savePng(`shadows-terrain-${t}s`, ts[k], w, h);
				savePng(`shadows-terrain-${t}s-none`, tb[k], w, h);
			});
			expect(deepest).toBeGreaterThan(0.03);
			v.view.setTerrain([]);

			// The cost: the scene's GPU time with Shadows against without, 1080p.
			const big = await viewOf(1920, 1080, 21, 8192);
			const timed = async (lit: Lighting) => {
				await big.run(lit, DOWN, [40]);
				const times_: number[] = [];
				const nudge = camera([DOWN.eye[0] + 0.01, DOWN.eye[1], DOWN.eye[2]], DOWN.at);
				for (let k = 0; k < 80; k++) {
					big.view.draw(k % 2 ? DOWN : nudge, false);
					await big.view.settled();
					await new Promise((done) => setTimeout(done, 2));
					const gpu = big.view.stats().gpu;
					if (k > 20 && gpu) times_.push(gpu.scene);
				}
				times_.sort((a, b) => a - b);
				return times_[Math.floor(times_.length / 2)] ?? Number.NaN;
			};
			const without = await timed(lightingWith(0.7, { effect: drifting }));
			const withShadows = await timed(lightingWith(0.7, { effect: { ...drifting, Shadows: 1 } }));
			lines.push(
				`1080p scene pass, median: without ${without.toFixed(3)} ms, with Shadows ${withShadows.toFixed(3)} ms (+${(withShadows - without).toFixed(3)})`,
			);
			expect(big.view.gpuErrors()).toEqual([]);
			big.view.destroy();
			await big.view.gone();
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("shadows.txt", lines);
		},
	);
});
void said;
