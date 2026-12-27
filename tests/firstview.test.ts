/**
 * Settings › General › Opening and Saving › Open projects in: what a project opens on, its
 * place or its graphs (`src/app/firstView.ts`), and how App applies it.
 */

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TreeEntry } from "../src/app/api.js";
import { keptSession, SESSION_KEY, takeSession } from "../src/app/editorSession.js";
import { firstView, hasGraphs, opensPlace } from "../src/app/firstView.js";
import {
	DEFAULTS,
	OPEN_PROJECT_ON_CHOICES,
	type OpenProjectOn,
	readPreferences,
} from "../src/app/preferences.js";

const dir = (path: string, children: TreeEntry[], extra: Partial<TreeEntry> = {}): TreeEntry => ({
	path,
	name: path.split("/").pop() ?? path,
	kind: "directory",
	children,
	...extra,
});
const file = (path: string, kind: TreeEntry["kind"]): TreeEntry => ({
	path,
	name: path.split("/").pop() ?? path,
	kind,
});

/** A place imported as a project: its place, the node map the import writes, and Luau. */
const placeOnly: TreeEntry[] = [
	file("place.rbxl", "place"),
	dir(".roswaal", [dir(".roswaal/scripts", [file(".roswaal/scripts/Game.nodemap", "nodemap")])]),
	dir("src", [dir("src/server", [file("src/server/Door.server.luau", "luau")])]),
];
/** The same, with a graph beside the map. */
const withGraph: TreeEntry[] = [
	...placeOnly.slice(0, 1),
	dir(".roswaal", [
		dir(".roswaal/scripts", [
			file(".roswaal/scripts/Game.nodemap", "nodemap"),
			dir(".roswaal/scripts/server", [
				file(".roswaal/scripts/server/Main.nodescript", "nodescript"),
			]),
		]),
	]),
];
/** A script folder: its `init.nodescript` is the graph. */
const scriptFolder: TreeEntry[] = [
	dir(".roswaal/scripts/Shop", [], {
		role: "script",
		script: ".roswaal/scripts/Shop/init.nodescript",
	}),
];

const ALL: OpenProjectOn[] = ["auto", "place", "graphs"];

describe("hasGraphs", () => {
	it("counts a .nodescript anywhere in the tree, and a script folder", () => {
		expect(hasGraphs(withGraph)).toBe(true);
		expect(hasGraphs(scriptFolder)).toBe(true);
	});

	it("leaves node maps, Luau and places out", () => {
		expect(hasGraphs(placeOnly)).toBe(false);
		expect(hasGraphs([])).toBe(false);
	});
});

describe("firstView", () => {
	it("opens a project with a place and no graphs on its place, under Automatic", () => {
		expect(firstView("auto", { place: "place.rbxl", tree: placeOnly })).toBe("place");
	});

	it("keeps a project with a place and graphs on its graphs, under Automatic", () => {
		expect(firstView("auto", { place: "place.rbxl", tree: withGraph })).toBe("graphs");
	});

	it("opens on the place whenever there is one, under The place", () => {
		expect(firstView("place", { place: "place.rbxl", tree: withGraph })).toBe("place");
		expect(firstView("place", { place: "place.rbxl", tree: placeOnly })).toBe("place");
	});

	it("always opens on the graphs, under Its graphs", () => {
		expect(firstView("graphs", { place: "place.rbxl", tree: placeOnly })).toBe("graphs");
		expect(firstView("graphs", { place: "place.rbxl", tree: withGraph })).toBe("graphs");
	});

	it("opens a project with no place on its graphs, whatever the setting", () => {
		for (const on of ALL) {
			expect(firstView(on, { place: null, tree: placeOnly.slice(1) })).toBe("graphs");
			expect(firstView(on, { tree: withGraph.slice(1) })).toBe("graphs");
		}
	});
});

describe("whether the place comes to the front", () => {
	const project = { place: "place.rbxl", tree: [file("graphs/Main.nodescript", "nodescript")] };
	const at = (on: OpenProjectOn, tabs: boolean, picked: boolean) =>
		opensPlace(on, project, { tabs, picked });

	it("is the setting's to say with no tabs open, picked from the gallery or not", () => {
		for (const picked of [true, false])
			expect(ALL.map((on) => at(on, false, picked))).toEqual(
				ALL.map((on) => firstView(on, project) === "place"),
			);
	});

	it("leaves tabs put back after a reload in front, but for a project picked with the place asked for", () => {
		expect(at("place", true, false)).toBe(false);
		expect(at("place", true, true)).toBe(true);
		expect(at("auto", true, true)).toBe(false);
		expect(at("graphs", true, true)).toBe(false);
	});
});

describe("the preference", () => {
	afterEach(() => vi.unstubAllGlobals());

	const stored = (value: unknown) => {
		const blob = JSON.stringify({ openProjectOn: value });
		vi.stubGlobal("localStorage", { getItem: () => blob, setItem: () => undefined });
	};

	it("is Automatic by default, and offers the three choices in order", () => {
		expect(DEFAULTS.openProjectOn).toBe("auto");
		expect(OPEN_PROJECT_ON_CHOICES.map((c) => c.value)).toEqual(ALL);
	});

	it("reads each choice back, and anything else as Automatic", () => {
		for (const on of ALL) {
			stored(on);
			expect(readPreferences().openProjectOn).toBe(on);
		}
		stored("datamodel");
		expect(readPreferences().openProjectOn).toBe("auto");
	});
});

describe("a kept session", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is read without being taken, so the restore that follows still has it", () => {
		const items = new Map<string, string>();
		vi.stubGlobal("sessionStorage", {
			getItem: (k: string) => items.get(k) ?? null,
			setItem: (k: string, v: string) => items.set(k, v),
			removeItem: (k: string) => items.delete(k),
		});
		const view = { x: 0, y: 0, zoom: 1 };
		items.set(
			SESSION_KEY,
			JSON.stringify({ root: "/p", tabs: [{ path: "a.nodescript", graph: null, view }], code: {} }),
		);
		expect(keptSession("/other")).toBeNull();
		expect(keptSession("/p")?.tabs).toHaveLength(1);
		expect(takeSession("/p")?.tabs).toHaveLength(1);
		expect(keptSession("/p")).toBeNull();
	});
});

describe("App", () => {
	const app = readFileSync("src/app/App.tsx", "utf8");

	it("chooses the first view each time a project opens, and at startup unless the gallery is first", () => {
		expect(app).toMatch(/setProject\(info\);\s*showFirstView\(info\);/);
		expect(app).toMatch(/if \(!galleryFirst\) \{[\s\S]{0,420}\} else showFirstView\(existing\);/);
	});

	it("chooses it for the project behind the gallery it started at, once that is picked", () => {
		expect(app).toMatch(
			/if \(introAtStart && api\.projectRoot\(\) === project\.root\) showFirstView\(project, true\);/,
		);
	});

	it("leaves open tabs and a kept session's tabs in front, and opens the place as Open does", () => {
		const body = app.slice(app.indexOf("const showFirstView"), app.indexOf("const loadProject"));
		expect(body).toMatch(/store\.getTabs\(\)\.length > 0/);
		expect(body).toMatch(/opensPlace\(.*\{ tabs, picked \}\)\) return;/);
		expect(body).toMatch(/keptSession\(info\.root\)\?\.tabs\.length/);
		expect(body).toMatch(/readPreferences\(\)\.openProjectOn/);
		expect(body).toMatch(
			/setProjectView\("datamodel"\);\s*setPlaceSeen\(true\);\s*store\.openSide\(\{ kind: "place"/,
		);
	});
});
