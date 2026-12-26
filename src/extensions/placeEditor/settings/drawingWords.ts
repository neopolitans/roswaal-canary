/** Settings › Editing places: the words of the rows the place editor draws itself, in their order. */

import type { SettingWords } from "../../manifest.js";

export const DRAWING = {
	drawingTools: {
		title: "Sculpt and Sketch tools",
		help: "Automatic puts them at the sides for a pen or a finger.",
		words: ["bars", "toolbar", "where the tools are", "sides", "above the bar", "layout"],
		needs: ["nextLayout"],
	},
	drawingHand: {
		title: "Drawing hand",
		help: "The brush and colour are at its side, the sizes at the other.",
		words: ["left handed", "right handed", "lefty", "pen", "stylus"],
		needs: ["nextLayout"],
	},
	touchControls: {
		title: "Touch controls",
		help: "Move the sticks and buttons to suit your thumbs.",
		words: ["joystick", "arrange", "thumb", "up and down"],
		needs: ["nextLayout", "touch"],
	},
} as const satisfies Readonly<Record<string, SettingWords>>;
