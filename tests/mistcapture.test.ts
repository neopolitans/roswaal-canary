/**
 * A MistEffect drawn on Dawn (mist.ts, mistGpu.ts, webgpu.ts's mistOver and
 * mistPass): the public fixture's hills and a synthetic lake, under a blank
 * place's Lighting. Without a MistEffect the frames are
 * rc.9's, byte for byte; with one, the valleys fill below its Height and
 * the hilltops stand clear; a lake at dawn glows toward the sun in its
 * SunColor; Patchiness breaks it into wisps, which drift with GlobalWind
 * under Wind Always and hold still with Wind Off; a camera inside the mist
 * sees near things clear and far ones hidden; from above, the mist lies
 * on the ground. A SketchbookEffect's page is drawn from the misted frame.
 * The mist pass's cost is timed alone, and the frame's scene stage with
 * and without it. Without an adapter the tests are skipped.
 *
 * MIST_OUT names a folder for the frames and the numbers. MIST_SRC names
 * another tree's src (a release candidate's, extracted), for the default
 * frames to be hashed against: only that test runs then, writing
 * `default-<MIST_TAG>.txt`.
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
import {
	CHUNK_SIZE,
	CHUNK_VOXELS,
	encodeSmoothGrid,
	TERRAIN_MATERIALS,
	type TerrainChunk,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.MIST_OUT;
const ROOT = process.env.MIST_SRC ?? "../src";
const TAG = process.env.MIST_TAG ?? "branch";
const OTHER_TREE = !!process.env.MIST_SRC;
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
const { WATER_DEFAULT, WaterMesher } = await from("extensions/placeEditor/core/terrainWater.js");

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
const color3 = (c: number[]) => {
	const out = new Uint8Array(12);
	const v = new DataView(out.buffer);
	c.forEach((x, k) => {
		v.setFloat32(k * 4, x / 255, true);
	});
	return { type: 0x0f, value: out };
};

/** A Roswaal object's settings by name: a string for an enum, a number, a switch, or a colour 0 to 255. */
type Settings = Record<string, string | number | boolean | number[]>;

/**
 * A blank place's Lighting (Studio's own, an Atmosphere) at `time`, with
 * GlobalWind, and Roswaal objects in Lighting by class: a MistEffect, a
 * SketchbookEffect.
 */
function lightingWith(
	objects: Record<string, Settings> = {},
	opts: { wind?: number[]; time?: string; grade?: boolean } = {},
): Lighting {
	const doc = blankPlace();
	const lighting = doc.roots.find((r: RbxInstance) => r.className === "Lighting") as RbxInstance;
	lighting.props.set("TimeOfDay", {
		type: "String",
		value: new TextEncoder().encode(opts.time ?? "14:30:00"),
	});
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	if (opts.wind) workspace.props.set("GlobalWind", { type: "Vector3", value: opts.wind });
	// A ColorCorrectionEffect: the place drawn into a frame of its own for the composite.
	if (opts.grade)
		lighting.children.push({
			className: "ColorCorrectionEffect",
			name: "ColorCorrection",
			parent: lighting,
			children: [],
			service: false,
			props: new Map<string, Prop>([["Contrast", { type: "Float32", value: 0.1 }]]),
		});
	for (const [className, settings] of Object.entries(objects)) {
		const attrs = Object.entries(settings).map(([name, v]) => ({
			name,
			...(typeof v === "string"
				? text(v)
				: typeof v === "boolean"
					? { type: 0x03, value: Uint8Array.of(v ? 1 : 0) }
					: Array.isArray(v)
						? color3(v)
						: double(v)),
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

/** A baseplate `size` studs across with a cube on it and a tall block far off; none, `bare`. */
function cubeOnBaseplate(size = 2048, bare = false) {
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
		row([20, 120, 20], [-60, 60, -400], 9003, 0xff4060c0),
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
		kinds: { ...empty, block: bare ? empty.block : { data, count: rows.length } },
		translucent: empty,
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

/** The fixture's hills, meshed as the worker meshes them. */
function fixtureTerrain() {
	const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
	return { blocks: [...mesher.blocks.keys()].flatMap((k: any) => mesher.mesh(k) ?? []) };
}

/** The synthetic lake's water level, voxels: 64 studs. */
const LAKE_LEVEL = 16;

/**
 * A lake 256 studs square, as watercapture.test.ts's: a beach rising out of
 * the water at low x, the floor falling away past it, meshed whole.
 */
function lakeTerrain() {
	const sand = TERRAIN_MATERIALS.indexOf("Sand");
	const floor = (x: number) =>
		x < 10 ? LAKE_LEVEL - 1 + (10 - x) * 0.8 : Math.max(3, LAKE_LEVEL - 1 - (x - 10) * 0.25);
	const chunks: TerrainChunk[] = [];
	for (let cx = 0; cx <= 1; cx++)
		for (let cz = 0; cz <= 1; cz++) {
			const material = new Uint8Array(CHUNK_VOXELS);
			const occupancy = new Uint8Array(CHUNK_VOXELS);
			for (let y = 0; y < CHUNK_SIZE; y++)
				for (let z = 0; z < CHUNK_SIZE; z++)
					for (let x = 0; x < CHUNK_SIZE; x++) {
						const h = floor(cx * CHUNK_SIZE + x);
						const i = voxelIndex(x, y, z);
						if (y + 1 <= h) [material[i], occupancy[i]] = [sand, 255];
						else if (y < h)
							[material[i], occupancy[i]] = [sand, Math.max(0, Math.round((h - y) * 255) - 1)];
						else if (y < LAKE_LEVEL) [material[i], occupancy[i]] = [WATER, 255];
					}
			chunks.push({ x: cx, y: 0, z: cz, uniform: null, material, occupancy, liquid: null });
		}
	const bytes = encodeSmoothGrid({ version: 1, chunkShift: 5, chunks });
	const looks = terrainLooks(null, null);
	const solid = new TerrainMesher(bytes, Uint32Array.from(looks, packTerrainLook));
	const water = new WaterMesher(solid.source, solid.cache);
	return {
		// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
		blocks: [...solid.blocks.keys()].flatMap((k: any) => solid.mesh(k) ?? []),
		// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
		water: [...water.blocks.keys()].flatMap((k: any) => water.mesh(k) ?? []),
	};
}

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
/** The synthetic lake's level, studs. */
const LAKE = 64;
/** On the baseplate, looking along it: the cube near, the tall block far. */
const LOW = camera([0, 6, 60], [0, 10, -200]);
/** Over the baseplate, looking down along it. */
const HIGH = camera([0, 120, 300], [0, 0, -300]);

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

/** Mean colour over a mask, 0 to 1 a channel. */
function meanColour(rgba: Uint8Array, mask: Uint8Array): number[] {
	const sum = [0, 0, 0];
	let n = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		for (let k = 0; k < 3; k++) sum[k] += rgba[i * 4 + k] / 255;
		n++;
	}
	return sum.map((v) => v / Math.max(1, n));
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

/** How much neighbouring pixels' luminance differs over a mask: the wisps' breaking up. */
function roughness(rgba: Uint8Array, w: number, mask: Uint8Array): number {
	const lum = (i: number) => 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
	let sum = 0;
	let n = 0;
	for (let i = 0; i < mask.length - 8 * w; i++) {
		if (!mask[i] || !mask[i + 8 * w] || i % w > w - 9) continue;
		sum += Math.abs(lum(i * 4) - lum((i + 8) * 4)) + Math.abs(lum(i * 4) - lum((i + 8 * w) * 4));
		n++;
	}
	return sum / Math.max(1, n) / 255;
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

describe.skipIf(!found)("a MistEffect on Dawn", () => {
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

	async function viewOf(width: number, height: number, level = 21, bare = false) {
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view = new WebGpuView("off");
		const stand = standInCanvas(width, height);
		const scene = cubeOnBaseplate(2048, bare);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as {
			building: Set<string>;
			mistGpu?: { from: number; drawn: number };
		};
		/** Seconds on the wisps' clock: set, not waited for. */
		const at = (seconds: number) => {
			if (inner.mistGpu) inner.mistGpu.from = performance.now() - seconds * 1000;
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
			switches = features,
		): Promise<Uint8Array[]> => {
			view.setLighting(litFor(lighting, switches, true, true, preview));
			for (let r = 0; r < 2; r++) {
				for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
					await frame(pose);
					await new Promise((done) => setTimeout(done, 0));
				}
				await view.pipelinesReady();
			}
			for (let i = 0; i < 8; i++) await frame(pose);
			const frames: Uint8Array[] = [];
			for (const t of times) {
				at(t);
				await frame(pose);
				await frame(pose);
				frames.push(await read());
			}
			return frames;
		};
		return { view, features, run, inner };
	}

	// The fixture's hills: high to the north-west (some 240 studs), a basin
	// falling to some 50 studs toward +x +z, and open ground at -x +z.
	const terrain = fixtureTerrain();
	/** From the high corner, looking down across the basin. */
	const ACROSS = camera([-70, 290, -90], [55, 110, 65]);
	/** Mist filling the basin, the high ground clear of it. */
	const VALLEY = { Height: 120, Falloff: 30, Density: 0.9, Distance: 150 };

	it("draws the default frames as rc.9 did, with no MistEffect", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			for (const [name, lit, pose, withTerrain] of [
				["low", lightingWith(), LOW, false],
				["high", lightingWith({}, { time: "06:30:00" }), HIGH, false],
				["terrain", lightingWith(), ACROSS, true],
			] as const) {
				v.view.setTerrain(withTerrain ? terrain.blocks : []);
				const [f] = await v.run(lit, pose);
				lines.push(`${w}x${h} ${name}: ${hash(f)}`);
				if (w === 1920) savePng(`default-${TAG}-${name}`, f, w, h);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note(`default-${TAG}.txt`, lines);
	});

	it.skipIf(OTHER_TREE)(
		"fills the valleys below Height, the hilltops clear; patchy or even; inside it and above it",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			v.view.setTerrain(terrain.blocks);
			const valley = VALLEY;
			const [bare] = await v.run(lightingWith(), ACROSS);
			const [even] = await v.run(
				lightingWith({ MistEffect: { ...valley, Patchiness: 0 } }),
				ACROSS,
			);
			const [patchy] = await v.run(
				lightingWith({ MistEffect: { ...valley, Patchiness: 0.8, WispSize: 40 } }),
				ACROSS,
			);
			savePng("valley-none", bare, w, h);
			savePng("valley-even", even, w, h);
			savePng("valley-patchy", patchy, w, h);
			const whole = rows(w, h, 0, 1);
			const lower = rows(w, h, 0.55, 1);
			lines.push(
				`valley: whole frame luminance ${luminance(bare, whole).toFixed(3)} -> even ${luminance(even, whole).toFixed(3)}, patchy ${luminance(patchy, whole).toFixed(3)}`,
				`  pixels changed by the even mist ${changed(bare, even, whole).toFixed(3)}; roughness lower half none ${roughness(bare, w, lower).toFixed(4)}, even ${roughness(even, w, lower).toFixed(4)}, patchy ${roughness(patchy, w, lower).toFixed(4)}`,
			);
			expect(changed(bare, even, whole)).toBeGreaterThan(0.1);
			expect(changed(bare, even, whole)).toBeLessThan(0.98);
			expect(changed(even, patchy, whole)).toBeGreaterThan(0.05);
			// With a ColorCorrectionEffect the place is drawn into a frame of its own,
			// and the mist is laid once the place's pass ends: the same mist.
			const [gradedBare] = await v.run(lightingWith({}, { grade: true }), ACROSS);
			const [graded] = await v.run(
				lightingWith({ MistEffect: { ...valley, Patchiness: 0 } }, { grade: true }),
				ACROSS,
			);
			savePng("valley-even-graded", graded, w, h);
			lines.push(
				`graded: pixels changed by the even mist ${changed(gradedBare, graded, whole).toFixed(3)}`,
			);
			expect(changed(gradedBare, graded, whole)).toBeGreaterThan(0.1);

			// From inside: the eye in the mist, near ground clear, far hidden.
			const inside = camera([30, 62, 90], [128, 80, 10]);
			const above = camera([40, 330, 220], [40, 60, 30]);
			for (const [name, pose] of [
				["inside", inside],
				["above", above],
			] as const) {
				const [none] = await v.run(lightingWith(), pose);
				const [m] = await v.run(
					lightingWith({ MistEffect: { ...valley, Patchiness: 0.35 } }),
					pose,
				);
				savePng(`${name}-none`, none, w, h);
				savePng(`${name}-mist`, m, w, h);
				lines.push(
					`${name}: luminance ${luminance(none, whole).toFixed(3)} -> ${luminance(m, whole).toFixed(3)}, changed ${changed(none, m, whole).toFixed(3)}`,
				);
				expect(changed(none, m, whole)).toBeGreaterThan(0.05);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.setTerrain([]);
			v.view.destroy();
			await v.view.gone();
			note("valley.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"lies on a lake at dawn, glowing toward the sun in its SunColor",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const lake = lakeTerrain();
			v.view.setTerrain(lake.blocks);
			v.view.setWater(lake.water);
			v.view.setWaterLook({ ...WATER_DEFAULT, waveSize: 0, waveSpeed: 0 });
			const lit = (mist?: Settings) =>
				lightingWith(mist ? { MistEffect: mist } : {}, { time: "06:10:00" });
			const sun = lit().sun as number[];
			lines.push(`sun at dawn ${sun.map((x) => x.toFixed(3))}`);
			const eye = [24, LAKE + 5, 200];
			const toSun = camera(eye, [eye[0] + sun[0] * 400, eye[1] + 10, eye[2] + sun[2] * 400]);
			const away = camera(eye, [eye[0] - sun[0] * 400, eye[1] + 10, eye[2] - sun[2] * 400]);
			const lakeMist = {
				Height: LAKE + 10,
				Falloff: 10,
				Density: 0.75,
				Distance: 300,
				Patchiness: 0.4,
			};
			const whole = rows(w, h, 0, 1);
			for (const [name, pose] of [
				["to-sun", toSun],
				["away", away],
			] as const) {
				const [none] = await v.run(lit(), pose);
				const [plain] = await v.run(lit({ ...lakeMist, Glow: 0 }), pose);
				const [glow] = await v.run(lit({ ...lakeMist, Glow: 1, SunColor: [255, 170, 110] }), pose);
				savePng(`lake-${name}-none`, none, w, h);
				savePng(`lake-${name}-glow0`, plain, w, h);
				savePng(`lake-${name}-glow1`, glow, w, h);
				const c0 = meanColour(plain, whole);
				const c1 = meanColour(glow, whole);
				lines.push(
					`lake ${name}: luminance none ${luminance(none, whole).toFixed(3)}, Glow 0 ${luminance(plain, whole).toFixed(3)}, Glow 1 ${luminance(glow, whole).toFixed(3)}; red-blue Glow 0 ${(c0[0] - c0[2]).toFixed(3)}, Glow 1 ${(c1[0] - c1[2]).toFixed(3)}`,
				);
				if (name === "to-sun") {
					expect(luminance(glow, whole)).toBeGreaterThan(luminance(plain, whole));
					expect(c1[0] - c1[2]).toBeGreaterThan(c0[0] - c0[2]);
				}
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.setTerrain([]);
			v.view.setWater([]);
			v.view.destroy();
			await v.view.gone();
			note("lake.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"drifts its wisps with GlobalWind under Wind Always, not under Wind Off, and by Speed",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const wind = [12, 0, 6];
			const base = {
				Height: 12,
				Falloff: 10,
				Density: 0.8,
				Distance: 300,
				Patchiness: 0.9,
				WispSize: 30,
			};
			const lower = rows(w, h, 0.45, 1);
			for (const [name, mist, preview, moves] of [
				["preview-off", base, false, false],
				["preview-on", base, true, true],
				["wind-off-preview-on", { ...base, Wind: "Off" }, true, false],
				["wind-always", { ...base, Wind: "Always" }, false, true],
				["speed", { ...base, Wind: "Off", Speed: 6, Direction: 90 }, false, true],
			] as const) {
				const [a, b] = await v.run(
					lightingWith({ MistEffect: mist }, { wind }),
					LOW,
					[0, 4],
					preview,
				);
				const share = changed(a, b, lower);
				lines.push(
					`${name}: pixels changed over 4 s ${share.toFixed(3)}, animates ${v.view.animates()}`,
				);
				savePng(`wind-${name}-0s`, a, w, h);
				savePng(`wind-${name}-4s`, b, w, h);
				if (moves) expect(share, name).toBeGreaterThan(0.02);
				else expect(hash(b), name).toBe(hash(a));
				expect(v.view.animates(), name).toBe(moves);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("wind.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"is drawn under a SketchbookEffect's page, and with Rendering's Mist off is not",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			v.view.setTerrain(terrain.blocks);
			const valley = VALLEY;
			const whole = rows(w, h, 0, 1);
			const [page] = await v.run(lightingWith({ SketchbookEffect: {} }), ACROSS);
			const [paged] = await v.run(
				lightingWith({ SketchbookEffect: {}, MistEffect: valley }),
				ACROSS,
			);
			savePng("sketchbook-none", page, w, h);
			savePng("sketchbook-mist", paged, w, h);
			lines.push(`sketchbook: changed by the mist ${changed(page, paged, whole).toFixed(3)}`);
			expect(changed(page, paged, whole)).toBeGreaterThan(0.05);
			// Rendering's Mist off, or the effect not Enabled: the frame without it.
			const [bare] = await v.run(lightingWith(), ACROSS);
			const [off] = await v.run(lightingWith({ MistEffect: valley }), ACROSS, [0], false, {
				...v.features,
				mist: false,
			});
			const [disabled] = await v.run(
				lightingWith({ MistEffect: { ...valley, Enabled: false } }),
				ACROSS,
			);
			expect(hash(off)).toBe(hash(bare));
			expect(hash(disabled)).toBe(hash(bare));
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.setTerrain([]);
			v.view.destroy();
			await v.view.gone();
			note("sketchbook.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)("costs", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			v.view.setTerrain(terrain.blocks);
			const valley = VALLEY;
			// The mist's pass alone, by timestamps: its pipeline drawn 20 times into a target.
			const inner = v.view as unknown as {
				device: GPUDevice;
				depth: GPUTexture;
				mistGpu: {
					pipeline(samples: number, build: unknown): GPURenderPipeline | null;
					draw(...args: unknown[]): void;
				};
				lighting: Lighting;
				frameVp: Float32Array;
			};
			for (const patch of [0, 0.6]) {
				await v.run(lightingWith({ MistEffect: { ...valley, Patchiness: patch } }), ACROSS);
				const d = inner.device;
				if (!d.features.has("timestamp-query")) {
					lines.push("no timestamps on this adapter");
					break;
				}
				const pipe = inner.mistGpu.pipeline(1, () => undefined)!;
				const target = d.createTexture({ size: [w, h], format: "bgra8unorm", usage: 0x10 });
				const set = d.createQuerySet({ type: "timestamp", count: 2 });
				const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
				const read = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
				const times: number[] = [];
				for (let k = 0; k < 40; k++) {
					const e = d.createCommandEncoder();
					const pass = e.beginRenderPass({
						timestampWrites: {
							querySet: set,
							beginningOfPassWriteIndex: 0,
							endOfPassWriteIndex: 1,
						},
						colorAttachments: [{ view: target.createView(), loadOp: "load", storeOp: "store" }],
					});
					for (let r = 0; r < 20; r++)
						inner.mistGpu.draw(
							pass,
							pipe,
							inner.depth,
							inner.lighting.mist,
							inner.lighting,
							inner.frameVp,
							ACROSS.eye,
							0.001,
						);
					pass.end();
					e.resolveQuerySet(set, 0, 2, resolve, 0);
					e.copyBufferToBuffer(resolve, 0, read, 0, 16);
					d.queue.submit([e.finish()]);
					await read.mapAsync(0x01);
					const t = new BigUint64Array(read.getMappedRange().slice(0));
					read.unmap();
					times.push(Number(t[1] - t[0]) / 1e6 / 20);
				}
				times.sort((a, b) => a - b);
				lines.push(
					`${w}x${h} mist pass alone, Patchiness ${patch}: median ${times[20].toFixed(3)} ms`,
				);
				target.destroy();
			}
			// The whole frame, drawn and waited for, with the mist against without:
			// on the screen, the place's pass split for it; graded, laid once the
			// place's pass ends. Wall-clock, so the page's share is in it.
			const timed = async (lit: Lighting) => {
				await v.run(lit, ACROSS);
				const out: number[] = [];
				const nudge = camera([ACROSS.eye[0] + 0.01, ACROSS.eye[1], ACROSS.eye[2]], ACROSS.at);
				for (let k = 0; k < 120; k++) {
					const t0 = performance.now();
					v.view.draw(k % 2 ? ACROSS : nudge, false);
					await v.view.settled();
					if (k > 20) out.push(performance.now() - t0);
				}
				return out.sort((a, b) => a - b)[Math.floor(out.length / 2)];
			};
			for (const grade of [false, true]) {
				const without = await timed(lightingWith({}, { grade }));
				const withMist = await timed(
					lightingWith({ MistEffect: { ...valley, Patchiness: 0.6 } }, { grade }),
				);
				lines.push(
					`${w}x${h} ${grade ? "graded (laid after the place's pass)" : "to the screen (pass split)"}: frame drawn and waited for, median ${without.toFixed(3)} -> ${withMist.toFixed(3)} ms (+${(withMist - without).toFixed(3)})`,
				);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.setTerrain([]);
			v.view.destroy();
			await v.view.gone();
		}
		note("costs.txt", lines);
	});
});
