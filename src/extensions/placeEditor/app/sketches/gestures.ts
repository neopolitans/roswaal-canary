/**
 * Every key and gesture there is while a place is sketched in, in one table,
 * as Shapes has its own: the keys are heard by it, and Show keys and the small
 * keys on the buttons read it. What both have is on the same key.
 */

import type { Ask, Gesture as Shown } from "../../../../app/showkeys/gestures.js";
import { type Gesture, keyOf, pressedIn, shownOf } from "../shapes/gestures.js";

export type SketchKey =
	| "pencil"
	| "ink"
	| "highlight"
	| "wash"
	| "rub"
	| "on"
	| "flat"
	| "square"
	| "hidden"
	| "look"
	| "colour"
	| "bare"
	| "smaller"
	| "larger"
	| "lighter"
	| "stronger"
	| "undo"
	| "redo"
	| "done"
	| "back"
	| "hold";

export const SKETCH_GESTURES: readonly Gesture<SketchKey, "draw">[] = [
	{ keys: ["6"], does: "Pencil", key: "pencil" },
	{ keys: ["7"], does: "Ink", key: "ink" },
	{ keys: ["8"], does: "Highlight", key: "highlight" },
	{ keys: ["9"], does: "Wash", key: "wash" },
	{ keys: ["X"], does: "Rub out", key: "rub" },
	{ keys: ["G"], does: "3D, paper or surface", key: "on" },
	{ keys: ["P"], does: "Next plane, in 3D", key: "flat" },
	{ keys: ["O"], does: "Look square at it", key: "square" },
	{ keys: ["I"], does: "Hide the sketches", key: "hidden" },
	{ keys: ["V"], does: "Turn the view with any drag", key: "look" },
	{ keys: ["C"], does: "Colours", key: "colour" },
	{ keys: ["H"], does: "Hide the tools", key: "bare" },
	{ keys: ["["], does: "Smaller", key: "smaller" },
	{ keys: ["]"], does: "Larger", key: "larger" },
	{ keys: ["{"], does: "Lighter", key: "lighter" },
	{ keys: ["}"], does: "Stronger", key: "stronger" },
	{ keys: ["Ctrl", "Z"], does: "Undo", key: "undo" },
	{ keys: ["Ctrl", "Y"], does: "Redo", key: "redo" },
	{ keys: ["Enter"], does: "Done", key: "done" },
	{ keys: ["Esc"], does: "Back", key: "back" },
	{ keys: ["Space"], beside: "drag", does: "Turn the view", key: "hold", rest: true },
	{ keys: ["Space", "Shift"], beside: "drag", does: "Move the view" },
	{ keys: ["Shift"], beside: "drag", does: "Move the view", rest: true },
	{ keys: ["Hold still"], does: "Make it clean", rest: true },
	{ keys: ["Shift"], beside: "let go", does: "Perfect shape, once it is clean" },
	{ keys: ["Ctrl"], beside: "drag", does: "Zoom", rest: true },
	{ keys: ["Space", "Ctrl"], beside: "drag", does: "Zoom" },
	{ keys: ["Space", "Alt"], beside: "drag", does: "Zoom" },
	{ keys: ["Alt"], beside: "drag", does: "Turn the view" },
	{ keys: ["Alt", "Shift"], beside: "drag", does: "Move the view" },
	{ keys: [], beside: "pen button", does: "Turn the view" },
	{ keys: ["Shift"], beside: "pen button", does: "Move the view" },
	{ keys: ["Ctrl"], beside: "pen button", does: "Zoom" },
	{ keys: ["Alt"], beside: "pen button", does: "Zoom" },
	{ keys: ["W", "A", "S", "D"], each: true, does: "Fly" },
	{ keys: ["Q", "E"], each: true, does: "Down and up" },
	{ keys: ["Home"], does: "Show everything" },
];

export const sketchKeyFor = (key: SketchKey): string => keyOf(SKETCH_GESTURES, key);
export const sketchKey = (e: KeyboardEvent): SketchKey | null => pressedIn(SKETCH_GESTURES, e);
export const sketchGestures = (ask: Ask, marked = false): Shown[] =>
	shownOf(SKETCH_GESTURES, "draw", ["undo", "rub", "on", "flat", "square", "hidden"], ask, marked);
