import { describe, expect, it } from "vitest";
import { NEAR_MOVING_EVERY, NearCadence } from "../src/extensions/placeEditor/app/viewport/view.js";

describe("NearCadence", () => {
	it("takes every due step while the eye is still", () => {
		const c = new NearCadence();
		expect([1, 2, 3, 4].map(() => c.take(true, false))).toEqual([true, true, true, true]);
	});

	it("takes one due step in NEAR_MOVING_EVERY while the eye moves", () => {
		const c = new NearCadence();
		const taken = Array.from({ length: 6 }, () => c.take(true, true)).filter(Boolean).length;
		expect(taken).toBe(6 / NEAR_MOVING_EVERY);
	});

	it("never takes a step that is not due, and a still frame takes the next at once", () => {
		const c = new NearCadence();
		expect(c.take(false, true)).toBe(false);
		expect(c.take(true, true, 3)).toBe(true);
		expect(c.take(true, true, 3)).toBe(false);
		expect(c.take(true, false, 3)).toBe(true);
		expect(c.take(true, true, 3)).toBe(true);
	});
});
