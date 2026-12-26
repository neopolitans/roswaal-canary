/**
 * Turning Show Keys on and off in one press: `?`, and Roswaal's menu. On is
 * Always; off goes back to what it was before.
 */

import {
	readPreferences,
	type ShowKeys,
	tellPreferences,
	writePreferences,
} from "../preferences.js";

let before: ShowKeys = "held";

export const showsAlways = (): boolean => readPreferences().showKeys === "always";

/** Answers what it is now. */
export function toggleShowKeys(): ShowKeys {
	const all = readPreferences();
	const next = all.showKeys === "always" ? before : "always";
	if (all.showKeys !== "always") before = all.showKeys;
	writePreferences({ ...all, showKeys: next });
	tellPreferences();
	return next;
}
