/** What is done without a key of its own, until it is given one: windows, panels, and the rest of each place's. */

import { PANEL_ICONS, PANEL_TITLES, type PanelId } from "../panels.js";
import { type Action, actions } from "./action.js";

/** Wherever one is. */
export const APP = actions("any", {
	find: {
		name: "Find an Action",
		icon: "search",
		words: ["search", "command", "what can I do"],
		keys: ["Shift+Space", "F1"],
	},
	start: {
		name: "Getting Started",
		icon: "star",
		words: ["welcome", "begin", "introduction"],
		keys: [],
	},
	script: {
		name: "Script",
		icon: "graph",
		words: ["graphs", "nodes", "go to the graph", "visual scripting"],
		keys: [],
	},
	settings: { name: "Settings", icon: "settings", words: ["options", "preferences"], keys: [] },
	keys: {
		name: "Keys",
		icon: "keyboard",
		words: ["shortcuts", "keyboard", "change a key", "keybindings", "hotkeys"],
		keys: [],
	},
	showKeys: {
		name: "Show Keys",
		icon: "keyboard",
		words: ["shortcuts", "hints", "what can I press"],
		keys: ["?"],
	},
	projects: { name: "Projects", icon: "folderOpen", words: ["home", "open", "recent"], keys: [] },
	newProject: { name: "New Project", icon: "plus", words: ["start", "create"], keys: [] },
	editor: { name: "Editor", icon: "graph", words: ["back to the editor"], keys: [] },
	nodeDesign: {
		name: "Node Design",
		icon: "palette",
		words: ["make a node", "custom node", "packs"],
		keys: [],
	},
	docs: { name: "Docs", icon: "document", words: ["help", "manual", "documentation"], keys: [] },
	secondView: {
		name: "Open Second View",
		icon: "external",
		words: ["another window", "two cameras", "second monitor", "split", "look", "tab"],
		keys: [],
	},
	shareView: {
		name: "Share View",
		icon: "external",
		words: ["camera", "tablet", "phone", "another device", "network", "QR code", "cast"],
		keys: [],
	},
	refresh: { name: "Refresh", icon: "refresh", words: ["reload", "read again"], keys: [] },
	newGraph: { name: "New Graph", icon: "newFile", words: ["script", "create"], keys: [] },
	newMap: { name: "New Node Map", icon: "map", words: ["New map", "rojo", "create"], keys: [] },
	compileAll: {
		name: "Compile Project",
		icon: "folderCode",
		words: ["Build project", "build everything", "compile all"],
		keys: [],
	},
	dynamic: {
		name: "Dynamic",
		icon: "autorenew",
		words: ["compile as I go", "automatic", "auto compile", "Manual"],
		keys: [],
	},
});

const PANEL_WORDS: Partial<Record<PanelId, readonly string[]>> = {
	tree: ["files", "folders"],
	datamodel: ["Explorer", "tree", "outline", "hierarchy"],
	analysis: ["Analysis", "problems", "errors", "warnings"],
	inspector: ["details"],
	render: ["graphics", "quality"],
	performance: ["Performance", "speed"],
};
/** Each panel, to show or hide. */
export const PANELS = Object.fromEntries(
	(Object.keys(PANEL_TITLES) as PanelId[]).map((id) => [
		id,
		{
			id: `panel.${id}`,
			name: PANEL_TITLES[id],
			icon: PANEL_ICONS[id],
			words: ["panel", ...(PANEL_WORDS[id] ?? [])],
			where: "any",
			keys: [],
		} satisfies Action,
	]),
) as unknown as Readonly<Record<PanelId, Action>>;

export const GRAPH_MORE = actions("graph", {
	add: {
		name: "Add Node",
		icon: "plus",
		words: ["Add a node", "new", "insert", "create"],
		keys: [],
	},
	refactor: { name: "Refactor", icon: "straighten", words: ["split into rows", "Gets"], keys: [] },
	codeBlock: { name: "Convert to Code Block", icon: "codeFile", words: ["luau", "code"], keys: [] },
	fit: { name: "Fit", icon: "fit", words: ["show everything", "see it all", "zoom out"], keys: [] },
});

export const MAP_MORE = actions("map", {
	add: { name: "Add", icon: "plus", words: ["folder", "service", "new"], keys: [] },
	fit: { name: "Fit", icon: "fit", words: ["show everything", "see it all"], keys: [] },
});

export const PLACE_MORE = actions("place", {
	/** A tap: held, it is the view's (`heldView.ts`). */
	hand: {
		also: ["sculpt", "sketch", "graph", "map"],
		name: "Tool Plaza",
		icon: "vpBox",
		words: ["every tool", "at the pointer", "all tools", "quick menu", "hand menu"],
		keys: ["Space"],
	},
	ring: {
		also: ["graph", "map"],
		name: "Tool Ring",
		icon: "tileRing",
		words: ["pie menu", "radial", "quick tools"],
		keys: ["V"],
	},
	tile: {
		name: "Tile",
		icon: "tile",
		words: ["Tiled duplicates", "array", "repeat", "grid", "stairs", "ring"],
		keys: [],
	},
	capture: {
		name: "Capture…",
		icon: "vpCapture",
		words: ["picture", "screenshot", "video", "record", "film"],
		keys: [],
	},
	inPlace: { name: "Duplicate in Place", icon: "duplicate", words: ["copy", "clone"], keys: [] },
	children: { name: "Select Children", icon: "vpExplorer", words: ["inside"], keys: [] },
	descendants: { name: "Select All Descendants", icon: "vpExplorer", words: ["inside"], keys: [] },
	parent: { name: "Select Parent", icon: "vpExplorer", words: ["up", "what it is in"], keys: [] },
	ancestors: { name: "Select All Ancestors", icon: "vpExplorer", words: ["up"], keys: [] },
	copyJson: { name: "Copy as JSON", icon: "copy", words: ["studio", "clipboard"], keys: [] },
	saveModel: {
		name: "Save as RBXM…",
		icon: "save",
		words: ["model", "download", "export", "Save as model"],
		keys: [],
	},
	editModel: { name: "Edit as RBXM", icon: "instance", words: ["model", "open"], keys: [] },
	box: { name: "Box", icon: "vpBox", words: ["box select", "marquee", "lasso"], keys: [] },
	bothSides: {
		name: "Both Sides",
		icon: "vpBothSides",
		words: ["scale from the middle"],
		keys: [],
	},
	transparency: {
		name: "Transparency",
		icon: "vpMaterial",
		words: ["see-through", "clear", "invisible", "opacity", "fade", "hide"],
		keys: [],
		number: { of: "Transparency", min: 0, max: 1, first: 0.5, percent: true },
	},
	moveSnap: {
		name: "Move Snap",
		icon: "vpSnap",
		words: ["grid size", "increment", "studs"],
		keys: [],
		number: { of: "Move Snap, in studs", min: 0.001, max: 1000, first: 1 },
	},
	turnSnap: {
		name: "Rotate Snap",
		icon: "vpSnap",
		words: ["angle", "degrees", "increment"],
		keys: [],
		number: { of: "Rotate Snap, in degrees", min: 0.1, max: 180, first: 15 },
	},
	anchored: { name: "Anchored", icon: "vpAnchor", words: ["anchor", "fall", "stay put"], keys: [] },
	canCollide: {
		name: "CanCollide",
		icon: "instance",
		words: ["collide", "walk through", "solid"],
		keys: [],
	},
	locked: { name: "Locked", icon: "vpLock", words: ["lock"], keys: [] },
	castShadow: { name: "CastShadow", icon: "vpRender", words: ["shadow"], keys: [] },
});
