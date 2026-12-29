/**
 * Settings asked for by something deep in a window, at a setting: the place
 * editor's Pen panel, for one. The window that has a Settings hears it; a
 * second view has none, and whoever would ask can see that first.
 */

import type { SettingsAt } from "./settingsList.js";

let opens: ((at: SettingsAt) => void) | null = null;

/** The window's own way to open Settings, for as long as it is there. */
export function onSettingsAsked(open: (at: SettingsAt) => void): () => void {
	opens = open;
	return () => {
		if (opens === open) opens = null;
	};
}
/** Whether this window has a Settings to open. */
export const hasSettings = (): boolean => opens !== null;
export const askSettings = (at: SettingsAt): void => opens?.(at);
