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
	RIPPLES_RANGES,
	SWELL_RANGES,
	WAVE_CURVES,
	WAVE_RANGES,
	type WaterShape,
	type WaveStyle,
} from "../../../../core/flow/recipe.js";
import type { WaterKind } from "../../../../core/flow/waterBrush.js";
import type { CurveLook, NumberRow, Unit } from "./settings.js";

export const isWater = (f: FlowShape): f is WaterShape =>
	f.type === "wave" || f.type === "fall" || f.type === "ripples" || f.type === "swell";

type Limits = Record<string, readonly [number, number, number]>;

export interface WaterLook {
	/** The number its size is said by, and all of them that grow with it. */
	main: string;
	sized: readonly string[];
	groups: Readonly<Record<string, readonly NumberRow[]>>;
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

export const WATER_LOOKS: Readonly<Record<WaterKind, WaterLook>> = {
	wave: {
		main: "high",
		sized: ["high", "base", "lip", "claw", "piece"],
		groups: {
			Shape: [
				curved("Height", "high", [0.5, 40, 0.1], "studs"),
				curved("Front to back", "base", [0.5, 50, 0.1], "studs"),
				curved("Leans over", "lean", [-0.5, 1.5, 0.01], "%"),
				curved("Curls over", "curl", [0, 300, 1], "°"),
				curved("Hollow", "hollow", [0, 1, 0.01], "%"),
				curved("Lip", "lip", [0, 8, 0.05], "studs"),
				row("Ends die away", "ends", [0, 0.5, 0.01], "%"),
			],
			Foam: [
				FOAM_FROM,
				row("Claws", "claws", [0, 60, 1]),
				row("Claw length", "claw", [0.05, 12, 0.05], "studs"),
				row("Claw hook", "hook", [0, 240, 1], "°"),
				row("Lines", "lines", [0, 6, 1]),
				row("Drops", "drops", [0, 80, 1]),
			],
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
				row("Rows", "rows", [3, 40, 1]),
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
			Pieces: [row("Length", "piece", [0.2, 8, 0.05], "studs"), VARY],
		},
		curves: {},
		ranges: RIPPLES_RANGES,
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
			Pieces: [row("Length", "piece", [0.5, 10, 0.1], "studs")],
		},
		curves: {},
		ranges: SWELL_RANGES,
	},
};

type Style = WaterShape["s"];

/** A style of `kind` so many times as large, its skin so many times as thick. */
export function waterSized<S extends Style>(kind: WaterKind, s: S, width = 1, thick = 1): S {
	const { sized } = WATER_LOOKS[kind];
	const numbers = s as unknown as Record<string, number>;
	const curves = "curves" in s ? (s.curves as Record<string, CurveStop[]> | undefined) : undefined;
	return {
		...s,
		...Object.fromEntries(sized.map((key) => [key, numbers[key] * width])),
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
