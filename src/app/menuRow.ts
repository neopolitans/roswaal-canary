/**
 * How tall a row is that is pressed: every entry of every menu, of the search
 * for an action, and of Keys in Settings. One measure for all of them, read as
 * one CSS variable, `--menu-row` (theme.css), which their words and icons grow
 * with. 20 to 64 pixels (the author, 26 Dec 2026).
 *
 * By itself it goes by what points and by the room: a mouse has short rows,
 * shorter in a small window and taller on a large monitor; a pen and a finger
 * never have less than 44. Settings › Appearance › Layout and Size › Row height sets it. Its live
 * half is `rowNow.ts`; this is plain answers.
 */

/** A touch screen, as `TOUCH_SCREEN` (insertObject.ts) and the stylesheet's `--menu-row` ask. */
export const MENU_TOUCH = "(hover: none) and (pointer: coarse)";

/** What points. */
export type RowHand = "mouse" | "pen" | "touch";

/** What a row's height goes by. */
export interface RowScreen {
	hand: RowHand;
	/** The window, in pixels. */
	width: number;
	height: number;
	/** The person's text size, 1 as it comes. */
	text: number;
}

/** The slider's steps, in pixels. */
export const MENU_ROWS: readonly number[] = [20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64];
const TALLEST = 64;

/** The least there is for a finger, and what a pen has until the setting is set. */
export const ROW_TARGET = 44;

function mouseRow(width: number, height: number): number {
	if (height < 420) return 20;
	if (height < 700 || width < 820) return 24;
	if (height >= 1200 && width >= 2200) return 40;
	return height >= 1000 && width >= 1800 ? 32 : 28;
}

function touchRow(width: number, height: number): number {
	const short = Math.min(width, height);
	// A phone on its side has room for few rows as it is.
	if (short < 480 && width > height) return ROW_TARGET;
	return short < 700 ? 48 : short < 1000 ? 52 : 56;
}

/** A row's height until it is set: one of `MENU_ROWS`. */
export function menuRowDefault({ hand, width, height, text }: RowScreen): number {
	const row =
		hand === "mouse"
			? mouseRow(width, height)
			: hand === "pen"
				? height >= 1200 && width >= 2200
					? 48
					: ROW_TARGET
				: touchRow(width, height);
	return Math.min(TALLEST, Math.max(row, Math.ceil((row * text) / 4) * 4));
}

/** A stored setting: one of `MENU_ROWS`, or null, by itself, for anything else. */
export function menuRowOf(value: unknown): number | null {
	return typeof value === "number" && MENU_ROWS.includes(value) ? value : null;
}

/**
 * The height rows have, with the setting at `pref`: with a finger never too
 * low to press. A pen presses as finely as a mouse, so it has what was set.
 */
export function shownMenuRow(pref: number | null, screen: RowScreen): number {
	const row = pref ?? menuRowDefault(screen);
	return screen.hand === "touch" ? Math.max(ROW_TARGET, row) : row;
}

/** How many rows go in `room` pixels: at least one, and at most `most`. */
export const rowsIn = (room: number, row: number, most: number): number =>
	Math.max(1, Math.min(most, Math.floor(room / row)));

/**
 * What points, after a press by `type`. While something is open over the page
 * it stays as it was: a row that grew under a finger would not be the one it
 * came down on.
 */
export function handAfter(now: RowHand, type: string, open: boolean): RowHand {
	if (open) return now;
	return type === "touch" || type === "pen" ? type : "mouse";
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

/** Writes DataModel row height onto the page. */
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

/** Writes the height rows have now onto the page, and the person's text size, which their words keep. */
export function applyMenuRow(root: PageRoot, pref: number | null, screen: RowScreen): void {
	root.style.setProperty("--menu-row-set", `${shownMenuRow(pref, screen)}px`);
	// The tools of a room (rooms.css) are as tall where it is set, and as they come until then.
	root.style.setProperty("--tool-tile", pref === null ? "" : `${pref}px`);
	root.style.setProperty("--row-text-size", String(screen.text));
	root.dataset.menuRow = "set";
}
