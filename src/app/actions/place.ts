/** What a place is asked by keys: its rows', and the 3D view's own. */

import { actions } from "./action.js";

/** What is picked and the place itself, wherever the place has the keys. */
export const PLACE = actions("place", {
	duplicate: {
		name: "Duplicate",
		icon: "duplicate",
		words: ["copy", "clone", "another"],
		keys: ["Ctrl+D"],
	},
	group: { name: "Group", icon: "vpGroup", words: ["model", "together", "join"], keys: ["Ctrl+G"] },
	undo: { name: "Undo", icon: "undo", words: ["back", "take back", "mistake"], keys: ["Ctrl+Z"] },
	save: {
		name: "Save",
		icon: "save",
		words: ["keep", "write"],
		say: "Save the place",
		keys: ["Ctrl+S"],
	},
	insert: {
		name: "Add Instance",
		icon: "plus",
		words: ["Insert", "Add an instance", "Add Child", "new", "part", "class", "object"],
		keys: ["Ctrl+I"],
	},
	ungroup: {
		name: "Ungroup",
		icon: "vpUngroup",
		words: ["apart", "break up", "split"],
		keys: ["Ctrl+U"],
	},
	redo: {
		name: "Redo",
		icon: "redo",
		words: ["again", "forward"],
		keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
		tip: "Ctrl+Y",
	},
	groupFolder: {
		name: "Group as Folder",
		icon: "newFolder",
		words: ["folder", "Group in a Folder"],
		keys: ["Ctrl+Alt+G"],
	},
	rename: { name: "Rename", icon: "rename", words: ["name", "call it"], keys: ["F2"] },
	// A Mac's Delete key sends Backspace.
	delete: {
		name: "Delete",
		icon: "remove",
		words: ["remove", "get rid of"],
		keys: ["Del"],
		mac: ["Backspace", "Del"],
	},
});

/**
 * The 3D view's own, by Studio's keys where it has them: Ctrl+1 to Ctrl+4 are
 * the browser's, for its tabs. What flies, and turns a part being dragged, is
 * held and not asked for.
 */
export const VIEW = actions("place", {
	select: { name: "Select", icon: "vpSelect", words: ["pick", "pointer", "cursor"], keys: ["1"] },
	move: { name: "Move", icon: "vpMove", words: ["drag", "position", "translate"], keys: ["2"] },
	rotate: { name: "Rotate", icon: "vpRotate", words: ["turn", "spin"], keys: ["3"] },
	scale: {
		name: "Scale",
		icon: "vpScale",
		words: ["resize", "size", "bigger", "smaller", "stretch"],
		keys: ["4"],
	},
	shapes: {
		name: "Sculpt",
		icon: "shapes",
		words: ["Shapes", "draw parts", "rope", "path"],
		keys: ["5"],
	},
	sketches: {
		name: "Sketch",
		icon: "sketch",
		words: ["draw", "note", "pencil", "paper"],
		keys: ["6"],
	},
	pivot: {
		name: "Edit Pivot",
		icon: "vpPivot",
		words: ["Pivot", "origin", "centre", "hinge"],
		keys: ["P"],
	},
	space: {
		name: "Object or world axes",
		icon: "vpGlobe",
		words: ["Global", "Object", "local", "world", "axes"],
		keys: ["Ctrl+L"],
	},
	focus: {
		name: "Focus",
		icon: "locate",
		words: ["Frame the selection", "Bring it near", "zoom to", "find it", "look at"],
		keys: ["F"],
		loose: ["alt", "shift"],
	},
	fit: {
		name: "Fit all",
		icon: "fit",
		words: ["Frame the whole place", "Show everything", "see it all", "zoom out"],
		keys: ["Home"],
		loose: ["alt", "shift"],
	},
	isolate: {
		name: "Isolate",
		icon: "isolate",
		words: ["Show it alone", "only this", "hide the rest", "solo"],
		keys: ["/"],
		loose: ["alt"],
	},
	clear: {
		name: "Clear Selection",
		icon: "close",
		words: ["Pick nothing", "Clear", "deselect", "select nothing"],
		keys: ["Esc"],
		loose: ["alt", "shift"],
	},
	stats: {
		name: "Stats overlay",
		icon: "vpPerformance",
		words: ["fps", "frame rate", "speed", "lag"],
		keys: ["Shift+F2"],
	},
});
export type ViewKey = keyof typeof VIEW;
