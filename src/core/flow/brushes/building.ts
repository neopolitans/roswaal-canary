/** Brushes that build: fences, stairs, piers and what stands along a street. */

import type { Tip } from "../recipe.js";
import { ball, block, brush, copied, layer, leaning, rod, STILL, tip, wedge } from "./making.js";

const CEDAR = "#8a5f3e";
const OLD = "#8b8376";
const DARK = "#4d3a2b";
const PLANK: Tip = tip(
	"Plank",
	[0.8, 3, 0.2],
	[
		block([0, -0.2, 0], [0.8, 2.6, 0.2], "#a07a4f"),
		block([0, 1.2, 0], [0.56, 0.2, 0.2], "#a07a4f"),
		block([0, 1.4, 0], [0.28, 0.2, 0.2], "#a07a4f"),
	],
);
const POST: Tip = tip(
	"Post",
	[0.6, 3.6, 0.6],
	[
		block([0, -0.1, 0], [0.46, 3.4, 0.46], "#7c5c3a"),
		block([0, 1.7, 0], [0.6, 0.2, 0.6], "#64492d"),
	],
);
const TILE: Tip = {
	name: "Tile",
	size: [1.6, 0.35, 2],
	parts: [
		block([0, -0.085, 0], [1.6, 0.18, 2], "#b5562f"),
		{
			g: 2,
			p: [0, 0.025, 0],
			r: [
				[0, 0, 1],
				[0, 1, 0],
				[-1, 0, 0],
			],
			s: [2, 0.3, 0.3],
			c: "#9c4524",
		},
	],
};

export const BUILDING = [
	copied(
		"Plank Fence",
		{ list: [POST, PLANK, PLANK, PLANK, PLANK, PLANK], gap: 0.1, turn: 90, upright: true },
		{ strays: { size: 0.04, colour: 0.2 } },
		STILL,
	),
	copied(
		"Picket Fence",
		{
			list: [
				tip(
					"Picket",
					[0.5, 2.6, 0.16],
					[
						block([0, -0.2, 0], [0.5, 2.2, 0.14], "#f2ede1"),
						leaning([0, 0.92, 0], [0.35, 0.35, 0.14], "#f2ede1", "z", 45),
					],
				),
			],
			turn: 90,
			upright: true,
			gap: 0.5,
		},
		{
			strays: { colour: 0.05 },
			also: [
				layer({
					shape: "rope",
					piece: 2,
					w0: 0.16,
					w1: 0.16,
					w2: 0.16,
					tip: 0,
					locks: 1,
					shift: [0, 0.6],
					upright: true,
					c1: "#e4ddcd",
					c2: "#e4ddcd",
				}),
				layer({
					shape: "rope",
					piece: 2,
					w0: 0.16,
					w1: 0.16,
					w2: 0.16,
					tip: 0,
					shift: [0, 1.7],
					upright: true,
					c1: "#e4ddcd",
					c2: "#e4ddcd",
				}),
			],
		},
		STILL,
	),
	copied(
		"Post and Rail",
		{
			list: [
				tip(
					"Fence Post",
					[0.6, 3, 0.6],
					[
						leaning([0, 0, 0], [0.42, 3, 0.42], OLD, "y", 8),
						block([0, 1.42, 0], [0.5, 0.16, 0.5], "#7a7266"),
					],
				),
			],
			upright: true,
			gap: 5.5,
		},
		{
			strays: { turn: 6, colour: 0.14 },
			also: [1, 2.2].map((up) =>
				layer({
					shape: "round",
					piece: 2.2,
					w0: 0.26,
					w1: 0.26,
					w2: 0.26,
					tip: 0,
					shift: [0, up],
					upright: true,
					strays: { wander: 0.18, colour: 0.16 },
					c1: "#968d7e",
					c2: "#867d70",
				}),
			),
		},
		STILL,
	),
	copied(
		"Bamboo Fence",
		{
			list: [
				tip(
					"Cane",
					[0.4, 3.2, 0.4],
					[rod([0, 0, 0], 0.34, 3.2, "#b9ad68"), rod([0, 0.5, 0], 0.4, 0.1, "#94894a")],
				),
				tip(
					"Cane",
					[0.4, 3.2, 0.4],
					[rod([0, -0.04, 0], 0.34, 3.1, "#c2b672"), rod([0, -0.8, 0], 0.4, 0.1, "#94894a")],
				),
				tip("Cane", [0.4, 3.2, 0.4], [rod([0, 0, 0], 0.36, 3.2, "#aca05c")]),
			],
			upright: true,
			gap: 0.02,
		},
		{
			strays: { size: 0.05, colour: 0.2 },
			also: [0.9, 2.4].map((up) =>
				layer({
					shape: "round",
					piece: 1.8,
					w0: 0.26,
					w1: 0.26,
					w2: 0.26,
					tip: 0,
					locks: 2,
					spread: 0.5,
					abreast: true,
					shift: [0, up],
					upright: true,
					c1: "#8a7f45",
					c2: "#9b904f",
				}),
			),
		},
		STILL,
	),
	copied(
		"Balustrade",
		{
			list: [
				tip(
					"Newel",
					[0.7, 2.9, 0.7],
					[
						block([0, -0.1, 0], [0.5, 2.7, 0.5], "#a83a28"),
						block([0, 1.3, 0], [0.7, 0.16, 0.7], "#8d2d1e"),
						ball([0, 1.25, 0], 0.4, "#d9a441"),
					],
				),
				...[0, 1, 2, 3].map((k) =>
					tip(
						`Baluster ${k + 1}`,
						[0.4, 1.9, 0.4],
						[
							block([0, 0, 0], [0.2, 1.9, 0.2], "#c0452f"),
							block([0, 0, 0], [0.32, 0.3, 0.32], "#c0452f"),
						],
					),
				),
			],
			upright: true,
			gap: 0.6,
		},
		{
			also: [
				layer({
					shape: "rope",
					piece: 2,
					w0: 0.34,
					w1: 0.34,
					w2: 0.34,
					tip: 0,
					shift: [0, 2],
					upright: true,
					c1: "#b03f2b",
					c2: "#b03f2b",
				}),
				layer({
					shape: "rope",
					piece: 2,
					w0: 0.22,
					w1: 0.22,
					w2: 0.22,
					tip: 0,
					shift: [0, 0.3],
					upright: true,
					c1: "#a83a28",
					c2: "#a83a28",
				}),
			],
		},
		STILL,
	),
	copied(
		"Stairs",
		{
			list: [
				tip(
					"Step",
					[4, 0.6, 1.1],
					[
						block([0, 0.19, 0.02], [4, 0.22, 1.16], "#a8a297"),
						{ ...block([0, -0.11, 0], [3.7, 0.38, 1.1], "#8f897e"), down: true },
					],
				),
			],
			upright: true,
			at: "middle",
			rise: 0.6,
		},
		{ strays: { colour: 0.08 } },
		STILL,
	),
	copied(
		"Wooden Stairs",
		{
			list: [tip("Tread", [3, 0.6, 1], [block([0, 0.21, 0], [3, 0.18, 1], CEDAR)])],
			upright: true,
			at: "middle",
			rise: 0.6,
		},
		{
			strays: { colour: 0.12 },
			also: [
				layer({
					shape: "rope",
					piece: 2.4,
					w0: 0.34,
					w1: 0.34,
					w2: 0.34,
					tip: 0,
					locks: 2,
					spread: 2.9,
					abreast: true,
					shift: [0, 0.08],
					upright: true,
					c1: "#6d4a30",
					c2: "#6d4a30",
				}),
			],
		},
		STILL,
	),
	copied(
		"Pier Planks",
		{
			list: [tip("Pier Plank", [4, 0.24, 0.72], [block([0, 0, 0], [4, 0.24, 0.68], OLD)])],
			gap: 0.04,
		},
		{
			lie: "over",
			off: 2.2,
			strays: { size: 0.03, turn: 1.5, place: 0.02, colour: 0.3 },
			also: [
				layer({
					shape: "rope",
					piece: 2.4,
					w0: 0.4,
					w1: 0.4,
					w2: 0.4,
					tip: 0,
					locks: 2,
					spread: 3,
					abreast: true,
					shift: [0, -0.6],
					c1: "#6a6257",
					c2: "#5e574d",
				}),
				layer(
					{ shift: [0, -0.4] },
					{
						list: [
							tip(
								"Pile",
								[4.2, 3, 0.5],
								[rod([1.7, 0, 0], 0.46, 3, "#5e574d"), rod([-1.7, 0, 0], 0.46, 3, "#5e574d")],
							),
						],
						at: "head",
						upright: true,
						gap: 7,
					},
				),
			],
		},
		STILL,
	),
	copied(
		"Rails",
		{
			list: [tip("Sleeper", [3.6, 0.3, 0.6], [block([0, 0, 0], [3.6, 0.3, 0.6], "#5f4a38")])],
			gap: 0.9,
		},
		{
			strays: { turn: 1, colour: 0.2 },
			also: [
				layer({
					shape: "rope",
					piece: 2,
					w0: 0.24,
					w1: 0.24,
					w2: 0.24,
					tip: 0,
					locks: 2,
					spread: 2.3,
					abreast: true,
					shift: [0, 0.3],
					c1: "#7d8288",
					c2: "#8f949a",
				}),
			],
		},
		STILL,
	),
	brush(
		"Pipes",
		{
			shape: "round",
			piece: 2,
			w0: 0.6,
			w1: 0.6,
			w2: 0.6,
			tip: 0,
			c1: "#7f8b8c",
			c2: "#8c9899",
			also: [
				layer(
					{},
					{
						list: [
							tip(
								"Flange",
								[0.9, 0.9, 0.34],
								[
									rod([0, 0, 0], 0.84, 0.2, "#66706f", "z"),
									rod([0, 0, 0.12], 0.74, 0.1, "#9aa6a6", "z"),
								],
							),
						],
						at: "middle",
						gap: 9,
					},
				),
			],
		},
		STILL,
	),
	copied(
		"Scaffolding",
		{
			list: [
				tip(
					"Scaffold Bay",
					[1.8, 5, 3],
					[
						rod([0.75, 0, -1.4], 0.2, 5, "#b9ad68"),
						rod([-0.75, 0, -1.4], 0.2, 5, "#b9ad68"),
						rod([0, 0.4, -1.4], 0.16, 1.7, "#a59a58", "x"),
						rod([0, 2.1, -1.4], 0.16, 1.7, "#a59a58", "x"),
						rod([0.75, 0.55, 0], 0.16, 3, "#a59a58", "z"),
						rod([-0.75, 0.55, 0], 0.16, 3, "#a59a58", "z"),
						rod([0.75, 2.2, 0], 0.16, 3, "#a59a58", "z"),
						block([0, 0.68, 0], [1.4, 0.12, 3], "#9d7b52"),
					],
				),
			],
			upright: true,
			fit: "stretch",
		},
		{ strays: { colour: 0.1 } },
		STILL,
	),
	copied(
		"Beam",
		{
			list: [
				tip(
					"Bracket",
					[0.9, 0.9, 1],
					[block([0, 0.15, 0], [0.5, 0.5, 0.9], DARK), wedge([0, -0.2, 0], [0.4, 0.4, 0.8], DARK)],
				),
			],
			at: "head",
			gap: 5,
		},
		{
			lie: "over",
			off: 0.5,
			also: [
				layer({
					shape: "rope",
					piece: 3,
					w0: 0.7,
					w1: 0.7,
					w2: 0.7,
					tip: 0,
					shift: [0, 0.3],
					strays: { colour: 0.08 },
					c1: CEDAR,
					c2: "#7b5436",
				}),
			],
		},
		STILL,
	),
	copied(
		"Roof Ridge",
		{
			list: [
				tip(
					"Ridge Tile",
					[1.5, 0.9, 1.6],
					[
						leaning([0.42, -0.05, 0], [0.9, 0.16, 1.56], "#4f5862", "z", -38),
						leaning([-0.42, -0.05, 0], [0.9, 0.16, 1.56], "#59636d", "z", 38),
						rod([0, 0.26, 0], 0.44, 1.6, "#454d56", "z"),
						rod([0, 0.26, -0.7], 0.54, 0.16, "#6a747e", "z"),
					],
				),
			],
			gap: -0.03,
		},
		{ strays: { colour: 0.12 } },
		STILL,
	),
	copied(
		"Tile Row",
		{ list: [TILE], gap: 0.02, turn: 90 },
		{ strays: { turn: 2, colour: 0.2 } },
		STILL,
	),
	copied(
		"Eave Ends",
		{
			list: [
				tip(
					"Eave Tile",
					[0.9, 0.9, 0.9],
					[
						rod([0, 0.12, 0.1], 0.5, 0.7, "#59636d", "x"),
						rod([0.36, 0.12, 0.1], 0.6, 0.12, "#7b858f", "x"),
						rod([0.43, 0.12, 0.1], 0.3, 0.06, "#4a535c", "x"),
						block([0, -0.14, -0.3], [0.7, 0.14, 0.5], "#4a535c"),
					],
				),
			],
			gap: 0,
		},
		{ strays: { colour: 0.12 } },
		STILL,
	),
	copied(
		"Lamp Posts",
		{
			list: [
				tip(
					"Lamp Post",
					[1.3, 5.2, 1.3],
					[
						block([0, -2.4, 0], [0.8, 0.4, 0.8], "#7d7a72"),
						block([0, -0.6, 0], [0.24, 3.3, 0.24], DARK),
						block([0, 1.1, 0], [0.9, 0.14, 0.9], DARK),
						block([0, 1.6, 0], [0.74, 0.86, 0.74], "#ffe6ac"),
						block([0, 1.6, 0], [0.8, 0.86, 0.08], DARK),
						block([0, 1.6, 0], [0.08, 0.86, 0.8], DARK),
						block([0, 2.12, 0], [1.3, 0.16, 1.3], DARK),
						leaning([0, 2.32, 0], [0.7, 0.36, 0.7], "#3d2e22", "y", 45),
					],
				),
			],
			upright: true,
			gap: 6,
		},
		{},
		STILL,
	),
	copied(
		"Shop Signs",
		{
			list: [
				tip(
					"Tall Sign",
					[1, 2.6, 0.4],
					[
						block([0, 1.2, 0], [1, 0.2, 0.4], DARK),
						block([0, -0.1, 0], [0.8, 2.3, 0.2], "#e9dcc0"),
						block([0, 0.3, 0], [0.34, 0.5, 0.26], "#2b2621"),
						block([0, -0.5, 0], [0.34, 0.4, 0.26], "#2b2621"),
					],
				),
				tip(
					"Round Sign",
					[1.5, 1.7, 0.4],
					[
						block([0, 0.75, 0], [0.14, 0.24, 0.14], DARK),
						rod([0, -0.1, 0], 1.4, 0.24, "#b5402c", "z"),
						rod([0, -0.1, 0], 0.9, 0.3, "#f3ead7", "z"),
					],
				),
				tip(
					"Wide Sign",
					[1.9, 1.3, 0.3],
					[
						block([0, 0.55, 0], [2, 0.18, 0.3], DARK),
						block([0, -0.08, 0], [1.8, 1, 0.18], "#24486b"),
						block([0, -0.08, 0], [1.2, 0.2, 0.24], "#f3ead7"),
					],
				),
			],
			turn: 90,
			at: "head",
			upright: true,
			gap: 0.7,
		},
		{
			lie: "over",
			off: 3.4,
			strays: { turn: 4 },
			also: [
				layer({ shape: "rope", piece: 2.4, w0: 0.2, w1: 0.2, w2: 0.2, tip: 0, c1: DARK, c2: DARK }),
			],
		},
		STILL,
	),
];
