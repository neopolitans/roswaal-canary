/**
 * Settings as a list: the pages, and what is on them, each setting by its id,
 * its title and its words. The panel is drawn from it, so there is none on the
 * screen that is not here, and Find an Action looks through the same.
 *
 * Canvas and Nodes are drawn from it, and all an extension declares; the other
 * pages are still written out in `SettingsPanel.tsx`.
 */

import {
	EXTENSIONS,
	type ExtensionManifest,
	type SettingGroup,
	type SettingWords,
} from "../extensions/index.js";
import { keyboardHere } from "./keyboard.js";
import type { Preferences } from "./preferences.js";

/** Where a page's settings are kept, which the list is grouped by. */
export type Keeper = "project" | "browser" | "about";

export const PAGES = [
	{ id: "compiling", title: "Compiling", keeper: "project" },
	{ id: "packs", title: "Node packs", keeper: "project" },
	{ id: "roblox", title: "Roblox account", keeper: "browser" },
	{ id: "keys", title: "Keys", keeper: "browser" },
	{ id: "canvas", title: "Canvas", keeper: "browser" },
	{ id: "nodes", title: "Nodes", keeper: "browser" },
	{ id: "workspace", title: "Workspace", keeper: "browser" },
	// Editing a place: Workspace's DataModel switches and Graphics' Selection, until 1.1.0-rc.25.
	{ id: "placeEditor", title: "Editing places", keeper: "browser" },
	{ id: "themes", title: "Themes", keeper: "browser" },
	{ id: "docs", title: "Docs", keeper: "browser" },
	{ id: "experimental", title: "Experimental", keeper: "browser" },
	{ id: "made", title: "How Roswaal is made", keeper: "about" },
	{ id: "licences", title: "Licences", keeper: "about" },
] as const satisfies readonly { id: string; title: string; keeper: Keeper }[];

export type PageId = (typeof PAGES)[number]["id"];

/**
 * A page in the list: one of the editor's own, an extension's own page
 * (`ext:placeEditor`), or a page an extension adds (`ext:placeEditor:scene`).
 */
export type TabId = PageId | `ext:${string}`;

/** The extensions a window lists: the editor's. Node Design and the docs touch none yet. */
export function extensionsFor(scope: SettingsScope): readonly ExtensionManifest[] {
	return scope === "editor" ? EXTENSIONS : [];
}

/**
 * The pages a window offers. The editor has a project, and so has the
 * project's pages; Node Design has none to change. The docs have only what
 * changes how they read -- the theme and the docs' own -- and say where the
 * rest is.
 */
const OFFERED: Record<SettingsScope, readonly PageId[]> = {
	editor: PAGES.map((page) => page.id),
	designer: [
		"keys",
		"canvas",
		"nodes",
		"workspace",
		"themes",
		"docs",
		"experimental",
		"made",
		"licences",
	],
	docs: ["themes", "docs", "made", "licences"],
};

/** Where Settings opens: a page, a setting marked on it, or something looked for. */
export interface SettingsAt {
	tab?: string;
	mark?: string;
	look?: string;
}

/** Which window Settings is open in. */
export type SettingsScope = "editor" | "designer" | "docs";

/** The pages a window offers, in order: its scope's, less the project's where there is none. */
export function settingsPages(
	scope: SettingsScope,
	hasProject: boolean,
	keyboard = keyboardHere(),
) {
	return PAGES.filter(
		(page) =>
			OFFERED[scope].includes(page.id) &&
			(page.keeper !== "project" || hasProject) &&
			// With no keyboard there is nothing on it to press.
			(page.id !== "keys" || keyboard),
	);
}

/**
 * The page Settings opens on: the one asked for, or the one last open, or the
 * first. One this window does not offer -- the project's in Node Design, an
 * extension's page since renamed -- is passed over.
 */
export function openingPage(
	scope: SettingsScope,
	hasProject: boolean,
	asked: string | undefined,
	last: string | null,
): TabId {
	const offered = settingsPages(scope, hasProject);
	const ids = new Set<string>(offered.map((page) => page.id));
	for (const manifest of extensionsFor(scope)) {
		ids.add(`ext:${manifest.id}`);
		for (const page of manifest.pages) ids.add(`ext:${manifest.id}:${page.id}`);
	}
	return (
		([asked, last].find((id) => id && ids.has(id)) as TabId | undefined) ??
		// Keys leads Node Design's list, and is seldom what is wanted first.
		offered.filter((page) => page.id !== "keys")[0].id
	);
}

/** Whether every word typed is somewhere in the text, ignoring case. */
export function matches(query: string, ...texts: string[]): boolean {
	const text = texts.join(" ").toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => text.includes(word));
}

// -- what is on the pages -------------------------------------------------------------

/** A page's settings under their headings, in the order they are drawn. */
export interface ListedPage {
	id: PageId;
	/** Under its title; the project's have a note of their own. */
	note?: string;
	groups: readonly {
		title: string;
		/** A line over its rows. */
		note?: string;
		settings: Readonly<Record<string, SettingWords>>;
	}[];
	/** What it draws in a way of its own, marked with its id as a row is. */
	drawn?: Readonly<Record<string, SettingWords>>;
}

/** The ids of a page's settings: what draws the page needs a control for each. */
export type IdsOf<P extends ListedPage> = P["groups"][number]["settings"] extends infer S
	? S extends S
		? keyof S & string
		: never
	: never;

/** The cases names are written in, as each is typed. */
const CASES = ["naming", "case", "camelCase", "PascalCase", "snake_case", "convention"] as const;
const PACKAGE_HELP = "Adds new packages to the place by itself. Off, you map them by hand.";

export const CANVAS = {
	id: "canvas",
	note: "How graphs look and move.",
	groups: [
		{
			title: "The grid",
			settings: {
				gridPattern: {
					title: "Grid",
					help: "Dots or lines behind a graph.",
					asked: "Grid behind graphs",
					words: ["dots", "lines", "pattern", "background"],
				},
				gridContrast: {
					title: "Grid contrast",
					help: "How strongly the grid is drawn.",
					words: ["faint", "strong", "bright light"],
				},
			},
		},
		{
			title: "Wires and nodes",
			settings: {
				wireStyle: {
					title: "Wire shape",
					help: "How a wire goes from pin to pin.",
					words: ["wire style", "curved", "rigid", "angular", "straight", "connection"],
				},
				underpassShown: {
					title: "Wires under nodes",
					help: "Whether a wire is seen where a node covers it.",
					words: ["dashed", "hidden", "behind"],
				},
				roundedNodes: {
					title: "Node corners",
					help: "Getters and reroutes keep their own shape.",
					words: ["rounded", "square", "sharp"],
				},
			},
		},
		{
			title: "Moving around",
			settings: {
				wheel: {
					title: "Scrolling",
					help: "Whether scrolling pans or zooms.",
					words: ["scroll", "wheel", "trackpad", "pan", "zoom"],
				},
				flipOrbitX: {
					title: "Flip horizontal camera controls",
					help: "Swiping sideways turns the camera the other way.",
					words: ["invert", "reverse", "orbit", "camera left right"],
				},
				flipOrbitY: {
					title: "Flip vertical camera controls",
					help: "Swiping up or down tilts the camera the other way.",
					words: ["invert", "reverse", "orbit", "camera up down"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const NODES = {
	id: "nodes",
	note: "How nodes look, and how new ones start.",
	groups: [
		{
			title: "Names",
			settings: {
				wideNodes: {
					title: "Long names",
					help: "Shorten them, or widen the node to fit.",
					asked: "Long names on nodes",
					words: ["shorten", "widen", "wide", "cut off"],
				},
			},
		},
		{
			title: "Class icons",
			settings: {
				nodeClassIcons: {
					title: "On nodes",
					help: "On nodes that name a class, such as Get Service.",
					asked: "Class icons on nodes",
					words: ["picture", "glyph"],
				},
				pickerClassIcons: {
					title: "In class pickers",
					help: "Beside each class's name.",
					asked: "Class icons in class pickers",
					words: ["picture", "glyph", "list"],
				},
			},
		},
		{
			title: "New nodes",
			settings: {
				logicParens: {
					title: "Logic",
					help: "Brackets on a new And, Or, Not or comparison.",
					asked: "Brackets on new logic nodes",
					words: ["parentheses", "and", "or", "not", "compare"],
				},
				castNames: {
					title: "Cast",
					help: "What a new Cast shows.",
					asked: "What a new Cast shows",
					words: ["type", "::"],
				},
				concatInterpolate: {
					title: "Concatenate",
					help: "How a new Concatenate joins text.",
					asked: "How a new Concatenate joins text",
					words: ["string", "interpolate", "backticks", "join"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const COMPILING = {
	id: "compiling",
	groups: [
		{
			title: "Files",
			settings: {
				target: {
					title: "Builds for",
					help: "Where your Luau runs. New graphs start with this.",
					asked: "What graphs are built for",
					words: ["roblox", "lune", "target", "runtime"],
				},
				sourceDir: {
					title: "Graphs folder",
					help: "Holds the project's graphs and node maps.",
					words: ["path", "directory", "source"],
				},
				outDir: {
					title: "Luau folder",
					help: "Where built Luau is saved. Rojo syncs this folder.",
					words: ["path", "directory", "output", "src", "lua"],
				},
			},
		},
		{
			title: "Compiling",
			settings: {
				compileMode: {
					title: "Build",
					help: "Dynamic builds as you edit. Manual waits for you to press Build.",
					asked: "Build as you edit, or when you say",
					words: ["compile", "dynamic", "manual", "automatic"],
				},
				format: {
					title: "Format with stylua",
					help: "Formats built Luau, if stylua is installed.",
					words: ["style", "tidy", "prettify"],
				},
				comments: {
					title: "Comments in the Luau",
					help: "Writes comment box titles above the code they cover.",
					words: ["comment boxes", "titles", "code"],
				},
				castsByHierarchy: {
					title: "Skip unnecessary casts",
					help: "After an Is A check, leaves out casts it already covers.",
					words: ["type", "is a"],
				},
			},
		},
		{
			title: "Live Sync",
			settings: {
				liveSync: {
					title: "Live Sync",
					help: "Updates the graph as you type in its Luau.",
					detail:
						"Off, your typing is a draft until you press Apply to graph. On, it applies each time you pause, as one step to undo.",
					words: ["code to graph", "apply"],
				},
				liveSyncPauseMs: {
					title: "Wait before applying",
					help: "How long you stop typing for.",
					asked: "How long Live Sync waits",
					words: ["delay", "pause", "seconds"],
				},
				liveSyncLarge: {
					title: "Large edits",
					help: "Edits that remove 10 or more nodes or rebuild the graph.",
					asked: "Large edits in Live Sync",
					words: ["ask first", "remove nodes"],
				},
			},
		},
		{
			title: "Naming conventions",
			note: "Applied to names as you type them. Existing names don't change.",
			settings: {
				constants: {
					title: "Constants",
					help: "Constants for the whole script.",
					asked: "How constants are named",
					words: CASES,
				},
				services: {
					title: "Services",
					help: "The variable each service is kept in.",
					asked: "How services are named",
					words: CASES,
				},
				modules: {
					title: "Modules",
					help: "The variable each required module is kept in.",
					asked: "How modules are named",
					words: CASES,
				},
				variables: {
					title: "Variables",
					help: "Script variables and locals.",
					asked: "How variables are named",
					words: CASES,
				},
				functions: {
					title: "Functions",
					help: "Function names.",
					asked: "How functions are named",
					words: CASES,
				},
				parameters: {
					title: "Parameters",
					help: "Function parameters.",
					asked: "How parameters are named",
					words: CASES,
				},
				loopVariables: {
					title: "Loop variables",
					help: "A loop's counter, key and value.",
					asked: "How loop variables are named",
					words: CASES,
				},
				flowConstants: {
					title: "Const locals",
					help: "Name them like constants or like variables.",
					asked: "How const locals are named",
					words: CASES,
				},
			},
		},
		{
			title: "Indentation",
			settings: {
				indentStyle: {
					title: "Indent with",
					help: "Used in built Luau, and by stylua.",
					asked: "Indent with tabs or spaces",
					words: ["tab", "tabs", "spaces", "indentation"],
				},
				indentWidth: {
					title: "Spaces per level",
					help: "Spaces in each level.",
					words: ["indent", "indentation", "tab width"],
					beside: "indentStyle",
				},
			},
		},
		{
			title: "Wally packages",
			settings: {
				packagesShared: {
					title: "Shared",
					help: PACKAGE_HELP,
					asked: "Where shared Wally packages go",
					words: ["Packages", "sync"],
				},
				packagesServer: {
					title: "Server",
					help: PACKAGE_HELP,
					asked: "Where server Wally packages go",
					words: ["ServerPackages", "sync"],
				},
				packagesDev: {
					title: "Dev",
					help: PACKAGE_HELP,
					asked: "Where dev Wally packages go",
					words: ["DevPackages", "sync"],
				},
			},
		},
		{
			title: "Scripts with children",
			settings: {
				flattenEmptyScripts: {
					title: "Tidy empty script folders",
					help: "When a script loses its last child, its folder goes too. It works the same either way.",
					words: ["init", "flatten"],
				},
			},
		},
		{
			title: "Luau syntax",
			settings: {
				conditionalBindings: {
					title: "Use if local and while local",
					help: "Newer, shorter Luau for Bind. Off writes the older form.",
					words: ["beta", "new syntax"],
				},
			},
		},
		{
			title: "Exporting",
			settings: {
				exportShape: {
					title: "Export starts as",
					help: "What the Export menu offers first.",
					asked: "What Export starts as",
					words: ["zip", "place", "project"],
				},
				exportCompile: {
					title: "Before exporting",
					help: "Build any graphs that are out of date.",
					asked: "Build before exporting",
					words: ["compile first", "export as it is"],
				},
				exportScripts: {
					title: "Scripts in the place",
					help: "Put your project's scripts into the exported place.",
					words: ["export", "add scripts"],
				},
				exportTrim: {
					title: "Editor data",
					help: "Trimmed, shapes are plain parts, and players load less.",
					asked: "Editor data in an exported place",
					words: ["trim", "smaller file", "shapes"],
				},
				exportSketches: {
					title: "Sketches in Studio",
					help: "Puts your sketch in the exported place, for Studio to show.",
					words: ["export", "layers", "beams"],
				},
				exportSketchNotes: {
					title: "Notes in Studio",
					help: "The writing in your sketch goes too.",
					words: ["export", "sketches", "writing"],
				},
				exportSketchEdge: {
					title: "Dark Edge",
					help: "A dark line round the notes, easier to read.",
					asked: "Dark Edge on notes in Studio",
					words: ["export", "sketches", "outline"],
				},
				exportFormat: {
					title: "Place file type",
					help: ".rbxlx leaves out a few properties. The Export menu lists them.",
					words: ["rbxl", "rbxlx", "xml", "export"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const PACKS = {
	id: "packs",
	note: "Adds nodes from folders in your project.",
	groups: [
		{
			title: "Scanned directories",
			settings: {
				nodePaths: {
					title: "Folders",
					help: "Paths start at the project's folder. Removing one deletes nothing.",
					asked: "Folders of node packs",
					words: ["custom nodes", "path", "directory", "add a pack"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const WORKSPACE = {
	id: "workspace",
	note: "The layout, the keys shown, saving, and what opens first.",
	groups: [
		{
			title: "Layout",
			settings: {
				nextLayout: {
					title: "New Layout",
					help: "Off brings back the Legacy Layout.",
					words: ["old layout", "legacy", "interface"],
				},
			},
		},
		{
			title: "Motion",
			settings: {
				lessMotion: {
					title: "Reduced UX Animations",
					help: "Tools and panels are in their place at once.",
					words: [
						"animation",
						"animations",
						"motion",
						"dizzy",
						"motion sickness",
						"movement",
						"transitions",
						"instant",
					],
				},
				motionSpeed: {
					title: "Animation speed",
					help: "How fast tools and panels come and go.",
					words: ["animation", "animations", "motion", "slower", "faster", "slow", "fast"],
				},
				overshoot: {
					title: "Overshoot",
					help: "How far past their place tools go before they click in.",
					words: ["bounce", "click", "spring", "animation", "motion", "wobble"],
				},
			},
		},
		{
			title: "Show Keys",
			settings: {
				showKeys: {
					title: "Show Keys",
					help: "Whether the keys you can press are shown over your work.",
					words: ["shortcuts", "hints", "while held", "always"],
					needs: ["keyboard"],
				},
				showKeysSide: {
					title: "Corner",
					help: "Where the keys are shown.",
					asked: "Corner for Show Keys",
					words: ["left", "right", "shortcuts"],
					needs: ["keyboard"],
					beside: "showKeys",
				},
			},
		},
		{
			title: "Saving",
			settings: {
				autosaveMs: {
					title: "Save graphs",
					help: "How soon after an edit.",
					words: ["autosave", "automatic", "delay"],
				},
			},
		},
		{
			title: "Panels and tabs",
			settings: {
				variablesFloat: {
					title: "Variables panel",
					help: "Beside the graph, or in its own window.",
					words: ["docked", "floating", "window"],
				},
				barPanelButtons: {
					title: "Panel buttons",
					help: "Project and Inspector in the top bar.",
					words: ["hide", "show", "toolbar"],
				},
				functionTabs: {
					title: "Shorten function tabs",
					help: "Show only one of the two names on a tab.",
					words: ["tab name", "long tabs"],
				},
			},
		},
		{
			title: "Menus and lists",
			settings: {
				menuRow: {
					title: "Row height",
					help: "In menus and lists of actions.",
					detail:
						"20 to 64 pixels. Until you set it, a mouse has 20 to 40 by the size of the window, a pen 44 or 48, and a finger 44 to 56. Larger text in your browser or device makes rows taller.",
					words: [
						"menu size",
						"bigger menus",
						"compact",
						"taller",
						"text size",
						"font size",
						"bigger text",
						"bigger buttons",
					],
				},
				treeRow: {
					title: "DataModel row height",
					help: "How tall each instance's row is in DataModel.",
					words: ["tree", "explorer", "compact", "taller"],
				},
			},
		},
		{
			title: "On a phone or a tablet",
			settings: {
				actionLabels: {
					title: "Action buttons",
					help: "Icons alone, or with their names.",
					words: ["text", "labels", "phone", "tablet"],
				},
				actionRow: {
					title: "Action row",
					help: "Where the row of action buttons is.",
					words: ["buttons", "phone", "tablet", "bar"],
				},
			},
		},
		{
			title: "Classes",
			settings: {
				classIcons: {
					title: "Class icons",
					help: "Filled or outlined.",
					words: ["solid", "outline", "glyphs", "pictures"],
				},
				classGroups: {
					title: "Sort classes",
					help: "How lists of classes are grouped.",
					words: ["order", "group", "family", "purpose"],
				},
			},
		},
		{
			title: "Starting",
			settings: {
				showLastProject: {
					title: "Start with the last project",
					help: "Off, Roswaal starts at your projects.",
					words: ["startup", "open", "reopen", "recent"],
				},
				openProjectOn: {
					title: "Open projects in",
					help: "Whether a project opens at its graphs or its place.",
					asked: "Open projects in graphs or place",
					words: ["startup", "place editor", "graphs"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const EDITING = {
	id: "placeEditor",
	note: "How your place can be changed and saved.",
	groups: [
		{
			title: "The place",
			settings: {
				modifyDataModel: {
					title: "Enable Place Editing",
					help: "Add, move, change and delete things in your place. Roswaal backs it up first.",
					words: ["read only", "edit", "change the place", "allow"],
				},
				numberRepeatedNames: {
					title: "Number repeated names",
					help: "Part, Part2, Part3.",
					words: ["rename", "duplicate names", "same name"],
				},
				askBeforeDelete: {
					title: "Ask before deleting",
					help: "Off, Undo still brings them back. Scripts linked to your project always ask.",
					words: ["confirm", "warning", "delete"],
				},
			},
		},
		{
			title: "Saving",
			settings: {
				fastExport: {
					title: "Faster saving",
					help: "Skips the final check that the file matches what you see. Quicker on large places, but a mistake by Roswaal could go unnoticed.",
					words: ["quick save", "slow save", "check", "verify"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const THEMES = {
	id: "themes",
	note: "Colours for the whole of Roswaal.",
	drawn: {
		theme: {
			title: "Theme",
			help: "The colours of the whole of Roswaal.",
			words: ["dark", "light", "colour scheme", "color scheme", "night", "dark mode", "system"],
		},
	},
	groups: [
		{
			title: "Colour picker",
			settings: {
				colourWheel: {
					title: "Colour wheel",
					help: "Also in the picker, at its top right.",
					words: ["color wheel", "picker", "square", "triangle"],
				},
				colourPencil: {
					title: "Pencil",
					help: "Light is fine: press lightly to move slowly.",
					asked: "Pencil in the colour picker",
					words: ["pressure", "pen", "stylus", "color"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const DOCS_PAGE = {
	id: "docs",
	note: "How the docs look.",
	groups: [
		{
			title: "Reading",
			settings: {
				docsFont: {
					title: "Font",
					help: "What the docs are written in.",
					asked: "Font of the docs",
					words: ["serif", "mono", "typeface", "reading", "text"],
				},
				docsPreviewScale: {
					title: "Picture size",
					help: "Drag a large picture to look around it.",
					asked: "Picture size in the docs",
					words: ["larger", "zoom", "graphs", "scale"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const EXPERIMENTAL = {
	id: "experimental",
	note: "New, and still changing.",
	groups: [
		{
			title: "Places",
			settings: {
				roswaalObjects: {
					title: "Roswaal objects",
					help: "Roswaal's own effects, such as SSREffect. Off, they show as Folders.",
					words: ["effects", "weather", "clouds", "reflections"],
				},
				sketchbookEffect: {
					title: "Sketchbook effect",
					help: "Draws a place's SketchbookEffect. Needs Roswaal objects.",
					words: ["drawing", "paper", "painterly", "cartoon", "style"],
				},
				capture: {
					title: "Capture",
					help: "Take pictures and videos of your place.",
					asked: "Capture pictures and videos",
					words: ["screenshot", "record", "camera", "photo"],
				},
				previewGlobalWind: {
					title: "Preview GlobalWind",
					help: "Moves clouds and grass with Workspace.GlobalWind.",
					words: ["wind", "clouds", "grass"],
				},
			},
		},
	],
} as const satisfies ListedPage;

export const ROBLOX = {
	id: "roblox",
	note: "Sign in to load images and meshes from Roblox.",
	groups: [],
	drawn: {
		robloxAccount: {
			title: "Roblox account",
			help: "Sign in to load images and meshes from Roblox.",
			words: ["sign in", "sign out", "log in", "login", "user"],
		},
	},
} as const satisfies ListedPage;

export const KEYS_PAGE = {
	id: "keys",
	groups: [],
	drawn: {
		keysHands: {
			title: "Keys for",
			help: "Left or Right puts every key under that hand. Those you changed stay.",
			asked: "Keys for one hand",
			words: ["left handed", "right handed", "one handed", "shortcuts"],
		},
		keysOneAtATime: {
			title: "One at a time",
			help: "Press Shift and let go, then the key.",
			asked: "Press keys one at a time",
			words: ["sticky keys", "modifier", "accessibility"],
		},
		keysLayout: {
			title: "Layout",
			help: "Keys are shown as yours has them printed.",
			asked: "Keyboard layout",
			words: ["azerty", "qwertz", "qwerty", "dvorak"],
		},
		keysFile: {
			title: "Your keys",
			help: "As a file, to keep or to share.",
			asked: "Keep, share or reset your keys",
			words: ["export", "import", "save", "reset", "shortcuts"],
		},
	},
} as const satisfies ListedPage;

/** The editor's own pages that are drawn from here, in Settings' order. */
export const LISTED: readonly ListedPage[] = [
	COMPILING,
	PACKS,
	ROBLOX,
	KEYS_PAGE,
	CANVAS,
	NODES,
	WORKSPACE,
	EDITING,
	THEMES,
	DOCS_PAGE,
	EXPERIMENTAL,
];

/** The setting that `id` comes under, for while it is not drawn itself. */
export const besideOf = (id: string): string | undefined =>
	LISTED.flatMap(({ groups }) => groups.map(({ settings }) => settings[id]?.beside)).find(Boolean);

/** Pages found already as what is on them: the action Keys, the theme and the account. */
const BY_ANOTHER_NAME: readonly PageId[] = ["keys", "themes", "roblox"];

/** One setting, and where it is; or a whole page, with no id. */
export interface ListedSetting extends SettingWords {
	id: string;
	/** The page it is on, for Settings to open at. */
	tab: TabId;
}

const listed = (tab: TabId, rows: Readonly<Record<string, SettingWords>>): ListedSetting[] =>
	Object.entries(rows).map(([id, words]) => ({ ...words, id, tab }));

/** Whether Settings' own search would show it for `text`. */
export const says = (
	{ title, help, detail = "", words = [] }: SettingWords,
	text: string,
): boolean => matches(text, title, help, detail, ...words);

/** Every setting there is in a window, in Settings' order; `on` says which extensions are. */
export function settingsIn(
	scope: SettingsScope,
	{
		hasProject,
		prefs,
		touch,
		on,
	}: {
		hasProject: boolean;
		prefs: Preferences;
		/** Its main pointer is a finger. */
		touch: boolean;
		on: (manifest: ExtensionManifest) => boolean;
	},
): ListedSetting[] {
	const declared = (tab: TabId, groups: readonly SettingGroup[] = []): ListedSetting[] =>
		groups.flatMap(({ settings }) =>
			settings.map((decl) => ({ ...wordsOf(decl), id: decl.key, tab })),
		);
	const extensions = extensionsFor(scope);
	const own = settingsPages(scope, hasProject).flatMap((page) => [
		...LISTED.filter((one) => one.id === page.id).flatMap((one) => [
			...listed(page.id, one.drawn ?? {}),
			...one.groups.flatMap((group) => listed(page.id, group.settings)),
		]),
		...(page.id === "placeEditor"
			? extensions
					.filter(on)
					.flatMap((manifest) => [
						...declared(page.id, manifest.placeEditing),
						...listed(page.id, manifest.placeEditingOwn ?? {}),
					])
			: []),
	]);
	const theirs = extensions.flatMap((manifest) => [
		// Its switch, whether it is on or not.
		{
			title: manifest.name,
			help: manifest.offNote,
			words: ["extension", "turn on", "turn off"],
			id: manifest.id,
			tab: `ext:${manifest.id}` as const,
		},
		...(on(manifest) ? manifest.pages : []).flatMap((page) => {
			const tab = `ext:${manifest.id}:${page.id}` as const;
			return [...declared(tab, page.groups), ...listed(tab, page.own ?? {})];
		}),
	]);
	const pages: ListedSetting[] = [
		...settingsPages(scope, hasProject)
			.filter(({ id }) => !BY_ANOTHER_NAME.includes(id))
			.map(({ id, title }) => ({ id: "", tab: id, title, help: `Settings › ${title}.` })),
		...extensions.filter(on).flatMap((manifest) =>
			manifest.pages.map(({ id, title, note }) => ({
				id: "",
				tab: `ext:${manifest.id}:${id}` as const,
				title,
				help: note,
			})),
		),
	];
	return [...own, ...theirs, ...pages].filter(({ needs = [] }) =>
		needs.every((need) =>
			need === "touch"
				? touch
				: need === "keyboard"
					? keyboardHere()
					: prefs[need as keyof Preferences] === true,
		),
	);
}

const wordsOf = ({ title, help, detail, words, asked, needs }: SettingWords): SettingWords => ({
	title,
	help,
	detail,
	words,
	asked,
	needs,
});
