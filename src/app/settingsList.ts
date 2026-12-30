/**
 * Settings as a list: every setting there is in a window, by its id, its title
 * and its words, and where it stands. The panel is drawn from it, so there is
 * none on the screen that is not here, and Find an Action looks through the
 * same.
 *
 * What each says is `settingWords.ts`'s and the 3D view's own; where each
 * stands is `settingsSorting.ts`'s.
 */

import { EXTENSIONS, type SettingDecl, type SettingWords } from "../extensions/index.js";
import { keyboardHere } from "./keyboard.js";
import type { Preferences } from "./preferences.js";
import {
	CATEGORIES,
	type Category,
	PAGE_NOW,
	type SortedGroup,
	type SortedPage,
	STOOD,
} from "./settingsSorting.js";
import { WORDS } from "./settingWords.js";

/** Which window Settings is open in. */
export type SettingsScope = "editor" | "designer" | "docs";

/**
 * Where Settings opens: a setting, marked on its page; or something looked
 * for. A page is named only where it is one as a whole, by any id it ever had:
 * a setting's own page is looked up, so that no link goes by where one stands.
 */
export interface SettingsAt {
	tab?: string;
	mark?: string;
	look?: string;
}

// -- what each is called -----------------------------------------------------------------

const DECLS: Readonly<Record<string, SettingDecl>> = Object.fromEntries(
	EXTENSIONS.flatMap(({ groups }) => groups.flatMap(({ settings }) => [...settings])).map(
		(decl) => [decl.key, decl] as const,
	),
);
/** The setting `id` as the 3D view declares it, for those it does. */
export const declOf = (id: string): SettingDecl | undefined =>
	Object.hasOwn(DECLS, id) ? DECLS[id] : undefined;

const ALL_WORDS: Readonly<Record<string, SettingWords>> = {
	...WORDS,
	...DECLS,
	...Object.assign({}, ...EXTENSIONS.map(({ own }) => own)),
};
export function wordsFor(id: string): SettingWords {
	const words = ALL_WORDS[id];
	if (!words) throw new Error(`No setting is called ${id}`);
	return words;
}
/** Every setting there are words for, by its id. */
export const settingIds = (): string[] => Object.keys(ALL_WORDS);

const BEFORE: ReadonlyMap<string, string> = new Map(
	Object.entries(STOOD).flatMap(([at, ids]) => ids.map((id) => [id, at] as const)),
);
/** Where the setting stood once, as "Workspace › Starting": a name a person may still go by. "" for one that stood nowhere else. */
export const stoodAt = (id: string | undefined): string => (id && BEFORE.get(id)) || "";

/** The setting that `id` comes under, for while it is not drawn itself. */
export const besideOf = (id: string): string | undefined => ALL_WORDS[id]?.beside;

/** Whether every word typed is somewhere in the text, ignoring case. */
export function matches(query: string, ...texts: string[]): boolean {
	const text = texts.join(" ").toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => text.includes(word));
}

/** Whether Settings' own search would show it for `text`. */
export const says = (
	{ title, help, detail = "", words = [], asked = "" }: SettingWords,
	text: string,
): boolean => matches(text, title, help, detail, asked, ...words);

// -- where each stands ----------------------------------------------------------------------

/** A page, and the category it is in. */
export type PlacedPage = SortedPage & { category: Category };

const only = (category: Category, pages: readonly SortedPage[]): Category[] =>
	pages.length > 0 ? [{ ...category, pages }] : [];

/**
 * The categories a window has, and their pages. The editor has all, less the
 * project's where none is open. Node Design has nothing of a project, a place
 * or the account. The docs have what changes how they read, and say where the
 * rest is.
 */
export function categoriesFor(
	scope: SettingsScope,
	hasProject: boolean,
	keyboard = keyboardHere(),
): readonly Category[] {
	return CATEGORIES.flatMap((category) => {
		if (scope === "docs") {
			if (category.id === "about") return [category];
			if (category.id !== "appearance") return [];
			return only(
				category,
				category.pages.flatMap((page) =>
					page.id === "themes"
						? [page]
						: page.id === "layout"
							? [{ ...page, title: "The Docs", groups: page.groups.filter(isDocs) }]
							: [],
				),
			);
		}
		if (category.id === "project" && !hasProject) return [];
		if (scope === "designer" && (category.id === "project" || category.id === "place")) return [];
		return only(
			category,
			category.pages.filter(
				({ id }) =>
					// With no keyboard there is nothing on it to press.
					(id !== "keys" || keyboard) &&
					// Nor is there a tool in Node Design.
					(!["account", "ring"].includes(id) || scope === "editor"),
			),
		);
	});
}
const isDocs = ({ ids }: SortedGroup): boolean => ids.includes("docsFont");

export const pagesIn = (categories: readonly Category[]): PlacedPage[] =>
	categories.flatMap((category) => category.pages.map((page) => ({ ...page, category })));

/** The page of these that has the setting. */
export const pageWith = (pages: readonly PlacedPage[], id: string): PlacedPage | undefined =>
	pages.find(({ groups }) => groups.some(({ ids }) => ids.includes(id)));

/** "General › Opening and Saving", or "Graph Editor" for a category that is one page. */
export const placeOf = ({ title, category }: PlacedPage): string =>
	title === category.title ? title : `${category.title} › ${title}`;

const known = (id: string | null | undefined): string | undefined =>
	id ? (Object.hasOwn(PAGE_NOW, id) ? PAGE_NOW[id] : id) : undefined;

/**
 * The page Settings opens on: the one with the setting asked for, or the page
 * asked for, or the one last open, or the first. Pages are known by the ids
 * they had before as well; one this window does not have is passed over.
 */
export function openingPage(
	pages: readonly PlacedPage[],
	{ tab, mark }: SettingsAt,
	last: string | null,
): PlacedPage {
	const beside = mark && besideOf(mark);
	return (
		(mark ? pageWith(pages, mark) : undefined) ??
		(beside ? pageWith(pages, beside) : undefined) ??
		[known(tab), known(last)]
			.map((id) => pages.find((page) => page.id === id))
			.find((page) => page !== undefined) ??
		pages[0]
	);
}

// -- all there are now ------------------------------------------------------------------------

/** One setting, and where it is; or a whole page, with no id. */
export interface ListedSetting extends SettingWords {
	id: string;
	/** The page it is on. */
	tab: string;
	/** Where that is, in words. */
	at: string;
	/** The heading it is under; "" for a page. */
	under: string;
}

/** What a window has of what a setting may need. */
export interface SettingsNow {
	hasProject: boolean;
	prefs: Preferences;
	/** Its main pointer is a finger. */
	touch: boolean;
	/** Signed in to Roblox. */
	roblox: boolean;
	keyboard?: boolean;
	/** Whether its host can let other devices look: the installed Roswaal's can, and the website says that. */
	share?: "on" | "off" | "installed";
}

/** Whether the setting is there now: with no keyboard, say, Show Keys is not. */
export function isThere(id: string, now: SettingsNow): boolean {
	return (wordsFor(id).needs ?? []).every((need) =>
		need === "touch"
			? now.touch
			: need === "keyboard"
				? (now.keyboard ?? keyboardHere())
				: need === "roblox"
					? now.roblox
					: need === "shareHere"
						? now.share === "on" || now.share === "off"
						: need === "shareSeen"
							? now.share !== undefined
							: now.prefs[need as keyof Preferences] === true,
	);
}

/** Pages found already as what is on them, or as an action. */
const BY_ANOTHER_NAME = ["keys", "themes", "account"];
/** What a page was called, or was a part of, by the names a person may have for it. */
const CALLED: Readonly<Record<string, readonly string[]>> = {
	opening: ["Workspace", "startup"],
	layout: ["Workspace", "interface"],
	graphs: ["Canvas", "Nodes"],
	editing: ["Editing places"],
	graphics: ["Scene view", "Experimental", "Extensions"],
	packages: ["Node packs", "Wally"],
	about: ["How Roswaal is made", "Licences", "credits"],
};

/** Every setting there is in a window, in Settings' order, and then its pages. */
export function settingsIn(scope: SettingsScope, now: SettingsNow): ListedSetting[] {
	const pages = pagesIn(categoriesFor(scope, now.hasProject, now.keyboard));
	return [
		...pages.flatMap((page) =>
			page.groups.flatMap(({ title: under, ids }) =>
				ids
					.filter((id) => isThere(id, now))
					.map((id) => ({ ...plain(wordsFor(id)), id, tab: page.id, at: placeOf(page), under })),
			),
		),
		...pages
			.filter(({ id }) => !BY_ANOTHER_NAME.includes(id))
			.map((page) => ({
				id: "",
				tab: page.id,
				at: placeOf(page),
				under: "",
				title: page.title,
				help: `Settings › ${placeOf(page)}.`,
				words: CALLED[page.id],
			})),
	];
}

/** Its words alone, of a setting that is declared with more. */
const plain = ({ title, help, detail, words, asked, needs }: SettingWords): SettingWords => ({
	title,
	help,
	detail,
	words,
	asked,
	needs,
});
