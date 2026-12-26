/** How Roswaal's own brushes are written down: what each says of itself, and all else as a new one has it. */

import type { Brush, PenAnswers } from "../brush.js";
import {
	type ColourStop,
	type CurveStop,
	HANG_STYLE,
	type Hang,
	PATH_STYLE,
	type PathStyle,
	type Taper,
	type Tip,
	type TipPart,
	type Tips,
	type Vec,
} from "../recipe.js";
import { tipWidth } from "../tips.js";

/** Tapers `long` of the line at its start and `far` at its end, as fine as `shape` and `tail` say. */
export const thin = (long: number, shape: number, far = long, tail = shape): Taper =>
	far === long && tail === shape
		? { start: { long, shape } }
		: { start: { long, shape }, end: { long: far, shape: tail } };
/** Colours evenly along. */
export const dyed = (...colours: string[]): ColourStop[] =>
	colours.map((c, i) => ({ t: i / (colours.length - 1), c }));
/** To and fro `times`, `much` either way. */
export const swaying = (much: number, times: number): CurveStop[] =>
	Array.from({ length: times + 1 }, (_, i) => ({ t: i / times, v: i % 2 ? much : -much }));

/** Pressed, a line is wider and a little thicker; leant on, its pieces lift. */
export const pressed = (from: number, to: number, more: PenAnswers["press"] = {}): PenAnswers => ({
	press: { width: { from, to }, ...more },
	tilt: { tip: { from: 0, to: 28 } },
});

/** How a brush hangs, all else as a new one that does. */
export const hung = (own: Partial<Hang>): Hang => ({ ...HANG_STYLE, ...own });
export const IRON = "#2f3236";

export interface Making {
	/** Where it is not its name: one called something else before keeps the id it is saved by. */
	id?: string;
	pen?: PenAnswers;
	steady?: Brush["steady"];
	note?: string;
}

/** A whole style from what is said of it: its end has a taper of its own where that is not as its start. */
export function styleFor(own: Partial<PathStyle>): PathStyle {
	const s: PathStyle = { ...PATH_STYLE, lie: "on", ...own };
	const { taper } = s;
	if (taper && !taper.end && (s.w0 !== s.w2 || s.thick0 !== s.thick2))
		s.taper = { ...taper, end: taper.start };
	return s;
}

export function brush(name: string, s: Partial<PathStyle>, making: Making = {}): Brush {
	return {
		id: making.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
		name,
		...(making.note ? { note: making.note } : {}),
		s: styleFor(s),
		pen: making.pen ?? pressed(0.45, 1.6),
		penEnds: false,
		steady: making.steady ?? { live: 0.35, end: 0.45 },
	};
}

export const block = (p: Vec, s: Vec, c: string): TipPart => ({ p, s, c });
/** Copies of `tips`, as wide as they are made. */
export const copied = (
	name: string,
	tips: Tips,
	s: Partial<PathStyle> = {},
	making?: Making,
): Brush => {
	const wide = tipWidth(tips);
	return brush(name, { w0: wide, w1: wide, w2: wide, tip: 0, tips, ...s }, making);
};
/** A brush whose copies are all as large as they are made, however hard a pen is pressed. */
export const STILL: Making = { pen: {} };

/** A line laid along with another, or copies of `tips` along it. */
export function layer(own: Partial<PathStyle>, tips?: Tips): PathStyle {
	const wide = tips ? tipWidth(tips) : 0;
	const { lie: _, ...s } = styleFor({
		...(tips ? { w0: wide, w1: wide, w2: wide, tip: 0, tips } : {}),
		...own,
	});
	return s;
}

const TURNS = {
	x: undefined,
	y: [
		[0, 1, 0],
		[-1, 0, 0],
		[0, 0, 1],
	],
	z: [
		[0, 0, 1],
		[0, 1, 0],
		[-1, 0, 0],
	],
} as const;
/** A cylinder `thick` across and `long` the way it lies. */
export const rod = (
	p: Vec,
	thick: number,
	long: number,
	c: string,
	way: "x" | "y" | "z" = "y",
): TipPart => ({
	g: 2,
	p,
	...(TURNS[way] ? { r: TURNS[way] as unknown as [Vec, Vec, Vec] } : {}),
	s: [long, thick, thick],
	c,
});
export const ball = (p: Vec, across: number, c: string): TipPart => ({
	g: 3,
	p,
	s: [across, across, across],
	c,
});
/** The axes of something turned `degrees` about X, Y or Z. */
export function turned(about: "x" | "y" | "z", degrees: number): [Vec, Vec, Vec] {
	const c = Math.round(Math.cos((degrees * Math.PI) / 180) * 1e6) / 1e6;
	const s = Math.round(Math.sin((degrees * Math.PI) / 180) * 1e6) / 1e6;
	if (about === "x")
		return [
			[1, 0, 0],
			[0, c, s],
			[0, -s, c],
		];
	if (about === "y")
		return [
			[c, 0, -s],
			[0, 1, 0],
			[s, 0, c],
		];
	return [
		[c, s, 0],
		[-s, c, 0],
		[0, 0, 1],
	];
}
/** A block turned `degrees` about one way of the tip's. */
export const leaning = (
	p: Vec,
	s: Vec,
	c: string,
	about: "x" | "y" | "z",
	degrees: number,
): TipPart => ({
	p,
	r: turned(about, degrees),
	s,
	c,
});
/** A wedge: full height at its back, +Z, and nothing at its front; turned `degrees` about upright. */
export const wedge = (p: Vec, s: Vec, c: string, degrees = 0): TipPart => ({
	g: 1,
	p,
	...(degrees ? { r: turned("y", degrees) } : {}),
	s,
	c,
});
export const tip = (name: string, size: Vec, parts: TipPart[], often?: number): Tip => ({
	name,
	size,
	parts,
	...(often === undefined ? {} : { often }),
});
