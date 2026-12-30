/** What a place is asked by keys: its rows', and the 3D view's own. */

import { actions } from "./action.js";
import { keysOf } from "./keys.js";

/** What is picked and the place itself, wherever the place has the keys. */
export const PLACE = actions("place", {
	duplicate: {
		name: "Duplicate",
		icon: "duplicate",
		words: ["copy", "clone", "another"],
		keys: ["Ctrl+D"],
	},
	group: { name: "Group", icon: "vpGroup", words: ["model", "together", "join"], keys: ["Ctrl+G"] },
	undo: { name: "Undo", icon: "undo", words: ["back", "take back", "mistake"], keys: ["Ctrl+Z"] },
	save: {
		name: "Save",
		icon: "save",
		words: ["keep", "write"],
		say: "Save the place",
		keys: ["Ctrl+S"],
	},
	insert: {
		name: "Insert",
		icon: "plus",
		words: ["Add Instance", "Add an instance", "Add Child", "new", "part", "class", "object"],
		keys: ["Ctrl+I"],
	},
	ungroup: {
		name: "Ungroup",
		icon: "vpUngroup",
		words: ["apart", "break up", "split"],
		keys: ["Ctrl+U"],
	},
	redo: {
		name: "Redo",
		icon: "redo",
		words: ["again", "forward"],
		keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
		tip: "Ctrl+Y",
	},
	groupFolder: {
		name: "Group as Folder",
		icon: "newFolder",
		words: ["folder", "Group in a Folder"],
		keys: ["Ctrl+Alt+G"],
	},
	rename: { name: "Rename", icon: "rename", words: ["name", "call it"], keys: ["F2"] },
	// A Mac's Delete key sends Backspace.
	delete: {
		name: "Delete",
		icon: "remove",
		words: ["remove", "get rid of"],
		keys: ["Del"],
		mac: ["Backspace", "Del"],
	},
});

/**
 * The 3D view's own, by Studio's keys where it has them: Ctrl+1 to Ctrl+4 are
 * the browser's, for its tabs. What flies, and turns a part being dragged, is
 * `HOLD`.
 */
export const VIEW = actions("place", {
	select: { name: "Select", icon: "vpSelect", words: ["pick", "pointer", "cursor"], keys: ["1"] },
	move: { name: "Move", icon: "vpMove", words: ["drag", "position", "translate"], keys: ["2"] },
	rotate: { name: "Rotate", icon: "vpRotate", words: ["turn", "spin"], keys: ["3"] },
	scale: {
		name: "Scale",
		icon: "vpScale",
		words: ["resize", "size", "bigger", "smaller", "stretch"],
		keys: ["4"],
	},
	shapes: {
		name: "Shape",
		icon: "shapes",
		words: ["Shapes", "Sculpt", "sculpture", "draw", "draw parts", "rope", "path"],
		keys: ["5"],
	},
	sketches: {
		name: "Sketch",
		icon: "sketch",
		words: ["draw", "note", "pencil", "paper"],
		keys: ["6"],
	},
	pivot: {
		name: "Edit Pivot",
		icon: "vpPivot",
		words: ["Pivot", "origin", "centre", "hinge"],
		keys: ["P"],
	},
	space: {
		also: ["sculpt"],
		name: "Object or World Axes",
		say: "Object or world axes",
		icon: "vpGlobe",
		words: ["Global", "Object", "local", "world", "axes"],
		keys: ["Ctrl+L"],
	},
	focus: {
		also: ["sculpt", "sketch"],
		name: "Focus",
		icon: "locate",
		words: [
			...["Frame the selection", "Bring it near", "zoom to", "find it", "look at"],
			...["where it was drawn", "where it was made"],
		],
		keys: ["F", "Num ."],
	},
	fit: {
		also: ["sculpt", "sketch"],
		name: "Fit All",
		icon: "fit",
		words: ["Frame the whole place", "Show everything", "see it all", "zoom out"],
		keys: ["Home"],
	},
	isolate: {
		also: ["sculpt"],
		name: "Isolate",
		icon: "isolate",
		words: ["Show it alone", "only this", "hide the rest", "solo"],
		keys: ["/"],
	},
	clear: {
		name: "Clear Selection",
		icon: "close",
		words: ["Pick nothing", "Clear", "deselect", "select nothing"],
		keys: ["Esc"],
		loose: ["alt", "shift"],
	},
	stats: {
		name: "Stats Overlay",
		icon: "vpPerformance",
		words: ["fps", "frame rate", "speed", "lag"],
		keys: ["Shift+F2"],
	},
});
export type ViewKey = keyof typeof VIEW;

const everywhere = { also: ["sculpt", "sketch"] } as const;
const side = (name: string, at: string, keys: readonly string[], words: readonly string[]) =>
	({
		...everywhere,
		name,
		icon: "vpAxes",
		words: [...words, at, "camera", "straight on"],
		keys,
	}) as const;
/** The side across from one, whose key with Ctrl a browser's tabs have. */
const across = (name: string, at: string, key: string, instead: string, words: readonly string[]) =>
	({ ...side(name, at, [], words), untabbed: [key], instead }) as const;
const step = (name: string, key: string, words: readonly string[]) =>
	({
		...everywhere,
		name,
		say: `${name}, 15°`,
		icon: "vpRotate",
		words: [...words, "camera", "15 degrees"],
		keys: [key],
	}) as const;

/**
 * The camera by the number pad, in every mode of the 3D view. Front is
 * Roblox's own, a part's Front face. What each does is `viewport/turns.ts`.
 */
export const TURNS = actions("place", {
	front: side("Front View", "-Z", ["Num 1"], ["look at the front"]),
	behind: across("Back View", "+Z", "Ctrl+Num 1", "Num 1, then Num 9", ["behind", "rear"]),
	right: side("Right View", "+X", ["Num 3"], ["side"]),
	left: across("Left View", "-X", "Ctrl+Num 3", "Num 3, then Num 9", ["side"]),
	top: side("Top View", "+Y", ["Num 7"], ["above", "from above", "plan", "map"]),
	bottom: across("Bottom View", "-Y", "Ctrl+Num 7", "The −Y end of the axes", [
		"below",
		"underneath",
	]),
	round: {
		...everywhere,
		name: "Round to the Other Side",
		say: "Round to the other side",
		icon: "vpRotate",
		words: ["opposite", "turn round", "behind", "camera", "180 degrees"],
		keys: ["Num 9"],
	},
	// By this key alone: a side, a step and Focus are of whichever is on (the author, 28 Dec 2026).
	ortho: {
		...everywhere,
		name: "Orthographic",
		say: "Orthographic, or perspective",
		icon: "vpAxes",
		words: ["perspective", "projection", "parallel", "flat", "no perspective", "camera"],
		keys: ["Num 5"],
	},
	stepLeft: step("Step Left", "Num 4", ["orbit left"]),
	stepRight: step("Step Right", "Num 6", ["orbit right"]),
	stepUp: step("Step Up", "Num 8", ["orbit up", "higher"]),
	stepDown: step("Step Down", "Num 2", ["orbit down", "lower"]),
	nearer: {
		...everywhere,
		name: "Nearer",
		icon: "plus",
		words: ["zoom in", "closer", "camera"],
		keys: ["Num +"],
	},
	farther: {
		...everywhere,
		name: "Farther",
		icon: "minus",
		words: ["zoom out", "away", "camera"],
		keys: ["Num -"],
	},
});
export type TurnKey = keyof typeof TURNS;

/** What is held for as long as it goes on, each key a way of its own. By place, as the hand lies. */
export const HOLD = actions("place", {
	fly: {
		name: "Fly",
		icon: "vpGlobe",
		keys: ["W", "A", "S", "D"],
		held: true,
		also: ["sculpt", "sketch"],
	},
	rise: {
		name: "Down and Up",
		icon: "vpGlobe",
		keys: ["Q", "E"],
		held: true,
		also: ["sculpt", "sketch"],
	},
	quarter: {
		name: "Turn It a Quarter, Dragging",
		icon: "vpRotate",
		keys: ["R"],
		held: true,
		loose: ["shift"],
	},
	tilt: {
		name: "Tilt It a Quarter, Dragging",
		icon: "vpRotate",
		keys: ["T"],
		held: true,
		loose: ["shift"],
	},
});

/** The keys that fly as they come, by their place; and where a set has them instead. */
const FLIES = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"];
/** Which of W A S D, Q and E a key is, by its place: null for one that does not fly. */
export function flyCode(code: string): string | null {
	const keys = [...keysOf(HOLD.fly), ...keysOf(HOLD.rise)];
	return FLIES[keys.findIndex((key) => `Key${key}` === code)] ?? null;
}

export const TILE = actions("tile", {
	make: {
		name: "Make Them",
		icon: "check",
		words: ["done", "finish"],
		keys: ["Enter"],
		loose: ["ctrl", "alt", "shift"],
	},
	cancel: {
		name: "Cancel",
		icon: "close",
		words: ["stop", "never mind"],
		keys: ["Esc"],
		loose: ["ctrl", "alt", "shift"],
	},
});
