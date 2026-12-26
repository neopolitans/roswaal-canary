/**
 * What an extension says about itself.
 *
 * Small and loaded with the editor, so the editor can name an extension, say
 * which version it is, offer to turn it on and show its settings without
 * downloading it. What the extension does is behind `load`, a chunk of its
 * own that a browser with it turned off never fetches.
 */

import type { ComponentType } from "react";

/** One choice a setting offers: the value kept, and the word Settings shows. */
export interface SettingChoice {
	value: string;
	label: string;
	/**
	 * How this choice slowed the devices it was tested on, where it did:
	 * Settings leaves it out unless Show Negative-Impact Settings is on (or it
	 * is the one chosen), and warns with this where it shows it.
	 */
	negative?: string;
}

/**
 * The boolean setting that shows the choices marked `negative`: an
 * extension that declares one by this key has its marked choices hidden
 * while it is off.
 */
export const NEGATIVE_IMPACT_KEY = "showNegativeImpact";

/**
 * The choices to show: all of them with the negative-impact ones shown, or
 * the unmarked ones and whichever is chosen now, so a choice once made is
 * never hidden from the one who made it.
 */
export function shownChoices<C extends SettingChoice>(
	choices: readonly C[],
	showNegative: boolean,
	chosen: unknown,
): C[] {
	return choices.filter((c) => showNegative || !c.negative || c.value === chosen);
}

/** What a setting is called and says, and what it is found by. */
export interface SettingWords {
	title: string;
	/** One line under the title: what the setting is. */
	help: string;
	/**
	 * The rest, behind an "i" beside the title: what each choice does and what
	 * it costs. Left out where the line says it all.
	 */
	detail?: string;
	/** Other words a person may look for it by. */
	words?: readonly string[];
	/** What the search calls it, where its title needs the heading it is under. */
	asked?: string;
	/** What it is there with alone: a switch among `Preferences`, as `nextLayout`, a `touch` screen, or a `keyboard`. */
	needs?: readonly string[];
	/** The setting it comes under, for while it is not there itself. */
	beside?: string;
}

/**
 * A setting an extension declares rather than draws. Settings draws it with
 * its own controls: a switch for a boolean; for a choice, buttons side by side
 * when there are four or fewer, and a dropdown when there are more; swatches
 * for colours.
 */
export type SettingDecl = SettingWords & {
	/** Its name in the extension's store: `outlineWidth`. */
	key: string;
	/**
	 * The `Preferences` field it was kept in before it was the extension's,
	 * read once into the extension's store the first time that is read.
	 */
	legacy?: string;
} & (
		| {
				type: "boolean";
				default: boolean;
				/** What the switch says when on, and when off. */
				on: string;
				off: string;
		  }
		| {
				type: "choice";
				default: string;
				choices: readonly SettingChoice[];
				/**
				 * Labels worked out when Settings draws, by choice value, in place of
				 * those in `choices`: what a choice comes to on this screen, say.
				 */
				labels?: () => Readonly<Record<string, string>>;
				/** Drawn as a slider across the choices, in their order: for a scale of many steps. */
				slider?: boolean;
		  }
		| {
				/**
				 * Several colours kept as one value, each a swatch that opens the
				 * colour picker. What they show and what picking one writes are the
				 * extension's, as they can go by its other settings: a preset's
				 * colours until one is changed.
				 */
				type: "colours";
				default: string;
				valid: (value: unknown) => value is string;
				swatches: (values: Readonly<Record<string, string | boolean>>) => readonly ColourSwatch[];
				/** The settings to write once swatch `index` is picked `rgb`. */
				picked: (
					values: Readonly<Record<string, string | boolean>>,
					index: number,
					rgb: readonly number[],
				) => Readonly<Record<string, string>>;
				/**
				 * Settings' own way to change them, the page's whole width: a chunk of
				 * its own, loaded when the page is opened. A row of swatches without.
				 */
				editor?: () => Promise<{ default: ComponentType<ColourSetProps> }>;
		  }
	);

/** What a `colours` setting's own editor is given: every setting of the extension's, and a way to write some. */
export interface ColourSetProps {
	values: Readonly<Record<string, string | boolean>>;
	onSet: (values: Readonly<Record<string, string>>) => void;
}

/** One colour of several, by name: red, green and blue from 0 to 255. */
export interface ColourSwatch {
	label: string;
	rgb: readonly [number, number, number];
}

/** Settings that belong together, under a small heading. */
export interface SettingGroup {
	title: string;
	settings: readonly SettingDecl[];
}

/** A page an extension adds to Settings, below its own. */
export interface ExtensionPage {
	/** Unique within the extension: `scene`. */
	id: string;
	title: string;
	/** The line under the title: what the page is for, and where it is kept. */
	note: string;
	/** Declared settings, which Settings draws. */
	groups?: readonly SettingGroup[];
	/**
	 * A page with controls of its own, for what is not a setting: signing in,
	 * clearing a download. A chunk of its own, loaded when the page is opened,
	 * and apart from the extension's, so opening Settings never downloads it.
	 */
	component?: () => Promise<{ default: ComponentType }>;
	/** The settings `component` draws, by the id each is marked by. */
	own?: Readonly<Record<string, SettingWords>>;
}

/** Something an extension puts in the editor, for its page to list. */
export interface ExtensionAddition {
	/** `A place tab`. */
	title: string;
	/** What it is, in a line. */
	what: string;
	/** `Tab`, `Panels`, `Settings`: a word for the kind. */
	kind: string;
}

/** One of an extension's own releases. */
export interface ExtensionRelease {
	version: string;
	/** The Roswaal version that shipped it. */
	roswaal: string;
	/** ISO date. */
	date: string;
	/** What changed, in a sentence or two. */
	text: string;
}

export interface ExtensionManifest<Module = unknown> {
	/** `placeEditor`: names its settings, its storage and its routes' owner. */
	id: string;
	/**
	 * Ids it went by before: its switch and settings are read from the first
	 * of these that holds any, the first time its own key is empty.
	 */
	formerIds?: readonly string[];
	/** `Place Editor`. */
	name: string;
	/** Its own semver, apart from Roswaal's. */
	version: string;
	/** Preview while it may still change shape; Stable once it will not. */
	maturity: "preview" | "stable";
	/** One line on what it does. */
	description: string;
	/** What turning it off costs and keeps, under its switch. */
	offNote: string;
	/** Whether it is on in a browser that has never said. */
	defaultOn: boolean;
	/** The `Preferences` field its switch was kept in before it was an extension. */
	legacyOn?: string;
	/** What it adds to the editor, for its page to list. */
	adds: readonly ExtensionAddition[];
	/** Its pages in Settings, under its own. */
	pages: readonly ExtensionPage[];
	/**
	 * Declared settings for editing a place, drawn on Settings' own Place
	 * Editor page beside Enable Place Editing rather than on a page of the
	 * extension's. Stored with the rest of its settings.
	 */
	placeEditing?: readonly SettingGroup[];
	/**
	 * Rows of its own after those, for what is not a setting: loaded with the
	 * page. `onClose` closes Settings, for a row that goes on in the editor.
	 */
	placeEditingRows?: () => Promise<{ default: ComponentType<{ onClose: () => void }> }>;
	/** The settings among those rows, by the id each is marked by. */
	placeEditingOwn?: Readonly<Record<string, SettingWords>>;
	/** Its releases, newest first. */
	releases: readonly ExtensionRelease[];
	/** What it does with the daemon's events, by event name. */
	events?: Readonly<Record<string, (data: unknown) => void>>;
	/** The extension itself. */
	load(): Promise<Module>;
}
