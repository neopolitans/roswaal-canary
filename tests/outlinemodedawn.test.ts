/**
 * Outline Mode drawn by the WebGPU view on Dawn (see webgpushaders.test.ts
 * for the stand-ins): a cube turned 30 degrees about Z, picked, behind a
 * pillar that hides its top corner. Each mode lines it; with Hidden edges
 * on the line shows over the pillar, and off the pillar hides it. Outline
 * Silhouette keeps to the cube's own outline, outside it; Axis-Aligned
 * Bounds Box turns with the cube; World Aligned Bounds Box is square to the
 * world, reaching corners the cube does not. Said by colour, against the
 * frame with nothing picked. And a handle and a line, in their own colours
 * whatever the light, each fainter behind the pillar, with the edge chosen.
 * Skipped without a GPU adapter.
 *
 * OUTLINE_CAPTURES names a folder to write each frame into as a PNG.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { types } from "node:util";
import { crc32, deflateSync } from "node:zlib";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { boxAround } from "../src/extensions/placeEditor/app/viewport/box.js";
import { Lines } from "../src/extensions/placeEditor/app/viewport/gizmos.js";
import { HandleBuilder } from "../src/extensions/placeEditor/app/viewport/handles.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type Camera,
	DEFAULT_RENDER,
	tintedOutline,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { gizmoPalette, STANDARD_GIZMOS } from "../src/extensions/placeEditor/gizmoColours.js";
import { dawnGpu } from "./dawnGpu.js";

const WIDTH = 480;
const HEIGHT = 320;
const CAPTURES = process.env.OUTLINE_CAPTURES;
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
	let usage: GPUTextureUsageFlags = GPUTextureUsage.RENDER_ATTACHMENT;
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
			if (types.isProxy(desc.device)) throw new TypeError("not a GPUDevice");
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? GPUTextureUsage.RENDER_ATTACHMENT;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			if (!texture || texture.width !== canvas.width || texture.height !== canvas.height) {
				texture?.destroy();
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | GPUTextureUsage.COPY_SRC,
				});
			}
			return texture;
		},
	};
	return { canvas, current: () => (device && texture ? { device, texture, format } : null) };
}

/** The frame as red, green, blue, alpha, rows packed. */
async function pixels(device: GPUDevice, texture: GPUTexture, format: string): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({
		size: row * texture.height,
		usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
	});
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(GPUMapMode.READ);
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

/** A frame as a PNG, where OUTLINE_CAPTURES names a folder. */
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
	for (let y = 0; y < HEIGHT; y++) {
		const line = Buffer.from(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4));
		for (let x = 0; x < WIDTH; x++) line[x * 4 + 3] = 255;
		raw.set(line, y * (WIDTH * 4 + 1) + 1);
	}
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

function inst(
	className: string,
	props: Record<string, [PropType, unknown]>,
	children: RbxInstance[] = [],
): RbxInstance {
	const made: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		props: new Map<string, Prop>(
			Object.entries(props).map(([k, [type, value]]) => [k, { type, value }]),
		),
		service: false,
	};
	for (const child of children) child.parent = made;
	return made;
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** 30 degrees about Z, row-major. */
const ROLLED = [
	Math.cos(Math.PI / 6),
	-Math.sin(Math.PI / 6),
	0,
	Math.sin(Math.PI / 6),
	Math.cos(Math.PI / 6),
	0,
	0,
	0,
	1,
];
const part = (at: number[], size: number[], rgb: number[], rotation = IDENTITY) =>
	inst("Part", {
		CFrame: ["CFrame", { position: at, rotation }],
		size: ["Vector3", size],
		Color3uint8: ["Color3uint8", rgb],
	});

const FOV = Math.PI / 3;
const camera: Camera = { eye: [0, 5, 30], at: [0, 5, 0], near: 0.5, far: 2000, fovY: FOV };

/** Where a point is on the screen, from `camera`, which looks down -Z. */
function onScreen(p: readonly number[]): [number, number] {
	const depth = camera.eye[2] - p[2];
	const t = Math.tan(FOV / 2) * depth;
	const x = (p[0] - camera.eye[0]) / (t * (WIDTH / HEIGHT));
	const y = (p[1] - camera.eye[1]) / t;
	return [Math.round(((x + 1) / 2) * WIDTH), Math.round(((1 - y) / 2) * HEIGHT)];
}

const CUBE = { at: [0, 5, 0], size: 6 };
/** A floor; the cube, rolled 30 degrees; a pillar in front of its top corner. */
function place(cube: boolean, pillar: boolean): { scene: PlaceScene; cubeId: number } {
	const parts = [
		part([0, -1, 0], [200, 2, 200], [90, 110, 90]),
		...(cube ? [part(CUBE.at, [CUBE.size, CUBE.size, CUBE.size], [150, 150, 150], ROLLED)] : []),
		...(pillar ? [part([0, 5, 12], [2.4, 14, 1], [150, 90, 60])] : []),
	];
	const workspace = inst("Workspace", {}, parts);
	const order = new Map<RbxInstance, number>([[workspace, 0]]);
	parts.forEach((p, i) => order.set(p, i + 1));
	return { scene: buildPlaceScene(workspace, (i) => order.get(i)), cubeId: 2 };
}

/** A part's row in the scene, by id. */
function rowOf(scene: PlaceScene, id: number): Float32Array {
	for (const k of SCENE_KINDS) {
		const { data, count } = scene.kinds[k];
		const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
		for (let i = 0; i < count; i++)
			if (words[i * SCENE_STRIDE + 13] === id)
				return data.slice(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE);
	}
	throw new Error(`no row ${id}`);
}

/** How far apart two frames' colours are at a pixel, 0 to 3. */
const apart = (a: Uint8Array, b: Uint8Array, p: number) =>
	(Math.abs(a[p * 4] - b[p * 4]) +
		Math.abs(a[p * 4 + 1] - b[p * 4 + 1]) +
		Math.abs(a[p * 4 + 2] - b[p * 4 + 2])) /
	255;

/** The pixels where two frames differ by `by` or more. */
function differ(a: Uint8Array, b: Uint8Array, by: number): Set<number> {
	const out = new Set<number>();
	for (let p = 0; p < WIDTH * HEIGHT; p++) if (apart(a, b, p) >= by) out.add(p);
	return out;
}

/** Those of `set` whose every pixel within `r` is in it too. */
function eroded(set: ReadonlySet<number>, r: number): Set<number> {
	const out = new Set<number>();
	for (const p of set) {
		const x = p % WIDTH;
		const y = Math.floor(p / WIDTH);
		let inside = true;
		for (let dy = -r; dy <= r && inside; dy++)
			for (let dx = -r; dx <= r && inside; dx++)
				if (!set.has((y + dy) * WIDTH + x + dx)) inside = false;
		if (inside) out.add(p);
	}
	return out;
}

const within = (set: ReadonlySet<number>, of: ReadonlySet<number>) => {
	let n = 0;
	for (const p of set) if (of.has(p)) n++;
	return n;
};

/** The pixels in a square `r` round a point. */
function near(p: readonly number[], r: number): Set<number> {
	const [x, y] = onScreen(p);
	const out = new Set<number>();
	for (let dy = -r; dy <= r; dy++)
		for (let dx = -r; dx <= r; dx++) out.add((y + dy) * WIDTH + x + dx);
	return out;
}

/** The cube's front face's corners, the nearest of it to the camera, which looks along its axis. */
function cubeFace(): number[][] {
	const half = CUBE.size / 2;
	return [
		[1, 1],
		[-1, 1],
		[-1, -1],
		[1, -1],
	].map(([x, y]) => [
		CUBE.at[0] + (ROLLED[0] * x + ROLLED[1] * y) * half,
		CUBE.at[1] + (ROLLED[3] * x + ROLLED[4] * y) * half,
		CUBE.at[2] + half,
	]);
}

/** Of `set`, the pixels inside the convex shape these corners, in order, make on the screen. */
function inside(set: ReadonlySet<number>, corners: readonly number[][]): Set<number> {
	const at = corners.map(onScreen);
	const out = new Set<number>();
	for (const p of set) {
		const x = p % WIDTH;
		const y = Math.floor(p / WIDTH);
		const sides = at.map(([ax, ay], i) => {
			const [bx, by] = at[(i + 1) % at.length];
			return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
		});
		if (sides.every((s) => s >= 0) || sides.every((s) => s <= 0)) out.add(p);
	}
	return out;
}

type Mode = "silhouette" | "axis" | "world";

describe.skipIf(!found)("Outline Mode on Dawn", () => {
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

	for (const level of [5, 21])
		it(`lines the picked cube in each mode, through the pillar or hidden by it, at Level ${level}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const view = new WebGpuView("off");
			const { canvas, current } = standInCanvas();
			const full = place(true, true);
			await view.init(canvas as unknown as HTMLCanvasElement, full.scene);
			view.resize(WIDTH, HEIGHT);
			const q = qualityLevel(level);
			const features = onThisDevice(q.features);
			view.setQuality(viewQuality(q, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(readLighting(blankPlace()), features));
			const building = (view as unknown as { building: Set<string> }).building;
			const shown = async () => {
				// Pipelines built, then frames enough for the place's lighting to
				// settle, so each frame is the same whichever was drawn before it.
				for (let i = 0; i < 4 || (building.size > 0 && i < 300); i++) {
					view.draw(camera);
					await view.settled();
					if (i >= 4) await new Promise((r) => setTimeout(r, 25));
				}
				for (let i = 0; i < 60; i++) {
					view.draw(camera);
					await view.settled();
				}
				view.draw(camera);
				await view.settled();
				const drawn = current();
				if (!drawn) throw new Error("nothing drawn");
				return pixels(drawn.device, drawn.texture, drawn.format);
			};
			const scene = (s: PlaceScene) => view.setScene(s);
			// Where the pillar and the cube are: each frame against the one without it.
			view.setOutline(3.5, false);
			view.setSelection(new Float32Array(0));
			scene(place(true, false).scene);
			const noPillar = await shown();
			scene(place(false, true).scene);
			const noCube = await shown();
			scene(full.scene);
			const bare = await shown();
			savePng(`level${level}-bare`, bare);
			// The pillar's own pixels, past the line's width from its edge, and
			// the cube's where it shows: each where the frame without it differs,
			// and inside its shape on the screen (the light each casts on the
			// other differs too).
			const pillar = eroded(
				inside(differ(bare, noPillar, 0.1), [
					[-1.2, 12, 12.5],
					[1.2, 12, 12.5],
					[1.2, -2, 12.5],
					[-1.2, -2, 12.5],
				]),
				6,
			);
			const cube = eroded(inside(differ(bare, noCube, 0.1), cubeFace()), 2);
			// Not the pillar in front of it, nor the line's width beside it.
			const [left] = onScreen([-1.2, 5, 12.5]);
			const [right] = onScreen([1.2, 5, 12.5]);
			for (const p of cube) if (p % WIDTH >= left - 6 && p % WIDTH <= right + 6) cube.delete(p);
			expect(pillar.size).toBeGreaterThan(200);
			expect(cube.size).toBeGreaterThan(300);

			const row = rowOf(full.scene, full.cubeId);
			const silhouettes = "setSilhouette" in view;
			const lined = async (mode: Mode, through: boolean) => {
				view.setOutline(3.5, !through);
				if (silhouettes)
					(view as { setSilhouette(s: unknown): void }).setSilhouette(
						mode === "silhouette"
							? {
									picked: new Set([full.cubeId]),
									hover: new Set<number>(),
									bounds: row.slice(0, 12),
									colour: STANDARD_GIZMOS.selection,
									alpha: [1, 105 / 255],
								}
							: null,
					);
				const box = mode === "world" ? boxAround([row]) : row;
				view.setSelection(mode === "silhouette" ? new Float32Array(0) : tintedOutline(box, 255));
				const frame = await shown();
				savePng(`level${level}-${mode}-${through ? "through" : "hidden"}`, frame);
				return differ(frame, bare, 0.3);
			};

			// The world box's top left corner, which the cube does not reach, and the cube's own left corner.
			const half = CUBE.size / 2;
			const r = Math.hypot(half, half);
			const reach = r * Math.cos((15 * Math.PI) / 180);
			const worldCorner = near([-reach, 5 + reach, half], 3);
			const turnedLeft = near([-reach, 5 + r * Math.sin((15 * Math.PI) / 180), half], 3);

			const said: string[] = [];
			const modes: Mode[] = silhouettes ? ["silhouette", "axis", "world"] : ["axis", "world"];
			for (const mode of modes)
				for (const through of [true, false]) {
					const line = await lined(mode, through);
					const overPillar = within(line, pillar);
					const inCube = within(line, cube);
					said.push(
						`${mode} ${through ? "through" : "hidden"}: ${line.size} pixels lined, ${overPillar} over the pillar, ${inCube} inside the cube, ${within(line, worldCorner)} at the world box's corner, ${within(line, turnedLeft)} at the cube's left corner`,
					);
					const why = said.join("\n");
					expect(line.size, why).toBeGreaterThan(150);
					// Hidden edges on: the line over the pillar, where the cube's top passes behind it; off, none.
					if (through) expect(overPillar, why).toBeGreaterThan(10);
					else expect(overPillar, why).toBeLessThanOrEqual(2);
					// Square to the world: its corner where the cube has none; turned, at the cube's.
					if (mode === "world") expect(within(line, worldCorner), why).toBeGreaterThan(3);
					else expect(within(line, worldCorner), why).toBe(0);
					if (mode !== "world") expect(within(line, turnedLeft), why).toBeGreaterThan(3);
					// The silhouette outside the cube; a box's back edges inside it, through it.
					if (mode === "silhouette") expect(inCube, why).toBeLessThanOrEqual(line.size / 50);
					if (mode === "axis" && through) expect(inCube, why).toBeGreaterThan(30);
				}
			// The pointer over the cube, nothing picked: Outline Silhouette's fainter line.
			if (silhouettes) {
				const silhouette = (picked: number[], hover: number[]) => ({
					picked: new Set(picked),
					hover: new Set(hover),
					bounds: row.slice(0, 12),
					colour: STANDARD_GIZMOS.selection,
					alpha: [1, 105 / 255],
				});
				const set = (view as { setSilhouette(s: unknown): void }).setSilhouette.bind(view);
				view.setOutline(3.5, false);
				view.setSelection(new Float32Array(0));
				set(silhouette([], [full.cubeId]));
				const faint = await shown();
				savePng(`level${level}-silhouette-hover`, faint);
				set(silhouette([full.cubeId], []));
				const solid = await shown();
				const lined = differ(solid, bare, 0.3);
				const mean = (frame: Uint8Array) =>
					[...lined].reduce((sum, p) => sum + apart(frame, bare, p), 0) / lined.size;
				said.push(
					`hover: ${differ(faint, bare, 0.1).size} pixels lined; over the picked line's pixels, ${mean(faint).toFixed(3)} apart from bare against ${mean(solid).toFixed(3)} picked`,
				);
				expect(differ(faint, bare, 0.1).size, said.join("\n")).toBeGreaterThan(150);
				expect(mean(faint), said.join("\n")).toBeGreaterThan(0.1);
				expect(mean(faint), said.join("\n")).toBeLessThan(mean(solid) * 0.7);
			}
			if (CAPTURES) writeFileSync(path.join(CAPTURES, `level${level}-counts.txt`), said.join("\n"));
			expect(view.gpuErrors()).toEqual([]);
			view.destroy();
		}, 300_000);

	it("draws handles and lines in their own colours, faint behind a part, with a dark edge", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		await view.init(canvas as unknown as HTMLCanvasElement, place(false, true).scene);
		view.resize(WIDTH, HEIGHT);
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(readLighting(blankPlace()), features));
		view.setOutline(3.5, true);
		const shown = async () => {
			for (let i = 0; i < 60; i++) {
				view.draw(camera);
				await view.settled();
			}
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return pixels(drawn.device, drawn.texture, drawn.format);
		};
		const bare = await shown();
		const red = STANDARD_GIZMOS.x;
		// Across the view at two heights, behind the pillar in the middle: a shaft, and a line.
		const built = new HandleBuilder();
		built.along("cylinder", [-9, 7, 0], [9, 7, 0], 0.6, [...red]);
		view.setHandles(built.build(camera.eye));
		const lines = new Lines([...red]);
		lines.line([-9, 3, 0], [9, 3, 0]);
		view.setOverlay(new Float32Array(lines.out));
		const frame = await shown();
		savePng("marks", frame);

		const at = (p: readonly number[], dy = 0) => {
			const [x, y] = onScreen(p);
			const i = ((y + dy) * WIDTH + x) * 4;
			return [...frame.subarray(i, i + 3)].map((v) => v / 255);
		};
		const off = (c: readonly number[]) => Math.max(...c.map((v, k) => Math.abs(v - red[k])));
		/** The darkest pixel within `r` of a point, up and down. */
		const darkest = (p: readonly number[], r: number) =>
			Math.min(...Array.from({ length: 2 * r + 1 }, (_, k) => Math.max(...at(p, k - r))));
		for (const [y, name] of [
			[7, "shaft"],
			[3, "line"],
		] as const) {
			// In front of nothing: its own colour, less only the shaft's own shading.
			expect(off(at([5, y, 0])), `${name} beside the pillar`).toBeLessThan(0.17);
			expect(darkest([5, y, 0], 8), `${name}'s edge`).toBeLessThan(0.45);
			// Behind the pillar: still seen, and less than it is beside it.
			const [x, py] = onScreen([0, y, 0]);
			const behind = apart(frame, bare, py * WIDTH + x);
			expect(behind, `${name} behind the pillar`).toBeGreaterThan(0.15);
			expect(off(at([0, y, 0])), `${name} behind the pillar`).toBeGreaterThan(0.1);
		}
		// Light, the edge is brighter than what is round it; with none, nothing is darker or lighter than that.
		const rims = async (gizmoEdges: string) => {
			view.setOutline(3.5, true, gizmoPalette({ gizmoEdges }).edge);
			const seen = await shown();
			savePng(`marks-${gizmoEdges}`, seen);
			return [7, 3].map((y) => {
				const [x, py] = onScreen([5, y, 0]);
				const lights = Array.from({ length: 11 }, (_, k) => {
					const i = ((py + k - 5) * WIDTH + x) * 4;
					return Math.min(seen[i], seen[i + 1], seen[i + 2]) / 255;
				});
				const round = lights[10];
				return Math.max(...lights) - round;
			});
		};
		for (const bright of await rims("light")) expect(bright).toBeGreaterThan(0.1);
		for (const bright of await rims("none")) expect(bright).toBeLessThan(0.03);
		// A white handle keeps a dark one, held over snow.
		const white = new HandleBuilder();
		white.along("cylinder", [-9, 7, 0], [9, 7, 0], 0.6, [...STANDARD_GIZMOS.held]);
		view.setHandles(white.build(camera.eye));
		const pale = await shown();
		const [wx, wy] = onScreen([5, 7, 0]);
		const darks = Array.from({ length: 11 }, (_, k) => pale[((wy + k - 5) * WIDTH + wx) * 4] / 255);
		expect(Math.min(...darks)).toBeLessThan(0.3);
		view.setOutline(3.5, true);
		// The first of the lines as many as said are whole, whatever is in front.
		view.setOverlay(new Float32Array(lines.out), lines.out.length);
		await shown().then((over) => {
			const [x, py] = onScreen([0, 3, 0]);
			const i = (py * WIDTH + x) * 4;
			expect(off([...over.subarray(i, i + 3)].map((v) => v / 255))).toBeLessThan(0.17);
		});
		// From far off through a narrow angle, as Isolate's flat view: the edge still behind the shaft.
		const far: Camera = { eye: [0, 5, 960], at: [0, 5, 0], near: 2, far: 200_000, fovY: 0.036 };
		const thin = new HandleBuilder();
		thin.along("cylinder", [-9, 9, 0], [9, 9, 0], 0.4, [...red]);
		view.setHandles(thin.build(far.eye));
		for (let i = 0; i < 20; i++) {
			view.draw(far);
			await view.settled();
		}
		const drawn = current();
		if (!drawn) throw new Error("nothing drawn");
		const flat = await pixels(drawn.device, drawn.texture, drawn.format);
		savePng("marks-flat", flat);
		const y = Math.round((0.5 - 4 / (2 * 960 * Math.tan(0.018))) * HEIGHT);
		const x = Math.round((0.5 + 5 / (2 * 960 * Math.tan(0.018) * (WIDTH / HEIGHT))) * WIDTH);
		const at4 = (y * WIDTH + x) * 4;
		expect(off([...flat.subarray(at4, at4 + 3)].map((v) => v / 255))).toBeLessThan(0.17);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 120_000);
});
