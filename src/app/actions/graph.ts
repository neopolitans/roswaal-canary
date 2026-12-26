/** What a graph, a node map and Node Design are asked by keys. */

import { type Actions, actions } from "./action.js";

/** Undone and done again, the same in both. */
const HISTORY = {
	undo: {
		name: "Undo",
		icon: "undo",
		words: ["back", "take back", "mistake"],
		keys: ["Ctrl+Z"],
	},
	redo: {
		name: "Redo",
		icon: "redo",
		words: ["again", "forward"],
		keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
		tip: "Ctrl+Y",
	},
} as const;

const DELETE = {
	name: "Delete",
	icon: "remove",
	words: ["remove", "get rid of"],
	keys: ["Del", "Backspace"],
	loose: ["ctrl", "shift"],
} as const;

export const DOCS = actions("docs", {
	find: {
		name: "Search the docs",
		icon: "document",
		words: ["help", "manual", "look up", "how do I"],
		keys: ["Ctrl+K"],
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
			loose: ["shift"],
		},
		connect: {
			name: "Quick Connect",
			icon: "wrap",
			words: ["Quick Connect Selection", "wire them in order", "wire", "join"],
			say: "Wire them in order",
			keys: ["Shift+Q"],
		},
		duplicate: {
			name: "Duplicate",
			icon: "duplicate",
			words: ["copy", "clone", "another"],
			keys: ["Ctrl+D"],
		},
		comment: {
			name: "Comment",
			icon: "document",
			words: ["note", "box", "label"],
			keys: ["C"],
			loose: ["shift"],
		},
		preview: {
			name: "Preview Luau",
			icon: "terminal",
			words: ["Preview the Luau", "code", "see the code"],
			keys: ["P"],
			loose: ["shift"],
		},
		copy: { name: "Copy", icon: "copy", keys: ["Ctrl+C"] },
		cut: { name: "Cut", icon: "cut", keys: ["Ctrl+X"] },
		paste: { name: "Paste", icon: "paste", keys: ["Ctrl+V"], loose: ["shift"] },
		undo: HISTORY.undo,
		compile: {
			name: "Compile Script",
			icon: "build",
			words: ["compile", "build", "make the code", "write the Luau"],
			keys: ["Ctrl+S"],
			loose: ["shift"],
		},
		selectAll: {
			name: "Select Everything",
			icon: "selectAdd",
			words: ["select all", "all"],
			keys: ["Ctrl+A"],
		},
		redo: HISTORY.redo,
		realign: {
			name: "Realign",
			icon: "layout",
			words: ["realign the graph", "tidy up", "arrange", "lay out", "clean up"],
			say: "Realign the graph",
			keys: ["Ctrl+Shift+L"],
		},
		export: {
			name: "Export",
			icon: "export",
			words: ["save as", "download", "zip", "rbxl", "publish"],
			keys: ["Ctrl+Shift+E"],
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
		name: "Select Everything",
		icon: "selectAdd",
		words: ["select all", "all"],
		keys: ["Ctrl+A"],
	},
	redo: HISTORY.redo,
	realign: {
		name: "Realign",
		icon: "layout",
		words: ["tidy up", "arrange", "lay out"],
		say: "Realign the map",
		keys: ["Ctrl+Shift+L"],
	},
	delete: DELETE,
});
export type MapKey = keyof typeof MAP;

export const DESIGN = actions("design", {
	save: { name: "Save", icon: "save", words: ["keep"], keys: ["Ctrl+S"], loose: ["shift"] },
});
