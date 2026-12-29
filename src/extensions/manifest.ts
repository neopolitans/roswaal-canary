/**
 * What a part of Roswaal kept apart from the rest says about itself: today the
 * Place Editor, in `src/extensions/placeEditor/`.
 *
 * Small and loaded with the editor, so Settings can show its settings, and
 * find them, without downloading it. What it does is behind `load`, a chunk of
 * its own that a browser fetches the first time it is wanted. Nobody who uses
 * Roswaal is told of it: it is where the code is, and no word of the app's.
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
	/** What it is there with alone: a switch among `Preferences`, as `nextLayout`, a `touch` screen, a `keyboard`, or a sign-in to `roblox`. */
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

/** Rows of its own in Settings, for what it draws rather than declares: a chunk apart from its own, loaded with the page they are on. */
export interface ExtensionRows {
	/** The settings they are, by the id each is marked by, in the order they are drawn. */
	ids: readonly string[];
	/** `onClose` closes Settings, for a row that goes on in the editor. */
	load(): Promise<{ default: ComponentType<{ onClose: () => void }> }>;
}

export interface ExtensionManifest<Module = unknown> {
	/** `placeEditor`: names its settings, its storage and its routes' owner. */
	id: string;
	/**
	 * Ids it went by before: its settings are read from the first of these that
	 * holds any, for as long as its own key is empty.
	 */
	formerIds?: readonly string[];
	/** `Place Editor`: said where a file of its settings is another's, or a part of it did not load. */
	name: string;
	/** The `Preferences` field its switch was kept in before it had a key of its own. */
	legacyOn?: string;
	/** Settings it declares, for Settings to draw. */
	groups: readonly SettingGroup[];
	/** What those are called that it draws itself. */
	own: Readonly<Record<string, SettingWords>>;
	rows: readonly ExtensionRows[];
	/** Another project is at `root` now, where the one before is gone: what is kept by that root was the other's. */
	forgets?: (root: string) => Promise<void>;
	/** What it does with the daemon's events, by event name. */
	events?: Readonly<Record<string, (data: unknown) => void>>;
	/** The extension itself. */
	load(): Promise<Module>;
}
