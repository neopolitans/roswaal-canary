/** Brushes that make water itself, waves, falls, ripples and swell: `waterBrush.ts` says what each is. */

import type { AnyBrush, BrushSet } from "../brushFile.js";
import { CURLS_OVER } from "../sea/breaker.js";
import { WAKE, WATER_STYLES, type WaterBrush, type WaterKind } from "../waterBrush.js";
import { FOAMS } from "./foams.js";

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

/** Every brush that makes water itself. */
export const OWN_WATER: typeof MADE = {
	...MADE,
	name: "Water",
	brushes: [...MADE.brushes, ...FOAMS],
};

const WAVES = ["wave", "great-wave", "surf", "open-water"];
const made = (ids: readonly string[]) =>
	ids.flatMap((id) => MADE.brushes.filter((one) => one.id === id));
/** Its lines of drops and froth, which lie with the foam. */
const FROTH = ["foam", "spray", "drops"];
/** The sets water is in, all of them within one, with its brushes that draw lines, `lines`. */
export const waterSets = (lines: readonly AnyBrush[]) =>
	[
		{ name: "Waves", tags: ["sea", "ocean"], brushes: made(WAVES) },
		{
			name: "Foam",
			tags: ["sea", "ocean", "river"],
			brushes: [...FOAMS, ...lines.filter(({ id }) => FROTH.includes(id))],
		},
		{
			name: "Flowing",
			tags: ["river", "waterfall"],
			brushes: [
				...MADE.brushes.filter(({ id }) => !WAVES.includes(id)),
				...lines.filter(({ id }) => !FROTH.includes(id)),
			],
		},
	].map((one) => ({ ...one, tags: ["water", ...one.tags], within: "Water" }));
