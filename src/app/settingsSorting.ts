/**
 * Where every setting stands: seven categories by what a person comes to do,
 * their pages, and each page's groups in order. A setting is here once, by
 * its id; its words are elsewhere (`settingWords.ts`, and the 3D view's own).
 *
 * With where each stood before, so that an old name still finds it and an old
 * link still opens its page.
 */

import type { IconName } from "./icons.jsx";

/** Whose a page's settings are, which it says under its title. */
export type Kept = "browser" | "device" | "project";

export interface SortedGroup {
	/** "" where it has no heading: a page that is one thing, or a page's foot. */
	title: string;
	/** A line over its rows. */
	note?: string;
	ids: readonly string[];
	/** Wanted by few: under In Detail, shut until it is pressed. */
	folds?: true;
	/** Drawn in a way of its own, and in no box. */
	bare?: true;
}
export interface SortedPage {
	/** Remembered as the page left open, and named by nothing else: a link names a setting. */
	id: string;
	title: string;
	kept?: Kept;
	groups: readonly SortedGroup[];
}
export interface Category {
	id: string;
	title: string;
	icon: IconName;
	/** What is in it, for a phone, whose first screen the list is. */
	line: string;
	pages: readonly SortedPage[];
}

export const CATEGORIES: readonly Category[] = [
	{
		id: "general",
		title: "General",
		icon: "vpProperties",
		line: "What opens first, saving, your account",
		pages: [
			{
				id: "opening",
				title: "Opening and Saving",
				kept: "browser",
				groups: [
					{ title: "When Roswaal Opens", ids: ["showLastProject", "openProjectOn"] },
					{ title: "Saving", ids: ["autosaveMs", "fastExport"] },
				],
			},
			{
				id: "account",
				title: "Roblox Account",
				kept: "browser",
				groups: [
					{ title: "Sign In with Roblox", ids: ["robloxAccount"] },
					{ title: "What It Downloaded", ids: ["downloadedAssets"] },
				],
			},
		],
	},
	{
		id: "appearance",
		title: "Appearance",
		icon: "palette",
		line: "Theme, motion, sizes, icons",
		pages: [
			{
				id: "themes",
				title: "Themes",
				kept: "browser",
				groups: [{ title: "", ids: ["theme"], bare: true }],
			},
			{
				id: "motion",
				title: "Motion",
				kept: "browser",
				groups: [{ title: "Motion", ids: ["lessMotion", "motionSpeed", "overshoot"] }],
			},
			{
				id: "layout",
				title: "Layout and Size",
				kept: "browser",
				groups: [
					{
						title: "Layout",
						ids: ["nextLayout", "room", "toolNames", "variablesFloat", "barPanelButtons"],
					},
					{ title: "Size of Rows", ids: ["menuRow", "treeRow"] },
					{
						title: "Classes",
						ids: ["classIcons", "nodeClassIcons", "pickerClassIcons", "classGroups"],
					},
					{ title: "The Docs", ids: ["docsFont", "docsPreviewScale"] },
				],
			},
		],
	},
	{
		id: "controls",
		title: "Controls",
		icon: "keyboard",
		line: "Keys, the Tool Ring and Plaza, mouse, pen and touch",
		pages: [
			{
				id: "keys",
				title: "Keys",
				kept: "browser",
				groups: [
					{ title: "Show Keys", ids: ["showKeys", "showKeysSide"] },
					{ title: "Every Key", ids: [], bare: true },
					{ title: "Your Background", ids: ["keysMatch"] },
					{ title: "Hands", ids: ["keysHands", "keysOneAtATime"] },
					{ title: "Keyboard", ids: ["keysLayout"] },
					{ title: "Your Keys", ids: ["keysFile"] },
				],
			},
			{
				id: "ring",
				title: "Tool Ring and Plaza",
				kept: "browser",
				groups: [
					{ title: "Tool Ring", ids: ["toolRing", "ringArrange", "ringMiddle"] },
					{ title: "Tool Plaza", ids: ["handMenu", "menuIcons", "menuRows"] },
					{ title: "Sizes", ids: ["sizeShown"] },
				],
			},
			{
				id: "pointing",
				title: "Mouse, Pen and Touch",
				kept: "browser",
				groups: [
					{ title: "Mouse and Trackpad", ids: ["wheel", "flipOrbitX", "flipOrbitY"] },
					{ title: "Colour Picker", ids: ["colourWheel", "colourPencil"] },
					{ title: "On a Phone or a Tablet", ids: ["touchControls", "actionLabels", "actionRow"] },
				],
			},
		],
	},
	{
		id: "graph",
		title: "Graph Editor",
		icon: "graph",
		line: "Grid, wires, names, new nodes",
		pages: [
			{
				id: "graphs",
				title: "Graph Editor",
				kept: "browser",
				groups: [
					{ title: "Grid", ids: ["gridPattern", "gridContrast"] },
					{ title: "Wires and Nodes", ids: ["wireStyle", "underpassShown", "roundedNodes"] },
					{ title: "Names", ids: ["wideNodes", "functionTabs"] },
					{ title: "New Nodes", ids: ["logicParens", "castNames", "concatInterpolate"] },
				],
			},
		],
	},
	{
		id: "place",
		title: "Place Editor",
		icon: "vpBox",
		line: "Editing, gizmos, drawing, your pen, graphics",
		pages: [
			{
				id: "editing",
				title: "Editing",
				kept: "browser",
				groups: [
					{
						title: "The Place",
						ids: ["modifyDataModel", "numberRepeatedNames", "askBeforeDelete"],
					},
					{
						title: "Selecting",
						ids: ["altClickSteps", "outlineWidth", "outlineMode", "outlineThrough"],
					},
					{ title: "View", ids: ["fitTerrain", "capture"] },
					{ title: "Other Devices", ids: ["shareView", "shareTrust"] },
				],
			},
			{
				id: "gizmos",
				title: "Gizmos",
				kept: "browser",
				groups: [
					{ title: "Handles", ids: ["gizmoSize", "axisBall", "keepPivotEdit"] },
					{ title: "Colours", ids: ["gizmoColours", "gizmoCustom", "gizmoEdges"] },
				],
			},
			{
				id: "drawing",
				title: "Drawing",
				kept: "browser",
				groups: [{ title: "Shape and Sketch", ids: ["drawingHand", "besideRows"] }],
			},
			{
				id: "pencil",
				title: "Pencil Settings",
				kept: "browser",
				groups: [
					{
						title: "Your Pen",
						ids: [
							"pencilTry",
							"pencilPressure",
							"pencilStart",
							"pencilLean",
							"pencilGrain",
							"pencilSteady",
							"pencilJoin",
						],
					},
				],
			},
			{
				id: "graphics",
				title: "Graphics",
				kept: "device",
				groups: [
					{ title: "Picture", ids: ["quality", "renderScale", "frameRate", "antialiasing"] },
					{ title: "When It Is Slow", ids: ["dynamicOptimization", "motionResolution", "upscale"] },
					{
						title: "What Is Drawn",
						ids: [
							"postEffects",
							"glassHides",
							"roswaalObjects",
							"sketchbookEffect",
							"previewGlobalWind",
						],
					},
					{
						title: "Light and Shadow",
						ids: [
							"lightGrid",
							"lampResolution",
							"ambientLighting",
							"skyReach",
							"skyResolution",
							"sunShadowResolution",
							"shadowMapSize",
							"skyMapPrecision",
						],
						folds: true,
					},
					{
						title: "Effects",
						ids: ["reflectionUpdates", "bloomResolution", "particleResolution", "stillFrames"],
						folds: true,
					},
					{ title: "Textures", ids: ["textureResolution", "textureCompression"], folds: true },
					{
						title: "Renderer and Shaders",
						ids: ["renderer", "shadersAhead", "shadersNow", "depthPath", "showNegativeImpact"],
						folds: true,
					},
					{
						title: "Keep or Send These Settings",
						ids: ["profileImport", "profileExport"],
						folds: true,
					},
					{ title: "3D View", ids: ["placeEditor"] },
					{ title: "", ids: ["memoryUsage"], bare: true },
				],
			},
			{
				id: "benchmark",
				title: "Benchmark",
				kept: "device",
				groups: [
					{
						title: "Run",
						ids: [
							"benchmarkRun",
							"benchmarkSmoothness",
							"benchmarkSwitch",
							"benchmarkPixels",
							"benchmarkWarm",
						],
					},
					{ title: "Results", ids: ["benchmarkCompare"] },
				],
			},
		],
	},
	{
		id: "project",
		title: "This Project",
		icon: "folder",
		line: "Compiling, Luau style, packages, exporting",
		pages: [
			{
				id: "compiling",
				title: "Compiling",
				kept: "project",
				groups: [
					{ title: "Files", ids: ["target", "sourceDir", "outDir", "flattenEmptyScripts"] },
					{ title: "When to Compile", ids: ["compileMode"] },
					{ title: "Live Sync", ids: ["liveSync", "liveSyncPauseMs", "liveSyncLarge"] },
				],
			},
			{
				id: "luau",
				title: "Luau Style",
				kept: "project",
				groups: [
					{
						title: "How It Is Written",
						ids: [
							"format",
							"indentStyle",
							"indentWidth",
							"comments",
							"castsByHierarchy",
							"conditionalBindings",
						],
					},
					{
						title: "Naming Conventions",
						ids: [
							"constants",
							"services",
							"modules",
							"variables",
							"functions",
							"parameters",
							"loopVariables",
							"flowConstants",
						],
						note: "Applied to names as you type them. Existing names don't change.",
					},
				],
			},
			{
				id: "packages",
				title: "Packages and Node Packs",
				kept: "project",
				groups: [
					{ title: "Wally Packages", ids: ["packagesShared", "packagesServer", "packagesDev"] },
					{ title: "Node Packs", ids: ["nodePaths"] },
				],
			},
			{
				id: "exporting",
				title: "Exporting",
				kept: "project",
				groups: [
					{
						title: "The Export Menu Starts With",
						ids: [
							"exportShape",
							"exportCompile",
							"exportScripts",
							"exportTrim",
							"exportSketches",
							"exportSketchNotes",
							"exportSketchEdge",
							"exportFormat",
						],
					},
				],
			},
		],
	},
	{
		id: "about",
		title: "About",
		icon: "help",
		line: "How Roswaal is made, licences",
		pages: [{ id: "about", title: "About", groups: [] }],
	},
];

/** Where each stood before there were categories, by the page and the heading it was under. */
export const STOOD: Readonly<Record<string, readonly string[]>> = {
	"Workspace › Starting": ["showLastProject", "openProjectOn"],
	"Workspace › Saving": ["autosaveMs"],
	"Editing places › Saving": ["fastExport"],
	"Roblox account": ["robloxAccount"],
	"Graphics › Roblox": ["downloadedAssets"],
	Themes: ["theme"],
	"Workspace › Motion": ["lessMotion", "motionSpeed", "overshoot"],
	"Workspace › Layout": ["nextLayout"],
	"Workspace › Panels and tabs": ["variablesFloat", "barPanelButtons", "functionTabs"],
	"Workspace › Menus and lists": ["menuRow", "treeRow"],
	"Workspace › Classes": ["classIcons", "classGroups"],
	"Nodes › Class icons": ["nodeClassIcons", "pickerClassIcons"],
	"Docs › Reading": ["docsFont", "docsPreviewScale"],
	"Workspace › Show Keys": ["showKeys", "showKeysSide"],
	Keys: ["keysMatch", "keysHands", "keysOneAtATime", "keysLayout", "keysFile"],
	"Canvas › Moving around": ["wheel", "flipOrbitX", "flipOrbitY"],
	"Themes › Colour picker": ["colourWheel", "colourPencil"],
	"Editing places › In the 3D view": [
		"touchControls",
		"altClickSteps",
		"outlineWidth",
		"outlineMode",
		"outlineThrough",
		"fitTerrain",
		"gizmoSize",
		"keepPivotEdit",
		"gizmoColours",
		"gizmoCustom",
		"gizmoEdges",
		"room",
		"toolNames",
		"toolRing",
		"ringMiddle",
		"handMenu",
		"sizeShown",
		"drawingHand",
	],
	"Workspace › On a phone or a tablet": ["actionLabels", "actionRow"],
	"Canvas › The grid": ["gridPattern", "gridContrast"],
	"Canvas › Wires and nodes": ["wireStyle", "underpassShown", "roundedNodes"],
	"Nodes › Names": ["wideNodes"],
	"Nodes › New nodes": ["logicParens", "castNames", "concatInterpolate"],
	"Editing places › The place": [
		"modifyDataModel",
		"numberRepeatedNames",
		"askBeforeDelete",
		"besideRows",
	],
	"Experimental › Places": ["capture", "roswaalObjects", "sketchbookEffect", "previewGlobalWind"],
	"Graphics › Renderer": [
		"quality",
		"renderScale",
		"frameRate",
		"antialiasing",
		"dynamicOptimization",
		"motionResolution",
		"upscale",
		"lightGrid",
		"lampResolution",
		"ambientLighting",
		"skyReach",
		"skyResolution",
		"sunShadowResolution",
		"shadowMapSize",
		"skyMapPrecision",
		"reflectionUpdates",
		"bloomResolution",
		"particleResolution",
		"stillFrames",
		"textureResolution",
		"textureCompression",
		"renderer",
		"depthPath",
		"showNegativeImpact",
	],
	"Graphics › Post effects": ["postEffects"],
	"Graphics › Transparency": ["glassHides"],
	"Graphics › Shaders": ["shadersAhead", "shadersNow"],
	"Benchmark › Settings profile": ["profileImport", "profileExport"],
	"Extensions › Place Editor": ["placeEditor"],
	"Graphics › Memory": ["memoryUsage"],
	"Benchmark › Run": [
		"benchmarkRun",
		"benchmarkSmoothness",
		"benchmarkSwitch",
		"benchmarkPixels",
		"benchmarkWarm",
	],
	"Benchmark › Results": ["benchmarkCompare"],
	"Compiling › Files": ["target", "sourceDir", "outDir"],
	"Compiling › Scripts with children": ["flattenEmptyScripts"],
	"Compiling › Compiling": ["compileMode", "format", "comments", "castsByHierarchy"],
	"Compiling › Live Sync": ["liveSync", "liveSyncPauseMs", "liveSyncLarge"],
	"Compiling › Indentation": ["indentStyle", "indentWidth"],
	"Compiling › Luau syntax": ["conditionalBindings"],
	"Compiling › Naming conventions": [
		"constants",
		"services",
		"modules",
		"variables",
		"functions",
		"parameters",
		"loopVariables",
		"flowConstants",
	],
	"Compiling › Wally packages": ["packagesShared", "packagesServer", "packagesDev"],
	"Node packs › Scanned directories": ["nodePaths"],
	"Compiling › Exporting": [
		"exportShape",
		"exportCompile",
		"exportScripts",
		"exportTrim",
		"exportSketches",
		"exportSketchNotes",
		"exportSketchEdge",
		"exportFormat",
	],
};

/** The pages there were then, by the ids a browser remembers and a link may have, and the page that has the most of each. */
export const PAGE_NOW: Readonly<Record<string, string>> = {
	packs: "packages",
	roblox: "account",
	canvas: "graphs",
	nodes: "graphs",
	workspace: "opening",
	placeEditor: "editing",
	docs: "layout",
	experimental: "graphics",
	made: "about",
	licences: "about",
	"ext:placeEditor": "graphics",
	"ext:placeEditor:scene": "graphics",
	"ext:placeEditor:benchmark": "benchmark",
};
