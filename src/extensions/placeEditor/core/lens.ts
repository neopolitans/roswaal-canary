/**
 * A LensEffect's settings as the view draws them (Roswaal's own:
 * roswaalObjects.ts), read from the object. The drawing is the view's
 * (viewport/lens.ts).
 */

import type { RoswaalObject } from "../../../core/rbx/roswaalObjects.js";

/** Round: a circle, darker at the sides of a wide view; Wide: an ellipse that follows the picture. */
export type LensVignetteShape = "Round" | "Wide";
/** Fine: a grain a pixel; Coarse: soft grains about two pixels across. */
export type LensGrainSize = "Fine" | "Coarse";
/** Bars that leave the picture this shape: wide ones above and below, narrow ones at the sides. */
export type LensLetterBox = "None" | "2.35" | "2.39" | "1.85" | "Square";

export interface LensEffectSettings {
	/** 0 to 1: how far the corners go to the vignette's colour. */
	vignette: number;
	/** The colour the corners go to, 0 to 1 a channel, as the display shows it. */
	vignetteColor: [number, number, number];
	vignetteShape: LensVignetteShape;
	/** 0 to 1: how strong the film's grain is. */
	grain: number;
	grainSize: LensGrainSize;
	/** 0 to 1: how far red and blue part towards the edges. */
	chromaticAberration: number;
	/** -1 to 1: barrel (bulging) above 0, pincushion below. */
	distortion: number;
	/** 0 to 1: how much the dirt on the lens shows round bright light. */
	lensDirt: number;
	letterBox: LensLetterBox;
}

/** The picture's width over its height a LetterBox leaves; none for None. */
export function letterBoxAspect(box: LensLetterBox): number | null {
	switch (box) {
		case "2.35":
			return 2.35;
		case "2.39":
			return 2.39;
		case "1.85":
			return 1.85;
		case "Square":
			return 1;
		default:
			return null;
	}
}

/** Whether a LensEffect does anything: any amount above none, or bars. */
export function lensDoesAnything(lens: LensEffectSettings | undefined): lens is LensEffectSettings {
	return (
		!!lens &&
		(lens.vignette > 0 ||
			lens.grain > 0 ||
			lens.chromaticAberration > 0 ||
			lens.distortion !== 0 ||
			lens.lensDirt > 0 ||
			lens.letterBox !== "None")
	);
}

/** A LensEffect's settings, from its object as read (each within its range already). */
export function lensEffectSettings(effect: RoswaalObject): LensEffectSettings {
	const v = effect.values;
	const colour = (v.VignetteColor as readonly number[]).map((c) => c / 255);
	return {
		vignette: v.Vignette as number,
		vignetteColor: [colour[0], colour[1], colour[2]],
		vignetteShape: v.VignetteShape as LensVignetteShape,
		grain: v.Grain as number,
		grainSize: v.GrainSize as LensGrainSize,
		chromaticAberration: v.ChromaticAberration as number,
		distortion: v.Distortion as number,
		lensDirt: v.LensDirt as number,
		letterBox: v.LetterBox as LensLetterBox,
	};
}
