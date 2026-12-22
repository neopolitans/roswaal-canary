/** A browser below the floor is told so in words, not left on a script error (browserFloor.ts). */

import { describe, expect, it } from "vitest";
import { belowFloor, FLOOR_TEXT } from "../src/app/browserFloor.js";

describe("the browser floor", () => {
	it("is below it without the 64-bit typed arrays, as Safari 14 is", () => {
		expect(belowFloor({})).toBe(true);
		expect(belowFloor({ BigInt64Array, BigUint64Array: undefined })).toBe(true);
		expect(belowFloor({ BigInt64Array, BigUint64Array })).toBe(false);
	});

	it("says what to do", () => {
		expect(FLOOR_TEXT.body).toContain("Safari to version 15");
	});
});
