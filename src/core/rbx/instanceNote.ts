/**
 * An instance change with a note of what it was, for whoever keeps something
 * worked out from the place it was made from: the 3D view's scene is changed
 * where the place was, rather than built again (`sceneKeep.ts`).
 *
 * The note is by the bytes written, as a checked property write's is
 * (`takeChecked`): the host loads those bytes next, and asks then.
 */

import type { RbxInstance } from "./dom.js";
import {
	type InstanceChange,
	type InstanceRef,
	type KeptDocument,
	changeInstances as made,
} from "./instances.js";

/** What one `changeInstances` did, and to which bytes. */
export interface InstanceNote {
	/** The place it was made from: the very bytes. */
	from: Uint8Array;
	kind: InstanceChange["kind"];
	/** The instance a deletion took, with everything in it, by its referent in `from`. */
	removed?: InstanceRef;
	/** The instances it left where they were or put elsewhere with another value. */
	edited?: readonly RbxInstance[];
}

let noted: { bytes: Uint8Array; note: InstanceNote } | null = null;

/** `changeInstances` of `instances.ts`, noted for `takeInstanceNote`. */
export function changeInstances(
	bytes: Uint8Array,
	change: InstanceChange,
	kept?: KeptDocument,
): ReturnType<typeof made> {
	const out = made(bytes, change, kept);
	noted = {
		bytes: out.bytes,
		note: {
			from: bytes,
			kind: change.kind,
			...(change.kind === "delete" ? { removed: change.target } : {}),
			...(out.edited ? { edited: out.edited } : {}),
		},
	};
	return out;
}

/** What the change that wrote exactly these bytes was, once; undefined for any others. */
export function takeInstanceNote(bytes: Uint8Array): InstanceNote | undefined {
	if (noted?.bytes !== bytes) return undefined;
	const { note } = noted;
	noted = null;
	return note;
}
