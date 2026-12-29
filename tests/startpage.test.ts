/**
 * The first page of an installed Roswaal: what it offers and lists, and what it
 * says about a project before it is opened.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IntroPanel, type IntroPanelProps } from "../src/app/IntroPanel.jsx";
import { pathVerdict } from "../src/app/ProjectPathLine.jsx";
import { keepPicture, movePicture, projectPictures } from "../src/app/projectPictures.js";
import { pinnedProjects, pinProject } from "../src/app/projectPins.js";
import {
	forget,
	moveRecent,
	openedAt,
	recentProjects,
	remember,
	sinceOpened,
} from "../src/app/recents.js";
import { inspectFolder } from "../src/server/app.js";

describe("inspecting a path", () => {
	it("says what a project compiles for and how many graphs it has", async () => {
		const demo = await inspectFolder(path.resolve("examples/demo"));
		expect(demo).toMatchObject({
			exists: true,
			directory: true,
			initialised: true,
			target: "roblox",
		});
		expect(demo.graphs).toBeGreaterThan(0);

		const lune = await inspectFolder(path.resolve("examples/lune-demo"));
		expect(lune.target).toBe("lune");
	});

	it("leaves them out for a folder that is not a project", async () => {
		const folder = await inspectFolder(path.resolve("tests"));
		expect(folder).toEqual({
			root: path.resolve("tests"),
			exists: true,
			directory: true,
			initialised: false,
			empty: false,
		});
	});

	/** Empty is where the start page offers Create, since 0.148.0. */
	it("says when a folder is empty, for a new project to go in", async () => {
		const empty = await fs.mkdtemp(path.join(os.tmpdir(), "roswaal-empty-"));
		try {
			expect(await inspectFolder(empty)).toMatchObject({
				directory: true,
				initialised: false,
				empty: true,
			});
		} finally {
			await fs.rm(empty, { recursive: true, force: true });
		}
	});

	it("tells a missing path from a file", async () => {
		expect((await inspectFolder(path.resolve("nowhere-at-all"))).exists).toBe(false);
		const file = await inspectFolder(path.resolve("package.json"));
		expect(file).toMatchObject({ exists: true, directory: false });
	});
});

describe("how long ago", () => {
	const now = Date.UTC(2026, 9, 4, 12);
	const ago = (minutes: number) => sinceOpened(now - minutes * 60_000, now);

	it("reads as a card says it", () => {
		expect(ago(0)).toBe("just now");
		expect(ago(25)).toBe("25 minutes ago");
		expect(ago(60)).toBe("an hour ago");
		expect(ago(5 * 60)).toBe("5 hours ago");
		expect(ago(26 * 60)).toBe("yesterday");
		expect(ago(3 * 24 * 60)).toBe("3 days ago");
		expect(ago(8 * 24 * 60)).toBe("last week");
		expect(ago(40 * 24 * 60)).toBe("last month");
		expect(ago(400 * 24 * 60)).toBe("over a year ago");
	});

	it("never says a time in the future", () => {
		expect(sinceOpened(now + 60_000, now)).toBe("just now");
	});
});

describe("the first page", () => {
	beforeEach(() => {
		const held = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => held.get(key) ?? null,
			setItem: (key: string, value: string) => void held.set(key, value),
			removeItem: (key: string) => void held.delete(key),
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	const page = (props: Partial<IntroPanelProps> = {}) =>
		renderToStaticMarkup(
			createElement(IntroPanel, {
				surface: "editor",
				start: true,
				open: [{ entries: [{ label: "Open Folder…" }] }],
				onPath: async () => false,
				onNew: () => {},
				onSettings: () => {},
				onForget: forget,
				onClose: () => {},
				...props,
			}),
		);

	it("is the projects panel, with nothing to go back to", () => {
		remember("/work/my-game");
		const html = page();
		expect(html).toContain('aria-label="Search projects and examples"');
		expect(html).toContain('title="Settings"');
		expect(html).not.toContain("intro-done");
		expect(page({ start: false })).toContain("intro-done");
		expect(html).toContain("roswaal new");
		expect(page({ start: false })).not.toContain("roswaal new");
	});

	it("welcomes somebody who has opened nothing with the ways to begin, and nobody else", () => {
		const html = page();
		expect(html).toContain("The flow of creation, in your palms.");
		for (const way of ["New Project…", "Open Folder…", "Type a Path…"]) expect(html).toContain(way);
		remember("/work/my-game");
		expect(page()).not.toContain("The flow of creation");
	});

	it("shows a recent project with its folder and when, and its pin first in the list", () => {
		for (const root of ["/work/my-game", "/work/lobby"]) remember(root);
		pinProject("/work/my-game", true);
		const html = page();
		expect(html).toContain('<bdi dir="ltr">/work/my-game</bdi>');
		expect(html).toContain("just now");
		expect(html.indexOf(">my-game<")).toBeLessThan(html.indexOf(">lobby<"));
	});
});

describe("a project that was moved", () => {
	beforeEach(() => {
		const held = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => held.get(key) ?? null,
			setItem: (key: string, value: string) => void held.set(key, value),
			removeItem: (key: string) => void held.delete(key),
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	it("keeps its place, its time, its pin and its picture where it is found", () => {
		for (const root of ["/a", "/old/game", "/b"]) remember(root);
		const at = openedAt("/old/game");
		pinProject("/old/game", true);
		pinProject("/a", true);
		keepPicture("/old/game", "data:image/png;base64,1");
		moveRecent("/old/game", "/new/game");
		movePicture("/old/game", "/new/game");
		expect(recentProjects()).toEqual(["/b", "/new/game", "/a"]);
		expect(openedAt("/new/game")).toBe(at);
		expect(openedAt("/old/game")).toBeNull();
		expect(pinnedProjects()).toEqual(["/new/game", "/a"]);
		expect(projectPictures()).toEqual({ "/new/game": "data:image/png;base64,1" });
	});

	it("is listed once where it was on the list already", () => {
		for (const root of ["/new", "/old"]) remember(root);
		moveRecent("/old", "/new");
		expect(recentProjects()).toEqual(["/new"]);
	});

	it("keeps a pinned one's picture however many are kept after it", () => {
		pinProject("/mine", true);
		keepPicture("/mine", "data:image/png;base64,1");
		for (let i = 0; i < 12; i++) keepPicture(`/p${i}`, `data:image/png;base64,${i}`);
		expect(Object.keys(projectPictures())).toContain("/mine");
		expect(Object.keys(projectPictures())).toHaveLength(8);
	});
});

describe("a typed path", () => {
	const at = { root: "/x", exists: true, directory: true, initialised: false, empty: false };

	it("is offered as what is there asks for", () => {
		const label = (look: Parameters<typeof pathVerdict>[0]) => {
			const { can, label: said } = pathVerdict(look);
			return can ? said : `not ${said}`;
		};
		expect(label(null)).toBe("not Open");
		expect(label({ ...at, exists: false, directory: false })).toBe("Create");
		expect(label({ ...at, directory: false })).toBe("not Open");
		expect(label({ ...at, empty: true })).toBe("Create");
		expect(label(at)).toBe("Initialise");
		expect(label({ ...at, initialised: true })).toBe("Open");
	});

	it("says what a project there is", () => {
		const look = { ...at, initialised: true, target: "roblox" as const, graphs: 14 };
		expect(pathVerdict(look).note).toBe("A Roswaal project · Roblox · 14 graphs");
	});
});
