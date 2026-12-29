/**
 * Applying a colour scheme to the document.
 *
 * `src/core/theme.ts` says what a theme *is*; this is the only file that
 * touches the DOM with one. The split is the usual one — core is shared with
 * the compiler and the static documentation and may not assume a browser — but
 * it earns its keep here specifically, because it lets a test assert exactly
 * what a scheme produces without standing up a page.
 *
 * ## Why the tokens go on as inline properties
 *
 * `theme.css` declares every token twice: once for light, once inside
 * `@media (prefers-color-scheme: dark)`. A theme has to beat both, including
 * when a developer picks a light scheme on a machine set to dark. An inline
 * custom property on the root element wins over any stylesheet rule regardless
 * of media state, so a scheme is applied by setting properties and unapplied by
 * removing them — at which point the stylesheet takes over again and follows
 * the system, live, with nothing left behind.
 *
 * That is also why **Classic System** is the absence of a theme rather than one
 * more scheme. Picking it removes the properties instead of pinning Classic Day
 * or Classic Night, so the app keeps changing with the OS the way it always did.
 *
 * **Harbour and Aemoria**, which somebody new to Roswaal starts with, are two
 * schemes picked as one: which of them is worn is asked of the device, and
 * again whenever it changes.
 */

import { colourChannelTokens } from "../core/legacyColour.js";
import { ownKey, themeOfOwn } from "../core/ownTheme.js";
import { type Theme, themeKey, themeTokens } from "../core/theme.js";
import { BUILTIN_THEMES } from "../core/themeData.js";
import { mixable } from "./colourChannels.js";
import { NODE } from "./layers.js";
import { applyTreeRow } from "./menuRow.js";
import { applyMotion } from "./motion.js";
import { ownThemes } from "./ownThemes.js";
import {
	BY_DAY_AND_NIGHT,
	CONTRAST_BY_DAY_AND_NIGHT,
	type Preferences,
	readPreferences,
} from "./preferences.js";
import { keepRows } from "./rowNow.js";
import { applyFonts } from "./themeFonts.js";

export { BUILTIN_THEMES };

/** The two somebody new starts with, by day and by night. */
export const DAY_AND_NIGHT = { day: "Harbour", night: "Aemoria" } as const;
/** What is one theme by day and another by night, by what a preference keeps. */
export const PAIRS: Readonly<Record<string, { day: string; night: string }>> = {
	[BY_DAY_AND_NIGHT]: DAY_AND_NIGHT,
	[CONTRAST_BY_DAY_AND_NIGHT]: { day: "Harbour High Contrast", night: "Aemoria High Contrast" },
};

const NIGHT = "(prefers-color-scheme: dark)";
const deviceNight = () => typeof matchMedia === "function" && matchMedia(NIGHT).matches;
/** Whether it is night for a pair of themes: as somebody chose, else as the device is. */
const isNight = () => {
	const { themeLight } = readPreferences();
	return themeLight === "device" ? deviceNight() : themeLight === "night";
};
/** Whether a preference names a pair, one by day and one by night: `null`, the stylesheet's own two, is one too. */
export const isPair = (chosen: string | null): boolean =>
	chosen === null || Object.hasOwn(PAIRS, chosen);

/**
 * The theme a preference names, now, or undefined for Classic System, and for
 * one that is there no more: a preference can outlive the theme it names.
 */
export function findTheme(chosen: string | null): Theme | undefined {
	if (chosen === null) {
		// The stylesheet goes by the device alone.
		const { themeLight } = readPreferences();
		if (themeLight === "device") return undefined;
		return BUILTIN_THEMES.find(
			(t) => t.name === (themeLight === "day" ? "Classic Day" : "Classic Night"),
		);
	}
	const pair = Object.hasOwn(PAIRS, chosen) ? PAIRS[chosen] : undefined;
	if (pair) return findTheme(pair[isNight() ? "night" : "day"]);
	const ours = BUILTIN_THEMES.find((t) => themeKey(t) === chosen);
	if (ours) return ours;
	const own = ownThemes().find((one) => ownKey(one.id) === chosen);
	return own && themeOfOwn(own);
}

let worn: string | null = null;
let listening = false;

/** Paints the page with what a preference names, and again when the device goes from day to night. */
export function wearTheme(chosen: string | null): void {
	worn = chosen;
	applyTheme(findTheme(chosen));
	if (listening || typeof matchMedia !== "function") return;
	listening = true;
	matchMedia(NIGHT).addEventListener("change", () => {
		if (worn !== null && Object.hasOwn(PAIRS, worn)) applyTheme(findTheme(worn));
	});
}

/**
 * The `<select>` popup, which cannot read a custom property.
 *
 * Chromium paints the list a `<select>` opens outside the document, and
 * `var(…)` does not resolve there — `theme.css` carries a note about this and
 * four literal colours to work around it. Those literals are the built-in
 * schemes' input surface, so under any other theme they would be four colours
 * that stopped following the palette.
 *
 * A generated stylesheet fixes that generally rather than for two schemes: it
 * is the only place a theme's colours have to be written as literals, and
 * having exactly one such place is much better than having the problem
 * scattered through the stylesheet by hand.
 */
const POPUP_STYLE_ID = "roswaal-theme-popup";

function popupRule(theme: Theme): string {
	return [
		"select option,",
		"select optgroup {",
		`\tbackground-color: ${theme.colors.input};`,
		`\tcolor: ${theme.colors.text};`,
		"}",
	].join("\n");
}

/**
 * Paints a scheme, or hands the document back to the stylesheet.
 *
 * Idempotent, and safe to call before React mounts — which is when it should be
 * called, so the app opens in the developer's scheme rather than flashing the
 * default one first.
 */
export function applyTheme(theme: Theme | undefined): void {
	const root = document.documentElement;
	const existing = document.getElementById(POPUP_STYLE_ID);
	applyFonts(theme?.fonts);

	if (theme === undefined) {
		for (const property of appliedProperties()) root.style.removeProperty(property);
		existing?.remove();
		root.removeAttribute("data-theme");
		root.removeAttribute("data-look");
		return;
	}

	// What a palette cannot say -- a face, square edges, another kind of
	// window -- is a section of theme.css, keyed by this.
	if (theme.look) root.setAttribute("data-look", theme.look);
	else root.removeAttribute("data-look");

	const tokens = mixable(themeTokens(theme));
	for (const [property, value] of Object.entries(tokens)) {
		root.style.setProperty(property, value);
	}

	const style = existing ?? document.createElement("style");
	style.id = POPUP_STYLE_ID;
	style.textContent = popupRule(theme);
	if (existing === null) document.head.append(style);

	// Read by nothing in the stylesheet today. It is here so a scheme is visible
	// in devtools and in a screenshot of a bug report, which is the cheapest
	// possible answer to "which theme were you on".
	root.setAttribute("data-theme", theme.name);
}

/**
 * The preferences that are a shape rather than a colour.
 *
 * Separate from `applyTheme` because they are a different kind of thing and
 * outlive a scheme: switching theme must not square off somebody's corners, and
 * switching to *Classic System* removes a palette without touching them.
 *
 * Only the node corner so far. Wire style is not here because a wire is drawn
 * by `Canvas.tsx` from the path `geometry.ts` builds — it is a route, not a
 * paint, and CSS cannot express it.
 */
/**
 * The preferences `applyChrome` writes onto the page. A window that changes
 * one of these applies them at once; before this list, the editor reapplied
 * them only for Rounded nodes, so Grid pattern, Grid contrast and Class icons
 * waited for a reload, and switching between dots and lines looked stuck.
 */
export const CHROME_PREFERENCES: readonly (keyof Preferences)[] = [
	"roundedNodes",
	"underpassShown",
	"docsFont",
	"gridPattern",
	"gridContrast",
	"classIcons",
	"nodeClassIcons",
	"pickerClassIcons",
	"menuRow",
	"treeRow",
	"lessMotion",
	"motionSpeed",
	"overshoot",
];

export function applyChrome(prefs: Preferences): void {
	document.documentElement.style.setProperty(
		"--node-radius",
		prefs.roundedNodes ? `${NODE.radius}px` : "0px",
	);
	// The docs' reading face, as an attribute the stylesheet keys its font
	// stacks on. Every window sets it; only the docs have text that reads it.
	document.documentElement.dataset.docsFont = prefs.docsFont;
	// The grid's pattern and strength, for "The grid" in theme.css: every
	// surface that draws one reads these, so a window has nothing else to do.
	document.documentElement.dataset.grid = prefs.gridPattern;
	document.documentElement.dataset.gridContrast = prefs.gridContrast;
	// Filled or outline class icons: every icon holds both, and the stylesheet
	// shows one by this. See classIcons.ts.
	document.documentElement.dataset.classIcons = prefs.classIcons;
	// Class icons on nodes and in their class pickers: drawn either way, so a
	// node keeps its width, and shown by these. See "Class icons on nodes".
	document.documentElement.dataset.nodeIcons = prefs.nodeClassIcons ? "on" : "off";
	document.documentElement.dataset.pickerIcons = prefs.pickerClassIcons ? "on" : "off";
	// Wires' dashed stretches across the nodes they pass under, on the canvas
	// and in the docs' graphs: see "Wires under nodes" in theme.css.
	document.documentElement.dataset.underpass = prefs.underpassShown ? "on" : "off";
	// The height of every row that is pressed: see menuRow.ts.
	keepRows(prefs.menuRow);
	applyTreeRow(document.documentElement, prefs.treeRow);
	// How tools and panels come and go: see motion.ts.
	applyMotion(prefs.lessMotion, prefs.motionSpeed, prefs.overshoot);
}

/**
 * Every property a scheme sets, for the removal path.
 *
 * Derived from a real theme rather than listed, so a token added to `ROLES`
 * cannot be left behind when a developer switches back to following the system
 * — which would strand exactly one colour on the previous scheme and be
 * bewildering to debug.
 */
function appliedProperties(): string[] {
	const tokens = themeTokens(BUILTIN_THEMES[0]);
	return Object.keys({ ...tokens, ...colourChannelTokens(tokens) });
}
