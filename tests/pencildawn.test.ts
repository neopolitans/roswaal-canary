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
	LineRows,
	type PencilFrame,
	type PencilLook,
} from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { PencilGpu } from "../src/extensions/placeEditor/app/viewport/pencilGpu.js";
import { dawnGpu } from "./dawnGpu.js";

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

const line = (from: number[], to: number[]): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#ff0000",
		wide: 0.6,
		strong: 1,
		points: new Float64Array([...from, 1, 0, ...to, 1, 0]),
	});
const rowsOf = (...lines: SketchLine[]) => {
	const rows = new LineRows();
	rows.set(lines);
	return rows;
};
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
	async function drawn(look: PencilLook, wall: number, samples = 1) {
		const gpu = await made(samples);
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
			gpu.draw(encoder, kept, depth, look, frame);
			gpu.over(encoder, colour.createView(), depth, look, frame);
		} else gpu.draw(encoder, colour.createView(), depth, look, frame);
		d.queue.submit([encoder.finish()]);
		expect((await d.popErrorScope())?.message).toBeUndefined();
		return pixels(colour);
	}
	const red = ([r, g, b]: number[]) => r > 180 && g < 60 && b < 60;

	for (const samples of [1, 4])
		it(`draws a paper and the line on it before a wall, ${samples} samples a pixel`, async () => {
			const rows = rowsOf(line([-3, 1, 0], [3, 1, 0]));
			const look = {
				pages: [{ paper: { ...PAPER, picked: false }, rows }],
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
		const paper = { paper: { ...PAPER, picked: false }, rows };
		const loose = { paper: null, rows: rowsOf(line([-3, -1, 0], [3, -1, 0])) };
		const behind = await drawn({ pages: [paper, loose], live: null, keeps: false }, 5);
		expect(behind(...at(0, 1))).toEqual([102, 102, 102]);
		const [r, g] = behind(...at(0, -1));
		expect(r).toBeGreaterThan(120);
		expect(r).toBeLessThan(165);
		expect(g).toBeLessThan(110);
		const before = await drawn({ pages: [loose], live: null, keeps: false }, 20);
		expect(red(before(...at(0, -1)))).toBe(true);
	});

	it("draws the line in hand over the picture that is kept", async () => {
		const paper = { paper: { ...PAPER, picked: true }, rows: rowsOf(line([-3, 1, 0], [3, 1, 0])) };
		const live = { page: paper, rows: rowsOf(line([-3, -1, 0], [3, -1, 0])) };
		const look = await drawn({ pages: [paper], live, keeps: true }, 20);
		expect(red(look(...at(0, 1)))).toBe(true);
		expect(red(look(...at(0, -1)))).toBe(true);
		expect(look(...at(5.5, 0))).toEqual([102, 102, 102]);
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
