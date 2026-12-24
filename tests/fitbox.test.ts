/** Fit all's distance (`fitBox.ts`): the whole of a box in the picture, from any side, and no farther than it need be. */

import { describe, expect, it } from "vitest";
import { boxesTogether, fitDistance } from "../src/extensions/placeEditor/app/viewport/fitBox.js";

describe("the distance that frames a box", () => {
	const TAN = Math.tan((70 * Math.PI) / 360);
	/** How far out of the picture's middle the box's farthest corner is: 1 at its edge. */
	const reach = (
		box: { low: number[]; high: number[] },
		yaw: number,
		pitch: number,
		aspect: number,
	) => {
		const dist = fitDistance(box, { yaw, pitch }, TAN, aspect);
		const back = [
			Math.cos(pitch) * Math.sin(yaw),
			Math.sin(pitch),
			Math.cos(pitch) * Math.cos(yaw),
		];
		const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
		const up = [
			back[1] * right[2] - back[2] * right[1],
			back[2] * right[0] - back[0] * right[2],
			back[0] * right[1] - back[1] * right[0],
		];
		let most = 0;
		for (let i = 0; i < 8; i++) {
			const c = box.low.map((v, a) => ((i >> a) & 1 ? 1 : -1) * ((box.high[a] - v) / 2));
			const dot = (v: number[]) => v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
			const depth = dist - dot(back);
			expect(depth).toBeGreaterThan(0);
			most = Math.max(
				most,
				Math.abs(dot(right)) / (depth * TAN * aspect),
				Math.abs(dot(up)) / (depth * TAN),
			);
		}
		return most;
	};

	it("has every corner in view, with one near the edge", () => {
		for (const box of [
			{ low: [-1022, -126, -1022], high: [1022, 126, 1022] },
			{ low: [0, 0, 0], high: [10, 400, 10] },
			{ low: [5, 5, 5], high: [6, 7, 900] },
		])
			for (const yaw of [0, 0.7, 2.5, -1.9])
				for (const pitch of [-1.2, 0, 0.4, 1.5])
					for (const aspect of [0.5, 1, 16 / 9]) {
						const at = reach(box, yaw, pitch, aspect);
						expect(at).toBeLessThanOrEqual(1);
						expect(at).toBeGreaterThan(0.9);
					}
	});

	it("takes two boxes as the one round both", () => {
		expect(
			boxesTogether({ low: [0, 1, 2], high: [3, 4, 5] }, { low: [-1, 2, 0], high: [1, 9, 1] }),
		).toEqual({ low: [-1, 1, 0], high: [3, 9, 5] });
	});
});
