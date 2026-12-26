/** Lines drawn from far off, whose places lie further apart than the brush is wide (`nearTo` in `app/shapes/drawing.ts`). */

import { describe, expect, it } from "vitest";
import type { PathPoint, PathShape, Vec } from "../src/core/flow/recipe.js";
import { nearTo } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { length, sub } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { type Box, camera, held, hostOf } from "./shapeshand.js";

const long = (pts: readonly PathPoint[]) =>
	pts.reduce((n, q, i) => n + (i ? length(sub(q.p, pts[i - 1].p)) : 0), 0);

describe("a line from far off", () => {
	/** Ground with rows of low tiles on it, and gaps between them. */
	const tiles: Box[] = [{ p: [0, -8, 0], s: [2048, 16, 2048] }];
	for (let x = -300; x <= 300; x += 12)
		for (let z = -300; z <= 300; z += 12) tiles.push({ p: [x, 1, z], s: [8, 2, 8] });
	const host = hostOf(tiles, camera([420, 385, 420], [0, 0, 0]));

	it.each([
		["a circle", 6.4, true],
		["most of one", 5.5, false],
	] as const)("%s over many small tiles stays as large as it was drawn", (_, turns, closed) => {
		const hand = Array.from({ length: 60 }, (_, i): [number, number] => {
			const a = (i / 59) * turns;
			return [500 + Math.cos(a) * 150, 420 + Math.sin(a) * 120];
		});
		const drawing = held(host, hand, { still: false });
		const check = (path: PathShape | null) => {
			expect(path?.closed === true).toBe(closed);
			expect(long(path?.pts ?? [])).toBeGreaterThan(700);
		};
		check(drawing.path());
		drawing.end();
		check(drawing.path(true));
	});

	it("is followed over stretches of any length", () => {
		const at = (x: number): PathPoint => ({ p: [x, 0, 0] as Vec });
		const raw = [0, 40, 41, 160, 161, 200].map(at);
		const close = Array.from({ length: 101 }, (_, i) => at(i * 2));
		expect(nearTo(close, raw, 1, [0, 50, 0])).toHaveLength(101);
		// And with few points on it, as a straight one is laid.
		expect(nearTo([0, 90, 200].map(at), raw, 1, [0, 50, 0])).toHaveLength(3);
	});
});
