/**
 * Parts under a pixel left out of the camera's passes (smallParts.ts): the
 * chunks sorted by size they are left out by, and when a chunk goes.
 */

import { describe, expect, it } from "vitest";
import {
	CHUNK_CELL,
	CHUNK_MOST,
	chunkRows,
	cutChunks,
	SIZE_CLASSES,
} from "../src/extensions/placeEditor/app/viewport/culling.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { chunkSmall, rowSizes } from "../src/extensions/placeEditor/app/viewport/smallParts.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

const PLASTIC = MATERIALS.findIndex((m) => m.name === "SmoothPlastic");
const NEON = MATERIALS.findIndex((m) => m.name === "Neon");

/** Rows of boxes: a size, a place and a material each. */
function rows(parts: { size: number[]; at: number[]; look?: number }[]): Float32Array {
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	parts.forEach(({ size, at, look }, i) => {
		const o = i * SCENE_STRIDE;
		data[o] = size[0];
		data[o + 4] = size[1];
		data[o + 8] = size[2];
		data.set(at, o + 9);
		words[o + 13] = 100 + i;
		words[o + 14] = look ?? PLASTIC;
	});
	return data;
}

/** Many parts of all sizes over a few cells. */
const many = rows(
	Array.from({ length: 900 }, (_, i) => ({
		size: [0.1 * (1 + (i % 7)), 0.2, [0.4, 0.9, 1.7, 3, 30][i % 5]],
		at: [(i * 37) % 90, (i * 13) % 40, (i * 53) % 90],
		look: i % 50 === 0 ? NEON : PLASTIC,
	})),
);
const byId = (data: Float32Array, count: number) => {
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	return Array.from({ length: count }, (_, i) => words[i * SCENE_STRIDE + 13]);
};

describe("chunks sorted by size", () => {
	const sizeOf = rowSizes(many);
	const sorted = chunkRows(many, 900, CHUNK_CELL, CHUNK_MOST, sizeOf);

	it("hold every part once, each chunk of one size class with its largest", () => {
		expect(byId(sorted.data, 900).sort((a, b) => a - b)).toEqual(byId(many, 900));
		expect(sorted.chunks.reduce((n, c) => n + c.count, 0)).toBe(900);
		const now = rowSizes(sorted.data);
		const classOf = (size: number) => SIZE_CLASSES.filter((up) => size > up).length;
		let last = 0;
		for (const c of sorted.chunks) {
			const sizes = Array.from({ length: c.count }, (_, i) => now(c.first + i));
			expect(c.size).toBe(Math.max(...sizes));
			const held = new Set(sizes.map(classOf));
			expect(held.size).toBe(1);
			// The classes one after another, so those left out lie together.
			const [own] = held;
			expect(own).toBeGreaterThanOrEqual(last);
			last = own;
		}
	});

	it("are as they were, with no sizes, where none are asked for", () => {
		const plain = chunkRows(many, 900);
		expect(plain.chunks.every((c) => !("size" in c))).toBe(true);
	});

	it("keep their size when cut for a drag", () => {
		const marked = new Uint8Array(900);
		marked[sorted.chunks[0].first] = 1;
		const { chunks, own } = cutChunks(sorted.chunks, sorted.data, marked);
		expect(own).toHaveLength(1);
		expect(own[0].size).toBe(sorted.chunks[0].size);
		expect(chunks.every((c) => c.size !== undefined)).toBe(true);
	});
});

describe("a chunk left out", () => {
	const height = 1080;
	const fov = (70 * Math.PI) / 180;
	const scale = height / 2 / Math.tan(fov / 2);
	const from = (z: number) =>
		multiply(perspective(fov, 16 / 9, 0.5, 40000, true, true), lookAt([0, 0, z], [0, 0, 0]));
	const one = (size: number[], look?: number) => {
		const data = rows([{ size, at: [0, 0, 0], look }]);
		return chunkRows(data, 1, CHUNK_CELL, CHUNK_MOST, rowSizes(data)).chunks[0];
	};

	it("goes once its largest part is under a pixel long, and not before", () => {
		// A stud is a pixel 771 studs away at this size and field of view.
		const chunk = one([1, 0.2, 0.2]);
		expect(chunkSmall(chunk, from(700), scale)).toBe(false);
		expect(chunkSmall(chunk, from(800), scale)).toBe(true);
		// Twice as many pixels, twice as far.
		expect(chunkSmall(chunk, from(800), scale * 2)).toBe(false);
		// By its longest side: a long thin rail stays.
		expect(chunkSmall(one([20, 0.1, 0.1]), from(800), scale)).toBe(false);
	});

	it("never goes with the eye in it, for Neon, or without sizes", () => {
		expect(chunkSmall(one([0.05, 0.05, 0.05]), from(0.2), scale)).toBe(false);
		expect(chunkSmall(one([0.05, 0.05, 0.05], NEON), from(5000), scale)).toBe(false);
		const data = rows([{ size: [0.05, 0.05, 0.05], at: [0, 0, 0] }]);
		expect(chunkSmall(chunkRows(data, 1).chunks[0], from(5000), scale)).toBe(false);
	});
});
