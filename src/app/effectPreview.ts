/**
 * A gradient or a curve as it is being dragged in Properties, for the 3D
 * view to draw before the place holds it: nothing is written until the drag
 * is let go. Told by Properties and asked by the Place Editor's view, each
 * knowing only this, as `effectsView` is the other way about.
 */

import type { Key } from "./sequenceMath.js";

export interface EffectPreview {
	/** The instances it is shown on, by their rows in the DataModel browser. */
	ids: readonly number[];
	/** The property: "Color", "Transparency", "Size". */
	property: string;
	keys: readonly Key[];
}

/** A colour as it is picked in Properties, for the same view to show before it is written. */
export interface ColourPreview {
	ids: readonly number[];
	/** The property: "Color". */
	property: string;
	/** 0 to 255 a channel. */
	rgb: readonly number[];
	/** Its Transparency with it, where that is picked too. */
	transparency?: number;
}

let colours: ((preview: ColourPreview | null) => void) | null = null;

/** Shows `preview` in the 3D view; null, the place as it is. */
export function previewColour(preview: ColourPreview | null): void {
	colours?.(preview);
}

/** Hears every colour, until the function answered is called: the 3D view's. */
export function onColourPreview(hear: (preview: ColourPreview | null) => void): () => void {
	colours = hear;
	return () => {
		if (colours === hear) colours = null;
	};
}

let listener: ((preview: EffectPreview | null) => void) | null = null;

/** Shows `preview` in the 3D view; null, the place as it is. */
export function previewEffect(preview: EffectPreview | null): void {
	listener?.(preview);
}

/** Hears every preview, until the function answered is called: the 3D view's. */
export function onEffectPreview(hear: (preview: EffectPreview | null) => void): () => void {
	listener = hear;
	return () => {
		if (listener === hear) listener = null;
	};
}
