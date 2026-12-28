/**
 * What can be done in Roswaal, once each: its name, and the keys that ask for
 * it. The keys pressed, the hints on buttons, the menus and Show Keys read
 * these; what an action does is with whoever does it.
 *
 * One table for each place there is to work in, beside this file. No page and
 * no React, so all of it is tested as it is.
 */

import type { IconName } from "../icons.jsx";

/** Where an action can be asked for. */
export type Where =
	| "any"
	| "graph"
	| "map"
	| "place"
	| "sculpt"
	| "sketch"
	| "tile"
	| "design"
	| "docs";

/** A key as it is written: "Ctrl+Shift+L", "Del", "[". Ctrl is Cmd as well. */
export type Key = string;

/** What can be held with a key. */
export type Held = "ctrl" | "alt" | "shift";

export interface Action {
	/** "place.duplicate": never shown. */
	id: string;
	/** What it is called, on a button and in a menu. */
	name: string;
	icon: IconName;
	/** What else a person might call it, its old names among them: the search knows it by these. */
	words?: readonly string[];
	where: Where;
	/** Where else it is heard: Fit all in Sculpt too. */
	also?: readonly Where[];
	/** The keys that ask for it, the one to say first. */
	keys: readonly Key[];
	/** The same on a Mac, where they differ. */
	mac?: readonly Key[];
	/** Its keys where there are no tabs, that a browser keeps for them where there are: see `inTab`. */
	untabbed?: readonly Key[];
	/** What to press where it has no key for that. */
	instead?: string;
	/** The one a button's hint says, where it is not the first. */
	tip?: Key;
	/** Each key is one way of it, held: shown, and not changed. */
	held?: true;
	/** Held with its key, these change nothing, unless that is another's own key. */
	loose?: readonly Held[];
	/** It takes a number, given with it or asked for. */
	number?: { of: string; min: number; max: number; first: number; percent?: true };
	/** What Show Keys says for it, where that is not its name. */
	say?: string;
}

/** The actions of one place, by the names its own code has for them. */
export type Actions<K extends string> = Readonly<Record<K, Action>>;

/** A table's rows, each with its `id` and where it is. */
export function actions<K extends string>(
	where: Where,
	rows: Readonly<Record<K, Omit<Action, "id" | "where">>>,
): Actions<K> {
	const out = {} as Record<K, Action>;
	for (const key of Object.keys(rows) as K[])
		out[key] = { ...rows[key], id: `${where}.${key}`, where };
	return out;
}
