/**
 * A WaterEffect's settings as the view draws them (Roswaal's own: see
 * src/core/rbx/roswaalObjects.ts's WaterEffect): how Terrain's water is
 * drawn, read from Lighting's first enabled one (roswaalDrawn.ts's
 * drawnEffects), as lighting.ts reads its other effects.
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import { drawnEffects } from "../../../core/rbx/roswaalDrawn.js";

/** WaterStyle's items, in their order: a style's number in the shaders is its place here. */
export const WATER_STYLES = ["Realistic", "Anime", "Cartoon", "Sketched", "Painted"] as const;
export type WaterStyle = (typeof WATER_STYLES)[number];

/** HighlightStyle's items, in their order: its number in the shaders is its place here. */
export const HIGHLIGHT_STYLES = ["Sparkles", "Stars", "Streaks"] as const;
export type HighlightStyle = (typeof HIGHLIGHT_STYLES)[number];

/** A WaterEffect's settings, each within its range. Colours sRGB, 0 to 1. */
export interface WaterEffectSettings {
	style: WaterStyle;
	/** Anime's colours by depth, 2 to 6. */
	bands: number;
	/** Studs of water at which Anime's and Cartoon's colours are at their deepest, 4 to 100. */
	bandDepth: number;
	/** How soft the edges between the colours are, 0 (crisp) to 1 (a gradient). */
	bandSoftness: number;
	/** How far the edges between the colours wander, 0 to 1. */
	bandWobble: number;
	/** Anime's, Cartoon's and Sketched's line along the shore and round parts, 0 to 1. */
	outline: number;
	foamColor: [number, number, number];
	/** Studs out from the shore and from parts. */
	foamWidth: number;
	/** How soft the foam's outer edge is, 0 to 1. */
	foamSoftness: number;
	/** How ragged the foam's edge is, and how broken its lines, 0 to 1. */
	foamBreakup: number;
	/** Lines of foam going out from the shore at once, 0 to 3. */
	foamLines: number;
	/** How many times the waves' clock the foam, its lines and the bubbles move at: 0 still. */
	foamSpeed: number;
	/** How many bubbles and specks near the shore and parts, 0 to 1. */
	bubbles: number;
	/** A bubble's size at most, studs. */
	bubbleSize: number;
	highlightStyle: HighlightStyle;
	/** How many of the sun's highlights, 0 to 1. */
	highlights: number;
	/** ShallowColor and DeepColor, with OverrideWaterColor on; else made from Terrain's WaterColor. */
	colors?: { shallow: [number, number, number]; deep: [number, number, number] };
	/** WaveStyle Still: a flat surface; else Terrain's waves at `waveSpeed` times their speed. */
	still: boolean;
	waveSpeed: number;
}

/** The settings past the first eight at their defaults, as roswaalObjects.ts has them. */
export const WATER_EFFECT_DEFAULTS = {
	bandDepth: 20,
	bandSoftness: 0.15,
	bandWobble: 0.5,
	foamSoftness: 0.25,
	foamBreakup: 0.4,
	foamLines: 2,
	foamSpeed: 1,
	bubbles: 0.35,
	bubbleSize: 0.6,
	highlightStyle: "Sparkles",
	highlights: 1,
} as const satisfies Partial<WaterEffectSettings>;

const unit = (c: readonly number[]): [number, number, number] => [
	c[0] / 255,
	c[1] / 255,
	c[2] / 255,
];
const within = (v: unknown, lo: number, hi: number, fallback: number) =>
	typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Lighting's WaterEffect, where one is drawn there: the first enabled, at any depth. */
export function readWaterEffect(lighting: RbxInstance): WaterEffectSettings | undefined {
	const effect = drawnEffects(lighting).get("WaterEffect");
	if (!effect) return undefined;
	const v = effect.values;
	const D = WATER_EFFECT_DEFAULTS;
	const style = (WATER_STYLES as readonly string[]).includes(v.WaterStyle as string)
		? (v.WaterStyle as WaterStyle)
		: "Anime";
	const highlightStyle = (HIGHLIGHT_STYLES as readonly string[]).includes(
		v.HighlightStyle as string,
	)
		? (v.HighlightStyle as HighlightStyle)
		: D.highlightStyle;
	return {
		style,
		bands: Math.round(within(v.Bands, 2, 6, 3)),
		bandDepth: within(v.BandDepth, 4, 100, D.bandDepth),
		bandSoftness: within(v.BandSoftness, 0, 1, D.bandSoftness),
		bandWobble: within(v.BandWobble, 0, 1, D.bandWobble),
		outline: within(v.Outline, 0, 1, 0.5),
		foamColor: unit(v.FoamColor as number[]),
		foamWidth: within(v.FoamWidth, 0, 6, 1.5),
		foamSoftness: within(v.FoamSoftness, 0, 1, D.foamSoftness),
		foamBreakup: within(v.FoamBreakup, 0, 1, D.foamBreakup),
		foamLines: Math.round(within(v.FoamLines, 0, 3, D.foamLines)),
		foamSpeed: within(v.FoamSpeed, 0, 4, D.foamSpeed),
		bubbles: within(v.Bubbles, 0, 1, D.bubbles),
		bubbleSize: within(v.BubbleSize, 0.1, 3, D.bubbleSize),
		highlightStyle,
		highlights: within(v.Highlights, 0, 1, D.highlights),
		...(v.OverrideWaterColor === true
			? {
					colors: {
						shallow: unit(v.ShallowColor as number[]),
						deep: unit(v.DeepColor as number[]),
					},
				}
			: {}),
		still: v.WaveStyle === "Still",
		waveSpeed: within(v.WaveSpeed, 0, 4, 1),
	};
}
