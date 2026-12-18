import { describe, expect, it } from "vitest";
import { rgbOfHex } from "../src/app/PlaceBrowser.jsx";

describe("a colour picked in Properties", () => {
	it("is read from the picker's #rrggbb as three 0-255 numbers", () => {
		expect(rgbOfHex("#ff8000")).toEqual([255, 128, 0]);
		expect(rgbOfHex("#00AAff")).toEqual([0, 170, 255]);
	});

	it("is nothing for anything else the input could hold", () => {
		for (const text of ["", "#fff", "ff8000", "#gg0000", "#ff800000"])
			expect(rgbOfHex(text)).toBeNull();
	});
});
