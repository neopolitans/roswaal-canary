/** What a place is asked by keys: its rows', and the 3D view's own. */

import { actions } from "./action.js";

/** What is picked and the place itself, wherever the place has the keys. */
export const PLACE = actions("place", {
	duplicate: { name: "Duplicate", keys: ["Ctrl+D"] },
	group: { name: "Group", keys: ["Ctrl+G"] },
	undo: { name: "Undo", keys: ["Ctrl+Z"] },
	save: { name: "Save", say: "Save the place", keys: ["Ctrl+S"] },
	insert: { name: "Insert", say: "Add an instance", keys: ["Ctrl+I"] },
	ungroup: { name: "Ungroup", keys: ["Ctrl+U"] },
	redo: { name: "Redo", keys: ["Ctrl+Shift+Z", "Ctrl+Y"], tip: "Ctrl+Y" },
	groupFolder: { name: "Group as Folder", say: "Group in a Folder", keys: ["Ctrl+Alt+G"] },
	rename: { name: "Rename", keys: ["F2"] },
	// A Mac's Delete key sends Backspace.
	delete: { name: "Delete", keys: ["Del"], mac: ["Backspace", "Del"] },
});

/**
 * The 3D view's own, by Studio's keys where it has them: Ctrl+1 to Ctrl+4 are
 * the browser's, for its tabs. What flies, and turns a part being dragged, is
 * held and not asked for.
 */
export const VIEW = actions("place", {
	select: { name: "Select", keys: ["1"] },
	move: { name: "Move", keys: ["2"] },
	rotate: { name: "Rotate", keys: ["3"] },
	scale: { name: "Scale", keys: ["4"] },
	shapes: { name: "Sculpt", keys: ["5"] },
	sketches: { name: "Sketch", keys: ["6"] },
	pivot: { name: "Pivot", keys: ["P"] },
	space: { name: "Object or world axes", keys: ["Ctrl+L"] },
	focus: { name: "Focus", keys: ["F"], loose: ["alt", "shift"] },
	fit: { name: "Fit all", keys: ["Home"], loose: ["alt", "shift"] },
	isolate: { name: "Isolate", keys: ["/"], loose: ["alt"] },
	clear: { name: "Clear", keys: ["Esc"], loose: ["alt", "shift"] },
	stats: { name: "Stats overlay", keys: ["Shift+F2"] },
});
export type ViewKey = keyof typeof VIEW;
