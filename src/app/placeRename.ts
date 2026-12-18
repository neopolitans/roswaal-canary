/**
 * Renaming an instance where it is listed in DataModel: F2 on the row picked,
 * as Studio's Explorer has it, or Rename in the row's menu. The name is
 * written as Properties writes a Name, so it is the same change and the same
 * step to undo.
 *
 * Apart from the panel that draws the field, so each decision can be tested
 * without a page.
 */

/**
 * Why a row cannot be renamed, or undefined if it can. `topLevel` is for one
 * at the top of the place: a service's Name is the service, and Properties
 * does not change it either.
 */
export function renameProblem(topLevel: boolean): string | undefined {
	return topLevel ? "A service keeps its name" : undefined;
}

/** Where a key was pressed, for whether it renames. */
export interface RenameWhere {
	/** The last click or focus went to DataModel's rows. */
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
export function renameKey(
	e: { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
	where: RenameWhere,
): boolean {
	if (e.key !== "F2" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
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
