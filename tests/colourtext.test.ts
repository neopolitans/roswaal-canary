/**
 * A colour as text, both ways, and by name: what the picker's Values and
 * Named pages read and write.
 */

import { describe, expect, it } from "vitest";
import type { Rgb } from "../src/app/colourMath.js";
import { rgbToHsv } from "../src/app/colourMath.js";
import {
	colourName,
	colourNamed,
	NAMED,
	namedColour,
	nearestByEye,
	nearestBySum,
	PALETTE,
	paletteList,
	spokenColour,
} from "../src/app/colourNames.js";
import { readColours, readPrefs } from "../src/app/colourPrefs.js";
import { LUAU_WAYS, luauOf, parseColour, typedValue, valuesOf } from "../src/app/colourText.js";

const read = (text: string) => parseColour(text)?.rgb.map((c) => +c.toFixed(3));

describe("text read as a colour", () => {
	it("takes every way Luau makes one", () => {
		expect(read("Color3.fromRGB(196, 40, 28)")).toEqual([196, 40, 28]);
		expect(read("Color3.new(1, 0.5, 0)")).toEqual([255, 127.5, 0]);
		expect(read("Color3.new()")).toEqual([0, 0, 0]);
		expect(read("Color3.fromHSV(1/3, 1, 1)")).toBeUndefined();
		expect(read("Color3.fromHSV(0.5, 1, 1)")).toEqual([0, 255, 255]);
		expect(read('Color3.fromHex("#ff8000")')).toEqual([255, 128, 0]);
		expect(read('BrickColor.new("Bright red")')).toEqual([196, 40, 28]);
		expect(read("BrickColor.new(21)")).toEqual([196, 40, 28]);
		expect(read("BrickColor.palette(68)")).toEqual([196, 40, 28]);
		expect(read("part.Color = Color3 . fromRGB( 1,2,3 ) -- so")).toEqual([1, 2, 3]);
	});

	it("takes hex, CSS, three numbers and a name", () => {
		expect(read("#fa0")).toEqual([255, 170, 0]);
		expect(read("rgb(1 2 3 / 50%)")).toEqual([1, 2, 3]);
		expect(read("196, 40, 28")).toEqual([196, 40, 28]);
		expect(read("196 40 28")).toEqual([196, 40, 28]);
		expect(read("1, 0.5, 0")).toEqual([255, 127.5, 0]);
		// No point in it: bytes, nearly black.
		expect(read("1, 1, 1")).toEqual([1, 1, 1]);
		expect(read("bright RED")).toEqual([196, 40, 28]);
	});

	it("takes nothing else", () => {
		for (const text of [
			"",
			"hello",
			"Color3.fromRGB(a, b, c)",
			'BrickColor.new("No such")',
			"BrickColor.new(99999)",
			"BrickColor.palette(200)",
			"1, 2",
			"#ff80",
			"Color3.fromRGB(1,,2)",
		])
			expect(parseColour(text), text).toBeNull();
	});
});

describe("a colour written in Luau", () => {
	it("reads back as it was, each way but by name", () => {
		const rgb: Rgb = [196, 41, 28];
		for (const [way] of LUAU_WAYS) {
			if (way === "brick") continue;
			parseColour(luauOf(rgb, way))!.rgb.forEach((c, i) => {
				expect(Math.abs(c - rgb[i]), way).toBeLessThan(0.1);
			});
		}
		expect(luauOf(rgb, "brick")).toBe('BrickColor.new("Bright red")');
	});

	it("is written as it is kept", () => {
		expect(luauOf([127.6, 0, 510], "rgb", "bytes")).toBe("Color3.fromRGB(127, 0, 255)");
		expect(luauOf([127.5, 0, 510], "new", "float")).toBe("Color3.new(0.5, 0, 2)");
		expect(luauOf([127.5, 0, 510], "new", "unit")).toBe("Color3.new(0.5, 0, 1)");
	});

	it("is by number where two have the name", () => {
		const twice = NAMED.filter((a) => NAMED.some((b) => b !== a && b.name === a.name));
		expect(twice.length).toBeGreaterThan(0);
		for (const { rgb } of twice.slice(0, 4)) {
			const code = luauOf(rgb, "brick");
			expect(parseColour(code)!.rgb).toEqual(rgb);
		}
	});
});

describe("numbers typed", () => {
	const rgb: Rgb = [196, 40, 28];
	const hsv = rgbToHsv(rgb);

	it("show each way, and typing one back changes nothing", () => {
		for (const way of ["rgb", "hsv", "hsl", "cmyk"] as const)
			valuesOf(rgb, hsv, way, false).forEach((text, i) => {
				typedValue(rgb, hsv, way, false, i, text)!.rgb.forEach((c, k) => {
					expect(Math.abs(c - rgb[k]), `${way} ${i}`).toBeLessThan(0.5);
				});
			});
	});

	it("keep the hue typed for a grey, which has none of its own", () => {
		const grey = typedValue([90, 90, 90], rgbToHsv([90, 90, 90]), "hsv", false, 0, "200°");
		expect(grey?.hsv?.h).toBe(200);
		expect(grey?.rgb.map(Math.round)).toEqual([90, 90, 90]);
	});

	it("go over 1 only where that is on", () => {
		expect(typedValue(rgb, hsv, "rgb", true, 0, "2")).toBeNull();
		expect(typedValue(rgb, hsv, "rgb", true, 0, "2", true)?.rgb[0]).toBe(510);
		expect(typedValue(rgb, hsv, "hsv", false, 2, "200", true)?.rgb[0]).toBeCloseTo(510, 5);
	});
});

describe("named colours", () => {
	it("are Roblox's 208 and its palette's 128, each index a colour of its own", () => {
		expect(NAMED).toHaveLength(208);
		expect(PALETTE).toHaveLength(128);
		expect(new Set(PALETTE).size).toBe(128);
		expect(PALETTE.every((c, i) => c?.index === i)).toBe(true);
		expect(colourNamed(" bright red ")?.n).toBe(21);
	});

	it("name a colour, or say what it is near", () => {
		expect(colourName([196, 40, 28])).toEqual({ name: "Bright red", exact: true });
		expect(spokenColour([198, 42, 30])).toBe("near Bright red");
	});

	it("are nearest by eye, and as Roblox reads a colour", () => {
		for (const one of PALETTE) {
			expect(nearestByEye(one.rgb).off).toBeLessThan(1e-6);
			expect(nearestBySum(one.rgb).rgb).toEqual(one.rgb);
		}
	});

	it("are searched by name and number through all of them, and listed whole any way", () => {
		expect(paletteList("bright red", "index").map((c) => c.name)).toContain("Bright red");
		expect(paletteList("21", "hue")).toEqual([namedColour(21)]);
		expect(paletteList("no such colour", "hue")).toEqual([]);
		expect(new Set(paletteList("", "hue"))).toEqual(new Set(PALETTE));
		expect(paletteList("", "all")).toHaveLength(208);
	});
});

describe("what the browser kept", () => {
	it("is taken where it is ours, and else is as it starts", () => {
		expect(readPrefs({ wheel: "ring", pen: "direct", way: "toString", one: "yes" })).toMatchObject({
			wheel: "ring",
			pen: "direct",
			way: "rgb",
			one: false,
		});
		expect(readPrefs(null).wheel).toBe("disc");
		expect(readColours([[1, 2, 3], [1, 2], "x", [1, null, 3], [-1, 0, 0], [510, 0.5, 0]])).toEqual([
			[1, 2, 3],
			[510, 0.5, 0],
		]);
		expect(readColours("no")).toEqual([]);
	});
});
