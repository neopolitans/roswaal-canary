/** What Sculpt and Sketch are asked by keys. What both have is on the same key. */

import { type Action, actions } from "./action.js";

const SHARED = {
	rub: { name: "Rub out", keys: ["X"] },
	look: { name: "Turn the view with any drag", keys: ["V"] },
	colour: { name: "Colours", keys: ["C"] },
	bare: { name: "Hide the tools", keys: ["H"] },
	undo: { name: "Undo", keys: ["Ctrl+Z"] },
	redo: { name: "Redo", keys: ["Ctrl+Y", "Ctrl+Shift+Z"] },
	back: { name: "Back", keys: ["Esc"] },
} as const;

/** Shift is often held in both, to move the view: a letter with it is the same. */
const easy = <K extends string>(
	rows: Readonly<Record<K, Omit<Action, "id" | "where">>>,
): Record<K, Omit<Action, "id" | "where">> => {
	const out = {} as Record<K, Omit<Action, "id" | "where">>;
	for (const key of Object.keys(rows) as K[]) out[key] = { loose: ["shift"], ...rows[key] };
	return out;
};

export const SCULPT = actions(
	"sculpt",
	easy({
		pick: { name: "Select", keys: ["1"] },
		move: { name: "Move", keys: ["2"] },
		turn: { name: "Rotate", keys: ["3"] },
		size: { name: "Scale", keys: ["4"] },
		pivot: { name: "Pivot, or the grid another way", keys: ["P"] },
		draw: { name: "Draw", keys: ["5"] },
		rub: SHARED.rub,
		look: SHARED.look,
		brush: { name: "Brushes", keys: ["B"] },
		colour: SHARED.colour,
		loop: { name: "Loop", keys: ["L"] },
		grid: { name: "Grid", keys: ["G"] },
		square: { name: "Look square at the grid", keys: ["O"] },
		bare: SHARED.bare,
		narrower: { name: "Narrower", keys: ["["] },
		wider: { name: "Wider", keys: ["]"] },
		thinner: { name: "Thinner", keys: ["{"] },
		thicker: { name: "Thicker", keys: ["}"] },
		undo: SHARED.undo,
		redo: SHARED.redo,
		duplicate: { name: "Duplicate", keys: ["Ctrl+D"] },
		delete: { name: "Delete", keys: ["Del", "Backspace"] },
		make: { name: "Done", say: "Make", keys: ["Enter"] },
		back: SHARED.back,
	}),
);
export type SculptAction = keyof typeof SCULPT;

export const SKETCH = actions(
	"sketch",
	easy({
		pencil: { name: "Pencil", keys: ["6"] },
		ink: { name: "Ink", keys: ["7"] },
		highlight: { name: "Highlight", keys: ["8"] },
		wash: { name: "Wash", keys: ["9"] },
		rub: SHARED.rub,
		on: { name: "3D, paper or surface", keys: ["G"] },
		flat: { name: "Next plane, in 3D", keys: ["P"] },
		square: { name: "Look square at it", keys: ["O"] },
		hidden: { name: "Hide the sketches", keys: ["I"] },
		look: SHARED.look,
		colour: SHARED.colour,
		bare: SHARED.bare,
		smaller: { name: "Smaller", keys: ["["] },
		larger: { name: "Larger", keys: ["]"] },
		lighter: { name: "Lighter", keys: ["{"] },
		stronger: { name: "Stronger", keys: ["}"] },
		undo: SHARED.undo,
		redo: SHARED.redo,
		done: { name: "Done", keys: ["Enter"] },
		back: SHARED.back,
	}),
);
export type SketchAction = keyof typeof SKETCH;
