/** What a graph, a node map and Node Design are asked by keys. */

import { type Actions, actions } from "./action.js";

/** Undone and done again, the same in both. */
const HISTORY = {
	undo: {
		name: "Undo",
		icon: "undo",
		words: ["back", "take back", "mistake"],
		keys: ["Ctrl+Z"],
		loose: ["alt"],
	},
	redo: {
		name: "Redo",
		icon: "redo",
		words: ["again", "forward"],
		keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
		tip: "Ctrl+Y",
		loose: ["alt", "shift"],
	},
} as const;

const DELETE = {
	name: "Delete",
	icon: "remove",
	words: ["remove", "get rid of"],
	keys: ["Del", "Backspace"],
	loose: ["ctrl", "alt", "shift"],
} as const;

export const DOCS = actions("docs", {
	find: {
		name: "Search the docs",
		icon: "document",
		words: ["help", "manual", "look up", "how do I"],
		keys: ["Ctrl+K"],
		loose: ["alt", "shift"],
	},
});

/** A graph's, in the order Show keys has them. */
export const GRAPH = {
	...actions("graph", {
		align: {
			name: "Align",
			icon: "straighten",
			words: ["line them up", "tidy", "straight"],
			say: "Line them up",
			keys: ["A"],
			loose: ["alt", "shift"],
		},
		connect: {
			name: "Quick Connect",
			icon: "wrap",
			words: ["Quick Connect Selection", "wire them in order", "wire", "join"],
			say: "Wire them in order",
			keys: ["Shift+Q"],
			loose: ["alt"],
		},
		duplicate: {
			name: "Duplicate",
			icon: "duplicate",
			words: ["copy", "clone", "another"],
			keys: ["Ctrl+D"],
			loose: ["alt", "shift"],
		},
		comment: {
			name: "Comment",
			icon: "document",
			words: ["note", "box", "label"],
			keys: ["C"],
			loose: ["alt", "shift"],
		},
		preview: {
			name: "Preview Luau",
			icon: "terminal",
			words: ["Preview the Luau", "code", "see the code"],
			keys: ["P"],
			loose: ["alt", "shift"],
		},
		copy: { name: "Copy", icon: "copy", keys: ["Ctrl+C"], loose: ["alt", "shift"] },
		cut: { name: "Cut", icon: "cut", keys: ["Ctrl+X"], loose: ["alt", "shift"] },
		paste: { name: "Paste", icon: "paste", keys: ["Ctrl+V"], loose: ["alt", "shift"] },
		undo: HISTORY.undo,
		compile: {
			name: "Compile script",
			icon: "build",
			words: ["compile", "build", "make the code", "write the Luau"],
			keys: ["Ctrl+S"],
			loose: ["alt", "shift"],
		},
		selectAll: {
			name: "Select everything",
			icon: "selectAdd",
			words: ["select all", "all"],
			keys: ["Ctrl+A"],
			loose: ["alt", "shift"],
		},
		redo: HISTORY.redo,
		realign: {
			name: "Realign",
			icon: "layout",
			words: ["realign the graph", "tidy up", "arrange", "lay out", "clean up"],
			say: "Realign the graph",
			keys: ["Ctrl+Shift+L"],
			loose: ["alt"],
		},
		export: {
			name: "Export",
			icon: "export",
			words: ["save as", "download", "zip", "rbxl", "publish"],
			keys: ["Ctrl+Shift+E"],
			loose: ["alt"],
		},
	}),
	docs: DOCS.find,
	...actions("graph", { delete: DELETE }),
} satisfies Actions<string>;

/** What a key asks of a graph. Whether there is anything to do it to is the handler's. */
export type GraphKey = keyof typeof GRAPH;

/** A node map's, which has fewer. */
export const MAP = actions("map", {
	align: {
		name: "Align",
		icon: "straighten",
		words: ["line them up", "tidy"],
		say: "Line them up",
		keys: ["A"],
		loose: ["shift"],
	},
	comment: {
		name: "Comment",
		icon: "document",
		words: ["note", "box"],
		keys: ["C"],
		loose: ["shift"],
	},
	undo: HISTORY.undo,
	selectAll: {
		name: "Select everything",
		icon: "selectAdd",
		words: ["select all", "all"],
		keys: ["Ctrl+A"],
		loose: ["alt", "shift"],
	},
	redo: HISTORY.redo,
	realign: {
		name: "Realign",
		icon: "layout",
		words: ["tidy up", "arrange", "lay out"],
		say: "Realign the map",
		keys: ["Ctrl+Shift+L"],
		loose: ["alt"],
	},
	delete: DELETE,
});
export type MapKey = keyof typeof MAP;

export const DESIGN = actions("design", {
	save: { name: "Save", icon: "save", words: ["keep"], keys: ["Ctrl+S"], loose: ["alt", "shift"] },
});
