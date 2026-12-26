/** The sizes a hand sets, of a line in the place and of a rubber: how far each goes, and where on its slider a value is. */

import { fillOf, restValue, slidBy } from "../../../../app/sliderRange.js";
import { between } from "./strokes.js";

/** The least and the most each goes to, in studs: as far apart above the middle as under it, in steps of a hand. */
export const WIDTHS: readonly [number, number] = [0.05, 20];
export const ACROSS: readonly [number, number] = [0.1, 100];
export const THICKS: readonly [number, number] = [0.05, 5];

const ofTimes = ([min, max]: readonly [number, number]) => ({ min, max, soft: false, times: true });
/** Where on its slider a value is, 0 to 1, and what a place there is: evenly by how many times larger. */
export const shareOf = (v: number, range: readonly [number, number]): number =>
	fillOf(ofTimes(range), v);
export const sizeAt = (k: number, range: readonly [number, number]): number =>
	restValue(ofTimes(range), slidBy(ofTimes(range), range[0], between(k, 0, 1)));
