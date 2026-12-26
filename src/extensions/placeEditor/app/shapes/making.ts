/**
 * Make, as the 3D view asks for it.
 *
 * Until `app/placeShapes.ts` is here (`local/shapes-make`), nothing is made:
 * the shapes stay as they are.
 */

import { showToast } from "../../../../app/Toast.jsx";
import type { ShapesMade } from "./session.js";

/** Makes them in the version `stamp` of the place. Resolves to whether they were made. */
export async function sendShapes(
	_stamp: string,
	_made: ShapesMade,
	_wanted?: () => void,
): Promise<boolean> {
	showToast({ title: "Nothing was made", detail: "Make is not in this build yet.", tone: "warn" });
	return false;
}
