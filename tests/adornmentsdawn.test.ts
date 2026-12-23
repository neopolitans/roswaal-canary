/**
 * Adornments drawn by the WebGPU view on Dawn (see webgpushaders.test.ts for
 * the stand-ins): a box against the place's depth shows in the open and is
 * hidden behind a wall; one over everything shows through the wall; each in
 * its Color3, unlit. A place with none asks for no pipeline. Skipped without
 * a GPU adapter.
 */

import { types } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { type Camera, DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { dawnGpu } from "./dawnGpu.js";

const WIDTH = 320;
const HEIGHT = 200;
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

async function pixels(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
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
	return out;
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
const part = (at: number[], size: number[], rgb = [120, 120, 120], transparency = 0) =>
	inst("Part", {
		CFrame: ["CFrame", { position: at, rotation: IDENTITY }],
		size: ["Vector3", size],
		Color3uint8: ["Color3uint8", rgb],
		Transparency: ["Float32", transparency],
	});

const FOV = Math.PI / 3;
const camera: Camera = { eye: [0, 5, 30], at: [0, 5, 0], near: 0.5, far: 2000, fovY: FOV };

/** Where a point is on the screen, from `camera`, which looks down -Z. */
function onScreen(p: number[]): [number, number] {
	const depth = camera.eye[2] - p[2];
	const t = Math.tan(FOV / 2) * depth;
	const x = (p[0] - camera.eye[0]) / (t * (WIDTH / HEIGHT));
	const y = (p[1] - camera.eye[1]) / t;
	return [Math.round(((x + 1) / 2) * WIDTH), Math.round(((1 - y) / 2) * HEIGHT)];
}

/**
 * A grey wall on the left at z 10; behind it a red box over everything and a
 * green one against the depth; a blue one against the depth in the open.
 * Unlit, so each its Color3 where it shows.
 */
function place(withAdornments: boolean): { scene: PlaceScene; workspace: RbxInstance } {
	const holder = part([0, -50, -50], [1, 1, 1], [80, 80, 80], 1);
	const box = (at: number[], rgb: number[], top: boolean) =>
		inst("BoxHandleAdornment", {
			Adornee: ["Ref", holder],
			CFrame: ["CFrame", { position: [at[0], at[1] + 50, at[2] + 50], rotation: IDENTITY }],
			Size: ["Vector3", [2.4, 2.4, 2.4]],
			Color3: ["Color3", rgb],
			AlwaysOnTop: ["Bool", top],
		});
	const workspace = inst("Workspace", {}, [
		part([0, -1, 0], [200, 2, 200], [90, 110, 90]),
		part([-11, 6, 10], [18, 12, 1]),
		holder,
		...(withAdornments
			? [
					box([-8, 3, 0], [1, 0, 0], true),
					box([-8, 8, 0], [0, 1, 0], false),
					box([8, 5, 0], [0, 0, 1], false),
				]
			: []),
	]);
	let n = 0;
	const order = new Map<RbxInstance, number>();
	const walk = (at: RbxInstance) => {
		order.set(at, n++);
		for (const c of at.children) walk(c);
	};
	walk(workspace);
	return { scene: buildPlaceScene(workspace, (i) => order.get(i)), workspace };
}

describe.skipIf(!found)("adornments on Dawn", () => {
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
		it(`draws them against the depth and over everything, flat in Color3, at Level ${level}`, async () => {
			const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
			const view = new WebGpuView("off");
			const { canvas, current } = standInCanvas();
			const bare = place(false);
			await view.init(canvas as unknown as HTMLCanvasElement, bare.scene);
			view.resize(WIDTH, HEIGHT);
			const q = qualityLevel(level);
			const features = onThisDevice(q.features);
			view.setQuality(viewQuality(q, 1));
			view.setRender({ ...DEFAULT_RENDER, features });
			view.setLighting(litFor(readLighting(blankPlace()), features));
			const shown = async (scene: PlaceScene) => {
				view.setScene(scene);
				const building = (view as unknown as { building: Set<string> }).building;
				const adorn = () => (view as unknown as { adorn: { pipeline: unknown } | null }).adorn;
				for (
					let i = 0;
					i < 4 || ((building.size > 0 || (adorn() && !adorn()?.pipeline)) && i < 200);
					i++
				) {
					view.draw(camera);
					await view.settled();
					if (i >= 4) await new Promise((r) => setTimeout(r, 25));
				}
				view.draw(camera);
				await view.settled();
				const drawn = current();
				if (!drawn) throw new Error("nothing drawn");
				return { bytes: await pixels(drawn.device, drawn.texture), format: drawn.format };
			};
			const before = await shown(bare.scene);
			// None in the place: no pipeline asked for.
			expect((view as unknown as { adorn: unknown }).adorn).toBeNull();
			const after = await shown(place(true).scene);
			expect(view.gpuErrors()).toEqual([]);
			const red = after.format.startsWith("bgra") ? 2 : 0;
			const at = (bytes: Uint8Array, p: number[]) => {
				const [x, y] = onScreen(p);
				const i = (y * WIDTH + x) * 4;
				return [bytes[i + red], bytes[i + 1], bytes[i + 2 - red]];
			};
			// Through the wall: the red box over everything.
			expect(at(after.bytes, [-8, 3, 0])).toEqual([255, 0, 0]);
			// Behind the wall: the green one hidden, the wall as it was.
			expect(at(after.bytes, [-8, 8, 0])).toEqual(at(before.bytes, [-8, 8, 0]));
			// In the open: the blue one.
			expect(at(after.bytes, [8, 5, 0])).toEqual([0, 0, 255]);
			// Away from them, the place as it was.
			expect(at(after.bytes, [0, 12, -40])).toEqual(at(before.bytes, [0, 12, -40]));
			view.destroy();
		}, 120_000);

	it("draws a SelectionBox with no Adornee round the part it is in", async () => {
		const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const view = new WebGpuView("off");
		const { canvas, current } = standInCanvas();
		// A part in the open at x 8; with a SelectionBox in it, Adornee not set.
		const scene = (box: boolean) => {
			const target = part([8, 5, 0], [4, 4, 4], [120, 120, 120]);
			if (box) {
				const sel = inst("SelectionBox", {
					Color3: ["Color3", [1, 0, 1]],
					LineThickness: ["Float32", 1],
				});
				sel.parent = target;
				target.children.push(sel);
			}
			const workspace = inst("Workspace", {}, [
				part([0, -1, 0], [200, 2, 200], [90, 110, 90]),
				target,
			]);
			let n = 0;
			const order = new Map<RbxInstance, number>();
			const walk = (at: RbxInstance) => {
				order.set(at, n++);
				for (const c of at.children) walk(c);
			};
			walk(workspace);
			return buildPlaceScene(workspace, (i) => order.get(i));
		};
		const bare = scene(false);
		await view.init(canvas as unknown as HTMLCanvasElement, bare);
		view.resize(WIDTH, HEIGHT);
		const q = qualityLevel(21);
		const features = onThisDevice(q.features);
		view.setQuality(viewQuality(q, 1));
		view.setRender({ ...DEFAULT_RENDER, features });
		view.setLighting(litFor(readLighting(blankPlace()), features));
		const shown = async (next: PlaceScene) => {
			view.setScene(next);
			const building = (view as unknown as { building: Set<string> }).building;
			const adorn = () => (view as unknown as { adorn: { pipeline: unknown } | null }).adorn;
			for (
				let i = 0;
				i < 4 || ((building.size > 0 || (adorn() && !adorn()?.pipeline)) && i < 200);
				i++
			) {
				view.draw(camera);
				await view.settled();
				if (i >= 4) await new Promise((r) => setTimeout(r, 25));
			}
			view.draw(camera);
			await view.settled();
			const drawn = current();
			if (!drawn) throw new Error("nothing drawn");
			return { bytes: await pixels(drawn.device, drawn.texture), format: drawn.format };
		};
		const before = await shown(bare);
		const withBox = scene(true);
		expect(withBox.adornments?.depth.block?.length).toBeGreaterThan(0);
		const after = await shown(withBox);
		expect(view.gpuErrors()).toEqual([]);
		const red = after.format.startsWith("bgra") ? 2 : 0;
		const at = (bytes: Uint8Array, p: number[]) => {
			const [x, y] = onScreen(p);
			const i = (y * WIDTH + x) * 4;
			return [bytes[i + red], bytes[i + 1], bytes[i + 2 - red]];
		};
		// The bar along the part's top front edge, just outside it, in Color3.
		expect(at(after.bytes, [8, 7.5, 2.5])).toEqual([255, 0, 255]);
		expect(at(before.bytes, [8, 7.5, 2.5])).not.toEqual([255, 0, 255]);
		// The part's front face, inside the bars, as it was.
		expect(at(after.bytes, [8, 5, 2])).toEqual(at(before.bytes, [8, 5, 2]));
		view.destroy();
	}, 120_000);
});
