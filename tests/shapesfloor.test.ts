/** The grid shapes are drawn over, as a floor: `shapes/floor.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import type { PathShape } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import type { Follow } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { type Box, brush, camera, clock, held, hostOf, made, round, uneven } from "./shapeshand.js";

/** From the side, from above, and from just over the floor. */
const VIEWS = {
	side: camera([10, 14, 38], [0, 6, 0]),
	above: camera([0, 40, 8], [0, 0, 0]),
	low: camera([0, 6, 40], [0, 4, 0]),
};
type View = keyof typeof VIEWS;
const across = (y: number, by = 40): [number, number][] =>
	Array.from({ length: 40 }, (_, i) => [250 + i * 13, y + (i / 39) * by]);

const under = (path: PathShape) =>
	Math.min(
		...shapePieces(path).map(
			({ p, x, y, z, s }) =>
				p[1] - (Math.abs(x[1]) * s[0] + Math.abs(y[1]) * s[1] + Math.abs(z[1]) * s[2]) / 2,
		),
	);
const spread = ({ pts, o }: PathShape) => {
	const all = pts.map(({ p }) => p[1] + (o?.[1] ?? 0));
	return { low: Math.min(...all), high: Math.max(...all) };
};
const drawn = (
	view: View,
	id: string,
	points: [number, number][],
	{ follow = "auto" as Follow, boxes = [] as Box[], grid = 0 as number | null } = {},
): PathShape => {
	const line = held(hostOf(boxes, VIEWS[view], grid), points, { id, follow, still: false });
	const path = line.path(true);
	if (!path) throw new Error(`${id} made nothing`);
	return path;
};

const all = new BrushHand(null).sets.flatMap(({ brushes }) =>
	brushes.flatMap((one) => (one.kind ? [] : [one])),
);

beforeEach(() => {
	clock.now = 1000;
});

describe("a brush for the ground", () => {
	it("lies on the grid it is begun on, and not in it", () => {
		const ground = all.filter((one) => one.ground);
		expect(ground.length).toBeGreaterThan(20);
		for (const { id } of ground) {
			const path = drawn("side", id, across(600));
			expect(under(path), id).toBeGreaterThan(-0.03);
			const { low, high } = spread(path);
			expect(high - low, id).toBeLessThan(0.5);
			// A pier stands on its posts.
			expect(high, id).toBeLessThan(4);
		}
	}, 30_000);

	it.each(["side", "above", "low"] as const)("held, is a round path from the %s", (view) => {
		const high = { side: 0.4, above: 1, low: 0.2 }[view];
		const line = held(hostOf([], VIEWS[view], 0), round(500, 560, 150, high), { id: "paving" });
		expect(line.clean?.name).toBe("Circle");
		const path = made(line);
		expect(uneven(path)).toBeLessThan(1.05);
		expect(under(path)).toBeGreaterThan(-0.03);
		expect(spread(path).high).toBeLessThan(1);
	});

	it("goes up a step, and past what stands in its way", () => {
		const { page } = VIEWS.side;
		const to = [-12, 12].map((x) => page([x, 0, 0]));
		const line = Array.from({ length: 50 }, (_, i): [number, number] => [
			to[0][0] + ((to[1][0] - to[0][0]) * i) / 49,
			to[0][1] + ((to[1][1] - to[0][1]) * i) / 49,
		]);
		const step: Box = { p: [6, 0.5, 0], s: [6, 1, 12] };
		const post: Box = { p: [-4, 6, 3], s: [2, 12, 2] };
		const path = drawn("side", "gravel-path", line, { boxes: [step, post] });
		const { high } = spread(path);
		expect(high).toBeGreaterThan(0.9);
		expect(high).toBeLessThan(2);
	});

	it("goes on to the floor from a low step it is begun on, and stays on a post", () => {
		const { page } = VIEWS.side;
		const step: Box = { p: [-10, 0.25, 0], s: [4, 0.5, 8] };
		const from = page([-10, 0.5, 0]);
		const to = page([8, 0, 0]);
		const line = Array.from({ length: 40 }, (_, i): [number, number] => [
			from[0] + ((to[0] - from[0]) * i) / 39,
			from[1] + ((to[1] - from[1]) * i) / 39,
		]);
		const { pts } = drawn("side", "paving", line, { boxes: [step] });
		expect(pts[0].p[1]).toBeGreaterThan(0.45);
		expect(pts[pts.length - 1].p[1]).toBeLessThan(0.4);
		for (const { n } of pts) expect(n?.[1]).toBeGreaterThan(0.8);
		const post: Box = { p: [0, 6, 0], s: [6, 12, 6] };
		const up = [3, 5, 7, 9].map((y) => page([0, y, 3]));
		const { low } = spread(drawn("side", "moss", up, { boxes: [post] }));
		expect(low).toBeGreaterThan(2.5);
	});

	it("is drawn in the air where that is chosen, and where no grid is shown", () => {
		for (const more of [{ follow: "off" as Follow }, { grid: null }]) {
			const { low, high } = spread(drawn("side", "paving", across(500, 90), more));
			expect(high - low).toBeGreaterThan(2);
		}
	});
});

describe("any other brush", () => {
	it("faces the viewer, and has nothing under the grid", () => {
		for (const { id } of all.filter((one) => !one.ground)) {
			const path = drawn("side", id, across(560, 60));
			expect(under(path), id).toBeGreaterThan(-0.03);
		}
		const { low, high } = spread(drawn("side", "silk", across(560, 60)));
		expect(high - low).toBeGreaterThan(1.5);
	}, 30_000);

	it("lies on the grid where that is chosen", () => {
		const { low, high } = spread(drawn("side", "silk", across(560, 60), { follow: "on" }));
		expect(high - low).toBeLessThan(0.3);
		expect(high).toBeLessThan(0.6);
	});

	it("is known by the brush, which says whether it is for the ground", () => {
		expect([brush("paving").ground, brush("silk").ground]).toEqual([true, undefined]);
	});
});
