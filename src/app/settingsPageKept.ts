/**
 * The Settings page last open in this browser, which Settings opens on again.
 *
 * A key of its own rather than a preference: every page picked would write
 * the whole blob, and repaint the other windows with it.
 */

const KEY = "roswaal.settings.page";

export function readSettingsPage(storage: Pick<Storage, "getItem"> | undefined): string | null {
	try {
		return storage?.getItem(KEY) ?? null;
	} catch {
		return null;
	}
}

export function rememberSettingsPage(
	storage: Pick<Storage, "setItem"> | undefined,
	page: string,
): void {
	try {
		storage?.setItem(KEY, page);
	} catch {
		// Storage that refuses: Settings opens on its first page, as it always did.
	}
}
