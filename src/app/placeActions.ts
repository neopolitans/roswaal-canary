/**
 * What is done to instances picked in the place, from DataModel's row
 * menu or the 3D view's: the menus share these entries and these actions.
 *
 * Copy as JSON and Save as RBXM need only the place's version and the
 * instances' numbers, so either menu runs them itself. Delete, Duplicate, the
 * Groups, Hierarchy's and Properties are the tree's: it asks before a
 * deletion, sends a change through the queue as one step to undo, holds what
 * is picked, and opens Properties. The tree registers them here while it is
 * mounted (`setPlaceActor`). The 3D view's request waits for a tree to mount
 * and read the place, as Insert Object does (`insertObject.ts`).
 */

import { errorMessage } from "../core/errorMessage.js";
import { api } from "./api.js";
import type { HierarchyAction } from "./hierarchySelect.js";
import { INSERT_WAIT } from "./insertObject.js";
import type { GroupAction } from "./placeGroup.js";
import type { ShapesMake } from "./placeShapes.js";
import type { TileMade } from "./placeTile.js";
import { showToast } from "./Toast.jsx";
import { download } from "./zip.js";

// -- run by either menu ------------------------------------------------------------

/** The rows at `indexes` as a model file, downloaded. */
export async function saveModelFile(stamp: string, indexes: number[]): Promise<void> {
	try {
		const made = await api.placeModel(stamp, indexes);
		const file = `${made.name.replace(/[^\w .()-]+/g, "-").trim() || "Model"}.rbxm`;
		download(new Blob([made.data]), file);
		if (made.leftOut.length)
			showToast({
				title: `Saved **${file}**`,
				detail: `Not in it, as Roswaal does not read these kinds of property: ${made.leftOut.join(", ")}.`,
				tone: "warn",
			});
	} catch (err) {
		showToast({ title: "The model was not saved", detail: errorMessage(err), tone: "warn" });
	}
}

/**
 * Writes text to the clipboard that is not ready yet. Called within the tap
 * or click that asked: Safari lets a page write only while that gesture is
 * fresh, so the text goes over as a promise in a ClipboardItem, which it
 * waits on. A browser that refuses a promise has it written once it is ready.
 * Rejects with `made`'s own error where the text could not be made.
 */
export async function copyWhenReady(made: Promise<string>): Promise<void> {
	const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
	if (typeof ClipboardItem !== "undefined" && typeof clipboard?.write === "function") {
		try {
			const blob = made.then((text) => new Blob([text], { type: "text/plain" }));
			await clipboard.write([new ClipboardItem({ "text/plain": blob })]);
			return;
		} catch {
			// Refused, or the text failed: written below, or `made`'s error thrown there.
		}
	}
	const text = await made;
	if (typeof clipboard?.writeText === "function") {
		await clipboard.writeText(text);
		return;
	}
	// Not a secure context (a daemon reached over plain http): the old way.
	const area = document.createElement("textarea");
	area.value = text;
	area.setAttribute("readonly", "");
	area.style.position = "fixed";
	area.style.opacity = "0";
	document.body.append(area);
	area.select();
	const copied = document.execCommand("copy");
	area.remove();
	if (!copied) throw new Error("The browser did not let the page copy.");
}

/**
 * The instances at `indexes`, at version `stamp`, copied as Studio's Copy as
 * JSON writes them. Call within the tap or click that asked (see
 * `copyWhenReady`). Says what it copied, and what it left out.
 */
export async function copyPlaceJson(stamp: string, indexes: number[]): Promise<void> {
	const asked = api.placeJson(stamp, indexes);
	try {
		await copyWhenReady(asked.then((made) => made.text));
		const { leftOut } = await asked;
		const what = indexes.length === 1 ? "Copied as JSON" : `${indexes.length} copied as JSON`;
		showToast(
			leftOut.length
				? {
						title: what,
						detail: `Left out, as JSON does not carry them: ${leftOut.join(", ")}.`,
						tone: "warn",
					}
				: { title: what, detail: "Paste it into Roblox Studio's Explorer.", icon: "copy" },
		);
	} catch (err) {
		showToast({ title: "Nothing was copied", detail: errorMessage(err), tone: "warn" });
	}
}

// -- run by the tree -----------------------------------------------------------------

/**
 * Delete or Properties for `indexes`, numbered as the place's version
 * `stamp` numbers them: false where the tree cannot yet, its place not read.
 */
export type PlaceActor = (request: TreeRequest) => boolean;

export interface TreeRequest {
	action:
		| "delete"
		| "rename"
		| "duplicate"
		| "duplicateInPlace"
		| "tile"
		| "shapes"
		| "forgetShape"
		| GroupAction
		| HierarchyAction
		| "properties";
	stamp: string;
	indexes: number[];
	/** What a tiling makes, and hears whether it was made: see `placeTile.ts`. */
	tile?: TileMade;
	/** And shapes drawn: see `placeShapes.ts`. `indexes` are those they replace, or none. */
	shapes?: ShapesMake;
	done?: (made: boolean) => void;
}

let actor: PlaceActor | null = null;
let pending: { request: TreeRequest; at: number } | null = null;

/** DataModel's tree runs Delete and Properties: set while one is mounted, until the returned function. */
export function setPlaceActor(run: PlaceActor): () => void {
	actor = run;
	return () => {
		if (actor === run) actor = null;
	};
}

/**
 * Delete or Properties asked for from the 3D view: run now, or waiting for a
 * tree to mount and read the place ("waiting"), which the caller brings out.
 * A second request while one waits replaces it.
 */
export function requestTreeAction(request: TreeRequest, now = Date.now()): "done" | "waiting" {
	if (actor?.(request)) {
		pending = null;
		return "done";
	}
	pending?.request.done?.(false);
	pending = { request, at: now };
	return "waiting";
}

/** Lets go of `request` where it still waits; answers whether it did. */
export function dropTreeAction(request: TreeRequest): boolean {
	if (pending?.request !== request) return false;
	pending = null;
	return true;
}

/** The request waiting for a tree to read the place, taken once; none past `INSERT_WAIT`. */
export function takePendingTreeAction(now = Date.now()): TreeRequest | null {
	const was = pending;
	pending = null;
	if (was && now - was.at <= INSERT_WAIT) return was.request;
	was?.request.done?.(false);
	return null;
}

/** Whether a tree is mounted to run Delete and Properties: then it hears the Delete key itself. */
export function hasPlaceActor(): boolean {
	return actor !== null;
}
