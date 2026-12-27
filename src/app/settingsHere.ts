/** The settings a window has now, for the search for an action. */

import { readExtension } from "./extensionSettings.js";
import { touchScreenNow } from "./menuRow.js";
import type { Preferences } from "./preferences.js";
import { type ListedSetting, type SettingsScope, settingsIn } from "./settingsList.js";

export const settingsHere = (scope: SettingsScope, prefs: Preferences): ListedSetting[] =>
	settingsIn(scope, {
		hasProject: scope === "editor",
		prefs,
		touch: touchScreenNow(),
		on: (manifest) => readExtension(manifest).on,
	});
