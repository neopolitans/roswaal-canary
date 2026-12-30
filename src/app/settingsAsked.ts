/**
 * Settings asked for by something deep in a window, at a setting: the place
 * editor's Pen panel, for one. The window that has a Settings hears it; a
 * second view has none, and whoever would ask can see that first.
 */

import type { SettingsAt } from "./settingsList.js";

let opens: ((at: SettingsAt) => void) | null = null;
let closes: (() => void) | null = null;

/** The window's own way to open Settings, and to put it away, for as long as it is there. */
export function onSettingsAsked(open: (at: SettingsAt) => void, close: () => void): () => void {
	opens = open;
	closes = close;
	return () => {
		if (opens !== open) return;
		opens = null;
		closes = null;
	};
}
/** Whether this window has a Settings to open. */
export const hasSettings = (): boolean => opens !== null;
export const askSettings = (at: SettingsAt): void => opens?.(at);
/** For a setting that is done in the view itself. */
export const closeSettings = (): void => closes?.();
