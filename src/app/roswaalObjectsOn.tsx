/**
 * Whether Roswaal's own objects are shown as what they are (Settings ›
 * Workspace › Roswaal objects): on by default in canary builds, and off in
 * every other, where the setting is not offered. Off shows such a Folder as
 * the Folder it is.
 *
 * Kept here and told by the app as the setting changes, so the DataModel
 * tree and each Properties panel, a pinned window's too, ask without every
 * caller passing it down, and all follow the setting at once.
 */

import { useSyncExternalStore } from "react";

import { Logo, logoWidth } from "./logo.jsx";
import { readPreferences } from "./preferences.js";

/** Undefined until first asked for or told: read from the stored preferences then. */
let on: boolean | undefined;
const listeners = new Set<() => void>();

function current(): boolean {
	on ??= readPreferences().roswaalObjects;
	return on;
}

/** The setting as the app now has it. */
export function setRoswaalObjectsOn(next: boolean): void {
	if (current() === next) return;
	on = next;
	for (const listener of listeners) listener();
}

export function useRoswaalObjects(): boolean {
	return useSyncExternalStore((listener) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	}, current);
}

/**
 * Roswaal's mark as a class icon, for a Roswaal object: in a square of
 * `size`, as every class icon is, so a row's name starts where the others'
 * do. The mark is wide, so it is as wide as the square and sits in its middle.
 */
export function RoswaalIcon({ size = 15 }: { size?: number }) {
	let height = size;
	while (height > 1 && logoWidth(height) > size) height--;
	return (
		<span className="kind roswaal-object-icon" style={{ width: size, height: size }}>
			<Logo height={height} />
		</span>
	);
}
