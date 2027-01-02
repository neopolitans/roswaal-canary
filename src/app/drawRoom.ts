/**
 * The room somebody draws in: where the place editor's tools stand round the
 * scene in Sculpt and Sketch. The same tools are in each (`rooms/parts.ts` in
 * the place editor); which one is Settings' Room, kept in this browser.
 *
 * Desk: the tools down one side, what is in hand down the other, and the modes
 * beside the mark. Scene: one shelf at the foot. Table: two sliders and a few
 * things, and all else in the ring at the hand. On a tablet each is laid out
 * round the touch sticks (`arrangeTouch`).
 */

import { useSyncExternalStore } from "react";
import { MENU_TOUCH } from "./menuRow.js";
import { useMedia, usePhone } from "./Popout.jsx";

/** A choice of a few kept in this browser, and heard by whoever shows it. `first`: until it is made. */
export function kept<T extends string>(key: string, all: readonly T[], first: () => T) {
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
			now = all.find((one) => one === stored) ?? first();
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

export type Room = "desk" | "scene" | "table";
export const ROOMS: readonly (readonly [Room, string])[] = [
	["desk", "Desk"],
	["scene", "Scene"],
	["table", "Table"],
];

/** Where the tools were asked to stand before there were rooms: at the sides, or in a row at the foot. */
const BEFORE = "roswaal.shapes.tools";
/** What that comes to now, so that a choice made then still holds; "" for none made. */
export const roomBefore = (stored: string | null): Room | "" =>
	stored === "sides" ? "desk" : stored === "row" ? "scene" : "";

const useKept = kept<Room | "">("roswaal.shapes.room", ["desk", "scene", "table"], () => {
	try {
		return roomBefore(localStorage.getItem(BEFORE));
	} catch {
		return "";
	}
});

/** Whether each tool has its name under its glyph, where there is the height for it. */
export const useToolNames = kept<"on" | "off">("roswaal.shapes.names", ["on", "off"], () => "on");

/** The room for a screen: the one chosen, or Desk with a mouse or a pen and Table with fingers. A phone has room for Table alone. */
export const roomFor = (
	chosen: Room | "",
	{ phone, touch }: { phone: boolean; touch: boolean },
): Room => (phone ? "table" : chosen || (touch ? "table" : "desk"));

/** The room now, and a way to choose another. */
export function useRoom(): [room: Room, set: (room: Room) => void] {
	const [chosen, set] = useKept();
	const touch = useMedia(MENU_TOUCH);
	const phone = usePhone();
	return [roomFor(chosen, { phone, touch }), set];
}
