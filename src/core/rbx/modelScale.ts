/**
 * How large a part and a Model may be made: apart from what scales them
 * (`frames.ts`), as the 3D view and Properties ask too.
 */

/** The least and the most a part is on any side, in studs, as in Studio. */
export const MIN_SIZE = 0.001;
export const MAX_SIZE = 2048;

/** The least and the most a Model's Scale is set to here. */
export const MIN_SCALE = 0.001;
export const MAX_SCALE = 1000;

/** The name a place keeps a Model's Scale under: 1 for one never scaled, and for one that does not say. */
export const SCALE_FACTOR = "ScaleFactor";

/** Why `n` is not a Scale a Model can be given, or undefined where it is one. */
export function scaleProblem(n: number): string | undefined {
	return n >= MIN_SCALE && n <= MAX_SCALE
		? undefined
		: `Scale is from ${MIN_SCALE} to ${MAX_SCALE}`;
}
