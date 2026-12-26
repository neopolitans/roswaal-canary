/**
 * What can be done in Roswaal, once each: its name, and the keys that ask for
 * it. The keys pressed, the hints on buttons, the menus and Show keys read
 * these; what an action does is with whoever does it.
 *
 * One table for each place there is to work in, beside this file. No page and
 * no React, so all of it is tested as it is.
 */

/** Where an action can be asked for. */
export type Where = "graph" | "map" | "place" | "sculpt" | "sketch" | "design" | "docs";

/** A key as it is written: "Ctrl+Shift+L", "Del", "[". Ctrl is Cmd as well. */
export type Key = string;

/** What can be held with a key. */
export type Held = "ctrl" | "alt" | "shift";

export interface Action {
	/** "place.duplicate": never shown. */
	id: string;
	/** What it is called, on a button and in a menu. */
	name: string;
	where: Where;
	/** The keys that ask for it, the one to say first. */
	keys: readonly Key[];
	/** The same on a Mac, where they differ. */
	mac?: readonly Key[];
	/** The one a button's hint says, where it is not the first. */
	tip?: Key;
	/** Held with its key, these change nothing. */
	loose?: readonly Held[];
	/** What Show keys says for it, where that is not its name. */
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
