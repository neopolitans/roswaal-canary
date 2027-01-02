/**
 * Where each setting stands in Settings (`settingsSorting.ts`): in one place
 * and no other, as was agreed; found by every name it had before; and every
 * "Settings › Place Editor › Gizmos" in the docs, the app and its code leads
 * somewhere there is.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ICONS } from "../src/app/icons.jsx";
import { DEFAULTS } from "../src/app/preferences.js";
import {
	besideOf,
	categoriesFor,
	matches,
	openingPage,
	pagesIn,
	pageWith,
	says,
	settingIds,
	settingsIn,
	stoodAt,
	wordsFor,
} from "../src/app/settingsList.js";
import { CATEGORIES, PAGE_NOW, STOOD } from "../src/app/settingsSorting.js";

/** As agreed on the page the author tried and approved (27 Dec 2026), and the ring and the menu by themselves, where they looked for them (30 Dec): a category, its pages, their groups. */
const AGREED = `
General
 Opening and Saving
  When Roswaal Opens: showLastProject openProjectOn
  Saving: autosaveMs fastExport
 Roblox Account
  Sign In with Roblox: robloxAccount
  What It Downloaded: downloadedAssets
Appearance
 Themes
  : theme
 Motion
  Motion: lessMotion motionSpeed overshoot
 Layout and Size
  Layout: nextLayout room toolNames variablesFloat barPanelButtons
  Size of Rows: menuRow treeRow
  Classes: classIcons nodeClassIcons pickerClassIcons classGroups
  The Docs: docsFont docsPreviewScale
Controls
 Keys
  Show Keys: showKeys showKeysSide
  Every Key:
  Your Background: keysMatch
  Hands: keysHands keysOneAtATime
  Keyboard: keysLayout
  Your Keys: keysFile
 Tool Ring and Plaza
  Tool Ring: toolRing ringArrange ringMiddle
  Tool Plaza: handMenu menuIcons menuRows
  Sizes: sizeShown
 Mouse, Pen and Touch
  Mouse and Trackpad: wheel flipOrbitX flipOrbitY
  Colour Picker: colourWheel colourPencil
  On a Phone or a Tablet: touchControls actionLabels actionRow
Graph Editor
 Graph Editor
  Grid: gridPattern gridContrast
  Wires and Nodes: wireStyle underpassShown roundedNodes
  Names: wideNodes functionTabs
  New Nodes: logicParens castNames concatInterpolate
Place Editor
 Editing
  The Place: modifyDataModel numberRepeatedNames askBeforeDelete
  Selecting: altClickSteps outlineWidth outlineMode outlineThrough
  View: fitTerrain capture
  Other Devices: shareView shareTrust
 Gizmos
  Handles: gizmoSize axisBall keepPivotEdit
  Colours: gizmoColours gizmoCustom gizmoEdges
 Drawing
  Shape and Sketch: drawingHand besideRows
 Pencil Settings
  Your Pen: pencilTry pencilPressure pencilStart pencilLean pencilGrain pencilSteady pencilJoin
 Graphics
  Picture: quality renderScale frameRate antialiasing
  When It Is Slow: dynamicOptimization motionResolution upscale
  What Is Drawn: postEffects glassHides roswaalObjects sketchbookEffect previewGlobalWind
  Light and Shadow: lightGrid lampResolution ambientLighting skyReach skyResolution sunShadowResolution shadowMapSize skyMapPrecision
  Effects: reflectionUpdates bloomResolution particleResolution stillFrames
  Textures: textureResolution textureCompression
  Renderer and Shaders: renderer shadersAhead shadersNow depthPath showNegativeImpact
  Keep or Send These Settings: profileImport profileExport
  3D View: placeEditor
  : memoryUsage
 Benchmark
  Run: benchmarkRun benchmarkSmoothness benchmarkSwitch benchmarkPixels benchmarkWarm
  Results: benchmarkCompare
This Project
 Compiling
  Files: target sourceDir outDir flattenEmptyScripts
  When to Compile: compileMode
  Live Sync: liveSync liveSyncPauseMs liveSyncLarge
 Luau Style
  How It Is Written: format indentStyle indentWidth comments castsByHierarchy conditionalBindings
  Naming Conventions: constants services modules variables functions parameters loopVariables flowConstants
 Packages and Node Packs
  Wally Packages: packagesShared packagesServer packagesDev
  Node Packs: nodePaths
 Exporting
  The Export Menu Starts With: exportShape exportCompile exportScripts exportTrim exportSketches exportSketchNotes exportSketchEdge exportFormat
About
 About
`;

const pages = pagesIn(CATEGORIES);
const placed = pages.flatMap(({ groups }) => groups.flatMap(({ ids }) => [...ids]));

describe("Settings' categories", () => {
	it("are as agreed", () => {
		const said = CATEGORIES.flatMap(({ title, pages }) => [
			title,
			...pages.flatMap((page) => [
				` ${page.title}`,
				...page.groups.map(({ title, ids }) => `  ${title}: ${ids.join(" ")}`.trimEnd()),
			]),
		]);
		expect(said).toEqual(AGREED.trim().split("\n"));
		expect(CATEGORIES.length).toBeLessThanOrEqual(7);
	});

	it("have every setting there is, once", () => {
		expect(placed.filter((id, i) => placed.indexOf(id) !== i)).toEqual([]);
		expect([...placed].sort()).toEqual(settingIds().sort());
	});

	it("have ids of their own, an icon, and a line for a phone", () => {
		const ids = pages.map(({ id }) => id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const { icon, line, title } of CATEGORIES) {
			expect(Object.keys(ICONS)).toContain(icon);
			expect(line, title).not.toBe("");
		}
	});

	it("say whose a page's settings are: the project's are the project's alone", () => {
		for (const { kept, category, id } of pages)
			expect(kept === "project", id).toBe(category.id === "project");
	});
});

describe("a name from before", () => {
	it("is known for every setting that stood elsewhere", () => {
		const stood = Object.values(STOOD).flat();
		expect(stood.filter((id, i) => stood.indexOf(id) !== i)).toEqual([]);
		for (const id of stood) expect(placed, id).toContain(id);
		// Those that are new have stood nowhere else.
		for (const id of placed.filter(
			(one) => !/^(?:axisBall|exportSketch|pencil|share|ringArrange|menu(?:Icons|Rows)$)/.test(one),
		))
			expect(stoodAt(id), id).not.toBe("");
	});

	it.each([
		["Workspace", "showLastProject"],
		["Workspace › Starting", "openProjectOn"],
		["Canvas", "flipOrbitX"],
		["Nodes › Class icons", "nodeClassIcons"],
		["Editing places", "gizmoColours"],
		["Experimental", "capture"],
		["Extensions", "placeEditor"],
		["Themes", "colourWheel"],
		["Graphics", "downloadedAssets"],
	])("“%s” finds %s by where it stood", (text, id) => {
		expect(matches(text.replace(" › ", " "), stoodAt(id))).toBe(true);
	});

	it.each([
		["handle size", "gizmoSize"],
		["faster saving", "fastExport"],
		["builds for", "target"],
		["build", "compileMode"],
		["import a profile", "profileImport"],
		["export a profile", "profileExport"],
		["extension", "placeEditor"],
	])("“%s” still finds %s", (text, id) => {
		expect(says(wordsFor(id), text)).toBe(true);
	});

	it("opens the page that has the most of what its page had", () => {
		const old = [
			"compiling packs roblox keys canvas nodes workspace placeEditor themes docs experimental made licences",
			"ext:placeEditor ext:placeEditor:scene ext:placeEditor:benchmark",
		].flatMap((ids) => ids.split(" "));
		for (const tab of old) {
			const now = openingPage(pages, { tab }, null).id;
			expect(now, tab).toBe(PAGE_NOW[tab] ?? tab);
			// As the page last open, which a browser may still remember.
			expect(openingPage(pages, {}, tab).id, tab).toBe(now);
		}
	});

	it("is no hindrance to a link: a setting's page is looked up, whatever page is named with it", () => {
		for (const id of placed)
			expect(openingPage(pages, { tab: "workspace", mark: id }, "keys").id, id).toBe(
				pageWith(pages, id)?.id,
			);
	});
});

describe("a setting that is not always there", () => {
	const now = { hasProject: true, prefs: DEFAULTS, touch: false, roblox: false, keyboard: true };
	it("is not offered where it is not", () => {
		const ids = settingsIn("editor", now).map(({ id }) => id);
		expect(ids).not.toContain("touchControls");
		expect(ids).not.toContain("downloadedAssets");
		expect(settingsIn("editor", { ...now, roblox: true, touch: true }).map(({ id }) => id)).toEqual(
			expect.arrayContaining(["touchControls", "downloadedAssets"]),
		);
	});

	it("comes under one that is", () => {
		for (const id of placed) {
			const beside = besideOf(id);
			if (beside) expect(placed, id).toContain(beside);
		}
	});
});

// -- every path to a setting that is written down -----------------------------------------------

const ROOT = path.resolve(import.meta.dirname, "..");
const files = (dir: string): string[] =>
	readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
		const at = `${dir}/${entry.name}`;
		// The notes of a release keep the names it had.
		if (entry.isDirectory()) return at.endsWith("docs/releases") ? [] : files(at);
		return /\.(tsx?|css|mjs|js)$/.test(entry.name) ? [at] : [];
	});

/** What may be written under each category: its pages, or straight away what a page of its own name has. */
const under = new Map(
	CATEGORIES.map(({ title, pages }) => [
		title,
		new Map(
			pages.map((page) => [
				page.title,
				page.groups
					.flatMap((group) => [group.title, ...group.ids.map((id) => wordsFor(id).title)])
					.concat(page.id === "about" ? ["How Roswaal Is Made"] : [])
					.filter(Boolean),
			]),
		),
	]),
);
const longest = (from: Iterable<string>, text: string): string | undefined =>
	[...from].filter((one) => text.startsWith(one)).sort((a, b) => b.length - a.length)[0];

/** Why `path` ("Place Editor › Gizmos › Gizmo size chooses…") leads nowhere; undefined where it leads somewhere. */
function lost(path: string): string | undefined {
	const [category, ...rest] = path.split(" › ");
	const at = longest(under.keys(), category);
	if (!at) return `no category in “${path}”`;
	const inside = under.get(at) ?? new Map<string, string[]>();
	const own = inside.get(at) ?? [];
	if (rest.length === 0) return undefined;
	const page = longest(inside.keys(), rest[0]);
	if (!page) return longest(own, rest[0]) ? undefined : `${at} has no “${rest[0]}”`;
	if (rest.length < 2 || page !== rest[0]) return undefined;
	return longest(inside.get(page) ?? [], rest[1]) ? undefined : `${page} has no “${rest[1]}”`;
}

describe("a path to a setting", () => {
	const SEPARATED = /(?<![A-Za-z])Settings ?[›→>] /g;
	/** The text from a path on, as it reads: comments' stars, strings joined and lines broken are one line. */
	const read = (text: string, from: number) =>
		text
			.slice(from, from + 260)
			.replace(/" \+\s*\n\s*"/g, "")
			.replace(/\s*\n\s*(?:\*(?!\/)|\/\/)?\s*/g, " ")
			.replace(/ [→>] /g, " › ")
			.split(/["`]|\*\*|\*\/|\$\{/)[0];

	it("leads somewhere, in the docs, the app and its code", () => {
		const said = [...files("src"), ...files("scripts"), "README.md"].flatMap((file) => {
			const text = readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
			return [...text.matchAll(SEPARATED)].map((m) => ({
				file,
				path: read(text, m.index + m[0].length),
			}));
		});
		const paths = said.filter(
			({ file, path }) =>
				path !== "" &&
				// Windows' own, for an environment variable, and GitHub's.
				!path.startsWith("System") &&
				!(file.endsWith("settingsList.ts") && path === ""),
		);
		expect(paths.length).toBeGreaterThan(60);
		expect(
			paths.flatMap(({ file, path }) => {
				const why = lost(path);
				return why ? [`${file}: ${why}`] : [];
			}),
		).toEqual([]);
	});

	it("is known to be wrong where it is", () => {
		expect(lost("Workspace › Show Keys")).toMatch(/no category/);
		expect(lost("Place Editor › Workspace")).toMatch(/has no/);
		expect(lost("Place Editor › Gizmos › Handle size")).toMatch(/has no/);
		expect(lost("Place Editor › Gizmos › Gizmo size draws them larger")).toBeUndefined();
		expect(lost("Graph Editor › Cast sets what")).toBeUndefined();
	});
});

describe("a window that is not the editor", () => {
	const titles = (scope: "editor" | "designer" | "docs", project = true) =>
		pagesIn(categoriesFor(scope, project, true)).map(({ title }) => title);

	it("has what is its own to set", () => {
		expect(titles("designer")).toEqual([
			"Opening and Saving",
			"Themes",
			"Motion",
			"Layout and Size",
			"Keys",
			"Mouse, Pen and Touch",
			"Graph Editor",
			"About",
		]);
		expect(titles("docs")).toEqual(["Themes", "The Docs", "About"]);
		expect(titles("editor", false)).not.toContain("Compiling");
	});

	it("has the docs' two settings alone on the docs' page", () => {
		const page = pagesIn(categoriesFor("docs", false)).find(({ title }) => title === "The Docs");
		expect(page?.groups.flatMap(({ ids }) => ids)).toEqual(["docsFont", "docsPreviewScale"]);
		expect(openingPage(pagesIn(categoriesFor("docs", false)), { tab: "docs" }, null).title).toBe(
			"The Docs",
		);
	});
});
