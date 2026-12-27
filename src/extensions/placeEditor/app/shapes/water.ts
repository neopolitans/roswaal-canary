/**
 * What there is to set of water, by its kind, as data: which of its numbers
 * its size is, its rows in groups, and the curves that may take their place.
 * `wet.ts` draws it, and `core/flow/waterBrush.ts` says what a brush of it is.
 */

import {
	type CurveStop,
	FALL_CURVES,
	FALL_RANGES,
	type FallStyle,
	type FlowShape,
	FOAM_RANGES,
	RIPPLES_RANGES,
	SEA_RANGES,
	SWELL_RANGES,
	WAVE_CURVES,
	WAVE_RANGES,
	type WaterShape,
	type WaveStyle,
} from "../../../../core/flow/recipe.js";
import { CURLS_OVER, SPILLS } from "../../../../core/flow/sea/breaker.js";
import { WATER_KINDS, type WaterKind } from "../../../../core/flow/waterBrush.js";
import type { CurveLook, NumberRow, Unit } from "./settings.js";

export const isWater = (f: FlowShape): f is WaterShape =>
	WATER_KINDS.some((kind) => kind === f.type);

type Limits = Record<string, readonly [number, number, number]>;

type Groups = Readonly<Record<string, readonly NumberRow[]>>;

export interface WaterLook {
	/** The number its size is said by, and all of them that grow with it. */
	main: string;
	sized: readonly string[];
	groups: Groups;
	/** Those of one made in an older way, where they are others. */
	was?: Groups;
	curves: Readonly<Record<string, CurveLook>>;
	ranges: Limits;
}

const row = (
	label: string,
	key: string,
	[min, max, step]: readonly [number, number, number],
	unit: Unit = "",
	curve?: string,
): NumberRow => ({ key, label, min, max, step, unit, ...(curve ? { curve } : {}) });
/** A row that a curve of the same name may take the place of. */
const curved = (
	label: string,
	key: string,
	span: readonly [number, number, number],
	unit: Unit = "",
) => row(label, key, span, unit, key);

const limitsOf = ([min, max]: readonly [number, number, number]) => ({ min, max });
const even = (v: number) => [[0, v] as const, [1, v] as const];
const waveCurve = (label: string, key: keyof typeof WAVE_CURVES): CurveLook => ({
	label,
	limits: limitsOf(WAVE_CURVES[key]),
	from: ({ s }: { s: WaveStyle }) =>
		key === "high"
			? [
					[0, 0],
					[0.3, s.high * 0.6],
					[0.55, s.high],
					[0.8, s.high * 0.75],
					[1, 0],
				]
			: even(s[key]),
});

const FOAM_FROM = row("Foam from", "foamAt", [0, 1, 0.01], "%");
const VARY = row("Vary", "vary", [0, 1, 0.01], "%");

/** How finely it is cut. What is shown of it is how many pieces that comes to: `DetailRow.tsx`. */
export const DETAIL_ROW = row("Detail", "detail", [0, 1, 0.01], "%");
/** What of a wave is there in every way it has been made. */
const WAVE_SHAPE = [
	curved("Height", "high", [0.5, 40, 0.1], "studs"),
	curved("Front to back", "base", [0.5, 50, 0.1], "studs"),
	curved("Leans over", "lean", [-0.5, 1.5, 0.01], "%"),
	curved("Curls over", "curl", [0, 300, 1], "°"),
	curved("Hollow", "hollow", [0, 1, 0.01], "%"),
	curved("Lip", "lip", [0, 8, 0.05], "studs"),
	row("Ends die away", "ends", [0, 0.5, 0.01], "%"),
];
/** And of those that follow it. */
const BEHIND = [
	row("Waves behind", "sets", [0, 8, 1]),
	row("Apart", "apart", [1, 120, 0.5], "studs"),
];
const CLAWS = [
	row("Claws", "claws", [0, 60, 1]),
	row("Claw length", "claw", [0.05, 12, 0.05], "studs"),
	row("Claw hook", "hook", [0, 240, 1], "°"),
];
const DROPS = row("Drops", "drops", [0, 80, 1]);

export const WATER_LOOKS: Readonly<Record<WaterKind, WaterLook>> = {
	wave: {
		main: "high",
		sized: ["high", "base", "lip", "claw", "piece", "apart"],
		groups: {
			Shape: [...WAVE_SHAPE, ...BEHIND],
			Foam: [FOAM_FROM, ...CLAWS, DROPS, row("Stripes", "lines", [0, 6, 1]), VARY],
			Pieces: [DETAIL_ROW],
		},
		was: {
			Shape: WAVE_SHAPE,
			Foam: [FOAM_FROM, ...CLAWS, row("Lines", "lines", [0, 6, 1]), DROPS],
			Pieces: [
				row("Length", "piece", [0.4, 8, 0.05], "studs"),
				row("Rows", "rows", [3, 24, 1]),
				VARY,
			],
		},
		curves: {
			high: waveCurve("Height", "high"),
			base: waveCurve("Front to back", "base"),
			lean: waveCurve("Leans over", "lean"),
			curl: waveCurve("Curls over", "curl"),
			hollow: waveCurve("Hollow", "hollow"),
			lip: waveCurve("Lip", "lip"),
		},
		ranges: WAVE_RANGES,
	},
	fall: {
		main: "width",
		sized: ["width"],
		groups: {
			Shape: [
				row("Width", "width", [0.1, 40, 0.1], "studs"),
				row("Falls", "drop", [0.5, 80, 0.1], "studs"),
				row("Speed off the edge", "speed", [0, 12, 0.1], "studs"),
				row("Spreads", "spread", [0, 5, 0.05], "%", "width"),
				row("Flat before the edge", "run", [0, 10, 0.1], "studs"),
			],
			Foam: [
				FOAM_FROM,
				row("Splash", "splash", [0, 60, 1]),
				row("Splash height", "leap", [0.05, 12, 0.05], "studs"),
				row("Ripples", "ripples", [0, 8, 1]),
			],
			Pieces: [
				row("Strands", "strands", [1, 24, 1]),
				row("Parting", "part", [0, 1, 0.01], "%"),
				row("Folds", "fold", [0, 2, 0.01], "%"),
				DETAIL_ROW,
				VARY,
			],
		},
		curves: {
			width: {
				label: "Width, as it falls",
				limits: limitsOf(FALL_CURVES.width),
				from: ({ s }: { s: FallStyle }) => [
					[0, 1],
					[1, s.spread],
				],
			},
		},
		ranges: FALL_RANGES,
	},
	ripples: {
		main: "gap",
		sized: ["first", "gap", "width", "piece"],
		groups: {
			Shape: [
				row("Rings", "rings", [1, 24, 1]),
				row("First ring", "first", [0, 30, 0.1], "studs"),
				row("Apart", "gap", [0.2, 20, 0.1], "studs"),
				row("Width", "width", [0.05, 6, 0.05], "studs"),
				row("Thinner outwards", "thin", [0, 1, 0.01], "%"),
				row("Broken", "broken", [0, 0.95, 0.01], "%"),
				row("A wake opens", "open", [0, 80, 1], "°"),
			],
			Pieces: [DETAIL_ROW, VARY],
		},
		curves: {},
		ranges: RIPPLES_RANGES,
	},
	sea: {
		main: "size",
		sized: ["size"],
		groups: {
			Shape: [
				row("Size", "size", [0.5, 60, 0.1], "studs"),
				row("Spreads", "spread", [0.2, 3, 0.01], "%"),
				row("How much", "much", [0.2, 3, 0.01], "%"),
				row("Beach climbs", "rise", [0, 1, 0.01], "%"),
				VARY,
			],
			Pieces: [DETAIL_ROW],
		},
		curves: {},
		ranges: SEA_RANGES,
	},
	foam: {
		main: "size",
		sized: ["size"],
		groups: {
			Shape: [
				row("Size", "size", [0.1, 12, 0.05], "studs"),
				row("Spreads", "spread", [0.2, 3, 0.01], "%"),
				row("How much", "much", [0.2, 3, 0.01], "%"),
				row("Raised", "raised", [0, 2, 0.01], "%"),
				VARY,
			],
			Pieces: [DETAIL_ROW],
		},
		curves: {},
		ranges: FOAM_RANGES,
	},
	swell: {
		main: "high",
		sized: ["high"],
		groups: {
			Shape: [
				row("Height", "high", [0, 12, 0.05], "studs"),
				row("Crest to crest", "long", [1, 60, 0.5], "studs"),
				row("Way it goes", "way", [-180, 180, 5], "°"),
				row("Sharp crests", "sharp", [0, 1, 0.01], "%"),
				VARY,
			],
			Foam: [FOAM_FROM],
			Pieces: [DETAIL_ROW],
		},
		curves: {},
		ranges: SWELL_RANGES,
	},
};

/** What a wave does, by how many degrees its lip turns. */
export const OVERS = [
	["Rolls", 0],
	["Spills", SPILLS],
	["Curls over", CURLS_OVER],
] as const;
/** The one of them so many degrees are nearest to. */
export const overOf = (curl: number): (typeof OVERS)[number][0] =>
	curl < SPILLS / 2 ? "Rolls" : curl < (SPILLS + CURLS_OVER) / 2 ? "Spills" : "Curls over";

type Style = WaterShape["s"];

/** A style of `kind` so many times as large, its skin so many times as thick. */
export function waterSized<S extends Style>(kind: WaterKind, s: S, width = 1, thick = 1): S {
	const { sized } = WATER_LOOKS[kind];
	const numbers = s as unknown as Record<string, number>;
	const curves = "curves" in s ? (s.curves as Record<string, CurveStop[]> | undefined) : undefined;
	return {
		...s,
		...Object.fromEntries(
			sized.filter((key) => numbers[key] !== undefined).map((key) => [key, numbers[key] * width]),
		),
		thick: s.thick * thick,
		...(curves && kind === "wave"
			? {
					curves: Object.fromEntries(
						Object.entries(curves).map(([key, stops]) => [
							key,
							sized.includes(key) ? stops.map((q) => ({ ...q, v: q.v * width })) : stops,
						]),
					),
				}
			: {}),
	};
}

/** How large it is said to be, studs: how high a wave is, how wide a fall. */
export function waterSize(kind: WaterKind, s: Style): number {
	const { main } = WATER_LOOKS[kind];
	const high = kind === "wave" ? (s as WaveStyle).curves?.high : undefined;
	if (high) return Math.max(...high.map((q) => q.v));
	return (s as unknown as Record<string, number>)[main];
}
