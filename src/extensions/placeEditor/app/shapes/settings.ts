/**
 * What the shapes' panel sets, as data by type of shape: each number's name,
 * unit and usual span, each kind of piece, and what a number becomes as a
 * curve is drawn for it. A number may be typed past its span, as far as a
 * recipe takes. Another type of shape is another entry in `LOOKS`.
 */

import {
	type ColourStop,
	type CurveStop,
	FLOW_COUNTS,
	type FlowShape,
	PATH_CURVES,
	PATH_RANGES,
	type PathShape,
	type PathStyle,
	RINGS_CURVES,
	RINGS_RANGES,
	type RingsShape,
	SHAPE_NAMES,
	type WaterShape,
} from "../../../../core/flow/recipe.js";
import type { ColorKeypoint, NumberKeypoint } from "../../../../core/rbx/dom.js";
import { stopsOf } from "./sculpture.js";
import { WATER_LOOKS } from "./water.js";

/** A shape whose settings are in `LOOKS`: water's are in `water.ts`. */
export type Styled = PathShape | RingsShape;
/** One with colours, and with numbers or curves of its own. */
export type Dyed = Styled | WaterShape;
export const isDyed = (f: FlowShape): f is Dyed => f.type !== "blocks";
export const isStyled = (f: FlowShape): f is Styled => f.type === "path" || f.type === "rings";
export type Unit = "studs" | "%" | "°" | "";

export interface NumberRow {
	key: string;
	label: string;
	min: number;
	max: number;
	step: number;
	unit: Unit;
	/** The curve that can be drawn in its place. */
	curve?: string;
	/** Another setting has made it do nothing. */
	idle?: (f: Styled) => boolean;
}

/** A kind of piece: its name, and a drawing of two in a row in a box 24 by 20. */
type Kind = readonly [id: string, name: string, line?: string];

/** A curve's name, what its numbers may be, and its first points: as the shape is without one. */
export interface CurveLook {
	label: string;
	limits: { min: number; max: number };
	from: (f: never) => (readonly [t: number, v: number])[];
}

interface Look {
	/** What it is called with no more said of it. */
	name: string;
	/** Where a curve or the colours begin and end. */
	ends: readonly [string, string];
	/** The style's own word for the kind of piece, and what it may be. */
	kindKey: string;
	kinds: readonly Kind[];
	rows: readonly NumberRow[];
	curves: Record<string, CurveLook>;
	/** Curves of no number, each a row by itself. */
	alone: readonly string[];
	ranges: Record<string, readonly [number, number, number]>;
}

const evenly = (n: number, of: (t: number) => number) =>
	Array.from({ length: n }, (_, i) => [i / (n - 1), of(i / (n - 1))] as const);
const spanOf = ([min, max]: readonly [number, number, number]) => ({ min, max });
const path = (test: (s: PathStyle, closed: boolean) => boolean): NumberRow["idle"] => {
	return (f) => f.type === "path" && test(f.s, !!f.closed);
};

const PATH: Look = {
	name: "Line",
	ends: ["start", "end"],
	kindKey: "shape",
	kinds: [
		["plate", "Plates", "M3 5l8-1 1 11-8 1zM13 4l8 1-1 11-8-1z"],
		[
			"rope",
			"Square",
			"M2 8h9v8H2zM2 8l3-3h9l-3 3M11 16l3-3V5M14 8h5l3-3h-8M19 8v8h-8M19 16l3-3V5",
		],
		["scale", "Scales", "M8 3l6 7-6 7-6-7zM13.5 6L16 3l6 7-6 7-2.5-3"],
		[
			"round",
			"Round",
			"M4.5 5a2.5 5 0 1 0 0 10a2.5 5 0 1 0 0-10M4.5 5h14M4.5 15h14M18.5 5a2.5 5 0 0 1 0 10M11.5 5a2.5 5 0 0 1 0 10",
		],
		[
			"bead",
			"Beads",
			"M2 10a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M12.5 10a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0",
		],
		["fin", "Fins", "M1 16h22M4 16L11 4v12M14 16l7-12v12"],
	],
	rows: [
		{ key: "piece", label: "Piece length", min: 0.1, max: 4, step: 0.05, unit: "studs" },
		{ key: "overlap", label: "Overlap", min: 0, max: 0.7, step: 0.01, unit: "%" },
		{
			key: "w0",
			label: "Width, start",
			min: 0.05,
			max: 6,
			step: 0.05,
			unit: "studs",
			curve: "width",
		},
		{
			key: "w1",
			label: "Width, middle",
			min: 0.05,
			max: 6,
			step: 0.05,
			unit: "studs",
			idle: path((s) => !!s.curves?.width),
		},
		{
			key: "w2",
			label: "Width, end",
			min: 0.05,
			max: 6,
			step: 0.05,
			unit: "studs",
			idle: path((s, closed) => closed || !!s.curves?.width),
		},
		{ key: "twist", label: "Twist", min: -1080, max: 1080, step: 5, unit: "°", curve: "twist" },
		{ key: "tip", label: "Tilt up", min: -30, max: 40, step: 1, unit: "°", curve: "tip" },
		{
			key: "thick",
			label: "Thickness",
			min: 0.05,
			max: 1.5,
			step: 0.01,
			unit: "studs",
			curve: "thick",
			idle: path((s) => !["plate", "scale", "fin"].includes(s.shape)),
		},
		{ key: "strands", label: "Strands", min: 1, max: 6, step: 1, unit: "" },
		{
			key: "wind",
			label: "Winding",
			min: -8,
			max: 8,
			step: 0.1,
			unit: "",
			idle: path((s) => (s.strands ?? 1) < 2),
		},
		{ key: "locks", label: "Split into", min: 1, max: 16, step: 1, unit: "" },
		{
			key: "spread",
			label: "Spread",
			min: 0,
			max: 10,
			step: 0.1,
			unit: "studs",
			idle: path((s) => s.locks < 2),
		},
		{
			key: "curl",
			label: "Curl",
			min: 0,
			max: 3,
			step: 0.05,
			unit: "",
			idle: path((s) => s.locks < 2),
		},
	],
	curves: {
		width: {
			label: "Width",
			limits: spanOf(PATH_CURVES.width),
			from: ({ s, closed }: PathShape) => {
				const end = closed ? s.w0 : s.w2;
				return [
					[0, s.w0],
					[1 / 3, s.w1],
					[2 / 3, s.w1 * 0.92 + end * 0.08],
					[1, end],
				];
			},
		},
		twist: {
			label: "Twist",
			limits: spanOf(PATH_CURVES.twist),
			from: ({ s }: PathShape) =>
				s.wavy ? evenly(9, (t) => s.twist * Math.sin(t * 9) * 0.35) : evenly(2, (t) => s.twist * t),
		},
		tip: {
			label: "Tilt up",
			limits: spanOf(PATH_CURVES.tip),
			from: ({ s }: PathShape) => evenly(2, () => s.tip),
		},
		thick: {
			label: "Thickness",
			limits: spanOf(PATH_CURVES.thick),
			from: ({ s }: PathShape) => evenly(2, () => s.thick),
		},
	},
	alone: [],
	ranges: { ...PATH_RANGES, strands: [1, 6, 1], wind: [-20, 20, 0.0001] },
};

const RINGS: Look = {
	name: "Rings",
	ends: ["top", "foot"],
	kindKey: "skin",
	kinds: [
		["plates", "Plates"],
		["fitted", "Fitted"],
		["loose", "Loose"],
	],
	rows: [
		{ key: "sides", label: "Folds", min: 3, max: 24, step: 1, unit: "" },
		{ key: "fold", label: "Fold depth", min: 0, max: 0.5, step: 0.01, unit: "%", curve: "fold" },
		{ key: "turn", label: "Twist", min: -180, max: 180, step: 2, unit: "°", curve: "twist" },
		{ key: "rows", label: "Rows", min: 1, max: 24, step: 1, unit: "" },
		{ key: "overlap", label: "Overlap", min: 0, max: 0.6, step: 0.01, unit: "%" },
		{ key: "tip", label: "Tilt out", min: -15, max: 30, step: 1, unit: "°", curve: "tip" },
		{
			key: "thick",
			label: "Thickness",
			min: 0.05,
			max: 1.5,
			step: 0.01,
			unit: "studs",
			curve: "thick",
		},
	],
	curves: {
		width: { label: "Width", limits: spanOf(RINGS_CURVES.width), from: () => evenly(2, () => 1) },
		fold: {
			label: "Fold depth",
			limits: spanOf(RINGS_CURVES.fold),
			from: ({ s }: RingsShape) => evenly(2, (t) => Math.min(0.5, s.fold * (t === 0 ? 0.3 : 1))),
		},
		twist: {
			label: "Twist",
			limits: spanOf(RINGS_CURVES.twist),
			from: ({ s }: RingsShape) => evenly(5, (t) => s.turn * t * t),
		},
		tip: {
			label: "Tilt out",
			limits: spanOf(RINGS_CURVES.tip),
			from: ({ s }: RingsShape) => evenly(2, () => s.tip),
		},
		thick: {
			label: "Thickness",
			limits: spanOf(RINGS_CURVES.thick),
			from: ({ s }: RingsShape) => evenly(2, () => s.thick),
		},
	},
	alone: ["width"],
	ranges: RINGS_RANGES,
};

export const LOOKS: Record<Styled["type"], Look> = { path: PATH, rings: RINGS };

/** What a shape is called: a line by its brush, and a closed one without a brush is a loop. */
export function nameOfShape(f: FlowShape): string {
	if (f.brush) return f.brush;
	if (!isStyled(f)) return SHAPE_NAMES[f.type];
	return f.type === "path" && f.closed ? "Loop" : LOOKS[f.type].name;
}

/** The one at `i` told from the others of that name, as the place will: "Lantern String 2". */
export function nameAmong(shapes: readonly FlowShape[], i: number): string {
	const name = nameOfShape(shapes[i]);
	return `${name} ${shapes.slice(0, i + 1).filter((f) => nameOfShape(f) === name).length}`;
}

/** The curves of a shape's style by name. */
export const curvesOf = (f: Dyed): Record<string, CurveStop[] | undefined> =>
	(("curves" in f.s && f.s.curves) || {}) as Record<string, CurveStop[] | undefined>;
/** And what there is to say of one of them. */
export const curveLook = (f: Dyed, curve: string): CurveLook =>
	isStyled(f) ? LOOKS[f.type].curves[curve] : WATER_LOOKS[f.type].curves[curve];

/** `f` with `stops` for `curve`, or with none. Round a loop the last is as the first, but a twist's. */
export function withCurve(f: Dyed, curve: string, stops: CurveStop[] | null): Dyed {
	const curves = { ...curvesOf(f) };
	if (stops) {
		const tied = f.type === "path" && f.closed && curve !== "twist";
		curves[curve] = tied ? [...stops.slice(0, -1), { ...stops[0], t: 1 }] : stops;
	} else delete curves[curve];
	const { curves: _, ...s } = f.s as PathStyle;
	return { ...f, s: { ...s, ...(Object.keys(curves).length ? { curves } : {}) } } as Dyed;
}

/** The first points of a curve, as the shape is without it. */
export const firstCurve = (f: Dyed, curve: string): CurveStop[] =>
	curveLook(f, curve)
		.from(f as never)
		.map(([t, v]) => ({ t, v }));

/** `f` with `stops` for its colours. Two are the first and the last; round a loop the last is the first. */
export function withColours(f: Dyed, stops: ColourStop[]): Dyed {
	const { colours: _, ...s } = f.s;
	const last = stops[stops.length - 1];
	const loop = f.type === "path" && !!f.closed;
	const list = loop ? [...stops.slice(0, -1), { ...last, c: stops[0].c }] : stops;
	const c2 = loop && list.length > 2 ? list[list.length >> 1].c : last.c;
	return {
		...f,
		s: {
			...s,
			c1: stops[0].c,
			c2,
			...(list.length > 2 ? { colours: list.slice(0, FLOW_COUNTS.stops[1]) } : {}),
		},
	} as Dyed;
}

const part = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255;
const byte = (v: number) =>
	Math.min(255, Math.max(0, Math.round(v * 255)))
		.toString(16)
		.padStart(2, "0");

/** Colours and curves as the editors in Properties have them, and back. */
export const colourKeys = (f: FlowShape): ColorKeypoint[] =>
	stopsOf(f).map(({ t, c }) => [t, part(c, 1), part(c, 3), part(c, 5), 0]);
export const colourStops = (keys: readonly ColorKeypoint[]): ColourStop[] =>
	keys.map(([t, r, g, b]) => ({ t, c: `#${byte(r)}${byte(g)}${byte(b)}` }));
export const curveKeys = (stops: readonly CurveStop[]): NumberKeypoint[] =>
	stops.map(({ t, v, e }) => [t, v, e ?? 0]);
export const curveStops = (keys: readonly NumberKeypoint[]): CurveStop[] =>
	keys.map(([t, v, e]) => ({ t, v, ...(e ? { e } : {}) }));

/** A number of a style as a person reads it. */
export function said(v: number, unit: Unit): string {
	if (unit === "%") return `${Math.round(v * 100)}%`;
	const neat = Math.round(v * 100) / 100;
	return unit === "°" ? `${neat}°` : `${neat}`;
}
