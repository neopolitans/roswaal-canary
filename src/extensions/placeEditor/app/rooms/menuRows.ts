/**
 * Every menu there is, in rows, for the hand to find by where it is.
 *
 * It holds all that can be done in Roswaal (May, 30 Dec 2026: "absolutely
 * every possible action"), which a test holds it to. Nothing here moves or is
 * left out by what is going on: a word that somebody has learnt the place of
 * is there, in every mode, and one that is of another mode goes to it first.
 * To look for a thing by its name there is the search.
 */

import type { Action } from "../../../../app/actions/action.js";
import { askFor } from "../../../../app/actions/ask.js";
import { DOCS, GRAPH, MAP } from "../../../../app/actions/graph.js";
import { keyFor } from "../../../../app/actions/keys.js";
import { APP, GRAPH_MORE, MAP_MORE, PANELS, PLACE_MORE } from "../../../../app/actions/more.js";
import { offered } from "../../../../app/actions/offers.js";
import { PLACE, TURNS, VIEW } from "../../../../app/actions/place.js";
import { SCENE } from "../../../../app/actions/scene.js";
import { SCULPT, SKETCH } from "../../../../app/actions/sculpt.js";
import type { IconName } from "../../../../app/icons.jsx";
import { brushTaker } from "../shapes/brushAsk.js";
import { OWN_SETS } from "../shapes/brushHand.js";

/** The ways of working, a row each. */
export type RowMode = "build" | "sculpt" | "sketch" | "script";
export const ROW_MODES: readonly RowMode[] = ["build", "sculpt", "sketch", "script"];

export interface Entry {
	id: string;
	label: string;
	icon: IconName;
	keys?: string;
	/** The way of working it is of: gone to first. None, it is done wherever one is. */
	in?: RowMode;
	/** Whether it can be done as things are now; null where whoever does it is not here. */
	can(): { why?: string; on?: boolean } | null;
	run(): void;
}
export interface Word {
	name: string;
	icon: IconName;
	/** One alone is done by the word itself. */
	entries: readonly Entry[];
}
export interface Row {
	mode?: RowMode;
	name: string;
	icon: IconName;
	words: readonly Word[];
}

/** Which way of working is in front; "map" for a node map, which is worked in as a graph is. */
export function modeNow(): RowMode | "map" | null {
	const { viewMode } = document.documentElement.dataset;
	if (viewMode === "sculpt" || viewMode === "sketch") return viewMode;
	const now = offered();
	if (now.has(GRAPH_MORE.add.id)) return "script";
	if (now.has(MAP_MORE.add.id)) return "map";
	return now.has(VIEW.fit.id) ? "build" : null;
}

/** An action that somebody offers while it can be done. */
const act = (action: Action, inMode?: RowMode, label = action.name): Entry => ({
	id: action.id,
	label,
	icon: action.icon,
	keys: keyFor(action),
	in: inMode,
	can: () => offered().get(action.id) ?? null,
	run: () => offered().get(action.id)?.run({}),
});
/** One of Sculpt's or Sketch's own, which hears it as its key. */
const own = (action: Action, inMode: "sculpt" | "sketch", label = action.name): Entry => ({
	id: action.id,
	label,
	icon: action.icon,
	keys: keyFor(action),
	in: inMode,
	can: () => (modeNow() === inMode ? {} : null),
	run: () => askFor(action),
});
/** One thing that each way of working has its own of. */
const each = (label: string, all: Partial<Record<RowMode | "map", Action>>): Entry => {
	const now = () => all[modeNow() ?? "build"];
	const first = Object.values(all)[0];
	return {
		id: [...new Set(Object.values(all).map(({ id }) => id))].join(" "),
		label,
		icon: first.icon,
		keys: keyFor(first),
		can: () => {
			const action = now();
			if (!action) return { why: "There is nothing here for that" };
			return /^(sculpt|sketch)\./.test(action.id) ? {} : (offered().get(action.id) ?? null);
		},
		run: () => {
			const action = now();
			if (!action) return;
			if (/^(sculpt|sketch)\./.test(action.id)) askFor(action);
			else offered().get(action.id)?.run({});
		},
	};
};
const word = (name: string, icon: IconName, ...entries: Entry[]): Word => ({ name, icon, entries });
const all = (table: object, inMode?: RowMode, but: readonly Action[] = []): Entry[] =>
	(Object.values(table) as Action[])
		.filter((one) => !but.includes(one))
		.map((one) => act(one, inMode));

/** Every brush of those sets, in the library's own order. */
const brushes = (...sets: string[]): Entry[] =>
	OWN_SETS.filter(({ name, within }) => sets.includes(within ?? name)).flatMap(({ brushes }) =>
		brushes.map(({ id, name }) => ({
			id: `brush.${id}`,
			label: name,
			icon: "shapesBrush" as const,
			keys: "",
			in: "sculpt" as const,
			can: () => (modeNow() === "sculpt" && brushTaker() ? {} : null),
			run: () => brushTaker()?.(id),
		})),
	);

const b = "build" as const;
const g = "script" as const;
const s = (action: Action, label?: string) => own(action, "sculpt", label);
const k = (action: Action, label?: string) => own(action, "sketch", label);

export const EVERYWHERE: readonly Row[] = [
	{
		name: "Everywhere",
		icon: "folder",
		words: [
			word(
				"Project",
				"folder",
				...[APP.projects, APP.newProject, PLACE.save, GRAPH.export].map((one) => act(one)),
				...[APP.secondView, APP.shareView, APP.refresh].map((one) => act(one)),
			),
			word(
				"Edit",
				"rename",
				each("Undo", {
					build: PLACE.undo,
					sculpt: SCULPT.undo,
					sketch: SKETCH.undo,
					script: GRAPH.undo,
					map: MAP.undo,
				}),
				each("Redo", {
					build: PLACE.redo,
					sculpt: SCULPT.redo,
					sketch: SKETCH.redo,
					script: GRAPH.redo,
					map: MAP.redo,
				}),
				each("Duplicate", {
					build: PLACE.duplicate,
					sculpt: SCULPT.duplicate,
					script: GRAPH.duplicate,
				}),
				act(PLACE_MORE.inPlace, b),
				act(GRAPH.copy, g, "Copy Nodes"),
				act(GRAPH.cut, g, "Cut Nodes"),
				act(GRAPH.paste, g, "Paste Nodes"),
				act(PLACE.rename, b),
				each("Delete", {
					build: PLACE.delete,
					sculpt: SCULPT.delete,
					sketch: SKETCH.delete,
					script: GRAPH.delete,
					map: MAP.delete,
				}),
			),
			word(
				"Insert",
				"plus",
				act(PLACE.insert, b, "Anything in the Place…"),
				act(GRAPH_MORE.add, g, "Node…"),
				act(APP.newGraph, undefined, "Graph…"),
				act(APP.newMap, undefined, "Node Map…"),
				act(MAP_MORE.add, undefined, "In a Node Map…"),
			),
			word(
				"Select",
				"vpSelect",
				...[VIEW.select, PLACE_MORE.box].map((one) => act(one, b)),
				...[PLACE_MORE.children, PLACE_MORE.descendants, PLACE_MORE.parent].map((one) =>
					act(one, b),
				),
				...[PLACE_MORE.ancestors, VIEW.clear].map((one) => act(one, b)),
				act(GRAPH.selectAll, g, "Every Node"),
				act(MAP.selectAll, undefined, "Every Card in a Map"),
			),
			word("Panels", "layout", ...all(PANELS)),
			word(
				"Settings",
				"settings",
				...[APP.settings, APP.keys, APP.showKeys, APP.nodeDesign].map((one) => act(one)),
			),
			word("Help", "help", act(APP.start), act(APP.docs), act(DOCS.find)),
		],
	},
	{
		name: "Looking",
		icon: "eye",
		words: [
			word(
				"View",
				"eye",
				act(VIEW.focus),
				each("Fit All", {
					build: VIEW.fit,
					sculpt: VIEW.fit,
					sketch: VIEW.fit,
					script: GRAPH_MORE.fit,
					map: MAP_MORE.fit,
				}),
				act(VIEW.isolate, b),
				act(TURNS.ortho),
				act(VIEW.stats),
			),
			word("Look From", "vpAxes", ...all(TURNS, undefined, [TURNS.ortho])),
			word(
				"Light",
				"star",
				...[SCENE.light, SCENE.rays, SCENE.glow].map((one) => act(one, b)),
				...[SCENE.grade, SCENE.depth].map((one) => act(one, b)),
			),
			word(
				"Sky and Weather",
				"vpGlobe",
				...[SCENE.weather, SCENE.clouds, SCENE.sky, SCENE.haze].map((one) => act(one, b)),
			),
			word("Water and Land", "sketchWash", act(SCENE.water, b)),
			word("Sketchbook Look", "sketch", act(SCENE.sketchbook, b)),
			word("Capture", "vpCapture", act(PLACE_MORE.capture)),
		],
	},
];

export const MODE_ROWS: readonly (Row & { mode: RowMode })[] = [
	{
		mode: "build",
		name: "Build",
		icon: "instance",
		words: [
			word("Move", "vpMove", act(VIEW.move, b), act(PLACE_MORE.moveSnap, b, "Move Snap…")),
			word("Rotate", "vpRotate", act(VIEW.rotate, b), act(PLACE_MORE.turnSnap, b, "Rotate Snap…")),
			word("Scale", "vpScale", act(VIEW.scale, b), act(PLACE_MORE.bothSides, b)),
			word("Pivot", "vpPivot", act(VIEW.pivot, b), act(VIEW.space, b)),
			word("Tile", "tile", act(PLACE_MORE.tile, b)),
			word(
				"Group",
				"vpGroup",
				...[PLACE.group, PLACE.groupFolder, PLACE.ungroup].map((one) => act(one, b)),
			),
			word(
				"Part",
				"vpMaterial",
				act(PLACE_MORE.transparency, b, "Transparency…"),
				...[
					PLACE_MORE.anchored,
					PLACE_MORE.canCollide,
					PLACE_MORE.castShadow,
					PLACE_MORE.locked,
				].map((one) => act(one, b)),
			),
			word(
				"Model",
				"folderOpen",
				...[PLACE_MORE.saveModel, PLACE_MORE.editModel, PLACE_MORE.copyJson].map((one) =>
					act(one, b),
				),
			),
		],
	},
	{
		mode: "sculpt",
		name: "Sculpt",
		icon: "shapes",
		words: [
			word(
				"Draw",
				"shapesDraw",
				...[
					SCULPT.draw,
					SCULPT.rub,
					SCULPT.loop,
					SCULPT.pick,
					SCULPT.move,
					SCULPT.turn,
					SCULPT.size,
					SCULPT.pivot,
					SCULPT.make,
					SCULPT.back,
				].map((one) => s(one)),
			),
			word(
				"Line",
				"sizeWidth",
				...[
					SCULPT.colour,
					SCULPT.width,
					SCULPT.thick,
					SCULPT.narrower,
					SCULPT.wider,
					SCULPT.thinner,
					SCULPT.thicker,
				].map((one) => s(one)),
			),
			word(
				"Lies",
				"landsFollow",
				...[
					SCULPT.grid,
					SCULPT.nextPlane,
					SCULPT.square,
					SCULPT.followSketch,
					SCULPT.nextSketched,
					SCULPT.clearSketched,
					SCULPT.look,
					SCULPT.bare,
				].map((one) => s(one)),
			),
			word(
				"Brushes",
				"shapesBrush",
				s(SCULPT.brush, "The Library…"),
				...brushes("Ink", "Weather and Fire"),
			),
			word("Cloth and Festival", "star", ...brushes("Festival", "Cloth")),
			word("Rope and Hair", "landsFollow", ...brushes("Rope", "Hair", "Fur and Feathers")),
			word("Water", "sketchWash", ...brushes("Water")),
			word("Nature", "shapesDraw", ...brushes("Leaves", "Trees", "Sea")),
			word("Building", "build", ...brushes("Stone", "Building")),
			word("Ornament", "shapesRings", ...brushes("Ornament")),
		],
	},
	{
		mode: "sketch",
		name: "Sketch",
		icon: "sketch",
		words: [
			word(
				"Draw",
				"sketch",
				...[
					SKETCH.pencil,
					SKETCH.ink,
					SKETCH.highlight,
					SKETCH.wash,
					SKETCH.rub,
					SKETCH.done,
					SKETCH.back,
				].map((one) => k(one)),
			),
			word(
				"Draw On",
				"note",
				...[SKETCH.note, SKETCH.on, SKETCH.flat, SKETCH.join].map((one) => k(one)),
			),
			word(
				"Line",
				"sizeWidth",
				...[
					SKETCH.colour,
					SKETCH.size,
					SKETCH.strength,
					SKETCH.smaller,
					SKETCH.larger,
					SKETCH.lighter,
					SKETCH.stronger,
				].map((one) => k(one)),
			),
			word(
				"Edit a Line",
				"vpSelect",
				...[SKETCH.edit, SKETCH.move, SKETCH.turn, SKETCH.scale].map((one) => k(one)),
			),
			word(
				"See",
				"eye",
				...[SKETCH.square, SKETCH.hidden, SKETCH.look, SKETCH.bare].map((one) => k(one)),
			),
		],
	},
	{
		mode: "script",
		name: "Script",
		icon: "graph",
		words: [
			word(
				"Nodes",
				"plus",
				act(GRAPH_MORE.add, g),
				act(GRAPH.connect, g),
				act(GRAPH.comment, g),
				act(GRAPH_MORE.codeBlock, g),
			),
			word(
				"Arrange",
				"layout",
				act(GRAPH.align, g),
				act(GRAPH.realign, g),
				act(GRAPH_MORE.refactor, g),
			),
			word(
				"Node Map",
				"map",
				act(MAP_MORE.add),
				act(MAP.align),
				act(MAP.comment),
				act(MAP.realign),
			),
			word(
				"Compile",
				"build",
				act(GRAPH.compile, g),
				act(APP.compileAll),
				act(APP.dynamic),
				act(GRAPH.preview, g),
			),
		],
	},
];
