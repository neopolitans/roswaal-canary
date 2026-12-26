/**
 * What the 3D view can do, once: each action's name, icon, keys, and when it
 * is on or cannot be used, with why. The bars, their hints and the view's
 * keys all read this list; what an action does is the controller's, or the
 * tree's.
 *
 * Pure, so it is tested without a page.
 */

import type { IconName } from "../../../../app/icons.jsx";
import { TOOLS, type Tool, toolForKey } from "./tools.js";

export type ViewActionId =
	| Tool
	| "box"
	| "bothSides"
	| "clear"
	| "undo"
	| "redo"
	| "insert"
	| "duplicate"
	| "tile"
	| "shapes"
	| "sketches"
	| "delete"
	| "pivot"
	| "space"
	| "focus"
	| "fit"
	| "isolate"
	| "datamodel"
	| "properties"
	| "stats";

/** The view's own actions, which its controller runs; the others are the tree's, or the cards'. */
export type OwnAction = Exclude<
	ViewActionId,
	"undo" | "redo" | "insert" | "duplicate" | "tile" | "delete" | "datamodel" | "properties"
>;

/** What an action's state depends on: the view's, the place's history, and the cards out. */
export interface ActionView {
	tool: Tool | null;
	editable: boolean;
	pivotEdit: boolean;
	/** Why Edit Pivot does not apply to what is picked; null where it does. */
	pivotNote: string | null;
	space: "object" | "world";
	boxSelect: boolean;
	/** Shapes drawn and not made yet. */
	shapesKept?: boolean;
	scaleBoth: boolean;
	/** How many are picked. */
	picked: number;
	canUndo: boolean;
	canRedo: boolean;
	statsOverlay: boolean;
	dataModelShown: boolean;
	propertiesShown: boolean;
}

/** An action as a bar draws it now. */
export interface ShownAction {
	id: ViewActionId;
	label: string;
	icon: IconName;
	/** Its hint, with its key, or why it cannot be used. */
	title: string;
	on: boolean;
	disabled: boolean;
	/** Greyed only because editing is off: a bar may offer to turn it on instead. */
	needsEditing: boolean;
}

/** Said by an editing action while Enable Place Editing is off. */
export const EDITING_OFF =
	"Editing is off: turn on Enable Place Editing in Settings › Editing places";

/** What each editing tool's handles do, for its button's hint. */
const TOOL_HINT: Record<Exclude<Tool, "select">, string> = {
	move: "drag an arrow to slide what is picked along it",
	rotate: "drag a ring to turn what is picked about its pivot",
	scale:
		"drag a ball to resize: one part along its side, a model or several parts all together; Ctrl or Both sides moves both sides",
};

const TOOL_ICON: Record<Tool, IconName> = {
	select: "vpSelect",
	move: "vpMove",
	rotate: "vpRotate",
	scale: "vpScale",
};

type Look = Omit<ShownAction, "id" | "on" | "disabled" | "needsEditing"> & {
	on?: boolean;
	disabled?: boolean;
};

function toolLook(id: Tool, view: ActionView): Look {
	const [, label, key] = TOOLS.find(([t]) => t === id)!;
	const look = { label, icon: TOOL_ICON[id], on: view.tool === id };
	if (id === "select") return { ...look, title: `${label} (${key}); again for the camera alone` };
	if (!view.editable) return { ...look, title: `${label}. ${EDITING_OFF}`, disabled: true };
	if (id === "scale" && view.pivotEdit)
		return {
			...look,
			title: `${label}. Not while Edit Pivot is on: Move's arrows and Rotate's rings move and turn the pivot`,
			disabled: true,
		};
	return { ...look, title: `${label} (${key}): ${TOOL_HINT[id]}` };
}

/** `look`, greyed with the reason while editing is off or nothing is picked. */
function forPicked(look: Look, view: ActionView): Look {
	if (!view.editable) return { ...look, title: `${look.label}. ${EDITING_OFF}`, disabled: true };
	if (view.picked === 0)
		return { ...look, title: `${look.label}. Nothing is picked`, disabled: true };
	return look;
}

const LOOKS: Record<Exclude<ViewActionId, Tool>, (view: ActionView) => Look> = {
	box: (view) => ({
		label: "Box",
		icon: "vpBox",
		title:
			"Box select: one finger draws a box that adds what it takes in, and a tap adds or takes away. Two fingers still move the camera.",
		on: view.boxSelect,
	}),
	bothSides: (view) => ({
		label: "Both sides",
		icon: "vpBothSides",
		title: "Scale moves both sides at once, as Ctrl does",
		on: view.scaleBoth,
	}),
	clear: (view) => ({
		label: "Clear",
		icon: "close",
		title: "Clear the selection (Esc)",
		disabled: view.picked === 0,
	}),
	undo: (view) => ({
		label: "Undo",
		icon: "undo",
		title: "Undo the last change to the place (Ctrl+Z)",
		disabled: !view.canUndo,
	}),
	redo: (view) => ({
		label: "Redo",
		icon: "redo",
		title: "Redo it (Ctrl+Y)",
		disabled: !view.canRedo,
	}),
	// Not greyed with editing off: the tree asks to turn it on.
	insert: () => ({
		label: "Insert",
		icon: "plus",
		title: "Add an instance to Workspace, or to what is picked (Ctrl+I)",
	}),
	duplicate: (view) =>
		forPicked(
			{
				label: "Duplicate",
				icon: "duplicate",
				title:
					view.picked > 1
						? `Duplicate ${view.picked}, the copies above them (Ctrl+D)`
						: "Duplicate what is picked, the copy above it (Ctrl+D)",
			},
			view,
		),
	tile: (view) =>
		forPicked(
			{
				label: "Tile",
				icon: "tile",
				title: "Tile what is picked: a line, a grid, stairs or a ring",
			},
			view,
		),
	shapes: (view) => ({
		label: "Sculpt",
		icon: "shapes",
		title: view.shapesKept
			? "Sculpt: go on with the shapes that are not in the place yet (5)"
			: "Sculpt: draw paths, ropes and rings out of parts (5)",
	}),
	sketches: () => ({
		label: "Sketch",
		icon: "sketch",
		title: "Sketch: draw on papers and on what is here. It is never part of the place (6)",
	}),
	delete: (view) =>
		forPicked(
			{
				label: "Delete",
				icon: "remove",
				title: view.picked > 1 ? `Delete ${view.picked} (Del)` : "Delete what is picked (Del)",
			},
			view,
		),
	pivot: (view) => ({
		label: "Pivot",
		icon: "vpPivot",
		title: !view.editable
			? `Edit Pivot. ${EDITING_OFF}`
			: view.pivotNote
				? `Edit Pivot. ${view.pivotNote}`
				: "Edit Pivot (P): Move's arrows move the pivot of what is picked, and Rotate's rings turn it",
		on: view.pivotEdit,
		// Greyed for a Folder, which has no pivot; still there to turn off if it is on.
		disabled: !view.editable || (view.pivotNote !== null && !view.pivotEdit),
	}),
	space: (view) => ({
		label: view.space === "world" ? "Global" : "Object",
		icon: view.space === "world" ? "vpGlobe" : "instance",
		title: view.editable
			? "The handles' axes: the object's own, or the world's (Ctrl+L)"
			: `The handles' axes. ${EDITING_OFF}`,
		disabled: !view.editable,
	}),
	focus: () => ({ label: "Focus", icon: "locate", title: "Frame the selection (F)" }),
	fit: () => ({ label: "Fit all", icon: "fit", title: "Frame the whole place (Home)" }),
	isolate: () => ({
		label: "Isolate",
		icon: "isolate",
		title: "Show only what is picked, on a grid; again for the whole place (/)",
	}),
	datamodel: (view) => ({
		label: "DataModel",
		icon: "vpExplorer",
		title: "Show or hide DataModel",
		on: view.dataModelShown,
	}),
	properties: (view) => ({
		label: "Properties",
		icon: "vpProperties",
		title: "Show or hide Properties",
		on: view.propertiesShown,
	}),
	stats: (view) => ({
		label: "Stats",
		icon: "vpProperties",
		title: "Show or hide the stats overlay (Shift+F2)",
		on: view.statsOverlay,
	}),
};

const isTool = (id: ViewActionId): id is Tool => TOOLS.some(([t]) => t === id);

const lookOf = (id: ViewActionId, view: ActionView): Look =>
	isTool(id) ? toolLook(id, view) : LOOKS[id](view);

/** The action as a bar draws it, for the view as it is. */
export function viewAction(id: ViewActionId, view: ActionView): ShownAction {
	const look = lookOf(id, view);
	const disabled = look.disabled ?? false;
	const needsEditing =
		disabled && !view.editable && !lookOf(id, { ...view, editable: true }).disabled;
	return { ...look, id, on: look.on ?? false, disabled, needsEditing };
}

// -- the bar -----------------------------------------------------------------------

/**
 * The main bar's tiles, in groups: thirteen where there is room, and the most
 * used where there is not. `tabs`: the modes are tabs in the top row, and have
 * no tiles here.
 */
export function barGroups(small: boolean, tabs = false): ViewActionId[][] {
	const tools: ViewActionId[] = TOOLS.map(([id]) => id);
	return small
		? [tools, ["undo", "redo"]]
		: [
				tools,
				["undo", "redo"],
				tabs ? ["insert"] : ["insert", "shapes", "sketches"],
				["focus", "fit"],
				["datamodel", "properties"],
			];
}

/** What More holds on a small screen: the wide bar's tiles that the small one leaves out. */
export function moreActions(): ViewActionId[] {
	const small = barGroups(true).flat();
	return barGroups(false)
		.flat()
		.filter((id) => !small.includes(id));
}

/** The row above the bar: the tool's own options, while it is out. */
export function toolOptions(tool: Tool | null): ViewActionId[] {
	if (tool === "scale") return ["space", "bothSides"];
	if (tool === "move" || tool === "rotate") return ["space", "pivot"];
	return [];
}

// -- keys ----------------------------------------------------------------------------

type Press = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/**
 * The view's own action a key press asks for, or null. Undo, Insert and
 * Delete are heard elsewhere, with DataModel's rows. WASD, Q and E fly, and
 * R and T turn a part being dragged: the controller hears those itself.
 */
export function actionForKey(e: Press): OwnAction | null {
	// Ctrl+L, Cmd+L on a Mac, as in Studio.
	if (e.ctrlKey || e.metaKey) return e.code === "KeyL" && !e.altKey && !e.shiftKey ? "space" : null;
	// Shift+F2, as Studio's render stats.
	if (e.key === "F2") return e.shiftKey && !e.altKey ? "stats" : null;
	if (e.key === "f" || e.key === "F") return "focus";
	if (e.key === "Home") return "fit";
	// Either slash, a keypad's too.
	if (e.key === "/") return "isolate";
	if (e.key === "5" && !e.altKey && !e.shiftKey) return "shapes";
	if (e.key === "6" && !e.altKey && !e.shiftKey) return "sketches";
	if ((e.key === "p" || e.key === "P") && !e.altKey && !e.shiftKey) return "pivot";
	if (e.key === "Escape") return "clear";
	// The bar's order. Studio's Ctrl+1 to Ctrl+4 are the browser's, for its own tabs.
	return e.altKey ? null : (toolForKey(e.key) ?? null);
}
