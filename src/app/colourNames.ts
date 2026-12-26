/**
 * Roblox's named colours, for the colour picker: its palette, what a colour
 * is called, and the nearest that has a name.
 *
 * Nearest is asked two ways. By eye is the least distance in OKLab, which is
 * what somebody looking for a colour means. `BrickColor.new(Color3)` takes
 * the least difference of red, green and blue added up (217 of 218 as Studio
 * answered, 23 Dec 2026), which is what a part's BrickColor will read as.
 */

import { brickColorName } from "../core/rbx/brickColorNames.js";
import { BRICK_NUMBERS, BRICK_PALETTE, brickColorRgb } from "../core/rbx/brickColors.js";
import { oklab, type Rgb } from "./colourMath.js";

export interface NamedColour {
	/** Its BrickColor number. */
	n: number;
	name: string;
	/** Its place in BrickColor.palette, 0 to 127; undefined for one that is not in it. */
	index?: number;
	rgb: Rgb;
	lab: [number, number, number];
}

const places = new Map(BRICK_PALETTE.map((n, index) => [n, index]));

/** Every BrickColor, by number. */
export const NAMED: readonly NamedColour[] = BRICK_NUMBERS.map((n) => {
	const rgb = brickColorRgb(n)!.map((c) => Math.round(c * 255)) as Rgb;
	return { n, name: brickColorName(n) ?? String(n), index: places.get(n), rgb, lab: oklab(rgb) };
});
const byNumber = new Map(NAMED.map((c) => [c.n, c]));
export const namedColour = (n: number): NamedColour | undefined => byNumber.get(n);

/** The 128 of the palette, by index. */
export const PALETTE: readonly NamedColour[] = BRICK_PALETTE.map((n) => byNumber.get(n)!);

/** Names two numbers have: such a colour is written by its number. */
const shared = new Set<string>();
{
	const seen = new Set<string>();
	for (const { name } of NAMED) {
		const key = name.toLowerCase();
		if (seen.has(key)) shared.add(key);
		seen.add(key);
	}
}
export const nameIsShared = (name: string): boolean => shared.has(name.toLowerCase());

/** By name, in any case. */
export const colourNamed = (name: string): NamedColour | undefined => {
	const key = name.trim().toLowerCase();
	return NAMED.find((c) => c.name.toLowerCase() === key);
};

/** Two this near are the same colour. */
const SAME = 0.05;

/** The nearest by eye, and how far off, in OKLab times 100: under 2 looks the same. */
export function nearestByEye(
	rgb: readonly number[],
	from: readonly NamedColour[] = NAMED,
): { colour: NamedColour; off: number } {
	const [l, a, b] = oklab(rgb);
	let best = from[0];
	let least = Number.POSITIVE_INFINITY;
	for (const one of from) {
		const d = (one.lab[0] - l) ** 2 + (one.lab[1] - a) ** 2 + (one.lab[2] - b) ** 2;
		if (d < least) {
			least = d;
			best = one;
		}
	}
	return { colour: best, off: Math.sqrt(least) * 100 };
}

/** The BrickColor Roblox reads a whole-number colour as. */
export function nearestBySum(rgb: readonly number[]): NamedColour {
	let best = NAMED[0];
	let least = Number.POSITIVE_INFINITY;
	for (const one of NAMED) {
		const d =
			Math.abs(one.rgb[0] - rgb[0]) + Math.abs(one.rgb[1] - rgb[1]) + Math.abs(one.rgb[2] - rgb[2]);
		if (d < least) {
			least = d;
			best = one;
		}
	}
	return best;
}

/** What a colour is called: its own name, or the nearest one's, said to be near. */
export function colourName(rgb: readonly number[]): { name: string; exact: boolean } {
	const { colour, off } = nearestByEye(rgb);
	return { name: colour.name, exact: off < SAME };
}

/** `colourName` as it is spoken: "Bright red", "near Bright red". */
export const spokenColour = (rgb: readonly number[]): string => {
	const { name, exact } = colourName(rgb);
	return exact ? name : `near ${name}`;
};

/** Greys first and light to dark, then round the hues, each light to dark. */
export function byHue(colours: readonly NamedColour[]): NamedColour[] {
	const key = ({ lab: [l, a, b] }: NamedColour) => {
		if (Math.hypot(a, b) < 0.035) return [0, 0, -l];
		const hue = ((Math.atan2(b, a) * 180) / Math.PI + 375) % 360;
		return [1, Math.floor(hue / 30), -l];
	};
	return colours
		.map((colour) => ({ colour, key: key(colour) }))
		.sort((x, y) => x.key[0] - y.key[0] || x.key[1] - y.key[1] || x.key[2] - y.key[2])
		.map(({ colour }) => colour);
}

export type PaletteOrder = "hue" | "index" | "all";

/** What the palette lists: a search goes through every named colour, by name or number. */
export function paletteList(search: string, order: PaletteOrder): readonly NamedColour[] {
	const q = search.trim().toLowerCase();
	if (q)
		return byHue(NAMED.filter(({ n, name }) => name.toLowerCase().includes(q) || String(n) === q));
	if (order === "index") return PALETTE;
	return byHue(order === "all" ? NAMED : PALETTE);
}
