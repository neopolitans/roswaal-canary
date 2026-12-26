/**
 * What a brush's studio sets, in its groups, as data: each number's name, its
 * span, and how it is read from a style or a brush and put into one. Its
 * widths and thicknesses are drawn on (`ends.ts`), and are not here.
 */

import type { Brush, PenChange, PenSays } from "../../../../core/flow/brush.js";
import { PATH_RANGES, type PathStyle, type Strays } from "../../../../core/flow/recipe.js";
import { LOOKS, type Unit } from "./settings.js";

export const GROUPS = ["Ends", "Pieces", "Pen", "Colour", "Strands"] as const;
export type Group = (typeof GROUPS)[number];

interface Row<Of> {
	label: string;
	min: number;
	max: number;
	step: number;
	limits: readonly [number, number, ...number[]];
	unit: Unit;
	read: (of: Of) => number;
	put: (of: Of, v: number) => Of;
}
export interface StyleRow extends Row<PathStyle> {
	/** The curve that may take its place. */
	curve?: string;
	idle?: (s: PathStyle) => boolean;
}
export type BrushRow = Row<Brush>;

type Span = Pick<StyleRow, "min" | "max" | "step" | "unit">;
const span = (min: number, max: number, step: number, unit: Unit): Span => ({
	min,
	max,
	step,
	unit,
});

const ROPE = { strands: [1, 6], wind: [-20, 20] } as const;
/** What a style leaves out. */
const LEFT_OUT: Partial<Record<keyof PathStyle, number>> = { strands: 1, wind: 2 };

function plain(
	label: string,
	key: keyof typeof PATH_RANGES | keyof typeof ROPE,
	of: Span,
	more: Pick<StyleRow, "curve" | "idle"> = {},
): StyleRow {
	const limits = { ...PATH_RANGES, ...ROPE }[key];
	return {
		label,
		...of,
		limits,
		read: (s) => s[key] ?? LEFT_OUT[key] ?? 0,
		put: (s, v) => ({ ...s, [key]: v }),
		...more,
	};
}

/** How much pieces differ by chance. None is left out of the style. */
const stray = (label: string, key: keyof Strays, of: Span): StyleRow => ({
	label,
	...of,
	limits: [of.min, of.max],
	read: (s) => s.strays?.[key] ?? 0,
	put: ({ strays, ...s }, v) => {
		const { [key]: _, ...rest } = strays ?? {};
		const next: Strays = v ? { ...rest, [key]: v } : rest;
		return Object.keys(next).length > 0 ? { ...s, strays: next } : s;
	},
});

const parts = (s: PathStyle) => s.locks < 2;
export const STYLE_ROWS: Record<Group, readonly StyleRow[]> = {
	Ends: [],
	Pieces: [
		plain("Length", "piece", span(0.1, 4, 0.05, "studs")),
		plain("Overlap", "overlap", span(0, 0.7, 0.01, "%")),
		plain("Tilt", "tip", span(-30, 60, 1, "°"), { curve: "tip" }),
		plain("Twist", "twist", span(-1080, 1080, 5, "°"), { curve: "twist" }),
		stray("Vary size", "size", span(0, 0.8, 0.01, "%")),
		stray("Vary turn", "turn", span(0, 90, 1, "°")),
		stray("Vary place", "place", span(0, 1, 0.01, "%")),
	],
	Pen: [],
	Colour: [stray("Vary colour", "colour", span(0, 1, 0.01, "%"))],
	Strands: [
		plain("Strands", "strands", span(1, 6, 1, "")),
		plain("Winding", "wind", span(-8, 8, 0.1, ""), { idle: (s) => (s.strands ?? 1) < 2 }),
		plain("Split into", "locks", span(1, 16, 1, "")),
		plain("Spread", "spread", span(0, 10, 0.1, "studs"), { idle: parts }),
		plain("Curl", "curl", span(0, 3, 0.05, ""), { idle: parts }),
	],
};

/** What a pen changes of a line, from the least it says to the most; `none`, where it changes nothing. */
function answer(
	label: string,
	says: PenSays,
	change: PenChange,
	end: "from" | "to",
	of: Span,
	none: number,
): BrushRow {
	return {
		label,
		...of,
		limits: [of.min, of.max],
		read: ({ pen }) => pen[says]?.[change]?.[end] ?? none,
		put: (brush, v) => {
			const { [says]: own = {}, ...pen } = brush.pen;
			const { [change]: was = { from: none, to: none }, ...others } = own;
			const now = { ...was, [end]: v };
			const kept = now.from === none && now.to === none ? others : { ...others, [change]: now };
			return {
				...brush,
				pen: Object.keys(kept).length > 0 ? { ...pen, [says]: kept } : pen,
			};
		},
	};
}
const steady = (label: string, key: "live" | "end"): BrushRow => ({
	label,
	...span(0, 1, 0.01, "%"),
	limits: [0, 1],
	read: (brush) => brush.steady[key],
	put: (brush, v) => ({ ...brush, steady: { ...brush.steady, [key]: v } }),
});

export const PEN_ROWS: readonly BrushRow[] = [
	answer("Width, light press", "press", "width", "from", span(0.05, 2, 0.05, "%"), 1),
	answer("Width, hard press", "press", "width", "to", span(0.2, 4, 0.05, "%"), 1),
	answer("Thickness, light press", "press", "thick", "from", span(0.1, 2, 0.05, "%"), 1),
	answer("Thickness, hard press", "press", "thick", "to", span(0.2, 4, 0.05, "%"), 1),
	answer("Lift, pen leaning", "tilt", "tip", "to", span(0, 70, 1, "°"), 0),
	answer("Width, moving fast", "speed", "width", "to", span(0.1, 2, 0.05, "%"), 1),
	steady("Steady while drawing", "live"),
	steady("Steady after", "end"),
];

/** The kinds of piece there are, each with its drawing. */
export const PIECES = LOOKS.path.kinds;

export const LIES = [
	["on", "Lies on"],
	["over", "Stays over"],
	["free", "In the air"],
] as const;
