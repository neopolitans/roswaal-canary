/** The cells worth filling round a great many parts are found together, and are the same ones. */

import { expect, it } from "vitest";
import {
	boxIndex,
	CELL_PAD,
	cellBlock,
} from "../src/extensions/placeEditor/app/viewport/cellSpans.js";

const rand = (() => {
	let s = 41;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 4294967296;
	};
})();

function boxes(count: number): number[] {
	const out: number[] = [];
	for (let i = 0; i < count; i++) {
		const at = [rand() ** 3 * 700 - 250, rand() ** 3 * 200 - 30, rand() ** 3 * 700 - 250];
		const size = i === 0 ? 900 : i % 60 === 0 ? 40 : 3;
		const half = [rand() * size, rand() * rand() * size * 0.2, rand() * size];
		out.push(...at.map((v, a) => v - half[a]), ...at.map((v, a) => v + half[a]));
	}
	return out;
}

/** Each cell, asked of every box by itself. */
function plain(b: Float32Array, origin: number[], dims: [number, number, number], pad: number) {
	const [nx, ny, nz] = dims;
	const mask = new Uint8Array(nx * ny * nz);
	const range = (i: number, a: number) => [
		Math.max(0, Math.floor((b[i + a] - origin[a]) / 4) - pad),
		Math.min(dims[a] - 1, Math.floor((b[i + 3 + a] - origin[a]) / 4) + pad),
	];
	for (let i = 0; i < b.length; i += 6) {
		const [x, y, z] = [0, 1, 2].map((a) => range(i, a));
		if (x[0] > x[1]) continue;
		for (let v = y[0]; v <= y[1]; v++)
			for (let w = z[0]; w <= z[1]; w++)
				mask.fill(1, (v * nz + w) * nx + x[0], (v * nz + w) * nx + x[1] + 1);
	}
	return mask;
}

it("marks the cells round 200 parts and round 9,000 as each part asked by itself does", () => {
	const dims: [number, number, number] = [98, 40, 98];
	let least = Infinity;
	for (const count of [200, 9000, 20_000])
		for (const origin of [
			[-196, -40, -196],
			[210.5, 3.25, -430],
			[-600, -170, 100],
		]) {
			const own = new Float32Array(boxes(count));
			const block = cellBlock(boxIndex(own), origin, dims, 4, CELL_PAD);
			const mask = plain(own, origin, dims, CELL_PAD);
			expect(Buffer.compare(block.mask, mask)).toBe(0);
			expect(block.marked).toBe(mask.reduce((a, v) => a + v, 0));
			least = Math.min(least, mask.length - block.marked);
			block.spans.forEach((span, y) => {
				const at: number[][] = [];
				for (let z = 0; z < dims[2]; z++)
					for (let x = 0; x < dims[0]; x++)
						if (mask[(y * dims[2] + z) * dims[0] + x]) at.push([x, z]);
				const across = (a: number) => at.map((p) => p[a]);
				expect(span).toEqual(
					at.length === 0
						? null
						: {
								x0: Math.min(...across(0)),
								z0: Math.min(...across(1)),
								x1: Math.max(...across(0)),
								z1: Math.max(...across(1)),
							},
				);
			});
		}
	// None of the blocks is all marked, which would say little.
	expect(least).toBeGreaterThan(1000);
});
