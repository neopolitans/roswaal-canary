/**
 * What can be done now, and what does it: given by whoever holds the thing (a
 * graph, the 3D view, a sculpting session) while it is there. An action nobody
 * offers is somewhere else.
 */

import type { ListedSetting } from "../settingsList.js";
import type { Action } from "./action.js";

/** What is given with an action asked for: a number, or which way to switch. */
export interface Given {
	value?: number;
	on?: boolean;
	/** What was typed, for one that looks something up. */
	text?: string;
	/** The setting to open at. */
	setting?: ListedSetting;
}

export interface Offer {
	/** Why it cannot be done now, as a sentence: "Pick something first". */
	why?: string;
	/** Whether it is on, for one that switches. */
	on?: boolean;
	/** What is found by its own name and is this action's to open: a setting. */
	among?: () => readonly ListedSetting[];
	run: (given: Given) => void;
}

/** By the action's id; read as it is asked for, so it is always as things are now. */
export type Offers = Record<string, Offer | undefined>;

const givers = new Set<() => Offers>();

/** Offers what `now` answers with, until the returned function. The last to offer an action does it. */
export function offer(now: () => Offers): () => void {
	givers.add(now);
	return () => {
		givers.delete(now);
	};
}

/** Everything offered now. */
export function offered(): Map<string, Offer> {
	const out = new Map<string, Offer>();
	for (const now of givers)
		for (const [id, one] of Object.entries(now())) if (one) out.set(id, one);
	return out;
}

/** `rows` by what each row's action is called in its table. */
export function offersOf<K extends string>(
	table: Readonly<Record<K, Pick<Action, "id">>>,
	rows: Partial<Record<K, Offer | undefined>>,
): Offers {
	const out: Offers = {};
	for (const key of Object.keys(rows) as K[]) out[table[key].id] = rows[key];
	return out;
}
