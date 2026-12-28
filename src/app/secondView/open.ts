/** A second view opened from the editor, as a window of its own that can go to another screen. */

import { daemonKey } from "../api.js";
import { pageHref } from "../pages.js";
import { lookHash } from "./messages.js";

/** The address of a second view of the project `root`. The daemon's key goes with it, as in the address the daemon prints. */
export function secondViewHref(root: string): string {
	const key = daemonKey();
	return `${pageHref("editor")}#${key ? `token=${key}&` : ""}${lookHash(root)}`;
}

/**
 * The page that lets other devices look, where whoever serves Roswaal has one
 * and says so in the page; null where not, as on roswaal.app.
 */
export function shareAddress(
	from: Pick<Document, "querySelector"> | undefined = globalThis.document,
): string | null {
	const said = from?.querySelector('meta[name="roswaal-share"]')?.getAttribute("content");
	// Of this site alone.
	return said && /^\/[^/\\]/.test(said) ? said : null;
}

/** Share View's page in the installed Roswaal, and the page a device opens by its code. */
export const SHARE_PAGE = "/share";
export const DEVICE_PAGE = "/view";
/** The daemon has a Share View of its own (`src/server/share/`); its page has the daemon's key, as every window of it. */
export function openHomeShare(): void {
	const key = daemonKey();
	window.open(
		`${SHARE_PAGE}${key ? `#token=${key}` : ""}`,
		"_blank",
		"popup,noopener,width=940,height=680",
	);
}

/**
 * Opens it for the project `root`: nobody is let in by that alone. Apart from
 * this window (`noopener`), so that it is a process of its own: windows that
 * know each other share one, and its 4 GB, and go down together (28 Dec 2026).
 * So it has no name to be found by. That there is one of them is the page's
 * own to see to: a new one has the one before it close.
 */
export function openShareView(root: string): void {
	const address = shareAddress();
	if (address)
		window.open(
			`${address}#project=${encodeURIComponent(root)}`,
			"_blank",
			"popup,noopener,width=900,height=620",
		);
}

/** This tab is a second view from here on: a page of its own, begun anew. */
export function becomeSecondView(root: string): void {
	history.replaceState(null, "", secondViewHref(root));
	location.reload();
}

/**
 * Opens one. `noopener`, so that the browser may give it a process of its own:
 * on this window's it would draw on the same thread, and each would slow the
 * other. It also means that nobody hears whether it was let open.
 */
export function openSecondView(root: string): void {
	const { availWidth = 1600, availHeight = 1000 } = globalThis.screen ?? {};
	const [width, height] = [Math.round(availWidth * 0.6), Math.round(availHeight * 0.7)];
	window.open(secondViewHref(root), "_blank", `popup,noopener,width=${width},height=${height}`);
}
