/**
 * The entries DataModel's row menu and the 3D view's menu share, for what
 * is picked in the place. What each does is `placeActions.ts`.
 */

import { hint } from "./actions/keys.js";
import { PLACE, VIEW } from "./actions/place.js";
import type { HierarchyAction } from "./hierarchySelect.js";
import type { IconName } from "./icons.jsx";
import type { MenuEntry } from "./menuModel.js";

/** An action the two menus share. */
export type InstanceAction =
	| "properties"
	| "rename"
	| "duplicate"
	| "duplicateInPlace"
	| "tile"
	| "group"
	| "groupFolder"
	| "ungroup"
	| "copyJson"
	| "isolate"
	| "save"
	| "editModel"
	| "editShape"
	| "brushTip"
	| "delete"
	| HierarchyAction;

/** One shared entry: what it reads as, and which action it runs. */
export interface InstanceActionEntry {
	label: string;
	icon: IconName;
	action: InstanceAction;
	danger?: boolean;
	/** The 3D view's tooltip. */
	title?: string;
}

/** Entries kept together under one, which opens them beside it: drawn without icons of their own. */
export interface InstanceSubmenu {
	label: string;
	icon: IconName;
	submenu: Omit<InstanceActionEntry, "icon">[];
}

/**
 * `entries` as the menu draws them, a submenu's too: `of` says what an
 * action runs, and why it cannot be chosen where it cannot.
 */
export function asMenuEntries<A extends string>(
	entries: readonly (SharedEntry<A | InstanceAction> | InstanceSubmenu)[],
	of: (action: A | InstanceAction) => Pick<MenuEntry, "run" | "disabled" | "title">,
): MenuEntry[] {
	const one = ({ action, ...entry }: SharedEntry<A | InstanceAction>): MenuEntry => ({
		...entry,
		...of(action),
	});
	return entries.map((entry) =>
		"submenu" in entry ? { ...entry, submenu: [{ entries: entry.submenu.map(one) }] } : one(entry),
	);
}

/** An entry of either menu, for an action of its own or a shared one. */
type SharedEntry<A> = Omit<InstanceActionEntry, "icon" | "action"> & {
	icon?: IconName;
	action: A;
};

/** Shows the instance in Properties and brings the panel out, as a double-click does. */
export const PROPERTIES_ENTRY: InstanceActionEntry = {
	label: "Properties",
	icon: "vpProperties",
	action: "properties",
	title: "Show it in Properties",
};
/** Its Name, typed over in its row or over the 3D view: see `placeRename.ts`. */
export const RENAME_ENTRY: InstanceActionEntry = {
	label: PLACE.rename.name,
	icon: "rename",
	action: "rename",
	title: hint("Type a new name", PLACE.rename),
};
/** A copy above the original, where it can be seen: see `placeDuplicate.ts`. */
export const DUPLICATE_ENTRY: InstanceActionEntry = {
	label: PLACE.duplicate.name,
	icon: "duplicate",
	action: "duplicate",
	title: hint("A copy above it", PLACE.duplicate),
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
	label: PLACE.group.name,
	icon: "vpGroup",
	action: "group",
	title: hint("Put what is picked in a new Model", PLACE.group),
};
export const GROUP_FOLDER_ENTRY: InstanceActionEntry = {
	label: PLACE.groupFolder.name,
	icon: "newFolder",
	action: "groupFolder",
	title: hint("Put what is picked in a new Folder", PLACE.groupFolder),
};
/** Offered where everything picked is a Model or a Folder. */
export const UNGROUP_ENTRY: InstanceActionEntry = {
	label: PLACE.ungroup.name,
	icon: "vpUngroup",
	action: "ungroup",
	title: hint("Take what is in it out, and remove it", PLACE.ungroup),
};
/** Picks what is in, or above, what is picked, in its place: see `hierarchySelect.ts`. */
export const HIERARCHY_ENTRY: InstanceSubmenu = {
	label: "Hierarchy",
	icon: "vpExplorer",
	submenu: [
		{ label: "Select Children", action: "selectChildren", title: "Everything directly inside" },
		{
			label: "Select All Descendants",
			action: "selectDescendants",
			title: "Everything inside, at any depth",
		},
		{ label: "Select Parent", action: "selectParent", title: "What it is in" },
		{
			label: "Select All Ancestors",
			action: "selectAncestors",
			title: "Everything it is in, up to the service",
		},
	],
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
	title: "Copy it as JSON, to paste into another place",
};
/** The picked instances alone in the 3D view, as their .rbxm would hold them: see `placeIsolate.ts`. */
export const ISOLATE_ENTRY: InstanceActionEntry = {
	label: VIEW.isolate.name,
	icon: "isolate",
	action: "isolate",
	title: hint("Show only this, on a grid", VIEW.isolate),
};
/** What is picked was made in Shapes: taken up there again. See `placeShapeAsk.ts`. */
export const EDIT_SHAPE_ENTRY: InstanceActionEntry = {
	label: "Edit shape",
	icon: "shapes",
	action: "editShape",
	title: "Change it in Sculpt",
};
/** What is picked laid along the lines of a new brush, in Shapes. */
export const BRUSH_TIP_ENTRY: InstanceActionEntry = {
	label: "Use as brush tip",
	icon: "shapesBrush",
	action: "brushTip",
	title: "Draw lines of it in Sculpt",
};
/** The picked instances as a .rbxm, downloaded. */
export const SAVE_MODEL_ENTRY: InstanceActionEntry = {
	label: "Save as RBXM…",
	icon: "save",
	action: "save",
	title: "Save it, and everything in it, as a model file (.rbxm)",
};
/** A copy of what is picked as a model file in the project, opened by itself: see `placeActions.ts`. */
export const EDIT_MODEL_ENTRY: InstanceActionEntry = {
	label: "Edit as RBXM",
	icon: "instance",
	action: "editModel",
	title: "Open a copy as a model file of its own",
};
export const DELETE_ENTRY: InstanceActionEntry = {
	label: PLACE.delete.name,
	icon: "remove",
	action: "delete",
	danger: true,
};

/**
 * The 3D view's menu, in its sections: DataModel's row menu has the same
 * entries among its own. `ungroups`: everything picked is a Model or a Folder.
 * `one`: one thing is picked, to rename. `shape`: all of it was made in Shapes.
 * `tip`: all of it is parts and Models.
 */
export function viewMenu(
	ungroups: boolean,
	one = true,
	shape = false,
	tip = false,
): (InstanceActionEntry | InstanceSubmenu)[][] {
	return [
		[...(shape ? [EDIT_SHAPE_ENTRY] : []), PROPERTIES_ENTRY, ...(one ? [RENAME_ENTRY] : [])],
		[DUPLICATE_ENTRY, DUPLICATE_IN_PLACE_ENTRY, TILE_ENTRY],
		[HIERARCHY_ENTRY, ...groupEntries(ungroups)],
		[
			ISOLATE_ENTRY,
			...(tip ? [BRUSH_TIP_ENTRY] : []),
			EDIT_MODEL_ENTRY,
			SAVE_MODEL_ENTRY,
			COPY_JSON_ENTRY,
		],
		[DELETE_ENTRY],
	];
}
