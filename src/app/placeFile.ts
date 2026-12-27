/**
 * Which file the place's panels, history and 3D view are of: the project's
 * place, or a model file open in a tab by itself (`.rbxm`, `.rbxmx`).
 *
 * A model file is edited as a place with nothing else in it, by everything
 * that edits the place (`core/rbx/modelPlace.ts`). What must never be mixed
 * is which file a change is of, so that is not asked of the tab in front: a
 * version names its file (`stampFile`), every change names the version it is
 * made on, and the key its undo, its queue and its unsaved mark go by is made
 * from that. The tab in front only says what is shown.
 */

import type { PlaceOutline } from "../core/rbx/browse.js";
import { isModelFile, stampFile } from "../core/rbx/modelName.js";
import { api } from "./api.js";

export { isModelFile, stampFile };

/** The model file `file` is, or null for the project's place. */
export const modelOf = (file: string | null | undefined): string | null =>
	file && isModelFile(file) ? file : null;

/** What `file`'s history and queue go by: the project, for its place, and the project and the file for a model. */
export function placeKey(file: string | null | undefined): string {
	return placeKeyIn(api.projectRoot() ?? "", file);
}
/** The same in the project `root`, whichever is open. */
export function placeKeyIn(root: string, file: string | null | undefined): string {
	const model = modelOf(file);
	return model === null ? root : `${root}\0${model}`;
}

/** `placeKey`, of the file a version is of: what a change made on that version goes by. */
export const placeKeyAt = (stamp: string): string => placeKey(stampFile(stamp));

/** Whether a version is one of `model`'s, or with null one of the project's place. */
export const isVersionOf = (stamp: string, model: string | null): boolean =>
	modelOf(stampFile(stamp)) === model;

/**
 * Whether the row at `index` is the file itself and not an instance: a
 * model's stand-in for Workspace, which nothing picks, names or changes.
 */
export const isFileRow = (
	outline: Pick<PlaceOutline, "model"> | null | undefined,
	index: number,
): boolean => outline?.model === true && index === 0;
