/**
 * A colour as text, both ways: what the picker's Values read and write. Luau
 * (Color3.fromRGB, new, fromHSV and fromHex, and BrickColor.new and palette),
 * hex, CSS's rgb(), three numbers, and a colour's name.
 */

import {
	cmykToRgb,
	type Hsv,
	hexOfRgb,
	hslToRgb,
	hsvToFloat,
	type Keeps,
	MOST_OVER,
	type Rgb,
	rgbOfHexText,
	rgbToCmyk,
	rgbToHsl,
	rgbToHsv,
	storedAs,
} from "./colourMath.js";
import {
	colourNamed,
	type NamedColour,
	namedColour,
	nameIsShared,
	nearestByEye,
	PALETTE,
} from "./colourNames.js";

/** A number to so many decimals, with no noughts after. */
const short = (n: number, decimals: number): string => String(+n.toFixed(decimals));

/** What is inside a call's brackets as three numbers, those left out being 0; null where one is not a number. */
function three(inside: string): Rgb | null {
	const parts = inside.trim() === "" ? [] : inside.split(",").map((part) => part.trim());
	const numbers = parts.map((part) => (part === "" ? Number.NaN : Number(part)));
	while (numbers.length < 3) numbers.push(0);
	return numbers.length === 3 && numbers.every(Number.isFinite) ? (numbers as Rgb) : null;
}

const times255 = (rgb: Rgb | null): Rgb | null => rgb && (rgb.map((c) => c * 255) as Rgb);

/**
 * A colour written any of those ways, 0 to 255 a channel, with what it was
 * read as; null for text that is not one. A negative is kept: whoever takes
 * the colour says what becomes of it.
 */
export function parseColour(text: string): { rgb: Rgb; as: string } | null {
	const t = text.trim();
	if (!t) return null;
	const call = (name: string) =>
		new RegExp(`${name.replace(".", "\\s*\\.\\s*")}\\s*\\(([^)]*)\\)`, "i").exec(t)?.[1];
	const read = (as: string, rgb: Rgb | null | undefined) => (rgb ? { rgb, as } : null);
	const quoted = (inside: string) => /^\s*(["'])(.*)\1\s*$/.exec(inside)?.[2];

	let inside = call("Color3.fromRGB");
	if (inside !== undefined) return read("Color3.fromRGB", three(inside));
	inside = call("Color3.fromHSV");
	if (inside !== undefined) {
		const hsv = three(inside);
		return read(
			"Color3.fromHSV",
			hsv && hsvToFloat({ h: hsv[0] * 360, s: hsv[1], v: Math.max(0, hsv[2]) }),
		);
	}
	inside = call("Color3.fromHex");
	if (inside !== undefined) return read("Color3.fromHex", rgbOfHexText(quoted(inside) ?? ""));
	inside = call("Color3.new");
	if (inside !== undefined) return read("Color3.new", times255(three(inside)));
	inside = call("BrickColor.new");
	if (inside !== undefined) {
		const name = quoted(inside);
		const found = name === undefined ? namedColour(whole(inside)) : colourNamed(name);
		return read(found?.name ?? "", found && [...found.rgb]);
	}
	inside = call("BrickColor.palette");
	if (inside !== undefined) {
		const found = PALETTE[whole(inside)];
		return read(found?.name ?? "", found && [...found.rgb]);
	}
	inside = call("rgba?");
	if (inside !== undefined) {
		const parts = inside.split(/[\s,/]+/).filter(Boolean);
		return read("rgb()", parts.length >= 3 ? three(parts.slice(0, 3).join(",")) : null);
	}
	const hex = rgbOfHexText(t);
	if (hex) return { rgb: hex, as: "hex" };
	const parts = t.split(/[\s,]+/).filter(Boolean);
	if (parts.length === 3 && parts.every((part) => /^-?(\d+\.?\d*|\.\d+)$/.test(part))) {
		const rgb = parts.map(Number) as Rgb;
		// 1, 1, 1 is nearly black in bytes and white in floats: a point says which.
		const floats = rgb.every((c) => c <= 1) && parts.some((part) => part.includes("."));
		return floats ? { rgb: times255(rgb)!, as: "0 to 1" } : { rgb, as: "0 to 255" };
	}
	const found = colourNamed(t.replace(/^["']|["']$/g, ""));
	return found ? { rgb: [...found.rgb], as: found.name } : null;
}

const whole = (text: string): number => (/^\s*\d+\s*$/.test(text) ? Number(text) : -1);

/** The ways a colour is written in Luau. */
export const LUAU_WAYS = [
	["rgb", "Color3.fromRGB"],
	["new", "Color3.new"],
	["hsv", "Color3.fromHSV"],
	["hex", "Color3.fromHex"],
	["brick", "BrickColor.new"],
] as const;
export type LuauWay = (typeof LUAU_WAYS)[number][0];

/** A BrickColor in Luau: by its name, or its number where another has the name too. */
export const brickLuau = ({ n, name }: NamedColour): string =>
	nameIsShared(name) ? `BrickColor.new(${n})` : `BrickColor.new("${name}")`;

/** `rgb` in Luau, as it is kept. */
export function luauOf(rgb: readonly number[], way: LuauWay, keeps: Keeps = "bytes"): string {
	const kept = storedAs(rgb, keeps);
	switch (way) {
		case "rgb":
			return `Color3.fromRGB(${kept.map((c) => short(c, 2)).join(", ")})`;
		case "new":
			return `Color3.new(${kept.map((c) => short(c / 255, 4)).join(", ")})`;
		case "hsv": {
			const { h, s, v } = rgbToHsv(kept);
			return `Color3.fromHSV(${short(h / 360, 4)}, ${short(s, 4)}, ${short(v, 4)})`;
		}
		case "hex":
			return `Color3.fromHex("${hexOfRgb(kept)}")`;
		case "brick":
			return brickLuau(nearestByEye(kept).colour);
	}
}

/** The ways the numbers are shown and typed, and what each is called. */
export const VALUE_WAYS = {
	rgb: ["Red", "Green", "Blue"],
	hsv: ["Hue", "Saturation", "Value"],
	hsl: ["Hue", "Saturation", "Lightness"],
	cmyk: ["Cyan", "Magenta", "Yellow", "Key"],
} as const;
export type ValueWay = keyof typeof VALUE_WAYS;

/** What each of a way's numbers is out of: degrees for a hue, else hundredths; `one`, RGB from 0 to 1. */
export const unitOf = (way: ValueWay, i: number): string =>
	way === "rgb" ? "" : way !== "cmyk" && i === 0 ? "°" : "%";

/** A colour's numbers, that way. */
export function valuesOf(
	rgb: readonly number[],
	hsv: Hsv,
	way: ValueWay,
	one: boolean,
): readonly string[] {
	if (way === "rgb") return rgb.map((c) => (one ? short(c / 255, 4) : short(c, 1)));
	if (way === "cmyk") return rgbToCmyk(rgb).map((c) => short(c * 100, 1));
	if (way === "hsv") return [short(hsv.h, 1), short(hsv.s * 100, 1), short(hsv.v * 100, 1)];
	const { h, s, l } = rgbToHsl(rgb, hsv);
	return [short(h, 1), short(s * 100, 1), short(l * 100, 1)];
}

/**
 * One of those numbers typed, the others staying as they are: the colour, and
 * for HSV the hue and saturation typed, which a grey would lose. Null for
 * text that is not a number in range. `over`: values past 1 are taken.
 */
export function typedValue(
	rgb: readonly number[],
	hsv: Hsv,
	way: ValueWay,
	one: boolean,
	i: number,
	text: string,
	over = false,
): { rgb: Rgb; hsv?: Hsv } | null {
	const t = text.trim().replace(/[%°]$/, "").trim();
	const n = t === "" ? Number.NaN : Number(t);
	if (!Number.isFinite(n) || n < 0) return null;
	const top = over ? MOST_OVER : 1;
	if (way === "rgb") {
		const to = one ? n * 255 : n;
		if (to > 255 * top) return null;
		const next: Rgb = [rgb[0], rgb[1], rgb[2]];
		next[i] = to;
		return { rgb: next };
	}
	if (way === "cmyk") {
		if (n > 100) return null;
		const all = rgbToCmyk(rgb);
		all[i] = n / 100;
		return { rgb: cmykToRgb(...all) };
	}
	if (i === 0 ? n > 360 : n > 100 * (way === "hsv" && i === 2 ? top : 1)) return null;
	if (way === "hsv") {
		const next = { ...hsv };
		if (i === 0) next.h = n;
		else if (i === 1) next.s = n / 100;
		else next.v = n / 100;
		return { rgb: hsvToFloat(next), hsv: next };
	}
	const { h, s, l } = rgbToHsl(rgb, hsv);
	const all = [h, s, l];
	all[i] = i === 0 ? n : n / 100;
	const next = hslToRgb(all[0], all[1], all[2]);
	return { rgb: next, hsv: { ...rgbToHsv(next, hsv), ...(i === 0 ? { h: n } : {}) } };
}
