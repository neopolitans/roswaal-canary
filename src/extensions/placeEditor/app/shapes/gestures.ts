/**
 * Every key and gesture there is while shapes are worked on, in one table:
 * the keys are heard by it (`listen.ts`), and what shows a person the keys
 * reads it. A press that needs another thing beside it (a drag, a pen's
 * button) is here to be shown; `hands.ts` hears those.
 */

import type { SculptTool } from "./sculpture.js";

export type ShapeKey =
	| "draw"
	| "move"
	| "turn"
	| "size"
	| "loop"
	| "rub"
	| "brush"
	| "colour"
	| "bare"
	| "narrower"
	| "wider"
	| "undo"
	| "redo"
	| "duplicate"
	| "delete"
	| "make"
	| "back"
	| "hold";

export interface Gesture {
	/** What is pressed, as it is written on the keys, together. */
	keys: readonly string[];
	/** And what is done with it, where a key alone does nothing. */
	beside?: "drag" | "tap" | "pen button";
	/** What it does, in a word or two. */
	does: string;
	/** The one it is of; none, all of them. */
	tool?: SculptTool;
	/** What the page hears it as, for a key by itself. */
	key?: ShapeKey;
}

export const GESTURES: readonly Gesture[] = [
	{ keys: ["1"], does: "Draw", key: "draw" },
	{ keys: ["2"], does: "Move", key: "move" },
	{ keys: ["3"], does: "Rotate", key: "turn" },
	{ keys: ["4"], does: "Scale", key: "size" },
	{ keys: ["L"], does: "Loop", key: "loop", tool: "draw" },
	{ keys: ["R"], does: "Rub out", key: "rub" },
	{ keys: ["B"], does: "Brushes", key: "brush" },
	{ keys: ["C"], does: "Colours", key: "colour" },
	{ keys: ["H"], does: "Hide the tools", key: "bare" },
	{ keys: ["["], does: "Narrower", key: "narrower" },
	{ keys: ["]"], does: "Wider", key: "wider" },
	{ keys: ["Ctrl", "Z"], does: "Undo", key: "undo" },
	{ keys: ["Ctrl", "Y"], does: "Redo", key: "redo" },
	{ keys: ["Ctrl", "D"], does: "Duplicate", key: "duplicate" },
	{ keys: ["Del"], does: "Delete", key: "delete" },
	{ keys: ["Enter"], does: "Make", key: "make" },
	{ keys: ["Esc"], does: "Back", key: "back" },
	{ keys: ["Space"], beside: "drag", does: "Turn the view", key: "hold" },
	{ keys: ["Space", "Shift"], beside: "drag", does: "Move the view" },
	{ keys: ["Shift"], beside: "drag", does: "Move the view", tool: "draw" },
	{ keys: ["Ctrl"], beside: "drag", does: "Zoom" },
	{ keys: [], beside: "pen button", does: "Turn the view" },
	{ keys: ["Shift"], beside: "pen button", does: "Move the view" },
	{ keys: ["Ctrl"], beside: "pen button", does: "Zoom" },
	{ keys: ["Shift"], beside: "tap", does: "Add to what is picked", tool: "edit" },
	{
		keys: ["Shift"],
		beside: "drag",
		does: "Draw round several, or snap the other way",
		tool: "edit",
	},
	{ keys: ["Alt"], beside: "drag", does: "Draw round several", tool: "edit" },
];

type Pressed = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

const NAMES: Record<string, string> = {
	" ": "Space",
	Escape: "Esc",
	Delete: "Del",
	Backspace: "Del",
};

/** Which of them a key pressed is; null for none. */
export function shapeKey(e: Pressed): ShapeKey | null {
	if (e.altKey) return null;
	const name = NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
	const mod = e.ctrlKey || e.metaKey;
	// Redo by its other keys.
	if (mod && e.shiftKey && name === "Z") return "redo";
	for (const { keys, key } of GESTURES) {
		if (!key) continue;
		if (mod === (keys[0] === "Ctrl") && keys[keys.length - 1] === name) return key;
	}
	return null;
}
