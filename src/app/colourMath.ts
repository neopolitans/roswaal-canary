/**
 * A colour as three 0–255 numbers, as hex, and as hue, saturation and value:
 * the sums Roswaal's colour picker runs on, apart from anything drawn.
 *
 * RGB is what a place holds and what is written. HSV is what the picker's
 * square and strip are dragged in, kept beside it so that a grey keeps the hue
 * it was dragged to rather than snapping back to red.
 */

/** A colour as a place holds it: three whole numbers from 0 to 255. */
export type Rgb = [number, number, number];

/** Hue in degrees, 0 to 360; saturation and value 0 to 1. */
export interface Hsv {
	h: number;
	s: number;
	v: number;
}

/** A number as a channel: whole, 0 to 255. */
export const byte = (n: number): number =>
	Number.isFinite(n) ? Math.min(255, Math.max(0, Math.round(n))) : 0;

const unit = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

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
 * One channel as typed: a whole number from 0 to 255, as Properties' field
 * takes it. Null for anything else.
 */
export function channelOfText(text: string): number | null {
	const t = text.trim();
	if (t === "") return null;
	const n = Number(t);
	return Number.isInteger(n) && n >= 0 && n <= 255 ? n : null;
}

/**
 * RGB as HSV. A grey has no hue and black no saturation: `keep` gives the
 * ones to hold to then, so typing a grey does not move the picker's hue.
 */
export function rgbToHsv(rgb: readonly number[], keep?: Hsv): Hsv {
	const [r, g, b] = rgb.map((c) => byte(c) / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	let h = keep?.h ?? 0;
	if (d > 0) {
		if (max === r) h = 60 * (((g - b) / d + 6) % 6);
		else if (max === g) h = 60 * ((b - r) / d + 2);
		else h = 60 * ((r - g) / d + 4);
	}
	const s = max === 0 ? (keep?.s ?? 0) : d / max;
	return { h, s, v: max };
}

/** HSV as RGB, each channel rounded to a whole number. */
export function hsvToRgb({ h, s, v }: Hsv): Rgb {
	const hue = (((Number.isFinite(h) ? h : 0) % 360) + 360) % 360;
	const sat = unit(s);
	const val = unit(v);
	const f = (n: number) => {
		const k = (n + hue / 60) % 6;
		return byte(255 * (val - val * sat * Math.max(0, Math.min(k, 4 - k, 1))));
	};
	return [f(5), f(3), f(1)];
}

/** Whether two colours are the same three numbers. */
export const sameRgb = (a: readonly number[], b: readonly number[]): boolean =>
	a.length >= 3 && b.length >= 3 && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** How many recent colours are kept. */
export const RECENT_COLOURS = 10;

/** The recent colours with one more at their front: no repeats, the oldest dropped. */
export function addRecent(recent: readonly Rgb[], rgb: readonly number[]): Rgb[] {
	const next: Rgb = [byte(rgb[0]), byte(rgb[1]), byte(rgb[2])];
	return [next, ...recent.filter((c) => !sameRgb(c, next))].slice(0, RECENT_COLOURS);
}
