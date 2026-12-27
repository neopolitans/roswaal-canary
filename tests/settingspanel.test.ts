/**
 * Settings: the page it opens on, what it says of a setting found by where it
 * stood once, and what a browser has of the 3D view's settings read as it was.
 * Where each setting stands is settingssorting.test.ts's.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { declaredSettings, readExtension } from "../src/app/extensionSettings.js";
import {
	categoriesFor,
	matches,
	openingPage,
	pagesIn,
	type SettingsScope,
	wordsFor,
} from "../src/app/settingsList.js";
import { Group, Row, rowOf, Search } from "../src/app/settingsParts.jsx";
import { PLACE_EDITOR } from "../src/extensions/index.js";

const pages = (scope: SettingsScope, project = true) =>
	pagesIn(categoriesFor(scope, project, true));
const opens = (
	scope: SettingsScope,
	at: Parameters<typeof openingPage>[1],
	last: string | null,
	project = true,
) => openingPage(pages(scope, project), at, last).id;

describe("the page Settings opens on", () => {
	it("is the one last open, or General's first where none was", () => {
		expect(opens("editor", {}, null)).toBe("opening");
		expect(opens("editor", {}, "themes")).toBe("themes");
		expect(opens("editor", {}, "gizmos")).toBe("gizmos");
	});

	it("is the one a link asks for, whatever was last open", () => {
		expect(opens("editor", { mark: "nextLayout" }, "themes")).toBe("layout");
		expect(opens("editor", { tab: "keys" }, "themes")).toBe("keys");
		expect(opens("docs", { tab: "docs" }, "themes", false)).toBe("layout");
	});

	it("is that of what a setting comes under, where the window has not the setting", () => {
		const signedOut = pages("editor");
		expect(openingPage(signedOut, { mark: "downloadedAssets" }, null).id).toBe("account");
	});

	it("passes over a page this window does not have", () => {
		expect(opens("designer", {}, "compiling")).toBe("opening");
		expect(opens("designer", {}, "ext:placeEditor:scene")).toBe("opening");
		expect(opens("editor", {}, "ext:placeEditor:gone")).toBe("opening");
		expect(opens("editor", { tab: "gone" }, "motion")).toBe("motion");
		expect(opens("editor", {}, "compiling", false)).toBe("opening");
	});
});

const source = (file: string) =>
	readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("the New Layout's setting", () => {
	it("marks the choice, in every build, and is what the notice links to", () => {
		expect(source("settingsControls.tsx")).toContain("onPrefs({ nextLayout, layoutChosen: true })");
		expect(source("settingsControls.tsx")).not.toContain("IS_CANARY");
		expect(source("App.tsx")).toContain('setSettingsAt({ mark: "nextLayout" })');
	});
});

describe("the 3D view's settings", () => {
	it("are read as they were kept, under the same keys", () => {
		const declared = declaredSettings(PLACE_EDITOR).map((decl) => decl.key);
		expect(declared).toEqual(expect.arrayContaining(["gizmoSize", "altClickSteps", "quality"]));
		const stored = JSON.stringify({ on: true, values: { gizmoSize: "2.5", altClickSteps: true } });
		const state = readExtension(PLACE_EDITOR, {
			getItem: (key) => (key === "roswaal.ext.placeEditor" ? stored : null),
		});
		expect(state.values).toMatchObject({ gizmoSize: "2.5", altClickSteps: true });
	});

	it("keep places out of 3D for whoever had the editor for them off", () => {
		const kept = (key: string, value: unknown) =>
			readExtension(PLACE_EDITOR, {
				getItem: (one) => (one === key ? JSON.stringify(value) : null),
			}).on;
		expect(kept("roswaal.ext.placeEditor", { on: false, values: {} })).toBe(false);
		expect(kept("roswaal.ext.placeViewer", { on: false, values: {} })).toBe(false);
		expect(kept("roswaal.preferences", { placeViewer: false })).toBe(false);
		expect(kept("roswaal.other", {})).toBe(true);
	});
});

describe("searching settings", () => {
	it("finds every word typed, anywhere in a setting's name or help, ignoring case", () => {
		expect(matches("grid", "Grid contrast", "How strongly the grid draws.")).toBe(true);
		expect(matches("GRID strong", "Grid contrast", "Light, and Strong when asked.")).toBe(true);
		expect(matches("grid wires", "Grid contrast", "How strongly the grid draws.")).toBe(false);
	});

	const found = (query: string, id: string, group = "Any") =>
		renderToStaticMarkup(
			createElement(
				Search.Provider,
				{ value: { query, page: false } },
				createElement(
					Group,
					{ title: group, children: null },
					createElement(Row, rowOf(id, wordsFor(id))),
				),
			),
		);

	it("finds one by where it stood, and says so", () => {
		expect(found("workspace", "showLastProject")).toContain("Was in Workspace › Starting");
		expect(found("workspace last project", "showLastProject")).toContain("Was in");
		// By its own words there is nothing to be told.
		expect(found("last project", "showLastProject")).not.toContain("Was in");
		expect(found("workspace", "quality")).not.toContain("Quality");
	});

	it("shows all of a group found by its heading", () => {
		expect(found("size of rows", "treeRow", "Size of Rows")).toContain("DataModel");
		expect(found("size of rows", "treeRow", "Layout")).not.toContain("<strong>");
	});
});
