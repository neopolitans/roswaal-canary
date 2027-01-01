/** What Sculpt and Sketch are asked by keys. What both have is on the same key. */

import { type Action, actions } from "./action.js";

const SHARED = {
	rub: { name: "Rub Out", icon: "shapesRub", words: ["erase", "rubber", "delete"], keys: ["X"] },
	look: {
		name: "Turn the View with Any Drag",
		say: "Turn the view with any drag",
		icon: "vpGlobe",
		words: ["View", "orbit"],
		keys: [],
	},
	ring: {
		name: "Tool Ring",
		icon: "shapesLoop",
		words: ["pie menu", "radial", "quick tools"],
		keys: ["V"],
	},
	colour: { name: "Colours", icon: "palette", words: ["color", "paint"], keys: ["C"] },
	bare: {
		name: "Hide the Tools",
		icon: "eyeOff",
		words: ["clean view", "hide the interface"],
		keys: ["H"],
	},
	undo: { name: "Undo", icon: "undo", words: ["back", "take back"], keys: ["Ctrl+Z"] },
	redo: { name: "Redo", icon: "redo", words: ["again"], keys: ["Ctrl+Y", "Ctrl+Shift+Z"] },
	back: { name: "Back", icon: "back", words: ["leave", "cancel"], keys: ["Esc"] },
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
		pick: { name: "Select", icon: "vpSelect", words: ["pick"], keys: ["1"] },
		move: { name: "Move", icon: "vpMove", words: ["drag"], keys: ["2"] },
		turn: { name: "Rotate", icon: "vpRotate", words: ["turn", "spin"], keys: ["3"] },
		size: { name: "Scale", icon: "vpScale", words: ["resize", "size"], keys: ["4"] },
		pivot: {
			name: "Edit Pivot",
			icon: "vpPivot",
			words: ["Pivot", "origin", "centre"],
			keys: ["P"],
		},
		draw: { name: "Draw", icon: "shapesDraw", words: ["line", "path", "rope"], keys: ["5"] },
		rub: SHARED.rub,
		look: SHARED.look,
		ring: SHARED.ring,
		brush: { name: "Brushes", icon: "shapesBrush", words: ["brush", "studio"], keys: ["B"] },
		colour: SHARED.colour,
		loop: { name: "Loop", icon: "shapesLoop", words: ["closed", "join the ends"], keys: ["L"] },
		grid: { name: "Grid", icon: "tileGrid", words: ["plane", "flat"], keys: ["G"] },
		// No key of its own: P is Pivot, and this has its button with the grid.
		nextPlane: {
			name: "Next Plane",
			icon: "tileGrid",
			words: ["grid another way", "turn the grid"],
			keys: [],
		},
		square: {
			name: "Look Square at the Grid",
			say: "Look square at the grid",
			icon: "vpAxes",
			words: ["front", "straight on"],
			keys: ["O"],
		},
		nextSketched: {
			name: "Next Sketched Line",
			say: "Light the next sketched line",
			icon: "sketch",
			words: ["trace"],
			keys: ["N"],
		},
		followSketch: {
			name: "Follow Sketched Lines",
			icon: "sketch",
			words: ["sketch", "trace", "along"],
			keys: [],
		},
		clearSketched: {
			name: "Clear Used Lines",
			say: "Clear used sketched lines",
			icon: "remove",
			words: ["sketch", "tidy", "clean up"],
			keys: [],
		},
		bare: SHARED.bare,
		width: {
			name: "Set Width",
			icon: "sizeWidth",
			words: ["brush size", "radius"],
			keys: ["F"],
		},
		thick: { name: "Set Thickness", icon: "sizeThick", words: ["depth"], keys: ["T"] },
		narrower: { name: "Narrower", icon: "minus", words: ["thinner", "smaller"], keys: ["["] },
		wider: { name: "Wider", icon: "plus", words: ["bigger", "broader"], keys: ["]"] },
		thinner: { name: "Thinner", icon: "minus", words: ["flatter"], keys: ["{"] },
		thicker: { name: "Thicker", icon: "plus", words: ["fatter", "deeper"], keys: ["}"] },
		undo: SHARED.undo,
		redo: SHARED.redo,
		duplicate: { name: "Duplicate", icon: "duplicate", words: ["copy", "clone"], keys: ["Ctrl+D"] },
		delete: { name: "Delete", icon: "remove", words: ["remove"], keys: ["Del", "Backspace"] },
		make: {
			name: "Done",
			icon: "check",
			words: ["Make", "finish", "put in the place"],
			say: "Make",
			keys: ["Enter"],
		},
		back: SHARED.back,
	}),
);
export type SculptAction = keyof typeof SCULPT;

export const SKETCH = actions(
	"sketch",
	easy({
		pencil: { name: "Pencil", icon: "sketch", words: ["draw"], keys: ["6"] },
		ink: { name: "Ink", icon: "sketchInk", words: ["pen"], keys: ["7"] },
		highlight: { name: "Highlight", icon: "sketchHighlight", words: ["marker"], keys: ["8"] },
		wash: { name: "Wash", icon: "sketchWash", words: ["watercolour", "paint"], keys: ["9"] },
		rub: SHARED.rub,
		edit: {
			name: "Edit Line",
			icon: "vpSelect",
			words: ["edit", "line", "sketch", "point", "move", "select", "change", "bend"],
			keys: ["1"],
		},
		move: { name: "Move Line", icon: "vpMove", words: ["drag", "sketch"], keys: ["2"] },
		turn: {
			name: "Rotate Line",
			icon: "vpRotate",
			words: ["turn", "spin", "sketch"],
			keys: ["3"],
		},
		scale: { name: "Scale Line", icon: "vpScale", words: ["resize", "sketch"], keys: ["4"] },
		delete: {
			name: "Delete Line",
			icon: "remove",
			words: ["remove", "point", "sketch"],
			keys: ["Del", "Backspace"],
		},
		duplicate: {
			name: "Duplicate",
			icon: "duplicate",
			words: ["copy", "clone", "again"],
			keys: ["Ctrl+D"],
		},
		note: {
			name: "Note",
			say: "Write a note",
			icon: "note",
			words: ["write", "text", "comment", "sticky note"],
			keys: ["N"],
		},
		on: {
			name: "3D, Paper or Surface",
			icon: "layers",
			words: ["draw on", "paper", "air"],
			keys: ["G"],
		},
		flat: { name: "Next Plane, in 3D", icon: "tileGrid", words: ["plane"], keys: ["P"] },
		arm: {
			name: "Drafting Arm",
			icon: "draftArm",
			words: ["ruler", "straight line", "right angle", "protractor", "drafting tools", "t-square"],
			keys: [],
		},
		ruler: {
			name: "Ruler",
			icon: "draftRuler",
			words: ["straight edge", "measure", "studs", "drafting tools"],
			keys: [],
		},
		angle: {
			name: "Right Angle",
			icon: "draftSquare",
			words: ["set square", "triangle", "90 degrees", "30 60", "drafting tools"],
			keys: [],
		},
		protractor: {
			name: "Protractor",
			icon: "draftProtractor",
			words: ["angle", "degrees", "drafting tools"],
			keys: [],
		},
		compass: {
			name: "Compass",
			icon: "draftCompass",
			words: ["circle", "arc", "round", "radius", "drafting tools"],
			keys: [],
		},
		draftSnap: {
			name: "Drafting Snaps",
			icon: "vpSnap",
			words: ["drafting tools", "half studs", "15 degrees", "drafting snap", "free"],
			keys: [],
		},
		join: {
			name: "Join Lines",
			icon: "sketch",
			words: ["go on", "continue", "connect", "ends"],
			keys: ["J"],
		},
		square: {
			name: "Look Square at It",
			say: "Look square at it",
			icon: "vpAxes",
			words: ["front", "straight on"],
			keys: ["O"],
		},
		hidden: {
			name: "Hide the Sketches",
			icon: "eyeOff",
			words: ["show the sketches"],
			keys: ["I"],
		},
		look: SHARED.look,
		ring: SHARED.ring,
		colour: SHARED.colour,
		bare: SHARED.bare,
		size: {
			name: "Set Size",
			icon: "sizeWidth",
			words: ["brush size", "radius"],
			keys: ["F"],
		},
		strength: { name: "Set Strength", icon: "sizeStrong", words: ["opacity"], keys: ["T"] },
		smaller: { name: "Smaller", icon: "minus", words: ["thinner"], keys: ["["] },
		larger: { name: "Larger", icon: "plus", words: ["bigger"], keys: ["]"] },
		lighter: { name: "Lighter", icon: "minus", words: ["fainter"], keys: ["{"] },
		stronger: { name: "Stronger", icon: "plus", words: ["darker"], keys: ["}"] },
		undo: SHARED.undo,
		redo: SHARED.redo,
		done: { name: "Done", icon: "check", words: ["finish", "leave"], keys: ["Enter"] },
		back: SHARED.back,
	}),
);
export type SketchAction = keyof typeof SKETCH;
