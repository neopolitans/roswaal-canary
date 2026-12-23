/**
 * Whether the editor says that its layout is new: once, to somebody who has
 * used Roswaal before the New Layout was in every build. See
 * `LayoutNotice.tsx`.
 *
 * Remembered under a key of its own rather than in the preferences: an older
 * build at the same address writes those back without the keys it does not
 * know, and the notice would be shown again.
 */

import { readLegalSeen } from "./legalSeen.js";
import type { Preferences } from "./preferences.js";
import { recentProjects } from "./recents.js";

export const LAYOUT_NOTICE_KEY = "roswaal.notice.newLayout";

type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * Whether this browser has used the editor before: the terms accepted there,
 * or a project it opened. Not whether it has preferences: the docs site
 * writes those too, for a theme, and a reader of the docs may be new here.
 */
export function usedBefore(storage: Store): boolean {
	return readLegalSeen(storage) !== null || recentProjects(storage).length > 0;
}

/**
 * Settles who is new, before anything is stored: a new user is marked as
 * having had the notice, so a later visit does not take them for an old one.
 * Called as the page starts, whichever page it is.
 */
export function settleLayoutNotice(storage: Store | undefined): void {
	try {
		if (!storage || storage.getItem(LAYOUT_NOTICE_KEY) !== null) return;
		if (!usedBefore(storage)) storage.setItem(LAYOUT_NOTICE_KEY, "new");
	} catch {
		// Storage that refuses: nothing is known of this user, and nothing is said.
	}
}

/** Whether to show it: not had yet, the New Layout on, and neither layout picked by hand. */
export function layoutNoticeDue(
	storage: Store | undefined,
	prefs: Pick<Preferences, "nextLayout" | "layoutChosen">,
): boolean {
	if (!storage || !prefs.nextLayout || prefs.layoutChosen) return false;
	try {
		return storage.getItem(LAYOUT_NOTICE_KEY) === null && usedBefore(storage);
	} catch {
		return false;
	}
}

/** Written as it is shown rather than as it is closed, so it is never shown twice. */
export function rememberLayoutNotice(storage: Store | undefined): void {
	try {
		storage?.setItem(LAYOUT_NOTICE_KEY, "shown");
	} catch {
		// As above.
	}
}
