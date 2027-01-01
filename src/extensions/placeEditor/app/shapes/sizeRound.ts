/**
 * A size by how far the hand is from the middle of a circle: the circle stands
 * with its edge at the hand, so that going in makes it smaller and going out
 * larger, whichever way. It went by left and right alone, from a middle under
 * the hand, and came back to what it was wherever one tried to go below it
 * (May, 1 Jan 2027).
 */

import { scrubStep, startScrub } from "../../../../app/scrub.js";
import { isWhole, rangeOf, type SizeOf } from "./sizeWords.js";

/** The hand begins no nearer to the middle than this, in pixels: a brush of a few pixels has no inside to go into. */
const LEAST = 44;
/** All of a strength is so far from the middle. */
const WHOLE = 150;

export interface SizeRound {
	/** How far from the middle the hand begins. */
	from: number;
	/** The hand is on the edge of what is seen: a brush measured in pixels, as large as it is. */
	exact: boolean;
	/** The hand is so far from the middle now; `fine` with Shift, `round` with Ctrl. */
	to(far: number, keys: { fine: boolean; round: boolean }): ReturnType<typeof scrubStep>;
}

export function sizeRound(size: SizeOf): SizeRound {
	const was = size.value ?? size.range[0];
	const exact = size.unit === "pixels" && was / 2 >= LEAST;
	const from = exact ? was / 2 : Math.max(LEAST, size.percent ? was * WHOLE : 0);
	// Where it is not the circle itself, it grows by more the further out the hand is: from the least to the most is no more than half a view.
	const steep = exact || size.percent ? 1 : 2;
	const range = rangeOf(size);
	const by = startScrub(range, was, { width: 1, trackY: 0 }, false, isWhole(size));
	let [at, last] = [from, from];
	return {
		from,
		exact,
		to(far, { fine, round }) {
			at = Math.max(0, at + (far - last) * (fine ? 0.1 : 1));
			last = far;
			by.raw = Math.max(by.lo, Math.min(by.hi, was * (at / from) ** steep));
			return scrubStep(by, range, { dx: 0, y: 0, shift: fine, ctrl: round });
		},
	};
}

/** Where the middle stands for a hand at `x`: to its left, or to its right where there is no room. */
export const middleBeside = (x: number, far: number, free: (x: number) => boolean): number =>
	free(x - far) || !free(x + far) ? x - far : x + far;
