/**
 * What Sculpt and Sketch are laid out by, besides the room they are in
 * (`src/app/drawRoom.ts`): what points, and whether the screen is a phone's.
 */

import { createContext, useContext } from "react";
import { kept } from "../../../../app/drawRoom.js";

export interface ModeForm {
	/** A finger points: 44 points for everything. */
	finger: boolean;
	/** A phone held upright: panels are sheets. */
	phone: boolean;
	/** A phone on its side: the tools on two rails, and the rest in a row along the foot. */
	rails: boolean;
}

export const ModeFormOf = createContext<ModeForm>({ finger: false, phone: false, rails: false });
export const useModeForm = (): ModeForm => useContext(ModeFormOf);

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
