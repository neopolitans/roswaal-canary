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
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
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
	/** Its own numbers as the buffer has them: the same stroke from frame to frame. */
	own: number;
}

// biome-ignore lint/suspicious/noExplicitAny: the view's own fields, for a test.
type Any = any;

/** The strokes the view's last frame laid. */
export async function strokesOf(inner: Any): Promise<Stroke[]> {
	const targets = inner.paintSized.targets;
	// Another tree's targets (SKETCH_ROOT) may be from before strokes were kept from frame to frame, in one half.
	const { count, rows } = await painterlyStrokes(inner.device, {
		...targets,
		laid: targets.laid ?? 0,
	});
	const out: Stroke[] = [];
	// Rows drawn as nothing (another texel laid the same stroke) left out.
	for (let k = 0; k < count; k++) {
		const r = rows.subarray(k * PAINTERLY_STROKE_FLOATS, (k + 1) * PAINTERLY_STROKE_FLOATS);
		if (r[14] === 0 && r[15] === 0) continue;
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
			own: r[3] * 8 + r[7],
		});
	}
	return out;
}

/** Inside Cliffside Haven's house, upstairs: a hanging paper lantern before the lit shoji, as the author's iPad recording has it. */
export const HOUSE: Camera = {
	eye: [-13, 108.5, 172],
	at: [-21, 111, 150],
	near: 0.5,
	far: 20000,
	fovY: (70 * Math.PI) / 180,
};

/** How a camera moves a frame at a time: still, turned about the eye, or round the point it looks at. */
export function walkOf(pose: Camera, how: "still" | "pan" | "orbit", frames: number): Camera[] {
	return Array.from({ length: frames }, (_, k) => {
		if (how === "still") return pose;
		const d = pose.at.map((c, i) => c - pose.eye[i]);
		if (how === "pan") {
			// A tenth of a degree a frame: six degrees a second at 60 Hz.
			const a = (k * 0.1 * Math.PI) / 180;
			return {
				...pose,
				at: [
					pose.eye[0] + d[0] * Math.cos(a) - d[2] * Math.sin(a),
					pose.at[1],
					pose.eye[2] + d[0] * Math.sin(a) + d[2] * Math.cos(a),
				],
			};
		}
		// A quarter of a degree a frame round what it looks at.
		const a = (k * 0.25 * Math.PI) / 180;
		return {
			...pose,
			eye: [
				pose.at[0] - d[0] * Math.cos(a) + d[2] * Math.sin(a),
				pose.eye[1],
				pose.at[2] - d[0] * Math.sin(a) - d[2] * Math.cos(a),
			],
		};
	});
}

/** A frame's luma, of 255. */
export function lumaOf(rgba: Uint8Array): Float32Array {
	return Float32Array.from(
		{ length: rgba.length / 4 },
		(_, i) => 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2],
	);
}

/** Where a frame is bright, `over` of 255, and `round` pixels about it: where the lantern and the lit panes are. */
export function brightOf(luma: Float32Array, width: number, height: number, over = 90, round = 6) {
	const rows = new Uint8Array(luma.length);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			let hit = 0;
			for (let dx = -round; dx <= round && !hit; dx++) {
				const xx = x + dx;
				if (xx >= 0 && xx < width && luma[y * width + xx] > over) hit = 1;
			}
			rows[y * width + x] = hit;
		}
	const out = new Uint8Array(luma.length);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			let hit = 0;
			for (let dy = -round; dy <= round && !hit; dy++) {
				const yy = y + dy;
				if (yy >= 0 && yy < height && rows[yy * width + x]) hit = 1;
			}
			out[y * width + x] = hit;
		}
	return out;
}

/** How still a run of frames holds: see `steadiness`. */
export interface Steadiness {
	/** How far a frame is from the mean of those either side of it, of 255: over the frame, and where it is bright. */
	moved: number;
	bright: number;
	/** Where the eye stays put: how far a frame is from the one before turned to it, of 255; and where it is bright. */
	warped?: number;
	brightWarped?: number;
	/** Of the strokes on (come in halfway) whose anchors are in view in two frames running, the share on in one and not the other: overall, and where it is bright. */
	flips?: number;
	brightFlips?: number;
	/** Of the strokes on in both, how far each turns on screen, degrees, and how far its colour moves, of 255. */
	turned?: number;
	recoloured?: number;
	brightRecoloured?: number;
	/** And how far each comes in or goes, of 1; and the share whose anchor moves on screen by over half a pixel. */
	regrown?: number;
	jumped?: number;
	/** How many strokes a frame laid. */
	strokes?: number;
}

/** Where the eye stays put from one frame to the next, how far each is from the one before turned to it, of 255: over the frame, and where it is bright. */
function warpedOf(
	lumas: Float32Array[],
	poses: Camera[],
	width: number,
	height: number,
	bright: Uint8Array[] | null,
): { warped: number; brightWarped: number } | null {
	let [warped, warpedN, brightWarped, brightWarpedN] = [0, 0, 0, 0];
	const ty = Math.tan(poses[0].fovY / 2);
	const tx = ty * (width / height);
	for (let k = 1; k < poses.length; k++) {
		const [a, b] = [poses[k - 1], poses[k]];
		if (a.eye.some((c, i) => c !== b.eye[i])) continue;
		const [ra, rb] = [lookAt(a.eye, a.at), lookAt(b.eye, b.at)];
		const mask = bright?.[k];
		const [la, lb] = [lumas[k - 1], lumas[k]];
		for (let y = 8; y < height - 8; y++)
			for (let x = 8; x < width - 8; x++) {
				const c = [(((x + 0.5) / width) * 2 - 1) * tx, (1 - ((y + 0.5) / height) * 2) * ty, -1];
				const w = [0, 1, 2].map(
					(col) => rb[col * 4] * c[0] + rb[col * 4 + 1] * c[1] + rb[col * 4 + 2] * c[2],
				);
				const d = [0, 1, 2].map((r) => ra[r] * w[0] + ra[4 + r] * w[1] + ra[8 + r] * w[2]);
				if (d[2] >= 0) continue;
				const px = ((d[0] / -d[2] / tx) * 0.5 + 0.5) * width - 0.5;
				const py = (0.5 - (d[1] / -d[2] / ty) * 0.5) * height - 0.5;
				if (px < 0 || py < 0 || px >= width - 1 || py >= height - 1) continue;
				const [x0, y0] = [Math.floor(px), Math.floor(py)];
				const [fx, fy] = [px - x0, py - y0];
				const i = y0 * width + x0;
				const was =
					(la[i] * (1 - fx) + la[i + 1] * fx) * (1 - fy) +
					(la[i + width] * (1 - fx) + la[i + width + 1] * fx) * fy;
				const diff = Math.abs(lb[y * width + x] - was);
				warped += diff;
				warpedN++;
				if (mask?.[y * width + x]) {
					brightWarped += diff;
					brightWarpedN++;
				}
			}
	}
	return warpedN > 0
		? { warped: warped / warpedN, brightWarped: brightWarped / Math.max(brightWarpedN, 1) }
		: null;
}

/** How the strokes of a run of frames change from one to the next: see `Steadiness`. */
function strokeChanges(
	laid: Stroke[][],
	poses: Camera[],
	width: number,
	height: number,
	bright: Uint8Array[] | null,
): Omit<Steadiness, "moved" | "bright"> {
	const project = (pose: Camera) => {
		const m = multiply(
			perspective(pose.fovY, width / height, pose.near, pose.far, true, true),
			lookAt(pose.eye, pose.at),
		);
		return (p: readonly number[]): [number, number] | null => {
			const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
			if (w <= 1e-6) return null;
			const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w;
			const y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
			return [(x * 0.5 + 0.5) * width, (0.5 - y * 0.5) * height];
		};
	};
	const inside = (p: [number, number] | null) =>
		!!p &&
		p[0] > width * 0.06 &&
		p[0] < width * 0.94 &&
		p[1] > height * 0.06 &&
		p[1] < height * 0.94;
	/** The same stroke in another frame: its own numbers, nearest where two have them. */
	const sameIn = (list: Stroke[]) => {
		const by = new Map<string, Stroke[]>();
		for (const q of list)
			by.set(`${q.layer}:${q.own}`, [...(by.get(`${q.layer}:${q.own}`) ?? []), q]);
		return (s: Stroke) => {
			let best: Stroke | null = null;
			let least = 1;
			for (const q of by.get(`${s.layer}:${s.own}`) ?? []) {
				const d = Math.hypot(s.at[0] - q.at[0], s.at[1] - q.at[1], s.at[2] - q.at[2]);
				if (d < least) [best, least] = [q, d];
			}
			return best;
		};
	};
	const lumaOfStroke = (s: Stroke) =>
		255 * (0.2126 * s.colour[0] + 0.7152 * s.colour[1] + 0.0722 * s.colour[2]);
	/** A stroke is on where it has come in at least halfway. */
	const ON = 0.5;
	let [on, flipped, brightOn, brightFlipped] = [0, 0, 0, 0];
	let [pairs, turned, recoloured, regrown, jumped, brightPairs, brightRecoloured] = [
		0, 0, 0, 0, 0, 0, 0,
	];
	for (let k = 0; k + 1 < poses.length; k++) {
		const [pa, pb] = [project(poses[k]), project(poses[k + 1])];
		for (const [from, to, mask] of [
			[laid[k], laid[k + 1], bright?.[k]],
			[laid[k + 1], laid[k], bright?.[k + 1]],
		] as const) {
			const find = sameIn(to);
			const forward = from === laid[k];
			for (const s of from) {
				const [a, b] = [pa(s.at), pb(s.at)];
				if (s.come < ON || !inside(a) || !inside(b)) continue;
				const here = (forward ? a : b) as [number, number];
				const lit = !!mask?.[Math.floor(here[1]) * width + Math.floor(here[0])];
				const q = find(s);
				on++;
				if (lit) brightOn++;
				if (!q || q.come < ON) {
					flipped++;
					if (lit) brightFlipped++;
					continue;
				}
				if (!forward) continue;
				pairs++;
				const angle = (v: readonly number[]) => Math.atan2(v[1], v[0]);
				let d = Math.abs(angle(s.lie) - angle(q.lie)) % Math.PI;
				d = Math.min(d, Math.PI - d);
				turned += (d * 180) / Math.PI;
				const c = Math.abs(lumaOfStroke(s) - lumaOfStroke(q));
				recoloured += c;
				regrown += Math.abs(s.come - q.come);
				const [p, p2] = [pb(s.at), pb(q.at)];
				if (p && p2 && Math.hypot(p[0] - p2[0], p[1] - p2[1]) > 0.5) jumped++;
				if (lit) {
					brightPairs++;
					brightRecoloured += c;
				}
			}
		}
	}
	return {
		flips: flipped / Math.max(on, 1),
		brightFlips: brightFlipped / Math.max(brightOn, 1),
		turned: turned / Math.max(pairs, 1),
		recoloured: recoloured / Math.max(pairs, 1),
		brightRecoloured: brightRecoloured / Math.max(brightPairs, 1),
		regrown: regrown / Math.max(pairs, 1),
		jumped: jumped / Math.max(pairs, 1),
		strokes: laid.reduce((n, l) => n + l.length, 0) / laid.length,
	};
}

/**
 * How still a view holds over a run of poses: each frame drawn a sixtieth
 * of a second after the one before, as the place's own clock has it; the
 * frames' luma and, where it is a PainterlyEffect, its strokes compared.
 * `bright`: each frame's bright pixels, from a run without the effect.
 */
export async function steadiness(
	v: {
		view: Any;
		inner: Any;
		draw: (pose: Camera) => Promise<void>;
		read: () => Promise<Uint8Array>;
	},
	poses: Camera[],
	width: number,
	height: number,
	bright: Uint8Array[] | null,
	strokes: boolean,
	keep?: Uint8Array[],
): Promise<Steadiness & { lumas: Float32Array[] }> {
	const clock = performance.now.bind(performance);
	let at = clock();
	const was = Object.getOwnPropertyDescriptor(performance, "now");
	Object.defineProperty(performance, "now", { configurable: true, value: () => at });
	const lumas: Float32Array[] = [];
	const laid: Stroke[][] = [];
	try {
		for (const pose of poses) {
			at += 1000 / 60;
			await v.draw(pose);
			const rgba = await v.read();
			keep?.push(rgba);
			lumas.push(lumaOf(rgba));
			if (strokes) laid.push((await strokesOf(v.inner)).filter((s) => !s.sky));
		}
	} finally {
		if (was) Object.defineProperty(performance, "now", was);
		else delete (performance as { now?: unknown }).now;
	}
	let [moved, brightMoved, brightN] = [0, 0, 0];
	for (let k = 1; k < poses.length - 1; k++) {
		const mask = bright?.[k];
		for (let i = 0; i < lumas[k].length; i++) {
			const d = Math.abs(lumas[k][i] - (lumas[k - 1][i] + lumas[k + 1][i]) / 2);
			moved += d;
			if (mask?.[i]) {
				brightMoved += d;
				brightN++;
			}
		}
	}
	const out: Steadiness & { lumas: Float32Array[] } = {
		moved: moved / (poses.length - 2) / lumas[0].length,
		bright: brightMoved / Math.max(brightN, 1),
		...warpedOf(lumas, poses, width, height, bright),
		lumas,
	};
	if (!strokes) return out;
	return { ...out, ...strokeChanges(laid, poses, width, height, bright) };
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
