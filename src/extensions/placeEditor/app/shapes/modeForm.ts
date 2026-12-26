/**
 * How Sculpt and Sketch are laid out: by what is used and not by the kind of
 * device. A mouse has the sizes and what is in hand in the row; a pen or a
 * finger has them in a tall bar at each side, large, and nothing in the top
 * corners (the author, on a pen display, 26 Dec 2026), unless that was set
 * otherwise.
 */

import { createContext, useContext, useSyncExternalStore } from "react";

export interface ModeForm {
	/** A finger points: 44 points for everything. */
	finger: boolean;
	/** A phone held upright: one row over the bar, the sizes at an edge, and panels as sheets. */
	phone: boolean;
	/** A phone on its side: the tools on two rails, and the rest in a row along the foot. */
	rails: boolean;
	/** The bar has room for seven tiles, and More for the rest: a phone, and a tablet held upright. */
	small: boolean;
	/** So wide that bars at its sides are out of a hand's way: see `WIDE`. */
	wide: boolean;
}

/**
 * How wide a view is too wide for a bar at each side by itself, in CSS pixels.
 * The view and not the free part of it: the bars would come and go with a
 * panel. A 2560-pixel display has the row at 100% and the sides at 150%.
 */
export const WIDE = 2000;

export const ModeFormOf = createContext<ModeForm>({
	finger: false,
	phone: false,
	rails: false,
	small: false,
	wide: false,
});
export const useModeForm = (): ModeForm => useContext(ModeFormOf);

/** A choice of two or three kept in this browser, and heard by whoever shows it. */
function kept<T extends string>(key: string, all: readonly T[], first: T) {
	let now: T | null = null;
	const listeners = new Set<() => void>();
	const read = (): T => {
		if (now === null) {
			let stored: string | null = null;
			try {
				stored = localStorage.getItem(key);
			} catch {
				// Storage that refuses: as it starts.
			}
			now = all.find((one) => one === stored) ?? first;
		}
		return now;
	};
	const set = (to: T) => {
		now = to;
		try {
			localStorage.setItem(key, to);
		} catch {
			// It lasts as long as the page.
		}
		for (const heard of listeners) heard();
	};
	const subscribe = (heard: () => void) => {
		listeners.add(heard);
		return () => listeners.delete(heard);
	};
	return () => [useSyncExternalStore(subscribe, read, read), set] as const;
}

export type Hand = "right" | "left";
/** Which hand draws: panels open on its side, and the sizes are at the other's. */
export const useHand = kept<Hand>("roswaal.shapes.hand", ["right", "left"], "right");

export type ToolsAt = "auto" | "sides" | "row";
export const useToolsAt = kept<ToolsAt>("roswaal.shapes.tools", ["auto", "sides", "row"], "auto");

/** Each with its name, in Settings and on the bars. */
export const TOOLS_AT: readonly (readonly [ToolsAt, string])[] = [
	["auto", "Automatic"],
	["sides", "At the sides"],
	["row", "Above the bar"],
];
export const HANDS: readonly (readonly [Hand, string])[] = [
	["left", "Left"],
	["right", "Right"],
];

/**
 * Whether there is a bar at each side: the sizes under the hand that does not
 * draw, and what is in hand under the one that does. Else both are in the row.
 * Automatic is the sides for a pen or a finger, but not a metre apart.
 */
export const hasSides = (
	at: ToolsAt,
	{ finger, phone, rails, wide }: ModeForm,
	penSeen: boolean,
): boolean => !phone && !rails && (at === "auto" ? (finger || penSeen) && !wide : at === "sides");
export const useSides = (penSeen: boolean): boolean =>
	hasSides(useToolsAt()[0], useModeForm(), penSeen);
