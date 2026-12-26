/**
 * A colour as numbers, as hex, and as hue, saturation and value: the sums
 * Roswaal's colour picker runs on, apart from anything drawn.
 *
 * Every colour here is on the scale Properties shows, 0 to 255 a channel. The
 * picker works in fractions of one, since most of a place's colours are kept
 * as floats, and what is over 255 is over 1 to a script. A part's own Color
 * is whole bytes: `storedAs` says what of a colour is kept where.
 *
 * HSV is what the wheel and the sliders are dragged in, kept beside the
 * colour so that a grey keeps the hue it was dragged to rather than snapping
 * back to red.
 */

/** A colour, 0 to 255 a channel; whole numbers unless said otherwise. */
export type Rgb = [number, number, number];

/** Hue in degrees, 0 to 360; saturation 0 to 1; value 0 to 1, and past it for a colour over 1. */
export interface Hsv {
	h: number;
	s: number;
	v: number;
}

/**
 * How a colour is kept where it is picked for: whole bytes; a float from 0 to
 * 1; or a float with no top.
 */
export type Keeps = "bytes" | "unit" | "float";

/** A number as a channel: whole, 0 to 255. */
export const byte = (n: number): number =>
	Number.isFinite(n) ? Math.min(255, Math.max(0, Math.round(n))) : 0;

const unit = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const atLeast0 = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0);

/** The most a value over 1 is dragged or typed to. */
export const MOST_OVER = 8;

/**
 * `rgb` as it will be kept. Bytes drop the fraction, as Roblox does (measured
 * in Studio, 23 Dec 2026: a Color3.new of 0.5004 on a part reads back 127),
 * and are held to 0 to 255 where Roblox would wrap round.
 */
export function storedAs(rgb: readonly number[], keeps: Keeps): Rgb {
	const each =
		keeps === "bytes"
			? // A hair more, for a whole number that came out of a sum just under it.
				(c: number) => Math.min(255, Math.trunc(atLeast0(c) + 1e-6))
			: keeps === "unit"
				? (c: number) => Math.min(255, atLeast0(c))
				: atLeast0;
	return [each(rgb[0]), each(rgb[1]), each(rgb[2])];
}

/** `#rrggbb`, lower case. */
export function hexOfRgb(rgb: readonly number[]): string {
	return `#${rgb
		.slice(0, 3)
		.map((c) => byte(c).toString(16).padStart(2, "0"))
		.join("")}`;
}

/**
 * Hex as typed, with or without its `#`: six digits, or three as CSS has
 * them. Null for anything else.
 */
export function rgbOfHexText(text: string): Rgb | null {
	const t = text.trim().replace(/^#/, "");
	if (/^[0-9a-f]{6}$/i.test(t))
		return [0, 2, 4].map((i) => Number.parseInt(t.slice(i, i + 2), 16)) as Rgb;
	if (/^[0-9a-f]{3}$/i.test(t)) return [...t].map((d) => Number.parseInt(d + d, 16)) as Rgb;
	return null;
}

/**
 * RGB as HSV. A grey has no hue and black no saturation: `keep` gives the
 * ones to hold to then, so typing a grey does not move the picker's hue.
 */
export function rgbToHsv(rgb: readonly number[], keep?: Hsv): Hsv {
	const [r, g, b] = rgb.map((c) => atLeast0(c) / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	let h = keep?.h ?? 0;
	if (d > 1e-9) {
		if (max === r) h = 60 * (((g - b) / d + 6) % 6);
		else if (max === g) h = 60 * ((b - r) / d + 2);
		else h = 60 * ((r - g) / d + 4);
	}
	const s = max > 1e-9 ? d / max : (keep?.s ?? 0);
	return { h, s, v: max };
}

/** HSV as RGB, no channel rounded; over 255 where the value is over 1. */
export function hsvToFloat({ h, s, v }: Hsv): Rgb {
	const hue = (((Number.isFinite(h) ? h : 0) % 360) + 360) % 360;
	const sat = unit(s);
	const val = atLeast0(v);
	const f = (n: number) => {
		const k = (n + hue / 60) % 6;
		return 255 * (val - val * sat * Math.max(0, Math.min(k, 4 - k, 1)));
	};
	return [f(5), f(3), f(1)];
}

/** HSV as RGB, each channel rounded to a whole number from 0 to 255. */
export const hsvToRgb = (hsv: Hsv): Rgb => hsvToFloat({ ...hsv, v: unit(hsv.v) }).map(byte) as Rgb;

/** RGB as hue, saturation and lightness, the hue kept as `rgbToHsv` keeps it. */
export function rgbToHsl(rgb: readonly number[], keep?: Hsv): { h: number; s: number; l: number } {
	const all = rgb.map((c) => unit(c / 255));
	const max = Math.max(...all);
	const min = Math.min(...all);
	const l = (max + min) / 2;
	const d = max - min;
	return {
		h: rgbToHsv(rgb, keep).h,
		s: d > 1e-9 ? Math.min(1, d / (1 - Math.abs(2 * l - 1))) : 0,
		l,
	};
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
	const a = unit(s) * Math.min(unit(l), 1 - unit(l));
	const f = (n: number) => {
		const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
		return 255 * (unit(l) - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
	};
	return [f(0), f(8), f(4)];
}

/** Cyan, magenta, yellow and key, 0 to 1: the plain sum, with no printer's profile. */
export function rgbToCmyk(rgb: readonly number[]): [number, number, number, number] {
	const [r, g, b] = rgb.map((c) => unit(c / 255));
	const k = 1 - Math.max(r, g, b);
	if (k >= 1 - 1e-9) return [0, 0, 0, 1];
	return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k];
}

export const cmykToRgb = (c: number, m: number, y: number, k: number): Rgb => [
	255 * (1 - unit(c)) * (1 - unit(k)),
	255 * (1 - unit(m)) * (1 - unit(k)),
	255 * (1 - unit(y)) * (1 - unit(k)),
];

const linear = (c: number): number => {
	const v = unit(c / 255);
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** A colour in OKLab, where how far apart two are is about how different they look. */
export function oklab(rgb: readonly number[]): [number, number, number] {
	const [r, g, b] = rgb.map(linear);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
}

/** Relative luminance, 0 to 1, and WCAG's contrast between two colours, 1 to 21. */
export const luminance = (rgb: readonly number[]): number =>
	0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
export function contrast(a: readonly number[], b: readonly number[]): number {
	const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (high + 0.05) / (low + 0.05);
}

/** Black or white: whichever is read better written on `rgb`. */
export const inkOn = (rgb: readonly number[]): "#000" | "#fff" =>
	contrast(rgb, [0, 0, 0]) >= contrast(rgb, [255, 255, 255]) ? "#000" : "#fff";

/** Whether two colours are the same three numbers. */
export const sameRgb = (a: readonly number[], b: readonly number[]): boolean =>
	a.length >= 3 && b.length >= 3 && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** How many recent colours are kept, and how many saved ones. */
export const RECENT_COLOURS = 10;
export const SAVED_COLOURS = 24;

/** The colours with one more at their front: no repeats, the oldest past `most` dropped. */
export function addRecent(
	recent: readonly Rgb[],
	rgb: readonly number[],
	most: number = RECENT_COLOURS,
): Rgb[] {
	const next: Rgb = [rgb[0], rgb[1], rgb[2]];
	return [next, ...recent.filter((c) => !sameRgb(c, next))].slice(0, most);
}
