/** Brushes for stone and ground. */

import { block, brush, copied, layer, leaning, rod, STILL, thin, tip } from "./making.js";

export const STONE = [
	brush("Block Course", {
		shape: "rope",
		piece: 1.7,
		overlap: 0,
		w0: 1.3,
		w1: 1.4,
		w2: 1.3,
		taper: thin(0.03, 1),
		tip: 0,
		strays: { size: 0.05, turn: 2, colour: 0.22 },
		c1: "#a49c8d",
		c2: "#8e8779",
	}),
	brush("Rubble", {
		shape: "rope",
		piece: 1.1,
		overlap: 0,
		w0: 0.5,
		w1: 1.5,
		w2: 0.4,
		taper: thin(0.2, 0.5),
		close: false,
		tip: 9,
		strays: { size: 0.45, turn: 50, colour: 0.4 },
		c1: "#8d867c",
		c2: "#6d675f",
	}),
	brush("Paving", {
		piece: 1.5,
		overlap: 0,
		w0: 2.1,
		w1: 2.4,
		w2: 2.1,
		taper: thin(0.06, 0.9),
		thick: 0.3,
		close: false,
		tip: 0,
		strays: { size: 0.13, turn: 6, place: 0.05, colour: 0.3 },
		c1: "#c8bfae",
		c2: "#a99f8d",
	}),
	copied(
		"Stepping Stones",
		{
			list: [
				tip(
					"Stepping Stone",
					[2.1, 0.4, 1.9],
					[
						rod([0, -0.02, 0], 1.7, 0.36, "#8d8b84"),
						rod([0.3, 0, 0.18], 1.3, 0.34, "#97958d"),
						rod([-0.3, 0.01, -0.14], 1.2, 0.34, "#85837c"),
					],
				),
				tip(
					"Flat Stone",
					[1.7, 0.36, 1.5],
					[rod([0, 0, 0], 1.4, 0.32, "#a09d94"), rod([-0.24, -0.01, 0.1], 1.1, 0.3, "#918e86")],
				),
			],
			upright: true,
			gap: 0.45,
		},
		{ strays: { size: 0.16, turn: 180, place: 0.14, colour: 0.16 } },
		STILL,
	),
	copied(
		"Cobbles",
		{
			list: [
				tip(
					"Cobbles",
					[3, 0.34, 0.8],
					[-1.2, -0.6, 0, 0.6, 1.2].map((x, i) =>
						rod(
							[x, 0, i % 2 ? 0.2 : -0.2],
							0.62,
							0.3 + (i % 3) * 0.02,
							["#8a8780", "#9b978e", "#7c7a74", "#a39f95", "#8f8b83"][i],
						),
					),
				),
			],
			gap: 0,
		},
		{ strays: { turn: 5, colour: 0.24 } },
		STILL,
	),
	copied(
		"Dry Stone Wall",
		{
			list: [0, 1].map((k) =>
				tip(
					`Wall ${k + 1}`,
					[1.3, 2.6, 1.7],
					[
						block([0, -0.95, 0], [1.3, 0.68, 1.66], k ? "#8c867a" : "#7d776c"),
						leaning([0, -0.32, k ? 0.42 : -0.42], [1.2, 0.56, 0.86], "#97907f", "z", 3),
						leaning([0, -0.34, k ? -0.44 : 0.44], [1.16, 0.6, 0.82], "#857f72", "z", -3),
						leaning([0, 0.25, k ? -0.1 : 0.1], [1.1, 0.54, 1.5], k ? "#7b756a" : "#9a9384", "z", 2),
						leaning([0, 0.74, k ? 0.38 : -0.38], [1, 0.46, 0.84], "#8c867a", "z", -4),
						leaning([0, 0.72, k ? -0.44 : 0.44], [1, 0.42, 0.78], "#a19a8b", "z", 4),
						leaning([0, 1.12, 0], [1.2, 0.34, 1.6], "#8a8376", "y", k ? 4 : -4),
					],
				),
			),
			upright: true,
			gap: 0,
		},
		{ strays: { size: 0.04, turn: 2, colour: 0.14 } },
		STILL,
	),
	copied(
		"Kerb",
		{
			list: [
				tip(
					"Kerbstone",
					[0.6, 0.6, 2],
					[
						block([0, -0.06, 0], [0.6, 0.48, 1.96], "#a29d93"),
						block([0.04, 0.24, 0], [0.48, 0.12, 1.9], "#b0aba0"),
					],
				),
			],
			fit: "stretch",
		},
		{ strays: { colour: 0.12 } },
		STILL,
	),
	copied(
		"Gravel Path",
		{
			list: [
				tip(
					"Gravel",
					[2.6, 0.24, 0.8],
					[
						[-1, 0.1, 0.34],
						[-0.62, -0.2, 0.28],
						[-0.2, 0.18, 0.36],
						[0.16, -0.16, 0.26],
						[0.56, 0.12, 0.34],
						[0.96, -0.12, 0.3],
					].map(([x, z, d], i) =>
						leaning(
							[x, -0.02, z],
							[d, 0.2, d * 0.9],
							["#b3aa98", "#9c9484", "#c4bba8", "#8b8477", "#aaa18f", "#bdb4a1"][i],
							"y",
							i * 27,
						),
					),
				),
			],
			gap: 0,
		},
		{
			w0: 2.2,
			w1: 2.6,
			w2: 2.2,
			taper: thin(0.1, 0.6),
			strays: { size: 0.12, turn: 14, place: 0.12, colour: 0.24 },
		},
	),
	brush("Cracks", {
		piece: 0.75,
		overlap: 0.1,
		w0: 0.06,
		w1: 0.26,
		w2: 0.04,
		taper: thin(0.2, 0.4, 0.6, 0.3),
		thick: 0.06,
		tip: 0,
		strays: { wander: 1.6, size: 0.3 },
		c1: "#2a2723",
		c2: "#38342e",
		also: [
			layer({
				piece: 0.6,
				overlap: 0.1,
				w0: 0.05,
				w1: 0.11,
				w2: 0.04,
				taper: thin(0.3, 0.4),
				thick: 0.06,
				tip: 0,
				locks: 2,
				spread: 3.2,
				curl: 0.5,
				strays: { wander: 2.6, ends: 0.6 },
				c1: "#332f2a",
				c2: "#403b34",
			}),
		],
	}),
	brush("Crag", {
		shape: "fin",
		piece: 0.8,
		overlap: 0,
		w0: 0.5,
		w1: 2.8,
		w2: 0.4,
		taper: thin(0.35, 0.5),
		thick: 1.7,
		thick0: 0.7,
		thick2: 0.5,
		tip: 0,
		strays: { size: 0.35, turn: 30, colour: 0.25 },
		c1: "#7e8086",
		c2: "#55585f",
	}),
	copied(
		"Cave Edge",
		{
			list: [0, 1, 2].map((k) =>
				tip(
					`Rock ${k + 1}`,
					[2, 2, 1.9],
					[
						leaning(
							[0.1, -0.1, 0],
							[1.7, 1.7, 1.6],
							["#6b6963", "#777469", "#5f5d58"][k],
							"y",
							20 + k * 25,
						),
						leaning(
							[-0.4, 0.4, 0.3],
							[1.1, 1.1, 1.1],
							["#7d7a71", "#6b6963", "#74716a"][k],
							"z",
							25 + k * 12,
						),
						leaning(
							[0.5, 0.2, -0.4],
							[0.9, 1.3, 0.9],
							["#5a5853", "#83807a", "#6b6963"][k],
							"x",
							20 - k * 14,
						),
					],
				),
			),
			order: "chance",
			gap: -0.35,
		},
		{
			w0: 1.3,
			w1: 2.1,
			w2: 1.3,
			taper: thin(0.2, 0.6),
			strays: { size: 0.3, turn: 180, place: 0.2, colour: 0.2 },
		},
	),
	copied(
		"Brick Arch",
		{
			list: ["#a5533a", "#b8634a", "#96472f"].map((c, i) =>
				tip(
					`Brick ${i + 1}`,
					[1.6, 0.6, 0.62],
					[
						block([0, -0.02, 0], [1.6, 0.56, 0.54], c),
						block([0, -0.06, 0.3], [1.5, 0.46, 0.08], "#cfc4b2"),
					],
				),
			),
			order: "chance",
			fit: "stretch",
		},
		{ strays: { size: 0.02, colour: 0.14 } },
		STILL,
	),
	copied(
		"Bricks",
		{
			list: [0, 1].map((k) =>
				tip(
					`Bricks ${k + 1}`,
					[0.7, 1.5, 1.5],
					[0, 1, 2].flatMap((row) => {
						const y = -0.5 + row * 0.5;
						const c = ["#a5533a", "#b8634a", "#96472f", "#ad5a40"][(row + k * 2) % 4];
						return (row + k) % 2
							? [block([0, y, 0], [0.7, 0.44, 1.42], c)]
							: [
									block([0, y, -0.38], [0.7, 0.44, 0.68], c),
									block([0, y, 0.38], [0.7, 0.44, 0.68], "#a04e36"),
								];
					}),
				),
			),
			fit: "stretch",
			upright: true,
		},
		{
			strays: { colour: 0.12 },
			also: [
				layer({
					shape: "rope",
					piece: 1.5,
					w0: 0.5,
					w1: 0.5,
					w2: 0.5,
					tip: 0,
					c1: "#cfc4b2",
					c2: "#c4b8a5",
				}),
			],
		},
		STILL,
	),
	brush("Roof Tiles", {
		piece: 0.95,
		overlap: 0.4,
		w0: 2.2,
		w1: 2.4,
		w2: 2.2,
		taper: thin(0.05, 0.9),
		thick: 0.22,
		tip: 12,
		strays: { colour: 0.24 },
		c1: "#b85c38",
		c2: "#93431f",
	}),
	brush("Column", {
		shape: "round",
		piece: 1.4,
		w0: 1.9,
		w1: 1.5,
		w2: 1.8,
		taper: thin(0.08, 0.8),
		tip: 0,
		strays: { colour: 0.06 },
		c1: "#efe9dc",
		c2: "#ddd5c3",
	}),
];
