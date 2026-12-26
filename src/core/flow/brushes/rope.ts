/** Brushes for rope, wire and what is strung on them. */

import {
	ball,
	block,
	brush,
	copied,
	dyed,
	hung,
	IRON,
	layer,
	leaning,
	rod,
	STILL,
	thin,
	tip,
} from "./making.js";

export const ROPE = [
	brush("Hemp Rope", {
		shape: "round",
		piece: 0.7,
		overlap: 0.1,
		w0: 0.8,
		w1: 1,
		w2: 0.8,
		taper: thin(0.03, 0.5),
		strands: 3,
		wind: 3,
		tip: 0,
		strays: { colour: 0.12 },
		c1: "#c9a96e",
		c2: "#b08d52",
	}),
	brush("Cable", {
		shape: "round",
		piece: 1,
		overlap: 0.1,
		w0: 1.3,
		w1: 1.3,
		w2: 1.3,
		taper: thin(0.01, 1),
		strands: 6,
		wind: 1.1,
		tip: 0,
		c1: "#4a5058",
		c2: "#7c858f",
	}),
	brush("Cord", {
		shape: "round",
		piece: 0.9,
		w0: 0.2,
		w1: 0.45,
		w2: 0.2,
		taper: thin(0.08, 0.5),
		tip: 0,
		c1: "#8c2f39",
		c2: "#b23a48",
	}),
	brush("Harvest Rope", {
		shape: "round",
		piece: 0.8,
		overlap: 0.1,
		w0: 0.8,
		w1: 3,
		w2: 0.8,
		taper: thin(0.5, 0.35),
		strands: 2,
		wind: 1.5,
		tip: 0,
		strays: { colour: 0.14 },
		colours: dyed("#e9d8a6", "#d8bd7a", "#e9d8a6"),
	}),
	brush("Square Rope", {
		shape: "rope",
		piece: 0.7,
		overlap: 0.05,
		w0: 0.6,
		w1: 0.95,
		w2: 0.6,
		taper: thin(0.08, 0.7),
		tip: 0,
		twist: 900,
		c1: "#6d597a",
		c2: "#b56576",
	}),
	copied(
		"Chain",
		{
			list: [0, 90].map((roll) =>
				tip(
					roll ? "Upright Link" : "Flat Link",
					[0.75, 0.75, 1.2],
					(
						[
							[0.28, 0, 0.18, 0.86],
							[-0.28, 0, 0.18, 0.86],
							[0, 0.5, 0.74, 0.18],
							[0, -0.5, 0.74, 0.18],
						] as const
					).map(([x, z, w, l]) =>
						roll
							? block([0, x, z], [0.18, w, l], "#6d737b")
							: block([x, 0, z], [w, 0.18, l], "#59606a"),
					),
				),
			),
			at: "middle",
			gap: -0.3,
		},
		{ strays: { colour: 0.1 } },
		STILL,
	),
	brush(
		"Wire",
		{ shape: "round", piece: 1.6, w0: 0.1, w1: 0.1, w2: 0.1, tip: 0, c1: "#2c3035", c2: "#444a52" },
		STILL,
	),
	brush(
		"Hanging Cable",
		{
			shape: "round",
			piece: 1.1,
			w0: 0.24,
			w1: 0.24,
			w2: 0.24,
			tip: 0,
			lie: "free",
			sag: 0.14,
			hang: hung({ by: "ends", mount: "hook", thick: 0.16, size: 0.5, c: IRON, m: "#8d8f92" }),
			c1: "#2c3035",
			c2: "#3a4048",
			also: [
				layer({
					shape: "round",
					piece: 1.1,
					w0: 0.12,
					w1: 0.12,
					w2: 0.12,
					tip: 0,
					sag: 0.2,
					c1: "#22262a",
					c2: "#2c3035",
				}),
			],
		},
		STILL,
	),
	copied(
		"Net",
		{
			list: [
				tip(
					"Mesh",
					[3, 0.14, 1.5],
					[
						leaning([-0.75, 0, 0], [0.1, 0.1, 2.12], "#b6a27a", "y", 45),
						leaning([-0.75, 0.03, 0], [0.1, 0.1, 2.12], "#a8946b", "y", -45),
						leaning([0.75, 0, 0], [0.1, 0.1, 2.12], "#b6a27a", "y", -45),
						leaning([0.75, 0.03, 0], [0.1, 0.1, 2.12], "#a8946b", "y", 45),
					],
				),
			],
			fit: "stretch",
		},
		{
			also: [
				layer({
					shape: "round",
					piece: 1.4,
					w0: 0.16,
					w1: 0.16,
					w2: 0.16,
					tip: 0,
					locks: 2,
					spread: 3,
					abreast: true,
					c1: "#8c7850",
					c2: "#8c7850",
				}),
			],
		},
	),
	brush("Knotted Thread", {
		shape: "round",
		piece: 1,
		w0: 0.1,
		w1: 0.12,
		w2: 0.1,
		tip: 0,
		c1: "#c23a2b",
		c2: "#d8543f",
		also: [
			layer(
				{ strays: { turn: 40, size: 0.1 } },
				{
					list: [
						tip(
							"Knot",
							[0.44, 0.34, 0.5],
							[
								ball([0, 0, 0], 0.34, "#a92f22"),
								leaning([0.1, 0, 0.1], [0.12, 0.12, 0.5], "#c23a2b", "y", 40),
								leaning([-0.1, 0, 0.1], [0.12, 0.12, 0.5], "#c23a2b", "y", -40),
							],
						),
					],
					at: "middle",
					gap: 3.2,
				},
			),
		],
	}),
	brush(
		"Float Line",
		{
			shape: "round",
			piece: 1.2,
			w0: 0.13,
			w1: 0.13,
			w2: 0.13,
			tip: 0,
			strays: { colour: 0.1 },
			c1: "#a08a5e",
			c2: "#8c7850",
			also: [
				layer(
					{ strays: { turn: 30, size: 0.08, colour: 0.14 } },
					{
						list: [
							tip(
								"Glass Float",
								[0.95, 0.95, 0.95],
								[
									ball([0, 0, 0], 0.9, "#4f9d93"),
									rod([0, 0, 0], 0.93, 0.09, "#8c7850", "x"),
									rod([0, 0, 0], 0.93, 0.09, "#8c7850", "z"),
								],
							),
							tip("Cork", [0.5, 0.5, 0.6], [rod([0, 0, 0], 0.46, 0.6, "#c08a54", "z")]),
							tip("Cork", [0.5, 0.5, 0.6], [rod([0, 0, 0], 0.46, 0.6, "#b57d48", "z")]),
						],
						at: "middle",
						gap: 1.6,
					},
				),
			],
		},
		STILL,
	),
];
