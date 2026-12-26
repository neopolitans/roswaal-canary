/** A size dragged on its number, and typed: `shapes/sizeDrag.ts`. */

import { describe, expect, it } from "vitest";
import { SizeDrag, sizeTyped } from "../src/extensions/placeEditor/app/shapes/sizeDrag.js";
import { WIDTHS } from "../src/extensions/placeEditor/app/shapes/sizes.js";

const from = { x: 100, y: 50 };

describe("a size dragged sideways", () => {
	it("is a press until it has moved, and then goes on from where it was", () => {
		const drag = new SizeDrag(2, WIDTHS, 160, from);
		expect(drag.move(103, 50, false)).toBeNull();
		expect(drag.moved).toBe(false);
		expect(drag.move(106, 50, false)).toBeGreaterThan(2);
		expect(drag.move(100, 50, false)).toBeCloseTo(2, 1);
	});

	it("goes to its ends and no further, and comes back from them at once", () => {
		const drag = new SizeDrag(2, WIDTHS, 160, from);
		expect(drag.move(900, 50, false)).toBe(20);
		expect(drag.move(880, 50, false)).toBeLessThan(20);
		expect(drag.move(-900, 50, false)).toBe(0.05);
	});

	it("is finer further away, or with Shift, and slow moves add up", () => {
		const coarse = new SizeDrag(2, WIDTHS, 160, from).move(140, 50, false) ?? 0;
		const away = new SizeDrag(2, WIDTHS, 160, from);
		const fine = away.move(140, 120, false) ?? 0;
		expect(away.fine).toBe(true);
		expect(fine).toBeLessThan(coarse);
		expect(new SizeDrag(2, WIDTHS, 160, from).move(140, 50, true)).toBe(fine);
		const slow = new SizeDrag(2, WIDTHS, 160, from);
		let last = 0;
		for (let x = 101; x <= 140; x++) last = slow.move(x, 120, false) ?? last;
		expect(last).toBeCloseTo(fine, 1);
	});
});

describe("a size typed", () => {
	it("takes a comma, keeps within what there is, and refuses what is no size", () => {
		expect(sizeTyped("2,5", WIDTHS)).toBe(2.5);
		expect(sizeTyped("400", WIDTHS)).toBe(20);
		expect(sizeTyped("0.001", WIDTHS)).toBe(0.05);
		expect(sizeTyped("wide", WIDTHS)).toBeNull();
		expect(sizeTyped("-3", WIDTHS)).toBeNull();
	});
});
