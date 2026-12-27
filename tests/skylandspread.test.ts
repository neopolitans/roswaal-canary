/**
 * Terrain's ground drawn at other levels of detail, on Dawn: the sky's maps
 * are drawn again one a frame (WebGpuView's landBegins), and the picture ends
 * as it does with all of them drawn in the frame it changed (the
 * skyAtOnceTest switch), byte for byte: in a room and in the open, in a
 * place the maps hold whole and in one they do not, and after a flight that
 * changed the ground again before the last was done. Whatever else changes
 * has them all at once. Without an adapter the tests are skipped.
 *
 * TERRAIN_CAPTURES names a folder to write the frames of a fill into.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { AIR, TERRAIN_MATERIALS } from "../src/core/rbx/terrain.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { type LightingParams, readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { dawnGpu } from "./dawnGpu.js";
import { gridOf } from "./terrainGrids.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.TERRAIN_CAPTURES;

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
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

/** The page's canvas as the view uses it: see webgpushaders.test.ts's standInCanvas. */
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

/** The canvas's pixels read back as red, green, blue, alpha, rows packed. */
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

/** A frame as a PNG, where TERRAIN_CAPTURES names a folder. */
function savePng(name: string, rgba: Uint8Array, width: number, height: number): void {
	if (!CAPTURES) return;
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
	mkdirSync(CAPTURES, { recursive: true });
	writeFileSync(
		path.join(CAPTURES, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

/** M103's lighting, and a scene of `parts`: each [size, position, colour, material], as blocks. */
function scene(parts: [number[], number[], number, string][]): {
	place: PlaceScene;
	lighting: LightingParams;
} {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const built = buildPlaceScene(workspace, (i) => index.get(i));
	const template = built.kinds.block.data.slice(0, SCENE_STRIDE);
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	parts.forEach(([size, at, colour, material], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = 9000 + k;
		words[14] = MATERIALS.findIndex((m) => m.name === material);
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(built.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof built.kinds;
	return {
		place: {
			...built,
			kinds: { ...empty, block: { data, count: parts.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting: readLighting(doc),
	};
}

describe.skipIf(!found)("the sky's maps as terrain changes its detail, on Dawn", () => {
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
	const clock = performance.now;
	afterAll(() => {
		performance.now = clock;
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});

	/** Rolling hills, the same ground meshed fine and coarse; both levels as terrain.ts gives them. */
	const hills = () => {
		const id = TERRAIN_MATERIALS.indexOf("Grass");
		const grid = gridOf([0, 0, 0], [7, 1, 7], (x, y, z) => {
			const top = 28 + 14 * Math.sin(x / 37) * Math.cos(z / 29) + 6 * Math.sin(x / 9 + z / 13);
			if (y >= top) return { m: AIR, q: 0 };
			return { m: id, q: Math.min(255, Math.max(0, Math.round((top - y) * 255) - 1)) };
		});
		const mesher = new TerrainMesher(
			grid,
			Uint32Array.from(terrainLooks(null, null), packTerrainLook),
		);
		const at = (level: number) =>
			[...mesher.levels[level].keys()].flatMap((k) => mesher.mesh(k) ?? []);
		return { fine: at(0), coarse: at(2) };
	};
	const { fine, coarse } = found ? hills() : { fine: [], coarse: [] };

	const GREY = 0xffb0b0b0;
	/** A room with a doorway and a roof on posts, their floor the hills; far away, or not, one part more. */
	const parts = (far: boolean): [number[], number[], number, string][] => [
		[[4, 80, 48], [448, 100, 500], GREY, "Plastic"],
		[[4, 80, 48], [496, 100, 500], GREY, "Plastic"],
		[[52, 80, 4], [472, 100, 476], GREY, "Plastic"],
		[[18, 80, 4], [455, 100, 524], GREY, "Plastic"],
		[[18, 80, 4], [489, 100, 524], GREY, "Plastic"],
		[[56, 4, 56], [472, 142, 500], GREY, "Plastic"],
		[[2, 80, 2], [544, 100, 484], GREY, "Wood"],
		[[2, 80, 2], [576, 100, 516], GREY, "Wood"],
		[[40, 2, 40], [560, 141, 500], GREY, "Wood"],
		...(far
			? [[[40, 40, 40], [5200, 60, 5200], GREY, "Plastic"] as [number[], number[], number, string]]
			: []),
	];
	const look = (eye: number[], at: number[]): Camera => ({
		eye,
		at,
		near: 0.5,
		far: 8000,
		fovY: FOV_Y,
	});
	const ROOM = look([486, 124, 482], [464, 100, 516]);
	const OPEN = look([630, 190, 590], [520, 100, 480]);
	const SIZE: [number, number] = [640, 360];

	async function viewOf(place: PlaceScene, lighting: LightingParams, atOnce: boolean) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(...SIZE);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, place);
		view.resize(...SIZE);
		view.setQuality(viewQuality(q, 1));
		view.setRender({
			...DEFAULT_RENDER,
			features: { ...onThisDevice(q.features), skyAtOnceTest: atOnce },
		});
		view.setScene(place);
		view.setLighting(lighting);
		// How many maps of the sky and of the sun each frame draws.
		const inner = view as unknown as {
			building: Set<string>;
			redrawn: { farMaps: number };
			wholeStep: { k: number } | null;
			nearCentre: number[] | null;
			mapSolids(...a: unknown[]): void;
			mapSolidsBelow(...a: unknown[]): void;
		};
		let maps = 0;
		// Clouds drift and reflections wait by the clock: a frame is 16 ms, however long it took.
		let ticks = 1e6;
		for (const name of ["mapSolids", "mapSolidsBelow"] as const) {
			const own = inner[name].bind(view);
			inner[name] = (...a) => {
				maps++;
				own(...a);
			};
		}
		let wholes = 0;
		const frame = async (camera: Camera) => {
			const was = inner.wholeStep;
			maps = 0;
			ticks += 16;
			performance.now = () => ticks;
			view.draw(camera);
			await view.settled();
			if (was && !inner.wholeStep) wholes++;
			return maps;
		};
		const read = async () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		const settle = async (camera: Camera) => {
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(camera);
			await view.pipelinesReady();
			for (let i = 0; i < 90; i++) await frame(camera);
			expect(await frame(camera)).toBe(0);
			return read();
		};
		return {
			view,
			frame,
			settle,
			read,
			farMaps: () => inner.redrawn.farMaps,
			wholes: () => wholes,
			nearAt: () => inner.nearCentre?.join() ?? "",
		};
	}
	const unlike = (a: Uint8Array, b: Uint8Array) => {
		let n = 0;
		for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
		return n;
	};

	it.each([
		["a place the maps hold whole", false],
		["a place larger than that", true],
	])(
		"ends as all drawn at once does, in %s",
		async (_, far) => {
			const { place, lighting } = scene(parts(far));
			const once = await viewOf(place, lighting, true);
			const spread = await viewOf(place, lighting, false);
			for (const [name, camera] of [
				["room", ROOM],
				["open", OPEN],
			] as const) {
				const befores: Uint8Array[] = [];
				for (const v of [once, spread]) {
					v.view.setTerrain(fine);
					befores.push(await v.settle(camera));
				}
				expect(unlike(befores[0], befores[1])).toBe(0);
				for (const v of [once, spread]) v.view.setTerrain(coarse, true);
				const counts = { once: [] as number[], spread: [] as number[] };
				for (let i = 0; i < 40; i++) {
					counts.once.push(await once.frame(camera));
					counts.spread.push(await spread.frame(camera));
					if (i < 20 || i === 39)
						for (const [how, v] of [
							["once", once],
							["spread", spread],
						] as const)
							if (CAPTURES)
								savePng(
									`land-${far ? "far" : "whole"}-${name}-${how}-${i}`,
									await v.read(),
									...SIZE,
								);
				}
				// The sun's maps of the frame it changed are drawn by both.
				expect(Math.max(...counts.once)).toBeGreaterThanOrEqual(far ? 17 : 9);
				expect(Math.max(...counts.spread)).toBeLessThanOrEqual(5);
				const [a, b] = [await once.settle(camera), await spread.settle(camera)];
				expect(unlike(a, b)).toBe(0);
				if (CAPTURES) savePng(`land-${far ? "far" : "whole"}-${name}-end`, b, ...SIZE);
				// The ground's detail did change the picture, or this would say little.
				if (name === "open") expect(unlike(a, befores[0])).toBeGreaterThan(200);
			}
			expect([...once.view.gpuErrors(), ...spread.view.gpuErrors()]).toEqual([]);
			once.view.destroy();
			spread.view.destroy();
		},
		600_000,
	);

	it("ends though the ground goes on changing, as one flies, and then ends the same", async () => {
		const { place, lighting } = scene(parts(true));
		const once = await viewOf(place, lighting, true);
		const spread = await viewOf(place, lighting, false);
		for (const v of [once, spread]) {
			v.view.setTerrain(fine);
			await v.settle(OPEN);
		}
		const before = spread.farMaps();
		for (const v of [once, spread])
			for (let i = 0; i < 300; i++) {
				if (i % 7 === 0) v.view.setTerrain(i % 14 ? fine : coarse, true);
				const on = i * 0.4;
				await v.frame(
					look(
						[OPEN.eye[0] - on, OPEN.eye[1], OPEN.eye[2]],
						[OPEN.at[0] - on, OPEN.at[1], OPEN.at[2]],
					),
				);
			}
		// The far maps and the whole place's, each ended again and again on the way.
		expect(spread.farMaps() - before).toBeGreaterThanOrEqual(2);
		expect(spread.wholes()).toBeGreaterThanOrEqual(2);
		for (const v of [once, spread]) v.view.setTerrain(coarse, true);
		const [a, b] = [await once.settle(ROOM), await spread.settle(ROOM)];
		expect(unlike(a, b)).toBe(0);
		once.view.destroy();
		spread.view.destroy();
	}, 600_000);

	it("goes on with the camera as soon as it does over ground that stays as it is", async () => {
		const { place, lighting } = scene(parts(true));
		const v = await viewOf(place, lighting, false);
		// The frames at which the near maps are read round another centre.
		const walk = async (changes: boolean) => {
			v.view.setTerrain(fine);
			await v.settle(OPEN);
			const moved: number[] = [];
			for (let i = 0, was = v.nearAt(); i < 300; i++) {
				if (changes && i % 30 === 20) v.view.setTerrain(i % 60 === 20 ? coarse : fine, true);
				await v.frame(
					look([OPEN.eye[0] + 200 - i * 2, 190, 590], [OPEN.at[0] + 200 - i * 2, 100, 480]),
				);
				if (v.nearAt() !== was) moved.push(i);
				was = v.nearAt();
			}
			return moved;
		};
		const [still, changed] = [await walk(false), await walk(true)];
		expect(still.length).toBeGreaterThanOrEqual(3);
		expect(changed.length).toBe(still.length);
		const late = changed.map((at, i) => at - still[i]);
		expect(Math.max(...late)).toBeLessThanOrEqual(12);
		v.view.destroy();
	}, 600_000);

	it("draws them all at once where there is other ground, or a part moves, or the place's box does", async () => {
		const { place, lighting } = scene(parts(true));
		const moved = scene(
			parts(true).map(([s, p, ...how], i) => [s, i === 8 ? [570, 141, 500] : p, ...how]),
		);
		const ends: Uint8Array[] = [];
		for (const atOnce of [true, false]) {
			const v = await viewOf(place, lighting, atOnce);
			v.view.setTerrain(fine);
			await v.settle(OPEN);
			v.view.setTerrain(fine.slice(40));
			expect(await v.frame(OPEN)).toBeGreaterThanOrEqual(17);
			await v.settle(OPEN);
			v.view.setTerrain(fine);
			await v.settle(OPEN);
			// A part moved while a spread is under way.
			v.view.setTerrain(coarse, true);
			for (let i = 0; i < 4; i++) await v.frame(OPEN);
			v.view.setScene(moved.place);
			expect(await v.frame(OPEN)).toBeGreaterThanOrEqual(17);
			ends.push(await v.settle(OPEN));
			// The same ground, it is said, but far taller.
			const tall = coarse.map((b, i) =>
				i ? b : { ...b, max: [b.max[0], 4000, b.max[2]] as typeof b.max },
			);
			v.view.setTerrain(tall, true);
			expect(await v.frame(OPEN)).toBeGreaterThanOrEqual(17);
			v.view.destroy();
		}
		expect(unlike(ends[0], ends[1])).toBe(0);
	}, 600_000);
});
