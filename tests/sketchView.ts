/**
 * A place drawn whole by the view on Dawn, for a SketchbookEffect's own
 * tests (sketchbookperpart.test.ts, sketchbookoil.test.ts): a small bright
 * scene of parts and terrain under a sky with clouds, each part's
 * SketchbookStyle as the scene has it, its frames read back.
 *
 * SKETCH_OUT names a folder for the frames as PNG and for the numbers.
 * SKETCH_ROOT names another tree's `src` to draw with in place of this
 * one's, for frames to be compared with.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { dawnGpu } from "./dawnGpu.js";

export const OUT = process.env.SKETCH_OUT;
const ROOT = process.env.SKETCH_ROOT ?? "../src";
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
const { packTerrainLook, TerrainMesher, terrainLooks } = await from(
	"extensions/placeEditor/core/terrainScene.js",
);

export type Camera = { eye: number[]; at: number[]; near: number; far: number; fovY: number };
// biome-ignore lint/suspicious/noExplicitAny: the other tree's types are its own.
type Any = any;

const held: unknown[] = [];
async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		// Timestamps as the GPU gives them, not rounded to a tenth of a millisecond (see cost).
		const exact = (flags: string[]) => {
			const off = flags
				.filter((f) => f.startsWith("disable-dawn-features="))
				.map((f) => f.slice("disable-dawn-features=".length));
			return create([`disable-dawn-features=${["timestamp_quantization", ...off].join(",")}`]);
		};
		const gpu = await dawnGpu(exact, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter ? { gpu, globals } : null;
	} catch {
		return null;
	}
}
export const found = await dawn();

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

export async function pixels(shown: {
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

export function savePng(name: string, rgba: Uint8Array, width: number, height: number): void {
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

export function note(file: string, lines: string[]): void {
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
export type Settings = Record<string, string | number | boolean | readonly number[]>;

export function roswaalFolder(
	className: string,
	settings: Settings,
	parent: RbxInstance,
): RbxInstance {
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

/** Lighting at 15:00 with clouds of `cover`, and a SketchbookEffect with `page` for its settings where there is one. */
export function lightingWith(
	page: Settings | null,
	more: { cover?: number; time?: string; cloudStyle?: Settings } = {},
): Any {
	const doc = blankPlace();
	const root = (name: string) =>
		doc.roots.find((r: RbxInstance) => r.className === name) as RbxInstance;
	const lighting = root("Lighting");
	// The sun made here is drawn, not a Sky's image nothing downloads.
	lighting.children = lighting.children.filter((c) => c.className !== "Sky");
	lighting.props.set("TimeOfDay", {
		type: "String",
		value: utf8.encode(more.time ?? "15:00:00"),
	});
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
	const float = (value: number): Prop => ({ type: "Float32", value });
	const clouds = plain("Clouds", plain("Terrain", root("Workspace")), [
		["Cover", float(more.cover ?? 0.62)],
		["Density", float(0.7)],
	]);
	if (more.cloudStyle) roswaalFolder("SketchbookStyle", more.cloudStyle, clouds);
	if (page) roswaalFolder("SketchbookEffect", page, lighting);
	return readLighting(doc);
}

/** A part: its kind, size, place, colour, material, how far it is turned about Y, and its style as overridden settings. */
export interface TestPart {
	kind?: "block" | "ball" | "cylinder" | "wedge";
	size: number[];
	at: number[];
	colour: readonly [number, number, number];
	material?: string;
	turn?: number;
	style?: Settings;
}

/** A scene of `parts` alone. */
export function sceneOf(parts: readonly TestPart[]): Any {
	const doc = blankPlace();
	const workspace = doc.roots.find((r: RbxInstance) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, () => 0);
	const rows: Record<string, Float32Array[]> = {};
	const sets: Settings[] = [];
	const styled: number[] = [];
	parts.forEach((part, k) => {
		const row = new Float32Array(SCENE_STRIDE);
		const words = new Uint32Array(row.buffer);
		const [x, y, z] = part.size;
		const [c, s] = [Math.cos(part.turn ?? 0), Math.sin(part.turn ?? 0)];
		row.set([c * x, 0, -s * x, 0, y, 0, s * z, 0, c * z, ...part.at]);
		const [r, g, b] = part.colour;
		words[12] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
		words[13] = 9000 + k;
		words[14] = MATERIALS.findIndex(
			(m: { name: string }) => m.name === (part.material ?? "SmoothPlastic"),
		);
		(rows[part.kind ?? "block"] ??= []).push(row);
		if (part.style) styled.push(9000 + k, sets.push(part.style) - 1);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	);
	const kinds = { ...empty };
	for (const [kind, of] of Object.entries(rows)) {
		const data = new Float32Array(of.length * SCENE_STRIDE);
		of.forEach((row, k) => {
			data.set(row, k * SCENE_STRIDE);
		});
		kinds[kind] = { data, count: of.length };
	}
	return {
		...scene,
		kinds,
		translucent: empty,
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
		...(sets.length > 0 ? { sketchStyles: { sets, rows: styled } } : {}),
	};
}

/** The fixture's terrain, meshed as the worker meshes it, and its box. */
export function fixtureTerrain(): { blocks: Any[]; min: number[]; max: number[] } {
	const file = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");
	const doc = readRbx(new Uint8Array(readFileSync(file)));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain")!;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	const min = [0, 1, 2].map((a) => Math.min(...blocks.map((b) => b.min[a])));
	const max = [0, 1, 2].map((a) => Math.max(...blocks.map((b) => b.max[a])));
	return { blocks, min, max };
}

export const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const FOV_Y = (70 * Math.PI) / 180;

/** The browser's names the view asks for, set on this process; what they were put back by what is returned. */
export function asBrowser(): () => void {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	if (!found) return () => undefined;
	Object.assign(globalThis, found.globals);
	const set = (key: string, value: unknown) => {
		kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, key, { configurable: true, value });
	};
	set("navigator", { gpu: found.gpu, userAgent: "node" });
	set("matchMedia", () => ({
		matches: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
	}));
	set("devicePixelRatio", 1);
	return () => {
		for (const [key, was] of Object.entries(kept))
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
	};
}

/** A view at `level` of a scene, and its frames under one lighting and camera after another. */
export async function viewOf(width: number, height: number, scene: Any, level = 21) {
	const { WebGpuView } = await from("extensions/placeEditor/app/viewport/webgpu.js");
	const q = qualityLevel(level);
	const features = onThisDevice(q.features);
	const view = new WebGpuView("off");
	const stand = standInCanvas(width, height);
	await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
	view.resize(width, height);
	view.setQuality(viewQuality(q, 1));
	view.setRender({ ...DEFAULT_RENDER, features });
	view.setScene(scene);
	const inner = view as Any;
	const draw = async (pose: Camera) => {
		view.draw(pose, false);
		await view.settled();
	};
	const read = async () => {
		const shown = stand.current();
		if (!shown) throw new Error("nothing drawn");
		return pixels(shown);
	};
	/** Drawn until everything it asked for is built, then read. */
	const frame = async (lighting: Any, pose: Camera): Promise<Uint8Array> => {
		view.setLighting(litFor(lighting, features, true, true, false));
		inner.cloudsFrom = performance.now();
		for (let still = 0, i = 0; still < 14 && i < 3000; i++) {
			await draw(pose);
			await view.pipelinesReady();
			await inner.sketch?.passes.settled();
			const waiting =
				inner.building.size > 0 ||
				// The sky's light still being found, a share a frame.
				!!(inner.nearFill || inner.nearAgain) ||
				(lighting.clouds?.cover > 0 && !inner.clouds?.ready(() => undefined));
			still = waiting ? 0 : still + 1;
			await new Promise((done) => setTimeout(done, 5));
		}
		// The clouds where they began, and the camera long at rest.
		inner.cloudsFrom = performance.now();
		inner.sketchMoving = 0;
		await draw(pose);
		return read();
	};
	/**
	 * What a page's steps take on the GPU, ms, each the middle of thirty: the
	 * last frame's page prepared again from the same frame and depth, every
	 * pass stamped, and the page itself laid eight times over in a pass as the
	 * view's is, since the clock steps by more than one takes.
	 */
	const cost = async (pose: Camera): Promise<Record<string, number>> => {
		const { device: d } = inner;
		const passes = inner.sketch.passes;
		const was = passes.prepare;
		let args: Any[] = [];
		passes.prepare = (...given: Any[]) => {
			args = given;
			return was.apply(passes, given);
		};
		await draw(pose);
		passes.prepare = was;
		const LAYS = 8;
		const names: string[] = [];
		const set = d.createQuerySet({ type: "timestamp", count: 64 });
		const resolve = d.createBuffer({ size: 512, usage: 0x200 | 0x04 });
		const back = d.createBuffer({ size: 512, usage: 0x08 | 0x01 });
		const target = (format: GPUTextureFormat, sampleCount: number) =>
			d.createTexture({ size: [width, height], format, sampleCount, usage: 0x10 });
		const many = target(inner.format, inner.samples);
		const depth = target("depth32float", inner.samples);
		const times: Record<string, number[]> = {};
		for (let k = 0; k < 30; k++) {
			names.length = 0;
			const stamp = (name: string) => {
				const at = names.push(name) - 1;
				return {
					querySet: set,
					beginningOfPassWriteIndex: at * 2,
					endOfPassWriteIndex: at * 2 + 1,
				};
			};
			const encoder = d.createCommandEncoder();
			const [, given, settings, about, selection, , into, extras] = args;
			passes.prepare(encoder, given, settings, about, selection, stamp, into, extras);
			const pass = encoder.beginRenderPass({
				timestampWrites: stamp("page"),
				colorAttachments: [{ view: many.createView(), loadOp: "clear", storeOp: "store" }],
				depthStencilAttachment: {
					view: depth.createView(),
					depthClearValue: 0,
					depthLoadOp: "clear",
					depthStoreOp: "store",
				},
			});
			for (let n = 0; n < LAYS; n++) passes.lay(pass);
			pass.end();
			encoder.resolveQuerySet(set, 0, names.length * 2, resolve, 0);
			encoder.copyBufferToBuffer(resolve, 0, back, 0, names.length * 16);
			d.queue.submit([encoder.finish()]);
			await back.mapAsync(0x01);
			const t = new BigUint64Array(back.getMappedRange().slice(0));
			back.unmap();
			names.forEach((name, n) => {
				const ms = Number(t[n * 2 + 1] - t[n * 2]) / 1e6;
				(times[name] ??= []).push(name === "page" ? ms / LAYS : ms);
			});
		}
		for (const made of [many, depth]) made.destroy();
		return Object.fromEntries(
			Object.entries(times).map(([name, all]) => [name, all.sort((a, b) => a - b)[15]]),
		);
	};
	return { view, inner, features, draw, read, frame, cost };
}
