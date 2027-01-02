/**
 * Every key and gesture there is while a place is sketched in, in one table,
 * as Shapes has its own: the keys are heard by it, and Show keys and the small
 * keys on the buttons read it. What both have is on the same key.
 */

import { capsOf, heard, keysOf } from "../../../../app/actions/keys.js";
import { HOLD, VIEW } from "../../../../app/actions/place.js";
import { SKETCH, type SketchAction } from "../../../../app/actions/sculpt.js";
import type { KeyPress } from "../../../../app/keys.js";
import type { Ask, Gesture as Shown } from "../../../../app/showkeys/gestures.js";
import { padPlace } from "../../../../app/whichKey.js";
import { EVERY_TOOL, type Gesture, keyOf, own, shownOf } from "../shapes/gestures.js";
import { drafting } from "./draftNow.js";

export type SketchKey =
	| "pencil"
	| "ink"
	| "highlight"
	| "wash"
	| "rub"
	| "edit"
	| "move"
	| "turn"
	| "scale"
	| "delete"
	| "duplicate"
	| "note"
	| "on"
	| "flat"
	| "join"
	| "square"
	| "hidden"
	| "look"
	| "ring"
	| "size"
	| "strength"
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

const PULLS = "Pull the line, or a point of it";
const TWICE = "A point more, or one less";
/** What a drag is of: a line to come, or one there is. */
export type SketchHand = "draw" | "edit";
export const SKETCH_GESTURES: readonly Gesture<SketchKey, SketchHand>[] = [
	...EVERY_TOOL(SKETCH.ring),
	own(SKETCH.pencil, "pencil"),
	own(SKETCH.ink, "ink"),
	own(SKETCH.highlight, "highlight"),
	own(SKETCH.wash, "wash"),
	own(SKETCH.rub, "rub"),
	{
		...own(SKETCH.edit, "edit"),
		// With a drafting tool out it is Select, and only the handles go.
		get does() {
			return drafting()?.out.length ? "Hide the handles" : SKETCH.edit.name;
		},
	},
	own(SKETCH.move, "move", { tool: "edit" }),
	own(SKETCH.turn, "turn", { tool: "edit" }),
	own(SKETCH.scale, "scale", { tool: "edit" }),
	own(SKETCH.delete, "delete", { tool: "edit" }),
	own(SKETCH.duplicate, "duplicate", { tool: "edit" }),
	{ keys: [], beside: "tap", does: "Pick a line", tool: "edit", rest: true },
	{
		keys: ["Shift"],
		beside: "tap",
		does: "Pick a note or a drawing too",
		tool: "edit",
		rest: true,
	},
	{ keys: ["Shift"], beside: "drag", does: "Draw round several", tool: "edit", rest: true },
	{ keys: [], beside: "drag", does: PULLS, tool: "edit", rest: true },
	{ keys: ["Twice"], beside: "tap", does: TWICE, tool: "edit", rest: true },
	own(SKETCH.note, "note"),
	own(SKETCH.on, "on"),
	own(SKETCH.flat, "flat"),
	own(SKETCH.join, "join"),
	own(SKETCH.square, "square"),
	own(SKETCH.hidden, "hidden"),
	own(SKETCH.look, "look"),
	own(SKETCH.size, "size", { tool: "draw" }),
	{
		get keys() {
			return capsOf(
				keysOf(VIEW.focus)
					.filter((key) => !padPlace(key))
					.at(-1),
			);
		},
		does: "Go to where it was drawn",
		tool: "edit",
	},
	own(SKETCH.strength, "strength"),
	own(SKETCH.colour, "colour"),
	own(SKETCH.bare, "bare"),
	own(SKETCH.smaller, "smaller"),
	own(SKETCH.larger, "larger"),
	own(SKETCH.lighter, "lighter"),
	own(SKETCH.stronger, "stronger"),
	own(SKETCH.undo, "undo"),
	own(SKETCH.redo, "redo"),
	own(SKETCH.done, "done"),
	own(SKETCH.back, "back"),
	{ keys: ["Space"], beside: "drag", does: "Turn the view", key: "hold", rest: true },
	{ keys: ["Space", "Shift"], beside: "drag", does: "Move the view" },
	{
		keys: ["Shift"],
		beside: "drag",
		does: "Move the view",
		tool: "draw",
		hand: "pen",
		rest: true,
	},
	{ keys: [], beside: "middle drag", does: "Move the view", tool: "draw", rest: true },
	{ keys: ["Hold still"], does: "Make it clean", tool: "draw", rest: true },
	{ keys: ["Shift"], beside: "let go", does: "Perfect shape, once it is clean", tool: "draw" },
	{ keys: ["Ctrl"], beside: "drag", does: "Zoom", rest: true },
	{ keys: ["Space", "Ctrl"], beside: "drag", does: "Zoom" },
	{ keys: ["Space", "Alt"], beside: "drag", does: "Zoom" },
	{ keys: ["Alt"], beside: "drag", does: "Turn the view" },
	{ keys: ["Alt", "Shift"], beside: "drag", does: "Move the view" },
	{ keys: [], beside: "pen button", does: "Turn the view" },
	{ keys: ["Shift"], beside: "pen button", does: "Move the view" },
	{ keys: ["Ctrl"], beside: "pen button", does: "Zoom" },
	{ keys: ["Alt"], beside: "pen button", does: "Zoom" },
	{
		get keys() {
			return keysOf(HOLD.fly);
		},
		each: true,
		does: "Fly",
	},
	{
		get keys() {
			return keysOf(HOLD.rise);
		},
		each: true,
		does: "Down and up",
	},
	{
		get keys() {
			return capsOf(keysOf(VIEW.fit)[0]);
		},
		does: "Show everything",
	},
];

export const sketchKeyFor = (key: SketchKey): string => keyOf(SKETCH_GESTURES, key);
export const sketchKey = (e: KeyPress): SketchAction | null => heard(e, SKETCH);
/** `whole`: Edit has its handles out, and not the points. */
export const sketchGestures = (
	ask: Ask,
	marked = false,
	hand: SketchHand = "draw",
	whole = false,
): Shown[] =>
	shownOf(
		whole
			? SKETCH_GESTURES.filter(({ does }) => does !== PULLS && does !== TWICE)
			: SKETCH_GESTURES,
		hand,
		hand === "edit"
			? ["ring", "undo", "move", "turn", "scale", "duplicate", "delete", "pencil"]
			: ["ring", "undo", "rub", "edit", "note", "on", "flat", "square", "hidden"],
		ask,
		marked,
	);
