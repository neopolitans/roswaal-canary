/** How the drafting tools behave, as one likes them: kept in this browser, and the same for every place. */

import { LIES, type Lies } from "../../../../core/sketches/laid.js";
import { DRAFT_MODES, type DraftMode } from "./draftHandles.js";

/** How much of what is behind a tool is seen through it. */
export type Glass = "clear" | "soft" | "full";

export interface DraftWays {
	/** How one that is laid lies. */
	lies: Lies;
	/** The handles the one in hand has; none, and nothing is between one and its edges. */
	handles: DraftMode | "none";
	/** It is moved from one half of a measure to the next, and not to any place at all. */
	move: boolean;
	/** It is turned by so many degrees at a time; 0, by any whole one. */
	turn: number;
	/** A line along it is so many halves long. */
	line: boolean;
	/** A line goes on from one edge to the next that the hand comes to. */
	follows: boolean;
	/** One that is taken lies as the last one does, and not as one looks now. */
	beside: boolean;
	/** One that is taken puts the last one away. */
	single: boolean;
	/** The bar with all of them is there while one is out. */
	bar: boolean;
	/** Undo brings a tool back to where it was, among the lines. */
	undoes: boolean;
	glass: Glass;
}

const FIRST: DraftWays = {
	lies: "overlay",
	handles: "move",
	move: false,
	turn: 15,
	line: true,
	follows: true,
	beside: false,
	single: false,
	bar: true,
	undoes: true,
	glass: "soft",
};
const KEY = "roswaal.drafting";
/** What was kept is of this form. */
const SINCE = 2;
const GLASS: readonly Glass[] = ["clear", "soft", "full"];

/** What was kept, with what is not of the kind it should be as it is at first. */
export function waysRead(text: string | null): DraftWays {
	let found: Partial<Record<keyof DraftWays | "since", unknown>> = {};
	try {
		const read: unknown = JSON.parse(text ?? "{}");
		if (read && typeof read === "object") found = read;
	} catch {
		// As at first.
	}
	type Switch = Exclude<keyof DraftWays, "lies" | "handles" | "glass" | "turn">;
	const on = (which: Switch): boolean =>
		typeof found[which] === "boolean" ? (found[which] as boolean) : FIRST[which];
	return {
		// Before there was Overlay, Facing was what was kept for all who had chosen nothing.
		lies:
			LIES.find((one) => one === found.lies && (one !== "facing" || found.since === SINCE)) ??
			FIRST.lies,
		handles:
			found.handles === "none"
				? "none"
				: (DRAFT_MODES.find((one) => one === found.handles) ?? FIRST.handles),
		move: on("move"),
		turn:
			typeof found.turn === "number"
				? Math.max(0, Math.min(90, found.turn))
				: found.turn === false
					? 0
					: FIRST.turn,
		line: on("line"),
		follows: on("follows"),
		beside: on("beside"),
		single: on("single"),
		bar: on("bar"),
		undoes: on("undoes"),
		glass: GLASS.find((one) => one === found.glass) ?? FIRST.glass,
	};
}

export function keptWays(): DraftWays {
	try {
		return waysRead(localStorage.getItem(KEY));
	} catch {
		return { ...FIRST };
	}
}
export function keepWays(ways: DraftWays): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...ways, since: SINCE }));
	} catch {
		// They last as long as the page.
	}
}
