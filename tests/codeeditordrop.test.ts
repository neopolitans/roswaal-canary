/**
 * What the code editor writes for a file dragged in from the Project tree,
 * and what it refuses.
 *
 * A graph or a `.luau` ModuleScript becomes a `require` of where it lands: an
 * instance path under Roblox, a path from the file under Lune. A Script is its
 * instance path. A node map, a place or the file itself writes nothing. The
 * editor itself needs a page, so its wiring is checked from the source: a
 * read-only view must not take a drop.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { TreeEntry } from "../src/app/api.js";
import {
	type DroppedFile,
	draggedFile,
	droppedFileText,
	type FileDropContext,
	relativeSpecifier,
	resolveDroppedFile,
} from "../src/app/fileDrop.js";
import { generatedFileOf } from "../src/app/treeEntry.js";
import type { InstanceLocation } from "../src/core/nodemap.js";

const file = (path: string, more: Partial<TreeEntry> = {}): TreeEntry => ({
	path,
	name: path.split("/").pop() ?? path,
	kind: path.endsWith(".nodescript")
		? "nodescript"
		: path.endsWith(".nodemap")
			? "nodemap"
			: path.endsWith(".luau")
				? "luau"
				: "directory",
	...more,
});

const tree: TreeEntry[] = [
	file("graphs", {
		children: [
			file("graphs/Config.nodescript", { realm: "module" }),
			file("graphs/Server.nodescript", { realm: "server" }),
			file("graphs/Tank", {
				kind: "directory",
				role: "script",
				script: "graphs/Tank/init.nodescript",
				children: [file("graphs/Tank/init.nodescript")],
			}),
			file("graphs/Draft.nodescript"),
			file("graphs/Game.nodemap"),
		],
	}),
	file("out", {
		children: [
			file("out/Config.luau", { generatedFrom: "graphs/Config.nodescript" }),
			file("out/Server.server.luau", { generatedFrom: "graphs/Server.nodescript" }),
			file("out/Tank", {
				children: [file("out/Tank/init.luau", { generatedFrom: "graphs/Tank/init.nodescript" })],
			}),
		],
	}),
	file("src", {
		children: [
			file("src/Util.luau"),
			file("src/Main.luau"),
			file("src/lib", { children: [file("src/lib/init.luau")] }),
		],
	}),
];

/** Where the node maps put each file, as `api.resolve` would answer. */
const places: Record<string, InstanceLocation> = {
	"graphs/Config.nodescript": { root: "ReplicatedStorage", path: "Shared.Config", isModule: true },
	"graphs/Server.nodescript": { root: "ServerScriptService", path: "Server", isModule: false },
	"graphs/Tank/init.nodescript": { root: "ReplicatedStorage", path: "Tank", isModule: true },
	"src/Util.luau": { root: "ReplicatedStorage", path: "Util", isModule: true },
	src: { root: "ReplicatedStorage", path: "", isModule: false },
};

const asked: string[] = [];
const context = (more: Partial<FileDropContext> = {}): FileDropContext => ({
	from: "src/Main.luau",
	target: "roblox",
	tree,
	locate: async (path) => {
		asked.push(path);
		return places[path] ?? null;
	},
	...more,
});

const fileOf = async (dropped: string, more?: Partial<FileDropContext>) => {
	const answer = await resolveDroppedFile(dropped, context(more));
	return "file" in answer ? answer.file : answer.refused.title;
};

describe("a file dropped into Roblox code", () => {
	it("requires a module graph, or a ModuleScript file, by where it lands", async () => {
		expect(await fileOf("graphs/Config.nodescript")).toEqual({
			kind: "require",
			path: ["ReplicatedStorage", "Shared", "Config"],
		});
		expect(await fileOf("src/Util.luau")).toEqual({
			kind: "require",
			path: ["ReplicatedStorage", "Util"],
		});
	});

	it("reaches a Script, or a folder, by its path rather than requiring it", async () => {
		expect(await fileOf("graphs/Server.nodescript")).toEqual({
			kind: "instance",
			path: ["ServerScriptService", "Server"],
		});
		expect(await fileOf("src")).toEqual({ kind: "instance", path: ["ReplicatedStorage"] });
	});

	it("takes a script folder as its init graph", async () => {
		asked.length = 0;
		expect(await fileOf("graphs/Tank")).toEqual({
			kind: "require",
			path: ["ReplicatedStorage", "Tank"],
		});
		expect(asked).toEqual(["graphs/Tank/init.nodescript"]);
	});

	it("refuses a file no node map places", async () => {
		expect(await fileOf("graphs/Draft.nodescript")).toBe("Nowhere to require it from");
	});

	it("refuses what is not code, without asking where it lands", async () => {
		asked.length = 0;
		expect(await fileOf("graphs/Game.nodemap")).toBe("Nothing to write for that");
		expect(await fileOf("default.project.json")).toBe("Nothing to write for that");
		expect(asked).toEqual([]);
	});

	it("refuses the file itself, and the graph that writes it", async () => {
		expect(await fileOf("src/Main.luau")).toBe("Not into itself");
		expect(
			await fileOf("graphs/Config.nodescript", {
				from: "out/Config.luau",
				graph: "graphs/Config.nodescript",
			}),
		).toBe("Not into itself");
	});
});

describe("a file dropped into Lune code", () => {
	const lune = { target: "lune" } as const;

	it("requires a .luau file by its path from the file", async () => {
		expect(await fileOf("src/Util.luau", lune)).toEqual({
			kind: "specifier",
			spec: "./Util",
			name: "Util",
		});
		expect(await fileOf("src/lib/init.luau", lune)).toEqual({
			kind: "specifier",
			spec: "./lib",
			name: "lib",
		});
	});

	it("requires a graph by the Luau it compiles to, and not before it is compiled", async () => {
		expect(await fileOf("graphs/Config.nodescript", lune)).toEqual({
			kind: "specifier",
			spec: "../out/Config",
			name: "Config",
		});
		expect(await fileOf("graphs/Draft.nodescript", lune)).toBe("Not compiled yet");
	});

	it("refuses a folder, and the file itself", async () => {
		expect(await fileOf("src", lune)).toBe("Nothing to write for that");
		expect(await fileOf("src/Main.luau", lune)).toBe("Not into itself");
	});
});

describe("a relative specifier", () => {
	it("starts from the file's folder", () => {
		expect(relativeSpecifier("src/Main.luau", "src/Util.luau")).toBe("./Util");
		expect(relativeSpecifier("src/Main.luau", "src/net/Http.luau")).toBe("./net/Http");
		expect(relativeSpecifier("src/net/Http.luau", "src/Util.luau")).toBe("../Util");
		expect(relativeSpecifier("Main.luau", "lib/Util.luau")).toBe("./lib/Util");
	});

	it("starts above an init file's folder, which is the file", () => {
		expect(relativeSpecifier("src/lib/init.luau", "src/lib/Part.luau")).toBe("./lib/Part");
		expect(relativeSpecifier("src/lib/init.luau", "src/Util.luau")).toBe("./Util");
	});

	it("names an init module by its folder", () => {
		expect(relativeSpecifier("src/Main.luau", "src/lib/init.luau")).toBe("./lib");
		expect(relativeSpecifier("src/Main.luau", "src/init.luau")).toBe("../src");
	});
});

describe("the text a dropped file writes", () => {
	const config: DroppedFile = { kind: "require", path: ["ReplicatedStorage", "Shared", "Config"] };
	const blank = { from: 10, to: 11, text: "\t" };
	const inside = { from: 0, to: 14, text: "local x = foo " };

	it("is a whole local on a blank line, after its indent", () => {
		expect(droppedFileText(config, "block", blank, 10)).toEqual({
			from: 11,
			insert: 'local Config = require(game:GetService("ReplicatedStorage").Shared.Config)',
		});
		expect(
			droppedFileText(
				{ kind: "specifier", spec: "../out/Config", name: "Config" },
				"block",
				blank,
				10,
			),
		).toEqual({ from: 11, insert: 'local Config = require("../out/Config")' });
	});

	it("is the expression alone inside a line", () => {
		expect(droppedFileText(config, "block", inside, 10)).toEqual({
			from: 10,
			insert: 'require(game:GetService("ReplicatedStorage").Shared.Config)',
		});
	});

	it("starts from a local that holds part of the way", () => {
		const known = [{ name: "Shared", path: ["ReplicatedStorage", "Shared"] }];
		expect(droppedFileText(config, "block", inside, 10, known).insert).toBe(
			"require(Shared.Config)",
		);
	});

	it("is a Script's path, as an instance dropped from the DataModel", () => {
		const server: DroppedFile = { kind: "instance", path: ["ServerScriptService", "Server"] };
		expect(droppedFileText(server, "block", blank, 10).insert).toBe(
			'local Server = game:GetService("ServerScriptService").Server',
		);
		expect(droppedFileText(server, "block", inside, 10).insert).toBe(
			'game:GetService("ServerScriptService").Server',
		);
	});
});

describe("the tree's drag", () => {
	it("is read for its first path, and nothing else is", () => {
		expect(draggedFile('["src/Util.luau","src/Main.luau"]')).toBe("src/Util.luau");
		expect(draggedFile("[]")).toBeUndefined();
		expect(draggedFile("{}")).toBeUndefined();
		expect(draggedFile("not json")).toBeUndefined();
		expect(draggedFile(undefined)).toBeUndefined();
	});

	it("finds the Luau a graph writes, by the tree's own mark", () => {
		expect(generatedFileOf(tree, "graphs/Tank/init.nodescript")).toBe("out/Tank/init.luau");
		expect(generatedFileOf(tree, "graphs/Draft.nodescript")).toBeUndefined();
	});
});

describe("the code editor's wiring", () => {
	const source = readFileSync(new URL("../src/app/SourceView.tsx", import.meta.url), "utf8");
	// The extensions only an editable view has.
	const editing = source.slice(
		source.indexOf("const editing = editable"),
		source.indexOf("const instance = new EditorView"),
	);

	it("takes instances and the tree's files only where the file is edited", () => {
		expect(editing).toContain("instanceDrop(");
		expect(editing).toContain("fileDrop(");
		expect(source.match(/instanceDrop\(/g)).toHaveLength(1);
		expect(source.match(/fileDrop\(/g)).toHaveLength(1);
	});
});
