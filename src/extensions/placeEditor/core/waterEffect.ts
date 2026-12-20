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

/** A WaterEffect's settings, each within its range. Colours sRGB, 0 to 1. */
export interface WaterEffectSettings {
	style: WaterStyle;
	/** Anime's flat colours, 2 to 5. */
	bands: number;
	/** Cartoon's and Sketched's line along the shore and round parts, 0 to 1. */
	outline: number;
	foamColor: [number, number, number];
	/** Studs out from the shore and from parts. */
	foamWidth: number;
	/** ShallowColor and DeepColor, with OverrideWaterColor on; else made from Terrain's WaterColor. */
	colors?: { shallow: [number, number, number]; deep: [number, number, number] };
	/** WaveStyle Still: a flat surface; else Terrain's waves at `waveSpeed` times their speed. */
	still: boolean;
	waveSpeed: number;
}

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
	const style = (WATER_STYLES as readonly string[]).includes(v.WaterStyle as string)
		? (v.WaterStyle as WaterStyle)
		: "Anime";
	return {
		style,
		bands: Math.round(within(v.Bands, 2, 5, 3)),
		outline: within(v.Outline, 0, 1, 0.5),
		foamColor: unit(v.FoamColor as number[]),
		foamWidth: within(v.FoamWidth, 0, 6, 1.5),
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
