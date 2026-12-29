/**
 * Per-developer preferences.
 *
 * ## Why these are not in `roswaal.json`
 *
 * `roswaal.json` is committed. It describes the *project* — where graphs live,
 * what they compile to, whether stylua runs — and every developer on a
 * repository has to agree about all of it. A colour scheme is the opposite kind
 * of setting: nobody else's business, and a change to it should never turn up
 * in a diff. Putting one in the other's file is how a theme preference becomes
 * a merge conflict.
 *
 * So the split is by *who the setting belongs to*, not by how it feels:
 *
 * | | Lives in | Shared |
 * | --- | --- | --- |
 * | Project settings | `roswaal.json` | yes, and committed |
 * | Preferences | this, in `localStorage` | no, per browser profile |
 *
 * ## Why `localStorage` and not a file
 *
 * The daemon could store these, in a preferences file in the project, as some
 * tools do. The reason not to here is `/docs`: the
 * documentation is a second window onto the same bundle at the same origin, and
 * it is also served as a *static site* with no daemon behind it at all. Only
 * `localStorage` is readable in every one of those cases, so it is the one
 * place a theme can be stored and have the docs honour it too.
 *
 * The cost is that preferences do not follow a developer to another browser,
 * which is the right thing to give up: they are small, and there are a handful.
 *
 * ## One key
 *
 * Every preference is in one `localStorage` blob rather than a key each. One
 * blob means a preference added later does not need a migration, and reading
 * them is one parse rather than a lookup per field.
 */

import { RUNTIME_LABEL, RUNTIME_SUMMARY, RUNTIMES, type Runtime } from "../core/nodes/runtimes.js";
import { IS_CANARY } from "./channel.js";
import type { WireStyle } from "./geometry.js";
import { menuRowOf, treeRowOf } from "./menuRow.js";
import { OVERSHOOT, OVERSHOOTS, SPEEDS } from "./motion.js";
import { DEFAULT_LAYOUT, type Layout, readLayout } from "./panels.js";
import { DRAW_MODES, type DrawingLayouts } from "./panelsAside.js";

/**
 * What the node menu can be narrowed to.
 *
 * Two axes in one control, deliberately. Three of the options say which
 * **runtime** a node needs; `graph` says it came from **this document** rather
 * than from the library at all — a variable you named, a local, a function, a
 * parameter. They are not the same kind of claim, and a reader opening a
 * search box is not asking two questions: they are asking "narrow this", and
 * these are the ways it narrows.
 *
 * Mutually exclusive for the same reason. "This graph, but only the Luau ones"
 * is not a question anybody has — everything a graph declares is as portable
 * as the graph is.
 */
export type MenuFilter = Runtime | "graph";

/** The order they are offered in: what you wrote first, then the library. */
export const MENU_FILTERS: readonly MenuFilter[] = ["graph", ...RUNTIMES];

export const FILTER_LABEL: Record<MenuFilter, string> = {
	graph: "This graph",
	...RUNTIME_LABEL,
};

export const FILTER_SUMMARY: Record<MenuFilter, string> = {
	graph: "The variables, locals, functions and parameters this graph declares.",
	...RUNTIME_SUMMARY,
};

/**
 * Where the blob lives.
 *
 * Exported because a `storage` event says which key moved, and a window that
 * repaints itself for somebody else's key is a window that repaints for every
 * unrelated thing on the origin.
 */
export const PREFERENCES_KEY = "roswaal.preferences";
const KEY = PREFERENCES_KEY;

/** The choice of Harbour by day and Aemoria by night. Not a theme's name, and stored as it is here. */
export const BY_DAY_AND_NIGHT = "Harbour and Aemoria";
/** The same of their high contrast ones. */
export const CONTRAST_BY_DAY_AND_NIGHT = "Harbour and Aemoria, High Contrast";

/** What light a pair of themes is worn in: the device's, or always one of them. */
export type ThemeLight = "device" | "day" | "night";

export interface Preferences {
	/**
	 * The theme, by what it is kept as (`themeKey`): `BY_DAY_AND_NIGHT` for the
	 * two somebody new starts with, `CONTRAST_BY_DAY_AND_NIGHT`, `own:` and an id for one of one's own, or
	 * `null` for Classic System, the stylesheet's own light and dark.
	 *
	 * One that is there no more falls back to Classic System rather than
	 * failing, so deleting a theme cannot brick the editor.
	 */
	theme: string | null;
	/** For the themes that are one by day and another by night. */
	themeLight: ThemeLight;
	/**
	 * How long after the last edit a graph is written, in milliseconds.
	 *
	 * A delay rather than an on/off switch, deliberately. There is no separate
	 * saved copy of a graph — the file *is* the document — so switching
	 * autosave off would not give you an unsaved buffer, it would give you a
	 * document that quietly stops matching the thing it claims to be. What a
	 * developer actually wants from that switch is usually "stop writing while
	 * I am still dragging", and a longer delay is that.
	 */
	autosaveMs: number;
	/**
	 * Reopen the last project on load, rather than starting at the gallery.
	 * Stored under a name of its own since 1.1.0: the old one,
	 * reopenLastProject, was saved as on for everyone, its default then.
	 */
	showLastProject: boolean;
	/**
	 * What a project opens on when nothing of it is put back: its place in the
	 * 3D view, or its graphs (`firstView.ts`). Automatic opens the place of a
	 * project that has no graphs.
	 */
	openProjectOn: OpenProjectOn;
	/**
	 * How wires are drawn: curved, rigid, or rigid with its corners cut.
	 *
	 * Purely how the graph looks — nothing about what it means or what it
	 * compiles to — which is why it is here and not in the document. People have
	 * patched other node editors to get the two rigid styles; shipping them saves
	 * anyone that.
	 */
	wireStyle: WireStyle;
	/**
	 * Rounded corners on ordinary nodes.
	 *
	 * **Capsules and reroute knots keep their shapes.** A getter is a pill and a
	 * knot is a circle because the *form* is what says "this is a value" and
	 * "this is just a bend in the wire" — they have no header and no title to
	 * say it instead. Squaring those off would not be a style preference, it
	 * would delete the signal.
	 */
	roundedNodes: boolean;
	/**
	 * A wire passing under a node it does not join has its hidden stretch drawn
	 * faint and dashed across the node (`core/underpass.ts`). Off leaves the
	 * stretch out; the wire is still cut back round the node either way, so it
	 * never reads as starting at a pin there (the author, 15 Dec 2026).
	 */
	underpassShown: boolean;
	/**
	 * The grid behind graphs: a dot at every point Shift-drag snaps to, or the
	 * ruled lines Roswaal drew before 0.150.0.
	 *
	 * Dots by default, because they mark where a node can land without ruling
	 * the canvas into cells, and leave the nodes and wires the strongest thing
	 * on it. Lines stay for anyone who judges alignment by them.
	 */
	gridPattern: GridPattern;
	/**
	 * How strongly the grid draws. `auto` is light, and strong when the system
	 * asks for more contrast -- decided by the stylesheet, so it follows the
	 * system as it changes. The other three are a choice that stays put.
	 */
	gridContrast: GridContrast;
	/**
	 * Class icons filled, or drawn as outlines. Filled by default: at 14px a
	 * filled icon reads as its colour first, which is what says its purpose.
	 */
	classIcons: ClassIconStyle;
	/**
	 * How a list of classes is grouped: by purpose -- every sound class together,
	 * whatever it inherits from -- or by family, the ancestor just below
	 * `Instance`, as it was before 0.221.0.
	 */
	classGroups: ClassGroups;
	/**
	 * Row height, in pixels, in every menu, the search and Keys: one of
	 * `MENU_ROWS` (menuRow.ts), or null, by itself: by what points and the room.
	 */
	menuRow: number | null;
	/** Reduced UX Animations (motion.ts): on, off, or null for what the system asks for. */
	lessMotion: boolean | null;
	/** Animation speed, in per cent of what it is written as: one of `SPEEDS` (motion.ts). */
	motionSpeed: number;
	/** How far past their place tools go before they click in, in per cent: one of `OVERSHOOTS`. */
	overshoot: number;
	/** DataModel row height, in pixels: one of `TREE_ROWS` (menuRow.ts), or null for this screen's own. */
	treeRow: number | null;
	/**
	 * What scrolling over the graph does, with nothing held.
	 *
	 * A mouse wheel has one axis and is how Windows users have always zoomed a
	 * node graph. A trackpad has two, and binding both to zoom leaves a Mac —
	 * and an iPad with a keyboard case — no way to move around at all, because
	 * the two-finger drag *is* the scroll. Pinching zooms under every choice:
	 * browsers report it as a scroll with Ctrl held, or as a gesture in Safari.
	 *
	 * `auto` is decided per machine by `wheelAction`, not stored as its answer,
	 * so the same preferences blob synced between a Mac and a PC is right on both.
	 */
	wheel: WheelChoice;
	/**
	 * Show Keys: the keys and gestures that do something now, over the work.
	 * While something is held by default: calm until Shift is held, and then it
	 * says what Shift does, which nothing on the page gave away.
	 */
	showKeys: ShowKeys;
	/** The corner it is in. The left, clear of a right hand on a pen display. */
	showKeysSide: "left" | "right";
	/**
	 * Two fingers on a trackpad turn the 3D view the other way: sideways, and up
	 * and down, each on its own. MacBooks disagreed about both (the author, 20
	 * and 23 Dec 2026), so it is the hand on the trackpad that decides.
	 */
	flipOrbitX: boolean;
	flipOrbitY: boolean;
	/**
	 * How the action buttons under the graph are drawn on a phone or a tablet:
	 * each action's glyph, or its name. Icons keep the row to one line on a
	 * phone; words are there for anybody who would rather read than learn eight
	 * pictures.
	 */
	actionLabels: ActionLabels;
	/**
	 * Whether the action row's buttons each stand on their own over the graph,
	 * or share one bar, the way the graph's floating tools do.
	 */
	actionRow: ActionRowStyle;
	/**
	 * What a node does when its header is longer than the node is wide.
	 *
	 * `false` truncates, which is what a node has always done: the title
	 * ellipsises and the whole of it is in the tooltip and the Inspector. `true`
	 * widens the node instead, so `Declare Local (restores)` is readable on the
	 * canvas without hovering it.
	 *
	 * A preference rather than a property of the graph — it changes nothing
	 * about what the graph means — but unlike the other looks it moves *pins*,
	 * so the wire router and the documentation's pictures are computed from the
	 * same width. A node and its picture are never two different sizes.
	 */
	wideNodes: boolean;
	/** A node shows the class it names in its header: Get Service's service, New Instance's class. */
	nodeClassIcons: boolean;
	/** A class picker on a node shows its class's icon before the name. */
	pickerClassIcons: boolean;
	/**
	 * The left and right column buttons in the top bar. Off, the Panels menu
	 * holds both, which leaves the bar's room to the tabs. A touch screen shows
	 * them whatever this says: there, they slide the columns out.
	 */
	barPanelButtons: boolean;
	/** The Refactor panel realigns what it changed after each change. */
	realignAfterRefactor: boolean;
	/**
	 * Whether a new operator pill starts out bracketing its expression.
	 *
	 * A *default for new nodes*, not a switch over the graph. Whether a node
	 * brackets what it works out is stored on the node, so it travels with the
	 * graph and reads the same on everybody's machine -- this only decides what
	 * a node you drop today starts as, which is a question about your hands
	 * rather than about the file.
	 *
	 * Off, because the emitter brackets exactly what Luau's precedence requires
	 * and nothing more, and `not humanoid or not root` is the line the module
	 * this was found in actually contains.
	 */
	logicParens: boolean;
	/**
	 * What a new cast pill writes in its middle: `::`, or the node's name.
	 *
	 * A default for new nodes, exactly as `logicParens` is, and for the same
	 * reason — the choice is stored on the node, because it sets the pill's
	 * width and a node has to be the same size on everybody's machine.
	 *
	 * Symbol by default: `value :: BasePart` is the line the cast writes, and a
	 * pill that says what the generated code says is the shorter path between
	 * the graph and the file.
	 */
	castNames: boolean;
	/**
	 * What a new **Concatenate** writes: a join, or Luau's interpolated string.
	 *
	 * A default for new nodes, exactly as `castNames` is, and for the same
	 * reason: which form a node writes is part of the file everybody reads, so
	 * it is stored on the node and this only decides where a new one begins.
	 */
	concatInterpolate: boolean;
	/**
	 * What a function's tab says. In full it is `ƒ hide (Occupancy)`; shortened,
	 * one of the two names. The tooltip keeps both either way.
	 */
	functionTabs: FunctionTabs;
	/** The typeface the docs are read in. Code keeps its own monospace either way. */
	docsFont: DocsFont;
	/**
	 * Show the release notes from before Roswaal was public.
	 *
	 * Everything up to 0.59.1 was written while nobody else could run it. It is
	 * kept because the reasoning in it is still the reasoning behind the tool,
	 * and hidden because a reader looking for what changed last week should not
	 * have to scroll two years of a private project to find it.
	 */
	showPreReleaseNotes: boolean;
	/** Which scope Script analysis shows: the open graph, or the whole project. */
	analysisScope: "script" | "project";
	/**
	 * Script analysis's size in its place under the graph, dragged by its top
	 * and right edges; null for as big as what it lists, up to its usual cap.
	 */
	analysisSize: AnalysisSize | null;
	/**
	 * The Properties panel changes the place file's properties, rather than
	 * only showing them. Off until asked for: it writes a file Studio owns.
	 */
	modifyDataModel: boolean;
	/**
	 * Save and Export hold a binary place only to being whole -- every chunk
	 * framed and opening -- rather than reading it whole and comparing it with
	 * the place shown. Faster on a large place; off unless asked for.
	 */
	fastExport: boolean;
	/**
	 * An instance added or duplicated in DataModel whose name a sibling has
	 * takes a number at its end ("Part2"). Off unless asked for: Studio
	 * leaves the names the same.
	 */
	numberRepeatedNames: boolean;
	/**
	 * Deleting instances asks first. Off unless asked for: a deletion is one
	 * step to undo. One that unlinks project files' scripts always asks.
	 */
	askBeforeDelete: boolean;
	/**
	 * The New Layout, of the graph editor and the place editor: Settings ›
	 * Appearance › Layout and Size. On by default in every build from 1.1.0-rc.28; off is the
	 * Legacy Layout. What a stored value means is `layoutOf`'s.
	 */
	nextLayout: boolean;
	/**
	 * `nextLayout` was picked by the user, in Settings. Without it, a stored
	 * `nextLayout` is only what a build wrote with everything else.
	 */
	layoutChosen: boolean;
	/**
	 * Roswaal's own objects in a place (`roswaalObjects.ts`): shown as their
	 * class in the DataModel, added from the editor, and drawn. Off, such a
	 * Folder is shown and kept as the Folder it is.
	 */
	roswaalObjects: boolean;
	/**
	 * A SketchbookEffect in a place is drawn. Its own switch; nothing of it is
	 * drawn without `roswaalObjects` as well.
	 */
	sketchbookEffect: boolean;
	/**
	 * The 3D view's Capture button: a screenshot or a video of the place
	 * (`viewport/capture.ts`). Off, the bar has no such button.
	 */
	capture: boolean;
	/**
	 * The 3D view moves what Workspace.GlobalWind moves in a running
	 * experience: Terrain's Clouds drift and its grass sways. Off by default,
	 * as Studio's editor holds them still; a CloudEffect may say otherwise
	 * for its clouds (its Wind).
	 */
	previewGlobalWind: boolean;
	/**
	 * The New Layout has opened its DataModel panel once, after Project. It
	 * starts shut in a stored layout; from then on it is the user's to close.
	 */
	dataModelOffered: boolean;
	/** The hidden schemes found on the Themes page, by name: listed from then on. */
	foundThemes: string[];
	/**
	 * What the node menu is narrowed to, or `null` for everything.
	 *
	 * On top of the filter the graph's own target already applies, not instead
	 * of it: a Lune graph never offers a Roblox node whatever this says.
	 *
	 * A preference rather than per-graph state because it is a way of working
	 * rather than a property of a document, and because a filter that resets
	 * every time the menu opens is one nobody uses twice.
	 */
	nodeFilter: MenuFilter | null;
	/**
	 * How large node and graph pictures are drawn in the docs, from 0.5 to 3.
	 * A graph's frame grows with it, and a graph that outgrows the column is
	 * panned rather than shrunk back.
	 */
	docsPreviewScale: number;
	/**
	 * Where the panels are: which dock each is in, and how big each dock is.
	 *
	 * Only the **shape**. Which documents were open is deliberately not stored:
	 * a graph may have moved since, and restoring four of them means four
	 * fetches before the editor is usable, to arrive at yesterday's windows.
	 *
	 * One layout rather than one per project. `localStorage` is per origin and
	 * the daemon serves one project at a time, so this is very nearly
	 * per-project already, and the alternative is a map keyed by absolute path
	 * that grows every time somebody opens a repository once.
	 */
	layout: Layout;
	/** What was opened in Sculpt or in Sketch, where the panels step aside: `panelsAside.ts`. */
	drawingLayouts: DrawingLayouts;
}

export const AUTOSAVE_CHOICES = [
	{ ms: 200, label: "Immediately" },
	{ ms: 600, label: "After a moment" },
	{ ms: 2000, label: "After two seconds" },
	{ ms: 5000, label: "After five seconds" },
];

export const WIRE_STYLES: { style: WireStyle; label: string; what: string }[] = [
	{ style: "curved", label: "Curved", what: "Smooth curves." },
	{
		style: "rigid",
		label: "Rigid",
		what: "Right angles.",
	},
	{
		style: "angular",
		label: "Angular",
		what: "Right angles with cut corners.",
	},
];

export type OpenProjectOn = "auto" | "place" | "graphs";

export const OPEN_PROJECT_ON_CHOICES: { value: OpenProjectOn; label: string; what: string }[] = [
	{
		value: "auto",
		label: "Automatic",
		what: "Its graphs, or its place if it has none.",
	},
	{ value: "place", label: "Place Editor", what: "Its place, if it has one." },
	{ value: "graphs", label: "Graph Editor", what: "Always its graphs." },
];

export type GridPattern = "dots" | "lines";

export const GRID_PATTERNS: { value: GridPattern; label: string; what: string }[] = [
	{
		value: "dots",
		label: "Dots",
		what: "A dot at every snap point.",
	},
	{
		value: "lines",
		label: "Lines",
		what: "Lines, with every fifth one heavier.",
	},
];

export type ClassIconStyle = "filled" | "outline";

export const CLASS_ICON_STYLES: { value: ClassIconStyle; label: string; what: string }[] = [
	{ value: "filled", label: "Filled", what: "Solid icons." },
	{ value: "outline", label: "Outline", what: "Outlined icons." },
];

export type ClassGroups = "purpose" | "family";

export const CLASS_GROUPS: { value: ClassGroups; label: string; what: string }[] = [
	{
		value: "purpose",
		label: "By purpose",
		what: "Sounds together, interface together.",
	},
	{
		value: "family",
		label: "By family",
		what: "By the class each one comes from.",
	},
];

export type GridContrast = "auto" | "light" | "standard" | "strong";

export const GRID_CONTRASTS: { value: GridContrast; label: string; what: string }[] = [
	{
		value: "auto",
		label: "Auto",
		what: "Light, or Strong if your system asks for more contrast.",
	},
	{ value: "light", label: "Light", what: "Faint." },
	{
		value: "standard",
		label: "Standard",
		what: "Easier to see in bright light.",
	},
	{
		value: "strong",
		label: "Strong",
		what: "Easiest to see.",
	},
];

export type ActionLabels = "icons" | "text";

export const ACTION_LABEL_CHOICES: { value: ActionLabels; label: string; what: string }[] = [
	{ value: "icons", label: "Icons", what: "Hold one to see its name." },
	{ value: "text", label: "Text", what: "Names instead of icons." },
];

export type ActionRowStyle = "separate" | "unified";

export const ACTION_ROW_CHOICES: { value: ActionRowStyle; label: string; what: string }[] = [
	{ value: "separate", label: "Separate", what: "Each button on its own." },
	{ value: "unified", label: "Unified", what: "All in one bar." },
];

export type ShowKeys = "off" | "held" | "always";

export const SHOW_KEYS_CHOICES: { value: ShowKeys; label: string; what: string }[] = [
	{ value: "off", label: "Off", what: "Press ? to turn it on." },
	{ value: "held", label: "While held", what: "Hold a key to see what it does." },
	{ value: "always", label: "Always", what: "What you can press now." },
];

export type WheelChoice = "auto" | "zoom" | "pan";

export const WHEEL_CHOICES: { value: WheelChoice; label: string; what: string }[] = [
	{
		value: "auto",
		label: "Automatic",
		what: "Pans on a Mac, iPad or Chromebook. Zooms elsewhere.",
	},
	{
		value: "pan",
		label: "Pan",
		what: "Pinch{{, or hold Ctrl or ⌘,}} to zoom.",
	},
	{ value: "zoom", label: "Zoom", what: "Scroll sideways to pan." },
];

/**
 * What `auto` means on this machine.
 *
 * Apple's platforms and Chromebooks are trackpad-first, and an iPad asking
 * for the desktop site reports itself as a Mac, so one test covers both.
 * ChromeOS names itself "Chrome OS" or "ChromeOS" in userAgentData, and only
 * as "CrOS" in the user agent, where navigator.platform says Linux.
 * Everything else keeps the wheel zooming, which is what the graph has
 * always done.
 */
export function wheelAction(choice: WheelChoice, platform = currentPlatform()): "zoom" | "pan" {
	if (choice !== "auto") return choice;
	return /Mac|iPhone|iPad|iPod|Chrome ?OS|CrOS/i.test(platform) ? "pan" : "zoom";
}

/** Whether this is a Mac: its trackpad orbits sideways the other way (`ScrollWay.mac`). */
export function isMac(platform = currentPlatform()): boolean {
	return /Mac/i.test(platform) && !/iPhone|iPad|iPod/i.test(platform);
}

/** What the browser says it runs on: "Windows", "macOS", or an older name such as "Win32". */
export function currentPlatform(): string {
	if (typeof navigator === "undefined") return "";
	const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
	if (/\bCrOS\b/.test(navigator.userAgent)) return "CrOS";
	return data?.platform || navigator.platform || "";
}

export type FunctionTabs = "full" | "function" | "script";

export const FUNCTION_TAB_CHOICES: { value: FunctionTabs; label: string; what: string }[] = [
	{ value: "full", label: "None", what: "ƒ hide (Occupancy)" },
	{ value: "function", label: "Function name", what: "ƒ hide" },
	{ value: "script", label: "Script name", what: "ƒ Occupancy" },
];

export type DocsFont = "system" | "serif" | "wide" | "mono";

/**
 * The docs' reading faces. Stacks of fonts an operating system already has,
 * because the docs run offline and a web font would be a network request.
 * The stacks themselves live in `theme.css`, keyed by `data-docs-font`.
 */
export const DOCS_FONTS: { font: DocsFont; label: string; what: string }[] = [
	{ font: "system", label: "System", what: "Your device's font." },
	{ font: "serif", label: "Serif", what: "For long reading." },
	{ font: "wide", label: "Wide", what: "Wide and roomy." },
	{ font: "mono", label: "Mono", what: "The code font." },
];

/** The preview size slider's range, as a scale. */
export const PREVIEW_SCALE = { min: 0.5, max: 3, step: 0.25 } as const;

export const DEFAULTS: Preferences = {
	theme: BY_DAY_AND_NIGHT,
	themeLight: "device",
	autosaveMs: 600,
	showLastProject: false,
	openProjectOn: "auto",
	wireStyle: "curved",
	roundedNodes: true,
	underpassShown: true,
	gridPattern: "dots",
	gridContrast: "auto",
	classIcons: "filled",
	classGroups: "purpose",
	menuRow: null,
	lessMotion: null,
	motionSpeed: 100,
	overshoot: OVERSHOOT,
	treeRow: null,
	wheel: "auto",
	showKeys: "held",
	showKeysSide: "left",
	flipOrbitX: false,
	flipOrbitY: false,
	actionLabels: "icons",
	actionRow: "separate",
	// Truncating is what nodes already did, so the default changes nothing for
	// anybody who does not go looking for it.
	wideNodes: false,
	nodeClassIcons: true,
	pickerClassIcons: false,
	barPanelButtons: false,
	realignAfterRefactor: true,
	logicParens: false,
	castNames: false,
	concatInterpolate: false,
	functionTabs: "full",
	docsFont: "system",
	showPreReleaseNotes: false,
	analysisScope: "script",
	analysisSize: null,
	modifyDataModel: false,
	fastExport: false,
	numberRepeatedNames: false,
	askBeforeDelete: false,
	nextLayout: true,
	layoutChosen: false,
	roswaalObjects: true,
	sketchbookEffect: true,
	capture: true,
	previewGlobalWind: false,
	dataModelOffered: false,
	foundThemes: [],
	// Everything the target allows, which is what the menu did before there was
	// a filter at all.
	nodeFilter: null,
	docsPreviewScale: 1,
	layout: DEFAULT_LAYOUT,
	drawingLayouts: {},
};

/** Script analysis's dragged size, in CSS pixels. */
export interface AnalysisSize {
	width: number;
	height: number;
}

/**
 * The smallest a stored size is held to: a summary line's width, and the
 * bar's height. How short the card can be dragged is what it shows, measured
 * as it is dragged (`analysisLeast`).
 */
export const ANALYSIS_MIN = { width: 280, height: 30 } as const;

/** What Script analysis shows, in CSS pixels, measured when an edge is pressed. */
export interface AnalysisParts {
	/** The bar: the scopes, the status, the fold and the menu. */
	bar: number;
	/** The summary line under it, with Check. */
	summary: number;
	/** The list's first row and the list's own edge round it; 0 with nothing listed. */
	row: number;
}

/**
 * How short Script analysis can be dragged: the bar, the summary, and the
 * first row of a list that has one, the rest of the list scrolling.
 */
export function analysisLeast({ bar, summary, row }: AnalysisParts): number {
	return Math.max(ANALYSIS_MIN.height, Math.ceil(bar + summary + row));
}

/** A dragged height held between what the card shows and the room above it, in whole pixels. */
export function analysisHeight(dragged: number, least: number, most: number): number {
	return Math.round(Math.min(most, Math.max(least, dragged)));
}

/** A stored size held to the minimum, or null for anything that is not one. */
export function analysisSizeOf(value: unknown): AnalysisSize | null {
	if (typeof value !== "object" || value === null) return null;
	const { width, height } = value as Partial<AnalysisSize>;
	if (typeof width !== "number" || typeof height !== "number") return null;
	if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
	return {
		width: Math.round(Math.max(ANALYSIS_MIN.width, width)),
		height: Math.round(Math.max(ANALYSIS_MIN.height, height)),
	};
}

/** A preview size snapped to the slider's steps and held in its range; anything else is 1. */
export function previewScaleOf(value: unknown): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULTS.docsPreviewScale;
	const snapped = Math.round(value / PREVIEW_SCALE.step) * PREVIEW_SCALE.step;
	return Math.min(PREVIEW_SCALE.max, Math.max(PREVIEW_SCALE.min, snapped));
}

/** The first of `values` that is a boolean: what is stored, what was stored before, the default. */
function boolOf(...values: unknown[]): boolean {
	return values.find((value): value is boolean => typeof value === "boolean") ?? false;
}

/**
 * Which layout a stored value means.
 *
 * The daemon serves stable and canary builds from one address, so a value may
 * have been written by either. Until 1.1.0-rc.28 only canary builds had the
 * switch, and a stable build wrote `false` with its other preferences without
 * anybody having picked it. So:
 *
 * - A layout picked in Settings since then is stored with `layoutChosen`, and
 *   is kept in every build.
 * - Without it, `false` read by a canary build is a canary user's own choice:
 *   kept, and marked as chosen so a stable build at the address keeps it too.
 * - Without it, `false` read by a stable build is ignored: the New Layout.
 * - `true` and nothing stored are both the New Layout, which is the default.
 *
 * A build from before rc.28 at the same address writes `false` and drops
 * `layoutChosen`, so the Legacy Layout is picked again after going back to one.
 */
export function layoutOf(
	stored: { nextLayout?: unknown; layoutChosen?: unknown },
	canary: boolean,
): Pick<Preferences, "nextLayout" | "layoutChosen"> {
	if (typeof stored.nextLayout !== "boolean")
		return { nextLayout: DEFAULTS.nextLayout, layoutChosen: false };
	const chosen = stored.layoutChosen === true || (canary && !stored.nextLayout);
	return { nextLayout: chosen ? stored.nextLayout : DEFAULTS.nextLayout, layoutChosen: chosen };
}

/** Written the moment somebody new is met, so that a later visit does not take them for an old one. */
export const NEWCOMER_KEY = "roswaal.newcomer";

/**
 * Whether this browser is new to Roswaal: nothing of it is stored here, or was
 * before this version came. Whoever used it before keeps the colours they had,
 * and these are what is new. Asked before the page's first paint, and so before
 * anything else can have stored something.
 */
export function isNewcomer(storage: Storage | undefined): boolean {
	try {
		if (!storage) return true;
		if (storage.getItem(NEWCOMER_KEY) !== null) return true;
		for (let i = 0; i < storage.length; i++)
			if (storage.key(i)?.startsWith("roswaal.")) return false;
		storage.setItem(NEWCOMER_KEY, "1");
	} catch {
		// Storage that refuses: nothing is known of them.
	}
	return true;
}

/**
 * Reads preferences, filling in anything missing.
 *
 * Never throws. A corrupt or absent blob is the defaults, because the
 * alternative — an editor that will not open because a colour scheme could not
 * be parsed — is a much worse failure than a theme quietly reverting.
 */
export function readPreferences(): Preferences {
	let stored: Partial<Preferences> = {};
	const newcomer = isNewcomer(typeof localStorage === "undefined" ? undefined : localStorage);
	try {
		const raw = localStorage.getItem(KEY);
		if (raw !== null) {
			const parsed: unknown = JSON.parse(raw);
			if (typeof parsed === "object" && parsed !== null) stored = parsed as Partial<Preferences>;
		}
	} catch {
		// A private window, a cleared profile, or a browser refusing storage.
	}

	// What an older build wrote, for the settings that took its place.
	const before = stored as { invertOrbit?: unknown };

	const prefs: Preferences = {
		// `null` is Classic System, picked or never thought about: kept by whoever had it.
		theme:
			typeof stored.theme === "string"
				? stored.theme
				: newcomer && stored.theme === undefined
					? DEFAULTS.theme
					: null,
		themeLight:
			stored.themeLight === "day" || stored.themeLight === "night" ? stored.themeLight : "device",
		autosaveMs:
			typeof stored.autosaveMs === "number" &&
			AUTOSAVE_CHOICES.some((c) => c.ms === stored.autosaveMs)
				? stored.autosaveMs
				: DEFAULTS.autosaveMs,
		showLastProject:
			typeof stored.showLastProject === "boolean"
				? stored.showLastProject
				: DEFAULTS.showLastProject,
		openProjectOn: OPEN_PROJECT_ON_CHOICES.some((c) => c.value === stored.openProjectOn)
			? (stored.openProjectOn as OpenProjectOn)
			: DEFAULTS.openProjectOn,
		wireStyle: WIRE_STYLES.some((w) => w.style === stored.wireStyle)
			? (stored.wireStyle as WireStyle)
			: DEFAULTS.wireStyle,
		roundedNodes:
			typeof stored.roundedNodes === "boolean" ? stored.roundedNodes : DEFAULTS.roundedNodes,
		underpassShown:
			typeof stored.underpassShown === "boolean" ? stored.underpassShown : DEFAULTS.underpassShown,
		gridPattern: GRID_PATTERNS.some((g) => g.value === stored.gridPattern)
			? (stored.gridPattern as GridPattern)
			: DEFAULTS.gridPattern,
		gridContrast: GRID_CONTRASTS.some((g) => g.value === stored.gridContrast)
			? (stored.gridContrast as GridContrast)
			: DEFAULTS.gridContrast,
		classIcons: CLASS_ICON_STYLES.some((c) => c.value === stored.classIcons)
			? (stored.classIcons as ClassIconStyle)
			: DEFAULTS.classIcons,
		classGroups: CLASS_GROUPS.some((c) => c.value === stored.classGroups)
			? (stored.classGroups as ClassGroups)
			: DEFAULTS.classGroups,
		menuRow: menuRowOf(stored.menuRow),
		overshoot: OVERSHOOTS.includes(stored.overshoot as number)
			? (stored.overshoot as number)
			: DEFAULTS.overshoot,
		motionSpeed: SPEEDS.includes(stored.motionSpeed as number)
			? (stored.motionSpeed as number)
			: DEFAULTS.motionSpeed,
		lessMotion: typeof stored.lessMotion === "boolean" ? stored.lessMotion : null,
		treeRow: treeRowOf(stored.treeRow),
		actionLabels: ACTION_LABEL_CHOICES.some((c) => c.value === stored.actionLabels)
			? (stored.actionLabels as ActionLabels)
			: DEFAULTS.actionLabels,
		actionRow: ACTION_ROW_CHOICES.some((c) => c.value === stored.actionRow)
			? (stored.actionRow as ActionRowStyle)
			: DEFAULTS.actionRow,
		wheel: WHEEL_CHOICES.some((c) => c.value === stored.wheel)
			? (stored.wheel as WheelChoice)
			: DEFAULTS.wheel,
		showKeys: SHOW_KEYS_CHOICES.some((c) => c.value === stored.showKeys)
			? (stored.showKeys as ShowKeys)
			: DEFAULTS.showKeys,
		showKeysSide: stored.showKeysSide === "right" ? "right" : DEFAULTS.showKeysSide,
		// `invertOrbit` turned both, until 1.1.0-rc.30.
		flipOrbitX: boolOf(stored.flipOrbitX, before.invertOrbit, DEFAULTS.flipOrbitX),
		flipOrbitY: boolOf(stored.flipOrbitY, before.invertOrbit, DEFAULTS.flipOrbitY),
		wideNodes: typeof stored.wideNodes === "boolean" ? stored.wideNodes : DEFAULTS.wideNodes,
		nodeClassIcons:
			typeof stored.nodeClassIcons === "boolean" ? stored.nodeClassIcons : DEFAULTS.nodeClassIcons,
		pickerClassIcons:
			typeof stored.pickerClassIcons === "boolean"
				? stored.pickerClassIcons
				: DEFAULTS.pickerClassIcons,
		barPanelButtons:
			typeof stored.barPanelButtons === "boolean"
				? stored.barPanelButtons
				: DEFAULTS.barPanelButtons,
		realignAfterRefactor:
			typeof stored.realignAfterRefactor === "boolean"
				? stored.realignAfterRefactor
				: DEFAULTS.realignAfterRefactor,
		logicParens:
			typeof stored.logicParens === "boolean" ? stored.logicParens : DEFAULTS.logicParens,
		castNames: typeof stored.castNames === "boolean" ? stored.castNames : DEFAULTS.castNames,
		concatInterpolate:
			typeof stored.concatInterpolate === "boolean"
				? stored.concatInterpolate
				: DEFAULTS.concatInterpolate,
		functionTabs: FUNCTION_TAB_CHOICES.some((c) => c.value === stored.functionTabs)
			? (stored.functionTabs as FunctionTabs)
			: DEFAULTS.functionTabs,
		// A filter that is not one of the known ones -- an older build's
		// preference, or a hand-edited store -- falls back to showing
		// everything rather than to a filter that hides the whole library.
		nodeFilter: MENU_FILTERS.includes(stored.nodeFilter as MenuFilter)
			? (stored.nodeFilter as MenuFilter)
			: null,
		showPreReleaseNotes:
			typeof stored.showPreReleaseNotes === "boolean"
				? stored.showPreReleaseNotes
				: DEFAULTS.showPreReleaseNotes,
		analysisScope:
			stored.analysisScope === "script" || stored.analysisScope === "project"
				? stored.analysisScope
				: DEFAULTS.analysisScope,
		analysisSize: analysisSizeOf(stored.analysisSize),
		modifyDataModel:
			typeof stored.modifyDataModel === "boolean"
				? stored.modifyDataModel
				: DEFAULTS.modifyDataModel,
		fastExport: typeof stored.fastExport === "boolean" ? stored.fastExport : DEFAULTS.fastExport,
		numberRepeatedNames:
			typeof stored.numberRepeatedNames === "boolean"
				? stored.numberRepeatedNames
				: DEFAULTS.numberRepeatedNames,
		askBeforeDelete:
			typeof stored.askBeforeDelete === "boolean"
				? stored.askBeforeDelete
				: DEFAULTS.askBeforeDelete,
		...layoutOf(stored, IS_CANARY),
		roswaalObjects:
			typeof stored.roswaalObjects === "boolean" ? stored.roswaalObjects : DEFAULTS.roswaalObjects,
		sketchbookEffect:
			typeof stored.sketchbookEffect === "boolean"
				? stored.sketchbookEffect
				: DEFAULTS.sketchbookEffect,
		capture: typeof stored.capture === "boolean" ? stored.capture : DEFAULTS.capture,
		previewGlobalWind:
			typeof stored.previewGlobalWind === "boolean"
				? stored.previewGlobalWind
				: DEFAULTS.previewGlobalWind,
		dataModelOffered:
			typeof stored.dataModelOffered === "boolean"
				? stored.dataModelOffered
				: DEFAULTS.dataModelOffered,
		foundThemes: Array.isArray(stored.foundThemes)
			? stored.foundThemes.filter((name): name is string => typeof name === "string")
			: DEFAULTS.foundThemes,
		docsFont: DOCS_FONTS.some((f) => f.font === stored.docsFont)
			? (stored.docsFont as DocsFont)
			: DEFAULTS.docsFont,
		docsPreviewScale: previewScaleOf(stored.docsPreviewScale),
		// `readLayout` keeps whatever is valid and defaults the rest, field by
		// field, so a layout written by an older version loses only what it got
		// wrong rather than being thrown away whole.
		layout: readLayout(stored.layout),
		drawingLayouts: Object.fromEntries(
			DRAW_MODES.flatMap((mode) => {
				const kept = (stored.drawingLayouts as DrawingLayouts | undefined)?.[mode];
				return kept ? [[mode, readLayout(kept)]] : [];
			}),
		),
	};
	return prefs;
}

/** Writes preferences back. Silent on failure, for the same reason reading is. */
export function writePreferences(prefs: Preferences): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(prefs));
	} catch {
		// Nothing useful to do: the setting applied to this session either way.
	}
	// Later, as this is called while React works out its next state.
	if (written.size > 0) queueMicrotask(() => written.forEach((heard) => heard()));
}

const written = new Set<() => void>();

/** Heard after this window writes them, or another one does. */
export function onPreferencesWritten(heard: () => void): () => void {
	const elsewhere = (e: StorageEvent) => {
		if (e.key === null || e.key === KEY) heard();
	};
	written.add(heard);
	addEventListener("storage", elsewhere);
	return () => {
		written.delete(heard);
		removeEventListener("storage", elsewhere);
	};
}

/**
 * Has the pages holding a copy of them read them again, after a write that
 * came from none of them: as another window's write does (`preferenceSync.ts`).
 */
export function tellPreferences(): void {
	dispatchEvent(new StorageEvent("storage", { key: KEY }));
}
