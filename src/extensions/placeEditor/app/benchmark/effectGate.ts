/**
 * Whether a benchmark's run measures a station of Roswaal's own effects
 * (stations.ts's EFFECT_STATIONS), and at what level.
 *
 * An SSREffect and a SketchbookEffect are drawn only by WebGPU, from Level
 * 19, with their settings on (renderFeatures.ts's litFor,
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

import {
	type EffectsView,
	type RoswaalEffect,
	effectNotDrawn as roswaalEffectNotDrawn,
} from "../../../../core/rbx/roswaalDrawn.js";
import { lowMemory, touchScreen } from "../../touch.js";
import { cloudLayerCap } from "../viewport/clouds.js";
import { LENS_FROM_LEVEL } from "../viewport/lens.js";
import { PAINTERLY_FROM_LEVEL } from "../viewport/painterly.js";
import { featureOn, passesOf, type RenderFeatures } from "../viewport/renderFeatures.js";
import { SKETCHBOOK_FROM_LEVEL } from "../viewport/sketchbook.js";
import { SSR_FROM_LEVEL } from "../viewport/ssr.js";
import { WEATHER_FROM_LEVEL } from "../viewport/weather.js";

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
	/** Settings' Roswaal objects, and its Sketchbook effect. */
	roswaalObjects: boolean;
	sketchbookEffect: boolean;
	/** The view's renderer: "WebGPU" or "WebGL2". */
	backend: string | null;
	/** The level its variants are drawn at, and the render switches there. */
	level: number;
	features: RenderFeatures;
}

/** The class of each station's effect. */
const EFFECT_CLASS: Readonly<Record<StationEffect, RoswaalEffect>> = {
	ssr: "SSREffect",
	sketchbook: "SketchbookEffect",
};

/** A view's switches and level as `roswaalDrawn.ts` asks them. */
export function effectsViewOf(
	backend: "WebGPU" | "WebGL2" | null,
	quality: { level: number; auto: boolean },
	features: RenderFeatures,
): EffectsView {
	return {
		backend,
		level: quality.level,
		auto: quality.auto,
		skyReflections: featureOn(features, "skyReflections"),
		postEffects: passesOf(features).post,
		clouds: passesOf(features).sky && passesOf(features).clouds,
		// A MistEffect is drawn at every level, under Rendering's Mist.
		mist: featureOn(features, "mist"),
		// A CloudEffect is drawn wherever Clouds are: Level 1's Clouds switch on.
		fromLevel: {
			SSREffect: SSR_FROM_LEVEL,
			SketchbookEffect: SKETCHBOOK_FROM_LEVEL,
			PainterlyEffect: PAINTERLY_FROM_LEVEL,
			CloudEffect: 1,
			LensEffect: LENS_FROM_LEVEL,
			// What falls; its surfaces from weather.ts's WEATHER_COVER_FROM_LEVEL.
			WeatherEffect: WEATHER_FROM_LEVEL,
			// And a WaterEffect wherever Terrain's water is, by either renderer.
			WaterEffect: 1,
		},
		cloudLayers: cloudLayerCap(touchScreen() || lowMemory()),
	};
}

/**
 * Why an effect is not drawn there, in a few words for a report; null where
 * it is. The first reason found, the build's before a setting's, as that is
 * the one to act on: `roswaalDrawn.ts`'s, which Properties says too.
 */
export function effectNotDrawn(effect: StationEffect, where: EffectWhere): string | null {
	// Any renderer but WebGPU draws neither, and is named by its own name below.
	const backend = where.backend === "WebGPU" ? "WebGPU" : null;
	const reason = roswaalEffectNotDrawn(
		EFFECT_CLASS[effect],
		{ roswaalObjects: where.roswaalObjects, sketchbookEffect: where.sketchbookEffect },
		effectsViewOf(backend, { level: where.level, auto: false }, where.features),
	);
	switch (reason?.why) {
		case undefined:
			return null;
		case "roswaalObjects":
			return "Roswaal objects is off in Settings";
		case "sketchbookEffect":
			return "Sketchbook effect is off in Settings";
		case "renderer":
			return `${where.backend ?? "this renderer"} does not draw it`;
		case "level":
			return `below Level ${reason.from}`;
		case "skyReflections":
			return "Sky reflections is switched off";
		default:
			return "the post effects are switched off";
	}
}
