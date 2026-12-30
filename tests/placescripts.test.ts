/**
 * A script of the place opened from the DataModel: a graph is made of it, with
 * the folders and the node map it needs, and it goes back into the same script.
 */

import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { locateSegments, type NodeMap } from "../src/core/nodemap.js";
import { isScript, readRbx } from "../src/core/rbx/index.js";
import { planPlaceUpdate } from "../src/core/rbx/placeExport.js";
import type { NodeScript } from "../src/core/schema.js";
import { compileScript, openProject, placeEntries } from "../src/server/project.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, type FixtureInstance, folder, script, service } from "./rbxfixture.js";

const id = (c: string) => ({ UniqueId: { type: 31, value: c.repeat(32) } });
let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
});
const there = (rel: string) =>
	stat(path.join(root, rel)).then(
		() => true,
		() => false,
	);

/** A project with a place and nothing else, as one that was brought in as a file has. */
async function open(tree: FixtureInstance[], files: Record<string, string> = {}) {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-placescripts-"));
	const bytes = buildPlace(tree);
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), bytes);
	for (const [rel, text] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
		await writeFile(path.join(root, rel), text);
	}
	const session = new ApiSession({});
	await session.openAt(root);
	const ask = async <T>(key: string, body?: unknown) =>
		(await session.handle(key.split(" ")[0], key.split(" ")[1], { body, query: {} })) as T;
	type Place = { stamp: string; outline: { nodes: [number, string, number][] }; scripts: object };
	const place = () => ask<Place>("GET /place");
	/** As a double-tap on the row of that name does. */
	const tap = async (name: string, nth = 0) => {
		const { stamp, outline } = await place();
		const all = outline.nodes.flatMap(([, one], i) => (one === name ? [i] : []));
		return ask<{ path: string; script: NodeScript; map?: string }>("POST /place/script", {
			stamp,
			index: all[nth],
		});
	};
	/** Which file goes into which script. */
	const goes = async () => {
		const out: Record<string, string> = {};
		planPlaceUpdate(readRbx(bytes), await placeEntries(await openProject(root)), (inst, file) => {
			if (isScript(inst)) out[file] = inst.name;
		});
		return out;
	};
	return { place, tap, goes };
}

describe("a script of the place, opened", () => {
	it("is a graph in one step: its folder, the node map and the project file are made", async () => {
		const on = await open([
			service("ServerScriptService", [script("Script", "Script", "", id("a"))]),
		]);
		const made = await on.tap("Script");
		expect(made.path).toBe(".roswaal/scripts/ServerScriptService/Script.nodescript");
		expect(made.script.scriptClass).toBe("Script");
		expect(made.script.nodes.map(({ def }) => def)).toEqual(["script.begin"]);
		const map = JSON.parse(await readFile(path.join(root, made.map!), "utf8")) as NodeMap;
		expect(locateSegments(map, "src/ServerScriptService/Script.server.luau")?.segments).toEqual([
			...["ServerScriptService", "Script"],
		]);
		expect(await there("default.project.json")).toBe(true);
		expect(await on.goes()).toEqual({ "src/ServerScriptService/Script.server.luau": "Script" });
		// And the DataModel knows it from here on: the next double-tap opens it, and makes nothing.
		expect(Object.values((await on.place()).scripts)).toEqual([
			"src/ServerScriptService/Script.server.luau",
		]);
		await expect(on.tap("Script")).rejects.toThrow(/writes Script/);
	});

	it("has what was written in it as nodes, and the place stays as it was", async () => {
		const on = await open([
			service("ReplicatedStorage", [
				folder("Shared", [script("ModuleScript", "Greeter", 'print("hi")\nreturn {}\n', id("b"))]),
			]),
		]);
		const before = (await on.place()).stamp;
		const made = await on.tap("Greeter");
		expect(made.path).toBe(".roswaal/scripts/ReplicatedStorage/Shared/Greeter.nodescript");
		expect(made.script.nodes.length).toBeGreaterThan(1);
		expect((await on.place()).stamp).toBe(before);
		expect(await on.goes()).toEqual({ "src/ReplicatedStorage/Shared/Greeter.luau": "Greeter" });
	});

	it("goes where StarterPlayer's own folders are, and beside what the map has already", async () => {
		const on = await open([
			service("ServerScriptService", [script("Script", "Main", "", id("a"))]),
			service("StarterPlayer", [
				{
					className: "StarterPlayerScripts",
					name: "StarterPlayerScripts",
					children: [script("LocalScript", "Camera", "", id("c"))],
				},
			]),
		]);
		const { map: at } = await on.tap("Main");
		const made = await on.tap("Camera");
		expect(made.map).toBe(at);
		const map = JSON.parse(await readFile(path.join(root, at!), "utf8")) as NodeMap;
		const where = (file: string) => locateSegments(map, file)?.segments.join(".");
		expect(where("src/StarterPlayer/StarterPlayerScripts/Camera.client.luau")).toBe(
			"StarterPlayer.StarterPlayerScripts.Camera",
		);
		expect(where("src/ServerScriptService/Main.server.luau")).toBe("ServerScriptService.Main");
	});

	it("is found again where Rojo cannot sync it: in a part, and beside one of the same name", async () => {
		const on = await open([
			service("Workspace", [
				{ className: "Part", name: "Door", children: [script("Script", "Open", "", id("d"))] },
			]),
			service("ServerScriptService", [
				script("Script", "Twin", "", id("e")),
				script("Script", "Twin", "", id("f")),
			]),
		]);
		expect((await on.tap("Open")).map).toBeUndefined();
		const [one, two] = [await on.tap("Twin", 0), await on.tap("Twin", 1)];
		expect(one.path).not.toBe(two.path);
		const goes = await on.goes();
		expect(Object.values(goes).sort()).toEqual(["Open", "Twin", "Twin"]);
		expect(Object.keys((await on.place()).scripts)).toHaveLength(3);
	});

	it("is the graph somebody made for it by hand, and not a second one", async () => {
		const on = await open([
			service("ServerScriptService", [script("Script", "Script", "", id("a"))]),
		]);
		const made = await on.tap("Script");
		await rm(path.join(root, "src/ServerScriptService/Script.server.luau"));
		await rm(path.join(root, ".roswaal/place.json"));
		expect((await on.tap("Script")).path).toBe(made.path);
		// Compiled, it goes into the place.
		await compileScript(await openProject(root), made.path, { write: true });
		expect(Object.values(await on.goes())).toEqual(["Script"]);
	});

	it("leaves a project file that somebody wrote alone, and still knows whose it is", async () => {
		const own = JSON.stringify({ name: "Mine", tree: { $className: "DataModel" } });
		const on = await open(
			[service("ServerScriptService", [script("Script", "Main", "", id("a"))])],
			{ "default.project.json": own },
		);
		expect((await on.tap("Main")).map).toBeUndefined();
		expect(await readFile(path.join(root, "default.project.json"), "utf8")).toBe(own);
		expect(Object.values(await on.goes())).toEqual(["Main"]);
	});

	it("says so where it is no script", async () => {
		const on = await open([service("Workspace", [{ className: "Part", name: "Door" }])]);
		await expect(on.tap("Door")).rejects.toThrow("Door is not a script.");
	});
});
