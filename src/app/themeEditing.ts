/**
 * Which theme is being edited, and what puts everything back.
 *
 * What is changed is kept as it is changed, so that it is on all the pages and
 * survives a reload. Beside it stands how things were: the theme before, or
 * that there was none, and what was worn. Cancel goes back to that, after a
 * reload in the middle too. The window that is editing opens its editor again
 * then; another does not, and Edit there goes on from the same beginning.
 */

import { useSyncExternalStore } from "react";

import { cleanOwn, type OwnTheme, ownKey } from "../core/ownTheme.js";
import { dropTheme, keepTheme, ownThemes } from "./ownThemes.js";
import { readPreferences, tellPreferences, writePreferences } from "./preferences.js";

/** What is being edited, and what was before: kept for every window. */
export const EDITING_KEY = "roswaal.themeEditing";
/** This window has the editor open: kept for its reload. */
const HERE_KEY = "roswaal.themeEditor.here";

export interface ThemeEditing {
	id: string;
	/** As it was, or null for one made as this began. */
	before: OwnTheme | null;
	/** The theme worn then. */
	worn: string | null;
}

export function readEditing(): ThemeEditing | null {
	try {
		const kept = JSON.parse(localStorage.getItem(EDITING_KEY) ?? "null") as Partial<ThemeEditing>;
		if (!kept || typeof kept.id !== "string") return null;
		const worn = typeof kept.worn === "string" ? kept.worn : null;
		return { id: kept.id, before: kept.before ? cleanOwn(kept.before) : null, worn };
	} catch {
		return null;
	}
}

function write(editing: ThemeEditing | null): void {
	try {
		if (editing) {
			localStorage.setItem(EDITING_KEY, JSON.stringify(editing));
			sessionStorage.setItem(HERE_KEY, "1");
		} else {
			localStorage.removeItem(EDITING_KEY);
			sessionStorage.removeItem(HERE_KEY);
		}
	} catch {
		// Without storage a reload ends it, and the theme stays as it is then.
	}
}

function here(): boolean {
	try {
		return sessionStorage.getItem(HERE_KEY) !== null;
	} catch {
		return false;
	}
}

/** Wears a theme on every page of every window, as Settings does. */
export function wearEverywhere(theme: string | null): void {
	writePreferences({ ...readPreferences(), theme });
	tellPreferences();
}

let now: ThemeEditing | null | undefined;
const listeners = new Set<() => void>();
const set = (next: ThemeEditing | null) => {
	now = next;
	write(next);
	for (const listener of listeners) listener();
};
/** What this window is editing: at its start, what it was editing before a reload. */
function current(): ThemeEditing | null {
	if (now === undefined) {
		const kept = here() ? readEditing() : null;
		now = kept && ownThemes().some((one) => one.id === kept.id) ? kept : null;
	}
	return now;
}

export const useThemeEditing = (): ThemeEditing | null =>
	useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		current,
		() => null,
	);

/**
 * Opens the editor on a theme: `made` for one just copied, which Cancel then
 * takes away again. False where the browser would not keep it.
 */
export function editTheme(own: OwnTheme, made: boolean): boolean {
	const { theme: worn } = readPreferences();
	// Begun before, here or in another window, and not ended: from the same beginning.
	const begun = readEditing();
	const editing =
		begun?.id === own.id && !made ? begun : { id: own.id, before: made ? null : own, worn };
	if (made && !keepTheme(own)) return false;
	set(editing);
	wearEverywhere(ownKey(own.id));
	return true;
}

/** Everything as it was before the editor opened. */
export function cancelEditing(): void {
	const editing = current();
	if (!editing) return;
	if (editing.before) keepTheme(editing.before);
	else dropTheme(editing.id);
	set(null);
	wearEverywhere(editing.worn);
}

/** Keeps the theme as it is now. */
export function endEditing(): void {
	set(null);
	tellPreferences();
}
