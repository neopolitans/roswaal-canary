/**
 * What a brush's studio sets, in its groups, as data: each number's name, its
 * span, and how it is read from a style or a brush and put into one. Its
 * widths and thicknesses are drawn on (`ends.ts`), and are not here.
 */

import type { Brush, PenChange, PenSays } from "../../../../core/flow/brush.js";
import {
	FLOW_COUNTS,
	HANG_RANGES,
	HANG_STYLE,
	PATH_RANGES,
	type PathStyle,
	type Strays,
} from "../../../../core/flow/recipe.js";
import { LOOKS, type Unit } from "./settings.js";

export const GROUPS = ["Ends", "Pieces", "Hang", "Pen", "Colour", "Strands"] as const;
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

/** One left out of the style where it is 0. */
const some = (
	label: string,
	key: "coil" | "sag" | "transparency",
	limits: [number, number],
	of: Span,
): StyleRow => ({
	label,
	...of,
	limits,
	read: (s) => s[key] ?? 0,
	put: ({ [key]: _, ...s }, v) => (v ? { ...s, [key]: v } : s) as PathStyle,
});

/** `s`, whose flags, posts and the like turn with the line, or go straight down or up. */
export const following = ({ follow: _, ...s }: PathStyle, on: boolean): PathStyle =>
	on ? { ...s, follow: true } : s;

/** How far the whole hangs between its ends. */
export const HANG_ROWS: readonly StyleRow[] = [some("Sag", "sag", [0, 1], span(0, 0.6, 0.01, "%"))];

/** What a line hangs by, and what is seated on what it hangs from. */
export const HANGS = [
	["", "Nothing"],
	["each", "Each piece"],
	["ends", "Both ends"],
	["start", "Its start"],
] as const;
export const MOUNTS = [
	["rose", "Rose"],
	["hook", "Hook"],
	["knot", "Knot"],
	["bracket", "Bracket"],
] as const;
/** `s` hung by that; a line with no parts of its own has nothing to hang one by one. */
export function hungBy({ hang, ...s }: PathStyle, by: (typeof HANGS)[number][0]): PathStyle {
	if (!by) return s;
	const { by: _, ...was } = hang ?? HANG_STYLE;
	return { ...s, hang: by === "each" ? was : { ...was, by } };
}
export const hungHow = ({ hang, tips }: PathStyle): (typeof HANGS)[number][0] =>
	hang ? (hang.by ?? (tips ? "each" : "ends")) : "";

const held = (
	label: string,
	key: keyof typeof HANG_RANGES,
	of: Span,
	idle: StyleRow["idle"] = () => false,
): StyleRow => ({
	label,
	...of,
	limits: HANG_RANGES[key],
	idle: (s) => !s.hang || idle(s),
	read: (s) => s.hang?.[key] ?? 0,
	put: (s, v) => (s.hang ? { ...s, hang: { ...s.hang, [key]: v } } : s),
});
const notEach = (s: PathStyle) => hungHow(s) !== "each";
export const HUNG_ROWS: readonly StyleRow[] = [
	held("Cord length", "long", span(0, 8, 0.05, "studs"), notEach),
	held("Vary length", "vary", span(0, 1, 0.01, "%"), notEach),
	held("Over a floor", "high", span(0, 20, 0.1, "studs"), notEach),
	held("Looks up", "reach", span(0, 60, 0.5, "studs")),
	held("Cord thickness", "thick", span(0.05, 0.6, 0.01, "studs")),
	held("Mount size", "size", span(0.1, 2, 0.05, "studs")),
];

/** Where another line of a brush runs, beside the first: across it, and out of what that lies on. */
const beside = (label: string, i: 0 | 1): StyleRow => ({
	label,
	...span(-10, 10, 0.05, "studs"),
	limits: [-100, 100],
	read: (s) => s.shift?.[i] ?? 0,
	put: (s, v) => {
		const shift: [number, number] = [...(s.shift ?? [0, 0])];
		shift[i] = v;
		return { ...s, shift };
	},
});
export const BESIDE_ROWS: readonly StyleRow[] = [beside("Across", 0), beside("Up", 1)];

/** The styles a line is made of: its own, and those laid along it as well. */
export const layersOf = (s: PathStyle): readonly PathStyle[] => [s, ...(s.also ?? [])];
/** `s` with another style for one of those. */
export function withLayer(s: PathStyle, i: number, to: PathStyle): PathStyle {
	if (i === 0) return to;
	return { ...s, also: s.also?.map((one, k) => (k === i - 1 ? to : one)) };
}
/** `s` with one more, as itself, beside the last. */
export function layerAdded(s: PathStyle): PathStyle {
	const { also = [], sag: _, ...own } = s;
	const last = layersOf(s)[also.length];
	const by = Math.max(s.w0, s.w1, s.w2) * 1.2;
	return {
		...s,
		also: [...also, { ...own, shift: [(last.shift?.[0] ?? 0) + by, last.shift?.[1] ?? 0] }],
	};
}
/** And without one of them. */
export function layerGone({ also = [], ...s }: PathStyle, i: number): PathStyle {
	const left = also.filter((_, k) => k !== i - 1);
	return left.length > 0 ? { ...s, also: left } : s;
}
export const LAYERS_MOST = FLOW_COUNTS.also[1];

const parts = (s: PathStyle) => s.locks < 2;
/** How high a step of a brush that has a tip is: 0, and it climbs none. */
const RISE: StyleRow = {
	label: "Step height",
	...span(0, 5, 0.05, "studs"),
	limits: [0, 50],
	idle: (s) => !s.tips,
	read: (s) => s.tips?.rise ?? 0,
	put: ({ tips, ...s }, v) => {
		if (!tips) return s;
		const { rise: _, ...own } = tips;
		return { ...s, tips: v ? { ...own, rise: v } : own };
	},
};
export const STYLE_ROWS: Record<Group, readonly StyleRow[]> = {
	Ends: [],
	Pieces: [
		plain("Length", "piece", span(0.1, 4, 0.05, "studs")),
		RISE,
		plain("Overlap", "overlap", span(0, 0.7, 0.01, "%")),
		plain("Tilt", "tip", span(-30, 60, 1, "°"), { curve: "tip" }),
		plain("Twist", "twist", span(-1080, 1080, 5, "°"), { curve: "twist" }),
		stray("Vary size", "size", span(0, 0.8, 0.01, "%")),
		stray("Vary turn", "turn", span(0, 90, 1, "°")),
		stray("Vary place", "place", span(0, 1, 0.01, "%")),
	],
	Hang: [],
	Pen: [],
	Colour: [
		some("Clear", "transparency", [0, 1], span(0, 0.95, 0.01, "%")),
		stray("Vary colour", "colour", span(0, 1, 0.01, "%")),
	],
	Strands: [
		plain("Strands", "strands", span(1, 6, 1, "")),
		plain("Winding", "wind", span(-8, 8, 0.1, ""), {
			idle: (s) => (s.strands ?? 1) < 2 && !s.coil,
		}),
		{
			...some("Coil", "coil", [0, 20], span(0, 5, 0.05, "")),
			idle: (s) => (s.strands ?? 1) > 1,
		},
		plain("Split into", "locks", span(1, 16, 1, "")),
		plain("Spread", "spread", span(0, 10, 0.1, "studs"), { idle: parts }),
		plain("Curl", "curl", span(0, 3, 0.05, ""), { idle: parts }),
	],
};

/** How a brush lays the parts it has instead of pieces. */
const tipped = (
	label: string,
	key: "turn" | "gap",
	limits: [number, number],
	of: Span,
): StyleRow => ({
	label,
	...of,
	limits,
	read: (s) => s.tips?.[key] ?? 0,
	put: (s, v) => (s.tips ? { ...s, tips: { ...s.tips, [key]: v } } : s),
});
export const TIP_ROWS: readonly StyleRow[] = [
	tipped("Turned", "turn", [-360, 360], span(-180, 180, 15, "°")),
	tipped("Gap", "gap", [-0.9, 50], span(-0.8, 4, 0.05, "%")),
];
export const TIP_FITS = [
	["whole", "As it is"],
	["stretch", "Stretched to fit"],
] as const;
export const TIP_ORDERS = [
	["turn", "In turn"],
	["chance", "By chance"],
] as const;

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
