/**
 * Whether there is a keyboard to press: keys are shown, and can be changed,
 * only where there is one (the author, 26 Dec 2026). A computer has one. A
 * phone or a tablet has none until one is pressed, as no browser says; from
 * then on keys are shown there as well, until the page is opened again.
 */

import { useSyncExternalStore } from "react";
import { isTextEntry } from "./keys.js";
import { touchScreenNow } from "./menuRow.js";

/** What a press says of itself; a keyboard on the screen says little of it, or nothing true. */
export type PressMade = Pick<KeyboardEvent, "key" | "code"> & {
	isTrusted?: boolean;
	isComposing?: boolean;
	keyCode?: number;
};

/** Keys no keyboard on a screen sends, whatever is typed in. */
const REAL =
	/^(?:(?:Shift|Control|Alt|Meta)(?:Left|Right)|Arrow(?:Up|Down|Left|Right)|Escape|F\d{1,2}|Home|End|PageUp|PageDown|Insert)$/;
/** Keys one does send, some with a true place: theirs only with nothing being typed. */
const TYPES = /^(?:Key[A-Z]|Digit\d|Numpad\w+|Space|Slash|Bracket(?:Left|Right)|Comma|Period)$/;

/**
 * Whether a press was made on a real keyboard. A keyboard on the screen sends
 * 229, "Unidentified" or no place for most of what it types (Android), or
 * letters with one and only while a field is typed in (iPadOS).
 */
export function pressedReal(e: PressMade, typing: boolean): boolean {
	if (e.isTrusted === false || e.isComposing || e.keyCode === 229) return false;
	if (!e.code || e.key === "Unidentified" || e.key === "Process") return false;
	return REAL.test(e.code) || (!typing && TYPES.test(e.code));
}

let pressed = false;
let listening = false;
const heard = new Set<() => void>();

/** Whether keys are shown now. */
export const keyboardHere = (): boolean => pressed || !touchScreenNow();

/** Words about a key, where there is one to press: "" where there is not. */
export const ifKeyed = (words: string): string => (keyboardHere() ? words : "");

/**
 * `{{, or hold Ctrl,}}` in a setting's words, as the docs write them
 * (`KEYED`, core/docs/markup.ts): said where there is a key to press.
 */
export const wordsHere = (words: string): string =>
	words.replace(/\{\{([\s\S]*?)\}\}/g, (_, said: string) => ifKeyed(said)).trim();

function show(): void {
	document.documentElement.dataset.keyboard = keyboardHere() ? "here" : "none";
	for (const one of heard) one();
}

/** Hears the first press of a real keyboard, and says so to whoever shows a key. */
export function watchKeyboard(): void {
	if (listening) return;
	listening = true;
	const first = (e: KeyboardEvent) => {
		if (!pressedReal(e, isTextEntry(e.target))) return;
		window.removeEventListener("keydown", first, true);
		pressed = true;
		show();
	};
	window.addEventListener("keydown", first, true);
	// A tablet's own mouse, or a keyboard folded behind it, changes what the main pointer is.
	matchMedia("(pointer: coarse)").addEventListener("change", show);
	show();
}

/** Hears it change, until the returned function: for what is not drawn by React. */
export function onKeyboardHere(on: () => void): () => void {
	heard.add(on);
	return () => {
		heard.delete(on);
	};
}
/** Whether there is a keyboard, drawn again as one is first pressed. */
export const useKeyboardHere = (): boolean =>
	useSyncExternalStore(onKeyboardHere, keyboardHere, () => true);
