/** Where the 3D view's bar stands between the panels (`barRoom.ts`). */

import { describe, expect, it } from "vitest";
import { alongside, roomBeside } from "../src/app/colourPlace.js";
import { barShift } from "../src/extensions/placeEditor/app/barRoom.js";

/** How much of a side a panel of `size` takes, with the gaps beside it. */
const sideTaken = (size: number): number => (size > 0 ? size + 20 : 10);

describe("the bar between the panels", () => {
	it("is in the middle of the view while that is clear of both", () => {
		expect(barShift(600, 1500, 280, 310)).toBe(0);
		expect(barShift(600, 1500, 10, 10)).toBe(0);
	});

	it("goes only as far to a side as it must", () => {
		// 680 wide in 1280, with 280 taken at the left and 310 at the right.
		expect(barShift(680, 1280, 280, 310)).toBe(-10);
		expect(barShift(660, 1280, 10, 330)).toBe(-20);
		expect(barShift(660, 1280, 330, 10)).toBe(20);
	});

	it("is never under a panel, whatever there is of them", () => {
		for (const view of [900, 1280, 1920])
			for (const left of [0, 260, 400])
				for (const right of [0, 290, 420])
					for (const wide of [200, 480, 700]) {
						const [l, r] = [sideTaken(left), sideTaken(right)];
						if (wide > view - l - r) continue;
						const middle = view / 2 + barShift(wide, view, l, r);
						expect(middle - wide / 2).toBeGreaterThanOrEqual(l);
						expect(middle + wide / 2).toBeLessThanOrEqual(view - r);
					}
	});

	it("stays where it was for a few pixels, while that is clear", () => {
		expect(barShift(680, 1280, 280, 310, -18)).toBe(-18);
		expect(barShift(680, 1280, 280, 310, -25)).toBe(-10);
		expect(barShift(600, 1500, 10, 10, -10)).toBe(-10);
		expect(barShift(600, 1500, 10, 10, -40)).toBe(0);
	});

	it("is in the middle of what there is where nothing fits", () => {
		expect(barShift(900, 1000, 300, 100)).toBe(100);
	});
});

describe("a picker over the tools along the foot", () => {
	const ball = { left: 1047, right: 1184, top: 58, bottom: 473 };
	it("goes no further than the ball where it reaches as high, and past it where it does not", () => {
		expect(roomBeside([0, 1194], ball, 58, 1194)).toEqual([0, 1047]);
		expect(roomBeside([0, 1194], ball, 480, 1194)).toEqual([0, 1194]);
		expect(roomBeside([0, 1000], ball, 58, 1194)).toEqual([0, 1000]);
		expect(roomBeside([0, 1194], { ...ball, left: 10, right: 147 }, 58, 1194)).toEqual([147, 1194]);
		expect(roomBeside([0, 1194], null, 58, 1194)).toEqual([0, 1194]);
	});
});

describe("what a picker stands beside", () => {
	const at = (left: number, right: number) => ({ left, right });
	it("is all the columns at that side, and the ball with them", () => {
		const [ball, column, second, far] = [at(1100, 1270), at(1032, 1092), at(960, 1024), at(10, 78)];
		expect(alongside(ball, [ball, column, second, far])).toEqual(at(960, 1270));
		expect(alongside(far, [ball, column, second, far])).toEqual(far);
		// Put away, a column has no width and is nowhere.
		expect(alongside(far, [far, at(0, 0)])).toEqual(far);
	});
});
