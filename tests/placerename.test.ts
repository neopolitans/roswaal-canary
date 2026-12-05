/**
 * Renaming a graph whose script is in the project's place: the Rename dialog
 * is offered the script, and renames it in the place only when asked, its
 * link following the file, so an export writes the same script rather than
 * adding a second beside the old one.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { renameAnswer, renameRequest } from "../src/app/renameInPlace.js";
import { fromBase64 } from "../src/core/base64.js";
import { pathOf, stringProp } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { PlaceReport } from "../src/core/rbx/placeExport.js";
import { LINKS_FILE } from "../src/core/rbx/placeImport.js";
import { emptyScript } from "../src/core/schema.js";
import { ApiSession, errorResponse } from "../src/server/routes.js";
import { buildPlace, script, service } from "./rbxfixture.js";

const SSS = "ServerScriptService";
const GRAPHS = ".roswaal/scripts/ServerScriptService";

type Exported = {
	binaries: Record<string, string>;
	place?: { file: string; stamp?: string; report?: PlaceReport };
};
type Target = { file?: string; stamp?: string; index?: number; path?: string[] };
type Renamed = {
	path: string;
	place?: {
		stamp?: string;
		instance?: { index: number; name: string; path: string[] };
		undo?: { property: string; raw: unknown };
		problem?: string;
	};
};

describe("the Rename dialog", () => {
	const target = { file: "place.rbxl", stamp: "s", index: 3, path: [SSS, "Old"] };

	it("is the plain prompt for something not in the place", () => {
		expect(renameRequest("Old.nodescript", null).kind).toBe("prompt");
		expect(renameAnswer("New.nodescript", null)).toEqual({ name: "New.nodescript", place: false });
	});

	it("offers the place's script, on, and answers with the choice", () => {
		const request = renameRequest("Old.nodescript", target);
		expect(request.kind).toBe("form");
		if (request.kind !== "form") return;
		expect(request.subtitle).toBe(`${SSS}.Old`);
		expect(request.fields.find((f) => f.id === "place")?.value).toBe(true);
		expect(renameAnswer(JSON.stringify({ name: "New.nodescript", place: true }), target)).toEqual({
			name: "New.nodescript",
			place: true,
		});
		expect(renameAnswer(JSON.stringify({ name: "New.nodescript", place: false }), target)).toEqual({
			name: "New.nodescript",
			place: false,
		});
		expect(renameAnswer(null, target)).toBeNull();
	});
});

describe("renaming a graph with its script in the place", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	async function open() {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-placerename-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([
				service("Workspace"),
				service(SSS, [
					script("Script", "Old", "print('old')"),
					script("Script", "Other", "print(2)"),
				]),
			]),
		);
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		const session = new ApiSession({});
		await session.openAt(root);
		const graph = { ...emptyScript("Old", "g-old"), scriptClass: "Script" as const };
		await session.handle("PUT", "/script", {
			body: { path: `${GRAPHS}/Old.nodescript`, script: graph },
		});
		await session.handle("POST", "/compile", {
			body: { path: `${GRAPHS}/Old.nodescript`, write: true },
		});
		const output = (await readdirDeep(path.join(root, "src"))).find((f) => f.includes("Old"));
		expect(output).toBeDefined();
		await writeFile(
			path.join(root, LINKS_FILE),
			JSON.stringify({
				schemaVersion: 1,
				place: "place.rbxl",
				scripts: [{ file: output, className: "Script", instances: [{ path: [SSS, "Old"] }] }],
			}),
		);
		const target = () =>
			session.handle("GET", "/place/rename-target", {
				query: { path: `${GRAPHS}/Old.nodescript` },
			}) as Promise<Target>;
		const rename = (place?: { stamp?: string; index?: number }) =>
			session.handle("POST", "/entry/rename", {
				body: {
					path: `${GRAPHS}/Old.nodescript`,
					name: "New.nodescript",
					...(place ? { place } : {}),
				},
			}) as Promise<Renamed>;
		const exported = () =>
			session.handle("GET", "/export", { query: { place: "modify" } }) as Promise<Exported>;
		const placeOf = (out: Exported) => readRbx(fromBase64(out.binaries["place.rbxl"]!));
		const links = async () =>
			JSON.parse(await readFile(path.join(root, LINKS_FILE), "utf8")).scripts as { file: string }[];
		return { session, target, rename, exported, placeOf, links, output: output! };
	}

	async function readdirDeep(dir: string, base = dir): Promise<string[]> {
		const { readdir } = await import("node:fs/promises");
		const out: string[] = [];
		for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
			const abs = path.join(dir, entry.name);
			if (entry.isDirectory()) out.push(...(await readdirDeep(abs, base)));
			else out.push(`src/${path.relative(base, abs).split(path.sep).join("/")}`);
		}
		return out;
	}

	const scripts = (doc: ReturnType<typeof readRbx>) =>
		doc.instances
			.filter((i) => i.className === "Script")
			.map((i) => pathOf(i).join("."))
			.sort();

	it("finds the script the graph writes", async () => {
		const { target } = await open();
		const found = await target();
		expect(found.file).toBe("place.rbxl");
		expect(found.path).toEqual([SSS, "Old"]);
		expect(typeof found.index).toBe("number");
	}, 30_000);

	it("renames it in the place when asked, and an export then writes that script", async () => {
		const { target, rename, exported, placeOf, links } = await open();
		const found = await target();
		const out = await rename({ stamp: found.stamp, index: found.index });
		expect(out.path).toBe(`${GRAPHS}/New.nodescript`);
		expect(out.place?.problem).toBeUndefined();
		expect(out.place?.instance?.path).toEqual([SSS, "New"]);
		expect(out.place?.undo?.property).toBe("Name");
		const now = await links();
		expect(now).toHaveLength(1);
		expect(now[0].file).toMatch(/New\.server\.luau$/);

		const after = await exported();
		const doc = placeOf(after);
		// One script, renamed, the graph's code in it: no copy beside the old.
		expect(scripts(doc)).toEqual([`${SSS}.New`, `${SSS}.Other`]);
		const source = stringProp(doc.instances.find((i) => i.name === "New")!, "Source");
		expect(source).not.toBe("print('old')");
		expect(after.place?.report?.left ?? []).toEqual([]);
	}, 30_000);

	it("leaves the place and its link alone when not asked", async () => {
		const { rename, exported, placeOf, links, output } = await open();
		const out = await rename();
		expect(out.place).toBeUndefined();
		const after = await exported();
		expect(scripts(placeOf(after))).toContain(`${SSS}.Old`);
		// Its link still names the old Luau, which stays until it is tidied away as an orphan.
		expect((await links()).map((l) => l.file)).toEqual([output]);
	}, 30_000);

	it("renames a hand-written linked Luau file's script with it, outside the generated folder", async () => {
		const { session } = await open();
		await mkdir(path.join(root, "lib"), { recursive: true });
		await writeFile(path.join(root, "lib/Other.server.luau"), "print(2)");
		const links = JSON.parse(await readFile(path.join(root, LINKS_FILE), "utf8"));
		links.scripts.push({
			file: "lib/Other.server.luau",
			className: "Script",
			instances: [{ path: [SSS, "Other"] }],
		});
		await writeFile(path.join(root, LINKS_FILE), JSON.stringify(links));
		const found = (await session.handle("GET", "/place/rename-target", {
			query: { path: "lib/Other.server.luau" },
		})) as Target;
		expect(found.path).toEqual([SSS, "Other"]);
		const out = (await session.handle("POST", "/entry/rename", {
			body: {
				path: "lib/Other.server.luau",
				name: "Spare.server.luau",
				place: { stamp: found.stamp, index: found.index },
			},
		})) as Renamed;
		expect(out.place?.problem).toBeUndefined();
		expect(out.place?.instance?.path).toEqual([SSS, "Spare"]);
		const now = JSON.parse(await readFile(path.join(root, LINKS_FILE), "utf8")).scripts as {
			file: string;
		}[];
		expect(now.map((l) => l.file)).toContain("lib/Spare.server.luau");
		expect(now.map((l) => l.file)).not.toContain("lib/Other.server.luau");
	}, 30_000);

	it("refuses a stale place before anything moves", async () => {
		const { session, target, rename } = await open();
		const found = await target();
		let message = "";
		try {
			await rename({ stamp: "stale", index: found.index });
		} catch (err) {
			message = errorResponse(err).body.error;
		}
		expect(message).toMatch(/changed since you asked/);
		// The graph is where it was.
		const again = (await session.handle("GET", "/place/rename-target", {
			query: { path: `${GRAPHS}/Old.nodescript` },
		})) as Target;
		expect(again.path).toEqual([SSS, "Old"]);
	}, 30_000);
});
