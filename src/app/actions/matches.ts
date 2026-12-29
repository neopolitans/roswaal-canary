/**
 * Keys and mouse buttons as somebody has learned them elsewhere, by the work
 * they come from. Each has what differs from Roswaal's own alone, and only
 * what the makers' manuals say (read 29 December 2026): what they do not say
 * stays Roswaal's. Which manual each is from is on the Acknowledgements page.
 *
 * A letter that is a tool in one of them still flies where that is held with
 * the right mouse button, as it does there.
 */

import type { Key } from "./action.js";

export type MatchId = "art3d" | "animation" | "industry" | "indie" | "open";
/**
 * What moves the view with a mouse. `middle`: its button turns it, moves it
 * with Shift and zooms with Ctrl. Else Roswaal's own, which has Alt with the
 * left, the middle and the right button for the three.
 */
export type ViewWay = "own" | "middle";

export interface Match {
	name: string;
	/** Under its name, where it is chosen. */
	says: string;
	keys: Readonly<Record<string, readonly Key[]>>;
	view: ViewWay;
}

/** Q, W, E and R, one beside the other: four of the five have them so. */
const QWER = {
	"place.select": ["Q"],
	"place.move": ["W"],
	"place.rotate": ["E"],
	"place.scale": ["R"],
} as const;

export const MATCHES: Readonly<Record<MatchId, Match>> = {
	art3d: {
		name: "Open Source 3D Art",
		says: "G, R and S to move, rotate and scale. The middle button turns the view.",
		keys: {
			"place.move": ["G"],
			"place.rotate": ["R"],
			"place.scale": ["S"],
			"place.duplicate": ["Shift+D"],
			"place.delete": ["X", "Del"],
		},
		view: "middle",
	},
	animation: {
		name: "Industry Animation",
		says: "W, E and R to move, rotate and scale. Alt with each button moves the view.",
		keys: { ...QWER, "place.fit": ["A", "Home"], "place.pivot": ["D"] },
		view: "own",
	},
	industry: {
		name: "Industry Game Development",
		says: "W, E and R to move, rotate and scale. Hold the right button to fly.",
		keys: QWER,
		view: "own",
	},
	indie: {
		name: "Indie Game Development",
		says: "W, E and R to move, rotate and scale. Hold the right button to fly.",
		keys: QWER,
		view: "own",
	},
	open: {
		name: "Open Source Game Development",
		says: "W, E and R to move, rotate and scale. The middle button turns the view.",
		keys: {
			...QWER,
			"place.select": ["V"],
			"place.space": ["T", "Ctrl+L"],
			"place.ring": ["Shift+V"],
		},
		view: "middle",
	},
};
export const isMatch = (id: unknown): id is MatchId =>
	typeof id === "string" && Object.hasOwn(MATCHES, id);
