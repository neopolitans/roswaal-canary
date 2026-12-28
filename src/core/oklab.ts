/**
 * Colours by how light, how strong and of which hue they look: OKLCH, by
 * Björn Ottosson's published matrices. A step in it looks like the same step
 * whatever the hue, which is what working a theme out from three colours needs.
 */

import { contrast } from "./theme.js";

/** Lightness 0 to 1, strength, and hue in radians. */
export type Lch = readonly [number, number, number];

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function lchOf(hex: string): Lch {
	const [r, g, b] = [1, 3, 5].map((i) => linear(Number.parseInt(hex.slice(i, i + 2), 16) / 255));
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
	const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		Math.hypot(a, c),
		Math.atan2(c, a),
	];
}

function rgbOf([L, C, h]: Lch): number[] {
	const a = C * Math.cos(h);
	const b = C * Math.sin(h);
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
}

/** The nearest colour a screen has, as `#rrggbb`: weaker where it must be, never another hue. */
export function hexOfLch([L, C, h]: Lch): string {
	const light = Math.min(1, Math.max(0, L));
	let strong = C;
	while (strong > 0.001 && rgbOf([light, strong, h]).some((v) => v < -0.0005 || v > 1.0005))
		strong *= 0.94;
	return `#${rgbOf([light, strong, h])
		.map((v) =>
			Math.round(encoded(Math.min(1, Math.max(0, v))) * 255)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}

/** Part of the way from one colour to another, 0 to 1. */
export const mixed = (from: string, to: string, part: number): string =>
	`#${[1, 3, 5]
		.map((i) =>
			Math.round(
				Number.parseInt(from.slice(i, i + 2), 16) * (1 - part) +
					Number.parseInt(to.slice(i, i + 2), 16) * part,
			)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;

/** How far in lightness one step of a search goes: too small to see. */
const STEP = 0.005;

/**
 * The nearest shade of `colour` that has at least `least` to 1 on every one of
 * `on`: its hue is kept, and it moves only as far as it must. Black or white
 * where no shade of it is enough.
 */
export function readableOn(colour: string, on: readonly string[], least: number): string {
	const worst = (hex: string) => Math.min(...on.map((ground) => contrast(hex, ground)));
	if (worst(colour) >= least) return colour;
	const [L, C, h] = lchOf(colour);
	const up = lchOf(on[0])[0] < 0.6 ? 1 : -1;
	for (let d = STEP; d <= 1; d += STEP)
		for (const to of [L + d * up, L - d * up]) {
			if (to < 0 || to > 1) continue;
			const shade = hexOfLch([to, C, h]);
			if (worst(shade) >= least) return shade;
		}
	return worst("#ffffff") > worst("#000000") ? "#ffffff" : "#000000";
}
