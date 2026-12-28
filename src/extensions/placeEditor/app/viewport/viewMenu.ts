/**
 * The 3D view's menu for what is picked: opened by a touch held still and
 * let go, or a right-click with no drag. Its entries are DataModel's
 * (`instanceMenu.ts`); what decides what it is for is here, apart from the
 * controller, so it is tested without a page.
 *
 * The press picks what is under it first, as a click would, unless that is
 * picked already, or is in something that is: then what is picked stays
 * picked, as a right-click on a picked row in DataModel keeps the others.
 *
 * Its Add section adds in the picked instance the press was on, or the last
 * picked (`menuParent`): what it adds goes where the press was, on that part.
 *
 * On empty space, Terrain or the sky, the menu adds to Workspace instead
 * (`spaceMenuFor`): what it adds goes where the press was.
 */

import type { IconName } from "../../../../app/icons.jsx";
import type { InsertAim } from "../../../../app/insertObject.js";

/** The menu open over the view: for what is picked, for adding to Workspace, or for what is sketched there. */
export type ViewMenu = (PickedMenu | SpaceMenu | SketchedMenu) & {
	/** What is sketched where it was opened. */
	sketched?: { id: string; name: string };
};

/** The menu for a note or a drawing alone, while one sketches. */
export interface SketchedMenu {
	kind: "sketched";
	x: number;
	y: number;
	label: string;
	touch: boolean;
}

/** The menu for adding to Workspace, opened on empty space, Terrain or the sky. */
export interface SpaceMenu {
	kind: "space";
	x: number;
	y: number;
	/** The place's version it was opened on. */
	stamp: string;
	/** The ray through the press, as the camera was: what it adds is put on what it meets. */
	aim: InsertAim;
	label: string;
	touch: boolean;
}

/** The menu for what is picked. */
export interface PickedMenu {
	kind: "picked";
	/** Where it opens, in the page's CSS pixels: the finger, or the pointer. */
	x: number;
	y: number;
	/** The place's version its numbers are of. */
	stamp: string;
	/** What it is for: what is picked, the last picked last. */
	items: readonly number[];
	/** What a screen reader calls it: the one picked, or how many are. */
	label: string;
	/**
	 * What Alt and a click would pick at the press instead, where that is not
	 * what is picked: the part, or one Model further in. A long press picked
	 * that before the menu; it is an entry now where the press kept a pick.
	 */
	inner: { index: number; name: string } | null;
	/** What its Add section adds in: see `menuParent`. */
	under: { index: number; name: string };
	/** The ray through the press, as the camera was: what it adds is put on what it meets. */
	aim?: InsertAim;
	/** Opened by a finger or a pen, rather than the mouse. */
	touch: boolean;
}

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

/** Whether `part` is picked, or inside something picked. */
export function coveredBy(nodes: Nodes, selection: readonly number[], part: number): boolean {
	if (selection.length === 0) return false;
	const picked = new Set(selection);
	for (let at = part; at >= 0 && at < nodes.length; at = nodes[at][2])
		if (picked.has(at)) return true;
	return false;
}

/**
 * What a press that opens the menu leaves picked. `part` is the part under
 * it, -1 for none; `target` what a click there picks; `adding` whether it
 * adds to what is picked (Box, for a finger). Null to leave it as it is.
 */
export function menuPick(
	nodes: Nodes,
	selection: readonly number[],
	part: number,
	target: number,
	adding: boolean,
): number[] | null {
	if (part < 0) return adding ? null : [];
	if (coveredBy(nodes, selection, part)) return null;
	if (!adding) return [target];
	return selection.includes(target) ? null : [...selection, target];
}

/**
 * What the menu's Add section adds in, with `selection` picked and the press
 * on `part` (-1, none): the picked instance the part is, or is inside, so the
 * one the menu was opened on; else the last picked, the one Properties shows.
 */
export function menuParent(nodes: Nodes, selection: readonly number[], part: number): number {
	const picked = new Set(selection);
	for (let at = part; at >= 0 && at < nodes.length; at = nodes[at][2])
		if (picked.has(at)) return at;
	return selection[selection.length - 1];
}

/**
 * The menu for what is picked, after a press on `part` (`at.part`, -1 or
 * left out for none): null with nothing picked, which has no menu. `inner`
 * is what Alt and a click would pick at the press, offered where it is not
 * already all that is picked; `aim` the ray through the press.
 */
export function viewMenuFor(
	nodes: Nodes,
	selection: readonly number[],
	at: { x: number; y: number; stamp: string | undefined; touch: boolean; part?: number },
	inner: number,
	aim?: InsertAim,
): PickedMenu | null {
	if (selection.length === 0 || !at.stamp) return null;
	const alone = selection.length === 1 && selection[0] === inner;
	const under = menuParent(nodes, selection, at.part ?? -1);
	return {
		kind: "picked",
		x: at.x,
		y: at.y,
		stamp: at.stamp,
		items: [...selection],
		label:
			selection.length === 1
				? (nodes[selection[0]]?.[1] ?? "Picked")
				: `${selection.length} instances`,
		inner: alone || !nodes[inner] ? null : { index: inner, name: nodes[inner][1] },
		under: { index: under, name: nodes[under]?.[1] ?? "Picked" },
		...(aim ? { aim } : {}),
		touch: at.touch,
	};
}

/** What the Add section of the menu for what is picked does. */
export type AddUnderAction = "part" | "class" | "model";

/** One entry of that section. */
export interface AddUnderEntry {
	label: string;
	icon: IconName;
	title: string;
	action: AddUnderAction;
}

/**
 * The Add section of the menu for what is picked: the menu on empty space's
 * entries, with the instance `name` as the parent rather than Workspace.
 */
export function addUnderSection(name: string): { label: string; entries: AddUnderEntry[] } {
	return {
		label: `Add to ${name}`,
		entries: [
			{
				label: "Add Part",
				icon: "instance",
				title: `A Part in ${name}, where you pressed`,
				action: "part",
			},
			{
				label: "Insert…",
				icon: "plus",
				title: `Pick a class to add to ${name}`,
				action: "class",
			},
			{
				label: "Insert Model…",
				icon: "folderOpen",
				title: `A .rbxm or .rbxmx file, in ${name}`,
				action: "model",
			},
		],
	};
}

/**
 * The menu for adding to Workspace, after a press on nothing at `at`: the
 * ray through it, `aim`, says where what it adds goes. Null with no place.
 * `into`: what it adds to, Workspace or a model file by itself.
 */
export function spaceMenuFor(
	at: { x: number; y: number; stamp: string | undefined; touch: boolean },
	aim: InsertAim,
	into = "Workspace",
): SpaceMenu | null {
	if (!at.stamp) return null;
	return {
		kind: "space",
		x: at.x,
		y: at.y,
		stamp: at.stamp,
		aim,
		label: `Add to ${into}`,
		touch: at.touch,
	};
}

/**
 * Lets the click a finger's release sends after it go by, for `ms`: the menu
 * opens under the finger, and that click is not a choice from it.
 */
export function swallowNextClick(ms = 500): void {
	if (typeof addEventListener !== "function") return;
	const until = performance.now() + ms;
	const eat = (e: Event) => {
		removeEventListener("click", eat, true);
		if (performance.now() > until) return;
		e.preventDefault();
		e.stopPropagation();
	};
	addEventListener("click", eat, true);
	setTimeout(() => removeEventListener("click", eat, true), ms);
}
