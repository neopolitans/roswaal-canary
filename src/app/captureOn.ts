/**
 * Whether the 3D view's bar has its Capture button (Settings › Workspace ›
 * Capture): on by default in canary builds, and off in every other, where
 * the setting is not offered.
 *
 * Kept here and told by the app as the setting changes, as
 * `roswaalObjectsOn` is, so the bar asks without the setting being passed
 * down to it.
 */

import { useSyncExternalStore } from "react";

import { readPreferences } from "./preferences.js";

/** Undefined until first asked for or told: read from the stored preferences then. */
let on: boolean | undefined;
const listeners = new Set<() => void>();

function current(): boolean {
	on ??= readPreferences().capture;
	return on;
}

/** The setting as the app now has it. */
export function setCaptureOn(next: boolean): void {
	if (current() === next) return;
	on = next;
	for (const listener of listeners) listener();
}

export function useCaptureOn(): boolean {
	return useSyncExternalStore((listener) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	}, current);
}
