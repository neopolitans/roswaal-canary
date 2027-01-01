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
import { SAYS } from "../../../../app/actions/says.js";
import { SCENE } from "../../../../app/actions/scene.js";
import { SCULPT, SKETCH } from "../../../../app/actions/sculpt.js";
import { askPreset, takerOf } from "../../../../app/actions/takers.js";
import type { IconName } from "../../../../app/icons.jsx";
import { requestInsert } from "../../../../app/insertObject.js";
import { askSettings, hasSettings } from "../../../../app/settingsAsked.js";
import { CATEGORIES } from "../../../../app/settingsSorting.js";
import { BUILTIN_NODES } from "../../../../core/nodes/index.js";
import { SKETCHBOOK_PRESETS } from "../../../../core/rbx/sketchbookPresets.js";
import { brushTaker } from "../shapes/brushAsk.js";
import { brushHand, OWN_SETS } from "../shapes/brushHand.js";
import { DRAFTS, HANDLED, LAID } from "../sketches/DraftTray.jsx";
import { type DraftOffer, drafting } from "../sketches/draftNow.js";
import { DRAW_FROM, type DraftWays, type DrawFrom } from "../sketches/draftWays.js";
import { RENDER_MODES } from "../viewport/view.js";

/** The ways of working, a row each. */
export type RowMode = "build" | "sculpt" | "sketch" | "script";
export const ROW_MODES: readonly RowMode[] = ["build", "sculpt", "sketch", "script"];

export interface Entry {
	id: string;
	label: string;
	icon: IconName;
	keys?: string;
	/** What it does, in a line. */
	says?: string;
	/** What it is among, where a menu has more than one kind of thing. */
	of?: string;
	/** Drawn as it draws, in the place of its icon. */
	brush?: string;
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
	says: SAYS[action.id],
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
	says: SAYS[action.id],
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
/** One of what the drafting tools do. `out`: only while one is. */
const drafted = (
	...[id, label, icon, says, of, does]: [
		id: string,
		label: string,
		icon: IconName,
		says: string,
		of: string,
		does: {
			on?: (now: DraftOffer) => boolean;
			run: (now: DraftOffer) => void;
			out?: boolean;
		},
	]
): Entry => ({
	...{ id, label, icon, says, of },
	in: "sketch",
	can: () => {
		const now = drafting();
		if (!now) return null;
		if (does.out && now.out.length === 0) return { why: "No drafting tool is out" };
		return does.on ? { on: does.on(now) } : {};
	},
	run: () => {
		const now = drafting();
		if (now) does.run(now);
	},
});
const FROM_ICONS = {
	overlay: "vpBox",
	surface: "sketchWash",
	tool: "draftRuler",
} as const satisfies Record<DrawFrom, IconName>;
const DRAFT_STEPS = [
	["move", "Snap to a Grid", "tileGrid", "A tool goes from half a mark to the next"],
	["line", "Snap Lengths", "draftRuler", "Lines, rulers and circles are whole half marks long"],
	["follows", "Lines Go On", "landsFollow", "Round a corner, or onto the next tool"],
	[
		"beside",
		"Beside the Last One",
		"vpBothSides",
		"A new tool lies as that one does, not as you look",
	],
	["single", "One Tool at a Time", "pin", "Else several lie beside each other"],
] as const satisfies readonly (readonly [keyof DraftWays, string, IconName, string])[];
const word = (name: string, icon: IconName, ...entries: Entry[]): Word => ({ name, icon, entries });
const all = (table: object, inMode?: RowMode, but: readonly Action[] = []): Entry[] =>
	(Object.values(table) as Action[])
		.filter((one) => !but.includes(one))
		.map((one) => act(one, inMode));

/** Every brush of those sets, in the library's own order. */
const brushes = (...sets: string[]): Entry[] =>
	OWN_SETS.filter(({ name, within }) => sets.includes(within ?? name)).flatMap(({ brushes }) =>
		brushesOf(brushes),
	);
/** Those brushes, each taken by a press. `as`: what else they are here, where the menu has them twice. */
const brushesOf = (all: readonly { id: string; name: string }[], as = ""): Entry[] =>
	all.map(({ id, name }) => ({
		id: `brush.${as && `${as}.`}${id}`,
		label: name,
		icon: "shapesBrush" as const,
		brush: id,
		keys: "",
		in: "sculpt" as const,
		can: () => (modeNow() === "sculpt" && brushTaker() ? {} : null),
		run: () => brushTaker()?.(id),
	}));

/** Those under a heading. */
const of = (name: string, ...entries: Entry[]): Entry[] =>
	entries.map((one) => ({ ...one, of: name }));

/** Every node of the library whose id begins with one of `kinds`, but those that are only where they are made. */
const NOT_BY_HAND =
	/^(function\.(entry|declareHere|return|get|getParam|call|callValue)|module\.(exports|get)|variable\.|local\.(get|set)|flow\.reroute|roblox\.instancePath)/;
const nodes = (heading: string, ...kinds: string[]): Entry[] =>
	BUILTIN_NODES.filter(({ id }) => kinds.includes(id.split(".")[0]) && !NOT_BY_HAND.test(id)).map(
		({ id, title, summary }) => ({
			id: `node.${id}`,
			label: title,
			icon: "instance" as const,
			says: summary?.split(/(?<=\.)\s/)[0],
			of: heading,
			in: "script" as const,
			can: () => {
				const taker = modeNow() === "script" && takerOf("node");
				if (!taker) return null;
				return taker.can(id) ? {} : { why: `This graph has no ${title}` };
			},
			run: () => takerOf("node")?.take(id),
		}),
	);

/** Something put in the place at once; `within`: what is picked, and not the place itself. */
const put = (className: string, label: string, icon: IconName, within = false): Entry => ({
	id: `insert.${className}`,
	label,
	icon,
	says: within ? "Put in what is picked" : "Put in the place, before you",
	in: "build",
	can: () => {
		const picked = offered().get(PLACE.delete.id);
		if (!offered().has(PLACE.insert.id)) return null;
		return within && (!picked || picked.why) ? { why: "Pick what it is to be in first" } : {};
	},
	run: () => {
		requestInsert(null, Date.now(), within ? { className } : { className, workspace: true });
	},
});

/** One of the views the Rendering panel shows the place as. */
const shows = RENDER_MODES.map(
	([mode, label]): Entry => ({
		id: `show.${mode}`,
		label,
		icon: "eye",
		can: () => {
			const taker = takerOf("shows");
			if (!taker) return null;
			return taker.can(mode)
				? { on: taker.now() === mode }
				: { why: "Not with the renderer in use" };
		},
		run: () => takerOf("shows")?.take(mode),
	}),
);

/** The looks a sketchbook has ready. */
const looks = SKETCHBOOK_PRESETS.map(
	({ name, description }): Entry => ({
		id: `look.${name}`,
		label: name,
		icon: "sketch",
		says: description,
		in: "build",
		can: () => offered().get(SCENE.sketchbook.id) ?? null,
		run: () => {
			askPreset("SketchbookEffect", name);
			offered().get(SCENE.sketchbook.id)?.run({});
		},
	}),
);

/** Settings' own pages. */
const pages = CATEGORIES.flatMap(({ title, pages }) =>
	pages.map(
		(page): Entry => ({
			id: `settings.${page.id}`,
			label: page.title,
			icon: "settings",
			of: title,
			can: () => (hasSettings() ? {} : null),
			run: () => askSettings({ tab: page.id }),
		}),
	),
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
				...of("Project", ...[APP.projects, APP.newProject, APP.refresh].map((one) => act(one))),
				...of("The Place", act(PLACE.save), act(GRAPH.export)),
				...of("Elsewhere", ...[APP.secondView, APP.shareView].map((one) => act(one))),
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
				...of(
					"Search",
					act(PLACE.insert, b, "Anything in the Place…"),
					act(GRAPH_MORE.add, g, "Node…"),
					act(MAP_MORE.add, undefined, "In a Node Map…"),
				),
				...of(
					"Project",
					act(APP.newGraph, undefined, "Graph…"),
					act(APP.newMap, undefined, "Node Map…"),
				),
				...of(
					"Parts",
					put("Part", "Part", "vpMaterial"),
					put("WedgePart", "Wedge", "vpMaterial"),
					put("CornerWedgePart", "Corner Wedge", "vpMaterial"),
					put("TrussPart", "Truss", "vpMaterial"),
					put("SpawnLocation", "Spawn Location", "vpMaterial"),
					put("Model", "Model", "vpGroup"),
					put("Folder", "Folder", "folder"),
				),
				...of(
					"On a Part",
					put("ParticleEmitter", "Particles", "star", true),
					put("Fire", "Fire", "star", true),
					put("Smoke", "Smoke", "star", true),
					put("Sparkles", "Sparkles", "star", true),
					put("Highlight", "Highlight", "star", true),
					put("SurfaceGui", "Surface GUI", "layout", true),
					put("Sound", "Sound", "star", true),
					put("ProximityPrompt", "Proximity Prompt", "vpSelect", true),
					put("Attachment", "Attachment", "locate", true),
				),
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
				...of(
					"Open",
					...[APP.settings, APP.keys, APP.showKeys, APP.nodeDesign].map((one) => act(one)),
				),
				...pages,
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
				...of("The Place", act(SCENE.light, b)),
				...of(
					"On a Part",
					put("PointLight", "Point Light", "star", true),
					put("SpotLight", "Spot Light", "star", true),
					put("SurfaceLight", "Surface Light", "star", true),
				),
			),
			word(
				"Sky and Weather",
				"vpGlobe",
				...of("Weather", act(SCENE.weather, b), act(SCENE.mist, b), act(SCENE.haze, b)),
				...of("Sky", act(SCENE.sky, b), act(SCENE.clouds, b), act(SCENE.cloudLook, b)),
			),
			word("Water and Land", "sketchWash", act(SCENE.water, b), act(SCENE.waterLook, b)),
			word(
				"Effects",
				"sketch",
				...of("Sketchbook", act(SCENE.sketchbook, b, "Sketchbook Settings"), ...looks),
				...of(
					"The Picture",
					...[SCENE.painterly, SCENE.glow, SCENE.rays, SCENE.grade].map((one) => act(one, b)),
					...[SCENE.depth, SCENE.lens, SCENE.reflections].map((one) => act(one, b)),
				),
			),
			word("Show", "vpAxes", ...shows),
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
		name: "Shape",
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
			{
				name: "Brushes",
				icon: "shapesBrush",
				// The library and what one had in hand lately: that is another each time.
				get entries() {
					const { recent, liked } = brushHand();
					return [
						{ ...s(SCULPT.brush, "Brush Library…"), of: "Library" },
						...of("Recent Brushes", ...brushesOf(recent.slice(0, 6), "recent")),
						...of("Favourites", ...brushesOf(liked.slice(0, 6), "liked")),
						...of("Ink", ...brushes("Ink")),
						...of("Weather and Fire", ...brushes("Weather and Fire")),
					];
				},
			},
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
				"Drafting",
				"draftRuler",
				...DRAFTS.map(([kind, action]) => ({
					...k(action),
					of: "Tools",
					can: () => (drafting() ? { on: drafting()?.out.includes(kind) } : null),
				})),
				...HANDLED.map(([mode, , label, icon, says]) =>
					drafted(`draft.by.${mode}`, label, icon, says, "Handles", {
						on: (now) => now.ways.handles === mode,
						run: (now) => now.set({ handles: now.ways.handles === mode ? "none" : mode }),
					}),
				),
				...LAID.map(([lies, label, icon, says]) =>
					drafted(`draft.${lies}`, label, icon, says, "Placement", {
						on: (now) => now.ways.lies === lies,
						run: (now) => now.set({ lies }),
					}),
				),
				...DRAW_FROM.map(([from, label, says]) =>
					drafted(`draft.from.${from}`, label, FROM_ICONS[from], says, "Draw From", {
						on: (now) => now.ways.from === from,
						run: (now) => now.set({ from }),
					}),
				),
				...DRAFT_STEPS.map(([which, label, icon, says]) =>
					drafted(`draft.${which}`, label, icon, says, "Snapping and Lines", {
						on: (now) => now.ways[which],
						run: (now) => now.set({ [which]: !now.ways[which] }),
					}),
				),
				drafted(
					"draft.turn",
					"Turn by 15°",
					"vpRotate",
					"Options has other angles",
					"Snapping and Lines",
					{
						on: (now) => now.ways.turn > 0,
						run: (now) => now.set({ turn: now.ways.turn > 0 ? 0 : 15 }),
					},
				),
				{ ...k(SKETCH.draftSnap), label: "Snap Everything", of: "Snapping and Lines" },
				drafted("draft.bar", "Show Toolbar", "layout", "At the foot, while one is out", "Go", {
					on: (now) => now.ways.bar,
					run: (now) => now.set({ bar: !now.ways.bar }),
				}),
				drafted("draft.near", "Nearer", "plus", "The tool in hand", "Go", {
					out: true,
					run: (now) => now.push(-3),
				}),
				drafted("draft.further", "Further", "minus", "The tool in hand", "Go", {
					out: true,
					run: (now) => now.push(3),
				}),
				drafted("draft.here", "My View", "vpCapture", "The tool comes to what you see", "Go", {
					out: true,
					run: (now) => now.here(),
				}),
				drafted("draft.look", "Its View", "vpRiseCamera", "Square before the tool", "Go", {
					out: true,
					run: (now) => now.look(),
				}),
				drafted("draft.away", "Put Away", "close", "Every tool that is out", "Go", {
					out: true,
					run: (now) => now.away(),
				}),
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
				...[SKETCH.edit, SKETCH.move, SKETCH.turn, SKETCH.scale, SKETCH.duplicate].map((one) =>
					k(one),
				),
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
				"Flow",
				"graph",
				...nodes("Flow", "flow"),
				...nodes("Events", "event"),
				...nodes("Time", "task"),
			),
			word(
				"Values",
				"codeBlocks",
				...nodes("Values", "value", "local"),
				...nodes("Logic", "logic"),
				...nodes("Math", "math"),
				...nodes("Casts", "cast"),
			),
			word("Tables and Text", "more", ...nodes("Tables", "table"), ...nodes("Text", "string")),
			word(
				"Instances",
				"instance",
				...nodes("Roblox", "roblox"),
				...nodes("An Instance", "instance"),
				...nodes("Modules", "module"),
			),
			word("Debug", "check", ...nodes("Debug", "debug")),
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
