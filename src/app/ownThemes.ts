/**
 * The themes somebody made, kept in this browser beside the preferences: in
 * local storage, so that the page can be painted with one before its first
 * frame, and under a key of their own, as an older Roswaal at the same address
 * writes the preferences back without what it does not know.
 */

import { cleanOwn, type OwnTheme, THEMES_MOST } from "../core/ownTheme.js";

export const OWN_THEMES_KEY = "roswaal.themes";

let held: { text: string | null; themes: OwnTheme[] } | null = null;

/** Every one, the last changed first. What does not read is left out, and stays where it is. */
export function ownThemes(): OwnTheme[] {
	let text: string | null = null;
	try {
		text = localStorage.getItem(OWN_THEMES_KEY);
	} catch {
		// Storage that refuses holds none.
	}
	if (held?.text === text) return held.themes;
	let themes: OwnTheme[] = [];
	try {
		const parsed: unknown = JSON.parse(text ?? "[]");
		if (Array.isArray(parsed))
			themes = parsed.flatMap((one) => cleanOwn(one) ?? []).slice(0, THEMES_MOST);
	} catch {
		// Not one of ours, or cut short: none, rather than a page that will not open.
	}
	held = { text, themes };
	return themes;
}

/** Keeps them. False where the browser would not, so that nobody is told it did. */
function keep(themes: readonly OwnTheme[]): boolean {
	try {
		localStorage.setItem(OWN_THEMES_KEY, JSON.stringify(themes));
	} catch {
		return false;
	}
	for (const listener of changed) listener();
	return true;
}

/** Keeps one, in the place it has or first. */
export function keepTheme(own: OwnTheme): boolean {
	const all = ownThemes();
	const there = all.some((one) => one.id === own.id);
	if (!there && all.length >= THEMES_MOST) return false;
	return keep(there ? all.map((one) => (one.id === own.id ? own : one)) : [own, ...all]);
}

export const dropTheme = (id: string): boolean => keep(ownThemes().filter((one) => one.id !== id));

export const newThemeId = (): string =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const changed = new Set<() => void>();
/** Heard after this window changes them. */
export function onOwnThemes(listener: () => void): () => void {
	changed.add(listener);
	return () => {
		changed.delete(listener);
	};
}
