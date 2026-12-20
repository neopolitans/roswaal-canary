/**
 * Insert Object, as Studio's Ctrl+I: `Ctrl` + `I`, `Cmd` + `I` on a Mac,
 * opens Add Child… under the instance picked, or under Workspace with none
 * picked. A part or a Model made from it goes in front of the 3D view's
 * camera (the Place Editor's insertSpot.ts) rather than at the origin.
 *
 * Only where the place has the keys: the last click or focus went to
 * DataModel's rows or the 3D view, and not into a field, a dialog, the code
 * editor or a graph. Not on a touch screen, which has the Add buttons.
 *
 * Apart from the panel that runs it, so each decision can be tested without
 * a page.
 */

import { defaultsOf } from "../core/rbx/classDefaults.js";
import { isSubclassOf } from "../core/roblox.js";
import type { KeyPress } from "./keys.js";

/** Where a click or focus gives Insert Object the keys: DataModel's rows, the 3D view and its bar. */
export const INSERT_SURFACES = ".place-browser, .viewport, .vp-dock";

/** Whether `target` is in one of `INSERT_SURFACES`: Properties, beside the rows, is not. */
export function inInsertSurface(target: EventTarget | null): boolean {
	const element = typeof Element !== "undefined" && target instanceof Element ? target : null;
	return Boolean(element?.closest(INSERT_SURFACES) && !element.closest(".place-properties"));
}

/** Where the key was pressed, for whether it inserts. */
export interface InsertWhere {
	/** The last click or focus went to one of `INSERT_SURFACES`, and the page is in front. */
	inSurface: boolean;
	/** In a field that takes typing: see `isTextEntry`. */
	typing: boolean;
	/** A dialog is open over the page. */
	dialog: boolean;
	/** A touch screen: its Add buttons insert. */
	touch: boolean;
}

/** Whether a key press is Insert Object's: `I` with Ctrl or Cmd alone, where the place has the keys. */
export function insertKey(e: KeyPress, where: InsertWhere): boolean {
	if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "i")
		return false;
	return where.inSurface && !where.typing && !where.dialog && !where.touch;
}

/**
 * The instance Insert Object adds to: the one picked, the last of several
 * (the one Properties shows), or Workspace with none. Null where there is
 * neither. `nodes` are the outline's rows, each with its parent third.
 */
export function insertParent(
	nodes: readonly (readonly [number, string, number, ...unknown[]])[],
	classOf: (index: number) => string,
	picked: number | null,
): number | null {
	if (picked !== null && nodes[picked]) return picked;
	const workspace = nodes.findIndex((n, i) => n[2] === -1 && classOf(i) === "Workspace");
	return workspace === -1 ? null : workspace;
}

/** Whether a new instance of `className` is put in front of the camera: a part, or a Model by its pivot. */
export function placedInFront(className: string): boolean {
	return (
		isSubclassOf(className, "BasePart") ||
		(isSubclassOf(className, "Model") && !isSubclassOf(className, "WorldRoot"))
	);
}

/** A new `className`'s size, X Y Z, as it is made (`classDefaults.ts`): a point for a Model, 4 by 1 by 2 unknown. */
export function insertSize(className: string): number[] {
	if (!isSubclassOf(className, "BasePart")) return [0, 0, 0];
	const size = defaultsOf(className).get("size")?.value;
	return Array.isArray(size) && size.length === 3 ? [...(size as number[])] : [4, 1, 2];
}
