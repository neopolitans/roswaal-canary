/**
 * The row height of this page now (`menuRow.ts`): what pointed last, the
 * window and the person's text size, watched, and written onto the page as
 * any of them changes.
 */

import { useSyncExternalStore } from "react";
import {
	applyMenuRow,
	handAfter,
	type RowScreen,
	shownMenuRow,
	touchScreenNow,
} from "./menuRow.js";

/** Open over the page: its rows keep their height until it is shut. */
const OPEN = '[role="menu"], [role$="dialog"], dialog[open]';

/**
 * The size text is asked for in, as so many times the usual. iPhones and
 * iPads have it as their own text style; elsewhere it is the browser's.
 */
function textSize(): number {
	const probe = document.createElement("span");
	const apple = navigator.maxTouchPoints > 1 && CSS.supports("font", "-apple-system-body");
	probe.style.cssText = `position:absolute;visibility:hidden;${apple ? "font:-apple-system-body" : "font-size:medium"}`;
	document.documentElement.append(probe);
	const size = Number.parseFloat(getComputedStyle(probe).fontSize) / (apple ? 17 : 16);
	probe.remove();
	return size >= 0.5 && size <= 4 ? size : 1;
}

let screen: RowScreen = { hand: "mouse", width: 1440, height: 900, text: 1 };
let pref: number | null = null;
let watching = false;
const heard = new Set<() => void>();

function put(to: Partial<RowScreen>): void {
	const next = { ...screen, ...to };
	const same = (Object.keys(next) as (keyof RowScreen)[]).every((k) => next[k] === screen[k]);
	if (same) return;
	screen = next;
	applyMenuRow(document.documentElement, pref, screen);
	for (const one of heard) one();
}
const room = () => ({ width: innerWidth, height: innerHeight });

/** Keeps rows at the setting, or by themselves with null, from now on. */
export function keepRows(to: number | null): void {
	pref = to;
	// None to watch in a test with no page.
	if (!watching && typeof window !== "undefined") {
		watching = true;
		screen = { ...room(), hand: touchScreenNow() ? "touch" : "mouse", text: textSize() };
		window.addEventListener(
			"pointerdown",
			(e) => put({ hand: handAfter(screen.hand, e.pointerType, !!document.querySelector(OPEN)) }),
			true,
		);
		window.addEventListener("resize", () => put({ ...room(), text: textSize() }));
		// The text size is changed in the system's settings, and then one comes back.
		window.addEventListener("visibilitychange", () => document.hidden || put({ text: textSize() }));
	}
	applyMenuRow(document.documentElement, pref, screen);
	for (const one of heard) one();
}

const subscribe = (on: () => void) => {
	heard.add(on);
	return () => heard.delete(on);
};
export const rowScreen = (): RowScreen => screen;
const rowNow = (): number => shownMenuRow(pref, screen);

/** What the row height goes by, drawn again as it changes. */
export const useRowScreen = (): RowScreen => useSyncExternalStore(subscribe, rowScreen, rowScreen);
/** The row height, in pixels. */
export const useRow = (): number => useSyncExternalStore(subscribe, rowNow, rowNow);
