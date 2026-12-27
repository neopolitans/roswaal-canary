/** See-through parts are sorted as they always were, the farthest first, those as far off in their own order. */

import { expect, it } from "vitest";
import { backToFront } from "../src/extensions/placeEditor/app/viewport/view.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

it("puts the same rows in the same places as a sort by distance", () => {
	let s = 9;
	const rand = () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 4294967296;
	};
	for (const count of [0, 1, 7, 3000, 500]) {
		const from = new Float32Array(count * SCENE_STRIDE);
		const words = new Uint32Array(from.buffer);
		for (let i = 0; i < words.length; i++) words[i] = Math.floor(rand() * 4294967296);
		for (let i = 0; i < count; i++)
			for (let a = 9; a < 12; a++) {
				const v = (rand() - 0.5) * 10 ** Math.floor(rand() * 5);
				// Many as far off as each other.
				from[i * SCENE_STRIDE + a] = i % 3 ? Math.round(v / 50) * 50 : v;
			}
		for (const eye of [
			[0, 0, 0],
			[12.5, 300, -4000.25],
		]) {
			const away = (i: number) =>
				Math.fround(
					[9, 10, 11].reduce((sum, w, a) => sum + (from[i * SCENE_STRIDE + w] - eye[a]) ** 2, 0),
				);
			const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => away(b) - away(a));
			const want = order.flatMap((i) => [
				...words.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE),
			]);
			const out = new Float32Array(count * SCENE_STRIDE);
			backToFront(from, count, eye, out);
			expect([...new Uint32Array(out.buffer)]).toEqual(want);
		}
	}
});
