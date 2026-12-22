/**
 * A screenshot drawn on Dawn (viewport/capture.ts's captureStill): a Neon
 * block on a floor, picked, so the selection's outline is round it. The
 * screenshot is taken at twice the view's size through the steps the
 * controller takes (the outline put away, the canvas and the view at the
 * size, frames until settled, one read back), and then the view is as it
 * was. Its picture, halved, is the view's without the outline: where the
 * outline was, it shows the place. Said by luminance.
 *
 * And a video's frames (WebGpuView.setRecordTarget): the place drawn into
 * a second canvas of the video's size, 16:9, while the view's canvas stays
 * 3:2 and the size it was, showing that frame fitted inside it with bars
 * above and below; the outline is in neither while it is hidden, and the
 * view is as it was after.
 * Without an adapter the tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	type CaptureSize,
	captureSize,
	captureStill,
	containScale,
	fittedRect,
	viewPixel,
} from "../src/extensions/placeEditor/app/viewport/capture.js";
import { screenPoint } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	tintedOutline,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { type LightingParams, readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const VIEW: CaptureSize = { width: 480, height: 320 };
const CAMERA: Camera = {
	eye: [0, 7, 6],
	at: [0, 0, -12],
	near: 0.5,
	far: 5000,
	fovY: (70 * Math.PI) / 180,
};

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

/**
 * The page's canvas as the view uses it (webgpushaders.test.ts's
 * standInCanvas), with a size that can be set as a canvas's can: its
 * texture is then made again at the new one.
 */
function standInCanvas(size: CaptureSize) {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	let { width, height } = size;
	const drop = () => {
		texture?.destroy();
		texture = null;
	};
	const canvas = {
		get width() {
			return width;
		},
		set width(w: number) {
			width = w;
			drop();
		},
		get height() {
			return height;
		},
		set height(h: number) {
			height = h;
			drop();
		},
		clientWidth: size.width,
		clientHeight: size.height,
		getContext: () => context,
	};
	const context = {
		canvas,
		configure(desc: GPUCanvasConfiguration) {
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			drop();
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			texture ??= device.createTexture({ size: [width, height], format, usage: usage | 0x01 });
			return texture;
		},
	};
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
}

interface Picture extends CaptureSize {
	rgba: Uint8Array;
}

/** The canvas's pixels read back as red, green, blue, alpha, rows packed. */
async function pixels(shown: {
	device: GPUDevice;
	texture: GPUTexture;
	format: GPUTextureFormat;
}): Promise<Picture> {
	const { device, texture, format } = shown;
	const { width, height } = texture;
	const row = Math.ceil((width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [width, height]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const rgba = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++)
		rgba.set(bytes.subarray(y * row, y * row + width * 4), y * width * 4);
	if (format.startsWith("bgra"))
		for (let i = 0; i < rgba.length; i += 4) [rgba[i], rgba[i + 2]] = [rgba[i + 2], rgba[i]];
	return { width, height, rgba };
}

/** A picture at half its size: each pixel the mean of the four it covers. */
function halved(p: Picture): Picture {
	const [w, h] = [p.width / 2, p.height / 2];
	const rgba = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++)
			for (let k = 0; k < 4; k++) {
				const at = (dx: number, dy: number) =>
					p.rgba[((y * 2 + dy) * p.width + x * 2 + dx) * 4 + k];
				rgba[(y * w + x) * 4 + k] = Math.round((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
			}
	return { width: w, height: h, rgba };
}

const luma = (p: Picture, i: number) =>
	(0.2126 * p.rgba[i * 4] + 0.7152 * p.rgba[i * 4 + 1] + 0.0722 * p.rgba[i * 4 + 2]) / 255;

/** The mean move in luminance, 0 to 1, between two pictures of a size, over `where` or all of them. */
function apart(a: Picture, b: Picture, where?: readonly number[]): number {
	const all = where ?? Array.from({ length: a.width * a.height }, (_, i) => i);
	let sum = 0;
	for (const i of all) sum += Math.abs(luma(a, i) - luma(b, i));
	return sum / Math.max(1, all.length);
}

/** A dark floor, a Neon block on it and a grey wall behind, lit as M103 is: the block's row is the second. */
function place(): { scene: PlaceScene; lighting: LightingParams; block: Float32Array } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const row = (name: string) => MATERIALS.findIndex((m) => m.name === name);
	const blocks: [number[], number[], number, number, number][] = [
		[[200, 2, 200], [0, -1, 0], 7001, row("SmoothPlastic"), 0xff303030],
		[[4, 4, 4], [0, 2, -14], 7002, row("Neon"), 0xff00ffff],
		[[60, 30, 2], [0, 15, -40], 7003, row("SmoothPlastic"), 0xff606060],
	];
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach(([size, at, id, look, colour], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = id;
		words[14] = look;
		part.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2]], 0);
		part.set(at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		scene: {
			...scene,
			kinds: { ...empty, block: { data, count: blocks.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
		},
		lighting: readLighting(doc),
		block: data.slice(SCENE_STRIDE, 2 * SCENE_STRIDE),
	};
}

describe.skipIf(!found)("a screenshot on Dawn", () => {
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

	/**
	 * The view as the editor shows it, drawn and read both with the block
	 * picked (`outlined`) and with nothing picked (`bare`), and left with it
	 * picked; `outline` is where the two differ by a tenth or more.
	 */
	async function begun() {
		const { scene, lighting, block } = place();
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const view: WebGpuView = new WebGpuView("off");
		const stand = standInCanvas(VIEW);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(VIEW.width, VIEW.height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		view.setLighting(litFor(lighting, features, true));
		view.setOutline(3.5, false);
		const inner = view as unknown as { building: Set<string> };

		const picked = tintedOutline(block, 255);
		const frame = async () => {
			view.draw(CAMERA);
			await view.settled();
		};
		const settle = async () => {
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
			await view.pipelinesReady();
			for (let i = 0; i < 40; i++) await frame();
		};
		const shown = async () => {
			await frame();
			const now = stand.current();
			if (!now) throw new Error("nothing drawn");
			return pixels(now);
		};

		view.setSelection(new Float32Array(0));
		await settle();
		const bare = await shown();
		view.setSelection(picked);
		await settle();
		const outlined = await shown();
		const outline: number[] = [];
		for (let i = 0; i < VIEW.width * VIEW.height; i++)
			if (Math.abs(luma(outlined, i) - luma(bare, i)) > 0.1) outline.push(i);
		expect(outline.length).toBeGreaterThan(100);
		return { view, stand, q, picked, frame, settle, shown, bare, outlined, outline };
	}

	it("is the place at twice the size without the outline, and leaves the view as it was", async () => {
		const { view, stand, q, picked, settle, shown, bare, outlined, outline } = await begun();

		// The screenshot, by the controller's steps.
		const size = captureSize("double", VIEW);
		const did: string[] = [];
		const shot = await captureStill<Picture>(
			{
				hide: (on) => {
					did.push(on ? "hide" : "show");
					view.setSelection(on ? new Float32Array(0) : picked);
				},
				resize: (to) => {
					const s = to ?? VIEW;
					did.push(`${s.width}x${s.height}`);
					stand.canvas.width = s.width;
					stand.canvas.height = s.height;
					view.setQuality(viewQuality(q, s.height / VIEW.height));
					view.resize(s.width, s.height);
				},
				settle,
				read: shown,
			},
			size,
		);
		expect(did).toEqual(["hide", "960x640", "480x320", "show"]);
		expect([shot.width, shot.height]).toEqual([960, 640]);

		// Halved, it is the view without the outline: all over, and where the outline was.
		const half = halved(shot);
		const said = [
			`mean luminance apart, of 1: the screenshot halved against the view bare ${apart(half, bare).toFixed(4)}, against the view outlined ${apart(half, outlined).toFixed(4)}`,
			`over the outline's ${outline.length} pixels: against bare ${apart(half, bare, outline).toFixed(4)}, against outlined ${apart(half, outlined, outline).toFixed(4)}`,
		].join("\n");
		expect(apart(half, bare), said).toBeLessThan(0.02);
		expect(apart(half, bare, outline), said).toBeLessThan(0.06);
		expect(apart(half, outlined, outline), said).toBeGreaterThan(0.1);

		// After: the canvas the view's size, and the frame the outlined one again.
		expect([stand.canvas.width, stand.canvas.height]).toEqual([VIEW.width, VIEW.height]);
		await settle();
		const after = await shown();
		expect([after.width, after.height]).toEqual([VIEW.width, VIEW.height]);
		expect(apart(after, outlined), said).toBeLessThan(0.002);
		expect(apart(after, outlined, outline), said).toBeLessThan(0.01);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
		await view.gone();
	}, 240_000);

	it("draws a video's frames at the video's size in a second canvas, the view's own left its size", async () => {
		const { view, stand, q, picked, frame, settle, shown, outlined, outline } = await begun();
		// 16:9 for a 3:2 view, and larger: the frame fills the view across.
		const size: CaptureSize = { width: 640, height: 360 };
		const video = standInCanvas(size);
		const recorded = async () => {
			await frame();
			const now = video.current();
			if (!now) throw new Error("nothing recorded");
			return pixels(now);
		};

		// The controller's steps (armRecording): the marks hidden, the second
		// canvas the view's target, and the view told its size.
		view.setSelection(new Float32Array(0));
		view.setRecordTarget(video.canvas as unknown as HTMLCanvasElement);
		view.setQuality(viewQuality(q, size.height / VIEW.height));
		view.resize(size.width, size.height);
		await settle();
		const film = await recorded();
		const seen = await shown();
		expect([film.width, film.height]).toEqual([640, 360]);
		expect([seen.width, seen.height]).toEqual([VIEW.width, VIEW.height]);
		expect([stand.canvas.width, stand.canvas.height]).toEqual([VIEW.width, VIEW.height]);

		// The view's canvas shows the video's frame fitted inside it: bars
		// above and below, and between them the frame, each pixel where
		// containScale puts it.
		const [sx, sy] = containScale(VIEW, size);
		expect(sx).toBe(1);
		const bar = Math.floor((VIEW.height * (1 - 1 / sy)) / 2);
		expect(bar).toBe(25);
		let barLight = 0;
		let filmLight = 0;
		let away = 0;
		let within = 0;
		for (let y = 0; y < VIEW.height; y++)
			for (let x = 0; x < VIEW.width; x++) {
				const i = y * VIEW.width + x;
				const v = ((y + 0.5) / VIEW.height - 0.5) * sy + 0.5;
				// A row off the bar's edge, where the two meet within a pixel.
				if (y < bar - 1 || y >= VIEW.height - bar + 1) barLight = Math.max(barLight, luma(seen, i));
				if (y < bar + 1 || y >= VIEW.height - bar - 1) continue;
				const fx = Math.min(size.width - 1, Math.floor(((x + 0.5) / VIEW.width) * size.width));
				const fy = Math.min(size.height - 1, Math.floor(v * size.height));
				const l = luma(film, fy * size.width + fx);
				filmLight += l;
				away += Math.abs(luma(seen, i) - l);
				within++;
			}
		const fitted = `the view's canvas against the video's frame fitted in it: mean luminance apart ${(away / within).toFixed(4)} of 1 over ${within} pixels (the frame's mean ${(filmLight / within).toFixed(4)}); the bars' brightest ${barLight.toFixed(4)}`;
		expect(barLight, fitted).toBe(0);
		expect(filmLight / within, fitted).toBeGreaterThan(0.02);
		expect(away / within, fitted).toBeLessThan(0.02);

		// A click on the view while it shows the frame (the controller's id
		// pick, by viewPixel): on the block where the view draws it, the block;
		// at the picture's centre, what the frame's centre pixel holds; in a
		// bar, nothing to ask the view for.
		const forward = CAMERA.at.map((v, a) => v - CAMERA.eye[a]);
		const long = Math.hypot(...forward);
		const f = forward.map((v) => v / long);
		const right = [-f[2] / Math.hypot(f[0], f[2]), 0, f[0] / Math.hypot(f[0], f[2])];
		const up = [
			right[1] * f[2] - right[2] * f[1],
			right[2] * f[0] - right[0] * f[2],
			right[0] * f[1] - right[1] * f[0],
		];
		const shot = {
			eye: CAMERA.eye,
			forward: f,
			right,
			up,
			tan: Math.tan((CAMERA.fovY as number) / 2),
			...fittedRect(VIEW, size),
		};
		const onBlock = screenPoint(shot, [0, 2, -14]) as [number, number];
		expect(onBlock[0]).toBeCloseTo(VIEW.width / 2, 6);
		const blockAt = viewPixel(onBlock[0], onBlock[1], VIEW, VIEW, size) as [number, number];
		expect(await view.pick(CAMERA, blockAt[0], blockAt[1])).toBe(7002);
		// Where the canvas's own pixel there would be asked for, without the fit: not the block's.
		expect(blockAt[1]).not.toBe(Math.floor(onBlock[1]));
		const centre = viewPixel(VIEW.width / 2, VIEW.height / 2, VIEW, VIEW, size);
		expect(centre).toEqual([size.width / 2, size.height / 2]);
		const atCentre = await view.pick(CAMERA, size.width / 2, size.height / 2);
		expect([7001, 7002]).toContain(atCentre);
		expect(viewPixel(VIEW.width / 2, bar / 2, VIEW, VIEW, size)).toBeNull();
		// The frame's top row is the wall's or the sky's, never the block's or the floor's.
		const top = viewPixel(VIEW.width / 2, bar + 0.5, VIEW, VIEW, size) as [number, number];
		expect(top[1]).toBe(0);
		expect([7003, -1]).toContain(await view.pick(CAMERA, top[0], top[1]));

		// The outline is in the video only when it is not hidden: shown again,
		// it moves the frame where it is; hidden, the frame is as before.
		view.setSelection(picked);
		await settle();
		const marked = await recorded();
		const moved: number[] = [];
		for (let i = 0; i < size.width * size.height; i++)
			if (Math.abs(luma(marked, i) - luma(film, i)) > 0.1) moved.push(i);
		view.setSelection(new Float32Array(0));
		await settle();
		const again = await recorded();
		const hid = `the outline moved ${moved.length} of the video's pixels by a tenth or more; hidden again, those are ${apart(again, film, moved).toFixed(4)} from the first frame, and ${apart(again, marked, moved).toFixed(4)} from the marked one`;
		expect(moved.length, hid).toBeGreaterThan(100);
		expect(apart(again, film, moved), hid).toBeLessThan(0.01);
		expect(apart(again, marked, moved), hid).toBeGreaterThan(0.1);

		// After (stopRecording): the view's own canvas the target again, at its
		// size, and its frame the outlined one it showed before.
		view.setRecordTarget(null);
		view.setQuality(viewQuality(q, 1));
		view.resize(VIEW.width, VIEW.height);
		view.setSelection(picked);
		await settle();
		const after = await shown();
		expect([after.width, after.height]).toEqual([VIEW.width, VIEW.height]);
		expect(apart(after, outlined), hid).toBeLessThan(0.002);
		expect(apart(after, outlined, outline), hid).toBeLessThan(0.01);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
		await view.gone();
	}, 240_000);

	it("reads a video's frames back as NV12 from a texture the view's size, the view showing the same", async () => {
		const { view, frame, settle, shown } = await begun();
		const { Nv12Reader } = await import("../src/extensions/placeEditor/app/viewport/videoRead.js");
		// The controller's steps (readBack): the marks hidden, a texture the
		// view's canvas's size the target, and the frames asked for read.
		view.setSelection(new Float32Array(0));
		view.setRecordTarget("view");
		const got: { y: Uint8Array; at: number }[] = [];
		const reader = new Nv12Reader(VIEW, (bytes, at) =>
			got.push({ y: bytes.slice(0, VIEW.width * VIEW.height), at }),
		);
		view.setRecordRead(reader);
		await settle();
		reader.ask(1000);
		await frame();
		const seen = await shown();
		await reader.drain();
		expect(got.map((g) => g.at)).toEqual([1000]);
		// Y against the view's canvas's luminance, pixel by pixel: the same frame, the right way up.
		let away = 0;
		let light = 0;
		const n = VIEW.width * VIEW.height;
		for (let i = 0; i < n; i++) {
			const y = (got[0].y[i] - 16) / 219;
			away += Math.abs(y - luma(seen, i));
			light += y;
		}
		const said = `NV12's Y against the view's canvas: mean luminance apart ${(away / n).toFixed(4)} of 1 (Y's mean ${(light / n).toFixed(4)})`;
		expect(light / n, said).toBeGreaterThan(0.02);
		expect(away / n, said).toBeLessThan(0.01);
		// Frames not asked for are not read.
		await frame();
		await reader.drain();
		expect(got.length).toBe(1);
		view.setRecordRead(null);
		view.setRecordTarget(null);
		reader.destroy();
		await settle();
		const after = await shown();
		expect(apart(after, seen), said).toBeLessThan(0.002);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
		await view.gone();
	}, 240_000);
});
