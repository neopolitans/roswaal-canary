/**
 * The ring and the menu at the hand in a graph and in a node map: the same
 * desk as in the place, with what is done there. Their tools are what the
 * search can do, as Build's are.
 */

import type { Action } from "../../../../app/actions/action.js";
import { GRAPH, MAP } from "../../../../app/actions/graph.js";
import { GRAPH_MORE, MAP_MORE } from "../../../../app/actions/more.js";
import type { HandMenuParts } from "./handMenu.js";
import type { Tool } from "./Tool.jsx";

export type DeskMode = "graph" | "map";
interface Desk {
	/** The first seven, the first straight up; and what More opens. */
	ring: readonly Action[];
	more: readonly Action[];
	menu: Readonly<Record<"over" | "under" | "view" | "own", readonly Action[]>>;
}

export const DESKS: Readonly<Record<DeskMode, Desk>> = {
	graph: {
		ring: [
			GRAPH_MORE.add,
			GRAPH.connect,
			GRAPH.comment,
			GRAPH.duplicate,
			GRAPH.delete,
			GRAPH_MORE.fit,
			GRAPH.undo,
		],
		more: [
			...[GRAPH.redo, GRAPH.align, GRAPH.realign, GRAPH.copy, GRAPH.cut, GRAPH.paste],
			...[GRAPH.selectAll, GRAPH_MORE.refactor, GRAPH_MORE.codeBlock, GRAPH.preview, GRAPH.compile],
		],
		menu: {
			over: [GRAPH_MORE.add, GRAPH.connect, GRAPH.align, GRAPH.comment],
			under: [GRAPH.undo, GRAPH.redo, GRAPH.duplicate, GRAPH.copy, GRAPH.paste, GRAPH.delete],
			view: [GRAPH_MORE.fit, GRAPH.selectAll, GRAPH.preview],
			own: [GRAPH.realign, GRAPH_MORE.refactor, GRAPH_MORE.codeBlock, GRAPH.compile],
		},
	},
	map: {
		ring: [MAP_MORE.add, MAP.align, MAP.comment, MAP.redo, MAP.delete, MAP_MORE.fit, MAP.undo],
		more: [MAP.selectAll, MAP.realign],
		menu: {
			over: [MAP_MORE.add, MAP.align, MAP.comment],
			under: [MAP.undo, MAP.redo, MAP.delete],
			view: [MAP_MORE.fit, MAP.selectAll],
			own: [MAP.realign],
		},
	},
};

const by = (all: readonly Tool[], some: readonly Action[]) =>
	some.flatMap(({ id }) => all.find((one) => one.id === id) ?? []);

export const deskRings = (mode: DeskMode, all: readonly Tool[]): Tool[][] => [
	by(all, DESKS[mode].ring),
	by(all, DESKS[mode].more),
];

export function deskMenu(
	mode: DeskMode,
	all: readonly Tool[],
	modes: readonly Tool[],
): HandMenuParts {
	const { over, under, view, own } = DESKS[mode].menu;
	return {
		modes,
		over: by(all, over),
		under: by(all, under),
		view: by(all, view),
		own: by(all, own),
	};
}
