/** Which hand somebody draws with: for the place editor, its settings and Getting Started. */

import { kept } from "./drawRoom.js";

export type Hand = "right" | "left";
/**
 * Where which hand draws was kept until 1.1.0. The brush in hand and those that
 * are liked are kept there as well (`brushHand.ts`), and each was written over
 * the other: a hand found there is still taken, and none is written.
 */
const BEFORE = "roswaal.shapes.hand";
export const handBefore = (stored: string | null): Hand => (stored === "left" ? "left" : "right");
/** Which hand draws: what is in hand and its panels are on its side, the tools and sizes at the other's. */
export const useHand = kept<Hand>("roswaal.shapes.drawingHand", ["right", "left"], () => {
	try {
		return handBefore(localStorage.getItem(BEFORE));
	} catch {
		return "right";
	}
});

export const HANDS: readonly (readonly [Hand, string])[] = [
	["left", "Left"],
	["right", "Right"],
];
