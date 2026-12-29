/** Opens Share View's window, as its entry in the menu of the installed Roswaal is pressed. Nothing else does. */

import { daemonKey } from "../api.js";
import { editorSide } from "../secondView/editorSide.js";
import { SHARE_PAGE } from "../secondView/open.js";
import { isHere } from "./window.js";

/** The page has the daemon's key, as every window of it. It opens nothing in the network: that is pressed there. */
export function openHomeShare(): void {
	const { id } = editorSide();
	isHere(id);
	const key = daemonKey();
	window.open(
		`${SHARE_PAGE}#${key ? `token=${key}&` : ""}by=${id}`,
		"_blank",
		"popup,noopener,width=940,height=680",
	);
}
