/**
 * The themes there are to choose from, in the order they are listed: one's own,
 * then those that go with the device, then each of Roswaal's. For Settings, and for the documentation site's own.
 */

import { ownKey } from "../core/ownTheme.js";
import { themeKey } from "../core/theme.js";
import { BUILTIN_THEMES } from "../core/themeData.js";
import { ownThemes } from "./ownThemes.js";
import { BY_DAY_AND_NIGHT, CONTRAST_BY_DAY_AND_NIGHT } from "./preferences.js";

export interface ThemeChoice {
	/** What a preference stores: null for Match Classic System. */
	key: string | null;
	name: string;
	what: string;
}

export const DEVICE_PAIR: ThemeChoice = {
	key: BY_DAY_AND_NIGHT,
	name: "Match System",
	what: "Harbour by day and Aemoria by night, as your device is",
};
export const CONTRAST_PAIR: ThemeChoice = {
	key: CONTRAST_BY_DAY_AND_NIGHT,
	name: "Match High Contrast",
	what: "Their High Contrast ones, as your device is",
};
export const CLASSIC_SYSTEM: ThemeChoice = {
	key: null,
	name: "Match Classic System",
	what: "Classic Day or Classic Night, as your device is",
};

export function themeChoices(): ThemeChoice[] {
	const ours = BUILTIN_THEMES.filter((t) => !t.hidden).map((t) => ({
		key: themeKey(t),
		name: t.name,
		what: t.credit ?? "",
	}));
	return [
		...ownThemes().map((own) => ({
			key: ownKey(own.id),
			name: own.name,
			what: own.madeFrom ? `Made from ${own.madeFrom}` : "Yours",
		})),
		DEVICE_PAIR,
		CONTRAST_PAIR,
		CLASSIC_SYSTEM,
		...ours,
	];
}
