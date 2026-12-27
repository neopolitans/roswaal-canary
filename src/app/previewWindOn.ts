/**
 * Whether the 3D view moves what Workspace.GlobalWind moves (Settings ›
 * Place Editor › Graphics › Preview GlobalWind): off by default, as Studio's editor holds
 * Terrain's Clouds and grass still.
 *
 * Kept here and told by the app as the setting changes, as `captureOn` is,
 * so the 3D view follows it at once rather than at the place's next lighting.
 */

import { useSyncExternalStore } from "react";

import { readPreferences } from "./preferences.js";

/** Undefined until first asked for or told: read from the stored preferences then. */
let on: boolean | undefined;
const listeners = new Set<() => void>();

function current(): boolean {
	on ??= readPreferences().previewGlobalWind;
	return on;
}

/** The setting as the app now has it. */
export function setPreviewGlobalWindOn(next: boolean): void {
	if (current() === next) return;
	on = next;
	for (const listener of listeners) listener();
}

export function usePreviewGlobalWind(): boolean {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		current,
		current,
	);
}
