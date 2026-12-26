/**
 * The place's gestures outside the 3D view: DataModel's rows, and the keys
 * both share while the place has them. Made by asking the functions that hear
 * those keys (`placeGroup.ts`, `placeHistory.ts` and the rest).
 */

import { api } from "../api.js";
import { insertKey } from "../insertObject.js";
import { deleteKey } from "../placeDelete.js";
import { pickedKey } from "../placeGroup.js";
import { historyOf, undoKey } from "../placeHistory.js";
import { renameKey } from "../placeRename.js";
import { placeSaveState, saveKey } from "../placeSave.js";
import { clickMode } from "../placeSelection.js";
import { type Ask, byMods, commandMod, flagsOf, type Gesture, type Mod } from "./gestures.js";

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
const RARE = new Set(["Redo", "Add an instance"]);

/** The keys for what is picked, and for the place itself. */
export function placeKeys(where: PlaceWhere, ask: Ask): Gesture[] {
	if (ask.typing) return [];
	const cmd = commandMod(ask.mac);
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
		mods: readonly Mod[],
		cap: { key: string; code?: string },
		say: string,
		works: (e: ReturnType<typeof flagsOf> & { key: string; code: string }) => boolean,
	) => {
		const e = { key: cap.key, code: cap.code ?? "", ...flagsOf(mods) };
		if (works(e))
			out.push({ mods, caps: [cap], say, taken: true, quiet: true, rare: RARE.has(say) });
	};
	add([cmd], { key: "D" }, "Duplicate", (e) => pickedKey(e, there) === "duplicate");
	add([cmd], { key: "G" }, "Group", (e) => pickedKey(e, there) === "group");
	add([cmd], { key: "Z" }, "Undo", (e) => where.undoes && undoKey(e) === "undo");
	add([cmd], { key: "S" }, "Save the place", (e) => where.saves && saveKey(e));
	add([cmd], { key: "I" }, "Add an instance", (e) =>
		insertKey(e, { ...there, inSurface: true, touch: where.touch }),
	);
	add([cmd], { key: "U" }, "Ungroup", (e) => where.ungroups && pickedKey(e, there) === "ungroup");
	add([cmd, "shift"], { key: "Z" }, "Redo", (e) => where.redoes && undoKey(e) === "redo");
	add([cmd], { key: "Y" }, "Redo", (e) => where.redoes && undoKey(e) === "redo");
	add(
		[cmd, "alt"],
		{ key: "G", code: "KeyG" },
		"Group in a Folder",
		(e) => pickedKey(e, there) === "groupFolder",
	);
	add([], { key: "F2" }, "Rename", (e) => renameKey(e, { ...there, inTree: true, row }));
	add([], { key: ask.mac ? "Backspace" : "Delete" }, "Delete", (e) => deleteKey(e, there, ask.mac));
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
