/**
 * Whether a benchmark's run measures a station of Roswaal's own effects
 * (stations.ts's EFFECT_STATIONS), and at what level.
 *
 * An SSREffect and a SketchbookEffect are drawn only by WebGPU, from Level
 * 19, in a canary build with their settings on (renderFeatures.ts's litFor,
 * ssr.ts, sketchbook.ts). Anywhere else a station's variants would all draw
 * its place without the effect, and their times would say the effect costs
 * nothing: so there a run measures none of them and says why. A run at a
 * level below the first that draws them measures them at that level
 * instead, its place without the effect too, and says the level it used:
 * what the author asks of a tablet is whether it can draw them at all, and
 * its own level never would.
 *
 * Nothing here makes an effect drawn where it is not: it only reads what
 * the view will do.
 */

import { featureOn, passesOf, type RenderFeatures } from "../viewport/renderFeatures.js";
import { SKETCHBOOK_FROM_LEVEL } from "../viewport/sketchbook.js";
import { SSR_FROM_LEVEL } from "../viewport/ssr.js";

export type StationEffect = "ssr" | "sketchbook";

/** The first level that draws an effect. */
export const EFFECT_FROM_LEVEL: Readonly<Record<StationEffect, number>> = {
	ssr: SSR_FROM_LEVEL,
	sketchbook: SKETCHBOOK_FROM_LEVEL,
};

/** The level an effect's station is measured at in a run at `level`: the run's, or the first that draws it. */
export function effectLevel(effect: StationEffect, level: number): number {
	return Math.max(level, EFFECT_FROM_LEVEL[effect]);
}

/** Where a run is drawn, as far as an effect asks. */
export interface EffectWhere {
	/** A canary build: the effects are its tests. */
	canary: boolean;
	/** Settings' Roswaal objects, and its Sketchbook effect. */
	roswaalObjects: boolean;
	sketchbookEffect: boolean;
	/** The view's renderer: "WebGPU" or "WebGL2". */
	backend: string | null;
	/** The level its variants are drawn at, and the render switches there. */
	level: number;
	features: RenderFeatures;
}

/**
 * Why an effect is not drawn there, in a few words for a report; null where
 * it is. The first reason found, the build's before a setting's, as that is
 * the one to act on.
 */
export function effectNotDrawn(effect: StationEffect, where: EffectWhere): string | null {
	if (!where.canary) return "a canary test, not in this build";
	if (!where.roswaalObjects) return "Roswaal objects is off in Settings";
	if (effect === "sketchbook" && !where.sketchbookEffect)
		return "Sketchbook effect is off in Settings";
	if (where.backend !== "WebGPU") return `${where.backend ?? "this renderer"} does not draw it`;
	if (where.level < EFFECT_FROM_LEVEL[effect]) return `below Level ${EFFECT_FROM_LEVEL[effect]}`;
	// An SSREffect is one of the reflections: litFor leaves it out without them.
	if (effect === "ssr" && !featureOn(where.features, "skyReflections"))
		return "Sky reflections is switched off";
	// The page is drawn over the post effects' pass, which is left out with all of them off.
	if (effect === "sketchbook" && !passesOf(where.features).post)
		return "the post effects are switched off";
	return null;
}
