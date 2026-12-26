/** The sizes a hand sets, of a line in the place and of a rubber: how far each goes, and where on its slider a value is. */

import { between } from "./strokes.js";

/** The least and the most each goes to, in studs: as far apart above the middle as under it, in steps of a hand. */
export const WIDTHS: readonly [number, number] = [0.05, 20];
export const ACROSS: readonly [number, number] = [0.1, 100];
export const THICKS: readonly [number, number] = [0.05, 5];

/** Where on its track a value is, 0 at the foot, and what a place there is: evenly by how many times larger. */
export const shareOf = (v: number, [least, most]: readonly [number, number]): number =>
	between(Math.log(v / least) / Math.log(most / least), 0, 1);
export const sizeAt = (k: number, [least, most]: readonly [number, number]): number => {
	const v = least * (most / least) ** between(k, 0, 1);
	// To a figure a person would type.
	const step = v < 1 ? 0.01 : v < 5 ? 0.05 : 0.1;
	return Math.round(Math.round(v / step) * step * 100) / 100;
};
