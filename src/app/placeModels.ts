/**
 * Model files dragged in from the computer, onto DataModel's rows or the 3D
 * view. The tree puts them in the place; a file dropped on the 3D view with
 * no tree mounted waits for one, as Insert Object does (`insertObject.ts`).
 */

import { isModelFile } from "../core/rbx/modelName.js";
import { INSERT_WAIT, type InsertAim, type InsertUnder } from "./insertObject.js";
import { showToast } from "./Toast.jsx";

/** What a file picker offers: iPadOS greys out a type it does not know, so any binary too. */
export const MODEL_FILES = ".rbxm,.rbxmx,application/octet-stream";

/** Whether a drag carries files, which is all it says until it is dropped. */
export const carriesFiles = (data: DataTransfer | null): boolean =>
	data?.types.includes("Files") ?? false;

/** The models among dropped or picked files, saying so where there are none. */
export function modelsAmong(files: Iterable<File> | null | undefined): File[] {
	const all = [...(files ?? [])];
	const models = all.filter((file) => isModelFile(file.name));
	if (all.length > 0 && models.length === 0)
		showToast({
			title: `${all[0].name} is not a model`,
			detail: "A place takes .rbxm and .rbxmx files.",
			tone: "warn",
		});
	return models;
}

/**
 * Where the middle of a model goes, in front of the camera: `inFront`, given
 * its size. Null with no parts in it or no view, and it stays where the file
 * has it. The reader is loaded when it is first needed.
 */
export async function modelSpot(
	bytes: Uint8Array,
	fileName: string,
	inFront?: (size: readonly number[]) => Promise<number[] | null>,
): Promise<number[] | null> {
	if (!inFront) return null;
	try {
		const { modelBox, readModel } = await import("../core/rbx/model.js");
		const box = modelBox(readModel(bytes, fileName, "binary").tree);
		return box && (await inFront(box.size));
	} catch {
		// The host reads it too, and says what is wrong with it.
		return null;
	}
}

/**
 * Puts models in Workspace, or in the instance `under` names (the 3D view's
 * menu for what is picked), on what `aim` meets where it is given (the 3D
 * view's menus): false where it cannot yet, its place not read.
 */
export type ModelTaker = (files: File[], aim?: InsertAim, under?: InsertUnder) => boolean;

/** Models waiting for a tree. */
interface Offer {
	files: File[];
	aim?: InsertAim;
	under?: InsertUnder;
}

let taker: ModelTaker | null = null;
let pending: (Offer & { at: number }) | null = null;

/** DataModel's tree takes models: set while one is mounted, until the returned function. */
export function setModelTaker(take: ModelTaker): () => void {
	taker = take;
	return () => {
		if (taker === take) taker = null;
	};
}

/**
 * Models dropped on the 3D view, or picked from its menus' Insert model…
 * (`aim`, and `under` from the menu for what is picked): put in now, or kept
 * for a tree the caller brings out.
 */
export function offerModels(
	files: File[],
	now = Date.now(),
	aim?: InsertAim,
	under?: InsertUnder,
): "taken" | "waiting" {
	if (taker?.(files, aim, under)) {
		pending = null;
		return "taken";
	}
	pending = { files, at: now, ...(aim ? { aim } : {}), ...(under ? { under } : {}) };
	return "waiting";
}

/** The models waiting for a tree to read the place, taken once; none past `INSERT_WAIT`. */
export function takePendingModels(now = Date.now()): Offer | null {
	const held = pending;
	pending = null;
	if (!held || now - held.at > INSERT_WAIT) return null;
	return {
		files: held.files,
		...(held.aim ? { aim: held.aim } : {}),
		...(held.under ? { under: held.under } : {}),
	};
}
