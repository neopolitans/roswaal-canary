/**
 * An adornment's Adornee where the file sets none: Roswaal's own help, not
 * Roblox's. In a game an adornment with no Adornee draws nothing; Roswaal's
 * 3D view draws it round its parent, where the parent is something it could
 * be set to, so one added under a part shows at once. Nothing is written for
 * it: setting Adornee replaces it, and clearing Adornee brings it back.
 *
 * The parent is adorned where it is a BasePart, or a Model (not Workspace)
 * for the classes whose Adornee takes one. SurfaceSelection, Handles and
 * ArcHandles take only a BasePart (PartAdornment's Adornee).
 */

import { isSubclassOf } from "../roblox.js";
import type { RbxInstance } from "./dom.js";

/** The classes with an Adornee the 3D view draws, and so adorns the parent of. */
export const AUTO_ADORNEE_CLASSES: ReadonlySet<string> = new Set([
	"SelectionBox",
	"SelectionSphere",
	"SurfaceSelection",
	"BoxHandleAdornment",
	"ConeHandleAdornment",
	"CylinderHandleAdornment",
	"SphereHandleAdornment",
	"LineHandleAdornment",
	"Handles",
	"ArcHandles",
]);

/** Those whose Adornee is a BasePart, never a Model. */
const PARTS_ONLY: ReadonlySet<string> = new Set(["SurfaceSelection", "Handles", "ArcHandles"]);

/** Whether an adornment of `className` could adorn an instance of `parent`'s class. */
export function adornsClass(className: string, parent: string): boolean {
	if (isSubclassOf(parent, "BasePart")) return true;
	if (PARTS_ONLY.has(className)) return false;
	// Workspace is a Model too, and is never one adornment's box.
	return isSubclassOf(parent, "Model") && !isSubclassOf(parent, "WorldRoot");
}

/**
 * What `inst` adorns for want of an Adornee: its parent, where it is one of
 * the classes above, sets no Adornee, and the parent can be adorned by it.
 * Undefined otherwise, as for any Adornee set, whatever it points at.
 */
export function autoAdornee(inst: RbxInstance): RbxInstance | undefined {
	if (!AUTO_ADORNEE_CLASSES.has(inst.className)) return undefined;
	if (inst.props.get("Adornee")?.value) return undefined;
	const parent = inst.parent;
	return parent && adornsClass(inst.className, parent.className) ? parent : undefined;
}
