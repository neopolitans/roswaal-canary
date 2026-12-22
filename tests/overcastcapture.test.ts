/**
 * A CloudEffect's Overcast and IgnoreTerrainClouds drawn on Dawn, and a
 * WeatherEffect's wet surfaces turned on in a place already drawn: a
 * baseplate with a cube on it under a blank place's Lighting, Terrain's
 * Clouds over it. Overcast 0 draws the frames byte for byte as a
 * CloudEffect without it; Overcast 1 darkens the sunlit ground, more than
 * the shadowed, and greys the sky; IgnoreTerrainClouds leaves Terrain's
 * clouds out of the sky. Wetness turned on builds its pipelines one at a
 * time, none on the frame, the lamps' and images' kept, while the frames go
 * on dry. Without an adapter the tests are skipped.
 *
 * OVERCASTFX_OUT names a folder for the frames and the numbers.
 * OVERCASTFX_SRC names another tree's src (the commit before, extracted), for
 * the default frames to be hashed against and the builds counted: only those
 * tests run then, writing `default-<OVERCASTFX_TAG>.txt` and `wet-<TAG>.txt`.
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

const OUT = process.env.OVERCASTFX_OUT;
const ROOT = process.env.OVERCASTFX_SRC ?? "../src";
const TAG = process.env.OVERCASTFX_TAG ?? "branch";
const OTHER_TREE = !!process.env.OVERCASTFX_SRC;
const FOV_Y = (70 * Math.PI) / 180;

// The tree's own modules, this branch's or the one named.
const from = (p: string) => import(/* @vite-ignore */ `${ROOT}/${p}`);
const { blankPlace } = await from("core/rbx/blankPlace.js");
const { qualityLevel, viewQuality } = await from("extensions/placeEditor/app/viewport/quality.js");
const { litFor, onThisDevice } = await from(
	"extensions/placeEditor/app/viewport/renderFeatures.js",
);
const { DEFAULT_RENDER } = await from("extensions/placeEditor/app/viewport/view.js");
const { linedDevice } = await from("extensions/placeEditor/app/viewport/pipelineLine.js");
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

/** A Roswaal object's settings by name: a string for an enum, a number or a boolean for the rest. */
type Settings = Record<string, string | number | boolean>;

/** A Roswaal object of `className` in `parent`, as Roswaal writes one. */
function own(parent: RbxInstance, className: string, settings: Settings): RbxInstance {
	const attrs = Object.entries(settings).map(([name, v]) => ({
		name,
		...(typeof v === "string" ? text(v) : typeof v === "boolean" ? bool(v) : double(v)),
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
 * A blank place's Lighting (Studio's own, an Atmosphere) at 14:30, with a
 * Terrain under Workspace, its Clouds (Cover `cover`, null none), and, with
 * `effect`, a CloudEffect in Lighting holding `layers`; and a WeatherEffect
 * with `weather`.
 */
function lightingWith(
	cover: number | null,
	opts: { effect?: Settings; layers?: Settings[]; weather?: Settings } = {},
): Lighting {
	const doc = blankPlace();
	const lighting = doc.roots.find((r: RbxInstance) => r.className === "Lighting") as RbxInstance;
	lighting.props.set("TimeOfDay", { type: "String", value: utf8.encode("14:30:00") });
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const terrain: RbxInstance = {
		className: "Terrain",
		name: "Terrain",
		parent: workspace,
		children: [],
		props: new Map(),
		service: false,
	};
	workspace.children.push(terrain);
	if (cover !== null)
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props: new Map<string, Prop>([["Cover", float(cover)]]),
			service: false,
		});
	if (opts.effect) {
		const effect = own(lighting, "CloudEffect", opts.effect);
		for (const layer of opts.layers ?? []) own(effect, "CloudLayer", layer);
	}
	if (opts.weather) own(lighting, "WeatherEffect", opts.weather);
	return readLighting(doc);
}

/** A grey baseplate with a blue cube on it and a white block off to one side. */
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
		row([40, 40, 40], [60, 20, -80], 9002, 0xffd0d0d0),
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
/** Up into the sky. */
const HIGH = camera([0, 800, 0], [1000, 950, 0]);
/** Down at the ground by the cube and the block, the sky over the horizon. */
const GROUND = camera([-30, 30, 40], [20, 0, -60]);

/** Rows `y0` to `y1` of a frame, as a mask. */
function rows(width: number, height: number, y0: number, y1: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	for (let y = Math.round(height * y0); y < Math.round(height * y1); y++)
		mask.fill(1, y * width, (y + 1) * width);
	return mask;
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

/** Mean saturation over a mask, 0 to 1: (max - min) / max of each pixel. */
function saturation(rgba: Uint8Array, mask: Uint8Array): number {
	let sum = 0;
	let n = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
		const hi = Math.max(r, g, b);
		sum += (hi - Math.min(r, g, b)) / Math.max(hi, 1);
		n++;
	}
	return sum / Math.max(1, n);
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

/**
 * The sunlit ground and the shadowed in `mask`, told apart in the clear
 * frame: within a tenth of its median luminance, and under three quarters
 * of it (the parts' shadows on it).
 */
function litAndShade(clear: Uint8Array, mask: Uint8Array) {
	const values: number[] = [];
	const lumAt = (i: number) =>
		0.2126 * clear[i * 4] + 0.7152 * clear[i * 4 + 1] + 0.0722 * clear[i * 4 + 2];
	for (let i = 0; i < mask.length; i++) if (mask[i]) values.push(lumAt(i));
	values.sort((a, b) => a - b);
	const median = values[Math.floor(values.length / 2)] ?? 0;
	const lit = new Uint8Array(mask.length);
	const shade = new Uint8Array(mask.length);
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		const v = lumAt(i);
		if (Math.abs(v - median) < median * 0.1) lit[i] = 1;
		else if (v < median * 0.75) shade[i] = 1;
	}
	return { lit, shade };
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

describe.skipIf(!found)("Overcast, IgnoreTerrainClouds and wet surfaces on Dawn", () => {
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
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = cubeOnBaseplate();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as {
			building: Set<string>;
			clouds?: { ready(made: () => void): boolean };
			cloudsFrom: number;
			weatherFrom: number;
			device: GPUDevice;
			gpuName: string;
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
		/** Every pipeline and the clouds' noise ready, the frames drawn until they are. */
		const settle = async (lighting: Lighting, pose: Camera) => {
			for (let round = 0; round < 2; round++) {
				for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
					await frame(pose);
					await new Promise((done) => setTimeout(done, 0));
				}
				await view.pipelinesReady();
				for (let i = 0; i < 2000 && lighting.clouds && !inner.clouds?.ready(() => undefined); i++) {
					await frame(pose);
					await new Promise((done) => setTimeout(done, 5));
				}
			}
		};
		/** A frame under `lighting` as the view is given it (Roswaal's objects on), from `pose`, at a held time. */
		const run = async (lighting: Lighting, pose: Camera): Promise<Uint8Array> => {
			view.setLighting(litFor(lighting, features, true, true, false));
			await settle(lighting, pose);
			for (let i = 0; i < 8; i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			// At a held time, until a frame is the one before it: what is built
			// for the clouds' layers once their noise is made lands a few frames on.
			const held = async () => {
				for (let i = 0; i < 2; i++) {
					inner.cloudsFrom = performance.now();
					inner.weatherFrom = performance.now() - 1000;
					await frame(pose);
				}
				return read();
			};
			let last = await held();
			for (let i = 0; i < 40; i++) {
				await new Promise((done) => setTimeout(done, 25));
				const next = await held();
				if (hash(next) === hash(last)) return next;
				last = next;
			}
			return last;
		};
		return { view, features, run, inner, frame, settle };
	}

	it("draws Overcast 0 byte for byte as a CloudEffect without it, and as the tree before", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const cases: [string, Lighting, Camera][] = [
			["none-ground", lightingWith(null), GROUND],
			["clouds-ground", lightingWith(0.7), GROUND],
			["clouds-high", lightingWith(0.7), HIGH],
			["effect-ground", lightingWith(0.7, { effect: { Shadows: 0.6 } }), GROUND],
			["effect-high", lightingWith(0.7, { effect: { Shadows: 0.6 } }), HIGH],
			[
				"layer-high",
				lightingWith(0.7, { effect: {}, layers: [{ CloudType: "Cumulus", Cover: 0.6 }] }),
				HIGH,
			],
		];
		const got: Record<string, string> = {};
		for (const [name, lit, pose] of cases) {
			const f = await v.run(lit, pose);
			got[name] = hash(f);
			lines.push(`${name}: ${got[name]}`);
			savePng(`default-${TAG}-${name}`, f, w, h);
		}
		if (!OTHER_TREE) {
			// The same with Overcast 0 and IgnoreTerrainClouds off set on the effect.
			const zero = { Shadows: 0.6, Overcast: 0, IgnoreTerrainClouds: false };
			for (const [name, pose] of [
				["effect-ground", GROUND],
				["effect-high", HIGH],
			] as const) {
				const f = await v.run(lightingWith(0.7, { effect: zero }), pose);
				lines.push(`${name} Overcast 0 set: ${hash(f)}`);
				expect(hash(f), name).toBe(got[name]);
			}
			const layered = await v.run(
				lightingWith(0.7, {
					effect: { Overcast: 0, IgnoreTerrainClouds: false },
					layers: [{ CloudType: "Cumulus", Cover: 0.6 }],
				}),
				HIGH,
			);
			lines.push(`layer-high Overcast 0 set: ${hash(layered)}`);
			expect(hash(layered)).toBe(got["layer-high"]);
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		note(`default-${TAG}.txt`, lines);
	});

	it.skipIf(OTHER_TREE)(
		"darkens the sunlit ground more than the shadowed with Overcast, and greys the sky",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const ground = rows(w, h, 0.36, 1);
			const sky = rows(w, h, 0, 0.3);
			const at = async (overcast: number) => ({
				ground: await v.run(lightingWith(0.5, { effect: { Overcast: overcast } }), GROUND),
				sky: await v.run(lightingWith(0.5, { effect: { Overcast: overcast } }), HIGH),
			});
			const clear = await at(0);
			const half = await at(0.5);
			const dull = await at(1);
			const { lit, shade } = litAndShade(clear.ground, ground);
			for (const [name, f] of [
				["0", clear],
				["0.5", half],
				["1", dull],
			] as const) {
				lines.push(
					`Overcast ${name}: ground ${luminance(f.ground, ground).toFixed(4)} (lit ${luminance(f.ground, lit).toFixed(4)}, shade ${luminance(f.ground, shade).toFixed(4)}), sky luminance ${luminance(f.sky, sky).toFixed(4)}, saturation ${saturation(f.sky, sky).toFixed(4)}, cloud share ${cloudShare(f.sky, sky).toFixed(4)}`,
				);
				savePng(`overcast-${name}-ground`, f.ground, w, h);
				savePng(`overcast-${name}-high`, f.sky, w, h);
			}
			// The direct light down: the sunlit ground darker, step by step.
			expect(luminance(half.ground, lit)).toBeLessThan(luminance(clear.ground, lit) - 0.02);
			expect(luminance(dull.ground, lit)).toBeLessThan(luminance(half.ground, lit) - 0.02);
			// Softer: what the sun lit and what it did not, nearer each other.
			const contrast = (f: Uint8Array) => luminance(f, lit) - luminance(f, shade);
			expect(contrast(dull.ground)).toBeLessThan(contrast(clear.ground) * 0.5);
			// The sky greyer, and more of it cloud.
			expect(saturation(dull.sky, sky)).toBeLessThan(saturation(clear.sky, sky) * 0.6);
			expect(cloudShare(dull.sky, sky)).toBeGreaterThan(cloudShare(clear.sky, sky) + 0.2);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("overcast.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"leaves Terrain's clouds out of the sky with IgnoreTerrainClouds, its CloudLayers drawn",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const sky = rows(w, h, 0, 0.5);
			const none = await v.run(lightingWith(null), HIGH);
			const clouds = await v.run(lightingWith(0.75, { effect: {} }), HIGH);
			const ignored = await v.run(
				lightingWith(0.75, { effect: { IgnoreTerrainClouds: true } }),
				HIGH,
			);
			const layer = [{ CloudType: "Cirrus", Cover: 0.6 }];
			const both = await v.run(lightingWith(0.75, { effect: {}, layers: layer }), HIGH);
			const layerAlone = await v.run(
				lightingWith(0.75, { effect: { IgnoreTerrainClouds: true }, layers: layer }),
				HIGH,
			);
			for (const [name, f] of [
				["none", none],
				["clouds", clouds],
				["ignored", ignored],
				["clouds-and-layer", both],
				["layer-alone", layerAlone],
			] as const) {
				lines.push(
					`${name}: sky cloud share ${cloudShare(f, sky).toFixed(4)}, luminance ${luminance(f, sky).toFixed(4)}`,
				);
				savePng(`ignore-${name}`, f, w, h);
			}
			// Terrain's clouds there, then gone: the sky as with no Clouds at all.
			expect(cloudShare(clouds, sky)).toBeGreaterThan(cloudShare(none, sky) + 0.2);
			expect(hash(ignored)).toBe(hash(none));
			// With a CloudLayer: the layer alone, less cloud than with the Clouds under it.
			expect(cloudShare(layerAlone, sky)).toBeGreaterThan(cloudShare(none, sky) + 0.02);
			expect(cloudShare(layerAlone, sky)).toBeLessThan(cloudShare(both, sky) - 0.1);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("ignore.txt", lines);
		},
	);

	it("builds wet surfaces' pipelines one at a time when Wetness comes on, none on the frame, the frames drawn dry meanwhile", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const [w, h] = [1280, 720];
		const v = await viewOf(w, h);
		const ground = rows(w, h, 0.36, 1);
		const dry = await v.run(lightingWith(0.5, { weather: { Precipitation: "None" } }), GROUND);
		// Every pipeline asked for from here, counted as it is built.
		const real = v.inner.device;
		let inFlight = 0;
		let most = 0;
		let lit = 0;
		let sync = 0;
		const kinds: string[] = [];
		v.inner.device = new Proxy(real, {
			get(target, key) {
				if (key === "createRenderPipeline")
					return (desc: GPURenderPipelineDescriptor) => {
						sync++;
						return target.createRenderPipeline(desc);
					};
				if (key === "createRenderPipelineAsync")
					return (desc: GPURenderPipelineDescriptor) => {
						const reads = desc.fragment?.constants?.FEATURES !== undefined;
						kinds.push(`${desc.vertex.entryPoint}/${desc.fragment?.entryPoint}`);
						if (!reads) return target.createRenderPipelineAsync(desc);
						lit++;
						most = Math.max(most, ++inFlight);
						return target.createRenderPipelineAsync(desc).finally(() => inFlight--);
					};
				return Reflect.get(target, key);
			},
		});
		const wet = lightingWith(0.5, { weather: { Precipitation: "None", Wetness: 1 } });
		v.view.setLighting(litFor(wet, v.features, true, true, false));
		// The first frame after: drawn, with what was built before.
		const t0 = performance.now();
		await v.frame(GROUND);
		const firstFrameMs = performance.now() - t0;
		const shown = (v.view as unknown as { pipelinesBuilding(): number }).pipelinesBuilding();
		await v.settle(wet, GROUND);
		const after = await v.run(wet, GROUND);
		lines.push(
			`lit pipelines built for Wetness: ${lit}, at most ${most} at once; made on the frame: ${sync}; building after the first frame: ${shown}; first frame ${firstFrameMs.toFixed(1)} ms`,
			`built: ${kinds.join(", ")}`,
			`ground luminance dry ${luminance(dry, ground).toFixed(4)}, wet ${luminance(after, ground).toFixed(4)}`,
		);
		savePng(`wet-${TAG}-dry`, dry, w, h);
		savePng(`wet-${TAG}-wet`, after, w, h);
		note(`wet-${TAG}.txt`, lines);
		if (!OTHER_TREE) {
			expect(sync).toBe(0);
			expect(lit).toBeGreaterThan(0);
			expect(most).toBe(1);
			// The lamps' and the images' are the dry set's own.
			expect(kinds.filter((k) => k.endsWith("/fsLamps") || k.startsWith("vsImage/"))).toEqual([]);
			expect(shown).toBeGreaterThan(0);
		}
		// Wet: the ground darker once its pipelines are in.
		expect(luminance(after, ground)).toBeLessThan(luminance(dry, ground) - 0.01);
		expect(v.view.gpuErrors()).toEqual([]);
		v.inner.device = real;
		v.view.destroy();
		await v.view.gone();
	});
	it("builds a new level's lit pipelines one at a time on an Apple GPU, and side by side elsewhere", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		const most: Record<string, number> = {};
		for (const gpu of ["apple", "nvidia"]) {
			const v = await viewOf(640, 360);
			await v.run(lightingWith(0.5, { weather: { Precipitation: "None" } }), GROUND);
			v.inner.gpuName = gpu;
			const real = v.inner.device;
			let inFlight = 0;
			let peak = 0;
			let lit = 0;
			const counted = new Proxy(real, {
				get(target, key) {
					if (key === "createRenderPipelineAsync")
						return (desc: GPURenderPipelineDescriptor) => {
							if (desc.fragment?.constants?.FEATURES === undefined)
								return target.createRenderPipelineAsync(desc);
							lit++;
							peak = Math.max(peak, ++inFlight);
							return target.createRenderPipelineAsync(desc).finally(() => inFlight--);
						};
					return Reflect.get(target, key);
				},
			});
			// On an Apple GPU the whole device's builds are in a line too (pipelineLine.ts), as init makes it.
			v.inner.device = gpu === "apple" ? linedDevice(counted, 1) : counted;
			// Automatic's Level 10 on an iPad: another set of switches, none of it built yet.
			const ten = onThisDevice(qualityLevel(10).features);
			v.view.setQuality(viewQuality(qualityLevel(10), 1));
			v.view.setRender({ ...DEFAULT_RENDER, features: ten });
			v.view.setLighting(
				litFor(lightingWith(0.5, { weather: { Precipitation: "None" } }), ten, true, true, false),
			);
			for (let i = 0; i < 400 && (i < 3 || v.inner.building.size > 0); i++) {
				await v.frame(GROUND);
				await new Promise((done) => setTimeout(done, 0));
			}
			await v.view.pipelinesReady();
			most[gpu] = peak;
			lines.push(`${gpu}: ${lit} lit pipelines for Level 10, at most ${peak} at once`);
			expect(v.view.gpuErrors()).toEqual([]);
			v.inner.device = real;
			v.view.destroy();
			await v.view.gone();
		}
		note("level-line.txt", lines);
		expect(most.apple, lines.join("\n")).toBe(1);
		expect(most.nvidia, lines.join("\n")).toBeGreaterThan(1);
	});
});
