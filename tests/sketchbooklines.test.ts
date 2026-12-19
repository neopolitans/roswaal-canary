/**
 * SketchbookEffect's lines and hatching on Dawn (sketchbook.ts): each style
 * of line and of hatching drawn its own way, LineDetail, and parts thin on
 * the page drawn with less. The passes are run over a frame made here, not
 * one of the view's: a floor, a wall, blocks, and posts of known widths in
 * pixels, each pixel's colour and depth worked out by following its ray, so
 * what is measured is where it was put. What changes is said by luminance.
 * Without an adapter the tests are skipped.
 *
 * SKETCHBOOK_CAPTURES names a folder to write each page into as a PNG.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_HATCH_STYLES,
	SKETCHBOOK_LINE_STYLES,
	type SketchbookFrame,
	SketchbookPasses,
	type SketchbookSettings,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { dawnGpu } from "./dawnGpu.js";

const WIDTH = 1920;
const HEIGHT = 1080;
const FOV_Y = (70 * Math.PI) / 180;
const NEAR = 0.5;
const FAR = 5000;
const CAPTURES = process.env.SKETCHBOOK_CAPTURES;

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn(): Promise<GPUDevice | null> {
	try {
		const { create, globals } = await import("webgpu");
		Object.assign(globalThis, globals);
		const gpu = await dawnGpu(create, held);
		const adapter = await gpu.requestAdapter();
		if (!adapter) return null;
		const device = await adapter.requestDevice();
		held.push(adapter, device);
		return device;
	} catch {
		return null;
	}
}
const device = await dawn();

/** The eye, level, looking along -z: a post that stands is as wide in every row. */
const EYE = [0, 6, 0];
const SUN = [0.45, 0.78, 0.43];
/** What one pixel covers a stud away. */
const PIXEL = (2 * Math.tan(FOV_Y / 2)) / HEIGHT;
/** How far off the posts stand, and the wall behind them. */
const POSTS_AT = 40;
const WALL_AT = 60;

/** A block: its middle, half its size, a turn about y, and its colour from 0 to 255. */
interface Block {
	at: number[];
	half: number[];
	turn: number;
	colour: number[];
}

/** The posts' widths in pixels, as asked for: the first six are thin, the last two are not. */
const POST_WIDTHS = [2, 3, 4, 5, 6, 8, 14, 22];
const postX = (k: number) => -12 + k * 3;
/** Two posts seen on a corner, a crease down the middle of each: this wide on the page. */
const CORNER_WIDTHS = [9, 11];
const cornerX = (k: number) => 13.5 + k * 3;

const SCENE: Block[] = [
	// The floor, its top at y 0, and the wall behind the posts.
	{ at: [0, -1, 0], half: [400, 1, 400], turn: 0, colour: [150, 170, 150] },
	{ at: [0, 12, -WALL_AT - 1], half: [60, 12, 1], turn: 0, colour: [214, 208, 196] },
	...POST_WIDTHS.map((px, k) => ({
		at: [postX(k), 5, -POSTS_AT],
		half: [(px * PIXEL * POSTS_AT) / 2, 5, 0.1],
		turn: 0,
		colour: [222, 190, 140],
	})),
	...CORNER_WIDTHS.map((px, k) => ({
		at: [cornerX(k), 5, -POSTS_AT],
		half: [(px * PIXEL * POSTS_AT) / 2 / Math.SQRT2, 5, (px * PIXEL * POSTS_AT) / 2 / Math.SQRT2],
		turn: Math.PI / 4,
		colour: [222, 190, 140],
	})),
	// A dark block, near, turned: what is hatched. And a light one: what lines are seen on.
	{ at: [-12, 4, -17], half: [3, 4, 3], turn: 0.5, colour: [44, 40, 58] },
	{ at: [12, 2.5, -16], half: [3, 2.5, 3], turn: -0.4, colour: [226, 214, 190] },
];
const DARK = SCENE.length - 2;
const LIGHT = SCENE.length - 1;

/**
 * The frame: each pixel's colour, its depth (reversed, 0 the sky), and which
 * block it shows (-1 the sky), by following its ray to the nearest block.
 */
function frame(): { colour: Uint8Array; depth: Float32Array; shown: Int16Array } {
	const colour = new Uint8Array(WIDTH * HEIGHT * 4);
	const depth = new Float32Array(WIDTH * HEIGHT);
	const shown = new Int16Array(WIDTH * HEIGHT).fill(-1);
	const f = 1 / Math.tan(FOV_Y / 2);
	const aspect = WIDTH / HEIGHT;
	const sun = SUN.map((v) => v / Math.hypot(...SUN));
	const turns = SCENE.map((b) => [Math.cos(b.turn), Math.sin(b.turn)]);
	// Where each block can be on the page, so a pixel asks only the blocks
	// over it; the floor, which passes behind the eye, is asked by every one.
	const over = SCENE.map((b, k) => (k === 0 ? null : blockOnPage(b)));
	for (let y = 0; y < HEIGHT; y++)
		for (let x = 0; x < WIDTH; x++) {
			const ray = [
				((((x + 0.5) / WIDTH) * 2 - 1) * aspect) / f,
				(1 - ((y + 0.5) / HEIGHT) * 2) / f,
				-1,
			];
			let nearest = Number.POSITIVE_INFINITY;
			let hit = -1;
			let normal = [0, 0, 0];
			for (let k = 0; k < SCENE.length; k++) {
				const b = SCENE[k];
				const r = over[k];
				if (r && (x < r.x0 - 1 || x > r.x1 + 1 || y < r.y0 - 1 || y > r.y1 + 1)) continue;
				const [c, s] = turns[k];
				// The ray in the block's own frame: turned back about y.
				const from = [EYE[0] - b.at[0], EYE[1] - b.at[1], EYE[2] - b.at[2]];
				const o = [c * from[0] - s * from[2], from[1], s * from[0] + c * from[2]];
				const d = [c * ray[0] - s * ray[2], ray[1], s * ray[0] + c * ray[2]];
				let enter = Number.NEGATIVE_INFINITY;
				let leave = Number.POSITIVE_INFINITY;
				let face = 0;
				for (let a = 0; a < 3; a++) {
					const t0 = (-b.half[a] - o[a]) / d[a];
					const t1 = (b.half[a] - o[a]) / d[a];
					if (Math.min(t0, t1) > enter) {
						enter = Math.min(t0, t1);
						face = a;
					}
					leave = Math.min(leave, Math.max(t0, t1));
				}
				if (enter > leave || enter <= 0 || enter >= nearest) continue;
				nearest = enter;
				hit = k;
				const out = [0, 0, 0];
				out[face] = d[face] > 0 ? -1 : 1;
				normal = [c * out[0] + s * out[2], out[1], -s * out[0] + c * out[2]];
			}
			const i = y * WIDTH + x;
			if (hit < 0) {
				colour.set([150, 190, 232, 255], i * 4);
				continue;
			}
			// The ray's z is -1, so how far along it is how far along the view.
			depth[i] = (NEAR * FAR) / (FAR - NEAR) / nearest - NEAR / (FAR - NEAR);
			shown[i] = hit;
			const lit =
				0.72 + 0.28 * Math.max(0, normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2]);
			colour.set([...SCENE[hit].colour.map((v) => Math.round(v * lit)), 255], i * 4);
		}
	return { colour, depth, shown };
}

/** The frame's depth as a depth texture: drawn, since a 32-bit depth cannot be written. */
function depthTexture(gpu: GPUDevice, depth: Float32Array): GPUTexture {
	// TEXTURE_BINDING and COPY_DST; then RENDER_ATTACHMENT and TEXTURE_BINDING.
	const from = gpu.createTexture({ size: [WIDTH, HEIGHT], format: "r32float", usage: 0x04 | 0x02 });
	gpu.queue.writeTexture(
		{ texture: from },
		depth as Float32Array<ArrayBuffer>,
		{ bytesPerRow: WIDTH * 4 },
		[WIDTH, HEIGHT],
	);
	const to = gpu.createTexture({
		size: [WIDTH, HEIGHT],
		format: "depth32float",
		usage: 0x10 | 0x04,
	});
	const module = gpu.createShaderModule({
		code: /* wgsl */ `
@group(0) @binding(0) var depthFrom: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
	return textureLoad(depthFrom, vec2i(at.xy), 0).r;
}`,
	});
	const pipeline = gpu.createRenderPipeline({
		layout: gpu.createPipelineLayout({
			bindGroupLayouts: [
				gpu.createBindGroupLayout({
					entries: [{ binding: 0, visibility: 0x2, texture: { sampleType: "unfilterable-float" } }],
				}),
			],
		}),
		vertex: { module, entryPoint: "vs" },
		fragment: { module, entryPoint: "fs", targets: [] },
		depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "always" },
	});
	const encoder = gpu.createCommandEncoder();
	const pass = encoder.beginRenderPass({
		colorAttachments: [],
		depthStencilAttachment: {
			view: to.createView(),
			depthClearValue: 0,
			depthLoadOp: "clear",
			depthStoreOp: "store",
		},
	});
	pass.setPipeline(pipeline);
	pass.setBindGroup(
		0,
		gpu.createBindGroup({
			layout: pipeline.getBindGroupLayout(0),
			entries: [{ binding: 0, resource: from.createView() }],
		}),
	);
	pass.draw(3);
	pass.end();
	gpu.queue.submit([encoder.finish()]);
	held.push(from, to);
	return to;
}

/** A texture's pixels as red, green, blue, alpha, rows packed. */
async function pixels(gpu: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = gpu.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = gpu.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	gpu.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	return out;
}

/** A page as a PNG, where SKETCHBOOK_CAPTURES names a folder. */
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

const said = (name: string, lines: string[]) => {
	if (CAPTURES) writeFileSync(path.join(CAPTURES, `${name}.txt`), lines.join("\n"));
};

type Rect = { x0: number; y0: number; x1: number; y1: number };

const luma = (p: Uint8Array, i: number) =>
	(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;

/** The mean luminance of a rectangle, from 0 to 1, of the display's values as they are. */
function luminance(rgba: Uint8Array, r: Rect): number {
	let sum = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) sum += luma(rgba, (y * WIDTH + x) * 4);
	return sum / ((r.y1 - r.y0) * (r.x1 - r.x0));
}

/** The mean move in luminance between two pages over a rectangle, from 0 to 1. */
function apart(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let sum = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++)
			sum += Math.abs(luma(a, (y * WIDTH + x) * 4) - luma(b, (y * WIDTH + x) * 4));
	return sum / ((r.y1 - r.y0) * (r.x1 - r.x0));
}

/** Bytes that differ between two pages over a rectangle. */
function differing(a: Uint8Array, b: Uint8Array, r: Rect): number {
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let i = (y * WIDTH + r.x0) * 4; i < (y * WIDTH + r.x1) * 4; i++) if (a[i] !== b[i]) n++;
	return n;
}

/** Where a point of the place is on the page, in pixels. */
function onPage(p: number[]): number[] {
	const f = 1 / Math.tan(FOV_Y / 2);
	const away = EYE[2] - p[2];
	return [
		((((p[0] - EYE[0]) / away) * f) / (WIDTH / HEIGHT) / 2 + 0.5) * WIDTH,
		(0.5 - (((p[1] - EYE[1]) / away) * f) / 2) * HEIGHT,
	];
}

/** The rectangle a block's corners project into. */
function blockOnPage(b: Block): Rect {
	const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const local = [sx * b.half[0], sy * b.half[1], sz * b.half[2]];
				const at = onPage([
					b.at[0] + c * local[0] + s * local[2],
					b.at[1] + local[1],
					b.at[2] - s * local[0] + c * local[2],
				]);
				xs.push(at[0]);
				ys.push(at[1]);
			}
	return {
		x0: Math.floor(Math.min(...xs)),
		x1: Math.ceil(Math.max(...xs)),
		y0: Math.floor(Math.min(...ys)),
		y1: Math.ceil(Math.max(...ys)),
	};
}

/** A rectangle drawn in by a share of its width and height on every side. */
function inset(r: Rect, by: number): Rect {
	const [dx, dy] = [(r.x1 - r.x0) * by, (r.y1 - r.y0) * by];
	return {
		x0: Math.ceil(r.x0 + dx),
		x1: Math.floor(r.x1 - dx),
		y0: Math.ceil(r.y0 + dy),
		y1: Math.floor(r.y1 - dy),
	};
}

/** The rows a post is measured over: before the wall, clear of the floor and of the post's top. */
const ROWS = { y0: 480, y1: 590 };

/**
 * A post as drawn, over the rows it is measured in: how wide it is in the
 * frame; how much ink a row has, from a dozen pixels either side of it, as
 * the luminance lost to the lines (a pixel of this ink whole is about a
 * half); how many of a row's pixels are ink outright, and in how many
 * separate runs; and the luminance its own pixels have lost, a pixel, three
 * in from each edge, where only a crease draws.
 * `bare` is the page with no lines drawn.
 */
function post(
	page: Uint8Array,
	bare: Uint8Array,
	shown: Int16Array,
	block: number,
): { wide: number; laid: number; ink: number; runs: number; middle: number } {
	const at = Math.round(onPage(SCENE[block].at)[0]);
	const sum = { wide: 0, laid: 0, ink: 0, runs: 0, middle: 0 };
	let middles = 0;
	for (let y = ROWS.y0; y < ROWS.y1; y++) {
		let first = -1;
		let last = -1;
		let before = false;
		for (let x = at - 40; x < at + 40; x++) {
			const on = shown[y * WIDTH + x] === block;
			if (on && first < 0) first = x;
			if (on) last = x;
		}
		for (let x = first - 12; x <= last + 12; x++) {
			const i = (y * WIDTH + x) * 4;
			sum.laid += luma(bare, i) - luma(page, i);
			// Ink outright: far darker than the post, the wall or the paper.
			const dark = luma(page, i) < INK;
			if (dark) sum.ink++;
			if (dark && !before) sum.runs++;
			before = dark;
		}
		for (let x = first + 3; x <= last - 3; x++) {
			sum.middle += luma(bare, (y * WIDTH + x) * 4) - luma(page, (y * WIDTH + x) * 4);
			middles++;
		}
		sum.wide += last - first + 1;
	}
	const rows = ROWS.y1 - ROWS.y0;
	return {
		wide: sum.wide / rows,
		laid: sum.laid / rows,
		ink: sum.ink / rows,
		runs: sum.runs / rows,
		middle: sum.middle / Math.max(1, middles),
	};
}

/** Below this luminance a pixel is ink outright, on a page of lines alone: the frame's lightest surfaces are twice it. */
const INK = 0.42;

/**
 * The light block's edges that stand, where they are on the page: its two
 * silhouettes, and the crease between them, which is the nearer of its
 * other two corners (the further is behind it); and rows clear of its top
 * and its foot.
 */
function lightEdges(): { silhouettes: number[]; crease: number; rows: { y0: number; y1: number } } {
	const b = SCENE[LIGHT];
	const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
	const corners = [
		[-1, -1],
		[-1, 1],
		[1, 1],
		[1, -1],
	].map(([sx, sz]) => {
		const at = [
			b.at[0] + c * sx * b.half[0] + s * sz * b.half[2],
			b.at[1],
			b.at[2] - s * sx * b.half[0] + c * sz * b.half[2],
		];
		return { x: onPage(at)[0], away: Math.hypot(at[0] - EYE[0], at[2] - EYE[2]) };
	});
	const across = [...corners].sort((p, q) => p.x - q.x);
	const middle = Math.round(onPage(b.at)[1]);
	return {
		silhouettes: [across[0].x, across[3].x],
		crease: (across[1].away < across[2].away ? across[1] : across[2]).x,
		rows: { y0: middle - 30, y1: middle + 30 },
	};
}

/** The luminance a page has lost to its lines across an edge that stands at x, a row: `bare` is the page with none. */
function across(page: Uint8Array, bare: Uint8Array, at: number, rows: { y0: number; y1: number }) {
	let laid = 0;
	for (let y = rows.y0; y < rows.y1; y++)
		for (let x = Math.round(at) - 9; x <= Math.round(at) + 9; x++)
			laid += luma(bare, (y * WIDTH + x) * 4) - luma(page, (y * WIDTH + x) * 4);
	return laid / (rows.y1 - rows.y0);
}

/** Lines alone on bare, smooth paper, unwavering and in the ink's own colour: what is ink is plain to tell. */
const LINES_ALONE: Partial<SketchbookSettings> = {
	hatching: 0,
	wash: 0,
	pigment: 0,
	bands: 0,
	lift: 0,
	paperTexture: 0,
	lineWobble: 0,
	lineTint: 0,
	colorEdges: 0,
	edgeFade: 0,
};

describe.skipIf(!device)("SketchbookEffect's lines and hatching on Dawn", () => {
	const gpu = device as GPUDevice;
	const made = frame();
	let drawing: {
		passes: SketchbookPasses;
		from: { colour: GPUTextureView; depth: GPUTextureView };
		target: GPUTexture;
		about: SketchbookFrame;
	} | null = null;

	/** A page for some settings beside the defaults, painted to the screen's edges. */
	async function page(beside: Partial<SketchbookSettings>): Promise<Uint8Array> {
		if (!drawing) {
			const colour = gpu.createTexture({
				size: [WIDTH, HEIGHT],
				format: "rgba8unorm",
				usage: 0x04 | 0x02,
			});
			gpu.queue.writeTexture(
				{ texture: colour },
				made.colour as Uint8Array<ArrayBuffer>,
				{ bytesPerRow: WIDTH * 4 },
				[WIDTH, HEIGHT],
			);
			gpu.pushErrorScope("validation");
			const depth = depthTexture(gpu, made.depth);
			const refused = await gpu.popErrorScope();
			if (refused) throw new Error(refused.message);
			const target = gpu.createTexture({
				size: [WIDTH, HEIGHT],
				format: "rgba8unorm",
				usage: 0x10 | 0x01,
			});
			// A shader that does not compile is the test's failure, not a blank page.
			gpu.pushErrorScope("validation");
			const passes = new SketchbookPasses(gpu, "rgba8unorm");
			const wrong = await gpu.popErrorScope();
			if (wrong) throw new Error(wrong.message);
			held.push(colour, target, passes);
			drawing = {
				passes,
				from: { colour: colour.createView(), depth: depth.createView({ aspect: "depth-only" }) },
				target,
				about: {
					viewProjection: multiply(
						perspective(FOV_Y, WIDTH / HEIGHT, NEAR, FAR, true, true),
						lookAt(EYE, [EYE[0], EYE[1], EYE[2] - 1]),
					),
					eye: EYE,
					sun: SUN.map((v) => v / Math.hypot(...SUN)),
					width: WIDTH,
					height: HEIGHT,
				},
			};
		}
		const { passes, from, target, about } = drawing;
		gpu.pushErrorScope("validation");
		const encoder = gpu.createCommandEncoder();
		passes.draw(
			encoder,
			from,
			target.createView(),
			{ ...SKETCHBOOK_DEFAULTS, edgeFade: 0, ...beside },
			about,
		);
		gpu.queue.submit([encoder.finish()]);
		const wrong = await gpu.popErrorScope();
		if (wrong) throw new Error(wrong.message);
		return pixels(gpu, target);
	}

	it("draws the frame's posts as wide as they were asked for", () => {
		[...POST_WIDTHS, ...CORNER_WIDTHS].forEach((px, k) => {
			const blank = new Uint8Array(WIDTH * HEIGHT * 4).fill(255);
			expect(Math.abs(post(blank, blank, made.shown, 2 + k).wide - px)).toBeLessThanOrEqual(1);
		});
	});

	it("draws each style of line its own way", async () => {
		const pages = new Map<string, Uint8Array>();
		for (const lineStyle of SKETCHBOOK_LINE_STYLES) {
			pages.set(lineStyle, await page({ lineStyle }));
			savePng(`line-${lineStyle}`, pages.get(lineStyle)!);
		}
		const none = await page({ lineWidth: 0 });
		// The light block and a margin round it: its silhouette and its creases.
		const box = blockOnPage(SCENE[LIGHT]);
		const round = { x0: box.x0 - 12, x1: box.x1 + 12, y0: box.y0 - 12, y1: box.y1 + 12 };
		const lines: string[] = [];
		const styles = [...SKETCHBOOK_LINE_STYLES];
		for (let i = 0; i < styles.length; i++)
			for (let j = i + 1; j < styles.length; j++) {
				const by = apart(pages.get(styles[i])!, pages.get(styles[j])!, round);
				lines.push(`${styles[i]} against ${styles[j]}, round the light block: ${by.toFixed(4)}`);
				expect(by, lines.join("\n")).toBeGreaterThan(0.0015);
			}
		// How much each darkens the page round the block, beside no lines at all.
		const laid = Object.fromEntries(
			styles.map((name) => [name, luminance(none, round) - luminance(pages.get(name)!, round)]),
		);
		for (const name of styles) lines.push(`${name} darkens it by ${laid[name].toFixed(4)}`);
		said("lines", lines);
		for (const name of styles) expect(laid[name], lines.join("\n")).toBeGreaterThan(0.003);
		// Pencil is the lightest hand; charcoal and a brush lay more than a pen.
		for (const name of styles.filter((s) => s !== "Pencil"))
			expect(laid.Pencil, lines.join("\n")).toBeLessThan(laid[name]);
		expect(laid.Charcoal, lines.join("\n")).toBeGreaterThan(laid.Ink * 1.15);
		expect(laid.Brush, lines.join("\n")).toBeGreaterThan(laid.Ink * 1.05);
	}, 120_000);

	it("draws a drafting pen's line where the edge is, however much the others waver", async () => {
		const box = blockOnPage(SCENE[LIGHT]);
		const round = { x0: box.x0 - 12, x1: box.x1 + 12, y0: box.y0 - 12, y1: box.y1 + 12 };
		const of = async (lineStyle: SketchbookSettings["lineStyle"]) =>
			differing(
				await page({ ...LINES_ALONE, lineStyle, lineWobble: 0 }),
				await page({ ...LINES_ALONE, lineStyle, lineWobble: 0.8 }),
				round,
			);
		expect(await of("Technical")).toBe(0);
		expect(await of("Ink")).toBeGreaterThan(1000);
	}, 120_000);

	it("draws a brush's silhouette heavier than its creases, and a pen's much the same", async () => {
		const edges = lightEdges();
		const bare = await page({ ...LINES_ALONE, lineWidth: 0 });
		const lines: string[] = [];
		const measured = new Map<string, { silhouette: number; crease: number }>();
		for (const lineStyle of ["Ink", "Brush"] as const) {
			const drawn = await page({ ...LINES_ALONE, lineStyle });
			const m = {
				silhouette:
					(across(drawn, bare, edges.silhouettes[0], edges.rows) +
						across(drawn, bare, edges.silhouettes[1], edges.rows)) /
					2,
				crease: across(drawn, bare, edges.crease, edges.rows),
			};
			measured.set(lineStyle, m);
			lines.push(
				`${lineStyle}: luminance lost across a silhouette ${m.silhouette.toFixed(3)} a row, across a crease ${m.crease.toFixed(3)}`,
			);
		}
		said("brush", lines);
		const [ink, brush] = [measured.get("Ink")!, measured.get("Brush")!];
		// The crease is drawn by both; the brush's silhouette is a fifth heavier
		// than the pen's or more, and heavier beside its crease than the pen's is.
		expect(ink.crease, lines.join("\n")).toBeGreaterThan(0.2);
		expect(brush.crease, lines.join("\n")).toBeGreaterThan(0.2);
		expect(brush.silhouette, lines.join("\n")).toBeGreaterThan(ink.silhouette * 1.2);
		expect(brush.silhouette / brush.crease, lines.join("\n")).toBeGreaterThan(
			(ink.silhouette / ink.crease) * 1.2,
		);
	}, 120_000);

	it("draws fewer creases with less LineDetail, and the silhouettes all the same", async () => {
		const edges = lightEdges();
		const bare = await page({ ...LINES_ALONE, lineWidth: 0 });
		// One at a time: a page is read back from the one target they share.
		const pages: Uint8Array[] = [];
		for (const lineDetail of [0, 0.5, 1]) pages.push(await page({ ...LINES_ALONE, lineDetail }));
		const crease = pages.map((p) => across(p, bare, edges.crease, edges.rows));
		const silhouette = pages.map((p) => across(p, bare, edges.silhouettes[1], edges.rows));
		const lines = [
			`luminance lost across the light block's crease at LineDetail 0, 0.5 and 1: ${crease.map((v) => v.toFixed(3))}`,
			`across its silhouette: ${silhouette.map((v) => v.toFixed(3))}`,
		];
		said("detail", lines);
		expect(crease[0], lines.join("\n")).toBeLessThan(0.01);
		expect(crease[1], lines.join("\n")).toBeGreaterThan(0.2);
		expect(crease[2], lines.join("\n")).toBeGreaterThan(crease[1] * 1.1);
		for (const v of silhouette)
			expect(Math.abs(v - silhouette[1]), lines.join("\n")).toBeLessThan(0.02);
	}, 120_000);

	it("draws each style of hatching its own way", async () => {
		const pages = new Map<string, Uint8Array>();
		for (const hatchStyle of SKETCHBOOK_HATCH_STYLES) {
			pages.set(hatchStyle, await page({ hatchStyle, hatching: 1 }));
			savePng(`hatch-${hatchStyle}`, pages.get(hatchStyle)!);
		}
		const dark = inset(blockOnPage(SCENE[DARK]), 0.22);
		const lines: string[] = [];
		const styles = [...SKETCHBOOK_HATCH_STYLES];
		for (let i = 0; i < styles.length; i++)
			for (let j = i + 1; j < styles.length; j++) {
				const by = apart(pages.get(styles[i])!, pages.get(styles[j])!, dark);
				lines.push(`${styles[i]} against ${styles[j]}, the dark block: ${by.toFixed(4)}`);
				expect(by, lines.join("\n")).toBeGreaterThan(0.005);
			}
		// No hatching leaves the dark block lighter than any that draws some.
		const bare = luminance(pages.get("None")!, dark);
		for (const name of styles.filter((s) => s !== "None")) {
			const hatched = luminance(pages.get(name)!, dark);
			lines.push(
				`the dark block's luminance: ${name} ${hatched.toFixed(3)}, None ${bare.toFixed(3)}`,
			);
			expect(hatched, lines.join("\n")).toBeLessThan(bare - 0.01);
		}
		// Which way the marks run: how much a pixel differs from the next one
		// across, beside the next one down. Contour's strokes on a wall lie
		// level, so it changes down the page far more than across; Parallel's
		// lean, and change both ways.
		const grain = (rgba: Uint8Array) => {
			let across = 0;
			let down = 0;
			for (let y = dark.y0; y < dark.y1; y++)
				for (let x = dark.x0; x < dark.x1; x++) {
					const here = luma(rgba, (y * WIDTH + x) * 4);
					across += Math.abs(here - luma(rgba, (y * WIDTH + x + 1) * 4));
					down += Math.abs(here - luma(rgba, ((y + 1) * WIDTH + x) * 4));
				}
			return down / across;
		};
		const [contour, parallel] = [grain(pages.get("Contour")!), grain(pages.get("Parallel")!)];
		lines.push(
			`change down the page over change across: Contour ${contour.toFixed(2)}, Parallel ${parallel.toFixed(2)}`,
		);
		said("hatching", lines);
		expect(contour, lines.join("\n")).toBeGreaterThan(parallel * 1.4);
	}, 120_000);

	it("lays a halftone's dots on a grid, and the grid on the place", async () => {
		// A screen repeats: moved along by one of its cells, the page is the
		// page again, and by no other move. So some move of a few pixels
		// leaves a halftone far more alike than most do, and none does a
		// stipple, whose dots are each off their place. The grid is on the
		// surface, so which move it is is the surface's and not the page's.
		const dark = inset(blockOnPage(SCENE[DARK]), 0.3);
		const alike = (rgba: Uint8Array) => {
			const moves: { dx: number; dy: number; by: number }[] = [];
			for (let dy = 0; dy <= 16; dy++)
				for (let dx = -16; dx <= 16; dx++) {
					if (Math.hypot(dx, dy) < 5 || (dy === 0 && dx < 0)) continue;
					let sum = 0;
					let n = 0;
					for (let y = dark.y0; y < dark.y1 - 16; y += 2)
						for (let x = dark.x0 + 16; x < dark.x1 - 16; x += 2) {
							sum += Math.abs(
								luma(rgba, (y * WIDTH + x) * 4) - luma(rgba, ((y + dy) * WIDTH + x + dx) * 4),
							);
							n++;
						}
					moves.push({ dx, dy, by: sum / n });
				}
			moves.sort((p, q) => p.by - q.by);
			return { best: moves[0], ratio: moves[moves.length >> 1].by / moves[0].by };
		};
		const halftone = alike(await page({ hatchStyle: "Halftone", hatching: 1 }));
		const stipple = alike(await page({ hatchStyle: "Stipple", hatching: 1 }));
		const lines = [
			`the usual change under a move over the least: Halftone ${halftone.ratio.toFixed(2)} (least at ${halftone.best.dx}, ${halftone.best.dy}), Stipple ${stipple.ratio.toFixed(2)}`,
		];
		said("halftone", lines);
		expect(halftone.ratio, lines.join("\n")).toBeGreaterThan(1.5);
		expect(halftone.ratio, lines.join("\n")).toBeGreaterThan(stipple.ratio * 1.25);
	}, 120_000);

	it("draws a thin part with less: less ink, no crease, and a wide part as it was", async () => {
		const on = await page(LINES_ALONE);
		const off = await page({ ...LINES_ALONE, thinParts: 0 });
		const bare = await page({ ...LINES_ALONE, lineWidth: 0 });
		savePng("thin-on", on);
		savePng("thin-off", off);
		const lines: string[] = [];
		const posts = POST_WIDTHS.map((_, k) => ({
			was: post(off, bare, made.shown, 2 + k),
			now: post(on, bare, made.shown, 2 + k),
		}));
		const corners = CORNER_WIDTHS.map((_, k) => ({
			was: post(off, bare, made.shown, 2 + POST_WIDTHS.length + k),
			now: post(on, bare, made.shown, 2 + POST_WIDTHS.length + k),
		}));
		for (const { was, now } of posts)
			lines.push(
				`a post ${was.wide.toFixed(1)} pixels wide: luminance lost a row ${was.laid.toFixed(2)} as any other part (${was.ink.toFixed(1)} pixels ink outright, ${was.runs.toFixed(1)} runs), ${now.laid.toFixed(2)} drawn with less (${now.ink.toFixed(1)} pixels, ${now.runs.toFixed(1)} runs)`,
			);
		for (const { was, now } of corners)
			lines.push(
				`a post seen on its corner, ${was.wide.toFixed(1)} pixels wide: luminance lost within it ${was.middle.toFixed(3)} a pixel as any other part, ${now.middle.toFixed(3)} drawn with less`,
			);
		said("thin", lines);
		POST_WIDTHS.forEach((px, k) => {
			const { was, now } = posts[k];
			const at = Math.round(onPage(SCENE[2 + k].at)[0]);
			if (px > 8) {
				// Not thin: the very same pixels.
				expect(differing(on, off, { x0: at - 30, x1: at + 30, ...ROWS }), lines.join("\n")).toBe(0);
				return;
			}
			// Thin: a tenth less ink or more, and still drawn.
			expect(now.laid, lines.join("\n")).toBeLessThan(was.laid * 0.9);
			expect(now.laid, lines.join("\n")).toBeGreaterThan(was.laid * 0.2);
			if (px > 3) return;
			expect(now.laid, lines.join("\n")).toBeLessThan(was.laid * 0.7);
			// The narrowest are one line no wider than the part, where they
			// were its own width and a line's each side.
			expect(now.runs, lines.join("\n")).toBe(1);
			expect(now.ink, lines.join("\n")).toBeLessThanOrEqual(was.wide + 0.5);
			expect(was.ink, lines.join("\n")).toBeGreaterThanOrEqual(was.wide + 1.5);
		});
		for (const { was, now } of corners) {
			expect(was.middle, lines.join("\n")).toBeGreaterThan(0.05);
			expect(now.middle, lines.join("\n")).toBeLessThan(was.middle * 0.4);
		}
		// And nothing else on the page is touched: the two blocks, which are not thin.
		for (const block of [DARK, LIGHT]) {
			const r = blockOnPage(SCENE[block]);
			const round = { x0: r.x0 - 12, x1: r.x1 + 12, y0: r.y0 - 12, y1: r.y1 + 12 };
			expect(differing(on, off, round), lines.join("\n")).toBe(0);
		}
	}, 120_000);
});
