/** Brushes for what grows: leaves, stems, trees and what is in the sea. */

import type { Tip } from "../recipe.js";
import {
	ball,
	block,
	brush,
	copied,
	dyed,
	layer,
	leaning,
	rod,
	thin,
	tip,
	wedge,
} from "./making.js";

/** A leaf of a few parts: its blade, its point and its stalk. */
const leaf = (name: string, light: string, dark: string, often?: number): Tip =>
	tip(
		name,
		[0.84, 0.08, 1.4],
		[
			leaning([0, 0, 0], [0.6, 0.07, 0.6], light, "y", 37),
			block([0, 0.005, -0.35], [0.3, 0.07, 0.7], light),
			block([0, 0, 0.5], [0.08, 0.06, 0.4], dark),
		],
		often,
	);
/** A small flower: five petals round its middle. */
const flower = (name: string, petal: string, heart: string, across: number, often?: number): Tip =>
	tip(
		name,
		[across, across * 0.4, across],
		[
			...[0, 72, 144, 216, 288].map((a) => {
				const r = (a * Math.PI) / 180;
				return leaning(
					[Math.sin(r) * across * 0.28, 0, Math.cos(r) * across * 0.28],
					[across * 0.34, across * 0.12, across * 0.42],
					petal,
					"y",
					a,
				);
			}),
			ball([0, across * 0.06, 0], across * 0.26, heart),
		],
		often,
	);

export const LEAVES = [
	brush("Ivy", {
		shape: "scale",
		piece: 0.34,
		overlap: 0,
		w0: 0.5,
		w1: 1.2,
		w2: 0.4,
		taper: thin(0.15, 0.5, 0.35, 0.4),
		thick: 0.12,
		close: false,
		tip: 20,
		strays: { size: 0.35, turn: 50, place: 0.7, colour: 0.4 },
		colours: dyed("#2f5d34", "#4f8a43", "#86b65a"),
	}),
	brush("Fern", {
		piece: 0.42,
		overlap: 0,
		w0: 0.3,
		w1: 2.8,
		w2: 0.1,
		taper: thin(0.15, 0.6, 0.75, 0.25),
		thick: 0.12,
		close: false,
		tip: 24,
		strays: { size: 0.08, turn: 5, colour: 0.15 },
		colours: dyed("#2e6b3a", "#5aa24a", "#a9d36b"),
	}),
	brush("Tall Grass", {
		shape: "fin",
		piece: 0.3,
		overlap: 0,
		w0: 0.6,
		w1: 1.9,
		w2: 0.6,
		taper: thin(0.15, 0.5),
		thick: 0.12,
		close: false,
		tip: 0,
		strays: { size: 0.5, turn: 60, place: 0.25, colour: 0.4 },
		colours: dyed("#567d2e", "#8fb545", "#c4d46a"),
	}),
	copied(
		"Bamboo",
		{
			list: [
				tip(
					"Stem Piece",
					[0.62, 0.62, 2.2],
					[rod([0, 0, 0.08], 0.5, 2, "#7f9c4c", "z"), rod([0, 0, -1], 0.62, 0.16, "#a9b86a", "z")],
				),
			],
			at: "middle",
			fit: "stretch",
		},
		{
			w0: 0.72,
			w1: 0.62,
			w2: 0.3,
			taper: thin(0.3, 0.6, 0.5, 0.4),
			strays: { colour: 0.1 },
			also: [
				layer(
					{
						w0: 0.4,
						w1: 1,
						w2: 1.1,
						taper: thin(0.45, 0.4, 0.1, 0.8),
						tip: 18,
						strays: { size: 0.3, turn: 60, place: 0.8, colour: 0.2 },
					},
					{
						list: [
							leaf("Bamboo Leaf", "#6f9a42", "#4f7530"),
							leaf("Light Leaf", "#92b455", "#6a8f3e"),
						],
						order: "chance",
						gap: 0.5,
					},
				),
			],
		},
	),
	copied(
		"Reeds",
		{
			list: [
				tip(
					"Reed",
					[0.7, 4, 0.7],
					[
						leaning([0, 0, 0], [0.12, 4, 0.12], "#8a9a4a", "z", 4),
						leaning([0.16, -0.6, 0], [0.1, 2.8, 0.16], "#a3ad5c", "z", -9),
						leaning([-0.16, -0.9, 0.05], [0.1, 2.2, 0.16], "#6f8040", "z", 12),
					],
				),
				tip(
					"Cattail",
					[0.6, 4.4, 0.6],
					[
						block([0, -0.2, 0], [0.1, 4, 0.1], "#8a9a4a"),
						rod([0, 1.3, 0], 0.28, 0.9, "#6d4526"),
						leaning([0.18, -1, 0], [0.1, 2.4, 0.16], "#a3ad5c", "z", -10),
					],
					0.45,
				),
			],
			order: "chance",
			upright: true,
			gap: 0.05,
		},
		{
			w0: 0.5,
			w1: 0.7,
			w2: 0.5,
			taper: thin(0.2, 0.5),
			strays: { size: 0.3, turn: 180, place: 1.2, colour: 0.24 },
		},
	),
	copied(
		"Moss",
		{
			list: [
				tip(
					"Moss",
					[1, 0.36, 1],
					[
						ball([0, -0.18, 0], 0.72, "#647a35"),
						ball([0.3, -0.14, 0.2], 0.5, "#7d933f"),
						ball([-0.28, -0.14, -0.18], 0.54, "#566b2e"),
					],
				),
				tip(
					"Small Moss",
					[0.6, 0.26, 0.6],
					[ball([0, -0.1, 0], 0.46, "#8ba04a"), ball([0.18, -0.08, -0.1], 0.32, "#6d8439")],
				),
			],
			order: "chance",
			gap: -0.55,
		},
		{
			w0: 0.6,
			w1: 1,
			w2: 0.5,
			taper: thin(0.25, 0.5),
			strays: { size: 0.4, turn: 180, place: 0.7, colour: 0.25 },
		},
	),
	copied(
		"Hedge",
		{
			list: [
				tip(
					"Hedge",
					[1.8, 2, 1.3],
					[
						block([0, -0.1, 0], [1.5, 1.8, 1.3], "#3f6a35"),
						leaning([0.5, 0.5, 0.2], [0.8, 0.8, 0.8], "#548343", "y", 30),
						leaning([-0.45, 0.6, -0.2], [0.8, 0.7, 0.8], "#4a773c", "y", 55),
						leaning([0.45, -0.3, -0.3], [0.9, 0.9, 0.7], "#365d2e", "y", 20),
						leaning([-0.5, -0.4, 0.3], [0.8, 0.9, 0.7], "#4a773c", "y", -25),
					],
				),
			],
			upright: true,
			gap: -0.12,
		},
		{
			w0: 1.6,
			w1: 1.8,
			w2: 1.6,
			taper: thin(0.05, 0.8),
			strays: { size: 0.1, turn: 8, colour: 0.16 },
		},
	),
	brush("Vine", {
		shape: "round",
		piece: 0.7,
		w0: 0.35,
		w1: 0.75,
		w2: 0.12,
		taper: thin(0.1, 0.5, 0.55, 0.2),
		strands: 2,
		wind: 1.2,
		tip: 0,
		across: true,
		strays: { colour: 0.15 },
		c1: "#6b5a34",
		c2: "#4d7a3a",
	}),
	brush("Flowering Vine", {
		shape: "round",
		piece: 0.8,
		w0: 0.22,
		w1: 0.26,
		w2: 0.08,
		taper: thin(0.1, 0.5, 0.5, 0.3),
		tip: 0,
		coil: 0.9,
		level: true,
		wind: 1.2,
		c1: "#5f7a3a",
		c2: "#84a04e",
		also: [
			layer(
				{
					w0: 0.5,
					w1: 1,
					w2: 0.5,
					taper: thin(0.15, 0.5, 0.4, 0.4),
					tip: 16,
					strays: { size: 0.3, turn: 180, place: 0.7, colour: 0.22 },
				},
				{
					list: [
						leaf("Leaf", "#5f8f45", "#3f6a33"),
						leaf("New Leaf", "#8fb45c", "#5f8f45", 0.6),
						flower("Bell Flower", "#6a63b8", "#f3e3a0", 0.95, 0.9),
					],
					order: "chance",
					gap: -0.3,
				},
			),
		],
	}),
	brush("Fallen Leaves", {
		shape: "scale",
		piece: 0.45,
		overlap: 0,
		w0: 0.9,
		w1: 1.1,
		w2: 0.9,
		taper: thin(0.1, 0.5),
		thick: 0.08,
		close: false,
		tip: 12,
		strays: { size: 0.4, turn: 180, place: 1.7, colour: 0.9 },
		colours: dyed("#7a2f16", "#c2571a", "#e39a2d", "#a63f1b"),
	}),
	copied(
		"Loose Leaves",
		{
			list: [
				leaf("Green Leaf", "#4f8a43", "#3c6b33"),
				leaf("Red Leaf", "#b5532c", "#7c3418", 0.25),
			],
			order: "chance",
			gap: -0.5,
		},
		{ tip: 14, strays: { size: 0.3, turn: 70, place: 0.8, colour: 0.4 } },
	),
	copied(
		"Maple Leaves",
		{
			list: ["#b8321f", "#d9572a", "#e58a2f", "#8f2418"].map((c, i) =>
				tip(
					`Maple Leaf ${i + 1}`,
					[1.2, 0.08, 1.3],
					[
						block([0, 0, -0.2], [0.24, 0.06, 0.9], c),
						leaning([0.26, 0.005, -0.08], [0.22, 0.06, 0.84], c, "y", -48),
						leaning([-0.26, 0.005, -0.08], [0.22, 0.06, 0.84], c, "y", 48),
						leaning([0, 0.01, 0.14], [0.9, 0.06, 0.2], c, "y", 0),
						block([0, 0, 0.46], [0.06, 0.05, 0.4], "#6d3a20"),
					],
				),
			),
			order: "chance",
			gap: -0.3,
		},
		{
			w0: 0.8,
			w1: 1.1,
			w2: 0.8,
			taper: thin(0.2, 0.5),
			tip: 10,
			strays: { size: 0.3, turn: 180, place: 1.3, colour: 0.14 },
		},
	),
	brush("Petals", {
		shape: "scale",
		piece: 0.36,
		overlap: 0,
		w0: 0.4,
		w1: 0.9,
		w2: 0.3,
		taper: thin(0.2, 0.5, 0.5, 0.4),
		thick: 0.08,
		close: false,
		tip: 28,
		strays: { size: 0.35, turn: 70, place: 0.9, colour: 0.4 },
		colours: dyed("#ffe9ef", "#f7b2c4", "#e0708f"),
	}),
];

export const TREES = [
	brush("Blossom Branch", {
		shape: "round",
		piece: 0.9,
		w0: 0.75,
		w1: 0.5,
		w2: 0.1,
		taper: thin(0.3, 0.4, 0.7, 0.3),
		tip: 0,
		strays: { wander: 0.35, colour: 0.12 },
		colours: dyed("#4a372c", "#5f4738", "#7a5c49"),
		also: [
			layer(
				{
					w0: 0.5,
					w1: 0.95,
					w2: 1.1,
					taper: thin(0.5, 0.5, 0.1, 0.9),
					strays: { size: 0.3, turn: 180, place: 1, colour: 0.1 },
				},
				{
					list: [
						flower("Blossom", "#f7c9d4", "#d9788f", 0.95),
						flower("Pale Blossom", "#fdeaf0", "#e8a7b8", 0.8),
						tip("Bud", [0.34, 0.34, 0.34], [ball([0, 0, 0], 0.32, "#e08aa2")], 0.7),
					],
					order: "chance",
					gap: -0.05,
				},
			),
		],
	}),
	copied(
		"Pine Bough",
		{
			list: [
				tip(
					"Needles",
					[2, 0.5, 0.9],
					[0, 1, 2].flatMap((k) => [
						leaning(
							[0.5, 0.05 * k, -0.1 + k * 0.14],
							[1, 0.07, 0.14],
							k === 1 ? "#4f7a4a" : "#36603a",
							"y",
							-28 + k * 6,
						),
						leaning(
							[-0.5, 0.05 * k, -0.1 + k * 0.14],
							[1, 0.07, 0.14],
							k === 1 ? "#4f7a4a" : "#36603a",
							"y",
							28 - k * 6,
						),
					]),
				),
			],
			at: "middle",
			gap: -0.2,
		},
		{
			w0: 1,
			w1: 2,
			w2: 0.7,
			taper: thin(0.2, 0.5, 0.5, 0.5),
			strays: { size: 0.14, turn: 8, colour: 0.16 },
			also: [
				layer({
					shape: "round",
					piece: 1,
					w0: 0.36,
					w1: 0.28,
					w2: 0.08,
					taper: thin(0.1, 0.5, 0.6, 0.3),
					tip: 0,
					c1: "#5b4334",
					c2: "#77573f",
				}),
			],
		},
	),
	brush("Roots", {
		shape: "round",
		piece: 0.9,
		w0: 1.5,
		w1: 0.8,
		w2: 0.1,
		taper: thin(0.25, 0.4, 0.7, 0.2),
		locks: 5,
		spread: 3.4,
		curl: 0.45,
		tip: 0,
		strays: { size: 0.12, colour: 0.2 },
		colours: dyed("#4f3a2b", "#6f5239", "#8c6d4c"),
	}),
	brush("Roots over Stone", {
		shape: "round",
		piece: 1,
		w0: 0.75,
		w1: 0.6,
		w2: 0.1,
		taper: thin(0.15, 0.5, 0.7, 0.25),
		locks: 6,
		spread: 5,
		curl: 0.7,
		tip: 0,
		strays: { size: 0.16, wander: 0.35, colour: 0.24 },
		colours: dyed("#5d4a3a", "#7b6349", "#94795a"),
	}),
	brush("Bark", {
		piece: 1.1,
		overlap: 0.1,
		w0: 0.4,
		w1: 0.5,
		w2: 0.4,
		taper: thin(0.05, 0.7),
		thick: 0.3,
		tip: 5,
		locks: 5,
		spread: 1.7,
		abreast: true,
		strays: { size: 0.25, turn: 6, ends: 0.08, colour: 0.5 },
		colours: dyed("#4a382c", "#6a5140", "#584536", "#7a604b"),
	}),
	copied(
		"Mushrooms",
		{
			list: [
				tip(
					"Mushroom",
					[0.9, 1, 0.9],
					[
						rod([0, -0.15, 0], 0.24, 0.7, "#efe3cc"),
						rod([0, 0.22, 0], 0.9, 0.16, "#a5532e"),
						rod([0, 0.36, 0], 0.6, 0.16, "#b9623a"),
					],
				),
				tip(
					"Small Mushrooms",
					[0.8, 0.7, 0.8],
					[
						rod([0.14, -0.1, 0], 0.16, 0.5, "#efe3cc"),
						rod([0.14, 0.18, 0], 0.5, 0.14, "#c2764a"),
						rod([-0.2, -0.2, 0.1], 0.12, 0.3, "#efe3cc"),
						rod([-0.2, -0.02, 0.1], 0.36, 0.12, "#d08c5c"),
					],
				),
			],
			order: "chance",
			upright: true,
			gap: 0.1,
		},
		{
			w0: 0.5,
			w1: 0.95,
			w2: 0.5,
			taper: thin(0.3, 0.5),
			strays: { size: 0.4, turn: 180, place: 1.1, colour: 0.16 },
		},
	),
	brush("Thorns", {
		shape: "round",
		piece: 0.7,
		w0: 0.4,
		w1: 0.36,
		w2: 0.08,
		taper: thin(0.05, 0.6, 0.6, 0.3),
		tip: 0,
		strays: { wander: 0.6, colour: 0.12 },
		c1: "#4f4030",
		c2: "#6d5a3e",
		also: [
			layer(
				{ strays: { turn: 180, size: 0.3 } },
				{
					list: [
						tip(
							"Thorn",
							[0.7, 0.5, 0.2],
							[
								wedge([0.2, 0.05, 0], [0.12, 0.5, 0.4], "#8b7347", 90),
								wedge([-0.2, 0.05, 0], [0.12, 0.42, 0.36], "#7b6540", -90),
							],
						),
					],
					gap: 2.2,
				},
			),
		],
	}),
];

export const SEA = [
	brush("Coral", {
		shape: "round",
		piece: 0.75,
		w0: 0.7,
		w1: 0.5,
		w2: 0.3,
		taper: thin(0.1, 0.6, 0.6, 0.6),
		locks: 5,
		spread: 3.6,
		curl: 0.5,
		tip: 0,
		lie: "free",
		strays: { size: 0.14, wander: 0.4, colour: 0.16 },
		colours: dyed("#b5443c", "#e0705c", "#f6b8a0"),
	}),
	brush("Seaweed", {
		piece: 0.8,
		overlap: 0.3,
		w0: 0.3,
		w1: 0.62,
		w2: 0.1,
		taper: thin(0.25, 0.5, 0.5, 0.3),
		thick: 0.1,
		tip: 4,
		locks: 5,
		spread: 2.6,
		coil: 0.5,
		level: true,
		wind: 1.7,
		strays: { colour: 0.2 },
		colours: dyed("#2f4a33", "#4d6b38", "#8a9446"),
	}),
	copied(
		"Shells",
		{
			list: [
				tip(
					"Fan Shell",
					[1, 0.3, 0.9],
					[-40, -20, 0, 20, 40].map((a, i) =>
						leaning(
							[Math.sin((a * Math.PI) / 180) * 0.28, 0, 0.1 - Math.cos((a * Math.PI) / 180) * 0.28],
							[0.24, 0.2, 0.62],
							i % 2 ? "#e6b8a0" : "#f4d9c6",
							"y",
							-a,
						),
					),
				),
				tip(
					"Spiral Shell",
					[0.7, 0.6, 1],
					[
						ball([0, -0.05, 0.2], 0.56, "#e9d8b8"),
						ball([0, 0.02, -0.12], 0.42, "#cfa983"),
						ball([0, 0.06, -0.36], 0.26, "#a97f5c"),
					],
				),
				tip("Round Shell", [0.5, 0.3, 0.5], [ball([0, -0.05, 0], 0.4, "#f3ebdc")]),
			],
			order: "chance",
			gap: 0.15,
		},
		{
			w0: 0.8,
			w1: 1,
			w2: 0.8,
			taper: thin(0.15, 0.6),
			strays: { size: 0.35, turn: 180, place: 1.2, colour: 0.12 },
		},
	),
];
