/**
 * A place drawn by the view on Dawn with a PainterlyEffect, for its tests
 * (painterlyeffect.test.ts): sketchView.ts's view, a Lighting that holds
 * the effect, Cliffside Haven with it, the strokes of the last frame read
 * back, and what the effect's steps take on the GPU.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import {
	PAINTERLY_MARK_FILLS,
	PAINTERLY_STROKE_FLOATS,
	painterlyStrokes,
} from "../src/extensions/placeEditor/app/viewport/painterly.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { type Camera, roswaalFolder, type Settings, type viewOf } from "./sketchView.js";

const utf8 = new TextEncoder();

/** Lighting at 15:00 with clouds of `cover`, and the Roswaal effects given, each a class and its settings. */
export function lightingOf(effects: [string, Settings][], time = "15:00:00", cover = 0.62) {
	const doc = blankPlace();
	const root = (name: string) =>
		doc.roots.find((r: RbxInstance) => r.className === name) as RbxInstance;
	const lighting = root("Lighting");
	// The sun made here is drawn, not a Sky's image nothing downloads.
	lighting.children = lighting.children.filter((c) => c.className !== "Sky");
	lighting.props.set("TimeOfDay", { type: "String", value: utf8.encode(time) });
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
	plain("Clouds", plain("Terrain", root("Workspace")), [
		["Cover", { type: "Float32", value: cover }],
		["Density", { type: "Float32", value: 0.7 }],
	]);
	for (const [className, settings] of effects) roswaalFolder(className, settings, lighting);
	return readLighting(doc);
}

const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");

/** Cliffside Haven's parts, terrain and lighting, its Sky's images left out, with the Roswaal effects given alone. */
export function haven(effects: [string, Settings][]) {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const mesher = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.children = lighting.children.filter(
		(c) =>
			c.className !== "Sky" &&
			c.className !== "DepthOfFieldEffect" &&
			!new TextDecoder().decode(c.props.get("Tags")?.value as Uint8Array).includes(ROSWAAL_TAG),
	);
	for (const [className, settings] of effects) roswaalFolder(className, settings, lighting);
	return { scene, blocks, lighting: readLighting(doc) };
}

/** A stroke of the last frame: its anchor, its place in the order, how far it has come in, and its size on screen. */
export interface Stroke {
	at: [number, number, number];
	sky: boolean;
	/** 0 the broadest size; the sky's are their own. */
	layer: number;
	come: number;
	colour: [number, number, number];
	lie: [number, number];
	long: number;
	broad: number;
	mark: number;
}

// biome-ignore lint/suspicious/noExplicitAny: the view's own fields, for a test.
type Any = any;

/** The strokes the view's last frame laid. */
export async function strokesOf(inner: Any): Promise<Stroke[]> {
	const { count, rows } = await painterlyStrokes(inner.device, inner.paintSized.targets);
	const out: Stroke[] = [];
	for (let k = 0; k < count; k++) {
		const r = rows.subarray(k * PAINTERLY_STROKE_FLOATS, (k + 1) * PAINTERLY_STROKE_FLOATS);
		const sky = Math.hypot(r[4], r[5], r[6]) < 0.5;
		// The order's whole part: two less the size, and three more for the sky.
		const rank = Math.floor(r[7] * 6);
		out.push({
			at: [r[0], r[1], r[2]],
			sky,
			layer: 2 - (sky ? rank - 3 : rank),
			come: r[11],
			colour: [r[8], r[9], r[10]],
			lie: [r[12], r[13]],
			long: r[14] * 2 * PAINTERLY_MARK_FILLS[0],
			broad: r[15] * 2 * PAINTERLY_MARK_FILLS[1],
			mark: Math.floor(r[3]),
		});
	}
	return out;
}

/**
 * What the effect's steps take on the GPU, ms, each the middle of thirty:
 * the last frame's steps encoded again from the same frame and depth, every
 * pass stamped, and the paint laid eight times over in a pass as the view's
 * is, since the clock steps by more than one takes.
 */
export async function costOf(
	v: Awaited<ReturnType<typeof viewOf>>,
	pose: Camera,
	width: number,
	height: number,
): Promise<Record<string, number>> {
	const inner = v.inner as Any;
	const d: GPUDevice = inner.device;
	const passes = inner.paint.passes;
	const was = passes.prepare;
	let args: Any[] = [];
	passes.prepare = (...given: Any[]) => {
		args = given;
		return was.apply(passes, given);
	};
	await v.draw(pose);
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
			return { querySet: set, beginningOfPassWriteIndex: at * 2, endOfPassWriteIndex: at * 2 + 1 };
		};
		const encoder = d.createCommandEncoder();
		const [, given, settings, about, into] = args;
		passes.prepare(encoder, given, settings, about, into, stamp);
		const pass = encoder.beginRenderPass({
			timestampWrites: stamp("lay"),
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
		const frame: Record<string, number> = {};
		names.forEach((name, n) => {
			const ms = Number(t[n * 2 + 1] - t[n * 2]) / 1e6;
			frame[name] = (frame[name] ?? 0) + (name === "lay" ? ms / LAYS : ms);
		});
		for (const [name, ms] of Object.entries(frame)) (times[name] ??= []).push(ms);
	}
	for (const made of [many, depth]) made.destroy();
	const middle = Object.fromEntries(
		Object.entries(times).map(([name, all]) => [name, all.sort((a, b) => a - b)[15]]),
	);
	return { ...middle, all: Object.values(middle).reduce((a, b) => a + b, 0) };
}
