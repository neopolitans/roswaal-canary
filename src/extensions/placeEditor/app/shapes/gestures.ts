/**
 * Every key and gesture there is while shapes are worked on, in one table:
 * the keys are heard by it (`listen.ts`), and what shows a person the keys
 * reads it. A press that needs another thing beside it (a drag, a pen's
 * button) is here to be shown; `hands.ts` hears those.
 */

import type { Action } from "../../../../app/actions/action.js";
import { viewWay } from "../../../../app/actions/bound.js";
import { capsOf, heard, keysOf } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { HOLD, VIEW } from "../../../../app/actions/place.js";
import { SCULPT, type SculptAction } from "../../../../app/actions/sculpt.js";
import { keyboardHere } from "../../../../app/keyboardHere.js";
import type { KeyPress } from "../../../../app/keys.js";
import {
	type Act,
	type Ask,
	type Cap,
	commandMod,
	type Mod,
	type Gesture as Shown,
} from "../../../../app/showkeys/gestures.js";
import { padPlace } from "../../../../app/whichKey.js";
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
	| "ring"
	| "width"
	| "thick"
	| "brush"
	| "colour"
	| "loop"
	| "grid"
	| "nextPlane"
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
	beside?: "drag" | "middle drag" | "tap" | "pen button" | "pen tap" | "let go" | "scroll";
	/** What it does, in a word or two. */
	does: string;
	/** The one it is of; none, all of them. */
	tool?: Tool;
	/** What it is done with, where the others do another thing by it. */
	hand?: "pen";
	/** What the page hears it as, for a key by itself. */
	key?: Key;
	/** Said while nothing is held, where the others' keys are on their buttons. */
	rest?: true;
}

/** An action of the list as a gesture, with the key it is on now. */
export const own = <K extends string, T extends string>(
	action: Action,
	key: K,
	more: { tool?: T } = {},
): Gesture<K, T> => ({
	get keys() {
		return capsOf(keysOf(action)[0]);
	},
	does: action.say ?? action.name,
	key,
	...more,
});

/** The way to every tool there is, which nobody finds by looking: said before all else. */
export const EVERY_TOOL = (action: Action): Gesture<"ring", never>[] => [
	{
		...own<"ring", never>(action, "ring"),
		get keys() {
			return capsOf(keysOf(action)[0]);
		},
		rest: true,
	},
	{ keys: [], beside: "pen tap", does: "Every Tool", rest: true },
	{
		get keys() {
			return capsOf(keysOf(PLACE_MORE.hand)[0]);
		},
		does: PLACE_MORE.hand.name,
		rest: true,
	},
];

/**
 * The number keys and P are the place's own, for the same tools; and no
 * letter here is one that flies the camera or turns a part there. What has no
 * `key` is another's to hear: the camera's, and the view's as in the place.
 */
export const GESTURES: readonly Gesture[] = [
	...EVERY_TOOL(SCULPT.ring),
	{ keys: ["Space"], beside: "drag", does: "Turn the view", key: "hold", rest: true },
	own(SCULPT.pick, "pick"),
	own(SCULPT.move, "move"),
	own(SCULPT.turn, "turn"),
	own(SCULPT.size, "size"),
	own(SCULPT.pivot, "pivot"),
	own(SCULPT.draw, "draw"),
	own(SCULPT.rub, "rub"),
	own(SCULPT.look, "look"),
	own(SCULPT.width, "width", { tool: "draw" }),
	own(SCULPT.thick, "thick", { tool: "draw" }),
	own(SCULPT.brush, "brush"),
	own(SCULPT.colour, "colour"),
	own(SCULPT.loop, "loop", { tool: "draw" }),
	own(SCULPT.grid, "grid", { tool: "draw" }),
	{
		get keys() {
			return capsOf(keysOf(SCULPT.grid)[0]);
		},
		beside: "scroll",
		tool: "draw",
		does: "Move the grid",
	},
	own(SCULPT.square, "square", { tool: "draw" }),
	own(SCULPT.bare, "bare"),
	own(SCULPT.narrower, "narrower"),
	own(SCULPT.wider, "wider"),
	own(SCULPT.thinner, "thinner"),
	own(SCULPT.thicker, "thicker"),
	own(SCULPT.undo, "undo"),
	own(SCULPT.redo, "redo"),
	own(SCULPT.duplicate, "duplicate"),
	own(SCULPT.delete, "delete"),
	own(SCULPT.make, "make"),
	own(SCULPT.back, "back"),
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
	{ keys: [], beside: "tap", does: "Set points", tool: "draw", rest: true },
	{ keys: ["Twice"], beside: "tap", does: "A point more, or one less", tool: "edit", rest: true },
	{ keys: [], beside: "drag", does: "Draw it anew, on the line", tool: "edit", rest: true },
	{ keys: ["Hold still"], beside: "drag", does: "Pull it", tool: "edit", rest: true },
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
			return capsOf(
				keysOf(VIEW.focus)
					.filter((key) => !padPlace(key))
					.at(-1),
			);
		},
		does: "Bring it near",
	},
	{
		get keys() {
			return capsOf(keysOf(VIEW.fit)[0]);
		},
		does: "Show everything",
	},
	{
		get keys() {
			return capsOf(keysOf(VIEW.isolate)[0]);
		},
		does: "Show the shapes alone",
	},
	{
		get keys() {
			return capsOf(keysOf(VIEW.space).at(-1));
		},
		tool: "edit",
		does: "Object or world axes",
	},
];

/** The key that does `key` in `table`, to be written small on its button: none where there is no keyboard. */
export const keyOf = <K extends string>(
	table: readonly Pick<Gesture<K>, "keys" | "key">[],
	key: K,
): string => (keyboardHere() && table.find((one) => one.key === key)?.keys.join("+")) || "";
export const keyFor = (key: ShapeKey): string => keyOf(GESTURES, key);

/** Which of them a key pressed is; null for none. */
export const shapeKey = (e: KeyPress): SculptAction | null => heard(e, SCULPT);

const HELD: Record<string, "cmd" | Mod> = { Ctrl: "cmd", Shift: "shift", Alt: "alt" };
/** A key as Show keys writes it (`KeyboardEvent.key`). */
const TYPED: Record<string, string> = { Del: "Delete", Esc: "Escape", Space: " " };
/** What says how the tool in hand is used, before what is there with every one. */
const FIRST: Record<SculptTool, readonly ShapeKey[]> = {
	draw: ["ring", "undo", "brush", "loop", "move"],
	edit: ["ring", "pick", "move", "turn", "size", "delete", "undo", "draw"],
	rub: ["ring", "undo", "draw"],
};

/**
 * The table as Show keys reads it, with `tool` in hand: what is dragged and
 * tapped first, then the tool's own keys, and the rest once something is held.
 * `marked`: the keys are on their buttons, and only what has none is said first.
 */
export const shapeGestures = (
	tool: SculptTool,
	ask: Ask,
	marked = false,
	/** How many points of a line have been tapped: what the next press does to it is all there is to know. */
	points = 0,
	/** Taps are dabs of the brush in hand, and no points of a line. */
	dabs = false,
	/** A sketched line is lit, which a tap follows. */
	follows = false,
): Shown[] =>
	points > 0
		? shownOf(dabs ? DABBED : TAPPED.filter(({ from }) => points >= from), tool, [], ask, true)
		: shownOf(follows ? FOLLOWED : dabs ? WITH_DABS : GESTURES, tool, FIRST[tool], ask, marked);

const FOLLOWED: readonly Gesture[] = GESTURES.flatMap((one): Gesture[] =>
	one.does === "Set points"
		? [
				{ ...one, does: "Follow the sketched line" },
				{ keys: ["Shift"], beside: "tap", does: "And all drawn with it", tool: "draw" },
			]
		: [one],
);
const WITH_DABS: readonly Gesture[] = GESTURES.map((one) =>
	one.does === "Set points" ? { ...one, does: "Put a dab" } : one,
);
const DABBED: readonly Gesture<never>[] = [
	{ keys: [], beside: "tap", does: "Another dab", rest: true },
	{
		get keys() {
			return capsOf(keysOf(SCULPT.make)[0]);
		},
		does: "End",
		rest: true,
	},
	{ keys: [], beside: "drag", does: "Draw a line of it", rest: true },
	{
		get keys() {
			return capsOf(keysOf(SCULPT.undo)[0]);
		},
		does: "A dab back",
		rest: true,
	},
];
const TAPPED: readonly (Gesture<never> & { from: number })[] = [
	{ keys: [], beside: "tap", does: "The next point", rest: true, from: 1 },
	{
		get keys() {
			return capsOf(keysOf(SCULPT.make)[0]);
		},
		does: "End",
		rest: true,
		from: 2,
	},
	{ keys: ["Twice"], beside: "tap", does: "The last point", rest: true, from: 1 },
	{ keys: [], beside: "drag", does: "Draw the next stretch", rest: true, from: 2 },
	{ keys: [], beside: "tap", does: "Close it, on the first", rest: true, from: 3 },
	{
		get keys() {
			return capsOf(keysOf(SCULPT.undo)[0]);
		},
		does: "A point back",
		rest: true,
		from: 1,
	},
];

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
		// With keys that match another program's, it may turn the view.
		"middle drag": ask.hand === "mouse" && viewWay() === "own" ? "middleDrag" : null,
		tap: "click",
		scroll: ask.hand === "touch" ? null : "scroll",
		"let go": ask.hand === "touch" ? null : "letGo",
		"pen button": ask.hand === "touch" ? null : "rightDrag",
		"pen tap": ask.hand === "touch" ? null : "rightClick",
	};
	const out: Shown[] = [];
	for (const { keys, each, beside, does, tool: of, hand, key, rest } of table) {
		if ((of && of !== tool) || (hand && hand !== ask.hand)) continue;
		// An action with no key now, and nothing it is done with.
		if (keys.length === 0 && !beside) continue;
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
