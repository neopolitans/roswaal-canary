/**
 * The entries DataModel's row menu and the 3D view's menu share, for what
 * is picked in the place. What each does is `placeActions.ts`.
 */

import type { IconName } from "./icons.jsx";

/** An action the two menus share. */
export type InstanceAction = "properties" | "copyJson" | "save" | "delete";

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

/** The 3D view's menu, in its sections: DataModel's row menu has the same entries among its own. */
export function viewMenu(): InstanceActionEntry[][] {
	return [[PROPERTIES_ENTRY], [COPY_JSON_ENTRY, SAVE_MODEL_ENTRY], [DELETE_ENTRY]];
}
