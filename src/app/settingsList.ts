/**
 * Settings as a list: the pages, and what is on them, each setting by its id,
 * its title and its words. The panel is drawn from it, so there is none on the
 * screen that is not here, and Find an Action looks through the same.
 *
 * Canvas and Nodes are drawn from it, and all an extension declares; the other
 * pages are still written out in `SettingsPanel.tsx`.
 */

import { EXTENSIONS, type ExtensionManifest, type SettingWords } from "../extensions/index.js";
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

// -- what is on the pages -------------------------------------------------------------

/** A page's settings under their headings, in the order they are drawn. */
export interface ListedPage {
	id: PageId;
	note: string;
	groups: readonly {
		title: string;
		settings: Readonly<Record<string, SettingWords>>;
	}[];
}

/** The ids of a page's settings: what draws the page needs a control for each. */
export type IdsOf<P extends ListedPage> = P["groups"][number]["settings"] extends infer S
	? S extends S
		? keyof S & string
		: never
	: never;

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

/** The editor's own pages that are drawn from here, in Settings' order. */
export const LISTED: readonly ListedPage[] = [CANVAS, NODES];

/** One setting, and where it is. */
export interface ListedSetting extends SettingWords {
	id: string;
	/** The page it is on, for Settings to open at. */
	tab: TabId;
}

const listed = (tab: TabId, rows: Readonly<Record<string, SettingWords>>): ListedSetting[] =>
	Object.entries(rows).map(([id, words]) => ({ ...words, id, tab }));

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
	const extensions = extensionsFor(scope).filter(on);
	const own = settingsPages(scope, hasProject).flatMap((page) => [
		...LISTED.filter((one) => one.id === page.id).flatMap((one) =>
			one.groups.flatMap((group) => listed(page.id, group.settings)),
		),
		...(page.id === "placeEditor"
			? extensions.flatMap((manifest) => [
					...(manifest.placeEditing ?? []).flatMap(({ settings }) =>
						settings.map((decl) => ({ ...wordsOf(decl), id: decl.key, tab: page.id })),
					),
					...listed(page.id, manifest.placeEditingOwn ?? {}),
				])
			: []),
	]);
	const theirs = extensions.flatMap((manifest) =>
		manifest.pages.flatMap((page) =>
			(page.groups ?? []).flatMap(({ settings }) =>
				settings.map((decl) => ({
					...wordsOf(decl),
					id: decl.key,
					tab: `ext:${manifest.id}:${page.id}` as const,
				})),
			),
		),
	);
	return [...own, ...theirs].filter(({ needs = [] }) =>
		needs.every((need) => (need === "touch" ? touch : prefs[need as keyof Preferences] === true)),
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
