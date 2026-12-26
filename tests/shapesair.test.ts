/** Lines for the air among what is there: `shapes/air.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import type { FlowShape, PathShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { isForAir } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { length, sub } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { type Box, camera, clock, event, held, hostOf } from "./shapeshand.js";

const eyeAt = (yaw: number) => camera([40 * Math.sin(yaw), 17, 40 * Math.cos(yaw)], [0, 9, 0]);
const FRONT = eyeAt(0.4);
type See = typeof FRONT;

/** `id` drawn from one place in the world to another, as `see` has them; `still`: and held there. */
function drawn(see: See, boxes: readonly Box[], id: string, from: Vec, to: Vec, still = false) {
	const [a, b] = [see.page(from), see.page(to)];
	const points = Array.from({ length: 45 }, (_, i): [number, number] => [
		a[0] + ((b[0] - a[0]) * i) / 44,
		a[1] + ((b[1] - a[1]) * i) / 44,
	]);
	const line = held(hostOf(boxes, see), points, { id, still });
	const path: FlowShape | null = line.clean ? line.clean.path(true) : line.path(true);
	if (path?.type !== "path") throw new Error(`${id} made nothing`);
	return path;
}
/** How far behind the plane z = `at` anything of it is. */
const before = (path: PathShape, at: number) =>
	Math.min(
		...shapePieces(path).map(
			({ p, x, y, z, s }) =>
				p[2] - (Math.abs(x[2]) * s[0] + Math.abs(y[2]) * s[1] + Math.abs(z[2]) * s[2]) / 2 - at,
		),
	);

beforeEach(() => {
	clock.now = 1000;
});

describe("a line for the air", () => {
	const POSTS: Box[] = [
		{ p: [-8, 7, 4], s: [1.4, 14, 1.4] },
		{ p: [9, 7, -8], s: [1.4, 14, 1.4] },
	];

	it.each(["lantern-string", "bunting", "hanging-cable"])("%s goes from post to post", (id) => {
		for (const still of [false, true]) {
			const { pts } = drawn(FRONT, POSTS, id, [-7.8, 12, 4.7], [8.8, 12, -7.3], still);
			expect(length(sub(pts[0].p, [-7.8, 12, 4.7]))).toBeLessThan(0.6);
			expect(length(sub(pts[pts.length - 1].p, [8.8, 12, -7.3]))).toBeLessThan(0.8);
		}
	});

	it("is as far off as the one end that meets something", () => {
		const begun = drawn(FRONT, POSTS, "lantern-string", [-7.8, 12, 4.7], [2, 11, 0]);
		expect(length(sub(begun.pts[0].p, [-7.8, 12, 4.7]))).toBeLessThan(0.6);
		const ended = drawn(FRONT, POSTS, "lantern-string", [2, 11, 0], [8.8, 12, -7.3]);
		expect(length(sub(ended.pts[ended.pts.length - 1].p, [8.8, 12, -7.3]))).toBeLessThan(0.8);
	});

	const WALL: Box = { p: [0, 8, 0], s: [26, 16, 1] };
	const all = new BrushHand(null).sets
		.flatMap(({ brushes }) => brushes.flatMap((one) => (one.kind ? [] : [one])))
		.filter(isForAir)
		.map(({ id }) => id);

	it.each([0, 0.6, -0.8])("stands clear of a wall it goes along, seen from %s round", (yaw) => {
		expect(all.length).toBeGreaterThan(10);
		for (const id of all)
			for (const still of [false, true]) {
				const path = drawn(eyeAt(yaw), [WALL], id, [-8, 11, 0.5], [8, 11, 0.5], still);
				expect(before(path, 0.5), id).toBeGreaterThan(-0.05);
				expect(before(path, 0.5), id).toBeLessThan(1.5);
			}
	});

	it("goes round what stands out before it", () => {
		const pillar = Array.from(
			{ length: 24 },
			(_, i): Box => ({
				p: [0, 8, 0],
				s: [1.2, 16, 9],
				turn: (i / 24) * Math.PI,
			}),
		);
		for (const still of [false, true]) {
			const { pts } = drawn(eyeAt(0), pillar, "shrine-rope", [-4.2, 9, 0], [4.2, 9, 0], still);
			const inner = pts.slice(1, -1);
			expect(inner.length).toBeGreaterThan(0);
			for (const { p } of inner) expect(Math.hypot(p[0], p[2])).toBeGreaterThan(4.4);
		}
	});

	it("is as it was drawn where there is nothing", () => {
		for (const id of all) {
			const { pts } = drawn(FRONT, [], id, [-8, 11, 0], [8, 9, 0]);
			for (const { p } of pts) expect(length(sub(p, [0, 10, 0])), id).toBeLessThan(14);
		}
	});

	it("stands on Terrain the hand was never over, where there is nothing else to hold it", async () => {
		// Terrain level at 2, and nothing of it behind the line.
		const host = {
			...hostOf([], FRONT),
			terrain: (from: Vec, way: Vec) =>
				Promise.resolve(way[1] < -0.99 ? { t: from[1] - 2, normal: [0, 1, 0] } : null),
		} as never;
		const [a, b] = [FRONT.page([-8, 9, 0]), FRONT.page([8, 9, 0])];
		const points = Array.from({ length: 30 }, (_, i): [number, number] => [
			a[0] + ((b[0] - a[0]) * i) / 29,
			a[1] + ((b[1] - a[1]) * i) / 29,
		]);
		const line = held(host, points.slice(0, 1), { id: "bunting", still: false });
		for (const [x, y] of points.slice(1)) {
			await Promise.resolve();
			await new Promise((done) => setTimeout(done, 0));
			clock.now += 12;
			line.hear(event(x, y));
			line.feed();
		}
		await new Promise((done) => setTimeout(done, 0));
		expect(line.path(true)?.hung?.start).toBeUndefined();
		line.end();
		await new Promise((done) => setTimeout(done, 0));
		const { start, end } = line.path(true)?.hung ?? {};
		for (const grip of [start, end]) {
			expect(grip?.by).toBe("post");
			expect(grip?.p[1]).toBeCloseTo(2, 1);
		}
	});
});
