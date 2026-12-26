/**
 * CloudLayers drawn on Dawn (clouds.ts's fsCloudSheet, cloudsGpu.ts): a
 * baseplate under a blank place's Lighting, Terrain's Clouds thin enough to
 * leave the sky to the layers, and a CloudEffect holding them. Each
 * CloudType alone; a stack of three; sunset colours over grey bases; Preview
 * GlobalWind and a Drift moving them; Level 8's quarter size; a disabled
 * layer drawing what none does; the cap; and their cost a layer. Without
 * an adapter the tests are skipped.
 *
 * CLOUDLAYER_OUT names a folder for the frames and the numbers.
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { dawnGpu } from "./dawnGpu.js";
import { heldClock } from "./heldClock.js";

const OUT = process.env.CLOUDLAYER_OUT;
const ROOT = "../src";
const FOV_Y = (70 * Math.PI) / 180;

// The tree's own modules.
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

const bool = (b: boolean) => ({ type: 0x03, value: Uint8Array.of(b ? 1 : 0) });
const color3 = (rgb: readonly number[]) => {
	const out = new Uint8Array(12);
	const view = new DataView(out.buffer);
	rgb.forEach((c, k) => {
		view.setFloat32(k * 4, c / 255, true);
	});
	return { type: 0x0f, value: out };
};

/** A Roswaal object's settings by name: a string for an enum, a boolean, a colour, a number for the rest. */
type Settings = Record<string, string | number | boolean | readonly number[]>;

function roswaalFolder(className: string, settings: Settings, parent: RbxInstance): RbxInstance {
	const attrs = Object.entries(settings).map(([name, v]) => ({
		name,
		...(typeof v === "string"
			? text(v)
			: typeof v === "boolean"
				? bool(v)
				: typeof v === "number"
					? double(v)
					: color3(v)),
	}));
	const inst: RbxInstance = {
		className: "Folder",
		name: className,
		parent,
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
	};
	parent.children.push(inst);
	return inst;
}

/**
 * A blank place's Lighting (Studio's own, an Atmosphere) at `time`, with a
 * Terrain under Workspace, its Clouds at Cover `cover`, GlobalWind, and a
 * CloudEffect (`effect` its settings) in Lighting holding `layers`.
 */
function lightingWith(
	cover: number,
	opts: {
		layers?: Settings[];
		effect?: Settings;
		wind?: number[];
		time?: string;
		density?: number;
		/** No Atmosphere: far ground seen clearly, for the shadows. */
		clear?: boolean;
		/** A WeatherEffect in Lighting too, its settings. */
		weather?: Settings;
		/** No Clouds under Terrain at all. */
		noClouds?: boolean;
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
	const props = new Map<string, Prop>([["Cover", float(cover)]]);
	if (opts.density !== undefined) props.set("Density", float(opts.density));
	if (!opts.noClouds)
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props,
			service: false,
		});
	if (opts.effect || opts.layers) {
		const effect = roswaalFolder("CloudEffect", opts.effect ?? {}, lighting);
		for (const layer of opts.layers ?? []) roswaalFolder("CloudLayer", layer, effect);
	}
	if (opts.weather) roswaalFolder("WeatherEffect", opts.weather, lighting);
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

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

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

/** Thirty degrees up towards +X, and along the horizon. */
const UP = camera([0, 10, 0], [1000, 600, 300]);
const HORIZON = camera([0, 10, 0], [1000, 90, -200]);
/** Over the baseplate, looking down at it, for the shadows. */
const DOWN = camera([-1800, 1300, -1800], [900, 0, 900]);
/** Towards the low sun at 17:50. */
const SUNSET = camera([0, 10, 0], [-912, 260, -399]);

/** The mean of the largest channel difference over a mask, 0 to 255: how far two frames differ. */
function meanDiff(a: Uint8Array, b: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let sum = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		n++;
		sum += Math.max(
			Math.abs(a[i * 4] - b[i * 4]),
			Math.abs(a[i * 4 + 1] - b[i * 4 + 1]),
			Math.abs(a[i * 4 + 2] - b[i * 4 + 2]),
		);
	}
	return sum / Math.max(1, n);
}

/** Mean red less blue over a mask, 0 to 1: how warm. */
function warmth(rgba: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let sum = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		n++;
		sum += (rgba[i * 4] - rgba[i * 4 + 2]) / 255;
	}
	return sum / Math.max(1, n);
}

/** The view's innards the costs are timed with. */
type Inner = {
	device: GPUDevice;
	bind: GPUBindGroup;
	cloudPipes: Record<string, GPURenderPipeline | undefined>;
	cloudStackPipes: Map<string, GPURenderPipeline>;
	clouds: { layerGroup: GPUBindGroup; sheets: { group: GPUBindGroup }[] };
};

/**
 * The clouds' pass's GPU time, ms, median of 40 by timestamps: the Clouds'
 * sheet alone, and with 1 to 5 CloudLayers over it, each stack drawn ten
 * times a pass, into a texture of the layer's size for a view `w` by `h`
 * (`detail`: half size, else a quarter).
 */
async function stackCost(view: unknown, sizes: number[][], detail: boolean): Promise<string[]> {
	const inner = view as Inner;
	const d = inner.device;
	if (!d.features.has("timestamp-query")) return ["no timestamps on this adapter"];
	const set = d.createQuerySet({ type: "timestamp", count: 2 });
	const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
	const read = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
	const out: string[] = [];
	const plain = detail ? inner.cloudPipes.layer : inner.cloudPipes.flat;
	const base = inner.cloudStackPipes.get(`base ${detail} false`);
	const sheet = inner.cloudStackPipes.get(`sheet ${detail}`);
	if (!plain || !base || !sheet) return [`no pipelines for detail ${detail}`];
	for (const [w, h] of sizes) {
		const step = detail ? 2 : 4;
		const target = d.createTexture({
			size: [Math.ceil(w / step), Math.ceil(h / step)],
			format: "rgba8unorm",
			usage: 0x10,
		});
		const time = async (layers: number) => {
			const times: number[] = [];
			for (let k = 0; k < 40; k++) {
				const e = d.createCommandEncoder();
				const pass = e.beginRenderPass({
					timestampWrites: { querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
					colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }],
				});
				pass.setBindGroup(0, inner.bind);
				for (let r = 0; r < 10; r++) {
					pass.setPipeline(layers === 0 ? plain : base);
					pass.setBindGroup(1, inner.clouds.layerGroup);
					pass.draw(3);
					for (let l = 0; l < layers; l++) {
						pass.setPipeline(sheet);
						pass.setBindGroup(1, inner.clouds.sheets[l].group);
						pass.draw(3);
					}
				}
				pass.end();
				e.resolveQuerySet(set, 0, 2, resolve, 0);
				e.copyBufferToBuffer(resolve, 0, read, 0, 16);
				d.queue.submit([e.finish()]);
				await read.mapAsync(0x01);
				const t = new BigUint64Array(read.getMappedRange().slice(0));
				read.unmap();
				times.push(Number(t[1] - t[0]) / 1e6 / 10);
			}
			times.sort((a, b) => a - b);
			return times[20];
		};
		const costs: number[] = [];
		for (let layers = 0; layers <= 5; layers++) costs.push(await time(layers));
		out.push(
			`${detail ? "half" : "quarter"} size for ${w}x${h}: the Clouds alone ${costs[0].toFixed(3)} ms; with 1-5 layers ${costs
				.slice(1)
				.map((c) => c.toFixed(3))
				.join(", ")} ms (a layer ~${((costs[5] - costs[0]) / 5).toFixed(3)} ms)`,
		);
		target.destroy();
	}
	return out;
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

const TYPES = [
	"Cumulus",
	"Stratocumulus",
	"Stratus",
	"Altocumulus",
	"Cirrus",
	"Cirrostratus",
] as const;

describe.skipIf(!found)("CloudLayers on Dawn", () => {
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
			// The layers' pipelines, asked once the noise is made: built away from the frames.
			const stacked = inner as unknown as {
				cloudStackPipes: Map<string, unknown>;
				cloudStackAsked: Set<string>;
			};
			for (
				let i = 0;
				i < 4000 && stacked.cloudStackPipes.size < stacked.cloudStackAsked.size;
				i++
			) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 5));
			}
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

	it("draws a CloudEffect's layer with no Clouds under Terrain, and with them clear", {
		timeout: 900_000,
	}, async () => {
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const sky = rows(w, h, 0, 0.75);
		const [bare] = await v.run(lightingWith(0, { noClouds: true }), UP);
		const layer = { layers: [{ CloudType: "Cumulus", Cover: 0.7 }] };
		const [alone] = await v.run(lightingWith(0, { ...layer, noClouds: true }), UP);
		const [clear] = await v.run(lightingWith(0, layer), UP);
		savePng("no-clouds-layer", alone, w, h);
		const said = `layer with no Clouds: changed ${changed(bare, alone, sky).toFixed(3)}, share ${cloudShare(alone, sky).toFixed(3)}; over clear Clouds: changed ${changed(bare, clear, sky).toFixed(3)}`;
		note("no-clouds.txt", [said]);
		// It was left out before rc.23: nothing changed from the bare sky.
		expect(changed(bare, alone, sky), said).toBeGreaterThan(0.1);
		expect(changed(bare, clear, sky), said).toBeGreaterThan(0.1);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("draws each CloudType alone, each its own look", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const sky = rows(w, h, 0, 0.75);
		const [bare] = await v.run(lightingWith(0.3), UP);
		savePng("type-none", bare, w, h);
		const frames: Uint8Array[] = [];
		for (const type of TYPES) {
			const [up] = await v.run(lightingWith(0.3, { layers: [{ CloudType: type }] }), UP);
			const [far] = await v.run(lightingWith(0.3, { layers: [{ CloudType: type }] }), HORIZON);
			savePng(`type-${type}`, up, w, h);
			savePng(`type-${type}-horizon`, far, w, h);
			frames.push(up);
			lines.push(
				`${type}: changed from none ${changed(bare, up, sky).toFixed(3)}, cloud share ${cloudShare(up, sky).toFixed(3)}, luminance ${luminance(up, sky).toFixed(3)} (none ${luminance(bare, sky).toFixed(3)})`,
			);
			expect(changed(bare, up, sky), type).toBeGreaterThan(0.1);
		}
		// The thin ice cloud about the sun: its brightness, and Cirrostratus's ring.
		for (const type of ["Cirrus", "Cirrostratus"] as const) {
			const lit = lightingWith(0.3, { layers: [{ CloudType: type, Cover: 0.7 }] });
			const sun = lit.sun as number[];
			const pose = camera([0, 10, 0], [sun[0] * 1000, 10 + sun[1] * 1000, sun[2] * 1000]);
			const [f] = await v.run(lit, pose);
			savePng(`type-${type}-sun`, f, w, h);
		}
		// No two alike.
		for (let a = 0; a < frames.length; a++)
			for (let b = a + 1; b < frames.length; b++)
				expect(changed(frames[a], frames[b], sky), `${TYPES[a]} ${TYPES[b]}`).toBeGreaterThan(0.1);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("types.txt", lines);
	});

	it("stacks layers lower over higher, draws a disabled one as none, and the first five alone", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const sky = rows(w, h, 0, 0.75);
		const stack = [
			{ CloudType: "Stratus", Cover: 0.45 },
			{ CloudType: "Altocumulus", Cover: 0.6 },
			{ CloudType: "Cirrus", Cover: 0.65 },
		];
		const [up] = await v.run(lightingWith(0.3, { layers: stack }), UP);
		const [far] = await v.run(lightingWith(0.3, { layers: stack }), HORIZON);
		savePng("stack", up, w, h);
		savePng("stack-horizon", far, w, h);
		const withBase = await v.run(lightingWith(0.62, { layers: stack }), UP);
		savePng("stack-with-clouds", withBase[0], w, h);
		// A disabled layer, or an empty CloudEffect: as the Clouds alone.
		const [alone] = await v.run(lightingWith(0.7), UP);
		const [off] = await v.run(lightingWith(0.7, { layers: [{ Enabled: false }] }), UP);
		const [empty] = await v.run(lightingWith(0.7, { effect: {} }), UP);
		lines.push(
			`Clouds alone ${hash(alone)}, with a disabled layer ${hash(off)}, an empty CloudEffect ${hash(empty)}`,
		);
		expect(hash(off)).toBe(hash(alone));
		expect(hash(empty)).toBe(hash(alone));
		// Six: the sixth is not drawn on a desktop; three on a touch screen.
		const six = TYPES.map((CloudType) => ({ CloudType, Cover: 0.5 }));
		const [all] = await v.run(lightingWith(0.3, { layers: six }), UP);
		const [five] = await v.run(lightingWith(0.3, { layers: six.slice(0, 5) }), UP);
		lines.push(`six layers ${hash(all)}, the first five ${hash(five)}`);
		expect(hash(all)).toBe(hash(five));
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		WebGpuView.cloudLayers = 3;
		const [capped] = await v.run(lightingWith(0.3, { layers: six }), UP);
		const [three] = await v.run(lightingWith(0.3, { layers: six.slice(0, 3) }), UP);
		WebGpuView.cloudLayers = 5;
		lines.push(`six capped at three ${hash(capped)}, the first three ${hash(three)}`);
		expect(hash(capped)).toBe(hash(three));
		expect(changed(all, capped, sky)).toBeGreaterThan(0.01);
		savePng("cap-five", all, w, h);
		savePng("cap-three", capped, w, h);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("stack.txt", lines);
	});

	it("colours sunlit tops by Color and undersides by ShadeColor", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const sky = rows(w, h, 0, 0.75);
		const sunset = {
			OverrideColor: true,
			Color: [255, 150, 92],
			OverrideShadeColor: true,
			ShadeColor: [104, 106, 122],
		};
		for (const type of ["Cumulus", "Stratocumulus", "Altocumulus"]) {
			const plain = { CloudType: type, Cover: 0.7 };
			const [a] = await v.run(lightingWith(0.3, { layers: [plain], time: "17:50:00" }), SUNSET);
			const [b] = await v.run(
				lightingWith(0.3, { layers: [{ ...plain, ...sunset }], time: "17:50:00" }),
				SUNSET,
			);
			const [c] = await v.run(lightingWith(0.3, { layers: [{ ...plain, ...sunset }] }), UP);
			savePng(`colour-${type}-default`, a, w, h);
			savePng(`colour-${type}-sunset`, b, w, h);
			savePng(`colour-${type}-sunset-noon`, c, w, h);
			lines.push(
				`${type}: warmth ${warmth(a, sky).toFixed(3)} -> ${warmth(b, sky).toFixed(3)}, luminance ${luminance(a, sky).toFixed(3)} -> ${luminance(b, sky).toFixed(3)}`,
			);
			expect(warmth(b, sky)).toBeGreaterThan(warmth(a, sky));
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("colours.txt", lines);
	});

	it("drifts with the preview, by its Wind and Drift, without shimmer", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const sky = rows(w, h, 0, 0.75);
		const wind = [20, 0, 10];
		const still = { Wind: "Off" };
		const cases: [string, Lighting, boolean, boolean][] = [
			["preview-off", lightingWith(0.3, { wind, effect: still, layers: [{}] }), false, false],
			["preview-on", lightingWith(0.3, { wind, effect: still, layers: [{}] }), true, true],
			[
				"wind-off-preview-on",
				lightingWith(0.3, { wind, effect: still, layers: [{ Wind: "Off" }] }),
				true,
				false,
			],
			[
				"drift-custom",
				lightingWith(0.3, {
					effect: still,
					layers: [{ CloudType: "Cirrus", Drift: "Custom", Speed: 30, Direction: 45 }],
				}),
				false,
				true,
			],
		];
		for (const [name, lit, preview, moves] of cases) {
			const [a, b] = await v.run(lit, UP, [0, 30], preview);
			const share = changed(a, b, sky);
			lines.push(`${name}: sky pixels changed over 30 s ${share.toFixed(3)}`);
			savePng(`motion-${name}-0s`, a, w, h);
			savePng(`motion-${name}-30s`, b, w, h);
			if (moves) expect(share, name).toBeGreaterThan(0.05);
			else expect(hash(b), name).toBe(hash(a));
		}
		// A frame apart at 60 Hz, drifting: barely a change, and none in a flicker.
		for (const type of TYPES) {
			const lit = lightingWith(0.3, {
				effect: still,
				layers: [{ CloudType: type, Drift: "Custom", Speed: 30, Direction: 20 }],
			});
			const times = [10, 10 + 1 / 60, 10 + 2 / 60];
			const [f0, f1, f2] = await v.run(lit, UP, times);
			const step = meanDiff(f0, f1, sky);
			// Shimmer would make the second step undo the first: compare the two steps' sum.
			const over = meanDiff(f0, f2, sky);
			lines.push(
				`${type} drifting, a frame apart: mean difference ${step.toFixed(3)} of 255, two frames ${over.toFixed(3)}`,
			);
			expect(step).toBeLessThan(1.5);
			expect(over).toBeGreaterThanOrEqual(step * 0.9);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("motion.txt", lines);
	});

	it("casts the densest low layer's shadows beside the Clouds' with Shadows", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h, 21, 8192);
		const ground = rows(w, h, 0.35, 1);
		const effect = { Shadows: 1, Wind: "Off" };
		const layer = {
			CloudType: "Stratocumulus",
			Cover: 0.55,
			Drift: "Custom",
			Speed: 5,
			Direction: 30,
		};
		const times = [0, 15, 30];
		const none = await v.run(lightingWith(0.3, { effect, clear: true }), DOWN, times);
		const unshaded = await v.run(
			lightingWith(0.3, { effect: { Wind: "Off" }, layers: [layer], clear: true }),
			DOWN,
			times,
		);
		const shaded = await v.run(
			lightingWith(0.3, { effect, layers: [layer], clear: true }),
			DOWN,
			times,
		);
		times.forEach((t, k) => {
			lines.push(
				`at ${t} s: ground luminance, Clouds' shadows alone ${luminance(none[k], ground).toFixed(4)}, the layer's without Shadows ${luminance(unshaded[k], ground).toFixed(4)}, with ${luminance(shaded[k], ground).toFixed(4)}`,
			);
			savePng(`shadows-layer-${t}s`, shaded[k], w, h);
			savePng(`shadows-layer-${t}s-none`, unshaded[k], w, h);
		});
		note("shadows.txt", lines);
		times.forEach((_, k) =>
			expect(luminance(shaded[k], ground)).toBeLessThan(luminance(unshaded[k], ground) * 0.98),
		);
		// The layer's shadows drift with it.
		expect(changed(shaded[0], shaded[2], ground)).toBeGreaterThan(0.01);
		// A veil casts none.
		const veil = { CloudType: "Cirrostratus", Cover: 0.9 };
		const [a] = await v.run(
			lightingWith(0.3, { effect: { Wind: "Off" }, layers: [veil], clear: true }),
			DOWN,
		);
		const [b] = await v.run(lightingWith(0.3, { effect, layers: [veil], clear: true }), DOWN);
		const [c] = await v.run(lightingWith(0.3, { effect, clear: true }), DOWN);
		lines.push(
			`a veil: ground ${luminance(a, ground).toFixed(4)} -> ${luminance(b, ground).toFixed(4)}, the Clouds' alone ${luminance(c, ground).toFixed(4)}`,
		);
		expect(changed(b, c, ground)).toBeLessThan(0.001);
		// With a WeatherEffect's wet ground too: its words after the shadows' room, both drawn.
		const weather = { Wetness: 1 };
		const [wet] = await v.run(
			lightingWith(0.3, { effect: { Wind: "Off" }, layers: [layer], clear: true, weather }),
			DOWN,
		);
		const [wetShaded] = await v.run(
			lightingWith(0.3, { effect, layers: [layer], clear: true, weather }),
			DOWN,
		);
		savePng("shadows-layer-weather", wetShaded, w, h);
		lines.push(
			`with a WeatherEffect: ground ${luminance(wet, ground).toFixed(4)} -> ${luminance(wetShaded, ground).toFixed(4)}`,
		);
		expect(luminance(wetShaded, ground)).toBeLessThan(luminance(wet, ground) * 0.98);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note("shadows.txt", lines);
	});

	it("draws them at a quarter size below Level 10, and costs what the budget allows", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const sky = rows(w, h, 0, 0.75);
		const stack = TYPES.slice(0, 5).map((CloudType) => ({ CloudType, Cover: 0.55 }));
		const high = await viewOf(w, h, 21);
		const [a] = await high.run(lightingWith(0.6, { layers: stack }), UP);
		lines.push(
			...(await stackCost(
				high.view,
				[
					[1920, 1080],
					[2732, 2048],
				],
				true,
			)),
		);
		const low = await viewOf(w, h, 8);
		const [b] = await low.run(lightingWith(0.6, { layers: stack }), UP);
		lines.push(
			...(await stackCost(
				low.view,
				[
					[1920, 1080],
					[2732, 2048],
				],
				false,
			)),
		);
		savePng("level21-five", a, w, h);
		savePng("level8-five", b, w, h);
		lines.push(
			`Level 8 against 21: cloud share ${cloudShare(b, sky).toFixed(3)} / ${cloudShare(a, sky).toFixed(3)}, luminance ${luminance(b, sky).toFixed(3)} / ${luminance(a, sky).toFixed(3)}`,
		);
		expect(Math.abs(luminance(a, sky) - luminance(b, sky))).toBeLessThan(0.05);
		note("cost.txt", lines);
		for (const v of [high, low]) {
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
	});
});
