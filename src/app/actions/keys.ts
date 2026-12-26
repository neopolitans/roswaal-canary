/** Which action a press asks for, and how its key is written. */

import { keyboardHere } from "../keyboardHere.js";
import type { KeyPress } from "../keys.js";
import { whichKey } from "../whichKey.js";
import type { Action, Actions, Held, Key } from "./action.js";
import { askedOf } from "./ask.js";

const HELD: readonly Held[] = ["ctrl", "alt", "shift"];
/** Keys written shorter than `KeyboardEvent.key` has them. */
const SHORT: Readonly<Record<string, string>> = { Del: "Delete", Esc: "Escape", Space: " " };

export interface ReadKey {
	held: readonly Held[];
	/** `KeyboardEvent.key`, a letter small. */
	key: string;
	/** Its place, for a letter with Alt: a Mac types something else there. */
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
	const read: ReadKey = {
		held,
		key: SHORT[last] ?? (last.length === 1 ? last.toLowerCase() : last),
		...(held.includes("alt") && /^[A-Z]$/.test(last) ? { code: `Key${last}` } : {}),
	};
	known.set(written, read);
	return read;
}

/** The keys that ask for an action on this machine. */
export const keysOf = (action: Action, mac = false): readonly Key[] =>
	(mac ? action.mac : undefined) ?? action.keys;

/** Whether a press is `written`; `loose` may be held besides. */
function isKey(e: KeyPress, written: Key, loose: readonly Held[]): boolean {
	const { held, key, code } = readKey(written);
	const typed = whichKey(e);
	if (code ? e.code !== code : typed !== key) return false;
	const down = { ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey };
	// Some keyboards need Shift to type a sign or a number: there it says nothing more.
	const typing = !code && typed.length === 1 && !/\p{L}/u.test(typed);
	return HELD.every((one) =>
		held.includes(one)
			? down[one]
			: !down[one] || loose.includes(one) || (one === "shift" && typing),
	);
}

/** Whether a press asks for `action`. */
export function asks(e: KeyPress, action: Action, mac = false): boolean {
	const asked = askedOf(e);
	if (asked !== undefined) return asked === action.id;
	return keysOf(action, mac).some((key) => isKey(e, key, action.loose ?? []));
}

/** Which of `table` a press asks for, or null. */
export function heard<K extends string>(e: KeyPress, table: Actions<K>, mac = false): K | null {
	const ids = Object.keys(table) as K[];
	if (askedOf(e) === undefined) {
		// The one with just that key, before one that lets more be held with its own.
		const own = ids.find((id) => keysOf(table[id], mac).some((key) => isKey(e, key, [])));
		if (own) return own;
	}
	return ids.find((id) => asks(e, table[id], mac)) ?? null;
}

/** The key a button or a menu says for an action: none where there is no keyboard. */
export const keyFor = (action: Action): Key | undefined =>
	keyboardHere() ? (action.tip ?? action.keys[0]) : undefined;

/** `words` with a key after them, where there is a keyboard. */
export const withKey = (words: string, key: Key | undefined): string =>
	key && keyboardHere() ? `${words} (${key})` : words;

/** `words` with the action's key after them, as a button's hint has it. */
export const hint = (words: string, action: Action): string => withKey(words, keyFor(action));
