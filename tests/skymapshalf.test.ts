/**
 * Sky shadow precision: Automatic, the default since canary.299, draws the
 * sky's maps at 16 bits on a touch screen and at 32 elsewhere; Full and
 * Half are as they say on any device.
 */

import { describe, expect, it } from "vitest";
import { skyMapsHalf } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { VIEWPORT_SKY_PRECISIONS } from "../src/extensions/placeEditor/settings.js";
import { lowMemory } from "../src/extensions/placeEditor/touch.js";

describe("Sky shadow precision", () => {
	it("is Half on a touch screen and Full elsewhere when Automatic", () => {
		expect(skyMapsHalf("auto", true)).toBe(true);
		expect(skyMapsHalf("auto", false)).toBe(false);
		for (const touch of [true, false]) {
			expect(skyMapsHalf("full", touch)).toBe(false);
			expect(skyMapsHalf("half", touch)).toBe(true);
		}
	});

	it("is Half on a device with 4 GB of memory or less when Automatic, as Chrome says it", () => {
		expect(skyMapsHalf("auto", false, lowMemory(4))).toBe(true);
		expect(skyMapsHalf("auto", false, lowMemory(2))).toBe(true);
		expect(skyMapsHalf("auto", false, lowMemory(8))).toBe(false);
		// Safari and Firefox do not say: Full, unless it is a touch screen.
		expect(lowMemory(undefined)).toBe(false);
		expect(skyMapsHalf("full", false, true)).toBe(false);
	});

	it("offers Automatic first", () => {
		expect(VIEWPORT_SKY_PRECISIONS.map((c) => c.value)).toEqual(["auto", "full", "half"]);
	});
});
