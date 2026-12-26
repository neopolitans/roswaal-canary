/** What a graph, a node map and Node Design are asked by keys. */

import { type Actions, actions } from "./action.js";

/** Undone and done again, the same in both. */
const HISTORY = {
	undo: { name: "Undo", keys: ["Ctrl+Z"], loose: ["alt"] },
	redo: {
		name: "Redo",
		keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
		tip: "Ctrl+Y",
		loose: ["alt", "shift"],
	},
} as const;

const DELETE = {
	name: "Delete",
	keys: ["Del", "Backspace"],
	loose: ["ctrl", "alt", "shift"],
} as const;

export const DOCS = actions("docs", {
	find: { name: "Search the docs", keys: ["Ctrl+K"], loose: ["alt", "shift"] },
});

/** A graph's, in the order Show keys has them. */
export const GRAPH = {
	...actions("graph", {
		align: { name: "Align", say: "Line them up", keys: ["A"], loose: ["alt", "shift"] },
		connect: {
			name: "Quick Connect Selection",
			say: "Wire them in order",
			keys: ["Shift+Q"],
			loose: ["alt"],
		},
		duplicate: { name: "Duplicate", keys: ["Ctrl+D"], loose: ["alt", "shift"] },
		comment: { name: "Comment", keys: ["C"], loose: ["alt", "shift"] },
		preview: { name: "Preview", say: "Preview the Luau", keys: ["P"], loose: ["alt", "shift"] },
		copy: { name: "Copy", keys: ["Ctrl+C"], loose: ["alt", "shift"] },
		cut: { name: "Cut", keys: ["Ctrl+X"], loose: ["alt", "shift"] },
		paste: { name: "Paste", keys: ["Ctrl+V"], loose: ["alt", "shift"] },
		undo: HISTORY.undo,
		compile: {
			name: "Compile script",
			say: "Compile",
			keys: ["Ctrl+S"],
			loose: ["alt", "shift"],
		},
		selectAll: { name: "Select everything", keys: ["Ctrl+A"], loose: ["alt", "shift"] },
		redo: HISTORY.redo,
		realign: {
			name: "Realign",
			say: "Realign the graph",
			keys: ["Ctrl+Shift+L"],
			loose: ["alt"],
		},
		export: { name: "Export", keys: ["Ctrl+Shift+E"], loose: ["alt"] },
	}),
	docs: DOCS.find,
	...actions("graph", { delete: DELETE }),
} satisfies Actions<string>;

/** What a key asks of a graph. Whether there is anything to do it to is the handler's. */
export type GraphKey = keyof typeof GRAPH;

/** A node map's, which has fewer. */
export const MAP = actions("map", {
	align: { name: "Align", say: "Line them up", keys: ["A"], loose: ["shift"] },
	comment: { name: "Comment", keys: ["C"], loose: ["shift"] },
	undo: HISTORY.undo,
	selectAll: { name: "Select everything", keys: ["Ctrl+A"], loose: ["alt", "shift"] },
	redo: HISTORY.redo,
	realign: { name: "Realign", say: "Realign the map", keys: ["Ctrl+Shift+L"], loose: ["alt"] },
	delete: DELETE,
});
export type MapKey = keyof typeof MAP;

export const DESIGN = actions("design", {
	save: { name: "Save", keys: ["Ctrl+S"], loose: ["alt", "shift"] },
});
