/**
 * Renaming an instance where it is listed in DataModel: F2 on the row picked,
 * as Studio's Explorer has it, or Rename in the row's menu. The name is
 * written as Properties writes a Name, so it is the same change and the same
 * step to undo.
 *
 * Apart from the panel that draws the field, so each decision can be tested
 * without a page.
 */

import { asks } from "./actions/keys.js";
import { PLACE } from "./actions/place.js";
import type { KeyPress } from "./keys.js";

/**
 * Why a row cannot be renamed, or undefined if it can. `topLevel` is for one
 * at the top of the place: a service's Name is the service, and Properties
 * does not change it either.
 */
export function renameProblem(topLevel: boolean): string | undefined {
	return topLevel ? "A service keeps its name" : undefined;
}

let shown: (() => boolean) | null = null;

/** DataModel's tree says whether its rows are on screen: until the returned function. */
export function setTreeShown(ask: () => boolean): () => void {
	shown = ask;
	return () => {
		if (shown === ask) shown = null;
	};
}

/** Whether DataModel's rows are on screen, to rename one where it is. */
export function treeShown(): boolean {
	return shown?.() ?? false;
}

/** Renames an instance picked in the 3D view, with no row of it on screen. */
export interface PlaceRenamer {
	/** Whether the place may be changed: asks where editing is off. */
	begin(): Promise<boolean>;
	/** Writes `name`; answers where the instance is then, or null where it was refused, which is said. */
	write(
		read: { stamp: string; index: number },
		from: readonly string[],
		name: string,
	): Promise<{ stamp: string; index: number } | null>;
}

let renamer: PlaceRenamer | null = null;

/** The editor's, set while a place is open; the returned function takes it away. */
export function setPlaceRenamer(given: PlaceRenamer): () => void {
	renamer = given;
	return () => {
		if (renamer === given) renamer = null;
	};
}

export function placeRenamer(): PlaceRenamer | null {
	return renamer;
}

/** Where a key was pressed, for whether it renames. */
export interface RenameWhere {
	/** The last click or focus went to DataModel's rows, or to the 3D view. */
	inTree: boolean;
	/** In a field that takes typing, or a dialog: see `isTextEntry`. */
	typing: boolean;
	/** A dialog is open over the page. */
	dialog: boolean;
	/** The row picked, the last of several: null with none. */
	row: { topLevel: boolean } | null;
}

/**
 * Whether a key press starts a rename: F2 alone, with a row that can be
 * renamed picked and the rows having the keys. With a modifier it is
 * something else's: Shift+F2 is the 3D view's stats overlay.
 */
export function renameKey(e: KeyPress, where: RenameWhere): boolean {
	if (!asks(e, PLACE.rename)) return false;
	if (!where.inTree || where.typing || where.dialog) return false;
	return where.row !== null && renameProblem(where.row.topLevel) === undefined;
}

/**
 * The name a finished field writes, or undefined where there is nothing to
 * write: the name it had. As typed otherwise, spaces and all, as Properties
 * takes it; one the place cannot hold, an empty one among them, is the
 * host's to refuse, in the words it refuses Properties'.
 */
export function renamedTo(was: string, typed: string): string | undefined {
	return typed === was ? undefined : typed;
}
