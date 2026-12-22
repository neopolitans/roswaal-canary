/**
 * A video's frames read back as NV12 on Dawn (viewport/videoRead.ts): a
 * small frame of known colours, in the canvas's formats, through the pass
 * and the copy, against NV12 worked out here, BT.709 in video range: Y for
 * each pixel from the top row down, then U and V for each 2 × 2. Frames
 * come back in the order asked, never more at once than the reader holds,
 * and only those asked for. Without an adapter the tests are skipped.
 */

import { describe, expect, it } from "vitest";
import {
	Nv12Reader,
	nv12Layout,
	READS_AT_ONCE,
} from "../src/extensions/placeEditor/app/viewport/videoRead.js";
import { dawnGpu } from "./dawnGpu.js";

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

const W = 6;
const H = 4;

/** Each pixel's red, green and blue, 0-255: a ramp across, a colour per row, so no two are alike. */
function picture(): Uint8Array {
	const rgba = new Uint8Array(W * H * 4);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const i = (y * W + x) * 4;
			rgba.set([(x * 50) % 256, [0, 90, 180, 255][y], 255 - x * 40, 255], i);
		}
	return rgba;
}

/** NV12 as the pass is to write it, worked out on the CPU. */
function expected(rgba: Uint8Array): Uint8Array {
	const out = new Uint8Array(nv12Layout({ width: W, height: H }).bytes);
	const c = (i: number) => [rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255];
	const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
	const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
	for (let i = 0; i < W * H; i++) out[i] = byte(16 + 219 * lum(c(i)));
	let at = W * H;
	for (let y = 0; y < H; y += 2)
		for (let x = 0; x < W; x += 2) {
			const four = [y * W + x, y * W + x + 1, (y + 1) * W + x, (y + 1) * W + x + 1].map(c);
			const m = [0, 1, 2].map((k) => four.reduce((s, p) => s + p[k], 0) / 4);
			const l = lum(m);
			out[at++] = byte(128 + (224 * (m[2] - l)) / 1.8556);
			out[at++] = byte(128 + (224 * (m[0] - l)) / 1.5748);
		}
	return out;
}

function frameTexture(d: GPUDevice, format: GPUTextureFormat, rgba: Uint8Array): GPUTexture {
	const texture = d.createTexture({
		size: [W, H],
		format,
		// TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT, as the view's.
		usage: 0x04 | 0x02 | 0x10,
	});
	const data = rgba.slice();
	if (format.startsWith("bgra"))
		for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
	d.queue.writeTexture({ texture }, data, { bytesPerRow: W * 4 }, [W, H]);
	return texture;
}

describe.skipIf(!device)("a video's frames read back as NV12 on Dawn", () => {
	const d = device as GPUDevice;

	for (const format of ["bgra8unorm", "rgba8unorm"] as const)
		it(`is the frame's NV12, top row first, from ${format}`, async () => {
			const rgba = picture();
			const texture = frameTexture(d, format, rgba);
			const got: { bytes: number[]; at: number; ms: number }[] = [];
			const reader = new Nv12Reader({ width: W, height: H }, (bytes, at, ms) =>
				got.push({
					bytes: [...bytes.subarray(0, nv12Layout({ width: W, height: H }).bytes)],
					at,
					ms,
				}),
			);
			// Not asked for: nothing read.
			let encoder = d.createCommandEncoder();
			expect(reader.encode(d, encoder, texture)).toBeNull();
			d.queue.submit([encoder.finish()]);
			reader.ask(12.5);
			expect(reader.pending()).toBe(true);
			encoder = d.createCommandEncoder();
			const sent = reader.encode(d, encoder, texture);
			expect(reader.pending()).toBe(false);
			d.queue.submit([encoder.finish()]);
			sent?.();
			await reader.drain();
			expect(got.length).toBe(1);
			expect(got[0].at).toBe(12.5);
			expect(got[0].ms).toBeGreaterThanOrEqual(0);
			const want = [...expected(rgba)];
			const off = got[0].bytes.map((b, i) => Math.abs(b - want[i]));
			expect(
				Math.max(...off),
				`got ${got[0].bytes.join(",")}\nwant ${want.join(",")}`,
			).toBeLessThanOrEqual(1);
			reader.destroy();
			texture.destroy();
		});

	it("gives frames back in the order asked, holding no more at once than it may", async () => {
		const rgba = picture();
		const texture = frameTexture(d, "bgra8unorm", rgba);
		const order: number[] = [];
		const reader = new Nv12Reader({ width: W, height: H }, (_bytes, at) => order.push(at));
		const sends: (() => void)[] = [];
		for (let i = 0; i < READS_AT_ONCE; i++) {
			expect(reader.free()).toBe(true);
			reader.ask(i);
			const encoder = d.createCommandEncoder();
			const sent = reader.encode(d, encoder, texture);
			d.queue.submit([encoder.finish()]);
			expect(sent).not.toBeNull();
			sends.push(sent as () => void);
		}
		// Every buffer taken: the next frame is not read.
		expect(reader.free()).toBe(false);
		reader.ask(99);
		const encoder = d.createCommandEncoder();
		expect(reader.encode(d, encoder, texture)).toBeNull();
		d.queue.submit([encoder.finish()]);
		for (const s of sends) s();
		await reader.drain();
		expect(order).toEqual([0, 1, 2]);
		expect(reader.free()).toBe(true);
		// A frame smaller than the video's (the view made smaller meanwhile): not read.
		const small = d.createTexture({ size: [4, 4], format: "bgra8unorm", usage: 0x04 | 0x02 });
		reader.ask(100);
		const e2 = d.createCommandEncoder();
		expect(reader.encode(d, e2, small)).toBeNull();
		d.queue.submit([e2.finish()]);
		reader.destroy();
		small.destroy();
		texture.destroy();
	});
});
