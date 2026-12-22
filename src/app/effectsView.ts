/**
 * How the 3D view draws, as far as Roswaal's own effects ask: its renderer,
 * its Quality level and the Rendering panel's switches
 * (`roswaalDrawn.ts`'s EffectsView). Null with no 3D view drawing.
 *
 * Told by the Place Editor's 3D view as they change, and asked by
 * Properties, which says why an effect is not drawn: kept here, as
 * `captureOn` is, so the app reads it without knowing the extension.
 */

import { useSyncExternalStore } from "react";

import type { EffectsView } from "../core/rbx/roswaalDrawn.js";

let view: EffectsView | null = null;
/** The view that last told it: only that one clears it. */
let teller: object | null = null;
const listeners = new Set<() => void>();

function same(a: EffectsView | null, b: EffectsView | null): boolean {
	if (a === null || b === null) return a === b;
	return (
		a.backend === b.backend &&
		a.level === b.level &&
		a.auto === b.auto &&
		a.skyReflections === b.skyReflections &&
		a.postEffects === b.postEffects &&
		a.clouds === b.clouds &&
		a.cloudLayers === b.cloudLayers &&
		a.mist === b.mist &&
		a.fromLevel.SSREffect === b.fromLevel.SSREffect &&
		a.fromLevel.SketchbookEffect === b.fromLevel.SketchbookEffect &&
		a.fromLevel.PainterlyEffect === b.fromLevel.PainterlyEffect &&
		a.fromLevel.CloudEffect === b.fromLevel.CloudEffect &&
		a.fromLevel.LensEffect === b.fromLevel.LensEffect &&
		a.fromLevel.WeatherEffect === b.fromLevel.WeatherEffect &&
		a.fromLevel.WaterEffect === b.fromLevel.WaterEffect
	);
}

/**
 * The view `from` draws with now, or null as it closes. A null from any
 * other than the last to tell leaves the view as that one told it.
 */
export function setEffectsView(from: object, next: EffectsView | null): void {
	if (next === null && teller !== from) return;
	teller = next === null ? null : from;
	if (same(view, next)) return;
	view = next;
	for (const listener of listeners) listener();
}

export function useEffectsView(): EffectsView | null {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => view,
		// Drawn to a string, as the tests draw Properties: the view as told.
		() => view,
	);
}
