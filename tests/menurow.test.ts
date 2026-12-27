/**
 * Row height (menuRow.ts): one CSS variable, `--menu-row`, that every row that
 * is pressed reads: by what points, the window and the text size until it is
 * set, 20 to 64, and never under 44 for a pen or a finger.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TOUCH_SCREEN } from "../src/app/insertObject.js";
import {
	applyMenuRow,
	handAfter,
	MENU_ROWS,
	MENU_TOUCH,
	menuRowDefault,
	menuRowOf,
	type RowHand,
	type RowScreen,
	rowsIn,
	shownMenuRow,
	TREE_ROWS,
	treeRowDefault,
	treeRowOf,
} from "../src/app/menuRow.js";
import { DEFAULTS } from "../src/app/preferences.js";

const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8").replace(
	/\r\n/g,
	"\n",
);

/** Every rule in the stylesheet whose selector names `.menu-item`, with its body. */
function menuItemRules(): { selector: string; body: string }[] {
	return [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
		.map((m) => ({ selector: m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: m[2] }))
		.filter((rule) => /\.menu-item\b/.test(rule.selector));
}

const screen = (hand: RowHand, width: number, height: number, text = 1): RowScreen => ({
	hand,
	width,
	height,
	text,
});

describe("DataModel row height", () => {
	it("has a step for each screen's own, and keeps only a step from storage", () => {
		expect(DEFAULTS.treeRow).toBeNull();
		expect(TREE_ROWS).toContain(treeRowDefault(true));
		expect(TREE_ROWS).toContain(treeRowDefault(false));
		expect(treeRowOf(40)).toBe(40);
		expect(treeRowOf(41)).toBeNull();
	});

	it("is one height for every row, the picked one's button within it", () => {
		expect(css).toMatch(/\.place-tree > \.tree-row \{[^}]*\theight: var\(--tree-row\)/);
		expect(css).toMatch(/\.place-more-button \{\s*width: 44px;\s*height: 100%/);
	});
});

describe("a row by itself", () => {
	it.each([
		["a laptop of 1280", screen("mouse", 1280, 640), 24],
		["a window of 1440", screen("mouse", 1440, 800), 28],
		["a small window", screen("mouse", 700, 900), 24],
		["a strip of a window", screen("mouse", 1280, 380), 20],
		["a monitor of 1920", screen("mouse", 1920, 1040), 32],
		["a monitor of 2560", screen("mouse", 2560, 1320), 40],
		["a monitor of 3840", screen("mouse", 3840, 2000), 40],
		["a pen on a laptop", screen("pen", 1440, 800), 44],
		["a pen display", screen("pen", 2560, 1320), 48],
		["a phone", screen("touch", 390, 760), 48],
		["a phone on its side", screen("touch", 844, 340), 44],
		["an iPad upright", screen("touch", 820, 1106), 52],
		["an iPad on its side", screen("touch", 1180, 746), 52],
		["a large iPad", screen("touch", 1024, 1292), 56],
	])("on %s", (_, on, row) => expect(menuRowDefault(on)).toBe(row));

	it("is a step of the slider, 20 to 64, whatever the window and the text", () => {
		expect(MENU_ROWS[0]).toBe(20);
		expect(MENU_ROWS[MENU_ROWS.length - 1]).toBe(64);
		for (const hand of ["mouse", "pen", "touch"] as const)
			for (const width of [320, 700, 1024, 1920, 5120])
				for (const height of [280, 500, 900, 1400, 2800])
					for (const text of [0.75, 1, 1.15, 1.5, 2, 3]) {
						const row = menuRowDefault(screen(hand, width, height, text));
						expect(MENU_ROWS).toContain(row);
						if (hand !== "mouse") expect(row).toBeGreaterThanOrEqual(44);
					}
	});

	it("grows with larger text, and does not shrink with smaller", () => {
		expect(menuRowDefault(screen("mouse", 1440, 800, 1.5))).toBe(44);
		expect(menuRowDefault(screen("touch", 390, 760, 1.35))).toBe(64);
		expect(menuRowDefault(screen("mouse", 1440, 800, 0.75))).toBe(28);
	});

	it("knows a touch screen as the rest of the editor does", () => {
		expect(MENU_TOUCH).toBe(TOUCH_SCREEN);
	});
});

describe("the setting", () => {
	it("is a step, or by itself for anything else", () => {
		expect(DEFAULTS.menuRow).toBeNull();
		expect(menuRowOf(48)).toBe(48);
		expect(menuRowOf(20)).toBe(20);
		expect(menuRowOf(30)).toBeNull();
		expect(menuRowOf("44")).toBeNull();
		expect(menuRowOf(undefined)).toBeNull();
	});

	it("is what a mouse has, and at least 44 with a pen or a finger", () => {
		expect(shownMenuRow(20, screen("mouse", 1440, 800))).toBe(20);
		// A pen has what was set, as a mouse has; by itself it starts at 44.
		expect(shownMenuRow(20, screen("pen", 1440, 800))).toBe(20);
		expect(shownMenuRow(null, screen("pen", 1440, 800))).toBe(44);
		expect(shownMenuRow(24, screen("touch", 390, 760))).toBe(44);
		expect(shownMenuRow(64, screen("touch", 390, 760))).toBe(64);
		expect(shownMenuRow(null, screen("touch", 390, 760))).toBe(48);
	});
});

describe("what points", () => {
	it("is what pressed last, but not while a menu is open", () => {
		expect(handAfter("mouse", "pen", false)).toBe("pen");
		expect(handAfter("pen", "touch", false)).toBe("touch");
		expect(handAfter("touch", "mouse", false)).toBe("mouse");
		expect(handAfter("mouse", "", false)).toBe("mouse");
		expect(handAfter("mouse", "touch", true)).toBe("mouse");
	});
});

describe("how many rows there is room for", () => {
	it("is what fits, at least one", () => {
		expect(rowsIn(300, 44, 7)).toBe(6);
		expect(rowsIn(3000, 44, 7)).toBe(7);
		expect(rowsIn(10, 44, 7)).toBe(1);
	});
});

describe("applying it", () => {
	const page = () => {
		const style = new Map<string, string>();
		const root = {
			style: { setProperty: (name: string, value: string) => style.set(name, value) },
			dataset: {} as Record<string, string | undefined>,
		};
		return { style, root };
	};

	it("writes the height and the text size onto the page", () => {
		const { style, root } = page();
		applyMenuRow(root, 36, screen("mouse", 1440, 800));
		expect(style.get("--menu-row-set")).toBe("36px");
		expect(root.dataset.menuRow).toBe("set");
		applyMenuRow(root, null, screen("mouse", 1440, 800, 1.25));
		expect(style.get("--menu-row-set")).toBe("36px");
		expect(style.get("--row-text-size")).toBe("1.25");
		expect(css).toMatch(
			/:root\[data-menu-row="set"\] \{\n\t--menu-row: var\(--menu-row-set\);\n\}/,
		);
	});

	it("leaves a page without it 28, and 44 on a touch screen", () => {
		expect(css).toMatch(/:root \{\n\t--menu-row: 28px;/);
		expect(css).toContain(`@media ${MENU_TOUCH} {\n\t:root {\n\t\t--menu-row: 44px;\n\t}\n}`);
	});

	it("has room for its words in every row", () => {
		// The words' size in a row, as the stylesheet works it out, and a line of it.
		expect(css).toContain("calc(12px + (var(--menu-row) - 20px) * 0.125)");
		for (const row of MENU_ROWS) expect((12 + (row - 20) * 0.125) * 1.45 + 2).toBeLessThan(row);
	});

	it("is read by every menu's rows, and no menu sets a height of its own", () => {
		const rules = menuItemRules();
		const base = rules.find((r) => r.selector === ".menu-item");
		expect(base?.body).toContain("min-height: var(--menu-row);");
		expect(base?.body).toContain("align-items: center;");
		for (const rule of rules.filter((r) => r !== base)) {
			expect(rule.body, rule.selector).not.toMatch(/(^|[^-])height:/);
			expect(rule.body, rule.selector).not.toMatch(/padding(-block)?:\s*\d+px \d+px/);
		}
	});

	it("gives the 3D view's menu opened by a finger at least 44", () => {
		expect(css).toMatch(
			/\.vp-context-menu--touch \{\n\t--menu-row: max\(44px, var\(--menu-row-set, 44px\)\);\n\}/,
		);
	});
});
