/**
 * The place's gestures outside the 3D view: DataModel's rows, and the keys
 * both share while the place has them. Made by asking the functions that hear
 * those keys (`placeGroup.ts`, `placeHistory.ts` and the rest).
 */

import type { Action, Key } from "../actions/action.js";
import { keysOf } from "../actions/keys.js";
import { PLACE } from "../actions/place.js";
import { api } from "../api.js";
import { insertKey } from "../insertObject.js";
import type { KeyPress } from "../keys.js";
import { deleteKey } from "../placeDelete.js";
import { pickedKey } from "../placeGroup.js";
import { historyOf, undoKey } from "../placeHistory.js";
import { renameKey } from "../placeRename.js";
import { placeSaveState, saveKey } from "../placeSave.js";
import { clickMode } from "../placeSelection.js";
import { type Ask, byMods, flagsOf, type Gesture, pressOf } from "./gestures.js";

export interface PlaceWhere {
	picked: number;
	/** The last picked can be renamed: not a service. */
	renames: boolean;
	/** Every one picked is a Model or a Folder. */
	ungroups: boolean;
	touch: boolean;
	undoes: boolean;
	redoes: boolean;
	/** There are changes to save. */
	saves: boolean;
}

/** The place's own part of it, whichever surface asks. */
export function placeNow(): Pick<PlaceWhere, "undoes" | "redoes" | "saves"> {
	const { undo, redo } = historyOf(api.projectRoot() ?? "");
	return { undoes: undo.length > 0, redoes: redo.length > 0, saves: placeSaveState().unsaved };
}

/** Named as they are pressed, and not otherwise. */
const RARE: ReadonlySet<Action> = new Set([PLACE.redo, PLACE.insert]);

/** The keys for what is picked, and for the place itself. */
export function placeKeys(where: PlaceWhere, ask: Ask): Gesture[] {
	if (ask.typing) return [];
	// A service is picked, but none of these is done to one.
	const there = {
		typing: false,
		dialog: false,
		keys: true,
		picked: where.picked > 0 && where.renames,
	};
	const row = where.picked > 0 ? { topLevel: !where.renames } : null;
	const out: Gesture[] = [];
	const add = (
		action: Action,
		works: (e: KeyPress) => boolean,
		keys: readonly Key[] = keysOf(action, ask.mac).slice(0, 1),
	) => {
		for (const written of keys) {
			const { mods, cap } = pressOf(written, ask.mac);
			if (!works({ ...cap, ...flagsOf(mods) })) continue;
			const say = action.say ?? action.name;
			out.push({ mods, caps: [cap], say, taken: true, quiet: true, rare: RARE.has(action) });
		}
	};
	add(PLACE.duplicate, (e) => pickedKey(e, there) === "duplicate");
	add(PLACE.group, (e) => pickedKey(e, there) === "group");
	add(PLACE.undo, (e) => where.undoes && undoKey(e) === "undo");
	add(PLACE.save, (e) => where.saves && saveKey(e));
	add(PLACE.insert, (e) => insertKey(e, { ...there, inSurface: true, touch: where.touch }));
	add(PLACE.ungroup, (e) => where.ungroups && pickedKey(e, there) === "ungroup");
	add(PLACE.redo, (e) => where.redoes && undoKey(e) === "redo", keysOf(PLACE.redo));
	add(PLACE.groupFolder, (e) => pickedKey(e, there) === "groupFolder");
	add(PLACE.rename, (e) => renameKey(e, { ...there, inTree: true, row }));
	add(PLACE.delete, (e) => deleteKey(e, there, ask.mac));
	return out;
}

const ROWS: Record<ReturnType<typeof clickMode>, string | null> = {
	only: null,
	toggle: "Add to what is picked",
	range: "Pick every row between",
	addRange: "Add every row between",
};

/** DataModel's rows. */
export function treeGestures(where: PlaceWhere, ask: Ask): Gesture[] {
	if (ask.dropping) return [];
	return [
		...byMods(ask.mac, [{ act: "click", on: "a row" }], (f) => ROWS[clickMode(f)]),
		...placeKeys(where, ask).map((g) =>
			g.say === "Rename" || g.say === "Delete" ? { ...g, quiet: false } : g,
		),
		// The row's arrow, as Project's folders.
		{ mods: ["shift"], caps: [{ act: "click", on: "an arrow" }], say: "Open or close all inside" },
	];
}
