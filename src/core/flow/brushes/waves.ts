/** Brushes that make water itself, waves, falls, ripples and swell: `waterBrush.ts` says what each is. */

import type { AnyBrush, BrushSet } from "../brushFile.js";
import { CURLS_OVER } from "../sea/breaker.js";
import { WAKE, WATER_STYLES, type WaterBrush, type WaterKind } from "../waterBrush.js";
import { CURRENTS, FOAMS } from "./foams.js";
import { SEAS } from "./seas.js";

type StyleOf<K extends WaterKind> = (typeof WATER_STYLES)[K];

function water<K extends WaterKind>(
	kind: K,
	id: string,
	name: string,
	tags: string,
	s: Partial<StyleOf<K>> = {},
	note?: string,
): WaterBrush {
	return {
		id,
		name,
		...(note ? { note } : {}),
		tags: tags.split(" "),
		kind,
		s: { ...WATER_STYLES[kind], ...s },
		pen: {},
		penEnds: false,
		steady: { live: 0.4, end: 0.5 },
	} as WaterBrush;
}

const MADE: Omit<BrushSet, "brushes"> & { brushes: WaterBrush[] } = {
	name: "Waves and Falls",
	tags: ["water", "sea", "river"],
	brushes: [
		water(
			"wave",
			"great-wave",
			"Great Wave",
			"ocean storm surf breaking print",
			{
				high: 15,
				base: 18,
				lean: 0.78,
				curl: 225,
				hollow: 0.9,
				lip: 1.3,
				piece: 2.3,
				rows: 10,
				thick: 0.1,
				foamAt: 0.93,
				detail: 0.2,
				claws: 22,
				claw: 5.6,
				hook: 95,
				vary: 0.8,
				lines: 5,
				drops: 12,
				breaks: "left",
				colours: [
					{ t: 0, c: "#16324a" },
					{ t: 0.3, c: "#1f5672" },
					{ t: 0.55, c: "#3b7f99" },
					{ t: 0.8, c: "#6aa9ba" },
					{ t: 1, c: "#9ccad2" },
				],
				curves: {
					high: [
						{ t: 0, v: 0 },
						{ t: 0.18, v: 3 },
						{ t: 0.42, v: 9 },
						{ t: 0.66, v: 15 },
						{ t: 0.8, v: 13.5 },
						{ t: 0.92, v: 6 },
						{ t: 1, v: 0 },
					],
					curl: [
						{ t: 0, v: 0 },
						{ t: 0.25, v: 70 },
						{ t: 0.62, v: 240 },
						{ t: 0.85, v: 200 },
						{ t: 1, v: 0 },
					],
				},
			},
			"Draw along where its crest stands",
		),
		water(
			"wave",
			"wave",
			"Wave",
			"ocean surf breaking",
			{
				curl: CURLS_OVER,
				claw: 4.3,
				lines: 0,
				drops: 12,
				thick: 0.1,
				foam: "#f0f7f5",
				colours: [
					{ t: 0, c: "#123647" },
					{ t: 0.25, c: "#1f566a" },
					{ t: 0.5, c: "#3a8593" },
					{ t: 0.75, c: "#74b9bd" },
					{ t: 1, c: "#a9dad6" },
				],
			},
			"Draw along where its crest stands",
		),
		water(
			"wave",
			"print-wave",
			"Print Wave",
			"ocean woodblock tall claws ink",
			{
				high: 18,
				base: 20,
				lean: 0.7,
				curl: 235,
				hollow: 0.8,
				lip: 1.6,
				thick: 0.1,
				foamAt: 0.95,
				detail: 0.15,
				claws: 30,
				claw: 7,
				hook: 130,
				vary: 0.9,
				lines: 6,
				drops: 34,
				foam: "#f4f1e6",
				colours: [
					{ t: 0, c: "#1b2f52" },
					{ t: 0.35, c: "#27497a" },
					{ t: 0.7, c: "#4a7ba3" },
					{ t: 1, c: "#9db9c6" },
				],
			},
			"Draw along where its crest stands",
		),
		water(
			"wave",
			"wave-sets",
			"Wave Sets",
			"ocean rows swell surf several",
			{
				high: 7,
				base: 9,
				curl: 170,
				claw: 2.4,
				claws: 12,
				drops: 8,
				lines: 0,
				thick: 0.1,
				detail: 0.25,
				sets: 3,
				apart: 26,
				foam: "#f0f7f5",
				colours: [
					{ t: 0, c: "#17404f" },
					{ t: 0.4, c: "#255e6c" },
					{ t: 0.75, c: "#438a94" },
					{ t: 1, c: "#a9dad6" },
				],
			},
			"Draw the front one. The rest follow it in",
		),
		water("wave", "surf", "Surf", "ocean beach shore low", {
			high: 3,
			base: 5,
			lip: 0.6,
			thick: 0.1,
			curl: 140,
			claws: 0,
			drops: 0,
			lines: 0,
			piece: 1.4,
			rows: 6,
		}),
		water(
			"fall",
			"falls",
			"Falls",
			"waterfall cliff cascade",
			{
				drop: 24,
				speed: 1.7,
				spread: 1.12,
				strands: 11,
				part: 0.7,
				run: 2.5,
				foamAt: 0.7,
				splash: 34,
				leap: 4.4,
				ripples: 3,
				c1: "#5c9fb4",
				c2: "#c4dfe2",
			},
			"Press on the edge it goes over. Draw the way it goes",
		),
		water(
			"fall",
			"thin-stream",
			"Thin Stream",
			"waterfall pour spout fountain",
			{
				width: 1.7,
				drop: 16,
				speed: 0.8,
				spread: 1.5,
				strands: 3,
				part: 0.8,
				run: 0.8,
				rows: 14,
				thick: 0.22,
				splash: 11,
				leap: 2.1,
				ripples: 3,
				curves: {
					width: [
						{ t: 0, v: 1 },
						{ t: 0.25, v: 0.7 },
						{ t: 0.6, v: 0.95 },
						{ t: 1, v: 1.7 },
					],
				},
			},
			"Press where it starts. Draw the way it goes",
		),
		water(
			"ripples",
			"rings-on-water",
			"Rings on Water",
			"ripples drop pond",
			{ rings: 5, first: 2.5, gap: 2.2, thick: 0.12 },
			"Press for rings round a point, or draw round something",
		),
		water(
			"ripples",
			"wake",
			"Wake",
			`${WAKE} boat ship ripples`,
			{ first: 3.2, gap: 4.5, width: 0.75, thick: 0.14 },
			"Draw the way the boat went",
		),
		water(
			"swell",
			"open-water",
			"Open Water",
			"sea ocean lake swell",
			{},
			"Press in the middle and draw out to its edge",
		),
	],
};

const ALL: readonly WaterBrush[] = [...MADE.brushes, ...SEAS, ...FOAMS, CURRENTS];
/** Every brush that makes water itself. */
export const OWN_WATER: typeof MADE = { ...MADE, name: "Water", brushes: [...ALL] };

/** The sets water is in, each brush by its name in the one it is looked for in. */
const SETS: readonly (readonly [name: string, tags: string, ids: string])[] = [
	[
		"Waves",
		"sea ocean",
		"wave wave-sets surf beach-wash rock-splash choppy-sea wind-spray open-water",
	],
	[
		"Foam",
		"sea ocean river",
		"foam-edge foam-rings bubble-cluster foam-cells foam-lace foam-patch corner-foam broken-arcs foam-streaks foam-crescents beach-scallops foam-fingers foam-swirl foam-dots foam-trail foam spray drops",
	],
	["Flowing", "river waterfall", "falls thin-stream whirlpool current-lines rings-on-water wake"],
	[
		"Stylised",
		"sea picture",
		"great-wave print-wave ribbon-wave paper-waves comic-splash sparkles",
	],
];
/** Those sets, all of them within one, with its brushes that draw lines, `lines`: what no other names is with what flows. */
export function waterSets(lines: readonly AnyBrush[]) {
	const all: readonly AnyBrush[] = [...ALL, ...lines];
	const named = new Set(SETS.flatMap(([, , ids]) => ids.split(" ")));
	return SETS.map(([name, tags, ids]) => ({
		name,
		tags: ["water", ...tags.split(" ")],
		brushes: [
			...ids.split(" ").flatMap((id) => all.find((one) => one.id === id) ?? []),
			...(name === "Flowing" ? all.filter(({ id }) => !named.has(id)) : []),
		],
		within: "Water",
	}));
}
