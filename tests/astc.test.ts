/**
 * Decals and Textures compressed on the GPU (astc.ts): the encoder run on
 * Dawn, its blocks read back and decoded here, by the ASTC specification's
 * rules for the two block kinds it writes, against the image it was given.
 * Dawn on a desktop has no ASTC textures to sample, so the blocks are
 * decoded on the CPU; the decoder below was checked once against an
 * independent one (canary.297). Without an adapter the tests are skipped.
 */

import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	ASTC_ENCODE,
	ASTC_UNIFORM_STEP,
	astcFits,
	astcLayout,
} from "../src/extensions/placeEditor/app/viewport/astc.js";
import { dawnGpu } from "./dawnGpu.js";

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn(): Promise<GPUDevice | null> {
	try {
		const { create, globals } = await import("webgpu");
		Object.assign(globalThis, globals);
		const gpu = await dawnGpu(create, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		const device = (await adapter?.requestDevice()) ?? null;
		held.push(device);
		return device;
	} catch {
		return null;
	}
}
const device = await dawn();

/** The bits of a 16-byte block, lowest first. */
function blockBits(block: Uint8Array): (pos: number, n: number) => number {
	return (pos, n) => {
		let v = 0;
		for (let k = 0; k < n; k++) {
			const b = pos + k;
			v |= ((block[b >> 3] >> (b & 7)) & 1) << k;
		}
		return v;
	};
}

/** A weight's 0 to 64 from its bits, as the specification unquantises a range of whole bits. */
function unquantWeight(q: number, bits: number): number {
	let w = 0;
	for (let shift = 6 - bits; shift > -bits; shift -= bits)
		w |= shift >= 0 ? q << shift : q >> -shift;
	return w > 32 ? w + 1 : w;
}

/**
 * A block of the two kinds the encoder writes, decoded to sixteen RGBA
 * texels: a 4 x 4 grid, one plane and one partition, colour endpoint mode 8
 * or 12 with 8-bit endpoints, weights of 3 or 2 bits. Throws for another.
 */
export function decodeBlock(block: Uint8Array): number[][] {
	const get = blockBits(block);
	const mode = get(0, 11);
	const kinds: Record<number, { cem: number; bits: number }> = {
		83: { cem: 8, bits: 3 },
		66: { cem: 12, bits: 2 },
	};
	const kind = kinds[mode];
	if (!kind) throw new Error(`block mode ${mode}`);
	if (get(11, 2) !== 0) throw new Error("partitions");
	const cem = get(13, 4);
	if (cem !== kind.cem) throw new Error(`endpoint mode ${cem}`);
	const n = cem === 8 ? 6 : 8;
	const v: number[] = [];
	for (let i = 0; i < n; i++) v.push(get(17 + 8 * i, 8));
	let e0 = [v[0], v[2], v[4], cem === 12 ? v[6] : 255];
	let e1 = [v[1], v[3], v[5], cem === 12 ? v[7] : 255];
	if (v[1] + v[3] + v[5] < v[0] + v[2] + v[4]) {
		// Blue contraction, endpoints swapped.
		const c = (e: number[]) => [(e[0] + e[2]) >> 1, (e[1] + e[2]) >> 1, e[2], e[3]];
		[e0, e1] = [c(e1), c(e0)];
	}
	const out: number[][] = [];
	for (let i = 0; i < 16; i++) {
		let q = 0;
		for (let k = 0; k < kind.bits; k++) q |= get(127 - (i * kind.bits + k), 1) << k;
		const w = unquantWeight(q, kind.bits);
		out.push(
			e0.map((a, ch) => {
				const c0 = a * 257;
				const c1 = e1[ch] * 257;
				return Math.floor((c0 * (64 - w) + c1 * w + 32) / 64) >> 8;
			}),
		);
	}
	return out;
}

/** A test image: smooth colour, a hard edge, noise, and a see-through border a decal has. */
function testImage(w: number, h: number): Uint8Array {
	const px = new Uint8Array(w * h * 4);
	let seed = 7;
	const rand = () => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			const edge = x > w / 2 ? 80 : 0;
			px[i] = Math.min(255, (x / w) * 200 + edge);
			px[i + 1] = Math.min(255, (y / h) * 180 + rand() * 30);
			px[i + 2] = 255 - (x / w) * 120 - edge;
			const border = x < 8 || y < 8;
			px[i + 3] = border ? Math.min(255, (x + y) * 16) : 255;
		}
	return px;
}

/** Each level of `px` (w x h), each texel the average of its four above, as the view's mips. */
function levelsOf(
	px: Uint8Array,
	w: number,
	h: number,
): { px: Uint8Array; w: number; h: number }[] {
	const out = [{ px, w, h }];
	while (out[out.length - 1].w > 1 || out[out.length - 1].h > 1) {
		const a = out[out.length - 1];
		const nw = Math.max(1, a.w >> 1);
		const nh = Math.max(1, a.h >> 1);
		const b = new Uint8Array(nw * nh * 4);
		for (let y = 0; y < nh; y++)
			for (let x = 0; x < nw; x++)
				for (let c = 0; c < 4; c++) {
					let s = 0;
					for (let d = 0; d < 4; d++) {
						const sx = Math.min(a.w - 1, x * 2 + (d & 1));
						const sy = Math.min(a.h - 1, y * 2 + (d >> 1));
						s += a.px[(sy * a.w + sx) * 4 + c];
					}
					b[(y * nw + x) * 4 + c] = Math.round(s / 4);
				}
		out.push({ px: b, w: nw, h: nh });
	}
	return out;
}

describe.skipIf(!device)("ASTC compression of Decals and Textures", () => {
	it("knows which sizes are whole blocks, and lays each level out for a copy", () => {
		expect(astcFits(1024, 512)).toBe(true);
		expect(astcFits(300, 200)).toBe(true);
		expect(astcFits(302, 200)).toBe(false);
		expect(astcFits(2, 2)).toBe(false);
		const { levels, bytes } = astcLayout(64, 32, 7);
		expect(levels.map((l) => l.blocks)).toEqual([
			[16, 8],
			[8, 4],
			[4, 2],
			[2, 1],
			[1, 1],
			[1, 1],
			[1, 1],
		]);
		for (const l of levels) {
			expect(l.offset % 256).toBe(0);
			expect(l.rowBytes % 256).toBe(0);
			expect(l.rowBytes).toBeGreaterThanOrEqual(l.blocks[0] * 16);
		}
		expect(bytes).toBe(levels.reduce((s, l) => s + l.rowBytes * l.blocks[1], 0));
	});

	it("decodes to the image it was given, every level, near enough to see no difference", async () => {
		const d = device as GPUDevice;
		const w = 64;
		const h = 32;
		const levels = levelsOf(testImage(w, h), w, h);
		const texture = d.createTexture({
			size: [w, h],
			format: "rgba8unorm",
			mipLevelCount: levels.length,
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
		});
		levels.forEach((l, level) =>
			d.queue.writeTexture({ texture, mipLevel: level }, l.px, { bytesPerRow: l.w * 4 }, [
				l.w,
				l.h,
			]),
		);
		const module = d.createShaderModule({ code: ASTC_ENCODE });
		const info = await module.getCompilationInfo();
		expect(info.messages.filter((m) => m.type === "error").map((m) => m.message)).toEqual([]);
		const layout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: GPUShaderStage.COMPUTE, texture: {} },
				{ binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
				{
					binding: 2,
					visibility: GPUShaderStage.COMPUTE,
					buffer: { type: "uniform", hasDynamicOffset: true },
				},
			],
		});
		const pipe = await d.createComputePipelineAsync({
			layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
			compute: { module, entryPoint: "encode" },
		});
		const plan = astcLayout(w, h, levels.length);
		const out = d.createBuffer({
			size: plan.bytes,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
		});
		const uniform = d.createBuffer({
			size: ASTC_UNIFORM_STEP * plan.levels.length,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});
		for (const l of plan.levels)
			d.queue.writeBuffer(
				uniform,
				l.level * ASTC_UNIFORM_STEP,
				new Uint32Array([l.blocks[0], l.blocks[1], l.rowBytes / 4, l.level, l.offset / 4, 0, 0, 0]),
			);
		const group = d.createBindGroup({
			layout,
			entries: [
				{ binding: 0, resource: texture.createView() },
				{ binding: 1, resource: { buffer: out } },
				{ binding: 2, resource: { buffer: uniform, size: 32 } },
			],
		});
		const read = d.createBuffer({
			size: plan.bytes,
			usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
		});
		const encoder = d.createCommandEncoder();
		const pass = encoder.beginComputePass();
		pass.setPipeline(pipe);
		for (const l of plan.levels) {
			pass.setBindGroup(0, group, [l.level * ASTC_UNIFORM_STEP]);
			pass.dispatchWorkgroups(Math.ceil(l.blocks[0] / 8), Math.ceil(l.blocks[1] / 8));
		}
		pass.end();
		encoder.copyBufferToBuffer(out, 0, read, 0, plan.bytes);
		d.queue.submit([encoder.finish()]);
		await read.mapAsync(GPUMapMode.READ);
		const bytes = new Uint8Array(read.getMappedRange().slice(0));
		read.unmap();
		// For a check against another decoder: the first level's blocks, in rows.
		if (process.env.ASTC_DUMP) {
			const l = plan.levels[0];
			const rows: Uint8Array[] = [];
			for (let y = 0; y < l.blocks[1]; y++)
				rows.push(
					bytes.slice(l.offset + y * l.rowBytes, l.offset + y * l.rowBytes + l.blocks[0] * 16),
				);
			writeFileSync(process.env.ASTC_DUMP, Buffer.concat(rows));
			writeFileSync(`${process.env.ASTC_DUMP}.rgba`, levels[0].px);
		}
		let opaque = 0;
		let alpha = 0;
		for (const l of plan.levels) {
			const src = levels[l.level];
			let sum = 0;
			let worst = 0;
			let count = 0;
			for (let by = 0; by < l.blocks[1]; by++)
				for (let bx = 0; bx < l.blocks[0]; bx++) {
					const at = l.offset + by * l.rowBytes + bx * 16;
					const block = bytes.slice(at, at + 16);
					const mode = block[0] | ((block[1] & 7) << 8);
					if (mode === 83) opaque++;
					else alpha++;
					const texels = decodeBlock(block);
					for (let i = 0; i < 16; i++) {
						const x = bx * 4 + (i & 3);
						const y = by * 4 + (i >> 2);
						if (x >= src.w || y >= src.h) continue;
						for (let c = 0; c < 4; c++) {
							const e = Math.abs(texels[i][c] - src.px[(y * src.w + x) * 4 + c]);
							sum += e;
							worst = Math.max(worst, e);
							count++;
						}
					}
				}
			// The first level off by about 1.7 of 255 on average, its worst
			// channel by 24 (canary.297); the next by about 3. The smallest
			// levels hold the whole image's colour and alpha in a block or two,
			// which one line of colours cannot follow (mean 16-20 at 8 x 4 and
			// 4 x 2 texels here): they show only where an image is a few pixels
			// on the screen.
			const [mean, most] = l.level === 0 ? [2.5, 40] : l.level === 1 ? [4, 48] : [25, 96];
			expect(sum / count, `level ${l.level}`).toBeLessThan(mean);
			expect(worst, `level ${l.level}`).toBeLessThan(most);
		}
		// Both kinds of block were written.
		expect(opaque).toBeGreaterThan(0);
		expect(alpha).toBeGreaterThan(0);
	});

	it("unquantises weights as the specification's bit replication does", () => {
		expect([0, 1, 2, 3, 4, 5, 6, 7].map((q) => unquantWeight(q, 3))).toEqual([
			0, 9, 18, 27, 37, 46, 55, 64,
		]);
		expect([0, 1, 2, 3].map((q) => unquantWeight(q, 2))).toEqual([0, 21, 43, 64]);
	});
});
