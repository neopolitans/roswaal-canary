/**
 * Settings as a list (`settingsList.ts`): the panel's pages are drawn from it,
 * and Find an Action finds a setting by its title or a person's own words,
 * after the actions, and opens Settings at it.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findAll, findSettings } from "../src/app/actions/find.js";
import { ACTIONS } from "../src/app/actions/list.js";
import type { Offer } from "../src/app/actions/offers.js";
import { windowOffers } from "../src/app/actions/windowOffers.js";
import { DEFAULTS } from "../src/app/preferences.js";
import * as list from "../src/app/settingsList.js";
import { LISTED, type SettingsAt, settingsIn } from "../src/app/settingsList.js";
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
const found = (text: string) => findSettings(ALL, text).map(({ setting }) => setting.id);

describe("the list of settings", () => {
	it("has each once, with a title, a line and words to find it by", () => {
		expect(ALL.length).toBeGreaterThan(45);
		expect(new Set(ALL.map(({ tab, id }) => `${tab} ${id}`)).size).toBe(ALL.length);
		for (const one of ALL) {
			expect(one.title, one.id).not.toBe("");
			expect(one.help, one.id).toMatch(/\.$/);
			// A page has its name alone.
			if (one.id) expect(one.words?.length ?? 0, one.id).toBeGreaterThan(0);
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
		// But its switch, so it can be had back.
		expect(none.some(({ id }) => id === "placeEditor")).toBe(true);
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
			const name = Object.entries(list).find(([, one]) => one === page)![0];
			if (page.groups.length === 0) {
				// Drawn by a file of its own.
				const file = source(`app/${page.id === "keys" ? "KeysPage" : "RobloxAccountPage"}.tsx`);
				expect(file).not.toMatch(/<Row\s+label=/);
				for (const id of Object.keys(page.drawn ?? {})) expect(file).toContain(`"${id}"`);
				continue;
			}
			const at = panel.indexOf(`<Page id={${name}.id}`);
			expect(at, page.id).toBeGreaterThan(0);
			const drawn = panel.slice(at, panel.indexOf("</Page>", at));
			// Themes' two rows are a part of the page by themselves.
			expect(panel).toContain(`page={${name}}`);
			for (const id of Object.keys(page.drawn ?? {}))
				expect(drawn).toContain(`data-setting="${id}"`);
			expect(drawn).not.toContain("<Row");
		}
	});

	it("is what an extension's own rows are drawn from", () => {
		const drawn = ["DrawingTools", "TouchControls", "BenchmarkSection", "ShaderSection"]
			.concat("DownloadedAssets", "MemorySection")
			.map((file) => source(`extensions/placeEditor/settings/${file}.tsx`))
			.join("\n");
		expect(drawn).not.toMatch(/<Row\s+label="/);
		for (const { placeEditingOwn, pages } of EXTENSIONS)
			for (const id of [placeEditingOwn, ...pages.map(({ own }) => own)].flatMap((own) =>
				Object.keys(own ?? {}),
			))
				expect(drawn, id).toMatch(new RegExp(`["(]${id}"`));
	});
});

describe("a setting in the search", () => {
	it.each([
		["drawing hand", "drawingHand"],
		["left handed", "drawingHand"],
		["wire shape", "wireStyle"],
		["trackpad", "wheel"],
		["fps", "frameRate"],
		["class icons", "nodeClassIcons"],
		["gizmo size", "gizmoSize"],
		["render scale", "renderScale"],
		["grid contrast", "gridContrast"],
		["quality 5", "quality"],
		["dark theme", "theme"],
		["row height 40", "menuRow"],
		["autosave", "autosaveMs"],
		["stylua", "format"],
		["spaces", "indentStyle"],
		["azerty", "keysLayout"],
		["sign in", "robloxAccount"],
		["screenshot", "capture"],
		["roswaal benchmark", "benchmarkRun"],
		["camelCase", "constants"],
	])("“%s” is %s", (text, id) => {
		expect(found(text)[0]).toBe(id);
	});

	it("is not one for words that fit none", () => {
		expect(found("zzzz")).toEqual([]);
		expect(found("")).toEqual([]);
	});

	const offers = new Map<string, Offer>(ACTIONS.map(({ id }) => [id, { run: () => undefined }]));
	it("comes after the actions, and has room even where they are many", () => {
		const rows = findAll(ACTIONS, offers, ALL, "grid", 4);
		expect(rows.actions.length + rows.settings.length).toBeLessThanOrEqual(4);
		expect(rows.actions.length).toBeGreaterThan(0);
		expect(rows.settings.map(({ id }) => id)).toContain("gridPattern");
	});

	it("does not stand beside an action that was plainly meant", () => {
		const rows = findAll(ACTIONS, offers, ALL, "undo", 7);
		expect(rows.actions[0].name).toBe("Undo");
		expect(rows.settings).toEqual([]);
	});

	it("is alone where it is plainly what was meant", () => {
		const rows = findAll(ACTIONS, offers, ALL, "wire shape", 7);
		expect(rows.actions).toEqual([]);
		expect(rows.settings[0].id).toBe("wireStyle");
	});

	it("is not shown for a word it only touches in passing, and nor is an action", () => {
		// "row" is in "throw" and "arrow": a wrong answer by itself is taken for the answer.
		const none = { actions: [], settings: [] };
		for (const text of [
			"zoom speed",
			"camera speed",
			"nested folders",
			"mirror",
			"language",
			"zzzz",
		])
			expect(findAll(ACTIONS, offers, ALL, text, 7), text).toEqual(none);
		expect(findAll(ACTIONS, offers, [], "row height", 7).actions).toEqual([]);
	});

	// What a person really types, and what comes first.
	it.each([
		["row height", "Row height"],
		["dark theme", "Theme"],
		["font size", "Row height"],
		["autosave", "Save graphs"],
		["bigger buttons", "Row height"],
		["colour blind", "Gizmo colours"],
		["snap", "Move Snap"],
		["grid size", "Move Snap"],
		["undo", "Undo"],
		["night mode", "Theme"],
		["quality", "Rendering"],
		["fps", "Stats Overlay"],
		["keyboard", "Keys"],
		["reset", "Keep, share or reset your keys"],
		["sign in", "Roblox account"],
		["change the theme", "Theme"],
	])("“%s” is %s first of all", (text, name) => {
		const { actions, settings } = findAll(ACTIONS, offers, ALL, text, 7);
		expect(actions[0]?.name ?? settings[0].asked ?? settings[0].title).toBe(name);
	});

	it("is found from the first letters of its name on", () => {
		for (const one of ALL.filter(({ id }) => id)) {
			const words = (one.asked ?? one.title).split(" ");
			const typed = (words.find((word) => word.length > 4) ?? words[0]).slice(0, 5);
			const all = findSettings(ALL, typed).map(({ setting }) => setting.id);
			expect(all, typed).toContain(one.id);
		}
	});

	it("may be a whole page", () => {
		expect(findSettings(ALL, "licences")[0].setting).toMatchObject({ id: "", tab: "licences" });
		expect(findSettings(ALL, "graphics")[0].setting.tab).toBe("ext:placeEditor:scene");
	});

	it("opens Settings at its page, marked", () => {
		const opened: (SettingsAt | undefined)[] = [];
		const settings = windowOffers("editor", {
			onSettings: (at) => opened.push(at),
			settings: () => ALL,
			onKeys: () => undefined,
			onProjects: () => undefined,
			onNewProject: () => undefined,
		})["any.settings"]!;
		expect(settings.among?.()).toBe(ALL);
		settings.run({ setting: ALL.find(({ id }) => id === "wireStyle") });
		settings.run({ setting: ALL.find(({ id }) => id === "quality") });
		settings.run({ text: "zoom" });
		settings.run({});
		expect(opened).toEqual([
			{ tab: "canvas", mark: "wireStyle" },
			{ tab: "ext:placeEditor:scene", mark: "quality" },
			{ look: "zoom" },
			undefined,
		]);
	});
});
