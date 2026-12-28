/**
 * Starting a second view: a window of the same page, by its address
 * (`looksAt`), that draws another's place and has no project of its own.
 * `reach`: how it asks the editor's host, where that is not the daemon.
 * `far`: on another device, by which way it speaks and the name it was given.
 */

import { createRoot } from "react-dom/client";
import { PLACE_EDITOR } from "../../extensions/index.js";
import { keepBound } from "../actions/bound.js";
import { type Transport, throughTransport } from "../api.js";
import { ErrorBoundary } from "../ErrorBoundary.jsx";
import { watchKeyboard } from "../keyboardHere.js";
import { installLegacyShims } from "../legacyShims.js";
import { installFavicon } from "../logo.jsx";
import { installPageZoomGuard } from "../pageZoom.js";
import { readPreferences } from "../preferences.js";
import { applyChrome, applyTheme, findTheme } from "../theme.js";
import type { Wire } from "./editorSide.js";
import { windowName } from "./messages.js";
import { keepsToItself, OWN_KEY, readsOnly } from "./reads.js";
import { NOWHERE, ViewSide } from "./viewSide.js";

/** This tab's name as a camera, the same when it is loaded again. */
function cameraHere(): string {
	const made = windowName();
	try {
		const kept = sessionStorage.getItem(OWN_KEY);
		if (!kept) sessionStorage.setItem(OWN_KEY, made);
		return kept ?? made;
	} catch {
		return made;
	}
}

export async function bootSecondView(
	root: string,
	reach?: (side: ViewSide) => Transport,
	far?: { wire: Wire; id: string },
): Promise<void> {
	if ((window as { __roswaalBelowFloor?: boolean }).__roswaalBelowFloor) return;
	const container = document.getElementById("root");
	if (!container) throw new Error("Missing #root");
	keepsToItself();
	installFavicon();
	installLegacyShims();
	installPageZoomGuard();
	keepBound();
	watchKeyboard();
	const preferences = readPreferences();
	applyTheme(findTheme(preferences.theme));
	applyChrome(preferences);

	const side = far
		? new ViewSide(root, () => far.wire, undefined, cameraHere(), NOWHERE, far.id)
		: new ViewSide(root, undefined, undefined, cameraHere());
	const own = reach?.(side);
	throughTransport((now) => readsOnly(own ?? now, side.id));
	const { SecondView } = await PLACE_EDITOR.load();
	createRoot(container).render(
		<ErrorBoundary whole what="The second view">
			<SecondView side={side} />
		</ErrorBoundary>,
	);
}
