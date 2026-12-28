/**
 * A sketch drawn on Dawn (viewport/pencilGpu.ts): a paper with a line on it
 * and a line in the place itself, over a picture of one colour, before and
 * behind a wall; the line in hand over the picture that is kept; and how far
 * off things are, read back. Without an adapter the tests are skipped.
 */

import { describe, expect, it } from "vitest";
import {
	keptLine,
	newLayer,
	type Paper,
	pageId,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	LayerRows,
	LineRows,
	type PencilFrame,
	type PencilLook,
} from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { PencilGpu } from "../src/extensions/placeEditor/app/viewport/pencilGpu.js";
import { dawnGpu } from "./dawnGpu.js";
import { manyLines } from "./manylines.js";

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];
async function dawn(): Promise<GPUDevice | null> {
	try {
		const { create, globals } = await import("webgpu");
		Object.assign(globalThis, globals);
		const adapter = await (await dawnGpu(create, held)).requestAdapter();
		if (!adapter) return null;
		const device = await adapter.requestDevice();
		held.push(adapter, device);
		return device;
	} catch {
		return null;
	}
}
const device = await dawn();

const W = 256;
const H = 128;
const NEAR = 0.1;
const FAR = 40_000;
const EYE = [0, 0, 10];
const FOV = Math.PI / 3;
/** Reversed depth, as `perspective`'s, of what is so many studs into the view. */
const depthOf = (studs: number) => (NEAR * (FAR - studs)) / (studs * (FAR - NEAR));
const frame: PencilFrame = {
	viewProj: multiply(perspective(FOV, W / H, NEAR, FAR, true, true), lookAt(EYE, [0, 0, 0])),
	eye: EYE,
	width: W,
	height: H,
	deepWidth: W,
	deepHeight: H,
	ratio: 1,
};
/** The pixel a place 10 studs off is drawn at. */
const at = (x: number, y: number): [number, number] => {
	const k = H / 2 / Math.tan(FOV / 2) / 10;
	return [Math.round(W / 2 + x * k), Math.round(H / 2 - y * k)];
};

const line = (from: number[], to: number[], more: Partial<SketchLine> = {}): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#ff0000",
		wide: 0.6,
		strong: 1,
		points: new Float64Array([...from, 1, 0, ...to, 1, 0]),
		...more,
	});
const rowsOf = (...lines: SketchLine[]) => {
	const rows = new LineRows();
	rows.set(lines);
	return rows;
};
/** Lines in the place itself, all on one layer. */
const looseOf = (...lines: SketchLine[]) => ({
	paper: null,
	layers: [{ rows: rowsOf(...lines), strong: 1 }],
});
const PAPER: Paper = { at: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], size: [8, 6], solid: 1 };

describe.skipIf(!device)("a sketch on Dawn", () => {
	const d = device as GPUDevice;
	const texture = (format: GPUTextureFormat, samples = 1) =>
		// Drawn into, read by a shader and copied from.
		d.createTexture({
			size: [W, H],
			format,
			sampleCount: samples,
			usage: samples > 1 ? 0x14 : 0x15,
		});
	/** A place that is a wall so many studs into the view, over all of it, with a picture of one grey. */
	function place(studs: number, samples = 1) {
		const depth = texture("depth32float", samples);
		const colour = texture("rgba8unorm");
		const encoder = d.createCommandEncoder();
		encoder
			.beginRenderPass({
				colorAttachments: [
					{
						view: colour.createView(),
						loadOp: "clear",
						storeOp: "store",
						clearValue: [0.4, 0.4, 0.4, 1],
					},
				],
			})
			.end();
		encoder
			.beginRenderPass({
				colorAttachments: [],
				depthStencilAttachment: {
					view: depth.createView(),
					depthLoadOp: "clear",
					depthStoreOp: "store",
					depthClearValue: depthOf(studs),
				},
			})
			.end();
		d.queue.submit([encoder.finish()]);
		return { depth, colour };
	}
	async function pixels(of: GPUTexture): Promise<(x: number, y: number) => number[]> {
		const back = d.createBuffer({ size: W * 4 * H, usage: 0x9 });
		const encoder = d.createCommandEncoder();
		encoder.copyTextureToBuffer({ texture: of }, { buffer: back, bytesPerRow: W * 4 }, [W, H]);
		d.queue.submit([encoder.finish()]);
		await back.mapAsync(1);
		const bytes = new Uint8Array(back.getMappedRange().slice(0));
		return (x, y) => [...bytes.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)];
	}
	const made = async (samples = 1) => {
		let gpu: PencilGpu | null = null;
		await new Promise<void>((ready, failed) => {
			gpu = new PencilGpu(d, { format: "rgba8unorm", samples }, ready, (why) =>
				failed(new Error(why)),
			);
		});
		return gpu as unknown as PencilGpu;
	};
	async function drawn(
		look: PencilLook,
		wall: number,
		samples = 1,
		by?: PencilGpu,
		seen: PencilFrame = frame,
	) {
		const gpu = by ?? (await made(samples));
		const { depth, colour } = place(wall, samples);
		d.pushErrorScope("validation");
		const encoder = d.createCommandEncoder();
		if (look.keeps) {
			// The picture in the kept texture, as the view draws it there.
			const kept = gpu.keep(W, H);
			encoder
				.beginRenderPass({
					colorAttachments: [
						{ view: kept, loadOp: "clear", storeOp: "store", clearValue: [0.4, 0.4, 0.4, 1] },
					],
				})
				.end();
			gpu.draw(encoder, kept, depth, look, seen);
			gpu.over(encoder, colour.createView(), depth, look, seen);
		} else gpu.draw(encoder, colour.createView(), depth, look, seen);
		d.queue.submit([encoder.finish()]);
		expect((await d.popErrorScope())?.message).toBeUndefined();
		return pixels(colour);
	}
	/** How much of a pencil's line there is along its middle: the mean, and what share of it is all but a gap. */
	async function middleOf(press: number, lean: number, wide: number, ratio: number) {
		const points = new Float64Array(
			Array.from({ length: 21 }, (_, i) => [-5 + i / 2, 0, 0, press, lean]).flat(),
		);
		const own = { ...frame, ratio };
		const pencil = line([0, 0, 0], [0, 0, 0], { points, wide });
		const look = { pages: [looseOf(pencil)], live: null, keeps: false };
		const on = await drawn(look, 20, 1, undefined, own);
		const [from, y] = at(-4.5, 0);
		const [to] = at(4.5, 0);
		const all = Array.from({ length: to - from }, (_, i) => (102 - on(from + i, y)[1]) / 102);
		return {
			mean: all.reduce((sum, v) => sum + v, 0) / all.length,
			gaps: all.filter((v) => v < 0.12).length / all.length,
			all,
		};
	}
	const red = ([r, g, b]: number[]) => r > 180 && g < 60 && b < 60;

	for (const samples of [1, 4])
		it(`draws a paper and the line on it before a wall, ${samples} samples a pixel`, async () => {
			const rows = rowsOf(line([-3, 1, 0], [3, 1, 0]));
			const look = {
				pages: [{ paper: { ...PAPER, picked: false }, layers: [{ rows, strong: 1 }] }],
				live: null,
				keeps: false,
			};
			const at_ = await drawn(look, 20, samples);
			expect(red(at_(...at(0, 1)))).toBe(true);
			// The paper beside it, and the picture beside that.
			expect(Math.min(...at_(...at(0, -1)))).toBeGreaterThan(230);
			expect(at_(...at(5.5, 0))).toEqual([102, 102, 102]);
		});

	it("draws neither behind the wall, and a line in the place itself faintly", async () => {
		const rows = rowsOf(line([-3, 1, 0], [3, 1, 0]));
		const paper = { paper: { ...PAPER, picked: false }, layers: [{ rows, strong: 1 }] };
		const loose = looseOf(line([-3, -1, 0], [3, -1, 0]));
		const behind = await drawn({ pages: [paper, loose], live: null, keeps: false }, 5);
		expect(behind(...at(0, 1))).toEqual([102, 102, 102]);
		const [r, g] = behind(...at(0, -1));
		expect(r).toBeGreaterThan(120);
		expect(r).toBeLessThan(165);
		expect(g).toBeLessThan(110);
		const before = await drawn({ pages: [loose], live: null, keeps: false }, 20);
		expect(red(before(...at(0, -1)))).toBe(true);
	});

	it("draws writing whole, whatever is before it", async () => {
		const page = looseOf(line([-3, -1, 0], [3, -1, 0], { note: true }));
		const behind = await drawn({ pages: [page], live: null, keeps: false }, 5);
		expect(red(behind(...at(0, -1)))).toBe(true);
	});

	it("draws the line in hand over the picture that is kept", async () => {
		const paper = {
			paper: { ...PAPER, picked: true },
			layers: [{ rows: rowsOf(line([-3, 1, 0], [3, 1, 0])), strong: 1 }],
		};
		const live = { page: paper, rows: rowsOf(line([-3, -1, 0], [3, -1, 0])), strong: 1 };
		const look = await drawn({ pages: [paper], live, keeps: true }, 20);
		expect(red(look(...at(0, 1)))).toBe(true);
		expect(red(look(...at(0, -1)))).toBe(true);
		expect(look(...at(5.5, 0))).toEqual([102, 102, 102]);
	});

	/** Drawn once what goes by an order is built, which is asked for by the first frame that needs it. */
	async function drawnEven(look: PencilLook, samples = 1) {
		let built: () => void = () => undefined;
		const even = new Promise<void>((done) => {
			built = done;
		});
		let times = 0;
		let gpu: PencilGpu | null = null;
		await new Promise<void>((ready, failed) => {
			gpu = new PencilGpu(
				d,
				{ format: "rgba8unorm", samples },
				() => (++times === 1 ? ready() : built()),
				(why) => failed(new Error(why)),
			);
		});
		const own = gpu as unknown as PencilGpu;
		await drawn(look, 20, samples, own);
		await even;
		return drawn(look, 20, samples, own);
	}
	/** A line that crosses itself at 0, 0: across, and back over it from above. */
	const crossed = (more: Partial<SketchLine>) => {
		const corners = [
			[-3, 0],
			[2.6, 0],
			[2.6, 2.6],
			[0, 2.6],
			[0, -2.6],
		];
		// Many to a side, so that it is straight between them.
		const points = corners.flatMap(([x, y], i) => {
			const [u, v] = corners[i + 1] ?? [x, y];
			const n = corners[i + 1] ? 12 : 1;
			return Array.from({ length: n }, (_, k) => [
				x + ((u - x) * k) / n,
				y + ((v - y) * k) / n,
				0,
				1,
				0,
			]).flat();
		});
		return keptLine({
			...line([0, 0, 0], [0, 0, 0]),
			points: new Float64Array(points),
			...more,
		});
	};

	it.each([1, 4])(
		"has a highlighter and a wash no darker where they cross themselves, %i samples",
		async (samples) => {
			for (const [kind, wide] of [
				["highlight", 0.8],
				["wash", 1.6],
			] as const) {
				const look = { pages: [looseOf(crossed({ kind, wide }))], live: null, keeps: false };
				const on = await drawnEven(look, samples);
				const [r, g] = on(...at(-1.8, 0));
				const [r2, g2] = on(...at(0, 0));
				// It is there, and it is seen through.
				expect(r, kind).toBeGreaterThan(125);
				expect(g, kind).toBeGreaterThan(5);
				expect(g, kind).toBeLessThan(90);
				expect(Math.abs(r - r2), kind).toBeLessThan(26);
				expect(Math.abs(g - g2), kind).toBeLessThan(26);
			}
		},
	);

	it("draws a layer in many lists as it draws one of them all, to the last pixel", async () => {
		// Washes and highlighters over each other and over the edges, with papers that part them.
		const lines = manyLines(420, 21);
		const own = new LayerRows();
		// As a hand would come to them: some more, some rubbed, some put back.
		own.set(lines.slice(0, 300));
		own.set(lines.filter((_, i) => i % 37 !== 5));
		own.set(lines);
		expect(own.rows.length).toBeGreaterThan(2);
		const papers = (strong: number) => [
			{ paper: { ...PAPER, solid: 0.5, picked: false }, layers: [] },
			{
				paper: { ...PAPER, right: [0, 0, -1] as const, solid: 0.4, picked: false },
				layers: [{ rows: rowsOf(...manyLines(40, 6)), strong }],
			},
		];
		for (const strong of [1, 0.6]) {
			const lookOf = (rows: readonly LineRows[]): PencilLook => ({
				pages: [
					{ paper: null, layers: rows.map((one) => ({ rows: one, strong })) },
					...(papers(strong) as PencilLook["pages"]),
				],
				live: null,
				keeps: false,
			});
			let [others, drawn_] = [0, 0];
			// Once more where they differ. On one test PC (an RTX 2080, 27 Dec 2026)
			// a picture in some thousands lost its later steps, though all that was
			// asked of the GPU was the same to the bit: the steps' block, written
			// just before, had only in part arrived. Drawn again it is right; one of
			// ours that is wrong is as wrong the second time.
			for (let tries = 0; tries < 2 && (tries === 0 || others > 0); tries++) {
				const [one, many] = [
					await drawnEven(lookOf([rowsOf(...lines)])),
					await drawnEven(lookOf(own.rows)),
				];
				[others, drawn_] = [0, 0];
				for (let y = 0; y < H; y++)
					for (let x = 0; x < W; x++) {
						const [p, q] = [one(x, y), many(x, y)];
						if (p.some((v, i) => v !== q[i])) others++;
						if (p.some((v) => v !== 102)) drawn_++;
					}
			}
			expect(others).toBe(0);
			expect(drawn_).toBeGreaterThan(W * H * 0.3);
		}
	});

	it("draws ink of one strength from edge to edge, thin where it is pressed lightly", async () => {
		const points = new Float64Array([-3, 0, 0, 0.05, 0, 3, 0, 0, 1, 0]);
		const ink = line([0, 0, 0], [0, 0, 0], { kind: "ink", wide: 1, points });
		const on = await drawn({ pages: [looseOf(ink)], live: null, keeps: false }, 20);
		expect(on(...at(2.4, 0.3))).toEqual([255, 0, 0]);
		expect(on(...at(-2.4, 0.3))).toEqual([102, 102, 102]);
	});

	it("shows as much of a layer as it is strong, and of the place as it is not faded", async () => {
		const ink = line([-3, 0, 0], [3, 0, 0], { kind: "ink", wide: 1 });
		const page = { paper: null, layers: [{ rows: rowsOf(ink), strong: 0.5 }] };
		const half = await drawn({ pages: [page], live: null, keeps: false }, 20);
		expect(half(...at(0, 0))[0]).toBeGreaterThan(170);
		expect(half(...at(0, 0))[1]).toBeGreaterThan(45);
		const faded = await drawn({ pages: [page], live: null, keeps: false, fade: 0.5 }, 20);
		// Half way from the grey there is to tracing paper.
		expect(faded(...at(0, 2))[0]).toBeGreaterThan(165);
		expect(faded(...at(0, 2))[0]).toBeLessThan(175);
		const none = await drawn({ pages: [], live: null, keeps: false, fade: 0 }, 20);
		expect(none(...at(0, 2))).toEqual([102, 102, 102]);
	});

	it("has gaps in a light pencil's line on a screen of one pixel to one, and hardly any on a fine one", async () => {
		// Twenty pixels across there: ten of the page's on a fine screen.
		const [plain, fine] = [await middleOf(0.13, 0.29, 1.2, 1), await middleOf(0.13, 0.29, 1.2, 2)];
		expect(plain.gaps).toBeGreaterThan(0.5);
		expect(fine.gaps).toBeLessThan(0.05);
		expect(fine.mean).toBeGreaterThan(plain.mean * 1.6);
		// It is a pencil still: no two places of it alike.
		expect(Math.max(...fine.all) - Math.min(...fine.all)).toBeGreaterThan(0.12);
	});

	it("has as little tooth in a thin line on a fine screen as one as thin has on another", async () => {
		const spread = async (wide: number, ratio: number) => {
			const { all, mean } = await middleOf(0.6, 0, wide, ratio);
			return Math.sqrt(all.reduce((sum, v) => sum + (v - mean) ** 2, 0) / all.length) / mean;
		};
		const [plain, fine] = [await spread(0.36, 1), await spread(0.72, 2)];
		expect(Math.abs(plain - fine)).toBeLessThan(0.04);
		// The same line, were it on a screen of one pixel to one.
		expect(await spread(0.72, 1)).toBeGreaterThan(fine);
	});

	it("reads back how far off things are", async () => {
		const gpu = await made();
		const { depth } = place(12.5);
		const read = await gpu.read(depth, 100, 50);
		expect(read?.width).toBe(128);
		expect(read?.depth).toHaveLength(128 * 50);
		expect(read?.depth[999]).toBeCloseTo(depthOf(12.5), 6);
	});

	it("has layers and pages to be drawn from", () => {
		expect(newLayer().lines).toEqual([]);
		expect(pageId()).toBeLessThan(pageId());
	});
});
