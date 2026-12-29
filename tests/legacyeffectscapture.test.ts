/**
 * Fire, Smoke, Sparkles and ColorGradingEffect drawn on Dawn: three parts
 * on a baseplate under a blank place's Lighting, each with one of them in
 * several tunings, and the scene with Retro, with ColorCorrection and with
 * both. Without any of them the frames are rc.9's, byte for byte: a plain
 * scene, one with a ParticleEmitter at TimeScale 0 (warmed the same each
 * time, so its random numbers show), and one with a ColorCorrectionEffect.
 * Fire and Sparkles add light, Smoke covers, each moves as time passes,
 * and Retro brightens the mid-tones. The GPU's time for each is measured
 * at 1080p and 2732 x 2048. Without an adapter the tests are skipped.
 *
 * FXPARITY_OUT names a folder for the frames and the numbers.
 * FXPARITY_SRC names another tree's src (a release candidate's,
 * extracted), for the default frames to be hashed against: only that test
 * runs then, writing `default-<FXPARITY_TAG>.txt`.
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { dawnGpu } from "./dawnGpu.js";

const OUT = process.env.FXPARITY_OUT;
const ROOT = process.env.FXPARITY_SRC ?? "../src";
const TAG = process.env.FXPARITY_TAG ?? "branch";
const OTHER_TREE = !!process.env.FXPARITY_SRC;
const FOV_Y = (70 * Math.PI) / 180;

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
const { emitterOf } = await from("extensions/placeEditor/core/effects.js");
// This tree's own: the other has none.
const { legacyEmitters } = OTHER_TREE
	? { legacyEmitters: () => [] }
	: await import("../src/extensions/placeEditor/core/legacyEffects.js");

type Camera = { eye: number[]; at: number[]; near: number; far: number; fovY: number };
// biome-ignore lint/suspicious/noExplicitAny: the other tree's types are its own.
type Any = any;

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

const hash = (rgba: Uint8Array) => createHash("sha256").update(rgba).digest("hex").slice(0, 16);

type Props = Record<string, [PropType, unknown]>;
function make(className: string, props: Props = {}, children: RbxInstance[] = []): RbxInstance {
	const inst: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		service: false,
		props: new Map(
			Object.entries(props).map(([k, [type, value]]): [string, Prop] => [k, { type, value }]),
		),
	};
	for (const c of children) c.parent = inst;
	return inst;
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Where the three parts stand, each 4 by 1 by 2 on the baseplate. */
const SPOTS = [
	[-14, 0.5, 0],
	[0, 0.5, 0],
	[14, 0.5, 0],
];

/** A part at `at` holding `child`, as the scene's effects read it. */
function holding(at: number[], child: RbxInstance): RbxInstance {
	make(
		"Part",
		{ CFrame: ["CFrame", { position: at, rotation: IDENTITY }], size: ["Vector3", [4, 1, 2]] },
		[child],
	);
	return child;
}

/** The emitters of what each spot holds, by class and properties. */
function emittersOf(items: ([string, Props] | null)[]): Any[] {
	const out: Any[] = [];
	items.forEach((item, k) => {
		if (!item) return;
		const inst = holding(SPOTS[k], make(item[0], item[1]));
		if (item[0] === "ParticleEmitter") out.push(emitterOf(inst, 9100 + k));
		else out.push(...legacyEmitters(inst, 9100 + k));
	});
	return out;
}

/** A baseplate with the three parts on it, and `emitters`. */
function partsOnBaseplate(emitters: Any[]) {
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
		row([512, 16, 512], [0, -8, 0], 9000, 0xff5b5b5b),
		...SPOTS.map((at, k) => row([4, 1, 2], at, 9001 + k, 0xff3c4a5a)),
		row([12, 12, 12], [0, 6, -30], 9010, 0xffd0d0d0),
		row([6, 6, 6], [-20, 3, -18], 9011, 0xff3060c0),
		row([6, 6, 6], [20, 3, -18], 9012, 0xffc04030),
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
		effects: { beams: [], emitters },
		images: [],
		meshes: [],
		highlights: undefined,
	};
}

/** A blank place's Lighting at `time`, with `effects` in it. */
function lightingWith(effects: RbxInstance[] = [], time = "14:30:00"): Any {
	const doc = blankPlace();
	const lighting = doc.roots.find((r: RbxInstance) => r.className === "Lighting") as RbxInstance;
	lighting.props.set("TimeOfDay", { type: "String", value: new TextEncoder().encode(time) });
	for (const e of effects) {
		e.parent = lighting;
		lighting.children.push(e);
	}
	return readLighting(doc);
}

const grading = (preset: number) =>
	make("ColorGradingEffect", { TonemapperPreset: ["Enum", preset], Enabled: ["Bool", true] });
const correction = () =>
	make("ColorCorrectionEffect", {
		Brightness: ["Float32", 0.05],
		Contrast: ["Float32", 0.2],
		Saturation: ["Float32", 0.3],
		TintColor: ["Color3", [1, 0.95, 0.9]],
		Enabled: ["Bool", true],
	});

const camera = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.5,
	far: 20000,
	fovY: FOV_Y,
});
const FRONT = camera([0, 6, 24], [0, 3.5, 0]);

/** A box of the frame, in shares of it, as a mask. */
function box(w: number, h: number, x0: number, x1: number, y0: number, y1: number): Uint8Array {
	const mask = new Uint8Array(w * h);
	for (let y = Math.round(h * y0); y < Math.round(h * y1); y++)
		mask.fill(1, y * w + Math.round(w * x0), y * w + Math.round(w * x1));
	return mask;
}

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

describe.skipIf(!found)("Fire, Smoke, Sparkles and ColorGrading on Dawn", () => {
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
		const first = partsOnBaseplate([]);
		await view.init(stand.canvas as unknown as HTMLCanvasElement, first);
		view.resize(width, height);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		const inner = view as unknown as {
			building: Set<string>;
			deferred?: Map<string, { done?: Promise<void> }>;
			nearFill?: unknown;
			nearAgain?: boolean;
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
		/** Frames of `emitters` under `lighting`, `gaps` seconds of real time apart. */
		const run = async (
			emitters: Any[],
			lighting: Any,
			pose = FRONT,
			gaps: number[] = [],
		): Promise<Uint8Array[]> => {
			view.setScene(partsOnBaseplate(emitters));
			view.setLighting(litFor(lighting, features, true, true, false));
			for (let i = 0; i < 400 && (i < 3 || inner.building.size > 0); i++) {
				await frame(pose);
				await new Promise((done) => setTimeout(done, 0));
			}
			await view.pipelinesReady();
			// Those made the first time a frame asks (Retro's composite among them).
			await Promise.all([...(inner.deferred?.values() ?? [])].map((job) => job.done));
			// And the sky's light, found a share a frame: read before, one frame has it and the next not.
			for (let i = 0; i < 90 && (inner.nearFill || inner.nearAgain); i++) await frame(pose);
			for (let i = 0; i < 6; i++) await frame(pose);
			const frames = [await read()];
			for (const gap of gaps) {
				await new Promise((done) => setTimeout(done, gap * 1000));
				await frame(pose);
				frames.push(await read());
			}
			return frames;
		};
		/** The GPU's median time a frame, scene and post, ms, the camera nudged each frame. */
		const timed = async (emitters: Any[], lighting: Any): Promise<number[]> => {
			await run(emitters, lighting);
			const nudge = camera([FRONT.eye[0] + 0.01, FRONT.eye[1], FRONT.eye[2]], FRONT.at);
			const scene: number[] = [];
			const post: number[] = [];
			for (let k = 0; k < 90; k++) {
				view.draw(k % 2 ? FRONT : nudge, false);
				await view.settled();
				await new Promise((done) => setTimeout(done, 2));
				const gpu = view.stats().gpu;
				if (k > 20 && gpu) {
					scene.push(gpu.scene);
					post.push(gpu.post);
				}
			}
			const median = (xs: number[]) =>
				xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? Number.NaN;
			return [median(scene), median(post)];
		};
		return { view, run, timed };
	}

	it("draws the frames rc.9 drew with no Fire, Smoke, Sparkles or ColorGrading", {
		timeout: 900_000,
	}, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			const still = emittersOf([
				null,
				[
					"ParticleEmitter",
					{
						TimeScale: ["Float32", 0],
						Rate: ["Float32", 40],
						Lifetime: ["NumberRange", [2, 3]],
						Speed: ["NumberRange", [2, 4]],
						SpreadAngle: ["Vector2", [40, 40]],
					},
				],
				null,
			]);
			for (const [name, emitters, lit] of [
				["plain", [], lightingWith()],
				["emitter-timescale0", still, lightingWith()],
				["colorcorrection", [], lightingWith([correction()])],
			] as const) {
				const [a] = await v.run(emitters as Any[], lit);
				lines.push(`${w}x${h} ${name}: ${hash(a)}`);
				savePng(`default-${TAG}-${w}x${h}-${name}`, a, w, h);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note(`default-${TAG}.txt`, lines);
	});

	it.skipIf(OTHER_TREE)(
		"draws Fire, Smoke and Sparkles in their tunings, adding light, covering, and moving",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			// Each spot's column above its part.
			const column = (k: number) =>
				box(w, h, 0.5 + (k - 1) * 0.234 - 0.09, 0.5 + (k - 1) * 0.234 + 0.09, 0.15, 0.62);
			const [bare] = await v.run([], lightingWith());
			savePng("bare-day", bare, w, h);
			const tunings: [string, ([string, Props] | null)[], string][] = [
				[
					"defaults",
					[
						["Fire", {}],
						["Smoke", {}],
						["Sparkles", {}],
					],
					"14:30:00",
				],
				[
					"defaults-dusk",
					[
						["Fire", {}],
						["Smoke", {}],
						["Sparkles", {}],
					],
					"19:10:00",
				],
				[
					"tuned",
					[
						[
							"Fire",
							{
								heat_xml: ["Float32", 25],
								size_xml: ["Float32", 12],
								Color: ["Color3", [0.2, 0.5, 1]],
								SecondaryColor: ["Color3", [0.6, 0.9, 1]],
							},
						],
						[
							"Smoke",
							{
								Color: ["Color3", [0.08, 0.08, 0.08]],
								opacity_xml: ["Float32", 1],
								riseVelocity_xml: ["Float32", 6],
								size_xml: ["Float32", 3],
							},
						],
						["Sparkles", { SparkleColor: ["Color3", [1, 0.8, 0.2]] }],
					],
					"14:30:00",
				],
				[
					"low-heat-small",
					[
						["Fire", { heat_xml: ["Float32", 2], size_xml: ["Float32", 2] }],
						[
							"Smoke",
							{
								opacity_xml: ["Float32", 0.15],
								riseVelocity_xml: ["Float32", 0.3],
								size_xml: ["Float32", 0.5],
							},
						],
						["Sparkles", { SparkleColor: ["Color3", [0.2, 1, 0.4]] }],
					],
					"14:30:00",
				],
				[
					"downward",
					[
						["Fire", { heat_xml: ["Float32", -12] }],
						["Smoke", { riseVelocity_xml: ["Float32", -4] }],
						null,
					],
					"14:30:00",
				],
			];
			for (const [name, items, time] of tunings) {
				const lit = lightingWith([], time);
				const [base] = time === "14:30:00" ? [bare] : await v.run([], lit);
				const [a, b] = await v.run(emittersOf(items), lit, FRONT, [0.35]);
				savePng(`fx-${name}`, a, w, h);
				savePng(`fx-${name}-later`, b, w, h);
				const parts = [0, 1, 2].map((k) => {
					const m = column(k);
					return `${["fire", "smoke", "sparkles"][k]} lum ${luminance(base, m).toFixed(3)} -> ${luminance(a, m).toFixed(3)}, changed ${changed(base, a, m).toFixed(3)}, moving ${changed(a, b, m).toFixed(3)}`;
				});
				lines.push(`${name}: ${parts.join("; ")}`);
				if (name === "defaults") {
					// Fire and Sparkles add light; Smoke covers; each moves.
					expect(luminance(a, column(0))).toBeGreaterThan(luminance(base, column(0)) + 0.01);
					expect(changed(base, a, column(1))).toBeGreaterThan(0.02);
					expect(luminance(a, column(2))).toBeGreaterThan(luminance(base, column(2)));
					for (const k of [0, 1, 2])
						expect(changed(a, b, column(k)), String(k)).toBeGreaterThan(0.002);
				}
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("fx.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)(
		"grades the frame Retro: mid-tones brighter, ColorCorrection after it; Default as none",
		{ timeout: 900_000 },
		async () => {
			const lines: string[] = [];
			const [w, h] = [1280, 720];
			const v = await viewOf(w, h);
			const whole = box(w, h, 0, 1, 0, 1);
			const fx = emittersOf([
				["Fire", { TimeScale: ["Float32", 0] }],
				["Smoke", { TimeScale: ["Float32", 0] }],
				["Sparkles", { TimeScale: ["Float32", 0] }],
			]);
			const frames: Record<string, Uint8Array> = {};
			for (const [name, effects] of [
				["none", []],
				["default", [grading(0)]],
				["retro", [grading(1)]],
				["colorcorrection", [correction()]],
				["retro-colorcorrection", [grading(1), correction()]],
			] as const) {
				const [a] = await v.run(fx, lightingWith([...effects]));
				frames[name] = a;
				savePng(`grade-${name}`, a, w, h);
				lines.push(`${name}: ${hash(a)} luminance ${luminance(a, whole).toFixed(4)}`);
				expect(v.view.gpuErrors(), name).toEqual([]);
			}
			// Default changes nothing: the place alone, the particles' resolution being the clock's to choose.
			const [none] = await v.run([], lightingWith());
			const [plain] = await v.run([], lightingWith([grading(0)]));
			expect(hash(plain)).toBe(hash(none));
			// By 0.015 over the frame since its white was fitted to Studio's (rc.12).
			expect(luminance(frames.retro, whole)).toBeGreaterThan(luminance(frames.none, whole) + 0.01);
			expect(changed(frames.retro, frames["retro-colorcorrection"], whole)).toBeGreaterThan(0.1);
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
			note("grade.txt", lines);
		},
	);

	it.skipIf(OTHER_TREE)("costs, at 1080p and 2732 x 2048", { timeout: 900_000 }, async () => {
		const lines: string[] = [];
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		]) {
			const v = await viewOf(w, h);
			const all = emittersOf([
				["Fire", {}],
				["Smoke", {}],
				["Sparkles", {}],
			]);
			const one = (k: number, item: [string, Props]) =>
				emittersOf([0, 1, 2].map((i) => (i === k ? item : null)));
			const cases: [string, Any[], Any][] = [
				["none", [], lightingWith()],
				["fire", one(0, ["Fire", {}]), lightingWith()],
				["smoke", one(1, ["Smoke", {}]), lightingWith()],
				["sparkles", one(2, ["Sparkles", {}]), lightingWith()],
				["all three", all, lightingWith()],
				["big fire (Size 30)", one(0, ["Fire", { size_xml: ["Float32", 30] }]), lightingWith()],
				["colorcorrection", [], lightingWith([correction()])],
				["retro", [], lightingWith([grading(1)])],
			];
			for (const [name, emitters, lit] of cases) {
				const [scene, post] = await v.timed(emitters, lit);
				lines.push(`${w}x${h} ${name}: scene ${scene.toFixed(3)} ms, post ${post.toFixed(3)} ms`);
			}
			expect(v.view.gpuErrors()).toEqual([]);
			v.view.destroy();
			await v.view.gone();
		}
		note("costs.txt", lines);
	});
});
