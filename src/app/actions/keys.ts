/** Which action a press asks for, and how its key is written. */

import { keyboardHere } from "../keyboardHere.js";
import type { KeyPress } from "../keys.js";
import { padKey, padPlace, whichKey } from "../whichKey.js";
import type { Action, Actions, Held, Key } from "./action.js";
import { askedOf } from "./ask.js";
import { setFor } from "./bound.js";
import { inTab } from "./inTab.js";
import { heldNow } from "./oneAtATime.js";

const HELD: readonly Held[] = ["ctrl", "alt", "shift"];
/** Keys written shorter than `KeyboardEvent.key` has them. */
const SHORT: Readonly<Record<string, string>> = { Del: "Delete", Esc: "Escape", Space: " " };

export interface ReadKey {
	held: readonly Held[];
	/** `KeyboardEvent.key`, a letter small. */
	key: string;
	/** Its place, for a letter with Alt, as a Mac types something else there; and on the number pad. */
	code?: string;
}

/** What a written key is made of, each as it is on a keyboard: "Ctrl", "L". */
export const capsOf = (written: Key | undefined): string[] =>
	written ? written.split(/\+(?=.)/) : [];

const known = new Map<Key, ReadKey>();

/** A key as it is written, taken apart. */
export function readKey(written: Key): ReadKey {
	const had = known.get(written);
	if (had) return had;
	const names = capsOf(written);
	const last = names.pop() ?? "";
	const held = HELD.filter((one) => names.some((name) => name.toLowerCase() === one));
	const place =
		padPlace(last) ?? (held.includes("alt") && /^[A-Z]$/.test(last) ? `Key${last}` : "");
	const read: ReadKey = {
		held,
		key: SHORT[last] ?? (last.length === 1 ? last.toLowerCase() : last),
		...(place ? { code: place } : {}),
	};
	known.set(written, read);
	return read;
}

/** The keys that ask for an action now, on this machine. */
export const keysOf = (action: Action, mac = false): readonly Key[] =>
	setFor(action) ??
	(mac ? action.mac : undefined) ??
	(action.untabbed && !inTab() ? action.untabbed : action.keys);

/** What to press for one that has no key here, where there is a keyboard. */
export const insteadOf = (action: Action, mac = false): string =>
	action.instead && keyboardHere() && keysOf(action, mac).length === 0 ? action.instead : "";

/** Every action there is, by which one's own key is told from another's with more held: `list.ts` says. */
let everything: readonly Action[] = [];
export const knowAll = (all: readonly Action[]): void => {
	everything = all;
};

/** Whether two actions can be asked for in the same place. */
export function meets(a: Action, b: Action): boolean {
	if (a.where === "any" || b.where === "any") return true;
	const there = [b.where, ...(b.also ?? [])];
	return [a.where, ...(a.also ?? [])].some((one) => there.includes(one));
}

/** Whether a press is `written`; `loose` may be held besides. */
function isKey(e: KeyPress, written: Key, loose: readonly Held[]): boolean {
	const { held, key, code } = readKey(written);
	const typed = whichKey(e);
	const sign = signAt(e, typed);
	if (code ? e.code !== code : typed !== key && sign !== key) return false;
	const down = heldNow(e);
	// Some keyboards need Shift to type a sign or a number: there it says nothing more.
	const typing = !code && key.length === 1 && !/\p{L}/u.test(key);
	return HELD.every((one) =>
		held.includes(one)
			? down[one]
			: !down[one] || loose.includes(one) || (one === "shift" && typing),
	);
}

/** [ and ] where a keyboard has something else on their keys, and types them only with AltGr. */
const SIGNS: Readonly<Record<string, string>> = { BracketLeft: "[{", BracketRight: "]}" };
function signAt({ code, shiftKey, altKey }: KeyPress, typed: string): string | undefined {
	const signs = code && !altKey ? SIGNS[code] : undefined;
	return signs && !"[]{}/?".includes(typed) ? signs[shiftKey ? 1 : 0] : undefined;
}

/**
 * The keys of `action` that a press could be. The number pad types numbers, or
 * with Num Lock off the arrows, Home and Delete: where something there is on a
 * key of the pad, all of it is for that, and picks no tool and deletes nothing.
 */
function padAside(e: KeyPress, action: Action, mac: boolean): readonly Key[] {
	const keys = keysOf(action, mac);
	if (!padKey(e.code)) return keys;
	const onPad = (key: Key) => padPlace(capsOf(key).at(-1) ?? "") !== undefined;
	return everything.some((one) => meets(one, action) && keysOf(one, mac).some(onPad))
		? keys.filter(onPad)
		: keys;
}

/** Whether a press is one of the action's keys, just as they are written. */
export const isOwn = (e: KeyPress, action: Action, mac = false): boolean =>
	padAside(e, action, mac).some((key) => isKey(e, key, []));

/** Whether a press asks for `action`. */
export function asks(e: KeyPress, action: Action, mac = false): boolean {
	const asked = askedOf(e);
	if (asked !== undefined) return asked === action.id;
	if (isOwn(e, action, mac)) return true;
	// Those it comes with alone: a key somebody chose is only that.
	const loose = setFor(action) ? undefined : action.loose;
	return (
		loose !== undefined &&
		padAside(e, action, mac).some((key) => isKey(e, key, loose)) &&
		!everything.some((one) => one !== action && meets(one, action) && isOwn(e, one, mac))
	);
}

/** Which of `table` a press asks for, or null. */
export function heard<K extends string>(e: KeyPress, table: Actions<K>, mac = false): K | null {
	const ids = Object.keys(table) as K[];
	if (askedOf(e) === undefined) {
		// The one with just that key, before one that lets more be held with its own.
		const own = ids.find((id) => isOwn(e, table[id], mac));
		if (own) return own;
	}
	return ids.find((id) => asks(e, table[id], mac)) ?? null;
}

/** The key a button or a menu says for an action: none where there is no keyboard. */
export function keyFor(action: Action): Key | undefined {
	if (!keyboardHere()) return undefined;
	const keys = keysOf(action);
	return action.tip && keys.includes(action.tip) ? action.tip : keys[0];
}

/** The keys of several that go together, "[ ]", to be written small beside what they change. */
export const keysFor = (...some: readonly Action[]): string =>
	some.flatMap((action) => keyFor(action) ?? []).join(" ");

/** `words` with a key after them, where there is a keyboard. */
export const withKey = (words: string, key: Key | undefined): string =>
	key && keyboardHere() ? `${words} (${key})` : words;

/** `words` with the action's key after them, as a button's hint has it. */
export const hint = (words: string, action: Action): string => withKey(words, keyFor(action));
