/**
 * Settings, since 0.156.0: its pages listed under where they are kept, and a
 * search across all of them.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { declaredSettings, readExtension } from "../src/app/extensionSettings.js";
import {
	EDITING,
	type ListedPage,
	openingPage,
	settingsPages,
	WORKSPACE,
} from "../src/app/settingsList.js";
import { matches } from "../src/app/settingsParts.jsx";
import { PLACE_EDITOR } from "../src/extensions/index.js";

const titles = (pages: { title: string }[]) => pages.map((page) => page.title);

describe("the pages Settings offers", () => {
	it("in the editor, every page of its own, the project's first; extensions list theirs", () => {
		expect(titles(settingsPages("editor", true))).toEqual([
			"Compiling",
			"Node packs",
			// Roswaal's own, first of the browser's, for whatever fetches from Roblox.
			"Roblox account",
			"Keys",
			"Canvas",
			"Nodes",
			"Workspace",
			// Editing a place, from 1.1.0-rc.25: Workspace's DataModel switches and Graphics' Selection.
			"Editing places",
			"Themes",
			"Docs",
			"Experimental",
			"How Roswaal is made",
			"Licences",
		]);
	});

	it("leaves the project's pages out where there is no project", () => {
		expect(titles(settingsPages("editor", false))).not.toContain("Compiling");
		expect(titles(settingsPages("designer", true))).toEqual([
			"Keys",
			"Canvas",
			"Nodes",
			"Workspace",
			"Themes",
			"Docs",
			"Experimental",
			"How Roswaal is made",
			"Licences",
		]);
	});

	/** The rest belongs to the editor, and the docs' sheet says so. */
	it("in the docs, only what changes how they read", () => {
		expect(titles(settingsPages("docs", true))).toEqual([
			"Themes",
			"Docs",
			"How Roswaal is made",
			"Licences",
		]);
	});
});

describe("the page Settings opens on", () => {
	it("is the one last open, or the first where none was", () => {
		expect(openingPage("editor", true, undefined, null)).toBe("compiling");
		expect(openingPage("editor", true, undefined, "themes")).toBe("themes");
		expect(openingPage("editor", true, undefined, "ext:placeEditor:scene")).toBe(
			"ext:placeEditor:scene",
		);
	});

	it("is the one a link asks for, whatever was last open", () => {
		expect(openingPage("editor", true, "workspace", "themes")).toBe("workspace");
		expect(openingPage("docs", false, "docs", "themes")).toBe("docs");
	});

	it("passes over a page this window does not offer", () => {
		expect(openingPage("designer", false, undefined, "compiling")).toBe("canvas");
		expect(openingPage("designer", false, undefined, "ext:placeEditor:scene")).toBe("canvas");
		expect(openingPage("editor", true, undefined, "ext:placeEditor:gone")).toBe("compiling");
		expect(openingPage("editor", true, "gone", "nodes")).toBe("nodes");
	});
});

describe("the New Layout's setting", () => {
	const source = readFileSync(
		new URL("../src/app/SettingsPanel.tsx", import.meta.url),
		"utf8",
	).replace(/\r\n/g, "\n");

	it("is on Workspace in every build, where the notice links to, and marks the choice", () => {
		const page = source.slice(source.indexOf("function WorkspaceSettings(")).split("\n}\n")[0];
		expect(page).toContain("page={WORKSPACE}");
		expect(Object.keys(WORKSPACE.groups[0].settings)).toEqual(["nextLayout"]);
		expect(page).toContain("onPrefs({ nextLayout, layoutChosen: true })");
		expect(source).not.toContain("IS_CANARY");
	});
});

describe("the Place Editor page", () => {
	const keys = (groups: readonly { settings: readonly { key: string }[] }[] = []) =>
		groups.flatMap((group) => group.settings.map((decl) => decl.key));
	const source = readFileSync(
		new URL("../src/app/SettingsPanel.tsx", import.meta.url),
		"utf8",
	).replace(/\r\n/g, "\n");
	const page = (name: string) =>
		source.slice(source.indexOf(`function ${name}(`)).split("\n}\n")[0];

	it("has the 3D view's selection and handles, no longer under Graphics", () => {
		expect(keys(PLACE_EDITOR.placeEditing)).toEqual([
			"outlineWidth",
			"outlineMode",
			"outlineThrough",
			"altClickSteps",
			"fitTerrain",
			"gizmoSize",
			"gizmoColours",
			"gizmoCustom",
			"gizmoEdges",
			"keepPivotEdit",
		]);
		const graphics = PLACE_EDITOR.pages.find((p) => p.id === "scene");
		for (const key of keys(PLACE_EDITOR.placeEditing))
			expect(keys(graphics?.groups)).not.toContain(key);
	});

	it("keeps what a user set, under the same keys", () => {
		const declared = declaredSettings(PLACE_EDITOR).map((decl) => decl.key);
		for (const key of keys(PLACE_EDITOR.placeEditing)) expect(declared).toContain(key);
		const stored = JSON.stringify({ on: true, values: { gizmoSize: "2.5", altClickSteps: true } });
		const state = readExtension(PLACE_EDITOR, {
			getItem: (key) => (key === "roswaal.ext.placeEditor" ? stored : null),
		});
		expect(state.values).toMatchObject({ gizmoSize: "2.5", altClickSteps: true });
	});

	it("has Enable Place Editing and DataModel's switches, which Workspace no longer has", () => {
		const idsOf = (of: ListedPage) => of.groups.flatMap(({ settings }) => Object.keys(settings));
		expect(page("PlaceEditorSettings")).toContain("page={EDITING}");
		for (const setting of ["modifyDataModel", "numberRepeatedNames", "fastExport"]) {
			expect(idsOf(EDITING)).toContain(setting);
			expect(idsOf(WORKSPACE)).not.toContain(setting);
		}
	});
});

describe("searching settings", () => {
	it("finds every word typed, anywhere in a setting's name or help, ignoring case", () => {
		expect(matches("grid", "Grid contrast", "How strongly the grid draws.")).toBe(true);
		expect(matches("GRID strong", "Grid contrast", "Light, and Strong when asked.")).toBe(true);
		expect(matches("grid wires", "Grid contrast", "How strongly the grid draws.")).toBe(false);
	});
});
