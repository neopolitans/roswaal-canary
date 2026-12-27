/**
 * Brushes that make water: waves, falls, ripples and swell. Each is a shape of
 * its own and not a line of pieces, so what such a brush holds is that shape's
 * style, and a stroke says where it goes.
 */

import {
	FALL_STYLE,
	type FallStyle,
	type FlowShape,
	FOAM_STYLE,
	type FoamStyle,
	madeNew,
	RIPPLES_STYLE,
	type RipplesStyle,
	readRecipe,
	SEA_STYLE,
	type SeaStyle,
	SWELL_STYLE,
	type SwellStyle,
	WAVE_STYLE,
	type WaterShape,
	type WaveStyle,
} from "./recipe.js";

import { FOAM_PLACED } from "./sea/foam.js";
import { SEA_PLACED } from "./sea/seas.js";

export const WATER_KINDS = ["wave", "fall", "ripples", "swell", "foam", "sea"] as const;
export type WaterKind = (typeof WATER_KINDS)[number];

interface WaterStyles {
	wave: WaveStyle;
	fall: FallStyle;
	ripples: RipplesStyle;
	swell: SwellStyle;
	foam: FoamStyle;
	sea: SeaStyle;
}
/** How each kind of water starts. */
export const WATER_STYLES: Readonly<WaterStyles> = {
	wave: WAVE_STYLE,
	fall: FALL_STYLE,
	ripples: RIPPLES_STYLE,
	swell: SWELL_STYLE,
	foam: FOAM_STYLE,
	sea: SEA_STYLE,
};

interface WaterBrushOf<K extends WaterKind> {
	id: string;
	name: string;
	note?: string;
	by?: string;
	tags?: string[];
	kind: K;
	s: WaterStyles[K];
	/** What a pen changes of it: nothing yet. Here so that both sorts of brush can be asked alike. */
	pen: Record<string, never>;
	penEnds: boolean;
	steady: { live: number; end: number };
	extra?: Record<string, unknown>;
}
export type WaterBrush = { [K in WaterKind]: WaterBrushOf<K> }[WaterKind];

/** Half of how long a usual stroke of each is, of its size. */
const SEA_LONG = {
	chop: 9,
	spray: 1.6,
	wash: 1.7,
	burst: 1,
	whirl: 1,
	ribbon: 1.1,
	paper: 3.4,
	scales: 3.5,
} as const satisfies Record<SeaStyle["kind"], number>;

/** Water of `kind` with `s`, about as large as it is: to show a brush by, and to read a style with. */
export function waterSample(kind: WaterKind, s: object): unknown {
	const at = (x: number, y: number, z: number) => ({ p: [x, y, z] });
	if (kind === "wave")
		return { type: kind, pts: [at(-16, 0, 5), at(-6, 0, 0), at(6, 0, -1), at(16, 0, 4)], s };
	if (kind === "sea") {
		const { kind: of = SEA_STYLE.kind, size = SEA_STYLE.size } = s as Partial<SeaStyle>;
		const long = size * SEA_LONG[of];
		const pts = SEA_PLACED[of]
			? [at(0, 0, 0)]
			: [
					at(-long, 0, long * 0.14),
					at(-long / 3, 0, 0),
					at(long / 3, 0, 0),
					at(long, 0, long * 0.1),
				];
		return { type: kind, pts, seed: 1, s };
	}
	if (kind === "foam") {
		const { kind: of = FOAM_STYLE.kind, size = FOAM_STYLE.size } = s as Partial<FoamStyle>;
		const by = size / FOAM_STYLE.size;
		const placed = FOAM_PLACED[of];
		const pts =
			placed === "at"
				? [at(0, 0, 0)]
				: placed
					? [at(-6 * by, 0, -2 * by), at(6 * by, 0, 2 * by)]
					: [
							at(-12 * by, 0, 2 * by),
							at(-4 * by, 0, -1 * by),
							at(4 * by, 0, 1 * by),
							at(12 * by, 0, -2 * by),
						];
		return { type: kind, pts, seed: 1, s };
	}
	if (kind === "fall") return { type: kind, pts: [at(0, 20, 0)], way: [0, 0, 1], s };
	if (kind === "ripples") return { type: kind, pts: [at(0, 0, 0)], s };
	return { type: kind, rx: 18, rz: 10, s };
}

/** `v` as a style of that kind of water, each number in its limits, or why it is not one. */
export function readWaterStyle<K extends WaterKind>(
	kind: K,
	v: object,
): { style: WaterStyles[K]; problem?: undefined } | { style?: undefined; problem: string } {
	const { shape, problem } = readRecipe(waterSample(kind, v));
	return shape ? { style: (shape as WaterShape).s as WaterStyles[K] } : { problem };
}

/** A brush of ripples with this among its words is for the way a boat went, and is shown so. */
export const WAKE = "wake";

/** Water made with `brush`, to show it by. */
export function waterShape({ kind, s, tags }: WaterBrush): FlowShape | undefined {
	const sample = waterSample(kind, s) as object;
	const way = [-14, -5, 5, 14].map((x, i) => ({ p: [x, 0, [3, -1, -1, 2][i]] }));
	const { shape } = readRecipe(
		kind === "ripples" && tags?.includes(WAKE) ? { ...sample, pts: way } : sample,
	);
	return shape && madeNew(shape);
}

/** A wave as long as people draw them, of its height. */
const USUAL = 6;
/** Water made with `brush` by a stroke of usual length: to say how many pieces that is. */
export function usualWater(brush: WaterBrush): FlowShape | undefined {
	const f = waterShape(brush);
	if (f?.type !== "wave") return f;
	const high = Math.max(...(f.s.curves?.high ?? [{ v: f.s.high }]).map(({ v }) => v));
	const long = (USUAL * high) / 32;
	return { ...f, pts: f.pts.map(({ p }) => ({ p: [p[0] * long, p[1], p[2]] })) };
}

/** What each field of a style is called in a file. */
const LOOKS = [
	["thickness", "thick"],
	["clear", "transparency"],
	["detail", "detail"],
] as const;
const FIELDS: { readonly [K in WaterKind]: readonly (readonly [string, keyof WaterStyles[K]])[] } =
	{
		wave: [
			["height", "high"],
			["depth", "base"],
			["lean", "lean"],
			["curl", "curl"],
			["hollow", "hollow"],
			["lip", "lip"],
			["breaks", "breaks"],
			["ends", "ends"],
			["pieceLength", "piece"],
			["rows", "rows"],
			["foamFrom", "foamAt"],
			["claws", "claws"],
			["clawLength", "claw"],
			["clawHook", "hook"],
			["lines", "lines"],
			["drops", "drops"],
			["vary", "vary"],
			["wavesBehind", "sets"],
			["wavesApart", "apart"],
		],
		fall: [
			["width", "width"],
			["drop", "drop"],
			["speed", "speed"],
			["spread", "spread"],
			["strands", "strands"],
			["parting", "part"],
			["folds", "fold"],
			["beforeTheEdge", "run"],
			["rows", "rows"],
			["foamFrom", "foamAt"],
			["splash", "splash"],
			["splashHeight", "leap"],
			["ripples", "ripples"],
			["vary", "vary"],
		],
		ripples: [
			["rings", "rings"],
			["firstRing", "first"],
			["apart", "gap"],
			["width", "width"],
			["thinner", "thin"],
			["broken", "broken"],
			["wakeOpens", "open"],
			["pieceLength", "piece"],
			["vary", "vary"],
		],
		sea: [
			["kind", "kind"],
			["size", "size"],
			["spread", "spread"],
			["amount", "much"],
			["climbs", "rise"],
			["side", "side"],
			["vary", "vary"],
		],
		foam: [
			["kind", "kind"],
			["size", "size"],
			["spread", "spread"],
			["amount", "much"],
			["raised", "raised"],
			["side", "side"],
			["vary", "vary"],
		],
		swell: [
			["height", "high"],
			["crestToCrest", "long"],
			["way", "way"],
			["sharp", "sharp"],
			["pieceLength", "piece"],
			["foamFrom", "foamAt"],
			["vary", "vary"],
		],
	};
/** Every field of `kind` by its name in a file and in a recipe, bar its colours and its curves. */
export const waterFields = (kind: WaterKind): readonly (readonly [string, string])[] => [
	...FIELDS[kind],
	...LOOKS,
];

/** The curves of `kind`, by their names in a file and in a recipe. */
export const WATER_CURVES: Readonly<Record<WaterKind, readonly (readonly [string, string])[]>> = {
	wave: [
		["height", "high"],
		["depth", "base"],
		["lean", "lean"],
		["curl", "curl"],
		["hollow", "hollow"],
		["lip", "lip"],
	],
	fall: [
		["width", "width"],
		["thickness", "thick"],
	],
	ripples: [],
	swell: [],
	foam: [],
	sea: [],
};
