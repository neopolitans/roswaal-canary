/**
 * Starting a second view: a window of the same page, by its address
 * (`looksAt`), that draws another's place and has no project of its own.
 * `reach`: how it asks the editor's host, where that is not the daemon.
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
import { keepsToItself, readsOnly } from "./reads.js";
import { ViewSide } from "./viewSide.js";

export async function bootSecondView(
	root: string,
	reach?: (side: ViewSide) => Transport,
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

	const side = new ViewSide(root);
	const own = reach?.(side);
	throughTransport((now) => readsOnly(own ?? now, side.id));
	const { SecondView } = await PLACE_EDITOR.load();
	createRoot(container).render(
		<ErrorBoundary what="The second view">
			<SecondView side={side} />
		</ErrorBoundary>,
	);
}
