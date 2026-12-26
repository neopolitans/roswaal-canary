/**
 * A WeatherEffect drawn on Dawn (weather.ts, weatherGpu.ts, webgpu.ts's
 * ownShader): a dark street of parts under a blank place's Lighting, and the
 * fixture's hills for snow on terrain. Without a WeatherEffect the frames
 * are rc.9's, byte for byte, at 1080p and 2732x2048. With one: rain light
 * and heavy, snow, sleet, a slant and GlobalWind; rain moving between frames
 * and filling the air wherever the camera goes; a wet street with and
 * without an SSREffect; snow lying on parts and terrain; rain and snow as
 * ink on a SketchbookEffect's page; what falls stopping at roofs, bridges,
 * glass and terrain over it; rain running off edges in drips, at a house's
 * eaves and Cliffside Haven's, and none inside its upper floor; and what
 * each costs the scene's pass.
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
import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import { dawnGpu } from "./dawnGpu.js";
import { gridOf } from "./terrainGrids.js";

const OUT = process.env.WEATHERFX_OUT;
const ROOT = process.env.WEATHERFX_SRC ?? "../src";
const TAG = process.env.WEATHERFX_TAG ?? "branch";
const OTHER_TREE = !!process.env.WEATHERFX_SRC;
const FOV_Y = (70 * Math.PI) / 180;
const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");
const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");

// The tree's own modules, this branch's or the one named.
const from = (p: string) => import(/* @vite-ignore */ `${ROOT}/${p}`);
const { blankPlace } = await from("core/rbx/blankPlace.js");
const { outlinePlace } = await from("core/rbx/browse.js");
const { qualityLevel, viewQuality } = await from("extensions/placeEditor/app/viewport/quality.js");
const { litFor, onThisDevice } = await from(
	"extensions/placeEditor/app/viewport/renderFeatures.js",
);
const { DEFAULT_RENDER } = await from("extensions/placeEditor/app/viewport/view.js");
const { readLighting } = await from("extensions/placeEditor/core/lighting.js");
const { MATERIALS } = await from("extensions/placeEditor/core/materials.js");
const { buildPlaceScene, LIGHT_POINT, LIGHT_STRIDE, SCENE_STRIDE } = await from(
	"extensions/placeEditor/core/scene.js",
);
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

/**
 * Cliffside Haven: its parts, its terrain meshed as the worker meshes it,
 * and its Lighting with a WeatherEffect of `weather` in place of its own
 * Roswaal objects, its Sky's images left out (nothing downloads them here).
 * Read, built and meshed once for all the tests here (14 s): none changes it.
 */
let havenMade: ReturnType<typeof makeHaven> | undefined;
function haven() {
	havenMade ??= makeHaven();
	return havenMade;
}
function makeHaven() {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst: RbxInstance, i: number) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i: RbxInstance) => index.get(i));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
	const blocks = [...mesher.blocks.keys()].flatMap((k: any) => mesher.mesh(k) ?? []);
	const lightingOf = (weather: Settings): Lighting => {
		// The place's own Lighting is left as it was read: this is a copy, with children of its own.
		const own = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
		const lighting: RbxInstance = { ...own };
		lighting.children = own.children.filter(
			(c) =>
				c.className !== "Sky" &&
				!new TextDecoder().decode(c.props.get("Tags")?.value as Uint8Array).includes(ROSWAAL_TAG),
		);
		const attrs = Object.entries(weather).map(([name, v]) => ({
			name,
			...(typeof v === "string" ? text(v) : typeof v === "boolean" ? bool(v) : double(v)),
		}));
		lighting.children.push({
			className: "Folder",
			name: "WeatherEffect",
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
							{ name: ROSWAAL_CLASS_ATTRIBUTE, ...text("WeatherEffect") },
							...attrs,
						]),
					},
				],
			]),
		});
		return readLighting({ ...doc, roots: doc.roots.map((r) => (r === own ? lighting : r)) });
	};
	return { scene, blocks, lightingOf };
}

/** Where a point is in a `w` by `h` frame seen from `c`, pixels, put in `at`; false behind the eye. */
function projector(c: Camera, w: number, h: number) {
	const sub = (a: number[], b: number[]) => a.map((x, k) => x - b[k]);
	const unit = (a: number[]) => a.map((x) => x / Math.hypot(a[0], a[1], a[2]));
	const cross = (a: number[], b: number[]) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
	const f = unit(sub(c.at, c.eye));
	const r = unit(cross(f, [0, 1, 0]));
	const u = cross(r, f);
	const [f0, f1, f2] = f;
	const [r0, r1, r2] = r;
	const [u0, u1, u2] = u;
	const [e0, e1, e2] = c.eye;
	const t = Math.tan(c.fovY / 2);
	const across = t * (w / h);
	const at = [0, 0];
	const see = (x: number, y: number, z: number): boolean => {
		const d0 = x - e0;
		const d1 = y - e1;
		const d2 = z - e2;
		const deep = d0 * f0 + d1 * f1 + d2 * f2;
		if (deep < 0.1) return false;
		at[0] = (((d0 * r0 + d1 * r1 + d2 * r2) / deep / across) * 0.5 + 0.5) * w;
		at[1] = (0.5 - ((d0 * u0 + d1 * u1 + d2 * u2) / deep / t) * 0.5) * h;
		return true;
	};
	return { at, see };
}

/**
 * The pixels of a `w` by `h` frame within `px`, across and down, of the
 * points marked. A point is marked once and spread once at the end, however
 * many fall on it: the masks here take millions, few pixels each.
 */
function spreader(w: number, h: number, px: number) {
	const wide = w + 2 * px;
	const marks = new Uint8Array(wide * (h + 2 * px));
	const mark = (x: number, y: number) => {
		const mx = Math.round(x) + px;
		const my = Math.round(y) + px;
		if (mx >= 0 && mx < wide && my >= 0 && my < h + 2 * px) marks[my * wide + mx] = 1;
	};
	const mask = () => {
		const out = new Uint8Array(w * h);
		for (let my = 0; my < h + 2 * px; my++)
			for (let mx = 0; mx < wide; mx++) {
				if (!marks[my * wide + mx]) continue;
				for (let y = Math.max(0, my - 2 * px); y <= Math.min(h - 1, my); y++)
					out.fill(1, y * w + Math.max(0, mx - 2 * px), y * w + Math.min(w - 1, mx) + 1);
			}
		return out;
	};
	return { mark, mask };
}

/**
 * The pixels within `px` of the air under the house's roof's four edges as
 * `c` sees it, from its top to the ground and a little out from the walls:
 * where its drips fall.
 */
function underEaves(c: Camera, w: number, h: number, px = 3): Uint8Array {
	const { at, see } = projector(c, w, h);
	const { mark, mask } = spreader(w, h, px);
	// Each edge: a point on it, the way along it, its length, and the way out from the house.
	const edges: [number[], number[], number, number[]][] = [
		[[-15.2, 0, 11], [1, 0, 0], 30.4, [0, 0, 1]],
		[[-15.2, 0, -11], [1, 0, 0], 30.4, [0, 0, -1]],
		[[15, 0, -11.2], [0, 0, 1], 22.4, [1, 0, 0]],
		[[-15, 0, -11.2], [0, 0, 1], 22.4, [-1, 0, 0]],
	];
	for (const [from, way, long, out] of edges)
		for (let s = 0; s <= long; s += 0.1)
			for (let y = -0.6; y <= 13.4; y += 0.1)
				for (let o = -0.6; o <= 1.0; o += 0.2) {
					const x = from[0] + way[0] * s + out[0] * o + 0;
					const z = from[2] + way[2] * s + out[2] * o + 0;
					if (see(x, from[1] + way[1] * s + out[1] * o + y, z)) mark(at[0], at[1]);
				}
	return mask();
}

/** The pixels that differ between two frames, as a mask. */
function differs(a: Uint8Array, b: Uint8Array): Uint8Array {
	const mask = new Uint8Array(a.length / 4);
	for (let i = 0; i < mask.length; i++)
		if (
			Math.abs(a[i * 4] - b[i * 4]) +
				Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) +
				Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) >
			6
		)
			mask[i] = 1;
	return mask;
}

const count = (mask: Uint8Array, within?: Uint8Array) => {
	let n = 0;
	for (let i = 0; i < mask.length; i++) if (mask[i] && (!within || within[i])) n++;
	return n;
};

type Row = (
	size: number[],
	at: number[],
	id: number,
	colour: number,
	material?: string,
) => Float32Array;

/** A scene of blocks, its solid rows and its see-through ones made by `rowsOf`. */
function blocksScene(rowsOf: (row: Row) => { solid: Float32Array[]; clear?: Float32Array[] }) {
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
	const packed = (rows: Float32Array[]) => {
		const data = new Float32Array(rows.length * SCENE_STRIDE);
		rows.forEach((r, k) => {
			data.set(r, k * SCENE_STRIDE);
		});
		return { data, count: rows.length };
	};
	const { solid, clear = [] } = rowsOf(row);
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		...scene,
		kinds: { ...empty, block: packed(solid) },
		translucent: { ...empty, block: packed(clear) },
		lights: [],
		effects: { beams: [], emitters: [] },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

/** A dark street of parts: a road, kerbs, blocks either side, a metal post and a glass pane. */
function street(size = 2048) {
	return blocksScene((row) => ({
		solid: [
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
		],
	}));
}

/**
 * A house 28 studs by 20, a door and a window in its front wall (+Z) and its
 * back open; a bridge before it; and four canopies in a row, each 14 studs
 * square: Glass, half transparent, one at Transparency 0.95, and a solid one.
 */
function house() {
	return blocksScene((row) => {
		const wall = 0xff4a5a70;
		const posts = [40, 62, 84, 106].flatMap((x, k) =>
			[-6, 6].flatMap((dx) =>
				[-6, 6].map((dz, j) => row([0.6, 10, 0.6], [x + dx, 5, dz], 9100 + k * 8 + j, 0xff303030)),
			),
		);
		return {
			solid: [
				row([1024, 16, 1024], [0, -8, 0], 9000, 0xff3a3a3d, "Concrete"),
				row([28, 0.2, 20], [0, 0.1, 0], 9001, 0xff2a3a5a, "WoodPlanks"),
				row([1, 12, 20], [-13.5, 6, 0], 9002, wall),
				row([1, 12, 20], [13.5, 6, 0], 9003, wall),
				// The front: left of the door, between, right of the window; over the door; under and over the window.
				row([4, 12, 1], [-12, 6, 9.5], 9004, wall),
				row([6, 12, 1], [-1, 6, 9.5], 9005, wall),
				row([4, 12, 1], [12, 6, 9.5], 9006, wall),
				row([6, 4, 1], [-7, 10, 9.5], 9007, wall),
				row([8, 4, 1], [6, 2, 9.5], 9008, wall),
				row([8, 3, 1], [6, 10.5, 9.5], 9009, wall),
				row([30, 1, 22], [0, 12.5, 0], 9010, 0xff3a3aa0),
				row([90, 2, 18], [0, 15, 60], 9011, 0xff707070, "Concrete"),
				row([4, 14, 18], [-34, 7, 60], 9012, 0xff606060, "Concrete"),
				row([4, 14, 18], [34, 7, 60], 9013, 0xff606060, "Concrete"),
				...posts,
				row([14, 0.4, 14], [106, 10, 0], 9020, 0xff303030),
				row([200, 40, 2], [60, 20, -60], 9021, 0xff202024),
			],
			clear: [
				row([14, 0.4, 14], [40, 10, 0], 9030, 0x66d0c0b0, "Glass"),
				row([14, 0.4, 14], [62, 10, 0], 9031, 0x80d0c0b0),
				row([14, 0.4, 14], [84, 10, 0], 9032, 0x0dd0c0b0),
			],
		};
	});
}

/**
 * A lower roof under the eaves of a higher one, the rain reaching it behind
 * them: its top 6 studs up from z -12 to its front edge at z 4, under the
 * higher roof's middle (z -1 to 7, 13 to 14 studs up, wider than it).
 */
function terrace() {
	return blocksScene((row) => ({
		solid: [
			row([1024, 16, 1024], [0, -8, 0], 9000, 0xff3a3a3d, "Concrete"),
			row([16, 0.5, 16], [0, 5.75, -4], 9001, 0xff8a5a3a, "WoodPlanks"),
			row([40, 1, 8], [0, 13.5, 3], 9002, 0xff3a3aa0),
		],
	}));
}

/** Open ground, and a part `colour` floating 7 studs over it: Neon, white or black. */
function overGround(colour: number) {
	return blocksScene((row) => ({
		solid: [
			row([1024, 16, 1024], [0, -8, 0], 9000, 0xff3a3a3d, "Concrete"),
			row([12, 1, 4], [0, 7, -2], 9001, colour, "Neon"),
		],
	}));
}

/** boxSeen's answers so far, by what was asked: the same boxes are looked for from the same places. */
const boxesSeen = new Map<string, Uint8Array>();
/** The pixels within `px` of a box of the world, from `lo` to `hi`, as `c` sees it, a stud's tenth apart. */
function boxSeen(c: Camera, w: number, h: number, lo: number[], hi: number[], px = 2): Uint8Array {
	const key = JSON.stringify([c, w, h, lo, hi, px]);
	const seen = boxesSeen.get(key);
	if (seen) return seen.slice();
	const { at, see } = projector(c, w, h);
	const { mark, mask } = spreader(w, h, px);
	const steps = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / 0.1)));
	const [xs, ys, zs] = steps.map((n, a) =>
		Array.from({ length: n + 1 }, (_, s) => lo[a] + ((hi[a] - lo[a]) * s) / n),
	);
	for (const x of xs) for (const y of ys) for (const z of zs) if (see(x, y, z)) mark(at[0], at[1]);
	const out = mask();
	boxesSeen.set(key, out);
	return out.slice();
}

/** Terrain with a shelf of rock out over the ground from a cliff: 12 studs clear under it, 40 deep. */
function overhang() {
	const rock = TERRAIN_MATERIALS.indexOf("Rock");
	const grid = gridOf([-1, -1, -1], [0, 0, 0], (x, y, z) => {
		const ground = y < 0;
		const cliff = z < -10 && y < 7;
		const shelf = z < 0 && y >= 3 && y < 6 && x > -12 && x < 12;
		return ground || cliff || shelf ? { m: rock, q: 255 } : { m: AIR, q: 0 };
	});
	const mesher = new TerrainMesher(
		grid,
		Uint32Array.from(terrainLooks(null, null), packTerrainLook),
	);
	// biome-ignore lint/suspicious/noExplicitAny: the mesher's blocks.
	return [...mesher.levels[0].keys()].flatMap((k: any) => mesher.mesh(k) ?? []);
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
/** In the house, looking out at its door and window, and at its closed side wall. */
const INDOORS = camera([1, 6, -8], [-1, 5.6, 9]);
const SIDE_WALL = camera([9, 6, 0], [-13, 6, 0]);
/** The house from before it, from over its roof, and under the bridge. */
const OUTSIDE = camera([-16, 9, 34], [0, 5, 0]);
const ON_ROOF = camera([-10, 17, 8], [6, 12.6, -6]);
const BRIDGE = camera([-14, 5, 60], [30, 6, 44]);
/** The four canopies in a row. */
const CANOPIES = camera([73, 9, 38], [73, 5, 0]);
/** Moved far along: the rain fills the air there too. */
const AWAY = camera([300, 6, 330], [300, 4, 240]);

/** Rows `y0` to `y1` of a frame, as a mask. */
function rows(width: number, height: number, y0: number, y1: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	for (let y = Math.round(height * y0); y < Math.round(height * y1); y++)
		mask.fill(1, y * width, (y + 1) * width);
	return mask;
}

/** The pixels of a box of the frame, its sides as shares of it, as a mask. */
function boxOf(w: number, h: number, x0: number, y0: number, x1: number, y1: number): Uint8Array {
	const mask = new Uint8Array(w * h);
	for (let y = Math.round(h * y0); y < Math.round(h * y1); y++)
		mask.fill(1, y * w + Math.round(w * x0), y * w + Math.round(w * x1));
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

	async function viewOf(width: number, height: number, level = 21, scene = street()) {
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
		/** The time the weather goes by held at `t`: two frames of it then differ by the camera alone. */
		const hold = (t: number) => {
			(view as unknown as { weatherSeconds: () => number }).weatherSeconds = () => t;
		};
		const shot = async (c: Camera) => {
			await frame(c);
			return read();
		};
		return { view, features, run, inner, hold, shot };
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

	/** The sky's light goes through Glass, and what wets the ground does not: see coverView. */
	it.skipIf(OTHER_TREE)(
		"leaves the ground dry under Glass and other see-through roofs",
		async () => {
			const [w, h] = [640, 360];
			const v = await viewOf(w, h, 21, house());
			const centre = new Uint8Array(w * h);
			for (let y = h / 2 - 2; y < h / 2 + 10; y++)
				for (let x = w / 2 - 30; x < w / 2 + 30; x++) centre[y * w + x] = 1;
			const cover = () => (v.view as unknown as { coverDrawn: { view: object } | null }).coverDrawn;
			const lines: string[] = [];
			for (const [kind, settings] of [
				["wet", { Precipitation: "None", Wetness: 1 }],
				["snow", { Precipitation: "None", SnowCover: 1 }],
			] as const) {
				const by: Record<string, number> = {};
				// Under Glass, under half-clear plastic, under one all but clear (a beam of light), and in the open.
				for (const [name, x] of [
					["glass", 40],
					["plastic", 62],
					["beam", 84],
					["open", 51],
				] as const) {
					const pose = camera([x, 5, 26], [x, 0, 0]);
					const [dry] = await v.run(lightingWith(null), pose);
					expect(cover()).toBeNull();
					const [on] = await v.run(lightingWith(settings), pose);
					expect(cover()).not.toBeNull();
					savePng(`under-${name}-${kind}`, on, w, h);
					by[name] = changed(dry, on, centre);
					lines.push(`${kind}, ground under ${name}: pixels changed ${by[name].toFixed(3)}`);
				}
				expect(by.glass, lines.join("\n")).toBeLessThan(0.01);
				expect(by.plastic, lines.join("\n")).toBeLessThan(0.01);
				expect(by.beam, lines.join("\n")).toBeGreaterThan(0.9);
				expect(by.open, lines.join("\n")).toBeGreaterThan(0.9);
			}
			// The eye a few studs on: the same map; far on, another, and the ground as dry.
			const wet = lightingWith({ Precipitation: "None", Wetness: 1 });
			await v.run(wet, camera([40, 5, 26], [40, 0, 0]));
			const here = cover()?.view;
			await v.run(wet, camera([50, 5, 26], [40, 0, 0]));
			expect(cover()?.view).toBe(here);
			await v.run(wet, camera([140, 40, 26], [40, 0, 0]));
			expect(cover()?.view).not.toBe(here);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("under-glass.txt", lines);
		},
		300_000,
	);

	/** To 1.1.0-rc.17 a light in the light grid kept every surface dry: see withPast. */
	it("wets the ground of a place with a light in it", async () => {
		const [w, h] = [640, 360];
		const lamp = new Array(LIGHT_STRIDE).fill(0);
		lamp.splice(0, 8, 0, 9, -10, 30, 3, 3, 3, LIGHT_POINT);
		const v = await viewOf(w, h, 21, { ...street(), lights: lamp });
		v.view.setLightGrid(4);
		const pose = camera([0, 5, 26], [0, 0, 0]);
		const [dry] = await v.run(lightingWith(null), pose);
		const [wet] = await v.run(lightingWith({ Precipitation: "None", Wetness: 1 }), pose);
		savePng("lamp-dry", dry, w, h);
		savePng("lamp-wet", wet, w, h);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
		expect(changed(dry, wet, rows(w, h, 0.6, 1))).toBeGreaterThan(0.9);
	}, 300_000);

	/**
	 * The lighting cells near terrain are found as those near a part are.
	 * They were not (to 1.1.0-rc.11): under a shelf of rock far from any part
	 * the ground was lit as in the open, or as the cells were before.
	 */
	it("keeps the sky's light from under terrain, whatever the view showed before it", async () => {
		const [w, h] = [640, 360];
		const whole = rows(w, h, 0, 1);
		const under = camera([0, 6, -30], [10, 7, 20]);
		const far = blocksScene((row) => ({
			solid: [row([4, 4, 4], [90, 2, 60], 9000, 0xff3a3a3d)],
		}));
		const drawn = async (swapped: boolean) => {
			const v = await viewOf(w, h, 21, swapped ? house() : far);
			if (swapped) {
				for (let i = 0; i < 6; i++) await v.run(lightingWith(null), under);
				v.view.setScene(far);
			}
			v.view.setTerrain(overhang());
			// The near maps' shares, and the cells' ease after them.
			let frame: Uint8Array = new Uint8Array(0);
			for (let i = 0; i < 40; i++) [frame] = await v.run(lightingWith(null), under);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			return frame;
		};
		const fresh = await drawn(false);
		const swapped = await drawn(true);
		savePng("sky-cells-fresh", fresh, w, h);
		savePng("sky-cells-swapped", swapped, w, h);
		// Deep under the shelf: 0.09 of white, and 0.29 where its cells are not found.
		const deep = rows(w, h, 0.85, 1);
		for (const frame of [fresh, swapped]) expect(luminance(frame, deep)).toBeLessThan(0.15);
		const apart = Math.abs(luminance(fresh, whole) - luminance(swapped, whole));
		expect(changed(fresh, swapped, whole), `luminance apart ${apart.toFixed(4)}`).toBeLessThan(
			0.002,
		);
	}, 300_000);

	it.skipIf(OTHER_TREE)(
		"stops at whatever is over it: a roof, a bridge, glass and terrain, and blows in at a door with the wind",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const whole = rows(w, h, 0, 1);
			const v = await viewOf(w, h, 21, house());
			v.hold(3);
			const rain = { Precipitation: "Rain", Intensity: 1 };
			const snow = { Precipitation: "Snow", Intensity: 1 };
			const kinds: [string, Settings, number[]?][] = [
				["rain", rain],
				["rain-wind", { ...rain, Wind: "Always" }, [0, 0, -40]],
				["snow", snow],
				["sleet-wind", { Precipitation: "Sleet", Intensity: 1, Wind: "Always" }, [0, 0, -30]],
			];
			const poses: [string, Camera][] = [
				["indoors", INDOORS],
				["side-wall", SIDE_WALL],
				["outside", OUTSIDE],
				["on-roof", ON_ROOF],
				["bridge", BRIDGE],
				["canopies", CANOPIES],
			];
			const share: Record<string, number> = {};
			// The closed wall and the air before it: past the door on its left, short of the open back.
			const inside = boxOf(w, h, 0.35, 0.15, 0.6, 0.65);
			for (const [pose, c] of poses) {
				const [bare] = await v.run(lightingWith(null), c);
				savePng(`roof-none-${pose}`, bare, w, h);
				for (const [name, settings, wind] of kinds) {
					const [f] = await v.run(lightingWith(settings, { wind }), c);
					savePng(`roof-${name}-${pose}`, f, w, h);
					share[`${name} ${pose}`] = changed(bare, f, pose === "side-wall" ? inside : whole);
					lines.push(`${name}, ${pose}: pixels changed ${share[`${name} ${pose}`].toFixed(4)}`);
					if (pose === "canopies" && name === "rain") {
						// Under each canopy, as the camera sees them left to right.
						const under = [0.2, 0.4, 0.6, 0.8].map((x) =>
							changed(bare, f, boxOf(w, h, x - 0.04, 0.5, x + 0.04, 0.6)),
						);
						lines.push(
							`  under Glass, half, 0.95, solid: ${under.map((u) => u.toFixed(4)).join(", ")}`,
						);
					}
				}
			}
			// Nothing between the eye and a closed wall indoors; rain through the door and on the roof.
			for (const kind of ["rain", "snow"]) {
				expect(share[`${kind} side-wall`], kind).toBe(0);
				expect(share[`${kind} indoors`], kind).toBeGreaterThan(0.0004);
				expect(share[`${kind} on-roof`], kind).toBeGreaterThan(share[`${kind} indoors`]);
			}
			// The wind blows it in at the door and window.
			expect(share["rain-wind indoors"]).toBeGreaterThan(share["rain indoors"]);

			// Past the doorway: the map drawn round one place and round another gives the same frame.
			for (const [name, settings, wind] of kinds) {
				v.view.setLighting(litFor(lightingWith(settings, { wind }), v.features, true, true, false));
				const at = (x: number) => camera([x, 6, -7], [x - 2, 5.6, 9]);
				const roofAt = () =>
					(v.view as unknown as { weatherGpu: { roofDrawn: { at: number[] } } }).weatherGpu
						.roofDrawn.at;
				for (const x of [40, 6, 0]) await v.shot(at(x));
				const here = roofAt();
				const a = await v.shot(at(0));
				for (const x of [-40, -6, 0]) await v.shot(at(x));
				const there = roofAt();
				const b = await v.shot(at(0));
				expect(there).not.toEqual(here);
				const jump = changed(a, b, whole);
				lines.push(
					`${name}: past the doorway, drawn round another place, pixels changed ${jump.toFixed(5)}`,
				);
				expect(jump, name).toBeLessThan(0.0005);
				if (name.startsWith("rain")) {
					savePng(`doorway-${name}-1`, b, w, h);
					v.hold(3 + 2 / 60);
					savePng(`doorway-${name}-2`, await v.shot(at(-0.6)), w, h);
					v.hold(3);
				}
			}
			// Terrain: dry under a shelf of rock.
			v.view.setScene(
				blocksScene((row) => ({ solid: [row([4, 4, 4], [90, 2, 60], 9000, 0xff3a3a3d)] })),
			);
			v.view.setTerrain(overhang());
			const under = camera([0, 6, -30], [10, 7, 20]);
			const out = camera([-60, 14, 50], [0, 8, -20]);
			for (const [pose, c] of [
				["under", under],
				["out", out],
			] as const) {
				// Twice: the terrain's materials come in over the first.
				await v.run(lightingWith(null), c);
				const [bare] = await v.run(lightingWith(null), c);
				savePng(`overhang-none-${pose}`, bare, w, h);
				for (const [name, settings, wind] of kinds) {
					const [f] = await v.run(lightingWith(settings, { wind }), c);
					savePng(`overhang-${name}-${pose}`, f, w, h);
					lines.push(
						`${name}, overhang ${pose}: pixels changed ${changed(bare, f, whole).toFixed(4)}`,
					);
				}
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("roofs.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"keeps the ground under cover dry and bare: a room, a bridge and canopies",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h, 21, house());
			const cases: [string, Settings][] = [
				["wet", { Precipitation: "Rain", Intensity: 1, Wetness: 1 }],
				["snowy", { Precipitation: "None", SnowCover: 1 }],
			];
			const poses: [string, Camera][] = [
				["room", camera([9, 8, -6], [-6, 0, 3])],
				["porch", camera([0, 9, -24], [0, 0, 0])],
				["front", OUTSIDE],
				["bridge", camera([-20, 7, 60], [20, 0, 52])],
				["canopies", CANOPIES],
			];
			for (const [pose, c] of poses)
				for (const [name, settings] of cases) {
					// Twice: the sky's near maps are drawn over the first's frames.
					await v.run(lightingWith(settings), c, [3]);
					const [f] = await v.run(lightingWith(settings), c, [3]);
					savePng(`cover-${name}-${pose}`, f, w, h);
				}
			// Splashes ring open ground, and none of the ground under the bridge's middle.
			const over = camera([0, 12, 62], [0, 0, 58]);
			const beside = camera([0, 12, 32], [0, 0, 28]);
			const rung = async (c: Camera) => {
				const at = (Splashes: boolean) =>
					lightingWith({ Precipitation: "Rain", Intensity: 0.001, Wetness: 1, Splashes });
				await v.run(at(false), c, [3]);
				const [a] = await v.run(at(false), c, [3]);
				const [b] = await v.run(at(true), c, [3]);
				return changed(a, b, boxOf(w, h, 0.3, 0.3, 0.7, 0.7));
			};
			const [under, open] = [await rung(over), await rung(beside)];
			lines.push(
				`splashes: pixels ringed under the bridge ${under.toFixed(4)}, in the open ${open.toFixed(4)}`,
			);
			expect(open).toBeGreaterThan(0.01);
			expect(under).toBeLessThan(0.001);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("cover.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"runs rain off edges in drips: under the eaves and not in the open, none with EdgeDrips off, steady, and what they cost",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h, 21, house());
			v.hold(3);
			const wet = { Precipitation: "Rain", Intensity: 0.8, Wetness: 1 };
			// Before the house's front, its roof's edge 13 studs off, and the ground before it open.
			const FRONT = camera([0, 9, 24], [0, 5, 0]);
			const [bare] = await v.run(lightingWith(null), FRONT);
			const [on] = await v.run(lightingWith({ ...wet, EdgeDrips: true }), FRONT);
			const [off] = await v.run(lightingWith({ ...wet, EdgeDrips: false }), FRONT);
			const [none] = await v.run(lightingWith({ ...wet, DripAmount: 0 }), FRONT);
			const [snow] = await v.run(
				lightingWith({ ...wet, Precipitation: "Snow", EdgeDrips: true }),
				FRONT,
			);
			const [snowOff] = await v.run(
				lightingWith({ ...wet, Precipitation: "Snow", EdgeDrips: false }),
				FRONT,
			);
			savePng("drips-house-off", off, w, h);
			savePng("drips-house-on", on, w, h);
			const eaves = underEaves(FRONT, w, h);
			const open = eaves.map((v) => 1 - v);
			const drips = differs(on, off);
			const rain = differs(off, bare);
			const [inEaves, inOpen] = [count(drips, eaves), count(drips, open)];
			lines.push(
				`house front: drip pixels under the eaves ${inEaves}, in the open ${inOpen}; rain pixels in the open ${count(rain, open)}`,
			);
			// Drips under the roof's edge, and none where it rains in the open.
			expect(inEaves).toBeGreaterThan(400);
			expect(inOpen).toBeLessThan(inEaves * 0.02);
			expect(count(rain, open)).toBeGreaterThan(2000);
			// EdgeDrips off, DripAmount 0 and snow: none.
			expect(changed(off, none, rows(w, h, 0, 1))).toBe(0);
			expect(changed(snow, snowOff, rows(w, h, 0, 1))).toBe(0);

			// Steady: the same frame after the map of what lies over is drawn round another place.
			await v.run(lightingWith({ ...wet, EdgeDrips: true }), FRONT);
			const roofAt = () =>
				(v.view as unknown as { weatherGpu: { roofDrawn: { at: number[] } } }).weatherGpu.roofDrawn
					.at;
			const here = roofAt();
			await v.shot(camera([60, 9, 24], [60, 5, 0]));
			await v.shot(camera([60, 9, 24], [60, 5, 0]));
			expect(roofAt()).not.toEqual(here);
			const back = await v.shot(FRONT);
			const again = changed(on, back, rows(w, h, 0, 1));
			lines.push(`drawn round another place and back: pixels changed ${again.toFixed(5)}`);
			expect(again).toBeLessThan(0.0005);
			// A sixtieth of a second on: as many drips, from the same places along the edge.
			const columns = (mask: Uint8Array) => {
				const out = new Set<number>();
				for (let i = 0; i < mask.length; i++) if (mask[i] && eaves[i]) out.add(i % w);
				return out;
			};
			v.hold(3 + 1 / 60);
			const [laterOn] = await v.run(lightingWith({ ...wet, EdgeDrips: true }), FRONT);
			const [laterOff] = await v.run(lightingWith({ ...wet, EdgeDrips: false }), FRONT);
			const laterDrips = differs(laterOn, laterOff);
			const [c0, c1] = [columns(drips), columns(laterDrips)];
			const both = [...c0].filter((x) => c1.has(x)).length;
			const kept = both / Math.max(1, new Set([...c0, ...c1]).size);
			lines.push(
				`a sixtieth on: drip pixels ${count(drips, eaves)} -> ${count(laterDrips, eaves)}, columns kept ${kept.toFixed(3)}`,
			);
			expect(count(laterDrips, eaves) / inEaves).toBeGreaterThan(0.6);
			expect(count(laterDrips, eaves) / inEaves).toBeLessThan(1.6);
			expect(kept).toBeGreaterThan(0.5);
			v.hold(3);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();

			// What they cost at 1080p: the falling's draw with and without them, as the cost test times it.
			const [W, H] = [1920, 1080];
			const c = await viewOf(W, H, 21, house());
			c.hold(3);
			const { weatherAtLevel, weatherCount, weatherDrips } = await from(
				"extensions/placeEditor/app/viewport/weather.js",
			);
			const BIG = camera([0, 9, 24], [0, 5, 0]);
			await c.run(lightingWith({ ...wet, Intensity: 1 }), BIG);
			const inner = c.view as unknown as {
				device: GPUDevice;
				format: GPUTextureFormat;
				lighting: { weather: unknown };
				weatherGpu: {
					pipes: { full?: GPURenderPipeline };
					group: GPUBindGroup;
					roofDrawn: unknown;
				};
			};
			const q = weatherAtLevel(21, false);
			const rainCount = weatherCount(inner.lighting.weather, q);
			const d = weatherDrips(inner.lighting.weather, q, inner.weatherGpu.roofDrawn, rainCount);
			const dev = inner.device;
			const timed = async (n: number): Promise<number> => {
				const pipe = inner.weatherGpu.pipes.full!;
				const set = dev.createQuerySet({ type: "timestamp", count: 2 });
				const resolve = dev.createBuffer({ size: 16, usage: 0x200 | 0x04 });
				const readBack = dev.createBuffer({ size: 16, usage: 0x08 | 0x01 });
				const colour = dev.createTexture({ size: [W, H], format: inner.format, usage: 0x10 });
				const depth = dev.createTexture({ size: [W, H], format: "depth32float", usage: 0x10 });
				const times: number[] = [];
				for (let k = 0; k < 40; k++) {
					const e = dev.createCommandEncoder();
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
					pass.setBindGroup(0, inner.weatherGpu.group);
					for (let r = 0; r < 20; r++) pass.draw(6, n);
					pass.end();
					e.resolveQuerySet(set, 0, 2, resolve, 0);
					e.copyBufferToBuffer(resolve, 0, readBack, 0, 16);
					dev.queue.submit([e.finish()]);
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
			if (dev.features.has("timestamp-query") && d) {
				const rainMs = await timed(rainCount);
				const withMs = await timed(rainCount + d.count);
				const touch = weatherAtLevel(21, true);
				lines.push(
					`${W}x${H} Level 21, the house's front: ${rainCount} streaks ${rainMs.toFixed(4)} ms; with ${d.count} drips (${d.side} cells a side, ${d.radius.toFixed(1)} studs) ${withMs.toFixed(4)} ms: drips +${(withMs - rainMs).toFixed(4)} ms; a touch screen's at most ${touch.drips} cells of ${touch.dripStride} texels`,
				);
				expect(withMs - rainMs).toBeLessThan(0.1);
			}
			expect(c.view.gpuErrors()).toEqual([]);
			c.view.destroy();
			await c.view.gone();
			note("drips.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE || !OUT)(
		"draws Cliffside Haven's eaves in rain, with and without drips",
		{ timeout: 900_000 },
		async () => {
			const [w, h] = [1920, 1080];
			const place = haven();
			const v = await viewOf(w, h, 21, place.scene);
			v.view.setTerrain(place.blocks);
			v.hold(3);
			const wet = { Precipitation: "Rain", Intensity: 0.8, Wetness: 1 };
			const poses: [string, Camera][] = [
				// On the veranda, under the lower roof, looking out past its edge.
				["veranda", camera([-10, 94.5, 143], [-10, 95.5, 120])],
				// Off the deck's front, the lower roof's edge and the deck under it.
				["front", camera([-6, 95, 122], [-14, 97, 150])],
				// On the deck before it, close under the lower roof's edge.
				["eave", camera([-10, 96.5, 128], [-8, 99.5, 140])],
			];
			const lines: string[] = [];
			for (const [name, pose] of poses) {
				// Twice: the terrain's materials come in over the first.
				await v.run(place.lightingOf({ ...wet, EdgeDrips: false }), pose);
				const [off] = await v.run(place.lightingOf({ ...wet, EdgeDrips: false }), pose);
				const [on] = await v.run(place.lightingOf({ ...wet, EdgeDrips: true }), pose);
				savePng(`drips-haven-${name}-off`, off, w, h);
				savePng(`drips-haven-${name}-on`, on, w, h);
				const n = count(differs(on, off));
				lines.push(`Cliffside Haven ${name}: drip pixels ${n}`);
				expect(n, name).toBeGreaterThan(200);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("drips-haven.txt", lines);
		},
	);

	/** The view's WeatherEffect quality, to switch one of Level 22's additions off and see what it drew. */
	type Quality = { under: boolean; pools: boolean; dripRings: number[] };
	const qualityOf = (view: unknown) => view as { weatherQ: Quality };

	it.skipIf(OTHER_TREE)(
		"from Level 22, drips off a lower roof's edge under a higher one's eaves; none at Level 21",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const wet = { Precipitation: "Rain", Intensity: 0.8, Wetness: 1, DripAmount: 1 };
			const FRONT = camera([0, 8, 24], [0, 4, 2]);
			// Under the lower roof's front edge, to the ground, a little out from it.
			const edge = boxSeen(FRONT, w, h, [-7.5, 0, 3.6], [7.5, 6.2, 5]);
			const away = edge.map((x) => 1 - x);
			for (const level of [21, 22]) {
				const v = await viewOf(w, h, level, terrace());
				v.hold(3);
				const inner = qualityOf(v.view);
				const q = inner.weatherQ;
				// Each twice: the reflections' cube is drawn again over the first's frames.
				await v.run(lightingWith(wet), FRONT);
				const [on] = await v.run(lightingWith(wet), FRONT);
				inner.weatherQ = { ...q, under: false };
				await v.run(lightingWith(wet), FRONT);
				const [off] = await v.run(lightingWith(wet), FRONT);
				inner.weatherQ = q;
				savePng(`drips-lower-${level}-on`, on, w, h);
				savePng(`drips-lower-${level}-off`, off, w, h);
				const lower = differs(on, off);
				const [near, rest] = [count(lower, edge), count(lower, away)];
				lines.push(
					`Level ${level}: the lower roof's drip pixels at its edge ${near}, elsewhere ${rest}; luminance at its edge ${luminance(off, edge).toFixed(4)} -> ${luminance(on, edge).toFixed(4)}`,
				);
				if (level < 22) expect(near + rest, `${level}`).toBe(0);
				else {
					expect(near).toBeGreaterThan(300);
					expect(rest).toBeLessThan(near * 0.05);
					expect(luminance(on, edge)).toBeGreaterThan(luminance(off, edge));
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("drips-lower.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"from Level 22, drips past the old reach: to 50 studs, 75 from Level 24; none past it at Level 21",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const wet = { Precipitation: "Rain", Intensity: 0.8, Wetness: 1, DripAmount: 1 };
			// The house's side eaves 41 and 60 studs off, from its open side, nothing else near.
			const poses: [string, Camera][] = [
				["41", camera([-56, 9, 0], [-15, 6, 0])],
				["60", camera([-75, 11, 0], [-15, 6, 0])],
			];
			const got: Record<string, number> = {};
			for (const level of [21, 22, 24]) {
				const v = await viewOf(w, h, level, house());
				v.hold(3);
				for (const [name, pose] of poses) {
					// Each twice: the reflections' cube is drawn again over the first's frames.
					const twice = async (lit: Lighting) => {
						await v.run(lit, pose);
						return (await v.run(lit, pose))[0];
					};
					const on = await twice(lightingWith({ ...wet, EdgeDrips: true }));
					const off = await twice(lightingWith({ ...wet, EdgeDrips: false }));
					savePng(`drips-far-${level}-${name}`, on, w, h);
					const eaves = underEaves(pose, w, h, 2);
					const n = count(differs(on, off), eaves);
					got[`${level} ${name}`] = n;
					lines.push(
						`Level ${level}, eaves ${name} studs off: drip pixels ${n}, luminance under the eaves ${luminance(off, eaves).toFixed(4)} -> ${luminance(on, eaves).toFixed(4)}`,
					);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("drips-far.txt", lines);
			expect(got["21 41"]).toBe(0);
			expect(got["21 60"]).toBe(0);
			expect(got["22 41"]).toBeGreaterThan(150);
			expect(got["22 60"]).toBe(0);
			expect(got["24 60"]).toBeGreaterThan(50);
		},
	);

	it.skipIf(OTHER_TREE)(
		"from Level 22, deep puddles mirror a bright part over them; at Level 21 the sky alone",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const wet = { Precipitation: "Rain", Intensity: 0.001, Wetness: 1, Splashes: false };
			const POOL = camera([0, 3, 20], [0, 0, 4]);
			// Where the part's mirror image is: as far under the ground as it is over it.
			const image = boxSeen(POOL, w, h, [-6, -7.5, -4], [6, -6.5, 0], 0);
			const lit: Record<string, number> = {};
			for (const level of [21, 22]) {
				for (const pools of level < 22 ? [false] : [true, false]) {
					const seen: Record<string, Uint8Array> = {};
					for (const [name, colour] of [
						["bright", 0xffffffff],
						["dark", 0xff101010],
					] as const) {
						const v = await viewOf(w, h, level, overGround(colour));
						v.hold(3);
						const inner = qualityOf(v.view);
						inner.weatherQ = { ...inner.weatherQ, pools: inner.weatherQ.pools && pools };
						// Twice: the reflections' cube is drawn over the first's frames.
						await v.run(lightingWith(wet), POOL);
						[seen[name]] = await v.run(lightingWith(wet), POOL);
						savePng(`pool-${level}${pools ? "" : "-plain"}-${name}`, seen[name], w, h);
						expect(v.view.gpuErrors()).toEqual([]);
						v.view.destroy();
						await v.view.gone();
					}
					const key = `${level}${pools ? " pools" : ""}`;
					lit[key] = luminance(seen.bright, image) - luminance(seen.dark, image);
					lines.push(
						`Level ${level}${pools ? ", deep puddles" : ""}: luminance where the part is mirrored, bright ${luminance(seen.bright, image).toFixed(4)}, dark ${luminance(seen.dark, image).toFixed(4)}`,
					);
				}
			}
			note("pools.txt", lines);
			expect(Math.abs(lit["21"])).toBeLessThan(0.002);
			expect(lit["22 pools"]).toBeGreaterThan(0.03);
			expect(lit["22 pools"]).toBeGreaterThan(lit["22"] * 2);
		},
	);

	it.skipIf(OTHER_TREE)(
		"keeps rain out of Cliffside Haven's upper floor at Levels 21 and 25, and from Level 22 hangs drips along its veranda roof's edge",
		{ timeout: 900_000 },
		async () => {
			const [w, h] = [1280, 960];
			const place = haven();
			/** A camera as the view's corner gives it: where it is, and its turns about X and Y, degrees. */
			const turned = (eye: number[], x: number, y: number) => {
				const pitch = (-x * Math.PI) / 180;
				const yaw = (y * Math.PI) / 180;
				const c = Math.cos(pitch);
				const f = [-c * Math.sin(yaw), -Math.sin(pitch), -c * Math.cos(yaw)];
				return camera(
					eye,
					eye.map((e, k) => e + f[k] * 10),
				);
			};
			// In the upper floor's room, and on the veranda under the lower roof, whose edge is under the higher one's.
			const ROOM = turned([-27.5, 109.7, 173.3], 5.6, -45.4);
			const VERANDA = turned([-41.9, 96.8, 187.5], 18.7, 10.1);
			// The room's ceiling and the floor near the eye; and the lower roof's edge, 100.8 to 101.8 studs up.
			const ceiling = rows(w, h, 0, 0.3);
			const indoors = rows(w, h, 0.8, 1).map((x, i) => x | ceiling[i]);
			const edge = boxSeen(VERANDA, w, h, [-45.4, 100.8, 150], [-44.6, 101.8, 184], 1);
			const wet = { Wetness: 1, Splashes: true, EdgeDrips: true, DripAmount: 1 };
			const rain = { ...wet, Precipitation: "Rain", Intensity: 0.8 };
			const lines: string[] = [];
			for (const level of [21, 25]) {
				const v = await viewOf(w, h, level, place.scene);
				v.view.setTerrain(place.blocks);
				v.hold(3);
				// Each twice: the terrain's materials and the reflections come in over the first.
				const twice = async (lit: Lighting, pose: Camera) => {
					await v.run(lit, pose);
					return (await v.run(lit, pose))[0];
				};
				const dry = await twice(place.lightingOf({ ...wet, Precipitation: "None" }), ROOM);
				const room = await twice(place.lightingOf(rain), ROOM);
				const noDrips = await twice(place.lightingOf({ ...rain, EdgeDrips: false }), VERANDA);
				const drips = await twice(place.lightingOf(rain), VERANDA);
				savePng(`indoors-${level}-room`, room, w, h);
				savePng(`indoors-${level}-veranda`, drips, w, h);
				const fallen = count(differs(room, dry), indoors) / count(indoors);
				const hung = count(differs(drips, noDrips), edge) / count(edge);
				lines.push(
					`Level ${level}: the room's ceiling and floor, share changed by rain ${fallen.toFixed(4)}, luminance ${luminance(dry, indoors).toFixed(4)} -> ${luminance(room, indoors).toFixed(4)}; the veranda roof's edge, share changed by drips ${hung.toFixed(4)}, luminance ${luminance(noDrips, edge).toFixed(4)} -> ${luminance(drips, edge).toFixed(4)}`,
				);
				expect(fallen, `${level}`).toBeLessThan(0.001);
				expect(Math.abs(luminance(room, indoors) - luminance(dry, indoors))).toBeLessThan(0.001);
				if (level >= 22) {
					expect(hung).toBeGreaterThan(0.0015);
					expect(luminance(drips, edge)).toBeGreaterThan(luminance(noDrips, edge));
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("indoors.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"from Level 22 drips off Cliffside Haven's top roof's edge as off its lower roof's under it, none off its slopes and no thick column, on a computer and a touch screen",
		{ timeout: 900_000 },
		async () => {
			const [w, h] = [1148, 720];
			const place = haven();
			const { weatherAtLevel } = await from("extensions/placeEditor/app/viewport/weather.js");
			const turned = (eye: number[], x: number, y: number) => {
				const pitch = (-x * Math.PI) / 180;
				const yaw = (y * Math.PI) / 180;
				const c = Math.cos(pitch);
				const f = [-c * Math.sin(yaw), -Math.sin(pitch), -c * Math.cos(yaw)];
				return camera(
					eye,
					eye.map((e, k) => e + f[k] * 10),
				);
			};
			// From outside, over the lower roof's corner: both roofs' eaves, the same studs out, 12 studs apart.
			const ROOFS = turned([-55.7, 110.4, 132.1], -17.2, -120.2);
			const CORNER = turned([-55.7, 111.0, 128.2], -14.3, -123.7);
			// Each roof's two near edges, x -45.1 and z 134.4, where what drips off them falls: 1.5 to 9.5 studs under each.
			const along = (c: Camera, y0: number, y1: number) => {
				const side = boxSeen(c, w, h, [-45.1, y0, 133.9], [19.1, y1, 134.4], 1);
				return boxSeen(c, w, h, [-45.6, y0, 134.4], [-45.1, y1, 190.6], 1).map(
					(x, i) => x | side[i],
				);
			};
			// The top roof's slopes, 8 studs and more in from its edges and 8 over them.
			const slopesOf = (c: Camera) => boxSeen(c, w, h, [-37, 121, 142.5], [11, 140, 182.5], 0);
			/** The share of a frame's pixels in runs of `px` or more across that the drips changed: a thick column, not a drop. */
			const thick = (d: Uint8Array, px = 7) => {
				let n = 0;
				for (let y = 0; y < h; y++)
					for (let x = 0, run = 0; x < w; x++) {
						run = d[y * w + x] ? run + 1 : 0;
						if (run >= px) n++;
					}
				return n / d.length;
			};
			const wet = {
				Wetness: 1,
				Splashes: true,
				DripAmount: 1,
				Precipitation: "Rain",
				Intensity: 0.8,
			};
			const lines: string[] = [];
			for (const touch of [false, true]) {
				const v = await viewOf(w, h, 25, place.scene);
				v.view.setTerrain(place.blocks);
				v.hold(7);
				(v.view as unknown as { weatherQ: unknown }).weatherQ = weatherAtLevel(25, touch);
				const kind = touch ? "touch" : "desktop";
				/** Drips' pixels from `pose`: the frame with them, without, and what they changed. */
				const drips = async (pose: Camera) => {
					const run = async (lit: Lighting) => {
						await v.run(lit, pose);
						return (await v.run(lit, pose))[0];
					};
					const off = await run(place.lightingOf({ ...wet, EdgeDrips: false }));
					const on = await run(place.lightingOf({ ...wet, EdgeDrips: true }));
					return { on, off, d: differs(on, off) };
				};
				const shown = (
					name: string,
					on: Uint8Array,
					d: Uint8Array,
					masks: [Uint8Array, number][],
				) => {
					const out = new Uint8Array(on);
					for (let i = 0; i < d.length; i++) {
						for (const [m, k] of masks) if (m[i]) out[i * 4 + k] = 255;
						if (d[i]) out.set([255, 0, 255, 255], i * 4);
					}
					savePng(`roofs-${kind}-${name}`, out, w, h);
				};
				for (const [name, pose] of [
					["roofs", ROOFS],
					["corner", CORNER],
				] as const) {
					const top = along(pose, 103.5, 111.5);
					const lower = along(pose, 91.5, 99.5);
					const slopes = slopesOf(pose);
					const { on, off, d } = await drips(pose);
					shown(name, on, d, [
						[top, 0],
						[lower, 2],
						[slopes, 1],
					]);
					const share = (m: Uint8Array) => count(d, m) / count(m);
					const lum = (m: Uint8Array) => luminance(on, m) - luminance(off, m);
					lines.push(
						`Level 25 ${touch ? "touch screen" : "computer"} ${name}: share changed by drips under the top roof's edge ${share(top).toFixed(4)} (luminance +${lum(top).toFixed(4)}), under the lower roof's ${share(lower).toFixed(4)} (+${lum(lower).toFixed(4)}), on the top roof's slopes ${share(slopes).toFixed(5)}; in runs 7 pixels or more across ${thick(d).toFixed(5)}`,
					);
					expect(share(lower), `${kind} ${name}`).toBeGreaterThan(0.005);
					expect(share(top), `${kind} ${name}`).toBeGreaterThan(share(lower) * 0.5);
					expect(lum(top), `${kind} ${name}`).toBeGreaterThan(lum(lower) * 0.5);
					// A steep slope read over a ring's coarse cell is no edge: most of those cells are a touch screen's.
					if (touch) expect(share(slopes), `${kind} ${name}`).toBeLessThan(0.0025);
					expect(thick(d), `${kind} ${name}`).toBeLessThan(0.0005);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("roofs.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"drips at their defaults off Cliffside Haven's roofs seen from the ground, from Level 13 on a touch screen and Level 10 on a computer, EdgeDrips never set",
		{ timeout: 900_000 },
		async () => {
			const [w, h] = [1148, 720];
			const place = haven();
			const { weatherAtLevel } = await from("extensions/placeEditor/app/viewport/weather.js");
			const turned = (eye: number[], x: number, y: number) => {
				const pitch = (-x * Math.PI) / 180;
				const yaw = (y * Math.PI) / 180;
				const c = Math.cos(pitch);
				const f = [-c * Math.sin(yaw), -Math.sin(pitch), -c * Math.cos(yaw)];
				return camera(
					eye,
					eye.map((e, k) => e + f[k] * 10),
				);
			};
			// Outside, over the lower roof's corner; and off the deck's front, looking up at the eaves.
			const poses: [string, Camera][] = [
				["roofs", turned([-55.7, 110.4, 132.1], -17.2, -120.2)],
				["front", camera([-6, 95, 122], [-14, 97, 150])],
			];
			// Rain and some Wetness, the rest at its defaults: EdgeDrips, DripAmount and Intensity never written.
			const wet = { Precipitation: "Rain", Wetness: 0.5 };
			const lines: string[] = [];
			for (const [level, touch] of [
				[13, true],
				[21, true],
				[25, true],
				[10, false],
				[21, false],
				[25, false],
			] as const) {
				const v = await viewOf(w, h, level, place.scene);
				v.view.setTerrain(place.blocks);
				(v.view as unknown as { weatherQ: unknown }).weatherQ = weatherAtLevel(level, touch);
				const kind = `Level ${level} ${touch ? "touch screen" : "computer"}`;
				for (const [name, pose] of poses) {
					// The first frames the view draws are the defaults': EdgeDrips not changed first.
					v.hold(3);
					await v.run(place.lightingOf(wet), pose);
					const [first] = await v.run(place.lightingOf(wet), pose);
					const [set] = await v.run(place.lightingOf({ ...wet, EdgeDrips: true }), pose);
					expect(changed(first, set, rows(w, h, 0, 1)), `${kind} ${name}`).toBe(0);
					// Drips' pixels at four moments, as few are falling at any one.
					let n = 0;
					for (const t of [3, 3.25, 3.5, 3.75]) {
						v.hold(t);
						const [on] = await v.run(place.lightingOf(wet), pose);
						const [off] = await v.run(place.lightingOf({ ...wet, EdgeDrips: false }), pose);
						if (t === 3)
							savePng(`defaults-${level}-${touch ? "touch" : "desktop"}-${name}`, on, w, h);
						n += count(differs(on, off));
					}
					lines.push(`${kind} ${name}: drip pixels over four moments ${n}`);
					expect(n, `${kind} ${name}`).toBeGreaterThan(500);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note("drips-defaults.txt", lines);
		},
	);

	it.skipIf(!OUT)(
		"draws Cliffside Haven in rain at Level 21 and 25: eaves, decks and puddles",
		{ timeout: 900_000 },
		async () => {
			const [w, h] = [1920, 1080];
			const place = haven();
			const wet = { Precipitation: "Rain", Intensity: 0.8, Wetness: 1 };
			const poses: [string, Camera][] = [
				["veranda", camera([-10, 94.5, 143], [-10, 95.5, 120])],
				["front", camera([-6, 95, 122], [-14, 97, 150])],
				["eave", camera([-10, 96.5, 128], [-8, 99.5, 140])],
				["wide", camera([-10, 100, 92], [-10, 104, 150])],
				["deck", camera([-24, 99, 122], [-14, 92, 142])],
			];
			const lines: string[] = [];
			for (const level of [21, 25]) {
				const v = await viewOf(w, h, level, place.scene);
				v.view.setTerrain(place.blocks);
				v.hold(3);
				for (const [name, pose] of poses) {
					// Twice: the terrain's materials and the reflections come in over the first.
					await v.run(place.lightingOf(wet), pose);
					const [f] = await v.run(place.lightingOf(wet), pose);
					savePng(`haven-${TAG}-${level}-${name}`, f, w, h);
					lines.push(`${TAG} Level ${level} ${name}: ${hash(f)}`);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
			}
			note(`haven-${TAG}.txt`, lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"costs what the budget allows from Level 22: farther drips, a lower roof's, the map under and deep puddles",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [W, H] = [1920, 1080];
			const { weatherAtLevel, weatherCount, weatherDrips, weatherFallLine } = await from(
				"extensions/placeEditor/app/viewport/weather.js",
			);
			const { roofView } = await from("extensions/placeEditor/app/viewport/weatherRoof.js");
			type Inner = {
				device: GPUDevice;
				format: GPUTextureFormat;
				draws: unknown[];
				glass: unknown[];
				clear: unknown[];
				lighting: { weather: Record<string, unknown> };
				weatherQ: Quality;
				mapSolids: (pass: GPURenderPassEncoder, vp: Float32Array, draws: unknown[]) => void;
				weatherGpu: {
					pipes: { full?: GPURenderPipeline };
					group: GPUBindGroup;
					roofDrawn: { viewProj: Float32Array } | null;
					roofPass: (...a: unknown[]) => GPURenderPassEncoder | null;
					underPass: (...a: unknown[]) => GPURenderPassEncoder | null;
				};
			};
			/** The median of 40 timed passes, ms, over `over` draws each. */
			const median = async (
				dev: GPUDevice,
				pass: (e: GPUCommandEncoder, ts: GPURenderPassTimestampWrites) => void,
				over: number,
			) => {
				const set = dev.createQuerySet({ type: "timestamp", count: 2 });
				const resolve = dev.createBuffer({ size: 16, usage: 0x200 | 0x04 });
				const readBack = dev.createBuffer({ size: 16, usage: 0x08 | 0x01 });
				const times: number[] = [];
				for (let k = 0; k < 40; k++) {
					const e = dev.createCommandEncoder();
					pass(e, { querySet: set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 });
					e.resolveQuerySet(set, 0, 2, resolve, 0);
					e.copyBufferToBuffer(resolve, 0, readBack, 0, 16);
					dev.queue.submit([e.finish()]);
					await readBack.mapAsync(0x01);
					const t = new BigUint64Array(readBack.getMappedRange().slice(0));
					readBack.unmap();
					times.push(Number(t[1] - t[0]) / 1e6 / over);
				}
				times.sort((a, b) => a - b);
				return times[20];
			};
			/** The falling's draw of `n` instances, 100 times over a cleared depth, as the drips test times it. */
			const falling = async (inner: Inner, n: number) => {
				const dev = inner.device;
				const colour = dev.createTexture({ size: [W, H], format: inner.format, usage: 0x10 });
				const depth = dev.createTexture({ size: [W, H], format: "depth32float", usage: 0x10 });
				const ms = await median(
					dev,
					(e, timestampWrites) => {
						const pass = e.beginRenderPass({
							timestampWrites,
							colorAttachments: [{ view: colour.createView(), loadOp: "clear", storeOp: "store" }],
							depthStencilAttachment: {
								view: depth.createView(),
								depthClearValue: 0,
								depthLoadOp: "clear",
								depthStoreOp: "discard",
							},
						});
						pass.setPipeline(inner.weatherGpu.pipes.full!);
						pass.setBindGroup(0, inner.weatherGpu.group);
						for (let r = 0; r < 100; r++) pass.draw(6, n);
						pass.end();
					},
					100,
				);
				colour.destroy();
				depth.destroy();
				return ms;
			};
			/** The map of what lies over, or the map under it, drawn of every part as the view draws it: 20 times in a pass. */
			const map = async (inner: Inner, under: boolean) => {
				const gpu = inner.weatherGpu;
				const view = gpu.roofDrawn!;
				return median(
					inner.device,
					(e, ts) => {
						const draw = under ? gpu.underPass : gpu.roofPass;
						const pass = draw.call(gpu, e, view, SCENE_STRIDE * 4, ts)!;
						for (let r = 0; r < 20; r++)
							for (const draws of [inner.draws, inner.glass, inner.clear])
								inner.mapSolids(pass, view.viewProj, draws);
						pass.end();
					},
					20,
				);
			};
			const wet = { Precipitation: "Rain", Intensity: 1, Wetness: 1 };
			const FRONT = camera([0, 9, 24], [0, 5, 0]);
			/** Ms a drip, by level. */
			const per: Record<number, number> = {};
			for (const level of [21, 22, 25]) {
				const c = await viewOf(W, H, level, house());
				c.hold(3);
				await c.run(lightingWith(wet), FRONT);
				const inner = c.view as unknown as Inner;
				if (!inner.device.features.has("timestamp-query")) {
					c.view.destroy();
					await c.view.gone();
					return;
				}
				const w = inner.lighting.weather;
				const q = inner.weatherQ;
				const n = weatherCount(w, q);
				const d = weatherDrips(w, q, inner.weatherGpu.roofDrawn, n);
				const rain = await falling(inner, n);
				const all = await falling(inner, n + d.count);
				let reads = "";
				if (q.under) {
					// Its words without the map under: the lower roof's reads left out.
					inner.weatherQ = { ...q, under: false };
					await c.run(lightingWith(wet), FRONT);
					const without = await falling(inner, n + d.count);
					inner.weatherQ = q;
					await c.run(lightingWith(wet), FRONT);
					reads = `, of it a lower roof's reads ${(all - without).toFixed(4)} ms`;
					const [first, below] = [await map(inner, false), await map(inner, true)];
					reads += `; the house's map ${first.toFixed(4)} ms, the map under it ${below.toFixed(4)} ms, each as the eye goes 10 studs on`;
				}
				per[level] = (all - rain) / d.count;
				const rings = d.rings
					.map(
						(r: { side: number; hole: number; stride: number }) =>
							`${r.side}-${r.hole} of ${r.stride}`,
					)
					.join(", ");
				lines.push(
					`${W}x${H} Level ${level}: ${n} streaks ${rain.toFixed(4)} ms; ${d.count} drips (window ${d.side}${rings ? `, rings ${rings}` : ""}, to ${d.radius.toFixed(1)} studs) +${(all - rain).toFixed(4)} ms${reads}`,
				);
				expect(all - rain, `${level}`).toBeLessThan(level < 22 ? 0.1 : 0.3);
				expect(c.view.gpuErrors()).toEqual([]);
				c.view.destroy();
				await c.view.gone();
			}
			// A touch screen's: as many drips as its caps give, at what a drip cost here at the level.
			const rainOf = {
				precipitation: "Rain",
				intensity: 1,
				colour: [1, 1, 1],
				wind: "Off",
				slant: [0, 0],
				wetness: 1,
				snowCover: 0,
				splashes: true,
				edgeDrips: true,
				dripAmount: 0.5,
				globalWind: [0, 0],
				blown: [0, 0],
			};
			for (const level of [21, 22, 25]) {
				const q = weatherAtLevel(level, true);
				const line = weatherFallLine(rainOf, q);
				const r = roofView(line.fall, line.reach, [0, 5, 0], null, false, line.texels);
				const d = weatherDrips(rainOf, q, r, 0);
				lines.push(
					`touch Level ${level}: ${weatherCount(rainOf, q)} streaks, ${d.count} drips (window ${d.side}, ${d.rings.length} rings, to ${d.radius.toFixed(1)} studs): at this GPU's cost a drip at Level ${level}, ${(per[level] * d.count).toFixed(4)} ms`,
				);
			}
			// The map under the first in Cliffside Haven: its thousands of parts and its terrain.
			{
				const place = haven();
				const c = await viewOf(W, H, 25, place.scene);
				c.view.setTerrain(place.blocks);
				c.hold(3);
				const pose = camera([-10, 96.5, 128], [-8, 99.5, 140]);
				await c.run(place.lightingOf(wet), pose);
				await c.run(place.lightingOf(wet), pose);
				const inner = c.view as unknown as Inner;
				const [first, below] = [await map(inner, false), await map(inner, true)];
				lines.push(
					`Cliffside Haven Level 25: the map ${first.toFixed(4)} ms, the map under it ${below.toFixed(4)} ms, each as the eye goes 10 studs on`,
				);
				expect(below).toBeLessThan(2);
				expect(c.view.gpuErrors()).toEqual([]);
				c.view.destroy();
				await c.view.gone();
			}
			// Deep puddles: the scene's pass down the wet road, as the cost test times it.
			const scene = async (level: number, pools: boolean) => {
				const v = await viewOf(W, H, level);
				const inner = qualityOf(v.view);
				inner.weatherQ = { ...inner.weatherQ, pools: inner.weatherQ.pools && pools };
				const lit = lightingWith({ Precipitation: "Rain", Intensity: 0.001, Wetness: 1 });
				await v.run(lit, ROAD);
				await v.run(lit, ROAD);
				const times: number[] = [];
				const nudge = camera([ROAD.eye[0] + 0.01, ROAD.eye[1], ROAD.eye[2]], ROAD.at);
				for (let k = 0; k < 160; k++) {
					v.view.draw(k % 2 ? ROAD : nudge, false);
					await v.view.settled();
					await new Promise((done) => setTimeout(done, 2));
					const gpu = v.view.stats().gpu;
					if (k > 20 && gpu) times.push(gpu.scene);
				}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
				return times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
			};
			const [at21, plain, deep] = [
				await scene(21, false),
				await scene(22, false),
				await scene(22, true),
			];
			lines.push(
				`${W}x${H} the wet road's scene pass, mean ms: Level 21 ${at21.toFixed(3)}; Level 22 with puddles as at 21 ${plain.toFixed(3)}, deep ${deep.toFixed(3)} (+${(deep - plain).toFixed(3)})`,
			);
			expect(deep - plain).toBeLessThan(0.5);
			note("cost-more.txt", lines);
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
