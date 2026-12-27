/** Brushes of foam: `sea/foam.ts` says what each kind is. They start flat, and each can be raised. */

import { FOAM_STYLE, type FoamKind, type FoamStyle } from "../recipe.js";
import type { WaterBrush } from "../waterBrush.js";

const foam = (
	kind: FoamKind,
	id: string,
	name: string,
	tags: string,
	note: string,
	s: Partial<FoamStyle> = {},
): WaterBrush => ({
	id,
	name,
	note,
	tags: [...tags.split(" "), "white", "surf"],
	kind: "foam",
	s: { ...FOAM_STYLE, kind, ...s },
	pen: {},
	penEnds: false,
	steady: { live: 0.4, end: 0.5 },
});

const FINDS = "It finds the shore or the wall beside it.";
export const FOAMS: WaterBrush[] = [
	foam("lace", "foam-lace", "Foam Lace", "net web torn drift", "Draw where it drifts.", {
		size: 1.5,
	}),
	foam(
		"edge",
		"foam-edge",
		"Foam Edge",
		"shore wall beach rock coast",
		`Draw along a shore or a wall. ${FINDS}`,
	),
	foam(
		"rings",
		"foam-rings",
		"Foam Rings",
		"post pillar rock pier round",
		"Tap by what stands in the water: they go round it.",
	),
	foam(
		"bubbles",
		"bubble-cluster",
		"Bubble Cluster",
		"soap froth round",
		"Tap, or press and draw out how large.",
	),
	foam("cells", "foam-cells", "Foam Cells", "net web lace holes", "Draw where it drifts.", {
		size: 1.9,
	}),
	foam("patch", "foam-patch", "Foam Patch", "sheet holes froth", "Draw where it lies.", {
		size: 1.7,
	}),
	foam(
		"corner",
		"corner-foam",
		"Corner Foam",
		"harbour wall caught drift",
		"Press in a corner. It finds the walls, or draw the way out of it.",
	),
	foam(
		"arcs",
		"broken-arcs",
		"Broken Arcs",
		"dashes light ripples lines",
		"Draw where the water moves.",
		{ size: 1.4 },
	),
	foam(
		"streaks",
		"foam-streaks",
		"Foam Streaks",
		"wind drift long lines",
		"Draw the way it drifts.",
		{ size: 1.4 },
	),
	foam(
		"crescents",
		"foam-crescents",
		"Foam Crescents",
		"rock current bows river",
		"Press behind a rock, and draw the way the water goes.",
	),
	foam(
		"scallops",
		"beach-scallops",
		"Beach Scallops",
		"shore sand waves lines",
		`Draw along a beach. ${FINDS}`,
	),
	foam(
		"fingers",
		"foam-fingers",
		"Foam Fingers",
		"running down wash drip",
		"Draw along the edge they run from.",
		{ size: 1.4 },
	),
	foam(
		"swirl",
		"foam-swirl",
		"Foam Swirl",
		"whirl eddy spiral turning",
		"Tap, or press and draw out how large.",
		{ size: 1.4 },
	),
	foam(
		"dots",
		"foam-dots",
		"Foam Dots",
		"specks thinning scattered",
		"Draw where they are close. They thin out to its side.",
	),
	foam(
		"trail",
		"foam-trail",
		"Foam Trail",
		"boat ship wake churned",
		"Draw the way the boat went.",
		{ size: 1.3 },
	),
	foam(
		"sparkles",
		"sparkles",
		"Sparkles",
		"stars glitter light sun shine",
		"Draw where the light is.",
		{ size: 1.1 },
	),
	foam(
		"splash",
		"comic-splash",
		"Comic Splash",
		"cartoon crown drops outline",
		"Tap where something fell in.",
		{ size: 1.4, c1: "#1c4a63" },
	),
];

export const CURRENTS = foam(
	"currents",
	"current-lines",
	"Current Lines",
	"river sea flow lines eddy",
	"Draw the way the water goes.",
	{
		size: 2,
		colours: [
			{ t: 0, c: "#1f5570" },
			{ t: 0.5, c: "#a9d5da" },
			{ t: 1, c: "#eef6f4" },
		],
	},
);
