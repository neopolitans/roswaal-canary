/** The sketch's Folder (`sketchFolder.ts`) put in a place, in the stead of an earlier one, or taken out whole. */

import type { RbxDocument, RbxInstance } from "./dom.js";
import { takeReadBack } from "./edit.js";
import { readRbx } from "./index.js";
import { parentProblem } from "./instanceRules.js";
import { changeInstances, type InstanceChange } from "./instances.js";
import { isSketchFolder, othersIn } from "./sketchFolder.js";

/** A file, and the reading of it where there is one. */
export interface ReadFile {
	bytes: Uint8Array;
	doc?: RbxDocument;
}

/**
 * The file with `change` made, and the reading that checked it, for whoever
 * asks more of that file. A change leaves it to be taken; left where it was, a
 * whole second reading of the place stayed in memory after an export (28 Dec
 * 2026).
 */
function changed(bytes: Uint8Array, change: InstanceChange, doc: RbxDocument): ReadFile {
	const out = changeInstances(bytes, change, { doc }).bytes;
	return { bytes: out, doc: takeReadBack(out) };
}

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
 * `RbxError` where it cannot be written so. `goes`: which of the others do,
 * where not all of them.
 */
export function withSketchFolder(
	bytes: Uint8Array,
	folder: RbxInstance | null,
	goes: (other: RbxInstance) => boolean = () => true,
): Uint8Array {
	return readWithSketch({ bytes }, folder, goes).bytes;
}

/** The same, of a file read already, whose reading is changed with it: nobody else's. */
export function readWithSketch(
	{ bytes, doc = readRbx(bytes) }: ReadFile,
	folder: RbxInstance | null,
	goes: (other: RbxInstance) => boolean = () => true,
): ReadFile {
	const old = sketchFolders(doc).filter(goes);
	const workspace = doc.roots.find(({ className }) => className === "Workspace");
	const makes = folder && workspace ? [folder] : [];
	if (old.length === 0 && makes.length === 0) return { bytes, doc };
	const others = old.flatMap((one) =>
		othersIn(one).flatMap((inst) => {
			const { parent } = one;
			if (!parent || parentProblem(inst.className, parent.className)) return [];
			return [{ item: inst.ref!, parent: parent.ref! }];
		}),
	);
	return changed(
		bytes,
		{
			kind: "arrange",
			makes,
			puts: [...others, ...makes.map((_, made) => ({ item: { made }, parent: workspace!.ref! }))],
			removes: old.map(({ ref }) => ref!),
			fresh: true,
		},
		doc,
	);
}

/** Whether the Folder is the place's own sketch, and not one in a Model. */
export const isPlacesOwn = ({ parent }: RbxInstance): boolean => parent?.className === "Workspace";

/** `bytes`, a model file, with each of `folders` in the instance at its place among those at the top, null for none there. */
export function withSketchesIn(
	bytes: Uint8Array,
	folders: readonly (RbxInstance | null)[],
	goes: (other: RbxInstance) => boolean,
): Uint8Array {
	let out = bytes;
	folders.forEach((folder, i) => {
		if (!folder) return;
		const doc = readRbx(out);
		const top = doc.roots[i];
		const old = sketchFolders(doc).filter((one) => isIn(one, top) && goes(one));
		out = changed(
			out,
			{
				kind: "arrange",
				makes: [folder],
				puts: [
					...old.flatMap((one) =>
						othersIn(one).flatMap((inst) =>
							parentProblem(inst.className, one.parent!.className)
								? []
								: [{ item: inst.ref!, parent: one.parent!.ref! }],
						),
					),
					{ item: { made: 0 }, parent: top.ref! },
				],
				removes: old.map(({ ref }) => ref!),
				fresh: true,
			},
			doc,
		).bytes;
	});
	return out;
}
const isIn = (inst: RbxInstance, top: RbxInstance): boolean =>
	inst.parent !== null && (inst.parent === top || isIn(inst.parent, top));
