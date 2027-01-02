/** What of a drafting tool's edges is in a wall, and where they go in. */

import { describe, expect, it } from "vitest";

import { type At, POSES, type Pose } from "../src/core/sketches/drafting.js";
import { wallsOf } from "../src/extensions/placeEditor/app/sketches/draftWalls.js";

const at = (more: Partial<Pose> = {}): Pose => ({
	...POSES.compass,
	x: 0,
	y: 0,
	a: 0,
	big: 1,
	...more,
});
/** A house that the sheet goes into at x = 1: the further past it, the further behind what is seen. */
const house = ([x]: At) => x - 1;
const last = <T>(all: readonly T[]) => all[all.length - 1];

describe("a tool's edge and a wall", () => {
	it("a circle that goes into a house says where it goes in and where it comes out", () => {
		const { hidden, through } = wallsOf({ round: 3 }, at(), 72, 0.06, house);
		// The stretch goes on over the place the circle is counted from.
		expect(hidden).toHaveLength(1);
		expect(through).toHaveLength(2);
		for (const [x, y] of through) {
			expect(x).toBeGreaterThan(0.95);
			expect(x).toBeLessThan(1.08);
			expect(Math.abs(y)).toBeCloseTo(Math.sqrt(8), 1);
		}
		for (const [x] of hidden[0]) expect(x).toBeGreaterThan(0.95);
		expect(Math.hypot(...hidden[0][0])).toBeCloseTo(3, 6);
		expect(hidden[0][0][1]).toBeCloseTo(-last(hidden[0])[1], 1);
	});

	it("a ruler that ends in a wall goes in once, and is hidden to its end", () => {
		const ruler = { o: [0, 0], d: [1, 0], lo: 0, hi: 4 } as const;
		const { hidden, through } = wallsOf({ ...ruler, o: [0, 0], d: [1, 0] }, at(), 40, 0.06, house);
		expect(through).toHaveLength(1);
		expect(last(hidden[0])[0]).toBeCloseTo(4, 6);
	});

	it("something that stands before it hides it, and is not gone through", () => {
		const post = ([x]: At) => (x > 1 && x < 2 ? 30 : -5);
		const edge = { o: [0, 0] as At, d: [1, 0] as At, lo: 0, hi: 4 };
		const { hidden, through } = wallsOf(edge, at(), 40, 0.06, post);
		expect([hidden.length, through.length]).toEqual([1, 0]);
	});

	it("says nothing of a tool that lies on a wall, or before it", () => {
		for (const behind of [() => 0.02, () => -4, () => Number.NEGATIVE_INFINITY])
			expect(wallsOf({ round: 3 }, at(), 72, 0.06, behind)).toEqual({ hidden: [], through: [] });
	});
});
