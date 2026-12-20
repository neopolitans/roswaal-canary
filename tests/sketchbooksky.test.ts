/**
 * SketchbookEffect's SkyStyle Wash, frame to frame (sketchbook.ts): the sky
 * one soft wash is as still as the frame's own sky at rest, and shimmers no
 * more than it while the camera moves. Drawn on Dawn; without an adapter
 * the tests are skipped.
 *
 * SKETCHBOOK_SKY names a folder to write the figures and a frame of each run into.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { AntialiasMode } from "../src/extensions/placeEditor/app/viewport/antialias.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	SKY_GAIN,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
	skyImagesMean,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

/** A day sky's six images: blue, with soft clouds. */
function daySky(): { faces: ImageBitmap[]; mean: number[] } {
	const n = 64;
	const made = Array.from({ length: 6 }, (_, f) => {
		const data = new Uint8Array(n * n * 4);
		for (let y = 0; y < n; y++)
			for (let x = 0; x < n; x++) {
				const cloud = Math.max(
					0,
					Math.sin(x * 0.21 + f) * Math.cos(y * 0.17 - f * 2) * Math.sin((x + y) * 0.09),
				);
				data.set(
					[90 + cloud * 160, 150 + cloud * 100, 230 + cloud * 25, 255].map(Math.round),
					(y * n + x) * 4,
				);
			}
		return data;
	});
	return {
		faces: made.map((data) => ({ width: n, height: n, data }) as unknown as ImageBitmap),
		mean: skyImagesMean(made, SKY_GAIN),
	};
}

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 640;
const HEIGHT = 400;
const FOV_Y = (70 * Math.PI) / 180;
const OUT = process.env.SKETCHBOOK_SKY;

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

function standInCanvas() {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	const canvas = {
		width: WIDTH,
		height: HEIGHT,
		clientWidth: WIDTH,
		clientHeight: HEIGHT,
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

function savePng(folder: string | undefined, name: string, rgba: Uint8Array): void {
	if (!folder) return;
	const chunk = (type: string, data: Uint8Array) => {
		const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(WIDTH, 0);
	head.writeUInt32BE(HEIGHT, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
	for (let y = 0; y < HEIGHT; y++)
		raw.set(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), y * (WIDTH * 4 + 1) + 1);
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		path.join(folder, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

function luminances(rgba: Uint8Array): Float32Array {
	const out = new Float32Array(rgba.length / 4);
	for (let i = 0; i < out.length; i++)
		out[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
	return out;
}

/** The example place's lighting, and a row template for its blocks. */
function example() {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	return { scene, lighting: readLighting(doc) };
}

type Box = { size: number[]; at: number[] };
function rowOf(template: Float32Array, box: Box, id: number, colour: number): Float32Array {
	const part = template.slice();
	const words = new Uint32Array(part.buffer);
	words[12] = colour >>> 0;
	words[13] = id;
	words[14] = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	part.set([box.size[0], 0, 0, 0, box.size[1], 0, 0, 0, box.size[2]], 0);
	part.set(box.at, 9);
	return part;
}

/**
 * A long floor running to the horizon, towers near and far, thin poles
 * against the sky: the sky over the upper half of the view, broken by
 * silhouettes large and small.
 */
function skyline(): { scene: PlaceScene; lighting: LightingParams } {
	const { scene, lighting } = example();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const rows = [rowOf(template, { size: [2048, 2, 2048], at: [0, -1, -900] }, 8000, 0xff50a060)];
	const colours = [0xff2020d0, 0xff606060, 0xff20a0e0, 0xffd04020, 0xff40a040, 0xffb0b0b0];
	for (let k = 0; k < 48; k++) {
		const far = 40 + ((k * 37) % 23) * 30;
		const x = -far * 0.9 + ((k * 53) % 19) * far * 0.1;
		const tall = 6 + ((k * 11) % 7) * 5 + far * 0.04;
		const wide = k % 3 === 0 ? 0.4 : 3 + ((k * 5) % 4) * 2;
		rows.push(
			rowOf(
				template,
				{ size: [wide, tall, wide], at: [x, tall / 2, -far] },
				8001 + k,
				colours[k % colours.length],
			),
		);
	}
	// Far off, small: a row of poles and huts a pixel or two wide.
	for (let k = 0; k < 120; k++) {
		const far = 500 + ((k * 29) % 31) * 25;
		const x = -far * 0.8 + ((k * 61) % 97) * far * 0.0165;
		const tall = 4 + ((k * 7) % 5) * 4;
		const wide = k % 2 === 0 ? 0.8 : 3;
		rows.push(
			rowOf(
				template,
				{ size: [wide, tall, wide], at: [x, tall / 2, -far] },
				8100 + k,
				colours[k % colours.length],
			),
		);
	}
	const data = new Float32Array(rows.length * SCENE_STRIDE);
	rows.forEach((row, k) => {
		data.set(row, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		scene: {
			...scene,
			kinds: { ...empty, block: { data, count: rows.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting,
	};
}

const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0,
	distanceFade: 0,
	selection: "Ignore",
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	boil: 0,
	boilRate: 8,
};

const withEffect = (lighting: LightingParams, effect: Partial<SketchbookEffectSettings>) => ({
	...lighting,
	post: { ...lighting.post, sketchbook: { ...EFFECT, ...effect } },
});

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

/** Looking along the floor toward its far end, a little up: the sky over the upper half. */
const EYE = camera([0, 8, 20], [0, 12, -60]);

/** A camera turning slowly about where it stands, `degrees` a frame. */
function pan(from: Camera, degrees: number, frames: number): Camera[] {
	const [dx, dz] = [from.at[0] - from.eye[0], from.at[2] - from.eye[2]];
	return Array.from({ length: frames }, (_, k) => {
		const a = (k * degrees * Math.PI) / 180;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		return {
			...from,
			at: [from.eye[0] + dx * c - dz * s, from.at[1], from.eye[2] + dx * s + dz * c],
		};
	});
}

/**
 * How unsteady a run of frames is over a mask of pixels, in thousandths of
 * the display's range: the mean of how far each pixel's luminance is from
 * the mean of the frame before and the frame after (as
 * sketchbookintegration.test.ts's `unsteadiness`); and the mean change from
 * a frame to the next.
 */
function unsteady(frames: Float32Array[], mask: Uint8Array): { flicker: number; change: number } {
	let flicker = 0;
	let change = 0;
	let n = 0;
	let m = 0;
	for (let t = 1; t < frames.length; t++) {
		const [a, b] = [frames[t - 1], frames[t]];
		for (let i = 0; i < b.length; i++) {
			if (!mask[i]) continue;
			change += Math.abs(b[i] - a[i]);
			m++;
			if (t + 1 < frames.length) {
				flicker += Math.abs(b[i] - (a[i] + frames[t + 1][i]) / 2);
				n++;
			}
		}
	}
	return {
		flicker: (flicker / Math.max(1, n)) * 1000,
		change: (change / Math.max(1, m)) * 1000,
	};
}

describe.skipIf(!found)("SketchbookEffect's SkyStyle Wash, frame to frame, on Dawn", () => {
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

	async function viewOf(scene: PlaceScene, level: number, antialias: AntialiasMode) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(level);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView(antialias);
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		const device = (view as unknown as { device: GPUDevice }).device;
		// Dawn copies no ImageBitmap: a Sky's image's bytes written as they are.
		(device.queue as unknown as Record<string, unknown>).copyExternalImageToTexture = (
			from: { source: { width: number; data: Uint8Array } },
			to: Parameters<GPUQueue["writeTexture"]>[0],
			size: [number, number],
		) =>
			device.queue.writeTexture(to, from.source.data, { bytesPerRow: from.source.width * 4 }, size);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as { building: Set<string> };
		// A frame from where the one before was is a still frame, as the
		// controller says, so TAA gathers it.
		let last = "";
		const frame = async (c: Camera) => {
			const key = JSON.stringify(c);
			view.draw(c, key === last);
			last = key;
			await view.settled();
		};
		const read = () => {
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			return pixels(shown);
		};
		return {
			view,
			features,
			async run(lighting: LightingParams, path_: Camera[]) {
				view.setLighting(lighting);
				for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(path_[0]);
				await view.pipelinesReady();
				for (let i = 0; i < 40; i++) await frame(path_[0]);
				const frames: Uint8Array[] = [];
				for (const c of path_) {
					await frame(c);
					frames.push(await read());
				}
				return frames;
			},
		};
	}

	/** Rows of the view: the sky over the towers, and a band about the horizon and the far towers' tops. */
	const rows = (y0: number, y1: number) => {
		const mask = new Uint8Array(WIDTH * HEIGHT);
		for (let y = Math.round(HEIGHT * y0); y < Math.round(HEIGHT * y1); y++)
			mask.fill(1, y * WIDTH, (y + 1) * WIDTH);
		return mask;
	};
	const SKY = rows(0, 0.3);
	const HORIZON = rows(0.4, 0.6);

	for (const antialias of ["off", "taa"] as AntialiasMode[])
		it(`keeps a Wash sky still at rest and no less steady than the frame's own while the camera turns (${antialias})`, {
			timeout: 900_000,
		}, async () => {
			const { scene, lighting } = skyline();
			const said: string[] = [
				`SkyStyle against frame-to-frame luminance, 640×400, Level 21, AA ${antialias}: 10 frames at rest, then 16 turning 0.05° a frame. Flicker: mean |L − mean of the frames either side|; change: mean |L − the frame before|; thousandths of the display's range.`,
			];
			for (const images of [false, true]) {
				const v = await viewOf(scene, 21, antialias);
				const sky = daySky();
				if (images) v.view.setSky(sky.faces);
				const lit = images ? { ...lighting, skyMean: sky.mean } : lighting;
				const runs = new Map<string, { flicker: number; change: number }>();
				for (const [motion, path_] of [
					["rest", Array.from({ length: 10 }, () => EYE)],
					["turning", pan(EYE, 0.05, 16)],
				] as const)
					for (const skyStyle of ["Scene", "Wash"] as const) {
						const drawn = await v.run(
							litFor(withEffect(lit, { skyStyle }), v.features, true, true),
							path_,
						);
						if (motion === "turning")
							savePng(OUT, `${antialias}-${images ? "images" : "made"}-${skyStyle}`, drawn[0]);
						const frames = drawn.map(luminances);
						for (const [where, mask] of [
							["sky", SKY],
							["horizon", HORIZON],
						] as const) {
							const m = unsteady(frames, mask);
							runs.set(`${motion} ${skyStyle} ${where}`, m);
							said.push(
								`${images ? "Sky images" : "made sky"}, ${motion}, ${skyStyle}, ${where}: flicker ${m.flicker.toFixed(2)}, change ${m.change.toFixed(2)}`,
							);
						}
					}
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.destroy();
				await v.view.gone();
				const at = (key: string) => runs.get(key) as { flicker: number; change: number };
				// At rest the Wash sky is the same pixels every frame.
				expect(at("rest Wash sky").change, said.join("\n")).toBe(0);
				// Turning, it shimmers no more than the frame's own sky, and the
				// horizon's far edges against it little more than against that.
				expect(at("turning Wash sky").flicker, said.join("\n")).toBeLessThanOrEqual(
					at("turning Scene sky").flicker,
				);
				expect(at("turning Wash horizon").flicker, said.join("\n")).toBeLessThan(
					at("turning Scene horizon").flicker * 1.25,
				);
			}
			if (OUT) {
				mkdirSync(OUT, { recursive: true });
				writeFileSync(path.join(OUT, `sky-${antialias}.txt`), said.join("\n"));
			}
		});
});
