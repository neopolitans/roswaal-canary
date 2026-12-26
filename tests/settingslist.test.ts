/**
 * Settings as a list (`settingsList.ts`): the panel's pages are drawn from it,
 * and Find an Action finds a setting by its title or a person's own words,
 * after the actions, and opens Settings at it.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/app/preferences.js";
import { LISTED, settingsIn } from "../src/app/settingsList.js";
import { type Control, ListedGroups } from "../src/app/settingsParts.jsx";
import { EXTENSIONS, PLACE_EDITOR } from "../src/extensions/index.js";

const source = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

const everything = {
	hasProject: true,
	prefs: { ...DEFAULTS, nextLayout: true },
	touch: true,
	on: () => true,
};
const ALL = settingsIn("editor", everything);

describe("the list of settings", () => {
	it("has each once, with a title, a line and words to find it by", () => {
		expect(ALL.length).toBeGreaterThan(45);
		expect(new Set(ALL.map(({ tab, id }) => `${tab} ${id}`)).size).toBe(ALL.length);
		for (const one of ALL) {
			expect(one.title, one.id).not.toBe("");
			expect(one.help, one.id).toMatch(/\.$/);
			expect(one.words?.length ?? 0, one.id).toBeGreaterThan(0);
		}
		// Two of one name in the search would be told apart by nothing.
		const names = ALL.map(({ asked, title }) => asked ?? title);
		expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
	});

	it("has all that an extension declares", () => {
		const ids = new Set(ALL.map(({ id }) => id));
		const groups = [
			...PLACE_EDITOR.pages.flatMap((page) => page.groups ?? []),
			...(PLACE_EDITOR.placeEditing ?? []),
		];
		for (const { settings } of groups)
			for (const { key } of settings) expect(ids.has(key), key).toBe(true);
		for (const id of ["drawingHand", "drawingTools", "touchControls"])
			expect(ids.has(id), id).toBe(true);
	});

	it("leaves out what a window has not", () => {
		const none = settingsIn("editor", { ...everything, on: () => false });
		expect(none.some(({ id }) => id === "quality" || id === "gizmoSize")).toBe(false);
		const legacy = settingsIn("editor", {
			...everything,
			prefs: { ...DEFAULTS, nextLayout: false },
		});
		expect(legacy.some(({ id }) => id === "drawingHand")).toBe(false);
		const mouse = settingsIn("editor", { ...everything, touch: false }).map(({ id }) => id);
		expect(mouse).toContain("drawingHand");
		expect(mouse).not.toContain("touchControls");
		expect(settingsIn("docs", everything).some(({ tab }) => tab === "canvas")).toBe(false);
		const designer = settingsIn("designer", everything).map(({ tab }) => tab);
		expect(designer).toContain("canvas");
		expect(designer.some((tab) => tab.startsWith("ext:"))).toBe(false);
	});

	it("draws the pages it has: a row for each, marked by its id, and no other", () => {
		const panel = source("app/SettingsPanel.tsx");
		for (const page of LISTED) {
			const controls: Record<string, Control> = {};
			for (const group of page.groups)
				for (const id of Object.keys(group.settings)) controls[id] = { control: `for ${id}` };
			const html = renderToStaticMarkup(createElement(ListedGroups, { page, controls }));
			expect([...html.matchAll(/data-setting="(\w+)"/g)].map((m) => m[1])).toEqual(
				Object.keys(controls),
			);
			const name = page.id.toUpperCase();
			const at = panel.indexOf(`<Page id={${name}.id}`);
			expect(at, page.id).toBeGreaterThan(0);
			const drawn = panel.slice(at, panel.indexOf("</Page>", at));
			expect(drawn).toContain(`page={${name}}`);
			expect(drawn).not.toContain("<Row");
		}
	});

	it("is what an extension's own rows are drawn from", () => {
		for (const { placeEditingOwn } of EXTENSIONS)
			for (const { title } of Object.values(placeEditingOwn ?? {}))
				for (const file of ["DrawingTools.tsx", "TouchControls.tsx"])
					expect(source(`extensions/placeEditor/settings/${file}`)).not.toContain(`"${title}"`);
	});
});
