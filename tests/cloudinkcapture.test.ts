/**
 * CloudLayer's and CloudEffect's Transparency, and SketchbookStyles on
 * clouds (cloudInk.ts), drawn on Dawn: a few parts under a sky of Terrain's
 * Clouds and CloudLayers, with and without a SketchbookEffect. Transparency
 * at 0, 0.5 and 0.9 over the sun and a layer behind; outlined, no lines,
 * Keep and other shading on the base Clouds and on two layers; a drift a
 * few frames apart; the pens; and the cost of the inking. A place with no
 * style draws no pass more. Without an adapter the tests are skipped.
 *
 * CLOUDINK_OUT names a folder for the frames and the numbers. CLOUDINK_ROOT
 * names another tree's `src`, whose frames' hashes are written instead: what
 * a place with neither setting is compared with.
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

const OUT = process.env.CLOUDINK_OUT;
const OTHER = process.env.CLOUDINK_ROOT;
const ROOT = OTHER ?? "../src";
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

/** What a cloud host holds: its settings, and a SketchbookStyle's in it. */
interface Held {
	settings?: Settings;
	style?: Settings;
}

/**
 * A blank place's Lighting at `time`, Terrain's Clouds at Cover `cover`
 * (`base` a style in them), a CloudEffect holding `layers`, and a
 * SketchbookEffect with `page` for its settings where there is one.
 */
function lightingWith(opts: {
	cover: number;
	base?: Settings;
	effect?: Held;
	layers?: Held[];
	page?: Settings;
	time?: string;
	density?: number;
}): Lighting {
	const doc = blankPlace();
	const lighting = doc.roots.find((r: RbxInstance) => r.className === "Lighting") as RbxInstance;
	// The sun made here is drawn, not a Sky's image nothing downloads.
	lighting.children = lighting.children.filter((c) => c.className !== "Sky");
	lighting.props.set("TimeOfDay", {
		type: "String",
		value: new TextEncoder().encode(opts.time ?? "14:30:00"),
	});
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const plain = (className: string, parent: RbxInstance, props: [string, Prop][] = []) => {
		const inst: RbxInstance = {
			className,
			name: className,
			parent,
			children: [],
			props: new Map(props),
			service: false,
		};
		parent.children.push(inst);
		return inst;
	};
	const clouds = plain("Clouds", plain("Terrain", workspace), [
		["Cover", float(opts.cover)],
		["Density", float(opts.density ?? 0.7)],
	]);
	if (opts.base) roswaalFolder("SketchbookStyle", opts.base, clouds);
	if (opts.effect || opts.layers) {
		const effect = roswaalFolder("CloudEffect", opts.effect?.settings ?? {}, lighting);
		if (opts.effect?.style) roswaalFolder("SketchbookStyle", opts.effect.style, effect);
		for (const layer of opts.layers ?? []) {
			const inst = roswaalFolder("CloudLayer", layer.settings ?? {}, effect);
			if (layer.style) roswaalFolder("SketchbookStyle", layer.style, inst);
		}
	}
	if (opts.page) roswaalFolder("SketchbookEffect", opts.page, lighting);
	return readLighting(doc);
}

/** A baseplate `size` studs across with a few towers on it. */
function townOnBaseplate(size = 2048) {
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
		row([30, 60, 30], [120, 30, 20], 9002, 0xffc9b48a),
		row([14, 90, 14], [150, 45, 70], 9003, 0xffb06a50),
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

/** The share of pixels that differ between two frames by more than `by` of 255 in all. */
function changed(a: Uint8Array, b: Uint8Array, by = 6): number {
	let d = 0;
	for (let i = 0; i < a.length; i += 4)
		if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > by)
			d++;
	return d / (a.length / 4);
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

/** Up past the towers into the sky, the sun at 14:30 out of it. */
const SKYWARD = camera([-60, 12, -30], [120, 95, 30]);
/** Towards the sun of `lighting`. */
const sunward = (lighting: Lighting) => {
	const sun = lighting.sun as number[];
	return camera([0, 10, 0], [sun[0] * 1000, 10 + sun[1] * 1000, sun[2] * 1000]);
};
const SUNWARD = sunward(lightingWith({ cover: 0, time: "16:20:00" }));

describe.skipIf(!found)("Clouds drawn their own way, on Dawn", () => {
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

	async function viewOf(
		width: number,
		height: number,
		level = 21,
		/** The parts' own styles, as the scene has them. */
		sketchStyles?: { sets: Settings[]; rows: number[] },
	) {
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = { ...townOnBaseplate(), ...(sketchStyles ? { sketchStyles } : {}) };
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
			// The page's own, its paper, its page that reads slots, and the clouds' outlines.
			for (let i = 0; i < 60 && (i < 12 || inner.building.size > 0); i++) {
				await frame(pose);
				await view.pipelinesReady();
				await new Promise((done) => setTimeout(done, 10));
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

	const PAGE: Settings = { EdgeFade: 0 };
	const LAYERS = [
		{ CloudType: "Altocumulus", Cover: 0.55 },
		{ CloudType: "Cumulus", Cover: 0.55 },
	];

	it("lets the sun and a layer behind show through by Transparency, and leaves out what is wholly so", {
		timeout: 900_000,
	}, async () => {
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const high = { settings: { CloudType: "Cirrus", Cover: 0.55 } };
		// The Clouds' own wisps out of the way of the layers.
		const clear = { settings: { Transparency: 1 } };
		const near = (t: number) => ({
			settings: { CloudType: "Stratocumulus", Cover: 0.75, Transparency: t },
		});
		const at = async (name: string, opts: Parameters<typeof lightingWith>[0]) => {
			const [f] = await v.run(lightingWith({ time: "16:20:00", ...opts }), SUNWARD);
			savePng(name, f, w, h);
			return f;
		};
		const layer = [];
		for (const t of [0, 0.5, 0.9, 1])
			layer.push(
				await at(`transparency-layer-${t}`, {
					cover: 0.3,
					effect: clear,
					layers: [high, near(t)],
				}),
			);
		const none = await at("transparency-layer-none", {
			cover: 0.3,
			effect: clear,
			layers: [high],
		});
		expect(hash(layer[3])).toBe(hash(none));
		expect(changed(layer[0], layer[1])).toBeGreaterThan(0.2);
		expect(changed(layer[1], layer[2])).toBeGreaterThan(0.2);
		// How far each is from the sky without it falls as Transparency says.
		const far = layer.map((f) => {
			let sum = 0;
			for (let i = 0; i < f.length; i += 4) sum += Math.abs(f[i] - none[i]);
			return sum;
		});
		expect(far[1] / far[0]).toBeCloseTo(0.5, 1);
		expect(far[2] / far[0]).toBeCloseTo(0.1, 1);
		const base = [];
		for (const t of [0, 0.5, 0.9, 1])
			base.push(
				await at(`transparency-base-${t}`, {
					cover: 0.75,
					effect: { settings: { Transparency: t } },
					layers: [high],
				}),
			);
		expect(changed(base[0], base[1])).toBeGreaterThan(0.2);
		// Nothing of the Clouds left, and no layer: the sky as with none.
		const [bare] = await v.run(lightingWith({ cover: 0, time: "16:20:00" }), SUNWARD);
		const [gone] = await v.run(
			lightingWith({ cover: 0.75, time: "16:20:00", effect: { settings: { Transparency: 1 } } }),
			SUNWARD,
		);
		expect(hash(gone)).toBe(hash(bare));
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("draws a place with neither setting as it was, on a page or not", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const layers = LAYERS.map((settings) => ({ settings }));
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			const scenes: Record<string, Parameters<typeof lightingWith>[0]> = {
				clouds: { cover: 0.66 },
				layers: { cover: 0.5, layers, effect: { settings: { Shadows: 0.6 } } },
				page: { cover: 0.66, page: PAGE },
				"page and layers": { cover: 0.5, layers, page: PAGE },
			};
			for (const [name, opts] of Object.entries(scenes)) {
				const [f] = await v.run(lightingWith(opts), SKYWARD);
				lines.push(`${w}x${h} ${name}: ${hash(f)}`);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			// A part's own style, by the page that reads slots.
			const styled = await viewOf(w, h, 21, {
				sets: [{ LineStyle: "Pencil", ShadingStyle: "Flat" }],
				rows: [9002, 0],
			});
			const [f] = await styled.run(lightingWith(scenes.page), SKYWARD);
			lines.push(`${w}x${h} page and a part's style: ${hash(f)}`);
			styled.view.destroy();
			await styled.view.gone();
		}
		note(`hashes-${OTHER ? "other" : "this"}.txt`, lines);
	});

	it("draws clouds on a page as their styles say, and as before without one", {
		timeout: 900_000,
	}, async () => {
		const [w, h] = [1920, 1080];
		const v = await viewOf(w, h);
		const at = async (name: string, opts: Parameters<typeof lightingWith>[0], pose = SKYWARD) => {
			const [f] = await v.run(lightingWith({ page: PAGE, ...opts }), pose);
			savePng(name, f, w, h);
			return f;
		};
		const ink = v.inner as unknown as { cloudInk: unknown };
		const base = { cover: 0.66 };
		const plain = await at("base-no-style", base);
		// A style that says nothing: no pass, no pipeline, the same frame.
		const empty = await at("base-empty-style", { ...base, base: {} });
		expect(hash(empty)).toBe(hash(plain));
		expect(ink.cloudInk).toBeNull();
		const lined = await at("base-outlined", { ...base, base: { LineStyle: "Ink" } });
		expect(changed(plain, lined, 30)).toBeGreaterThan(0.003);
		const off = await at("base-no-lines", {
			...base,
			base: { LineStyle: "None" },
			effect: { style: { LineStyle: "Ink" } },
		});
		expect(hash(off)).toBe(hash(plain));
		const kept = await at("base-keep", { ...base, base: { Keep: "Keep" } });
		expect(changed(plain, kept)).toBeGreaterThan(0.1);
		await at("base-flat-blue", {
			...base,
			base: {
				ShadingStyle: "Flat",
				OverrideLineColor: true,
				LineColor: [40, 70, 160],
				OverrideLineWidth: true,
				LineWidth: 3,
			},
		});
		const two = (a?: Settings, b?: Settings, effect?: Settings) => ({
			cover: 0.3,
			effect: { style: effect },
			layers: [
				{ settings: LAYERS[0], style: a },
				{ settings: LAYERS[1], style: b },
			],
		});
		const bare = await at("layers-no-style", two());
		await at("layers-both-by-effect", two(undefined, undefined, { LineStyle: "Ink" }));
		await at(
			"layers-two-styles",
			two(
				{ LineStyle: "Pencil", OverrideLineColor: true, LineColor: [90, 110, 170] },
				{ LineStyle: "GPen", ShadingStyle: "Gouache" },
			),
		);
		const near = await at("layers-near-outlined", two(undefined, { LineStyle: "Ink" }));
		expect(changed(bare, near, 30)).toBeGreaterThan(0.003);
		await at("layers-near-keep-far-lines", two({ LineStyle: "Ink" }, { Keep: "Keep" }));
		await at("layers-near-see-through", {
			cover: 0.3,
			effect: { style: { LineStyle: "Ink" } },
			layers: [{ settings: LAYERS[0] }, { settings: { ...LAYERS[1], Transparency: 0.7 } }],
		});
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("draws clouds' lines in every pen, toward the horizon, and steady as they drift", {
		timeout: 900_000,
	}, async () => {
		const [w, h] = [1920, 1080];
		const v = await viewOf(w, h);
		const base = { cover: 0.66, page: PAGE };
		for (const pen of ["Pencil", "Charcoal", "Brush", "Technical", "GPen"]) {
			const [f] = await v.run(lightingWith({ ...base, base: { LineStyle: pen } }), SKYWARD);
			savePng(`pen-${pen}`, f, w, h);
		}
		const low = camera([0, 10, 0], [1000, 90, -200]);
		const [far] = await v.run(lightingWith({ ...base, base: { LineStyle: "Ink" } }), low);
		savePng("horizon-outlined", far, w, h);
		const [paper] = await v.run(
			lightingWith({
				...base,
				page: { ...PAGE, SkyStyle: "Paper", AerialPerspective: 0.5 },
				base: { LineStyle: "Ink" },
			}),
			SKYWARD,
		);
		savePng("sky-paper-outlined", paper, w, h);
		const drift = lightingWith({
			...base,
			base: { LineStyle: "Ink" },
			effect: { settings: { Drift: "Custom", Speed: 20 } },
		});
		const frames = await v.run(drift, SKYWARD, [0, 1 / 60, 2 / 60, 0.25]);
		frames.forEach((f, k) => {
			savePng(`drift-${k}`, f, w, h);
		});
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("draws no lines on a part whose LineStyle is None, and its neighbours' as they were", {
		timeout: 900_000,
	}, async () => {
		const [w, h] = [1280, 720];
		const frames: Uint8Array[] = [];
		for (const styles of [undefined, { sets: [{ LineStyle: "None" }], rows: [9002, 0] }]) {
			const v = await viewOf(w, h, 21, styles);
			const [f] = await v.run(lightingWith({ cover: 0, page: PAGE }), SKYWARD);
			savePng(`part-${styles ? "no-lines" : "lined"}`, f, w, h);
			frames.push(f);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		// The one tower's outline and no more: a few pixels of the page.
		const share = changed(frames[0], frames[1], 30);
		expect(share).toBeGreaterThan(0.0005);
		expect(share).toBeLessThan(0.01);
	});

	it("costs a triangle a sheet, over the view's own size, where a style asks for it", {
		timeout: 900_000,
	}, async () => {
		const v = await viewOf(640, 360);
		const lined = { style: { LineStyle: "Ink" } };
		const layers = ["Cirrus", "Altocumulus", "Cumulus", "Stratocumulus", "Stratus"].map(
			(CloudType) => ({ settings: { CloudType, Cover: 0.6 } }),
		);
		const lighting = lightingWith({ cover: 0.66, page: PAGE, effect: lined, layers });
		await v.run(lighting, SKYWARD);
		// The view's innards the pass is timed with, as the view draws it.
		const inner = v.inner as unknown as {
			device: GPUDevice;
			cloudInk: {
				draw(
					e: GPUCommandEncoder,
					to: Record<string, unknown>,
					sheets: unknown[],
					evolve: boolean,
					stamp?: GPURenderPassTimestampWrites,
				): void;
			};
			clouds: { inkFrom(entry: { base: boolean; layer?: number }): unknown };
			frameVp: Float32Array;
		};
		const { cloudClumps, cloudInkBlock } = await from(
			"extensions/placeEditor/app/viewport/cloudInk.js",
		);
		const { invert } = await from("extensions/placeEditor/app/viewport/math.js");
		const { SKETCHBOOK_DEFAULTS } = await from("extensions/placeEditor/app/viewport/sketchbook.js");
		const d = inner.device;
		const lines: string[] = [];
		if (d.features.has("timestamp-query"))
			for (const [w, h] of [
				[1920, 1080],
				[2732, 2048],
			]) {
				const make = (format: GPUTextureFormat) =>
					d.createTexture({ size: [w, h], format, usage: 0x10 | 0x04 });
				// A depth of nothing: every pixel the sky's, the most there is to draw.
				const [edges, slots, depth] = [make("rgba8unorm"), make("rgba8unorm"), make("r32float")];
				const set = d.createQuerySet({ type: "timestamp", count: 2 });
				const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
				const read = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
				const time = async (count: number) => {
					const sheets = Array.from({ length: count }, (_, k) => {
						const entry = k === 0 ? { base: true } : { base: false, layer: k - 1 };
						const sheet = {
							entry,
							slots: { own: 1, beside: 0 },
							width: 1.6,
							press: 1,
							clumps: k === 0 ? undefined : cloudClumps?.(layers[k - 1].settings.CloudType),
						};
						const at = { inverse: invert(inner.frameVp), eye: SKYWARD.eye, height: h };
						return {
							block: cloudInkBlock(sheet, at, SKETCHBOOK_DEFAULTS, 1),
							source: inner.clouds.inkFrom(entry),
							base: k === 0,
						};
					});
					const times: number[] = [];
					for (let k = 0; k < 60; k++) {
						const e = d.createCommandEncoder();
						inner.cloudInk.draw(
							e,
							{
								edges: edges.createView(),
								depth: depth.createView(),
								slots: slots.createView(),
								fresh: true,
							},
							// Ten times over, as the timestamps step by more than one takes.
							Array.from({ length: 10 }, () => sheets).flat(),
							false,
							{ querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
						);
						e.resolveQuerySet(set, 0, 2, resolve, 0);
						e.copyBufferToBuffer(resolve, 0, read, 0, 16);
						d.queue.submit([e.finish()]);
						await read.mapAsync(0x01);
						const t = new BigUint64Array(read.getMappedRange().slice(0));
						read.unmap();
						times.push(Number(t[1] - t[0]) / 1e6 / 10);
					}
					times.sort((a, b) => a - b);
					return times[30];
				};
				const costs: number[] = [];
				for (const count of [1, 2, 3, 6]) costs.push(await time(count));
				lines.push(
					`${w}x${h}, every pixel sky: 1, 2, 3 and 6 sheets inked ${costs.map((c) => c.toFixed(3)).join(", ")} ms`,
				);
				for (const t of [edges, slots, depth]) t.destroy();
			}
		note("costs.txt", lines);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});
});
