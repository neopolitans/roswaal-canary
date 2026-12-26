/** A size on its slider, which goes by times, and typed: `sliderRange.ts`, `scrub.ts`, `shapes/sizes.ts`. */

import { describe, expect, it } from "vitest";
import { typedNumber } from "../src/app/NumberSlider.jsx";
import { nudged, readoutBy, scrubStep, startScrub } from "../src/app/scrub.js";
import { fillOf, nudgeStep } from "../src/app/sliderRange.js";
import { WIDTHS } from "../src/extensions/placeEditor/app/shapes/sizes.js";

const range = { min: WIDTHS[0], max: WIDTHS[1], soft: false, times: true };
const field = { width: 160, trackY: 50 };
const drag = (from: number, finger = false) => {
	const scrub = startScrub(range, from, field, finger);
	return (dx: number, y = 50, shift = false) => {
		const step = scrubStep(scrub, range, { dx, y, shift, ctrl: false });
		scrub.raw = step.raw;
		return step.value;
	};
};

describe("a size on its slider", () => {
	it("has one stud in its middle, and as far again each time it is dragged as far", () => {
		expect(fillOf(range, 1)).toBeCloseTo(0.5, 1);
		const by = drag(1);
		const once = by(20);
		expect(by(20) / once).toBeCloseTo(once, 0);
		expect(by(-40)).toBeCloseTo(1, 5);
	});

	it("goes to its ends and no further, and comes back from them at once", () => {
		const by = drag(2);
		expect(by(900)).toBe(20);
		expect(by(-20)).toBeLessThan(20);
		expect(by(-900)).toBe(0.05);
	});

	it("is finer with Shift, or with a finger further away, and slow moves add up", () => {
		const coarse = drag(2)(40);
		expect(drag(2)(40, 50, true)).toBeLessThan(coarse);
		const fine = drag(2, true)(40, 200);
		expect(fine).toBeLessThan(coarse);
		const slow = drag(2, true);
		let last = 0;
		for (let i = 0; i < 40; i++) last = slow(1, 200);
		expect(last).toBeCloseTo(fine, 1);
	});

	it("steps by a figure a person would type", () => {
		expect(nudgeStep(range, 0.3)).toBe(0.01);
		expect(nudged(range, 2.3, nudgeStep(range, 2.3))).toBe(2.35);
		expect(nudged(range, 12, nudgeStep(range, 12))).toBe(12.1);
		// One of whole numbers goes by one at the least, up and down.
		const pixels = { min: 1, max: 160, soft: false, times: true };
		expect(nudged(pixels, 4, nudgeStep(pixels, 4), true)).toBe(5);
		expect(nudged(pixels, 4, -nudgeStep(pixels, 4), true)).toBe(3);
	});
});

describe("the value while a finger is on it", () => {
	const size = { width: 150, height: 86 };
	it("is over a field that lies, and within the screen", () => {
		const at = readoutBy({ left: 10, right: 60, top: 600, bottom: 624 }, size, false, 800);
		expect(at.top + size.height).toBeLessThan(600);
		expect(at.left - size.width / 2).toBeGreaterThanOrEqual(0);
	});
	it("is beside one that stands, away from the edge it is at", () => {
		const left = readoutBy({ left: 8, right: 48, top: 200, bottom: 360 }, size, true, 800);
		expect(left.left - size.width / 2).toBeGreaterThan(48);
		const right = readoutBy({ left: 752, right: 792, top: 200, bottom: 360 }, size, true, 800);
		expect(right.left + size.width / 2).toBeLessThan(752);
	});
});

describe("a size typed", () => {
	it("takes a comma, keeps within what there is, and refuses what is no size", () => {
		expect(typedNumber("2,5", WIDTHS)).toBe(2.5);
		expect(typedNumber("400", WIDTHS)).toBe(20);
		expect(typedNumber("0.001", WIDTHS)).toBe(0.05);
		expect(typedNumber("wide", WIDTHS)).toBeNull();
		expect(typedNumber("-3", WIDTHS)).toBeNull();
		expect(typedNumber("-0.4", [-1, 1])).toBe(-0.4);
	});
});
