/**
 * The entries DataModel's row menu and the 3D view's menu share, for what
 * is picked in the place. What each does is `placeActions.ts`.
 */

import type { IconName } from "./icons.jsx";

/** An action the two menus share. */
export type InstanceAction =
	| "properties"
	| "duplicate"
	| "duplicateInPlace"
	| "tile"
	| "group"
	| "groupFolder"
	| "ungroup"
	| "copyJson"
	| "save"
	| "delete";

/** One shared entry: what it reads as, and which action it runs. */
export interface InstanceActionEntry {
	label: string;
	icon: IconName;
	action: InstanceAction;
	danger?: boolean;
	/** The 3D view's tooltip. */
	title?: string;
}

/** Shows the instance in Properties and brings the panel out, as a double-click does. */
export const PROPERTIES_ENTRY: InstanceActionEntry = {
	label: "Properties",
	icon: "vpProperties",
	action: "properties",
	title: "Show it in Properties",
};
/** A copy above the original, where it can be seen: see `placeDuplicate.ts`. */
export const DUPLICATE_ENTRY: InstanceActionEntry = {
	label: "Duplicate",
	icon: "duplicate",
	action: "duplicate",
	title: "A copy above it",
};
/** Studio's Duplicate: the copy is where the original is. */
export const DUPLICATE_IN_PLACE_ENTRY: InstanceActionEntry = {
	label: "Duplicate in place",
	icon: "duplicate",
	action: "duplicateInPlace",
	title: "A copy exactly where it is",
};
/** Copies as a line, a grid, stairs or a ring, tried in the 3D view first: see `placeTile.ts`. */
export const TILE_ENTRY: InstanceActionEntry = {
	label: "Tiled duplicates…",
	icon: "tile",
	action: "tile",
	title: "Copies in a line, a grid, stairs or a ring",
};
/** What is picked put in one new Model: see `placeGroup.ts`. */
export const GROUP_ENTRY: InstanceActionEntry = {
	label: "Group",
	icon: "vpGroup",
	action: "group",
	title: "Put what is picked in a new Model (Ctrl+G)",
};
export const GROUP_FOLDER_ENTRY: InstanceActionEntry = {
	label: "Group as Folder",
	icon: "newFolder",
	action: "groupFolder",
	title: "Put what is picked in a new Folder (Ctrl+Alt+G)",
};
/** Offered where everything picked is a Model or a Folder. */
export const UNGROUP_ENTRY: InstanceActionEntry = {
	label: "Ungroup",
	icon: "vpUngroup",
	action: "ungroup",
	title: "Take what is in it out, and remove it (Ctrl+U)",
};
/** Group, Group as Folder and, where it `ungroups`, Ungroup. */
export const groupEntries = (ungroups: boolean): InstanceActionEntry[] => [
	GROUP_ENTRY,
	GROUP_FOLDER_ENTRY,
	...(ungroups ? [UNGROUP_ENTRY] : []),
];
/** Studio's Copy as JSON, which a paste in Studio takes. */
export const COPY_JSON_ENTRY: InstanceActionEntry = {
	label: "Copy as JSON",
	icon: "copy",
	action: "copyJson",
	title: "Copy it as Studio's Copy as JSON does, to paste into Studio",
};
/** The picked instances as a .rbxm, downloaded. */
export const SAVE_MODEL_ENTRY: InstanceActionEntry = {
	label: "Save as model…",
	icon: "save",
	action: "save",
	title: "Save it, and everything in it, as a .rbxm file",
};
export const DELETE_ENTRY: InstanceActionEntry = {
	label: "Delete",
	icon: "remove",
	action: "delete",
	danger: true,
};

/**
 * The 3D view's menu, in its sections: DataModel's row menu has the same
 * entries among its own. `ungroups`: everything picked is a Model or a Folder.
 */
export function viewMenu(ungroups: boolean): InstanceActionEntry[][] {
	return [
		[PROPERTIES_ENTRY],
		[DUPLICATE_ENTRY, DUPLICATE_IN_PLACE_ENTRY, TILE_ENTRY],
		groupEntries(ungroups),
		[COPY_JSON_ENTRY, SAVE_MODEL_ENTRY],
		[DELETE_ENTRY],
	];
}
