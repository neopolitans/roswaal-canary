/**
 * A project's tags: how a word becomes one, what a tile shows of them, and
 * that giving a project its tags changes `roswaal.json` and nothing else.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { aboutIn, aboutPutIn, cleanNote, NOTE_LONGEST } from "../src/core/projectAbout.js";
import {
	cleanTag,
	cleanTags,
	findableTags,
	TAG_LONGEST,
	TAGS_MOST,
	tileTags,
} from "../src/core/projectTags.js";
import { inspectFolder } from "../src/server/app.js";
import { parseConfig, writeAbout, writeConfig } from "../src/server/config.js";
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
		expect(["sketch", "SHAPE", " build "].map(cleanTag)).toEqual(["Sketch", "Shape", "Build"]);
	});

	it("is Shape in a project tagged as it was called before, Sculpt, and once where both are said", () => {
		expect(cleanTags(["City", "Sculpt", "Shape"])).toEqual(["Shape", "City"]);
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

describe("a note", () => {
	it("is plain text of a paragraph or two, its lines as they were written", () => {
		expect(cleanNote("One.\r\nTwo.  \n\n\n\nThree.\t!")).toBe("One.\nTwo.\n\nThree. !");
		expect(cleanNote("a".repeat(5000))).toHaveLength(NOTE_LONGEST);
		expect(cleanNote("🌊".repeat(5000))).toBe("🌊".repeat(NOTE_LONGEST));
		for (const none of [null, 4, ["a"], { a: 1 }, " \n "]) expect(cleanNote(none)).toBe("");
	});

	it("holds nothing that hides or turns round what is written", () => {
		expect(cleanNote("a\u202eb\u0000c\u200bd\u2066e")).toBe("abcde");
		// Marks of the languages that need them stay.
		expect(cleanNote("می\u200cخواهم 👩\u200d🎨")).toBe("می\u200cخواهم 👩\u200d🎨");
	});
});

describe("what a tile shows", () => {
	const labels = (...of: Parameters<typeof tileTags>) => tileTags(...of).map((one) => one.label);

	it("is what Roswaal sees in it, for a project with no tags", () => {
		expect(labels("place", [])).toEqual(["Place"]);
		expect(labels("lune", [], ["4 graphs"])).toEqual(["Lune", "4 graphs"]);
		expect(labels(undefined, [])).toEqual([]);
	});

	it("goes from Legendary by what it was made with and what is in it to one's own words and counts", () => {
		const tags = ["City", "Sketch", "Build", "Legendary", "Shape"];
		expect(labels("lune", tags, ["2 graphs"])).toEqual([
			"Legendary",
			"Build",
			"Shape",
			"Sketch",
			"Lune",
			"City",
			"2 graphs",
		]);
		// An example's own list has its count among its words.
		expect(labels("graphs", ["Roblox", "2 graphs", "Node packs"])).toEqual([
			"Roblox",
			"Node packs",
			"2 graphs",
		]);
	});

	it("says what was made in a place, and not that it is one", () => {
		expect(labels("place", ["Build", "City"])).toEqual(["Build", "City"]);
		expect(labels("place", ["Legendary", "City"])).toEqual(["Legendary", "Place", "City"]);
	});

	it("says graphs once, by their number where it is known", () => {
		expect(labels("graphs", [])).toEqual(["Graphs"]);
		expect(labels("graphs", ["graphs"], ["1 graph"])).toEqual(["1 graph"]);
		expect(tileTags("graphs", [], ["2 graphs"])).toEqual([{ id: "graphs", label: "2 graphs" }]);
		expect(labels("graphs", ["GRAPHS", "City"])).toEqual(["Graphs", "City"]);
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
		const tagged = aboutPutIn(text, { tags: ["city", "build"] });
		expect(tagged).toBe(text.replace(/\n}$/, ',\n\t"tags": [\n\t\t"Build",\n\t\t"city"\n\t]\n}'));
		expect(aboutIn(tagged)).toEqual({ tags: ["Build", "city"], note: "" });
		expect(aboutPutIn(tagged!, { tags: [] })).toBe(text);
		expect(aboutPutIn("{ broken", { tags: ["Build"] })).toBeNull();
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
			await session.handle("PUT", "/project/about", { body: { tags: ["night", "sketch"] } }),
		).toEqual({ tags: ["Sketch", "night"], note: "" });
		expect(await settings()).toEqual({
			schemaVersion: 1,
			savedWith: "1.0.3",
			tags: ["Sketch", "night"],
		});
		expect((await readdir(root, { recursive: true })).sort()).toEqual(files);
		expect((await stat(path.join(root, "place.rbxl"))).mtimeMs).toBe(before.mtimeMs);
		expect(session.current?.config.tags).toEqual(["Sketch", "night"]);

		await session.handle("PUT", "/project/about", { body: { tags: [] } });
		expect(await settings()).toEqual({ schemaVersion: 1, savedWith: "1.0.3" });
	});

	it("does so for one that is not open, and refuses a folder that is no project", async () => {
		await project();
		const session = new ApiSession();
		await session.handle("PUT", "/project/about", { body: { root, tags: ["Build"] } });
		expect(await inspectFolder(root)).toMatchObject({ place: true, tags: ["Build"] });
		const bare = path.join(root, ".roswaal");
		await expect(
			session.handle("PUT", "/project/about", { body: { root: bare, tags: ["Build"] } }),
		).rejects.toThrow("no project there");
		expect(await readdir(bare)).toEqual(["sketches"]);
		await expect(
			session.handle("PUT", "/project/about", { body: { root, tags: "Build" } }),
		).rejects.toThrow("as a list");
	});

	it("is not undone by an editor that saves the settings it was given before", async () => {
		await project();
		const old = parseConfig(await settings());
		await writeAbout(root, { tags: ["Build"] });
		await writeConfig(root, { ...old, comments: false });
		expect(await settings()).toMatchObject({ comments: false, tags: ["Build"] });
		await writeAbout(root, { note: "Stopped at the bridge." });
		await writeConfig(root, old);
		expect(await settings()).toMatchObject({ note: "Stopped at the bridge.", tags: ["Build"] });
		// Nor are tags of another shape, from a newer Roswaal, lost with it.
		await writeFile(path.join(root, "roswaal.json"), '{"schemaVersion":1,"tags":{"later":1}}');
		await writeConfig(root, old);
		expect((await settings()).tags).toEqual({ later: 1 });
	});

	it("keeps a note beside them, and changes neither with the other", async () => {
		await project();
		const session = new ApiSession({ version: RC });
		await session.handle("POST", "/project/open", { body: { root, acceptVersion: true } });
		const put = (body: object) => session.handle("PUT", "/project/about", { body });
		const files = (await readdir(root, { recursive: true })).sort();
		await put({ tags: ["Build"] });
		expect(await put({ note: "  The port.\r\nStopped at the bridge. " })).toEqual({
			tags: ["Build"],
			note: "The port.\nStopped at the bridge.",
		});
		expect(await settings()).toEqual({
			schemaVersion: 1,
			savedWith: "1.0.3",
			tags: ["Build"],
			note: "The port.\nStopped at the bridge.",
		});
		expect(await readFile(path.join(root, "place.rbxl"))).toEqual(PLACE);
		expect((await readdir(root, { recursive: true })).sort()).toEqual(files);
		expect(session.current?.config.note).toContain("bridge");
		expect(await inspectFolder(root)).toMatchObject({ note: "The port.\nStopped at the bridge." });
		expect(await put({ note: "" })).toEqual({ tags: ["Build"], note: "" });
		expect((await settings()).note).toBeUndefined();
		await expect(put({ note: { html: "<b>" } })).rejects.toThrow("as text");
	});

	it("offers Sketch where there are sketches, and adds nothing by itself", async () => {
		await project();
		const session = new ApiSession({ version: RC });
		await session.handle("POST", "/project/open", { body: { root, acceptVersion: true } });
		expect(await session.handle("GET", "/project/about/seen")).toEqual({ seen: [] });
		await writeFile(path.join(root, ".roswaal/sketches/place.rbxl.sketches"), "{}");
		expect(await session.handle("GET", "/project/about/seen")).toEqual({ seen: ["Sketch"] });
		expect((await settings()).tags).toBeUndefined();
	});
});
