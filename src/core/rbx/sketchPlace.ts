/** The sketch's Folder (`sketchFolder.ts`) put in a place, in the stead of an earlier one, or taken out whole. */

import type { RbxDocument, RbxInstance } from "./dom.js";
import { readRbx } from "./index.js";
import { parentProblem } from "./instanceRules.js";
import { changeInstances } from "./instances.js";
import { isSketchFolder, othersIn } from "./sketchFolder.js";

/** The sketch's Folders in `doc`, one inside another counted once. */
export function sketchFolders(doc: RbxDocument): RbxInstance[] {
	const found = doc.instances.filter(isSketchFolder);
	const all = new Set(found);
	const within = (inst: RbxInstance): boolean =>
		inst.parent !== null && (all.has(inst.parent) || within(inst.parent));
	return found.filter((inst) => !within(inst));
}

/**
 * `bytes` with `folder` last in Workspace and no other Folder of a sketch, or
 * with null just without those. What somebody put in one of them themselves is
 * kept, where that Folder was. Nothing else of the place is changed. Throws
 * `RbxError` where it cannot be written so.
 */
export function withSketchFolder(bytes: Uint8Array, folder: RbxInstance | null): Uint8Array {
	const doc = readRbx(bytes);
	const old = sketchFolders(doc);
	const workspace = doc.roots.find(({ className }) => className === "Workspace");
	const makes = folder && workspace ? [folder] : [];
	if (old.length === 0 && makes.length === 0) return bytes;
	const others = old.flatMap((one) =>
		othersIn(one).flatMap((inst) => {
			const { parent } = one;
			if (!parent || parentProblem(inst.className, parent.className)) return [];
			return [{ item: inst.ref!, parent: parent.ref! }];
		}),
	);
	return changeInstances(
		bytes,
		{
			kind: "arrange",
			makes,
			puts: [...others, ...makes.map((_, made) => ({ item: { made }, parent: workspace!.ref! }))],
			removes: old.map(({ ref }) => ref!),
			fresh: true,
		},
		{ doc },
	).bytes;
}
