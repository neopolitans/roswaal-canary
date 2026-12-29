/**
 * What DataModel's row menu holds, and what its Insert… picker offers
 * under an instance: the engine's classes that go there, and Roswaal's own
 * (`roswaalObjects.ts`) where the instance is one they are offered under.
 * That is by its class, or, for a Roswaal object, by the Roswaal class it is
 * shown as (`shownAs`): an SSREffect is a Folder, and takes what a Folder
 * does and SSRMaterialProperties besides.
 *
 * A Roswaal class is picked as a class is, from the one list, so there is one
 * place to look for what an instance may hold. What is made of it is not a
 * class's instance: it is a Folder Roswaal tags, made whole by the server in
 * one step, and its line under the list says so.
 *
 * Apart from the panel that draws them, so each can be tested without a page.
 */

import { addableClasses, parentProblem } from "../core/rbx/instanceRules.js";
import { roswaalClassesFor } from "../core/rbx/roswaalEdit.js";
import type { RoswaalClass } from "../core/rbx/roswaalObjects.js";
import { classGroup, isInstanceClass } from "../core/roblox.js";
import type { PlaceInstanceChange } from "./api.js";
import type { IconName } from "./icons.jsx";
import {
	BRUSH_TIP_ENTRY,
	COPY_JSON_ENTRY,
	DELETE_ENTRY,
	DUPLICATE_ENTRY,
	DUPLICATE_IN_PLACE_ENTRY,
	EDIT_MODEL_ENTRY,
	EDIT_SHAPE_ENTRY,
	groupEntries,
	HIERARCHY_ENTRY,
	type InstanceAction,
	type InstanceSubmenu,
	ISOLATE_ENTRY,
	RENAME_ENTRY,
	SAVE_MODEL_ENTRY,
	TILE_ENTRY,
} from "./instanceMenu.js";
import { serviceGroup } from "./servicePicker.js";
import { classDetail } from "./ValuePicker.jsx";

/**
 * The Roswaal class a picked `value` names under a `parentClass`, with the
 * Roswaal objects preference `on`: undefined for anything else, which is an
 * engine class or a name typed by hand. A name the engine has too is the
 * engine's, so a class Roblox adds later is never shadowed here.
 */
export function roswaalChoice(
	value: string,
	parentClass: string,
	on: boolean,
	shownAs?: string,
): RoswaalClass | undefined {
	if (!on || isInstanceClass(value)) return undefined;
	return roswaalClassesFor(shownAs ?? parentClass).find((known) => known.name === value);
}

/** Every name Insert… lists under a `parentClass`, by name: with `on` off, the engine's classes alone. */
export function addChoices(parentClass: string, on: boolean, shownAs?: string): string[] {
	const classes = addableClasses().filter((name) => !parentProblem(name, parentClass));
	if (!on) return classes;
	const own = roswaalClassesFor(shownAs ?? parentClass)
		.map((known) => known.name)
		.filter((name) => !isInstanceClass(name));
	return own.length === 0 ? classes : [...classes, ...own].sort();
}

/**
 * The heading a choice sits under. A Roswaal class has no family to sit
 * under, so it takes the purpose of the service it does something within:
 * SSREffect, drawn inside Lighting, is under Lighting and sky.
 */
export function addGroup(
	value: string,
	parentClass: string,
	on: boolean,
	shownAs?: string,
): string {
	const own = roswaalChoice(value, parentClass, on, shownAs);
	return own
		? serviceGroup(own.insideWithin?.[shownAs ?? parentClass] ?? own.appliesWithin)
		: classGroup(value);
}

/** The line under the list for a choice: a class's chain, or what a Roswaal class is made as. */
export function addDetail(
	value: string,
	parentClass: string,
	on: boolean,
	shownAs?: string,
): string {
	const own = roswaalChoice(value, parentClass, on, shownAs);
	return own ? `${own.name} › Roswaal object (Folder)` : classDetail(value);
}

/**
 * The change that adds what was picked to the instance at `index`. `at`,
 * for Insert Object, is where a part or a Model goes; a Roswaal object has
 * nowhere to go.
 */
export function addChange(
	index: number,
	value: string,
	parentClass: string,
	on: boolean,
	shownAs?: string,
	at?: number[] | null,
): PlaceInstanceChange {
	const own = roswaalChoice(value, parentClass, on, shownAs);
	return own
		? { kind: "add", index, roswaal: own.name }
		: { kind: "add", index, className: value, name: value, ...(at ? { at } : {}) };
}

/**
 * `change` as it is sent with Number repeated names `on`: an add, a
 * duplicate or a group asks the host to number what it makes where a sibling has its
 * name. Any other change, and every one with the setting off, as it is.
 */
export function numberedChange(change: PlaceInstanceChange, on: boolean): PlaceInstanceChange {
	return on && (change.kind === "add" || change.kind === "duplicate" || change.kind === "group")
		? { ...change, numbered: true }
		: change;
}

/** One entry of a row's menu: what it reads as, and which of the panel's actions it runs. */
export interface RowMenuEntry {
	label: string;
	icon: IconName;
	action: "openScript" | "add" | "insert" | "pin" | "rename" | InstanceAction;
	danger?: boolean;
	title?: string;
}

/** What a double-tap on a script does, for whoever looks for it here. */
const OPEN_SCRIPT_ENTRY: RowMenuEntry = {
	label: "Open Script",
	icon: "graph",
	action: "openScript",
	title: "Its graph, made for it where it has none",
};
const ADD_ENTRY: RowMenuEntry = { label: "Insert…", icon: "plus", action: "add" };
const INSERT_ENTRY: RowMenuEntry = {
	label: "Insert Model…",
	icon: "folderOpen",
	action: "insert",
};

/** The menu of a model file's own row, at the top of its tree: what goes at the top of the file. */
export const FILE_ROW_MENU: readonly RowMenuEntry[] = [
	{ ...ADD_ENTRY, label: "Insert…" },
	INSERT_ENTRY,
];

/**
 * A DataModel row's menu, in its sections. Whatever is added, Roswaal's own
 * too, is added through Insert…, so the menu is the same on every row.
 * `canPin` is whether the panel has windows to pin an instance in, and
 * `ungroups` whether everything picked is a Model or a Folder, and `shape`
 * whether all of it was made in Shapes, and `tip` whether it is all parts and
 * Models, and `script` whether it is one script. The Duplicates, Hierarchy, the Groups, Isolate, Edit as RBXM, Save as RBXM, Copy as JSON and Delete
 * are the 3D view's menu's entries too (`instanceMenu.ts`).
 */
export function rowMenu(
	canPin: boolean,
	ungroups: boolean,
	shape = false,
	tip = false,
	script = false,
): (RowMenuEntry | InstanceSubmenu)[][] {
	const pin: RowMenuEntry[] = canPin
		? [{ label: "Pin in a window", icon: "pin", action: "pin" }]
		: [];
	return [
		[
			...(script ? [OPEN_SCRIPT_ENTRY] : []),
			...(shape ? [EDIT_SHAPE_ENTRY] : []),
			ADD_ENTRY,
			...pin,
			RENAME_ENTRY,
			DUPLICATE_ENTRY,
			DUPLICATE_IN_PLACE_ENTRY,
			TILE_ENTRY,
		],
		[HIERARCHY_ENTRY, ...groupEntries(ungroups)],
		[
			INSERT_ENTRY,
			ISOLATE_ENTRY,
			...(tip ? [BRUSH_TIP_ENTRY] : []),
			EDIT_MODEL_ENTRY,
			SAVE_MODEL_ENTRY,
			COPY_JSON_ENTRY,
		],
		[DELETE_ENTRY],
	];
}
