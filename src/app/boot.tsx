/**
 * Starting the editor, once something has decided what it talks to.
 *
 * Split out of `main.tsx` because there are two entry points that want all of
 * it: the daemon build, which starts straight away, and the hosted build, which
 * installs a transport onto a worker first and then starts exactly this.
 * Everything that happens before the first frame — the route, the favicon, the
 * theme — happens once, here, rather than in two places that would drift.
 */

import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { App } from "./App.jsx";
import { keepBound } from "./actions/bound.js";
import { watchWaiting } from "./actions/oneAtATime.js";
import { DesignerPage } from "./DesignerPage.jsx";
import { DocsPage } from "./DocsPage.jsx";
import { installDragTuck } from "./dragTuck.js";
import { ErrorBoundary } from "./ErrorBoundary.jsx";
import { rereadExtensions } from "./extensionSettings.js";
import { FindAction } from "./FindAction.jsx";
import { loadCapabilities } from "./host.js";
import { WaitingKeys } from "./KeysPage.jsx";
import { watchKeyboard } from "./keyboardHere.js";
import { installKeyboardSettle } from "./keyboardSettle.js";
import { LegalNotice } from "./LegalNotice.jsx";
import { settleLayoutNotice } from "./layoutSeen.js";
import { installLegacyShims } from "./legacyShims.js";
import { installFavicon } from "./logo.jsx";
import { PageHost } from "./pageHost.jsx";
import { installPageZoomGuard } from "./pageZoom.js";
import { readPreferences } from "./preferences.js";
import { watchLayout } from "./printed.js";
import { ShareAbout } from "./share/ShareAbout.jsx";
import { ShowKeys } from "./showkeys/ShowKeys.jsx";
import { StartCard } from "./startCard/StartCard.jsx";
import { settleStartCard } from "./startCard/whenShown.js";
import { ThemeEditorHost } from "./ThemeEditorHost.jsx";
import { applyChrome, wearTheme } from "./theme.js";
import { installTouchGestures } from "./touch.js";
import { learnWindowsOnArm } from "./windowsOnArm.js";
import "./theme.css";
import "./tiled.css";
import "./isolate.css";
import "./shapes.css";
import "./rooms.css";
import "./startCard/startCard.css";
import "./colourPicker.css";
import "./showkeys/showkeys.css";

declare const __ROSWAAL_STATIC__: boolean;

export function bootEditor(): void {
	// A browser below the floor keeps the words browserFloor.ts put up.
	if ((window as { __roswaalBelowFloor?: boolean }).__roswaalBelowFloor) return;
	const container = document.getElementById("root");
	if (!container) throw new Error("Missing #root");

	// Three pages, one bundle.
	//
	// Decided on the pathname rather than by a router, and switched between in
	// place by the page host: the mode strip moves the tab from one to another
	// without loading anything, and keeps the ones it leaves. Ctrl-click still
	// gives a mode a window of its own, for the docs on a second monitor.
	// Where those paths are depends on what is serving them, which is
	// `pages.ts` and not this file's business.

	// Set here rather than in `index.html` so the artwork has one home. Both
	// entry points are the same document, so both get it.
	installFavicon();

	// :has() and container queries for Chrome 103, a Chromebook past its
	// updates; nothing where the browser has both. See `legacyShims.ts`.
	installLegacyShims();

	// What the host can do, asked once for the page.
	//
	// Not awaited: the answer decides whether a few controls are usable, not
	// whether anything renders, and holding the first paint for a round trip
	// to buy that would be the wrong trade. They start unusable and the store
	// redraws them, which is the right way round -- a control that appears and
	// then vanishes is worse than one that arrives a moment late.
	void loadCapabilities();

	// Nor is what processor this is, which one default asks. See `windowsOnArm.ts`.
	void learnWindowsOnArm().then((learnt) => learnt && rereadExtensions());

	// Long press and double tap, for the right-click and double-click every
	// panel is built around. See `touch.ts`.
	installTouchGestures();

	// No pinch zooms the page itself, outside the docs. See `pageZoom.ts`.
	installPageZoomGuard();

	// The panel something is dragged out of, tucked aside while the drag is
	// over the editor it covered. See `dragTuck.ts`.
	installDragTuck();

	// The page put back where it was after the on-screen keyboard has gone.
	// See `keyboardSettle.ts`.
	installKeyboardSettle();

	// Keys are shown where there is a keyboard. See `keyboardHere.ts`.
	keepBound();
	watchKeyboard();
	watchWaiting();
	watchLayout();

	// Who is new to Roswaal, before this visit stores anything. See
	// `layoutSeen.ts`.
	const storage = typeof localStorage === "undefined" ? undefined : localStorage;
	settleStartCard(storage);
	settleLayoutNotice(storage);

	// The colour scheme, before anything renders.
	//
	// Here rather than in an effect so the app opens in the developer's theme
	// instead of painting the default one and correcting itself a frame later.
	// Both entry points get it for the same reason they both get the favicon —
	// the docs window is the same document, and a developer on Nord who opens
	// the reference should not find it in slate blue.
	const preferences = readPreferences();
	wearTheme(preferences.theme);
	applyChrome(preferences);

	// The first frame drawn whole rather than scheduled: a mode switch from the
	// docs crossfades into it, and an empty page there is a blink.
	const root = createRoot(container);
	flushSync(() =>
		root.render(
			<StrictMode>
				<PageHost
					render={(page) => (
						<ErrorBoundary
							whole
							what={
								page === "docs"
									? "The documentation"
									: page === "designer"
										? "Node Design"
										: "Roswaal"
							}
						>
							{page === "docs" ? <DocsPage /> : page === "designer" ? <DesignerPage /> : <App />}
							{/* The Terms and Privacy Policy, once, over every page but the docs that hold them. */}
							{page !== "docs" && <LegalNotice />}
							{page === "editor" && <StartCard />}
						</ErrorBoundary>
					)}
				/>
				<ThemeEditorHost />
				<ShowKeys />
				<FindAction />
				{__ROSWAAL_STATIC__ && <ShareAbout />}
				<WaitingKeys />
			</StrictMode>,
		),
	);
}
