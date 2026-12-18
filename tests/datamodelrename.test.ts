/**
 * Renaming a row in DataModel: which key press starts it, which rows take
 * it, and what a finished field writes. The field itself is the panel's, and
 * there is no DOM here to draw it in; these are its decisions.
 *
 * The name is written by `POST /place/property`, as Properties writes one,
 * so what the host does with it is held there (placeeditnames.test.ts).
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { renamedTo, renameKey, renameProblem } from "../src/app/placeRename.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { ApiSession } from "../src/server/routes.js";

const key = (
	key: string,
	held: Partial<Record<"shift" | "ctrl" | "alt" | "meta", boolean>> = {},
) => ({
	key,
	shiftKey: held.shift === true,
	ctrlKey: held.ctrl === true,
	altKey: held.alt === true,
	metaKey: held.meta === true,
});

/** An instance picked, and the rows with the keys. */
const picked = { inTree: true, typing: false, dialog: false, row: { topLevel: false } };

describe("F2 in DataModel", () => {
	it("renames the row picked while the rows have the keys", () => {
		expect(renameKey(key("F2"), picked)).toBe(true);
	});

	it("does nothing while something is typed, or a dialog is open", () => {
		expect(renameKey(key("F2"), { ...picked, typing: true })).toBe(false);
		expect(renameKey(key("F2"), { ...picked, dialog: true })).toBe(false);
	});

	it("does nothing where the last click went elsewhere", () => {
		expect(renameKey(key("F2"), { ...picked, inTree: false })).toBe(false);
	});

	it("does nothing with no row picked, or a service", () => {
		expect(renameKey(key("F2"), { ...picked, row: null })).toBe(false);
		expect(renameKey(key("F2"), { ...picked, row: { topLevel: true } })).toBe(false);
	});

	it("is F2 alone: Shift+F2 is the stats overlay's", () => {
		for (const held of ["shift", "ctrl", "alt", "meta"] as const)
			expect(renameKey(key("F2", { [held]: true }), picked)).toBe(false);
		expect(renameKey(key("F3"), picked)).toBe(false);
		expect(renameKey(key("Enter"), picked)).toBe(false);
	});
});

describe("a row that can be renamed", () => {
	it("is any but a service", () => {
		expect(renameProblem(false)).toBeUndefined();
		expect(renameProblem(true)).toBe("A service keeps its name");
	});
});

describe("what a finished field writes", () => {
	it("is nothing where the name is as it was", () => {
		expect(renamedTo("Part", "Part")).toBeUndefined();
	});

	it("is what was typed, as typed, for the host to take or refuse", () => {
		expect(renamedTo("Part", "Door")).toBe("Door");
		expect(renamedTo("Part", "part")).toBe("part");
		expect(renamedTo("Part", " Part ")).toBe(" Part ");
		expect(renamedTo("Part", "")).toBe("");
	});
});

for (const format of ["binary", "xml"] as const) {
	describe(`the name a row's field sends, in a ${format} place`, () => {
		let root = "";
		afterEach(async () => {
			if (root) await rm(root, { recursive: true, force: true });
		});

		type Tree = { stamp: string; outline: { nodes: [number, string, number, number][] } };
		type Written = {
			stamp: string;
			instance: { index: number; path: string[] };
			undo?: { property: string; raw: unknown };
		};

		async function open() {
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-row-rename-"));
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, format === "binary" ? "place.rbxl" : "place.rbxlx"),
				format === "binary" ? blankPlaceBytes() : blankPlaceXml(),
			);
			const session = new ApiSession({});
			await session.openAt(root);
			const start = (await session.handle("GET", "/place")) as Tree;
			const storage = start.outline.nodes.findIndex(([, n]) => n === "ReplicatedStorage");
			const made = (await session.handle("POST", "/place/instance", {
				body: {
					stamp: start.stamp,
					kind: "add",
					index: storage,
					className: "Folder",
					name: "Folder",
				},
			})) as Tree & { index: number };
			const name = (stamp: string, index: number, value: string) =>
				session.handle("POST", "/place/property", {
					body: { stamp, index, property: "Name", value },
				}) as Promise<Written>;
			return { session, made, storage, name };
		}

		it("is written, and one step puts the old name back", async () => {
			const { session, made, name } = await open();
			const written = await name(made.stamp, made.index, "Kit");
			expect(written.instance.path).toEqual(["ReplicatedStorage", "Kit"]);
			expect(written.undo?.property).toBe("Name");
			const back = (await session.handle("POST", "/place/property", {
				body: {
					stamp: written.stamp,
					index: written.instance.index,
					property: "Name",
					raw: written.undo!.raw,
				},
			})) as Written;
			expect(back.instance.path).toEqual(["ReplicatedStorage", "Folder"]);
		});

		it("is refused empty, and on a service, the place left as it was", async () => {
			const { session, made, storage, name } = await open();
			await expect(name(made.stamp, made.index, "")).rejects.toMatchObject({ status: 422 });
			await expect(name(made.stamp, storage, "Storage")).rejects.toMatchObject({ status: 422 });
			expect(((await session.handle("GET", "/place")) as Tree).stamp).toBe(made.stamp);
		});
	});
}
