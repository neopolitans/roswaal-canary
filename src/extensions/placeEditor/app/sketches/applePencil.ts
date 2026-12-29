/**
 * What an Apple Pencil says of the hand that writes with it, as a pencil line
 * has a use for it.
 *
 * Safari gives pressure as a share of the most there can be, of which an
 * ordinary touch is about a quarter: 1 of 4.17. A hand that writes was seen to
 * press 0.06 to 0.2 (an iPad Pro of 2018, 28 Dec 2026), where the same hand
 * presses a pen display 0.67; and it held the Pencil 32 to 46 degrees off
 * upright, as one holds a pen, which was read as one laid down to shade. So a
 * written line was light, three times as wide, and mostly gaps.
 *
 * Only a pencil's lines are read so: ink is as wide as it is pressed, and was
 * right as it was.
 */

import { between, type PenChoice, type PenEvent } from "../shapes/strokes.js";

/** An ordinary touch, as Safari says it, and what that is for a line. */
const TOUCH = { said: 0.24, is: 0.6 };
/** How far off upright it is laid to shade: from here on, and all of it, in radians. */
const LAID = { from: 0.8, all: 1.25 };

/** Whether pens here are Apple Pencils: an iPad, which calls itself a Mac. */
export function hasApplePencil(): boolean {
	return (
		typeof navigator !== "undefined" &&
		navigator.maxTouchPoints > 1 &&
		typeof CSS !== "undefined" &&
		CSS.supports("font", "-apple-system-body")
	);
}

const CURVE = Math.log(TOUCH.is) / Math.log(TOUCH.said);
/** How hard it is pressed, 0 to 1: an ordinary touch a little over the middle, and the most there is still the most. */
export const pencilPress = (said: number): number => (said > 0 ? Math.min(1, said) ** CURVE : 0);

/** How far it is laid down, 0 to 1: nothing as a hand holds it to write. */
export function pencilLaid(
	{ altitudeAngle, tiltX, tiltY }: PenEvent,
	{ lean }: Pick<PenChoice, "lean">,
): number {
	if (!lean) return 0;
	const tilted = (Math.hypot(tiltX || 0, tiltY || 0) * Math.PI) / 180;
	// One that says nothing of itself says 0 for all three.
	const told = altitudeAngle || (tilted > 0 ? Number.NaN : Math.PI / 2);
	const off = Number.isFinite(told) ? Math.PI / 2 - told : tilted;
	return between(((off - LAID.from) / (LAID.all - LAID.from)) * lean, 0, 1);
}
