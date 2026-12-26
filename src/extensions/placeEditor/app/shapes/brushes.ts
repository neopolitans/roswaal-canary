/**
 * The brushes there are to begin with, until the library's own: each a style
 * to draw in, by what it changes of the plainest.
 */

import { PATH_STYLE, type PathStyle } from "../../../../core/flow/recipe.js";

export interface StarterBrush {
	id: string;
	name: string;
	s: PathStyle;
}

const brush = (id: string, name: string, s: Partial<PathStyle>): StarterBrush => ({
	id,
	name,
	s: { ...PATH_STYLE, ...s },
});

export const STARTERS: readonly StarterBrush[] = [
	brush("ribbon", "Ribbon", {}),
	brush("cloth", "Cloth", {
		piece: 1.2,
		w0: 1.6,
		w1: 2.6,
		w2: 1.2,
		twist: 46,
		wavy: true,
		thick: 0.22,
		c1: "#c9584b",
		c2: "#e8b36a",
	}),
	brush("rope", "Rope", {
		shape: "round",
		piece: 0.42,
		overlap: 0,
		w0: 0.9,
		w1: 0.9,
		w2: 0.9,
		tip: 0,
		strands: 3,
		c1: "#c6ac74",
		c2: "#dec892",
	}),
	brush("hair", "Hair", {
		piece: 0.95,
		w0: 0.9,
		w1: 0.8,
		w2: 0.12,
		locks: 8,
		spread: 2.5,
		curl: 0.6,
		thick: 0.24,
		c1: "#33475a",
		c2: "#3f7d95",
	}),
	brush("wave", "Wave", {
		piece: 1.1,
		w0: 2.6,
		w1: 3,
		w2: 0.8,
		locks: 5,
		spread: 3.4,
		curl: 0.4,
		tip: 10,
		thick: 0.34,
		c1: "#1f5672",
		c2: "#eef6f6",
	}),
	brush("scales", "Scales", {
		shape: "scale",
		piece: 0.8,
		overlap: 0.3,
		w0: 0.5,
		w1: 2.5,
		w2: 0.9,
		tip: 16,
		thick: 0.3,
		c1: "#2f6b5c",
		c2: "#d3b25e",
	}),
	brush("beads", "Beads", {
		shape: "bead",
		w0: 0.8,
		w1: 0.8,
		w2: 0.8,
		tip: 0,
		c1: "#f0e4c8",
		c2: "#b98a4a",
	}),
	brush("fins", "Fins", { shape: "fin", piece: 1, w0: 0.6, w1: 1.6, w2: 0.4, thick: 0.4 }),
	brush("beam", "Beam", {
		shape: "rope",
		piece: 2,
		overlap: 0,
		w0: 0.8,
		w1: 0.8,
		w2: 0.8,
		tip: 0,
		c1: "#6b4a33",
		c2: "#7d5a40",
	}),
];
