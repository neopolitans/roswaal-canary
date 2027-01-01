/** F's size by how far the hand is from the middle of the circle, as the hand knows it from elsewhere (May, 1 Jan 2027). */
import { describe, expect, it } from "vitest";

import { middleBeside, sizeRound } from "../src/extensions/placeEditor/app/shapes/sizeRound.js";
import type { SizeOf } from "../src/extensions/placeEditor/app/shapes/sizeWords.js";

const PLAIN = { fine: false, round: false };
const brush = (value: number, more: Partial<SizeOf> = {}): SizeOf => ({
	...{ label: "Size", value, range: [1, 160] as const, unit: "pixels" },
	...{ onChange: () => undefined, onEnd: () => undefined },
	...more,
});

describe("a size round the hand", () => {
	it("is what it was where the hand begins, smaller all the way in, and larger out", () => {
		for (const was of [1, 4, 22, 60, 160]) {
			const size = sizeRound(brush(was));
			const { from } = size;
			expect(size.to(from, PLAIN).value, `${was}`).toBe(was);
			let last = was;
			for (let i = 20; i >= 0; i--) {
				const { value } = size.to((from * i) / 20, PLAIN);
				expect(value).toBeLessThanOrEqual(last);
				last = value;
			}
			// In the middle it is the least there is.
			expect(last).toBe(1);
			expect(size.to(from, PLAIN).value).toBe(was);
			expect(size.to(2000, PLAIN).value).toBe(160);
		}
	});
	it("has a large brush's own edge under the hand, and begins further out from a small one", () => {
		const large = sizeRound(brush(120));
		expect([large.exact, large.from]).toEqual([true, 60]);
		expect(large.to(40, PLAIN).value).toBe(80);
		const small = sizeRound(brush(4));
		expect(small.exact).toBe(false);
		expect(small.from).toBeGreaterThan(30);
		// From the least brush to the most is within half a view.
		expect(small.to(400, PLAIN).value).toBe(160);
	});
	it("goes ten times finer with Shift, in round steps with Ctrl, and on from where it is when they are let go", () => {
		const size = sizeRound(brush(120));
		expect(size.to(40, { fine: true, round: false }).value).toBe(116);
		expect(size.to(30, PLAIN).value).toBe(96);
		expect(size.to(29, { fine: false, round: true }).value % 5).toBe(0);
	});
	it("has strength evenly, and studs by how many times as much", () => {
		const strong = sizeRound(brush(0.8, { range: [0.05, 1], unit: "", percent: true }));
		expect(strong.to(strong.from / 2, PLAIN).value).toBeCloseTo(0.4, 2);
		expect(strong.to(strong.from * 3, PLAIN).value).toBe(1);
		const wide = sizeRound(brush(1, { range: [0.05, 20], unit: "studs" }));
		expect(wide.to(wide.from, PLAIN).value).toBe(1);
		expect(wide.to(wide.from * 2, PLAIN).value).toBeCloseTo(4, 1);
		expect(wide.to(0, PLAIN).value).toBe(0.05);
	});
	it("has its middle to the left, and to the right at the edge of the view", () => {
		const free = (x: number) => x > 110;
		expect(middleBeside(600, 44, free)).toBe(556);
		expect(middleBeside(130, 44, free)).toBe(174);
	});
});
