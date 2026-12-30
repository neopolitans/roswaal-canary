/** Every action there is, by its id. */

import type { Action, Where } from "./action.js";
import { DESIGN, GRAPH, MAP } from "./graph.js";
import { knowAll } from "./keys.js";
import { APP, GRAPH_MORE, MAP_MORE, PANELS, PLACE_MORE } from "./more.js";
import { HOLD, PLACE, TILE, TURNS, VIEW } from "./place.js";
import { SCENE } from "./scene.js";
import { SCULPT, SKETCH } from "./sculpt.js";

export const ACTIONS: readonly Action[] = [
	APP,
	PLACE,
	VIEW,
	TURNS,
	HOLD,
	TILE,
	PLACE_MORE,
	GRAPH,
	GRAPH_MORE,
	MAP,
	MAP_MORE,
	SCULPT,
	SKETCH,
	DESIGN,
	PANELS,
	SCENE,
].flatMap((table) => Object.values(table) as Action[]);
knowAll(ACTIONS);

const byId = new Map(ACTIONS.map((one) => [one.id, one]));
export const actionOf = (id: string): Action | undefined => byId.get(id);

/** Where an action is, for one that is somewhere else. */
export const WHERE_SAID: Readonly<Record<Where, string>> = {
	any: "",
	graph: "in a graph",
	map: "in a node map",
	place: "in a place",
	sculpt: "in Sculpt",
	sketch: "in Sketch",
	tile: "while tiling",
	design: "in Node Design",
	docs: "in the docs",
};
