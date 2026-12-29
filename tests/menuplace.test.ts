/**
 * Where a context menu goes, so that all of it is on screen.
 *
 * The project tree's menu opened at the pointer and ran off the bottom of the
 * window from the last rows of Output, taking Delete with it.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { LAYER } from "../src/app/layers.js";
import { besideRow, fitOnScreen, hangFrom, menuLayer, seenHeight } from "../src/app/menuPlace.js";

const view = { width: 1728, height: 1117 };
const menu = { width: 174, height: 120 };

describe("a menu beside its button", () => {
	const button = { left: 10, right: 100, top: 400, bottom: 430 };
	it("leaves the button in sight, on whichever side there is room", () => {
		expect(hangFrom(button, menu, view, { side: "beside" })).toEqual({ x: 108, y: 395 });
		const right = { ...button, left: 1600, right: 1700 };
		expect(hangFrom(right, menu, view, { side: "beside" }).x).toBe(1592 - menu.width);
	});
	it("hangs under it where there is room at neither", () => {
		const narrow = { width: 200, height: 800 };
		expect(hangFrom(button, menu, narrow, { side: "beside" })).toEqual({ x: 10, y: 434 });
	});
});

describe("a menu opened at the pointer", () => {
	it("opens at the pointer when it fits", () => {
		expect(fitOnScreen({ x: 140, y: 595 }, menu, view)).toEqual({ x: 140, y: 595 });
	});

	it("opens above the pointer when it would run off the bottom", () => {
		expect(fitOnScreen({ x: 140, y: 1050 }, menu, view)).toEqual({ x: 140, y: 930 });
	});

	it("opens to the left of the pointer when it would run off the right", () => {
		expect(fitOnScreen({ x: 1650, y: 200 }, menu, view)).toEqual({ x: 1476, y: 200 });
	});

	it("flips on both axes in the bottom-right corner", () => {
		expect(fitOnScreen({ x: 1700, y: 1100 }, menu, view)).toEqual({ x: 1526, y: 980 });
	});

	it("keeps a margin from the edge rather than touching it", () => {
		// 595 + 120 is 715: inside a window 720 high, but not by eight pixels.
		expect(fitOnScreen({ x: 140, y: 595 }, menu, { width: 1000, height: 720 })).toEqual({
			x: 140,
			y: 475,
		});
	});

	it("fits a menu taller than either side of the pointer against the bottom", () => {
		const tall = { width: 174, height: 500 };
		expect(fitOnScreen({ x: 140, y: 300 }, tall, { width: 1000, height: 600 })).toEqual({
			x: 140,
			y: 92,
		});
	});

	it("keeps the top on screen when the menu is taller than the window", () => {
		const tall = { width: 174, height: 900 };
		expect(fitOnScreen({ x: 140, y: 300 }, tall, { width: 1000, height: 600 }).y).toBe(8);
	});
});

describe("a menu hanging from its button", () => {
	// The More button at the right-hand end of the top row.
	const button = { left: 1680, top: 12, right: 1716, bottom: 44 };

	it("hangs below, lined up with the button's start", () => {
		const left = { left: 100, top: 12, right: 136, bottom: 44 };
		expect(hangFrom(left, menu, view)).toEqual({ x: 100, y: 48 });
	});

	it("lines up with the button's end when asked", () => {
		expect(hangFrom(button, menu, view, { align: "end" })).toEqual({ x: 1542, y: 48 });
	});

	it("slides along to stay inside the window", () => {
		expect(hangFrom(button, menu, view).x).toBe(1728 - 8 - 174);
	});

	it("goes above when there is no room below", () => {
		const foot = { left: 100, top: 1060, right: 160, bottom: 1092 };
		expect(hangFrom(foot, menu, view)).toEqual({ x: 100, y: 936 });
	});

	it("opens above when asked, and below when there is no room above", () => {
		const foot = { left: 100, top: 1060, right: 160, bottom: 1092 };
		expect(hangFrom(foot, menu, view, { side: "above" })).toEqual({ x: 100, y: 936 });
		const top = { left: 100, top: 12, right: 160, bottom: 44 };
		expect(hangFrom(top, menu, view, { side: "above" })).toEqual({ x: 100, y: 48 });
	});
});

describe("the room for a menu while the on-screen keyboard is up", () => {
	it("ends at the keyboard, wherever iOS has scrolled what can be seen", () => {
		expect(seenHeight(1194, { height: 815, offsetTop: 0 })).toBe(815);
		expect(seenHeight(1194, { height: 700, offsetTop: 100 })).toBe(800);
	});

	it("is the whole window with no keyboard, or no way to tell", () => {
		expect(seenHeight(1194, { height: 1194, offsetTop: 0 })).toBe(1194);
		expect(seenHeight(1194, null)).toBe(1194);
	});

	it("moves a menu opened low in the window above it", () => {
		const at = fitOnScreen(
			{ x: 255, y: 749 },
			{ width: 360, height: 420 },
			{ width: 834, height: seenHeight(1194, { height: 815, offsetTop: 0 }) },
		);
		expect(at.y + 420).toBeLessThanOrEqual(815);
		// Opened from a point the keyboard then covers.
		const under = fitOnScreen(
			{ x: 255, y: 864 },
			{ width: 360, height: 420 },
			{ width: 834, height: 854 },
		);
		expect(under.y + 420).toBe(846);
	});
});

describe("a submenu beside its row", () => {
	const size = { width: 200, height: 124 };
	const open = { left: 100, right: 300 };

	it("opens on the right, its first entry level with the row", () => {
		expect(besideRow({ top: 400 }, open, size, view)).toEqual({ x: 300, y: 395 });
	});

	it("opens on the left where the right has no room", () => {
		expect(besideRow({ top: 400 }, { left: 1500, right: 1700 }, size, view)).toEqual({
			x: 1300,
			y: 395,
		});
	});

	it("moves up to stay above the window's foot, and never past its top", () => {
		expect(besideRow({ top: 1090 }, open, size, view)?.y).toBe(1117 - 8 - 124);
		expect(besideRow({ top: 2 }, open, size, view)?.y).toBe(8);
	});

	it("has no place with room on neither side, as on a phone", () => {
		expect(
			besideRow({ top: 400 }, { left: 90, right: 290 }, size, { width: 390, height: 844 }),
		).toBeNull();
	});
});

/** A menu is drawn beside its button's window on the page, and not in it: only its layer puts it over that. */
describe("the layer of a menu", () => {
	/** A button in these, from the outermost in: each its position and z-index. */
	const within = (...of: [string, string][]) => {
		let at: { style: object; parentElement: unknown } | null = null;
		for (const [position, zIndex] of [...of, ["static", "auto"]])
			at = { style: { position, zIndex }, parentElement: at };
		return menuLayer(at as unknown as Element, ((el: { style: object }) => el.style) as never);
	};

	it("is the menus' own over the editor, the projects panel and at a point", () => {
		expect(menuLayer(null)).toBe(LAYER.menu);
		expect(within()).toBe(LAYER.menu);
		expect(within(["fixed", "68"], ["absolute", "1"])).toBe(LAYER.menu);
		// High only within its own part of the editor.
		expect(within(["relative", "0"], ["absolute", "1000"])).toBe(LAYER.menu);
	});

	it("is over Settings and every dialog, for a button in one", () => {
		const sources = ["SettingsPanel", "Dialog", "AddPackageDialog", "ValuePicker", "LegalNotice"];
		for (const name of sources) {
			const source = readFileSync(new URL(`../src/app/${name}.tsx`, import.meta.url), "utf8");
			const above = Number(/style=\{\{ zIndex: LAYER\.menu \+ (\d) \}\}/.exec(source)?.[1]);
			const layer = LAYER.menu + above;
			expect(within(["fixed", String(layer)], ["relative", "2"]), name).toBeGreaterThan(layer);
		}
	});

	it("is over the menu, for a submenu of one in Settings", () => {
		expect(within(["fixed", String(LAYER.menu + 2)])).toBe(LAYER.menu + 3);
	});
});
