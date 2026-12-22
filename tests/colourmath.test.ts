/**
 * The colour picker's sums: hex, the three numbers, and hue, saturation and
 * value, each way and back.
 */

import { describe, expect, it } from "vitest";
import {
	addRecent,
	byte,
	channelOfText,
	hexOfRgb,
	hsvToRgb,
	RECENT_COLOURS,
	type Rgb,
	rgbOfHexText,
	rgbToHsv,
	sameRgb,
} from "../src/app/colourMath.js";

describe("hex", () => {
	it("writes #rrggbb in lower case, two digits a channel", () => {
		expect(hexOfRgb([255, 128, 0])).toBe("#ff8000");
		expect(hexOfRgb([0, 10, 171])).toBe("#000aab");
	});

	it("reads six digits or three, with or without #, in either case", () => {
		expect(rgbOfHexText("#ff8000")).toEqual([255, 128, 0]);
		expect(rgbOfHexText("00AAff")).toEqual([0, 170, 255]);
		expect(rgbOfHexText(" #fa0 ")).toEqual([255, 170, 0]);
	});

	it("reads nothing else", () => {
		for (const text of ["", "#", "#ff80", "#gg0000", "#ff800000", "ff 80 00"])
			expect(rgbOfHexText(text)).toBeNull();
	});

	it("comes back to the same three numbers", () => {
		for (let i = 0; i < 4096; i++) {
			const rgb: Rgb = [(i * 37) % 256, (i * 101) % 256, (i * 211) % 256];
			expect(rgbOfHexText(hexOfRgb(rgb))).toEqual(rgb);
		}
	});
});

describe("one channel typed", () => {
	it("is a whole number from 0 to 255", () => {
		expect(channelOfText("0")).toBe(0);
		expect(channelOfText(" 255 ")).toBe(255);
		for (const text of ["", "-1", "256", "1.5", "ten"]) expect(channelOfText(text)).toBeNull();
	});

	it("is clamped and rounded where a number is made into one", () => {
		expect(byte(300)).toBe(255);
		expect(byte(-4)).toBe(0);
		expect(byte(12.6)).toBe(13);
		expect(byte(Number.NaN)).toBe(0);
	});
});

describe("hue, saturation and value", () => {
	it("are the primaries' and greys' known values", () => {
		expect(rgbToHsv([255, 0, 0])).toEqual({ h: 0, s: 1, v: 1 });
		expect(rgbToHsv([0, 255, 0])).toEqual({ h: 120, s: 1, v: 1 });
		expect(rgbToHsv([0, 0, 255])).toEqual({ h: 240, s: 1, v: 1 });
		expect(rgbToHsv([255, 255, 255])).toEqual({ h: 0, s: 0, v: 1 });
		expect(hsvToRgb({ h: 60, s: 1, v: 1 })).toEqual([255, 255, 0]);
		expect(hsvToRgb({ h: 180, s: 1, v: 1 })).toEqual([0, 255, 255]);
		expect(hsvToRgb({ h: 300, s: 1, v: 1 })).toEqual([255, 0, 255]);
		expect(hsvToRgb({ h: 360, s: 1, v: 1 })).toEqual([255, 0, 0]);
		expect(hsvToRgb({ h: 0, s: 0, v: 0.5 })).toEqual([128, 128, 128]);
	});

	it("come back to the same three numbers for every colour sampled", () => {
		for (let r = 0; r < 256; r += 5)
			for (let g = 0; g < 256; g += 5)
				for (let b = 0; b < 256; b += 5) {
					const back = hsvToRgb(rgbToHsv([r, g, b]));
					if (!sameRgb(back, [r, g, b])) expect(back).toEqual([r, g, b]);
				}
	});

	it("keep the hue and saturation they are given for a grey or black", () => {
		const keep = { h: 200, s: 0.7, v: 0.4 };
		expect(rgbToHsv([90, 90, 90], keep).h).toBe(200);
		expect(rgbToHsv([0, 0, 0], keep)).toEqual({ h: 200, s: 0.7, v: 0 });
	});

	it("hold anything out of range to the range", () => {
		expect(hsvToRgb({ h: -120, s: 2, v: 2 })).toEqual([0, 0, 255]);
		expect(hsvToRgb({ h: Number.NaN, s: Number.NaN, v: 1 })).toEqual([255, 255, 255]);
	});
});

describe("recent colours", () => {
	it("put the newest first, keep no repeats and drop the oldest", () => {
		let recent: Rgb[] = [];
		for (let i = 0; i < RECENT_COLOURS + 3; i++) recent = addRecent(recent, [i, 0, 0]);
		expect(recent).toHaveLength(RECENT_COLOURS);
		expect(recent[0]).toEqual([RECENT_COLOURS + 2, 0, 0]);
		recent = addRecent(recent, [5, 0, 0]);
		expect(recent[0]).toEqual([5, 0, 0]);
		expect(recent.filter((c) => sameRgb(c, [5, 0, 0]))).toHaveLength(1);
	});
});
