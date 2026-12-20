/**
 * A WeatherEffect drawn on Dawn (weather.ts, weatherGpu.ts, webgpu.ts's
 * ownShader): a dark street of parts under a blank place's Lighting, and the
 * fixture's hills for snow on terrain. Without a WeatherEffect the frames
 * are rc.9's, byte for byte, at 1080p and 2732x2048. With one: rain light
 * and heavy, snow, sleet, a slant and GlobalWind; rain moving between frames
 * and filling the air wherever the camera goes; a wet street with and
 * without an SSREffect; snow lying on parts and terrain; rain and snow as
 * ink on a SketchbookEffect's page; and what each costs the scene's pass.
 * Without an adapter the tests are skipped.
 *
 * WEATHERFX_OUT names a folder for the frames and the numbers.
 * WEATHERFX_SRC names another tree's src (rc.9's, extracted), for the
 * default frames to be hashed against: only that test runs then, writing
 * `default-<WEATHERFX_TAG>.txt`.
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

const OUT = process.env.WEATHERFX_OUT;
const ROOT = process.env.WEATHERFX_SRC ?? "../src";
const TAG = process.env.WEATHERFX_TAG ?? "branch";
const OTHER_TREE = !!process.env.WEATHERFX_SRC;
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
const bool = (b: boolean) => ({ type: 0x03, value: new Uint8Array([b ? 1 : 0]) });

/** A Roswaal object's settings by name: a string for an enum, a number or a boolean for the rest. */
type Settings = Record<string, string | number | boolean>;

/**
 * A blank place's Lighting (Studio's own, an Atmosphere) at `time`, with
 * GlobalWind and, with `weather`, a WeatherEffect in Lighting; an
 * SSREffect and a SketchbookEffect beside it where asked.
 */
function lightingWith(
	weather: Settings | null,
	opts: {
		wind?: number[];
		time?: string;
		ssr?: boolean;
		sketchbook?: boolean;
		clear?: boolean;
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
	const own = (className: string, settings: Settings) => {
		const attrs = Object.entries(settings).map(([name, v]) => ({
			name,
			...(typeof v === "string" ? text(v) : typeof v === "boolean" ? bool(v) : double(v)),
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
	if (opts.ssr) own("SSREffect", { Materials: "Glass=1" });
	if (opts.sketchbook) own("SketchbookEffect", {});
	if (weather) own("WeatherEffect", weather);
	return readLighting(doc);
}

/** A dark street of parts: a road, kerbs, blocks either side, a metal post and a glass pane. */
function street(size = 2048) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const template =
		scene.kinds.block.count > 0
			? scene.kinds.block.data.slice(0, SCENE_STRIDE)
			: new Float32Array(SCENE_STRIDE);
	const material = (name: string) => MATERIALS.findIndex((m: { name: string }) => m.name === name);
	const row = (s: number[], at: number[], id: number, colour: number, mat = "SmoothPlastic") => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = material(mat);
		part.set([s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]], 0);
		part.set(at, 9);
		return part;
	};
	const rows = [
		row([size, 16, size], [0, -8, 0], 9000, 0xff3a3a3d, "Concrete"),
		row([24, 0.6, 400], [0, 0.3, -100], 9001, 0xff2a2a2c, "SmoothPlastic"),
		row([3, 1, 400], [-13.5, 0.5, -100], 9002, 0xff8a8a8a, "Concrete"),
		row([3, 1, 400], [13.5, 0.5, -100], 9003, 0xff8a8a8a, "Concrete"),
		row([20, 30, 30], [-26, 15, -40], 9004, 0xff9c4a35, "Brick"),
		row([20, 44, 26], [-26, 22, -90], 9005, 0xffc9b48a, "Concrete"),
		row([20, 24, 34], [26, 12, -50], 9006, 0xff5a7a96, "SmoothPlastic"),
		row([20, 52, 30], [26, 26, -110], 9007, 0xffd9d4c8, "Plastic"),
		row([1, 12, 1], [9, 6, -20], 9008, 0xffb0b4b8, "Metal"),
		row([8, 8, 8], [-4, 4.6, -60], 9009, 0xff3c7ad0, "Plastic"),
		row([16, 0.4, 16], [40, 0.2, 20], 9010, 0xff6b8f3a, "Grass"),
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
/** Down the street at head height. */
const STREET = camera([0, 6, 30], [0, 4, -60]);
/** Low over the road, looking along it: the wet road reflecting the blocks. */
const ROAD = camera([2, 2.2, 28], [0, 1.2, -60]);
/** From above the street, for the snow on what faces up. */
const ABOVE = camera([50, 60, 60], [0, 0, -50]);
/** Moved far along: the rain fills the air there too. */
const AWAY = camera([300, 6, 330], [300, 4, 240]);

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

/** The share of a mask's pixels near white: snow lying, or flakes. */
function whiteShare(rgba: Uint8Array, mask: Uint8Array): number {
	let n = 0;
	let w = 0;
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		n++;
		if (rgba[i * 4] > 200 && rgba[i * 4 + 1] > 200 && rgba[i * 4 + 2] > 200) w++;
	}
	return w / Math.max(1, n);
}

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

describe.skipIf(!found)("A WeatherEffect on Dawn", () => {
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
		const scene = street();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as { building: Set<string>; weatherFrom?: number };
		/** Seconds since the view was made, as the weather counts them: set, not waited for. */
		const at = (seconds: number) => {
			inner.weatherFrom = performance.now() - seconds * 1000;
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
		/** Frames under `lighting` (Roswaal's objects on, the preview as said) at each of `times`, from `pose`. */
		const run = async (
			lighting: Lighting,
			pose: Camera,
			times: number[] = [1],
			preview = false,
		): Promise<Uint8Array[]> => {
			view.setLighting(litFor(lighting, features, true, true, preview));
			at(0);
			for (let round = 0; round < 2; round++) {
				for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
					await frame(pose);
					await new Promise((done) => setTimeout(done, 0));
				}
				await view.pipelinesReady();
			}
			for (let i = 0; i < 8; i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			const frames: Uint8Array[] = [];
			for (const t of times) {
				at(t);
				await frame(pose);
				at(t);
				await frame(pose);
				frames.push(await read());
			}
			return frames;
		};
		return { view, features, run, inner };
	}

	it("draws the default frames as rc.9 did at 1080p and 2732x2048, with no WeatherEffect", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			for (const [name, pose] of [
				["street", STREET],
				["road", ROAD],
				["above", ABOVE],
			] as const) {
				const [f] = await v.run(lightingWith(null, { wind: [20, 0, 10] }), pose);
				lines.push(`${w}x${h} ${name}: ${hash(f)}`);
				savePng(`default-${TAG}-${w}x${h}-${name}`, f, w, h);
			}
			// SSREffect and SketchbookEffect frames too: their own pipelines and the page.
			const [s] = await v.run(lightingWith(null, { ssr: true }), ROAD);
			lines.push(`${w}x${h} road with an SSREffect: ${hash(s)}`);
			const [k] = await v.run(lightingWith(null, { sketchbook: true }), STREET);
			lines.push(`${w}x${h} street with a SketchbookEffect: ${hash(k)}`);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note(`default-${TAG}.txt`, lines);
	});

	it.skipIf(OTHER_TREE)(
		"draws rain light and heavy, snow, sleet, a slant and GlobalWind, moving and wrapping round the camera",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const whole = rows(w, h, 0, 1);
			const [bare] = await v.run(lightingWith(null), STREET);
			savePng("none-street", bare, w, h);
			const cases: [string, Settings, number[]?][] = [
				["rain-light", { Precipitation: "Rain", Intensity: 0.2 }],
				["rain-heavy", { Precipitation: "Rain", Intensity: 1 }],
				["snow", { Precipitation: "Snow", Intensity: 0.7 }],
				["sleet", { Precipitation: "Sleet", Intensity: 0.8 }],
				["rain-slant-30", { Precipitation: "Rain", Intensity: 0.8, Angle: 30, Direction: 0 }],
				["rain-wind-always", { Precipitation: "Rain", Intensity: 0.8, Wind: "Always" }, [30, 0, 0]],
				["snow-wind-always", { Precipitation: "Snow", Intensity: 0.8, Wind: "Always" }, [12, 0, 6]],
				["rain-wind-off", { Precipitation: "Rain", Intensity: 0.8, Wind: "Off" }, [30, 0, 0]],
			];
			const got: Record<string, Uint8Array> = {};
			for (const [name, settings, wind] of cases) {
				const [a, b] = await v.run(lightingWith(settings, { wind }), STREET, [1, 1.05]);
				got[name] = a;
				const share = changed(bare, a, whole);
				const moved = changed(a, b, whole);
				lines.push(
					`${name}: pixels changed from no weather ${share.toFixed(4)}, moved in 0.05 s ${moved.toFixed(4)}, luminance ${luminance(bare, whole).toFixed(4)} -> ${luminance(a, whole).toFixed(4)}`,
				);
				savePng(name, a, w, h);
				expect(share, name).toBeGreaterThan(0.002);
				expect(moved, name).toBeGreaterThan(0.001);
			}
			// Heavier rain changes more of the frame than light.
			expect(changed(bare, got["rain-heavy"], whole)).toBeGreaterThan(
				changed(bare, got["rain-light"], whole),
			);
			// The slant and the wind are other frames than straight down; Wind Off is straight down.
			expect(changed(got["rain-slant-30"], got["rain-wind-always"], whole)).toBeGreaterThan(0.001);
			// Wrapped round the camera: as much rain far along as here.
			const [there] = await v.run(lightingWith(null), AWAY);
			const [rainThere] = await v.run(
				lightingWith({ Precipitation: "Rain", Intensity: 1 }),
				AWAY,
				[1],
			);
			const hereShare = changed(bare, got["rain-heavy"], whole);
			const thereShare = changed(there, rainThere, whole);
			lines.push(
				`rain heavy 420 studs away: pixels changed ${thereShare.toFixed(4)} (here ${hereShare.toFixed(4)})`,
			);
			savePng("rain-heavy-away", rainThere, w, h);
			expect(thereShare).toBeGreaterThan(hereShare * 0.4);
			// Under a SketchbookEffect: ink on the page.
			for (const kind of ["Rain", "Snow"]) {
				const [page] = await v.run(lightingWith(null, { sketchbook: true }), STREET);
				const [inked] = await v.run(
					lightingWith({ Precipitation: kind, Intensity: 0.8 }, { sketchbook: true }),
					STREET,
				);
				const c = changed(page, inked, whole);
				lines.push(`${kind} on a SketchbookEffect's page: pixels changed ${c.toFixed(4)}`);
				savePng(`sketchbook-${kind.toLowerCase()}`, inked, w, h);
				savePng("sketchbook-none", page, w, h);
				expect(c).toBeGreaterThan(0.002);
			}
			// Particle resolution Half: into the half-size effects' layer, with a glow pass to lay it.
			v.view.setParticleHalf(true);
			const glowing = lightingWith({ Precipitation: "Rain", Intensity: 1 }, { sketchbook: false });
			glowing.post = { ...glowing.post, bloom: { intensity: 1, size: 24, threshold: 0.9 } };
			const [half] = await v.run(glowing, STREET);
			const halfShare = changed(bare, half, whole);
			lines.push(`rain heavy at Particle resolution Half: pixels changed ${halfShare.toFixed(4)}`);
			savePng("rain-heavy-half", half, w, h);
			expect(halfShare).toBeGreaterThan(0.02);
			v.view.setParticleHalf(false);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("falling.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"wets the street, puddles reflecting the more with an SSREffect, and lays snow on parts and terrain",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const ground = rows(w, h, 0.55, 1);
			const dry = { Precipitation: "None", Wetness: 0 };
			const wet = { Precipitation: "Rain", Intensity: 0.6, Wetness: 1, Splashes: false };
			const [d0] = await v.run(lightingWith(null), ROAD);
			const [d1] = await v.run(lightingWith(wet), ROAD);
			const [s0] = await v.run(lightingWith(null, { ssr: true }), ROAD);
			const [s1] = await v.run(lightingWith(wet, { ssr: true }), ROAD);
			const [n0] = await v.run(lightingWith({ ...wet, Precipitation: "None" }), ROAD);
			savePng("wet-road-dry", d0, w, h);
			savePng("wet-road", d1, w, h);
			savePng("wet-road-still", n0, w, h);
			savePng("wet-road-ssr-dry", s0, w, h);
			savePng("wet-road-ssr", s1, w, h);
			lines.push(
				`road luminance: dry ${luminance(d0, ground).toFixed(4)}, wet ${luminance(n0, ground).toFixed(4)}; pixels changed by wetness ${changed(d0, n0, ground).toFixed(4)}`,
			);
			lines.push(
				`with an SSREffect: dry ${luminance(s0, ground).toFixed(4)}, wet ${luminance(s1, ground).toFixed(4)}; wet with and without it differ on ${changed(d1, s1, ground).toFixed(4)} of the road`,
			);
			expect(changed(d0, n0, ground)).toBeGreaterThan(0.05);
			expect(changed(d1, s1, ground)).toBeGreaterThan(changed(d0, s0, ground));
			// Splashes: the wet road rings, frame to frame.
			const [r0, r1] = await v.run(
				lightingWith({ ...wet, Precipitation: "Rain", Splashes: true, Intensity: 1 }),
				ROAD,
				[2, 2.3],
			);
			const [q0, q1] = await v.run(
				lightingWith({ ...wet, Precipitation: "None", Splashes: true }),
				ROAD,
				[2, 2.3],
			);
			savePng("wet-road-splashes", r0, w, h);
			lines.push(
				`splashes: road pixels changed in 0.3 s ${changed(r0, r1, ground).toFixed(4)}; wet with nothing falling ${changed(q0, q1, ground).toFixed(4)}`,
			);
			expect(changed(q0, q1, ground)).toBe(0);
			// Snow on parts, from above.
			const above = rows(w, h, 0, 1);
			const [a0] = await v.run(lightingWith(dry), ABOVE);
			const [a1] = await v.run(lightingWith({ ...dry, SnowCover: 0.4 }), ABOVE);
			const [a2] = await v.run(lightingWith({ ...dry, SnowCover: 1 }), ABOVE);
			const [a3] = await v.run(
				lightingWith({ Precipitation: "Snow", Intensity: 0.7, SnowCover: 1 }),
				ABOVE,
			);
			savePng("snow-parts-none", a0, w, h);
			savePng("snow-parts-0.4", a1, w, h);
			savePng("snow-parts-1", a2, w, h);
			savePng("snow-parts-1-falling", a3, w, h);
			lines.push(
				`snow on parts: white share none ${whiteShare(a0, above).toFixed(4)}, 0.4 ${whiteShare(a1, above).toFixed(4)}, 1 ${whiteShare(a2, above).toFixed(4)}`,
			);
			expect(whiteShare(a2, above)).toBeGreaterThan(whiteShare(a1, above));
			expect(whiteShare(a1, above)).toBeGreaterThan(whiteShare(a0, above));
			// Below Level 10, none on the surfaces.
			const low = await viewOf(w, h, 8);
			const [l0] = await low.run(lightingWith(dry), ABOVE);
			const [l1] = await low.run(lightingWith({ ...dry, SnowCover: 1, Wetness: 1 }), ABOVE);
			lines.push(
				`Level 8: pixels changed by SnowCover and Wetness ${changed(l0, l1, above).toFixed(4)}`,
			);
			expect(changed(l0, l1, above)).toBe(0);
			low.view.destroy();
			await low.view.gone();
			// Terrain: the fixture's hills.
			const terrain = fixtureTerrain();
			const centre = terrain.min.map((x, a) => (x + terrain.max[a]) / 2);
			const over = camera(
				[centre[0] + 160, terrain.max[1] + 90, centre[2] + 160],
				[centre[0], terrain.min[1], centre[2]],
			);
			v.view.setTerrain(terrain.blocks);
			const [t0] = await v.run(lightingWith(dry, { clear: true }), over);
			const [t1] = await v.run(lightingWith({ ...dry, SnowCover: 0.5 }, { clear: true }), over);
			const [t2] = await v.run(lightingWith({ ...dry, SnowCover: 1 }, { clear: true }), over);
			const [t3] = await v.run(lightingWith({ ...dry, Wetness: 1 }, { clear: true }), over);
			savePng("snow-terrain-none", t0, w, h);
			savePng("snow-terrain-0.5", t1, w, h);
			savePng("snow-terrain-1", t2, w, h);
			savePng("wet-terrain", t3, w, h);
			lines.push(
				`snow on terrain: white share none ${whiteShare(t0, above).toFixed(4)}, 0.5 ${whiteShare(t1, above).toFixed(4)}, 1 ${whiteShare(t2, above).toFixed(4)}; wet terrain luminance ${luminance(t0, above).toFixed(4)} -> ${luminance(t3, above).toFixed(4)}`,
			);
			expect(whiteShare(t2, above)).toBeGreaterThan(whiteShare(t0, above) + 0.05);
			v.view.setTerrain([]);
			const modules = [
				...(v.inner as unknown as { ownModules: Map<string, unknown> }).ownModules.keys(),
			];
			lines.push(`own modules built: ${modules.join("; ")}`);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("surfaces.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"costs the scene's pass what the budget allows, at 1080p and 2732x2048",
		{
			timeout: 900_000,
		},
		async () => {
			const lines: string[] = [];
			for (const [w, h, level] of [
				[1920, 1080, 21],
				[2732, 2048, 21],
				[2732, 2048, 10],
			]) {
				const v = await viewOf(w, h, level);
				const timed = async (lit: Lighting) => {
					await v.run(lit, STREET);
					const times: number[] = [];
					const nudge = camera([STREET.eye[0] + 0.01, STREET.eye[1], STREET.eye[2]], STREET.at);
					for (let k = 0; k < 160; k++) {
						v.view.draw(k % 2 ? STREET : nudge, false);
						await v.view.settled();
						await new Promise((done) => setTimeout(done, 2));
						const gpu = v.view.stats().gpu;
						if (k > 20 && gpu) times.push(gpu.scene);
					}
					// The mean: this adapter's timestamps come in steps of some 0.066 ms.
					return times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
				};
				/**
				 * The falling's own draw, ms, median of 40 passes each drawing it 20
				 * times over a cleared depth (every streak passes the test): `count` of them.
				 */
				const fallCost = async (count: number): Promise<number> => {
					const inner = v.view as unknown as {
						device: GPUDevice;
						format: GPUTextureFormat;
						weatherGpu?: { pipes: { full?: GPURenderPipeline }; group: GPUBindGroup };
					};
					const d = inner.device;
					const pipe = inner.weatherGpu?.pipes.full;
					if (!pipe || !d.features.has("timestamp-query")) return Number.NaN;
					const set = d.createQuerySet({ type: "timestamp", count: 2 });
					const resolve = d.createBuffer({ size: 16, usage: 0x200 | 0x04 });
					const readBack = d.createBuffer({ size: 16, usage: 0x08 | 0x01 });
					const colour = d.createTexture({ size: [w, h], format: inner.format, usage: 0x10 });
					const depth = d.createTexture({ size: [w, h], format: "depth32float", usage: 0x10 });
					const times: number[] = [];
					for (let k = 0; k < 40; k++) {
						const e = d.createCommandEncoder();
						const pass = e.beginRenderPass({
							timestampWrites: {
								querySet: set,
								beginningOfPassWriteIndex: 0,
								endOfPassWriteIndex: 1,
							},
							colorAttachments: [{ view: colour.createView(), loadOp: "clear", storeOp: "store" }],
							depthStencilAttachment: {
								view: depth.createView(),
								depthClearValue: 0,
								depthLoadOp: "clear",
								depthStoreOp: "discard",
							},
						});
						pass.setPipeline(pipe);
						pass.setBindGroup(0, inner.weatherGpu!.group);
						for (let r = 0; r < 20; r++) pass.draw(6, count);
						pass.end();
						e.resolveQuerySet(set, 0, 2, resolve, 0);
						e.copyBufferToBuffer(resolve, 0, readBack, 0, 16);
						d.queue.submit([e.finish()]);
						await readBack.mapAsync(0x01);
						const t = new BigUint64Array(readBack.getMappedRange().slice(0));
						readBack.unmap();
						times.push(Number(t[1] - t[0]) / 1e6 / 20);
					}
					colour.destroy();
					depth.destroy();
					times.sort((a, b) => a - b);
					return times[20];
				};
				const none = await timed(lightingWith(null));
				const out: string[] = [];
				for (const [name, settings] of [
					["rain 1", { Precipitation: "Rain", Intensity: 1 }],
					["snow 1", { Precipitation: "Snow", Intensity: 1 }],
					[
						"wet 1 + splashes, nothing falling",
						{ Precipitation: "Rain", Intensity: 0.001, Wetness: 1 },
					],
					["snow cover 1", { Precipitation: "None", SnowCover: 1 }],
					["rain 1 + wet 1", { Precipitation: "Rain", Intensity: 1, Wetness: 1 }],
				] as const) {
					const t = await timed(lightingWith(settings));
					out.push(`${name} ${t.toFixed(3)} (+${(t - none).toFixed(3)})`);
					// What falls, alone: as many as this level draws of it.
					const { weatherAtLevel, weatherCount } = await from(
						"extensions/placeEditor/app/viewport/weather.js",
					);
					const q = weatherAtLevel(level, false);
					const w0 = (v.view as unknown as { lighting: { weather?: unknown } }).lighting.weather;
					const n = w0 ? weatherCount(w0, q) : 0;
					if (n > 100)
						out.push(
							`  (${name}: its ${n} drawn alone ${(await fallCost(n)).toFixed(3)} ms, touch's ${Math.round(n / 2)} ${(await fallCost(Math.round(n / 2))).toFixed(3)} ms)`,
						);
				}
				lines.push(
					`${w}x${h} Level ${level} scene pass, mean ms: none ${none.toFixed(3)}; ${out.join("; ")}`,
				);
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("cost.txt", lines);
		},
	);
});
