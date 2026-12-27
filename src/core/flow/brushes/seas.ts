/** Brushes of water that stands up or runs, and is no single wave: `sea/seas.ts` says what each kind is. */

import { SEA_STYLE, type SeaKind, type SeaStyle } from "../recipe.js";
import type { WaterBrush } from "../waterBrush.js";

const sea = (
	kind: SeaKind,
	id: string,
	name: string,
	tags: string,
	note: string,
	s: Partial<SeaStyle> = {},
): WaterBrush => ({
	id,
	name,
	note,
	tags: tags.split(" "),
	kind: "sea",
	s: { ...SEA_STYLE, kind, ...s },
	pen: {},
	penEnds: false,
	steady: { live: 0.4, end: 0.5 },
});
const along = (...c: string[]) => ({
	colours: c.map((one, i) => ({ t: Math.round((i / (c.length - 1)) * 1e4) / 1e4, c: one })),
});

export const SEAS: WaterBrush[] = [
	sea(
		"chop",
		"choppy-sea",
		"Choppy Sea",
		"ocean rough storm many",
		"Draw through the middle of it.",
		{
			size: 2.8,
			detail: 0.2,
			...along("#1d4a5b", "#2c6877", "#4a909b", "#9ccdcf", "#e6f3f1"),
		},
	),
	sea(
		"spray",
		"wind-spray",
		"Wind Spray",
		"ocean storm mist blown",
		"Draw along a wave's crest. The wind blows to its side.",
		{
			size: 14,
			transparency: 0.35,
			thick: 0.08,
		},
	),
	sea(
		"wash",
		"beach-wash",
		"Beach Wash",
		"shore sand surf lobes",
		"Draw along the edge of a beach. It finds the sand, and runs up it.",
		{
			size: 14,
			thick: 0.16,
			...along("#3f8ea0", "#79bcc4", "#c3e3e1"),
		},
	),
	sea(
		"burst",
		"rock-splash",
		"Rock Splash",
		"shore cliff burst crash",
		"Press on the rock, and draw the way it is thrown. A tap throws it all round.",
		{
			size: 15,
			thick: 0.2,
			...along("#5fa6b6", "#a9d5da", "#eef6f4"),
		},
	),
	sea(
		"whirl",
		"whirlpool",
		"Whirlpool",
		"ocean maelstrom spiral hole",
		"Press, and draw out to its edge.",
		{
			size: 18,
			thick: 0.2,
			...along("#0f2c3d", "#1d5068", "#3f8197", "#8cc3cf"),
		},
	),
	sea(
		"ribbon",
		"ribbon-wave",
		"Ribbon Wave",
		"stripes bands colours swirl",
		"Draw where it stands. It rises along the stroke, and rolls in at the end.",
		{
			size: 14,
			thick: 0.3,
			foam: "#f1f4ec",
			...along("#c9a45c", "#173a5a", "#27617f", "#4f9bb0", "#a9d3d3"),
		},
	),
	sea(
		"paper",
		"paper-waves",
		"Paper Waves",
		"card cut theatre scales pattern",
		"Draw along their foot.",
		{
			size: 8,
			...along("#17405a", "#2a6a83", "#5ba0ae", "#a8d2d0"),
		},
	),
];
