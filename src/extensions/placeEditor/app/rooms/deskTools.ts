/**
 * The ring at the hand in a graph and in a node map: the same desk as in the
 * place, with what is done there. Its tools are what the search can do, as
 * Build's are.
 */

import type { Action } from "../../../../app/actions/action.js";
import { GRAPH, MAP } from "../../../../app/actions/graph.js";
import { GRAPH_MORE, MAP_MORE } from "../../../../app/actions/more.js";
import type { Tool } from "./Tool.jsx";

export type DeskMode = "graph" | "map";
interface Desk {
	/** The first seven, the first straight up; and what More opens. */
	ring: readonly Action[];
	more: readonly Action[];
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
	},
	map: {
		ring: [MAP_MORE.add, MAP.align, MAP.comment, MAP.redo, MAP.delete, MAP_MORE.fit, MAP.undo],
		more: [MAP.selectAll, MAP.realign],
	},
};

const by = (all: readonly Tool[], some: readonly Action[]) =>
	some.flatMap(({ id }) => all.find((one) => one.id === id) ?? []);

export const deskRings = (mode: DeskMode, all: readonly Tool[]): Tool[][] => [
	by(all, DESKS[mode].ring),
	by(all, DESKS[mode].more),
];
