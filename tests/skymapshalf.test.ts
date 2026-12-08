/**
 * Sky shadow precision: Automatic, the default since canary.299, draws the
 * sky's maps at 16 bits on a touch screen and at 32 elsewhere; Full and
 * Half are as they say on any device.
 */

import { describe, expect, it } from "vitest";
import { skyMapsHalf } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { VIEWPORT_SKY_PRECISIONS } from "../src/extensions/placeEditor/settings.js";

describe("Sky shadow precision", () => {
	it("is Half on a touch screen and Full elsewhere when Automatic", () => {
		expect(skyMapsHalf("auto", true)).toBe(true);
		expect(skyMapsHalf("auto", false)).toBe(false);
		for (const touch of [true, false]) {
			expect(skyMapsHalf("full", touch)).toBe(false);
			expect(skyMapsHalf("half", touch)).toBe(true);
		}
	});

	it("offers Automatic first", () => {
		expect(VIEWPORT_SKY_PRECISIONS.map((c) => c.value)).toEqual(["auto", "full", "half"]);
	});
});
