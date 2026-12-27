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
/** Which hand draws: what is in hand and its panels are on its side, the tools and sizes at the other's. */
export const useHand = kept<Hand>("roswaal.shapes.hand", ["right", "left"], () => "right");

export const HANDS: readonly (readonly [Hand, string])[] = [
	["left", "Left"],
	["right", "Right"],
];
