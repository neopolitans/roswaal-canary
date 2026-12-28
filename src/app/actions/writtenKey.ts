/** A press, written as a key is kept; and those a page never has. */

import { padKey, type WhichKey, whichKey } from "../whichKey.js";
import type { Key } from "./action.js";
import { inTab } from "./inTab.js";

const SHORT: Readonly<Record<string, string>> = { Delete: "Del", Escape: "Esc", " ": "Space" };
const NOT_ALONE =
	/^(?:Shift|Control|Alt|Meta|AltGraph|CapsLock|NumLock|Fn|OS|Dead|Process|Unidentified)$/;

/** The press as it is kept, or null for one that is no key yet: Shift, on its way to another. */
export function writtenKey(
	e: WhichKey & { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
): Key | null {
	if (NOT_ALONE.test(e.key)) return null;
	// With Alt a Mac types something else there: the letter in that place.
	const place = e.altKey ? /^Key([A-Z])$/.exec(e.code ?? "")?.[1] : undefined;
	const typed = place ?? padKey(e.code) ?? whichKey(e);
	const key = SHORT[typed] ?? (typed.length === 1 ? typed.toUpperCase() : typed);
	// Shift is part of typing a sign or a number, and says nothing more there.
	const shift = e.shiftKey && (key.length > 1 || /\p{L}/u.test(key));
	return [
		...(e.ctrlKey || e.metaKey ? ["Ctrl"] : []),
		...(e.altKey ? ["Alt"] : []),
		...(shift ? ["Shift"] : []),
		key,
	].join("+");
}

const KEPT: Readonly<Record<string, string>> = {
	"Ctrl+W": "closes the tab",
	"Ctrl+T": "opens a tab",
	"Ctrl+N": "opens a window",
	"Ctrl+Shift+N": "opens a private window",
	"Ctrl+Shift+T": "opens the last tab again",
	"Ctrl+Shift+W": "closes the window",
	"Ctrl+Tab": "changes tab",
	"Ctrl+Shift+Tab": "changes tab",
	"Alt+F4": "closes the window",
	F5: "reads the page again",
	"Ctrl+R": "reads the page again",
	F11: "fills the screen",
	F12: "opens the browser’s tools",
};
const KEPT_MAC: Readonly<Record<string, string>> = {
	"Ctrl+Q": "quits the browser",
	"Ctrl+H": "hides the browser",
	"Ctrl+M": "puts the window away",
	"Ctrl+Space": "opens the Mac’s own search",
};

/** What the browser or the system does with a key it keeps for itself, or null for one it does not. */
export function keptByBrowser(key: Key, mac: boolean): string | null {
	if (/^Ctrl\+(?:Num )?[1-9]$/.test(key)) return inTab() ? "changes tab" : null;
	return KEPT[key] ?? (mac ? (KEPT_MAC[key] ?? null) : null);
}
