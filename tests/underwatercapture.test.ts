/**
 * Under terrain's water on Dawn (water.ts's underFog): past where its fog
 * ends there is that fog's colour and nothing else, whatever the sky holds,
 * and whatever stands there with a light of its own; and the sky's light, and
 * its clouds, come down through the surface near over the eye. Without an
 * adapter the tests are skipped.
 *
 * WATER_CAPTURES names a folder to write each frame into as a PNG, to look at.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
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
import type { SceneBeam } from "../src/extensions/placeEditor/core/effects.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.WATER_CAPTURES;
const FOV_Y = (70 * Math.PI) / 180;

// The tree's own modules, this branch's or the one named.
const from = (p: string) => import(/* @vite-ignore */ `../src/${p}`);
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
const { waterMap } = await from("extensions/placeEditor/core/waterMap.js");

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
		const over = className === "CloudLayer" ? lighting.children.at(-1)! : lighting;
		over.children.push({
			className: "Folder",
			name: className,
			parent: over,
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

const row = (size: number[], at: number[], id: number, colour: number, material: string) => {
	const part = new Float32Array(SCENE_STRIDE);
	const words = new Uint32Array(part.buffer);
	words[12] = colour >>> 0;
	words[13] = id;
	words[14] = MATERIALS.findIndex((m: { name: string }) => m.name === material);
	part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
	part.set(at, 9);
	return part;
};
type Rows = Float32Array[];
/** A scene of these solid parts and these seen through, with nothing else in it. */
function sceneOf(solid: Rows, clear: Rows) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const set = (rows: Rows) => {
		const data = new Float32Array(rows.length * SCENE_STRIDE);
		rows.forEach((r, k) => {
			data.set(r, k * SCENE_STRIDE);
		});
		const none = Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]);
		return { ...Object.fromEntries(none), block: { data, count: rows.length } };
	};
	return {
		...scene,
		kinds: set(solid),
		translucent: set(clear),
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

/** The sea's level and its floor's, studs. */
const LEVEL = 224;
const FLOOR = 32;
/** A sea 768 studs square over a level floor, meshed whole. */
function sea() {
	const sand = TERRAIN_MATERIALS.indexOf("Sand");
	const chunks: TerrainChunk[] = [];
	for (let cx = 0; cx <= 5; cx++)
		for (let cy = 0; cy <= 1; cy++)
			for (let cz = 0; cz <= 5; cz++) {
				const material = new Uint8Array(CHUNK_VOXELS);
				const occupancy = new Uint8Array(CHUNK_VOXELS);
				for (let y = 0; y < CHUNK_SIZE; y++) {
					const high = (cy * CHUNK_SIZE + y) * 4;
					const is = high < FLOOR ? sand : high < LEVEL ? WATER : 0;
					if (!is) continue;
					for (let z = 0; z < CHUNK_SIZE; z++)
						for (let x = 0; x < CHUNK_SIZE; x++) {
							const i = voxelIndex(x, y, z);
							material[i] = is;
							occupancy[i] = 255;
						}
				}
				chunks.push({ x: cx, y: cy, z: cz, uniform: null, material, occupancy, liquid: null });
			}
	const bytes = encodeSmoothGrid({ version: 1, chunkShift: 5, chunks });
	const looks = terrainLooks(null, null);
	const solid = new TerrainMesher(bytes, Uint32Array.from(looks, packTerrainLook));
	const water = new WaterMesher(solid.source, solid.cache);
	return {
		map: waterMap(solid.source),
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
const SIZE: [number, number] = [640, 360];

describe.skipIf(!found)("under the sea on Dawn", () => {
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

	async function viewOf(scene: ReturnType<typeof sceneOf>, level = 21) {
		const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view = new WebGpuView("off");
		const stand = standInCanvas(...SIZE);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(...SIZE);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		view.water.clock = 5;
		const inner = view as unknown as {
			building: Set<string>;
			clouds?: { ready(made: () => void): boolean };
		};
		const frame = async (c: Camera) => {
			view.draw(c, false);
			await view.settled();
		};
		/** The frame from `pose` under `lighting`, once all it needs is made. */
		const run = async (lighting: Lighting, pose: Camera): Promise<Uint8Array> => {
			view.setLighting(litFor(lighting, features, true, true, false));
			for (let r = 0; r < 2; r++) {
				for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
					await frame(pose);
					await new Promise((done) => setTimeout(done, 0));
				}
				await view.pipelinesReady();
			}
			for (
				let i = 0;
				i < 600 && lighting.clouds && !(inner.clouds?.ready(() => undefined) ?? true);
				i++
			)
				await frame(pose);
			for (let i = 0; i < 40; i++) await frame(pose);
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		return { view, run };
	}
	const { blocks, water, map } = sea();
	/** The middle of the sea, looking level: its floor, sides and surface are all past the fog's end. */
	const LEVEL_LOOK = camera([384, 128, 384], [384, 128, 0]);
	const UP = (depth: number) => camera([384, LEVEL - depth, 384], [384, LEVEL - depth + 70, 300]);
	const SKY = { clouds: { cover: 0.7, density: 0.8, colour: [1, 1, 1], wind: [0, 0] } };
	const MIST = { Height: 200, Falloff: 30, Density: 0.9, Distance: 150 };
	const post = (p: object, time?: string) => {
		const l = lightingWith({}, { time });
		return { ...l, post: { ...l.post, ...p } };
	};
	const RAYS = { sunRays: { intensity: 1, spread: 1 } };
	const lights = (): [string, Lighting][] => [
		["nothing else", lightingWith()],
		["Clouds", { ...lightingWith(), ...SKY }],
		["a CloudEffect's layers", lightingWith({ CloudEffect: {}, CloudLayer: {} })],
		["mist", lightingWith({ MistEffect: MIST })],
		["rain", lightingWith({ WeatherEffect: { Precipitation: "Rain", Intensity: 1 } })],
		["sun rays", post(RAYS)],
		["bloom", post({ bloom: { intensity: 2, size: 40, threshold: 0.5 } })],
		["a low sun, its rays and clouds", { ...post(RAYS, "17:45:00"), ...SKY }],
		["the moon and clouds", { ...lightingWith({}, { time: "00:00:00" }), ...SKY }],
	];
	/** The most any pixel is off the one in the middle. */
	const uneven = (f: Uint8Array) => {
		const mid = ((SIZE[1] >> 1) * SIZE[0] + (SIZE[0] >> 1)) * 4;
		let most = 0;
		for (let i = 0; i < f.length; i++) most = Math.max(most, Math.abs(f[i] - f[mid + (i % 4)]));
		return most;
	};
	/** The share of pixels that differ. */
	const unlike = (a: Uint8Array, b: Uint8Array) => {
		let n = 0;
		for (let i = 0; i < a.length; i += 4)
			if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
		return n / (a.length / 4);
	};
	const seaIn = async (scene: ReturnType<typeof sceneOf>, level = 21) => {
		const v = await viewOf(scene, level);
		v.view.setTerrain(blocks);
		v.view.setWaterLook(WATER_DEFAULT);
		v.view.setWater(water);
		return v;
	};

	it.each([21, 10, 1])(
		"shows its fog's colour alone past where that ends, whatever the sky holds, at level %i",
		async (level) => {
			const v = await seaIn(sceneOf([], []), level);
			for (const [what, lighting] of lights()) {
				const f = await v.run(lighting, LEVEL_LOOK);
				savePng(`sea-${level}-${what}`, f, ...SIZE);
				expect(uneven(f), what).toBe(0);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
		},
		600_000,
	);

	it("shows clouds through its surface near over the eye, and nothing of them from deep down", async () => {
		const v = await seaIn(sceneOf([], []));
		const of = async (depth: number) => {
			const plain = await v.run(lightingWith(), UP(depth));
			const clouds = await v.run({ ...lightingWith(), ...SKY }, UP(depth));
			savePng(`sea-up-${depth}`, clouds, ...SIZE);
			return unlike(plain, clouds);
		};
		expect(await of(30)).toBeGreaterThan(0.1);
		expect(await of(140)).toBe(0);
		v.view.destroy();
	}, 600_000);

	it("draws the same in the sea and over it with the grid's voxels to go by, and the sky from below its bed", async () => {
		const v = await seaIn(sceneOf([], []));
		const sky = { ...lightingWith(), ...SKY };
		const poses = {
			deep: LEVEL_LOOK,
			near: UP(30),
			shallow: UP(1),
			"over it": camera([384, LEVEL + 6, 384], [384, LEVEL, 200]),
		};
		for (const [what, pose] of Object.entries(poses)) {
			v.view.setWaterMap(null);
			const was = await v.run(sky, pose);
			v.view.setWaterMap(map);
			expect(unlike(was, await v.run(sky, pose)), what).toBe(0);
		}
		// Below the bed, looking up past the grid's side: fog alone, as the surface alone has it.
		const below = camera([384, -60, 384], [384, -20, 0]);
		v.view.setWaterMap(null);
		expect(uneven(await v.run(sky, below))).toBe(0);
		v.view.setWaterMap(map);
		const f = await v.run(sky, below);
		savePng("sea-below-the-bed", f, ...SIZE);
		expect(uneven(f)).toBeGreaterThan(50);
		// As it is with no water at all, but where the sea's own sides show.
		v.view.setWater([]);
		v.view.setWaterMap(null);
		expect(unlike(await v.run(sky, below), f)).toBeLessThan(0.05);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 600_000);

	it("hides Neon and its glow, Glass and a Beam past the fog's end, and shows them near", async () => {
		const at = (z: number) => {
			const frame = (x: number) => ({
				rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
				position: [x, 150, z + 10],
			});
			const s = sceneOf(
				[row([60, 60, 4], [300, 128, z], 9000, 0xffffffff, "Neon")],
				[
					row([60, 60, 4], [384, 128, z], 9001, 0x80ffffff, "Glass"),
					row([60, 60, 4], [460, 128, z], 9002, 0x80ffffff, "SmoothPlastic"),
				],
			);
			const beam = (lightEmission: number): SceneBeam => ({
				id: 1 + lightEmission,
				from: frame(330),
				to: frame(440),
				curve0: 0,
				curve1: 0,
				width0: 12,
				width1: 12,
				segments: 10,
				faceCamera: true,
				textureMode: 0,
				textureLength: 1,
				textureSpeed: 0,
				color: [
					[0, 1, 0.5, 0.2, 0],
					[1, 1, 0.5, 0.2, 0],
				],
				transparency: [
					[0, 0, 0],
					[1, 0, 0],
				],
				lightEmission,
				lightInfluence: 0,
				brightness: 1,
				zOffset: 0,
			});
			return { ...s, effects: { beams: [beam(0), beam(1)], emitters: [] } };
		};
		for (const [z, hidden] of [
			[250, true],
			[340, false],
		] as const) {
			const v = await seaIn(at(z));
			const f = await v.run(lightingWith(), LEVEL_LOOK);
			savePng(`sea-things-${z}`, f, ...SIZE);
			if (hidden) expect(uneven(f)).toBe(0);
			else expect(uneven(f)).toBeGreaterThan(100);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
		}
	}, 600_000);
});
