/**
 * A project's tags: how a word becomes one, what a tile shows of them, and
 * that giving a project its tags changes `roswaal.json` and nothing else.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
	cleanTag,
	cleanTags,
	findableTags,
	shownTags,
	TAG_LONGEST,
	TAGS_MOST,
	tagsIn,
	tagsPutIn,
} from "../src/core/projectTags.js";
import { inspectFolder } from "../src/server/app.js";
import { parseConfig, writeConfig, writeTags } from "../src/server/config.js";
import { ApiSession } from "../src/server/routes.js";

describe("a word as a tag", () => {
	it("is trimmed, on one line, and no longer than a tag may be", () => {
		expect(cleanTag("  late\n night \t work ")).toBe("late night work");
		expect(cleanTag(" \u200b\n")).toBeNull();
		expect(cleanTag("a".repeat(80))).toHaveLength(TAG_LONGEST);
		// Counted by letters, so none is cut in two.
		expect(cleanTag("🌊".repeat(80))).toBe("🌊".repeat(TAG_LONGEST));
	});

	it("is Roswaal's own however it is typed", () => {
		expect(["sketch", "SCULPT", " build "].map(cleanTag)).toEqual(["Sketch", "Sculpt", "Build"]);
	});
});

describe("a project's tags", () => {
	it("say each word once, Roswaal's own first, and no more than there may be", () => {
		expect(cleanTags(["City", "sketch", "city", "", 4, null, "Build"])).toEqual([
			"Build",
			"Sketch",
			"City",
		]);
		expect(cleanTags("Build")).toEqual([]);
		expect(cleanTags(Array.from({ length: 40 }, (_, i) => `t${i}`))).toHaveLength(TAGS_MOST);
	});
});

describe("what a tile shows", () => {
	const labels = (...of: Parameters<typeof shownTags>) => {
		const { picture, under } = shownTags(...of);
		return [picture.map((one) => one.label), under];
	};

	it("is what it was for a project with no tags", () => {
		expect(labels("place", [])).toEqual([["Place"], []]);
		expect(labels("graphs", [])).toEqual([["Graphs"], []]);
		expect(labels("lune", [])).toEqual([["Lune"], []]);
		expect(labels(undefined, [])).toEqual([[], []]);
	});

	it("says what was made in a place, and not that it is one", () => {
		expect(labels("place", ["Build", "City"])).toEqual([["Build"], ["City"]]);
		expect(labels("place", ["City"])).toEqual([["Place"], ["City"]]);
	});

	it("puts three at most on the picture, and loses none", () => {
		expect(labels("graphs", ["Build", "Sculpt", "Sketch", "City"])).toEqual([
			["Build", "Sculpt", "Sketch"],
			["Graphs", "City"],
		]);
	});

	it("says nothing twice", () => {
		expect(labels("graphs", ["graphs", "City"])).toEqual([["Graphs"], ["City"]]);
	});

	it("is found by its tags and by what Roswaal sees in it", () => {
		expect(findableTags({ target: "roblox", place: true, graphs: 2 }, ["Build"])).toEqual([
			"Build",
			"Place",
			"Graphs",
		]);
		expect(findableTags({}, ["City"])).toEqual(["City"]);
	});
});

describe("roswaal.json", () => {
	const text =
		'{\n\t"schemaVersion": 1,\n\t"savedWith": "1.0.3",\n\t"ahead": {\n\t\t"of": 1\n\t}\n}';

	it("changes by its tags alone, and in the way it was laid out", () => {
		const tagged = tagsPutIn(text, ["city", "build"]);
		expect(tagged).toBe(text.replace(/\n}$/, ',\n\t"tags": [\n\t\t"Build",\n\t\t"city"\n\t]\n}'));
		expect(tagsIn(tagged)).toEqual(["Build", "city"]);
		expect(tagsPutIn(tagged!, [])).toBe(text);
		expect(tagsPutIn("{ broken", ["Build"])).toBeNull();
	});

	it("opens whatever its tags are", () => {
		expect(parseConfig({ tags: ["a", 1, "A"] }).tags).toEqual(["a"]);
		expect(parseConfig({ tags: { later: true } }).tags).toEqual([]);
		expect(parseConfig({ tags: null }).tags).toBeUndefined();
	});
});

describe("giving a project its tags", () => {
	let root = "";
	afterEach(() => rm(root, { recursive: true, force: true }));
	const PLACE = Buffer.from("a place, which nothing here reads");
	const RC = "9.9.9-rc.1";

	async function project(): Promise<string> {
		root = path.resolve(await mkdtemp(path.join(tmpdir(), "roswaal-tags-")));
		await mkdir(path.join(root, ".roswaal/sketches"), { recursive: true });
		await writeFile(path.join(root, "place.rbxl"), PLACE);
		await writeFile(
			path.join(root, "roswaal.json"),
			'{\n  "schemaVersion": 1,\n  "savedWith": "1.0.3"\n}\n',
		);
		return root;
	}
	const settings = async () =>
		JSON.parse(await readFile(path.join(root, "roswaal.json"), "utf8")) as Record<string, unknown>;

	it("writes that and nothing else: no other file, and not the version it was saved with", async () => {
		await project();
		const before = await stat(path.join(root, "place.rbxl"));
		const session = new ApiSession({ version: RC });
		await session.handle("POST", "/project/open", { body: { root, acceptVersion: true } });
		const files = (await readdir(root, { recursive: true })).sort();
		expect(
			await session.handle("PUT", "/project/tags", { body: { tags: ["night", "sketch"] } }),
		).toEqual({
			tags: ["Sketch", "night"],
		});
		expect(await settings()).toEqual({
			schemaVersion: 1,
			savedWith: "1.0.3",
			tags: ["Sketch", "night"],
		});
		expect((await readdir(root, { recursive: true })).sort()).toEqual(files);
		expect((await stat(path.join(root, "place.rbxl"))).mtimeMs).toBe(before.mtimeMs);
		expect(session.current?.config.tags).toEqual(["Sketch", "night"]);

		await session.handle("PUT", "/project/tags", { body: { tags: [] } });
		expect(await settings()).toEqual({ schemaVersion: 1, savedWith: "1.0.3" });
	});

	it("does so for one that is not open, and refuses a folder that is no project", async () => {
		await project();
		const session = new ApiSession();
		await session.handle("PUT", "/project/tags", { body: { root, tags: ["Build"] } });
		expect(await inspectFolder(root)).toMatchObject({ place: true, tags: ["Build"] });
		const bare = path.join(root, ".roswaal");
		await expect(
			session.handle("PUT", "/project/tags", { body: { root: bare, tags: ["Build"] } }),
		).rejects.toThrow("no project there");
		expect(await readdir(bare)).toEqual(["sketches"]);
		await expect(
			session.handle("PUT", "/project/tags", { body: { root, tags: "Build" } }),
		).rejects.toThrow("as a list");
	});

	it("is not undone by an editor that saves the settings it was given before", async () => {
		await project();
		const old = parseConfig(await settings());
		await writeTags(root, ["Build"]);
		await writeConfig(root, { ...old, comments: false });
		expect(await settings()).toMatchObject({ comments: false, tags: ["Build"] });
		// Nor are tags of another shape, from a newer Roswaal, lost with it.
		await writeFile(path.join(root, "roswaal.json"), '{"schemaVersion":1,"tags":{"later":1}}');
		await writeConfig(root, old);
		expect((await settings()).tags).toEqual({ later: 1 });
	});

	it("offers Sketch where there are sketches, and adds nothing by itself", async () => {
		await project();
		const session = new ApiSession({ version: RC });
		await session.handle("POST", "/project/open", { body: { root, acceptVersion: true } });
		expect(await session.handle("GET", "/project/tags/seen")).toEqual({ seen: [] });
		await writeFile(path.join(root, ".roswaal/sketches/place.rbxl.sketches"), "{}");
		expect(await session.handle("GET", "/project/tags/seen")).toEqual({ seen: ["Sketch"] });
		expect((await settings()).tags).toBeUndefined();
	});
});
