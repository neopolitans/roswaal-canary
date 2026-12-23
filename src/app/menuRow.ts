/**
 * Menu row height: how tall each entry of every menu drawn by `Menu.tsx` is,
 * a setting under Settings › Workspace. Every menu reads one CSS variable,
 * `--menu-row` (theme.css), so a change moves them all together.
 *
 * Until it is set, 28 pixels with a mouse and 44 on a touch screen, as touch
 * guidelines ask; the stylesheet decides which, by `MENU_TOUCH`. Set, it is
 * the same on every screen, and `applyMenuRow` writes it onto the page.
 */

/** A touch screen, as `TOUCH_SCREEN` (insertObject.ts) and the stylesheet's `--menu-row` ask. */
export const MENU_TOUCH = "(hover: none) and (pointer: coarse)";

/** The slider's steps, in pixels: from the mouse's rows to a large touch target. */
export const MENU_ROWS: readonly number[] = [28, 32, 36, 40, 44, 48, 52, 56];

/** A row with a mouse, until the setting is set. */
export const MENU_ROW_MOUSE = 28;

/** A row on a touch screen, until the setting is set: 44 points. */
export const MENU_ROW_TOUCH = 44;

/** The row height this screen has until the setting is set. */
export function menuRowDefault(touch: boolean): number {
	return touch ? MENU_ROW_TOUCH : MENU_ROW_MOUSE;
}

/** A stored setting: one of `MENU_ROWS`, or null, this screen's own, for anything else. */
export function menuRowOf(value: unknown): number | null {
	return typeof value === "number" && MENU_ROWS.includes(value) ? value : null;
}

/** The row height menus have, with the setting at `pref`. */
export function shownMenuRow(pref: number | null, touch: boolean): number {
	return pref ?? menuRowDefault(touch);
}

/**
 * What the setting stores when the slider is moved to `rows`: null at this
 * screen's own, so it is not marked as changed and follows the screen.
 */
export function menuRowChosen(rows: number, touch: boolean): number | null {
	return rows === menuRowDefault(touch) ? null : rows;
}

// -- DataModel's rows ------------------------------------------------------------

/** DataModel row height's steps, in pixels. Its rows are read as a list, so they may be shorter than a menu's. */
export const TREE_ROWS: readonly number[] = [24, 28, 32, 36, 40, 44, 48];

/** The row height DataModel has on this screen until the setting is set. */
export function treeRowDefault(touch: boolean): number {
	return touch ? 36 : 24;
}

/** A stored setting: one of `TREE_ROWS`, or null, this screen's own. */
export function treeRowOf(value: unknown): number | null {
	return typeof value === "number" && TREE_ROWS.includes(value) ? value : null;
}

/** Writes DataModel row height onto the page, as `applyMenuRow` does a menu's. */
export function applyTreeRow(root: PageRoot, pref: number | null): void {
	if (pref === null) {
		root.dataset.treeRow = "auto";
		return;
	}
	root.style.setProperty("--tree-row-set", `${pref}px`);
	root.dataset.treeRow = "set";
}

/** Whether this screen is a touch screen, by `MENU_TOUCH`. */
export function touchScreenNow(): boolean {
	return typeof matchMedia === "function" && matchMedia(MENU_TOUCH).matches;
}

/** Where `applyMenuRow` writes: the page's root element. */
interface PageRoot {
	style: { setProperty(name: string, value: string): void };
	dataset: Record<string, string | undefined>;
}

/**
 * Writes the setting onto the page: set, `--menu-row-set` and
 * `data-menu-row="set"`, which the stylesheet takes over its own; null,
 * `data-menu-row="auto"`, and the stylesheet's own for the screen.
 */
export function applyMenuRow(root: PageRoot, pref: number | null): void {
	if (pref === null) {
		root.dataset.menuRow = "auto";
		return;
	}
	root.style.setProperty("--menu-row-set", `${pref}px`);
	root.dataset.menuRow = "set";
}
