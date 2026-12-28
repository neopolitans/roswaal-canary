/** The settings a window has now, for the search for an action and for Settings' own. */

import { hostCan } from "./host.js";
import { touchScreenNow } from "./menuRow.js";
import type { Preferences } from "./preferences.js";
import { robloxSignedIn } from "./robloxAccount.js";
import {
	type ListedSetting,
	type SettingsNow,
	type SettingsScope,
	settingsIn,
} from "./settingsList.js";

export const settingsNow = (hasProject: boolean, prefs: Preferences): SettingsNow => ({
	hasProject,
	prefs,
	touch: touchScreenNow(),
	roblox: robloxSignedIn(),
	share: hostCan("share"),
});

export const settingsHere = (scope: SettingsScope, prefs: Preferences): ListedSetting[] =>
	settingsIn(scope, settingsNow(scope === "editor", prefs));
