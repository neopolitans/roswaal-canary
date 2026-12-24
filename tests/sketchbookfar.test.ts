/**
 * SketchbookEffect on what is far off, in the view on Dawn (webgpu.ts,
 * sketchbook.ts): towers from five hundred studs away to two and a half
 * thousand, in an Atmosphere's haze and with a depth of field, seen from an
 * eye far from the place's origin that moves slowly, on one frame in three,
 * and then stops and is held. What is far must be drawn as the page in
 * every frame, moving and held: no frame of it plain between two that are
 * sketched. Each frame's page is set beside the same frame drawn without
 * it, by luminance. Without an adapter the tests are skipped.
 *
 * It was written to find far parts said to flicker in and out of the page
 * (19 Dec 2026), and did not: here they are steady. So it guards what it
 * found, and has switches to look further with.
 *
 * SKETCHBOOK_CAPTURES names a folder to write frames and what was measured into.
 * SKETCHBOOK_EVERY: the eye moves on one frame in this many (3 without).
 * SKETCHBOOK_AA: the view's antialiasing (off without); SKETCHBOOK_LOWERS:
 * drawn at 0.7 of the size while moving, and brought up.
 * SKETCHBOOK_PLACE, SKETCHBOOK_CAMERA, SKETCHBOOK_STEP: a place of one's
 * own drawn the same way, and where a frame of it is plain said (needs
 * SKETCHBOOK_CAPTURES).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	hazePerStud,
	type LightingParams,
	readLighting,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const WIDTH = 960;
const HEIGHT = 640;
const FOV_Y = (70 * Math.PI) / 180;
const CAPTURES = process.env.SKETCHBOOK_CAPTURES;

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
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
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

/** A frame as a PNG, where SKETCHBOOK_CAPTURES names a folder. */
function savePng(name: string, rgba: Uint8Array): void {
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
	head.writeUInt32BE(WIDTH, 0);
	head.writeUInt32BE(HEIGHT, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
	for (let y = 0; y < HEIGHT; y++)
		raw.set(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), y * (WIDTH * 4 + 1) + 1);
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

/** Far from the place's origin, as a large place's far end is. */
const MIDDLE = [2500, 0, -1800];
const cameraAt = (along: number): Camera => ({
	eye: [MIDDLE[0] + along, 34, MIDDLE[2]],
	at: [MIDDLE[0] + along, 30, MIDDLE[2] - 100],
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});

type Box = { size: number[]; at: number[] };
/** The towers, each with a slab across it and a mast: from three hundred studs off to nine hundred. */
const TOWERS: Box[] = [];
for (let k = 0; k < 9; k++) {
	const away = 500 + k * 260;
	const x = MIDDLE[0] + (k - 4) * 0.16 * away;
	const z = MIDDLE[2] - away;
	const tall = (90 + (k % 3) * 40) * (away / 500);
	const wide = 0.06 * away;
	TOWERS.push(
		{ size: [wide, tall, wide], at: [x, tall / 2, z] },
		{ size: [wide * 1.5, wide * 0.2, wide * 1.5], at: [x, tall * 0.7, z] },
		{ size: [wide * 0.1, tall * 0.4, wide * 0.1], at: [x, tall * 1.2, z] },
	);
}
/** A block near the eye: what is drawn whatever happens far off. */
const NEAR: Box = { size: [8, 10, 8], at: [MIDDLE[0] - 14, 5, MIDDLE[2] - 30] };

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** The rectangle a box's corners project into, from the eye at rest. */
function onScreen(box: Box, from = cameraAt(0)): Rect {
	const vp = multiply(
		perspective(FOV_Y, WIDTH / HEIGHT, from.near, from.far, true, true),
		lookAt(from.eye, from.at),
	);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const p = [sx, sy, sz].map((s, a) => box.at[a] + (s * box.size[a]) / 2);
				const clip = [0, 1, 3].map(
					(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
				);
				xs.push((clip[0] / clip[2] / 2 + 0.5) * WIDTH);
				ys.push((0.5 - clip[1] / clip[2] / 2) * HEIGHT);
			}
	return {
		x0: Math.max(0, Math.floor(Math.min(...xs))),
		x1: Math.min(WIDTH, Math.ceil(Math.max(...xs))),
		y0: Math.max(0, Math.floor(Math.min(...ys))),
		y1: Math.min(HEIGHT, Math.ceil(Math.max(...ys))),
	};
}

const luma = (p: Uint8Array, i: number) =>
	(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;

/** The mean move in luminance between two frames over a rectangle, from 0 to 1. */
function apart(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			sum += Math.abs(luma(a, (y * WIDTH + x) * 4) - luma(b, (y * WIDTH + x) * 4));
			n++;
		}
	return sum / Math.max(1, n);
}

/** The towers, the near block and a floor under them all, lit as the example is, in haze and with a depth of field. */
function place(): { scene: PlaceScene; lighting: LightingParams } {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const plastic = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
	const floor: Box = { size: [9000, 4, 9000], at: [MIDDLE[0], -2, MIDDLE[2] - 2000] };
	// A colour's bytes are red, green, blue and alpha from the least.
	const blocks: [Box, number][] = [
		[floor, 0xff708870],
		[NEAR, 0xff2040c0],
		...TOWERS.map((t, k): [Box, number] => [t, [0xff8090a0, 0xff505868, 0xff303038][k % 3]]),
	];
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach(([box, colour], k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = colour >>> 0;
		words[13] = 7001 + k;
		words[14] = plastic;
		part.set([box.size[0], 0, 0, 0, box.size[1], 0, 0, 0, box.size[2]], 0);
		part.set(box.at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	const lighting = readLighting(doc);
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
		lighting: {
			...lighting,
			hazeDensity: hazePerStud(0.33),
			hazeColour: [0.62, 0.7, 0.8],
			post: {
				...lighting.post,
				depthOfField: { far: 0.4, near: 0, focus: 60, radius: 120 },
			},
		},
	};
}

/** A SketchbookEffect as a place's own reads at its defaults. */
const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	distanceFade: 0,
	selection: "None",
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

type Inner = { building: Set<string>; sketch: unknown; samples: number };

describe.skipIf(!found)("SketchbookEffect on what is far off, on Dawn", () => {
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
	 * The eye moved slowly along and then held, with a lighting: each frame
	 * read back. `step` is how far it moves a frame, in studs.
	 */
	async function run(
		lighting: LightingParams,
		step: number,
		moving: number,
		holding: number,
		scene = place().scene,
		camera = cameraAt,
		/** The eye moves on one frame in this many, as an editor's does that draws faster than its pointer reports. */
		every = 1,
	) {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		const mode = (process.env.SKETCHBOOK_AA ?? "off") as "off" | "msaa4" | "taa" | "fxaa" | "smaa";
		const lowers = !!process.env.SKETCHBOOK_LOWERS;
		const view: WebGpuView = new WebGpuView(mode);
		const stand = standInCanvas();
		await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
		view.resize(WIDTH, HEIGHT);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setScene(scene);
		const inner = view as unknown as Inner & { paintClock: () => number };
		// Frames a 60th of a second apart, whatever Dawn takes: a line kept is weighed by the time.
		let clock = 0;
		inner.paintClock = () => {
			clock += 1000 / Number(process.env.SKETCHBOOK_RATE ?? 60);
			return clock;
		};
		const frame = async (from: Camera, still = false) => {
			view.draw(from, still);
			await view.settled();
		};
		view.setLighting(litFor(lighting, features, true, true));
		for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame(camera(0));
		await view.pipelinesReady();
		for (let i = 0; i < 60; i++) await frame(camera(0));
		// A page with slots is asked for by a frame, and built away from it.
		await view.pipelinesReady();
		for (let i = 0; i < 4; i++) await frame(camera(0));
		const frames: Uint8Array[] = [];
		const drawn: boolean[] = [];
		if (lowers) {
			view.setUpscale({ width: WIDTH, height: HEIGHT }, "still", false);
			for (let i = 0; i < 60 && !view.upscaleReady(); i++) await frame(camera(0));
		}
		for (let k = 0; k < moving + holding; k++) {
			if (lowers && k === 0) view.resize(Math.round(WIDTH * 0.7), Math.round(HEIGHT * 0.7), true);
			if (lowers && k === moving + 1) view.resize(WIDTH, HEIGHT, true);
			// Held: the camera where it stopped, and the view told it is at rest, as the editor tells it.
			await frame(camera(Math.floor(Math.min(k + 1, moving) / every) * every * step), k > moving);
			const shown = stand.current();
			if (!shown) throw new Error("nothing drawn");
			frames.push(await pixels(shown));
			drawn.push(inner.sketch !== null);
		}
		const refused = view.gpuErrors();
		view.destroy();
		await view.gone();
		return { frames, drawn, refused };
	}

	it("draws what is far off as the page in every frame, the eye moving slowly and then held", async () => {
		const { lighting } = place();
		const [moving, holding] = [40, 30];
		const every = Number(process.env.SKETCHBOOK_EVERY ?? 3);
		const plain = await run(lighting, 0.07, moving, holding, undefined, undefined, every);
		const page = await run(
			{ ...lighting, post: { ...lighting.post, sketchbook: EFFECT } },
			0.07,
			moving,
			holding,
			undefined,
			undefined,
			every,
		);
		expect(page.refused).toEqual([]);
		// The towers, from the nearest to the furthest, and the near block.
		const far = TOWERS.filter((_, k) => k % 3 === 0).map((t) => onScreen(t));
		const near = onScreen(NEAR);
		const lines: string[] = [];
		// How far each frame's page is from the frame without it, over each
		// tower: what the page has made of it. Plain, it is nothing.
		const made = page.frames.map((f, k) => far.map((r) => apart(f, plain.frames[k], r)));
		const madeNear = page.frames.map((f, k) => apart(f, plain.frames[k], near));
		made.forEach((row, k) => {
			lines.push(
				`frame ${String(k).padStart(2)} ${k < moving ? "moving" : "held  "} drawn ${page.drawn[k]}: near ${madeNear[k].toFixed(3)}; towers ${row.map((v) => v.toFixed(3)).join(" ")}`,
			);
		});
		if (CAPTURES) {
			mkdirSync(CAPTURES, { recursive: true });
			writeFileSync(path.join(CAPTURES, "far.txt"), lines.join("\n"));
			for (const k of [
				0,
				1,
				2,
				3,
				moving - 1,
				moving,
				moving + 1,
				moving + 2,
				moving + holding - 1,
			]) {
				savePng(`far-page-${String(k).padStart(2, "0")}`, page.frames[k]);
				savePng(`far-plain-${String(k).padStart(2, "0")}`, plain.frames[k]);
			}
		}
		for (let t = 0; t < far.length; t++) {
			const series = made.map((row) => row[t]);
			const most = Math.max(...series);
			const least = Math.min(...series);
			expect(least, lines.join("\n")).toBeGreaterThan(most * 0.5);
		}
	}, 600_000);

	/**
	 * The eye nudged two thousandths of a pixel a frame, as a hand resting on
	 * a mouse moves it: towers from 760 studs off to 1540, one of them tagged
	 * to be left alone. Written for the same report as the test above.
	 *
	 * No tower goes in or out of the page: as much of each is the page's in
	 * every frame, and the tagged one is the frame's own in every frame, byte
	 * for byte. What tells the page from the frame at a pixel is the part's
	 * own slot, drawn at the place's own depths (webgpu.ts's vsMask, invariant
	 * as the place's is), and every measure of distance or of an edge in the
	 * page is a ramp.
	 *
	 * What does change is a line's own pixels. A line is found from the depth,
	 * one sample a pixel, so where a silhouette crosses a pixel's middle the
	 * line steps a pixel with it, though the picture under it hardly changes
	 * in the haze: a pixel inked in one frame and bare in the next, a handful
	 * of a tower's eight hundred over the run. Counted here where the frame
	 * itself did not change within a line's reach, and held to that handful.
	 */
	it("takes no far tower in or out of the page while the eye is nudged", async () => {
		const { scene, lighting } = place();
		// The third tower's own block, by its id: see place().
		const alone = 6;
		const tagged = { ...scene, sketchIgnore: [7003 + alone] };
		const [step, frames] = [0.004, 24];
		const plain = await run(lighting, step, frames, 0, tagged);
		const page = await run(
			{ ...lighting, post: { ...lighting.post, sketchbook: EFFECT } },
			step,
			frames,
			0,
			tagged,
		);
		expect(page.refused).toEqual([]);
		expect(page.drawn.every(Boolean)).toBe(true);
		const lines: string[] = [];
		for (const k of [3, 9, 12]) {
			const r = onScreen(TOWERS[k]);
			const away = Math.round(MIDDLE[2] - TOWERS[k].at[2]);
			let [flips, most, n] = [0, 0, 0];
			// The pixels the page has made something of, frame by frame.
			const styled = page.frames.map(() => 0);
			for (let y = r.y0; y < r.y1; y++)
				for (let x = r.x0; x < r.x1; x++) {
					const i = (y * WIDTH + x) * 4;
					// How far the page is from the frame here, frame by frame.
					const made = page.frames.map((f, t) => Math.abs(luma(f, i) - luma(plain.frames[t], i)));
					made.forEach((v, t) => {
						if (v > 0.1) styled[t]++;
					});
					for (let t = 1; t < frames; t++) {
						most = Math.max(most, Math.abs(luma(page.frames[t], i) - luma(page.frames[t - 1], i)));
						if (Math.max(made[t], made[t - 1]) <= 0.1 || Math.min(made[t], made[t - 1]) >= 0.02)
							continue;
						// The frame's own doing where the frame itself changed within a line's reach.
						let own = true;
						for (let dy = -4; dy <= 4 && own; dy++)
							for (let dx = -4; dx <= 4 && own; dx++) {
								const j = ((y + dy) * WIDTH + x + dx) * 4;
								if (j < 0 || j >= plain.frames[t].length) continue;
								if (Math.abs(luma(plain.frames[t], j) - luma(plain.frames[t - 1], j)) > 0.004)
									own = false;
							}
						if (own) flips++;
					}
					n++;
				}
			const [least, greatest] = [Math.min(...styled), Math.max(...styled)];
			lines.push(
				`the tower ${away} studs off, ${n} pixels: ${least} to ${greatest} of them the page's in a frame; ${flips} pixels the page's in one frame and the frame's in the next, over ${frames} frames; a pixel's most from a frame to the next ${most.toFixed(3)} of the range`,
			);
			expect(least, lines.join("\n")).toBeGreaterThan(200);
			expect(least, lines.join("\n")).toBeGreaterThan(greatest * 0.97);
			expect(flips, lines.join("\n")).toBeLessThan(least * 0.02);
		}
		// The tagged tower's middle, under the slab across it: the frame's own
		// in every frame, and the tower before it the page's.
		const middle = (box: Rect) => ({
			x0: box.x0 + Math.ceil((box.x1 - box.x0) * 0.3),
			x1: box.x1 - Math.ceil((box.x1 - box.x0) * 0.3),
			y0: box.y0 + Math.ceil((box.y1 - box.y0) * 0.45),
			y1: box.y1 - Math.ceil((box.y1 - box.y0) * 0.1),
		});
		const [left, painted] = [middle(onScreen(TOWERS[alone])), middle(onScreen(TOWERS[3]))];
		const from = (r: Rect) => page.frames.map((f, t) => apart(f, plain.frames[t], r));
		lines.push(
			`the tagged tower's middle, x ${left.x0}-${left.x1}, y ${left.y0}-${left.y1}: at the most ${Math.max(...from(left)).toFixed(4)} of the range from the frame in a frame; the tower before it at the least ${Math.min(...from(painted)).toFixed(4)}`,
		);
		if (CAPTURES) {
			mkdirSync(CAPTURES, { recursive: true });
			writeFileSync(path.join(CAPTURES, "nudged.txt"), lines.join("\n"));
			savePng("nudged-page-00", page.frames[0]);
		}
		expect((left.x1 - left.x0) * (left.y1 - left.y0), lines.join("\n")).toBeGreaterThan(20);
		expect(Math.max(...from(left)), lines.join("\n")).toBeLessThan(0.01);
		expect(Math.min(...from(painted)), lines.join("\n")).toBeGreaterThan(0.03);
	}, 600_000);

	// A place of one's own, not in the repository: SKETCHBOOK_PLACE its file,
	// SKETCHBOOK_CAMERA six numbers, the eye then what it looks at. Each
	// frame's page beside the frame without it, over a grid of cells: a cell
	// the page has made something of in most frames and nothing in one is said.
	const OWN = process.env.SKETCHBOOK_PLACE;
	it.skipIf(!OWN || !CAPTURES)(
		"says where a place of one's own is plain in a frame",
		async () => {
			const doc = readRbx(new Uint8Array(readFileSync(OWN as string)));
			const { order } = outlinePlace(doc);
			const index = new Map(order.map((inst, i) => [inst, i]));
			const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
			const scene = buildPlaceScene(workspace, (i) => index.get(i));
			const lighting = readLighting(doc);
			const n = (process.env.SKETCHBOOK_CAMERA ?? "").split(",").map(Number);
			const step = Number(process.env.SKETCHBOOK_STEP ?? 0.07);
			const side = [n[5] - n[2], 0, -(n[3] - n[0])];
			const length = Math.hypot(...side) || 1;
			const from = (along: number): Camera => ({
				eye: [n[0] + (side[0] / length) * along, n[1], n[2] + (side[2] / length) * along],
				at: [n[3] + (side[0] / length) * along, n[4], n[5] + (side[2] / length) * along],
				near: 0.5,
				far: 20000,
				fovY: FOV_Y,
			});
			const [moving, holding] = [40, 30];
			const every = Number(process.env.SKETCHBOOK_EVERY ?? 1);
			const plain = await run(lighting, step, moving, holding, scene, from, every);
			const page = await run(
				{ ...lighting, post: { ...lighting.post, sketchbook: EFFECT } },
				step,
				moving,
				holding,
				scene,
				from,
				every,
			);
			const [across, down] = [24, 16];
			const cells: Rect[] = [];
			for (let j = 0; j < down; j++)
				for (let i = 0; i < across; i++)
					cells.push({
						x0: (i * WIDTH) / across,
						x1: ((i + 1) * WIDTH) / across,
						y0: (j * HEIGHT) / down,
						y1: ((j + 1) * HEIGHT) / down,
					});
			const made = page.frames.map((f, k) => cells.map((r) => apart(f, plain.frames[k], r)));
			const lines: string[] = [
				`post: ${JSON.stringify(Object.keys(lighting.post))}`,
				`refused: ${page.refused.join("; ")}`,
			];
			const least = [1e9, 1e9, 1e9];
			const most = [-1e9, -1e9, -1e9];
			for (const { data, count } of Object.values(scene.kinds))
				for (let i = 0; i < count; i++)
					for (let a = 0; a < 3; a++) {
						least[a] = Math.min(least[a], data[i * SCENE_STRIDE + 9 + a]);
						most[a] = Math.max(most[a], data[i * SCENE_STRIDE + 9 + a]);
					}
			lines.push(`parts' middles from ${least.map(Math.round)} to ${most.map(Math.round)}`);
			const flips = made.map(() => 0);
			cells.forEach((_, c) => {
				const series = made.map((row) => row[c]);
				const middle = [...series].sort((a, b) => a - b)[series.length >> 1];
				series.forEach((v, k) => {
					if (middle > 0.03 && v < middle * 0.4) flips[k]++;
				});
			});
			const between = page.frames.map((f, k) =>
				k === 0 ? 0 : apart(f, page.frames[k - 1], { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT }),
			);
			const betweenPlain = plain.frames.map((f, k) =>
				k === 0 ? 0 : apart(f, plain.frames[k - 1], { x0: 0, x1: WIDTH, y0: 0, y1: HEIGHT }),
			);
			flips.forEach((v, k) => {
				lines.push(
					`frame ${String(k).padStart(2)} ${k < moving ? "moving" : "held  "} drawn ${page.drawn[k]}: ${v} cells plain; from the frame before ${between[k].toFixed(4)} (without the page ${betweenPlain[k].toFixed(4)})`,
				);
			});
			mkdirSync(CAPTURES as string, { recursive: true });
			writeFileSync(path.join(CAPTURES as string, "own.txt"), lines.join("\n"));
			page.frames.forEach((f, k) => {
				if (k < 12 || (k >= moving - 2 && k < moving + 6))
					savePng(`own-page-${String(k).padStart(2, "0")}`, f);
			});
			savePng("own-plain-00", plain.frames[0]);
		},
		1_200_000,
	);
});
