/**
 * Menu row height (menuRow.ts): one CSS variable, `--menu-row`, that every
 * menu drawn by `Menu.tsx` reads, set from Settings › Workspace on a stepped
 * slider. 44 on a touch screen and 28 with a mouse until it is set.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TOUCH_SCREEN } from "../src/app/insertObject.js";
import {
	applyMenuRow,
	MENU_ROW_MOUSE,
	MENU_ROW_TOUCH,
	MENU_ROWS,
	MENU_TOUCH,
	menuRowChosen,
	menuRowDefault,
	menuRowOf,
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

describe("the setting", () => {
	it("is 44 on a touch screen and 28 with a mouse until it is set", () => {
		expect(DEFAULTS.menuRow).toBeNull();
		expect(menuRowDefault(true)).toBe(MENU_ROW_TOUCH);
		expect(menuRowDefault(false)).toBe(MENU_ROW_MOUSE);
		expect([MENU_ROW_TOUCH, MENU_ROW_MOUSE]).toEqual([44, 28]);
		expect(shownMenuRow(null, true)).toBe(44);
		expect(shownMenuRow(null, false)).toBe(28);
		expect(shownMenuRow(36, true)).toBe(36);
	});

	it("knows a touch screen as the rest of the editor does", () => {
		expect(MENU_TOUCH).toBe(TOUCH_SCREEN);
	});

	it("steps from the mouse's rows to 56, by 4, through 44", () => {
		expect(MENU_ROWS).toEqual([28, 32, 36, 40, 44, 48, 52, 56]);
		expect(MENU_ROWS).toContain(MENU_ROW_TOUCH);
		expect(MENU_ROWS[0]).toBe(MENU_ROW_MOUSE);
	});

	it("keeps only a step from storage, and the screen's own for anything else", () => {
		expect(menuRowOf(48)).toBe(48);
		expect(menuRowOf(30)).toBeNull();
		expect(menuRowOf("44")).toBeNull();
		expect(menuRowOf(undefined)).toBeNull();
	});

	it("stores the screen's own as unset, so it is not marked as changed", () => {
		expect(menuRowChosen(44, true)).toBeNull();
		expect(menuRowChosen(44, false)).toBe(44);
		expect(menuRowChosen(28, false)).toBeNull();
		expect(menuRowChosen(28, true)).toBe(28);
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

	it("writes the height onto the page, which the stylesheet takes over its own", () => {
		const { style, root } = page();
		applyMenuRow(root, 36);
		expect(style.get("--menu-row-set")).toBe("36px");
		expect(root.dataset.menuRow).toBe("set");
		applyMenuRow(root, null);
		expect(root.dataset.menuRow).toBe("auto");
		expect(css).toMatch(
			/:root\[data-menu-row="set"\] \{\n\t--menu-row: var\(--menu-row-set\);\n\}/,
		);
	});

	it("leaves the screen's own to the stylesheet: 28, and 44 on a touch screen", () => {
		expect(css).toMatch(/:root \{\n\t--menu-row: 28px;\n\}/);
		expect(css).toContain(`@media ${MENU_TOUCH} {\n\t:root {\n\t\t--menu-row: 44px;\n\t}\n}`);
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

	it("gives the 3D view's menu opened by a finger 44, until it is set", () => {
		expect(css).toMatch(/\.vp-context-menu--touch \{\n\t--menu-row: 44px;\n\}/);
		expect(css).toMatch(
			/:root\[data-menu-row="set"\] \.vp-context-menu--touch \{\n\t--menu-row: var\(--menu-row-set\);\n\}/,
		);
	});
});
