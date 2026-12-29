/** On the website: whether the sheet that says what Share View is and needs is open (`ShareAbout.tsx`). */

import { useSyncExternalStore } from "react";
import { shareAddress } from "../secondView/open.js";

declare const __ROSWAAL_STATIC__: boolean;

/** This is the website, where there is no Share View: it needs Roswaal on the computer. */
export const sharesElsewhere = (): boolean => __ROSWAAL_STATIC__ && shareAddress() === null;

let open = false;
const heard = new Set<() => void>();
export function setShareAbout(to: boolean): void {
	open = to;
	for (const one of heard) one();
}
export const useShareAbout = (): boolean =>
	useSyncExternalStore(
		(on) => {
			heard.add(on);
			return () => heard.delete(on);
		},
		() => open,
		() => false,
	);

/** Said in the menu, in Settings and on the sheet. */
export const NEEDS_INSTALLED = "Installed Roswaal";
export const WHAT_IT_IS =
	"Look at your place from your tablet or phone while you work on this computer. It runs between your own devices at home, so it needs Roswaal installed on this computer.";
/** Where Roswaal is had for a computer, whatever this is read on. */
export const INSTALL_DOCS = "getting-started#start-localhost";
