/**
 * Every key and gesture there is while shapes are worked on, in one table:
 * the keys are heard by it (`listen.ts`), and what shows a person the keys
 * reads it. A press that needs another thing beside it (a drag, a pen's
 * button) is here to be shown; `hands.ts` hears those.
 */

import {
	type Act,
	type Ask,
	type Cap,
	commandMod,
	type Mod,
	type Gesture as Shown,
} from "../../../../app/showkeys/gestures.js";
import type { SculptTool } from "./sculpture.js";

export type ShapeKey =
	| "pick"
	| "move"
	| "turn"
	| "size"
	| "pivot"
	| "draw"
	| "rub"
	| "look"
	| "brush"
	| "colour"
	| "loop"
	| "grid"
	| "square"
	| "bare"
	| "narrower"
	| "wider"
	| "thinner"
	| "thicker"
	| "undo"
	| "redo"
	| "duplicate"
	| "delete"
	| "make"
	| "back"
	| "hold";

export interface Gesture<Key extends string = ShapeKey, Tool extends string = SculptTool> {
	/** What is pressed, as it is written on the keys, together. */
	keys: readonly string[];
	/** Each does it by itself: they are not pressed together. */
	each?: boolean;
	/** And what is done with it, where a key alone does nothing. */
	beside?: "drag" | "tap" | "pen button" | "let go" | "scroll";
	/** What it does, in a word or two. */
	does: string;
	/** The one it is of; none, all of them. */
	tool?: Tool;
	/** What the page hears it as, for a key by itself. */
	key?: Key;
	/** Said while nothing is held, where the others' keys are on their buttons. */
	rest?: true;
}

/**
 * The number keys and P are the place's own, for the same tools; and no
 * letter here is one that flies the camera or turns a part there. What has no
 * `key` is another's to hear: the camera's, and the view's as in the place.
 */
export const GESTURES: readonly Gesture[] = [
	{ keys: ["1"], does: "Select", key: "pick" },
	{ keys: ["2"], does: "Move", key: "move" },
	{ keys: ["3"], does: "Rotate", key: "turn" },
	{ keys: ["4"], does: "Scale", key: "size" },
	{ keys: ["P"], does: "Pivot, or the grid another way", key: "pivot" },
	{ keys: ["5"], does: "Draw", key: "draw" },
	{ keys: ["X"], does: "Rub out", key: "rub" },
	{ keys: ["V"], does: "Turn the view with any drag", key: "look" },
	{ keys: ["B"], does: "Brushes", key: "brush" },
	{ keys: ["C"], does: "Colours", key: "colour" },
	{ keys: ["L"], does: "Loop", key: "loop", tool: "draw" },
	{ keys: ["G"], does: "Grid", key: "grid", tool: "draw" },
	{ keys: ["G"], beside: "scroll", does: "Move the grid", tool: "draw" },
	{ keys: ["O"], does: "Look square at the grid", key: "square", tool: "draw" },
	{ keys: ["H"], does: "Hide the tools", key: "bare" },
	{ keys: ["["], does: "Narrower", key: "narrower" },
	{ keys: ["]"], does: "Wider", key: "wider" },
	{ keys: ["{"], does: "Thinner", key: "thinner" },
	{ keys: ["}"], does: "Thicker", key: "thicker" },
	{ keys: ["Ctrl", "Z"], does: "Undo", key: "undo" },
	{ keys: ["Ctrl", "Y"], does: "Redo", key: "redo" },
	{ keys: ["Ctrl", "D"], does: "Duplicate", key: "duplicate" },
	{ keys: ["Del"], does: "Delete", key: "delete" },
	{ keys: ["Enter"], does: "Make", key: "make" },
	{ keys: ["Esc"], does: "Back", key: "back" },
	{ keys: ["Space"], beside: "drag", does: "Turn the view", key: "hold", rest: true },
	{ keys: ["Space", "Shift"], beside: "drag", does: "Move the view" },
	{ keys: ["Shift"], beside: "drag", does: "Move the view", tool: "draw", rest: true },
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
	{ keys: ["Shift"], beside: "tap", does: "Add to what is picked", tool: "edit", rest: true },
	{ keys: ["Shift"], beside: "drag", does: "Draw round several, or snap", tool: "edit" },
	{ keys: ["W", "A", "S", "D"], each: true, does: "Fly" },
	{ keys: ["Q", "E"], each: true, does: "Down and up" },
	{ keys: ["F"], does: "Bring it near" },
	{ keys: ["Home"], does: "Show everything" },
	{ keys: ["/"], does: "Show the shapes alone" },
	{ keys: ["Ctrl", "L"], does: "Object or world axes", tool: "edit" },
];

/** The key that does `key` in `table`, to be written small on its button. */
export const keyOf = <K extends string>(
	table: readonly Pick<Gesture<K>, "keys" | "key">[],
	key: K,
): string => table.find((one) => one.key === key)?.keys.join("+") ?? "";
export const keyFor = (key: ShapeKey): string => keyOf(GESTURES, key);

type Pressed = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"> & {
	code?: string;
};

const NAMES: Record<string, string> = {
	" ": "Space",
	Escape: "Esc",
	Delete: "Del",
	Backspace: "Del",
};

/** Which of them a key pressed is; null for none. */
export const shapeKey = (e: Pressed): ShapeKey | null => pressedIn(GESTURES, e);

/** Which one of `table` a key pressed is. */
export function pressedIn<K extends string>(
	table: readonly Pick<Gesture<K>, "keys" | "key">[],
	e: Pressed,
): K | null {
	if (e.altKey) return null;
	// A number by its place: on some keyboards what is typed there is another sign.
	const digit = !e.shiftKey && /^(?:Digit|Numpad)(\d)$/.exec(e.code ?? "")?.[1];
	const name = digit || (NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key));
	const mod = e.ctrlKey || e.metaKey;
	// Redo by its other keys.
	const again = mod && e.shiftKey && name === "Z" && table.find(({ key }) => key === "redo");
	if (again) return again.key ?? null;
	for (const { keys, key } of table) {
		if (!key) continue;
		if (mod === (keys[0] === "Ctrl") && keys[keys.length - 1] === name) return key;
	}
	return null;
}

const HELD: Record<string, "cmd" | Mod> = { Ctrl: "cmd", Shift: "shift", Alt: "alt" };
/** A key as Show keys writes it (`KeyboardEvent.key`). */
const TYPED: Record<string, string> = { Del: "Delete", Esc: "Escape", Space: " " };
/** What says how the tool in hand is used, before what is there with every one. */
const FIRST: Record<SculptTool, readonly ShapeKey[]> = {
	draw: ["undo", "brush", "loop", "move"],
	edit: ["pick", "move", "turn", "size", "delete", "undo", "draw"],
	rub: ["undo", "draw"],
};

/**
 * The table as Show keys reads it, with `tool` in hand: what is dragged and
 * tapped first, then the tool's own keys, and the rest once something is held.
 * `marked`: the keys are on their buttons, and only what has none is said first.
 */
export const shapeGestures = (tool: SculptTool, ask: Ask, marked = false): Shown[] =>
	shownOf(GESTURES, tool, FIRST[tool], ask, marked);

/** A mode's `table` as Show keys reads it; `first`: its keys that say how `tool` is used. */
export function shownOf<K extends string, T extends string>(
	table: readonly Gesture<K, T>[],
	tool: T,
	first: readonly K[],
	ask: Ask,
	marked = false,
): Shown[] {
	const drag: Record<NonNullable<Gesture["beside"]>, Act | null> = {
		drag: ask.hand === "touch" ? null : "drag",
		tap: "click",
		scroll: ask.hand === "touch" ? null : "scroll",
		"let go": ask.hand === "touch" ? null : "letGo",
		"pen button": ask.hand === "touch" ? null : "rightDrag",
	};
	const out: Shown[] = [];
	for (const { keys, each, beside, does, tool: of, key, rest } of table) {
		if (of && of !== tool) continue;
		const mods: Mod[] = [];
		const caps: Cap[] = [];
		for (const name of keys) {
			const held = each ? undefined : HELD[name];
			if (held) mods.push(held === "cmd" ? commandMod(ask.mac) : held);
			else if (/^\d$/.test(name)) caps.push({ key: name, code: `Digit${name}` });
			else if (each) caps.push({ key: name, code: `Key${name}` });
			else caps.push({ key: TYPED[name] ?? name });
		}
		if (beside) {
			const act = drag[beside];
			if (!act) continue;
			caps.push({ act });
		}
		const own = key !== undefined && first.includes(key);
		// What needs a letter held as well is no first thing to know.
		const known = beside && beside !== "scroll";
		const loud = marked ? rest : known || own;
		out.push({ mods, caps, say: does, ...(loud ? {} : { quiet: true }) });
	}
	const rank = (g: Shown) => (g.quiet ? 2 : g.mods.length > 0 ? 1 : 0);
	return out.sort((a, b) => rank(a) - rank(b));
}
