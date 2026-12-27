/**
 * Model files open beside a place, and beside each other, in one session:
 * each edited, undone, saved and let go by itself, and never another's file
 * written. What the session does with all of them at once is held to what
 * one session each does with one alone.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { shapesParent } from "../src/app/placeShapes.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { chunkData, readChunks, sealChunk } from "../src/core/rbx/chunks.js";
import type { RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { stampFile } from "../src/core/rbx/modelName.js";
import { writeXmlPlace } from "../src/core/rbx/serialize.js";
import { isolateLight } from "../src/extensions/placeEditor/core/isolate.js";
import { HttpError } from "../src/server/errors.js";
import { ApiSession } from "../src/server/routes.js";
import { somePath, tidy } from "./flowshapes.js";
import { seeded } from "./placeedits.js";
import { making } from "./shapeplaces.js";

const text = new TextDecoder();
const file = (...at: string[]) =>
	new Uint8Array(readFileSync(path.join(import.meta.dirname, "..", ...at)));
const PLACE = file("examples", "m103", "place.rbxl");
const TILES = file("examples", "cliffside-tiles", "CliffsideTiles.rbxm");
const M103 = file("examples", "m103", "M103_Model.rbxm");
const PROBE = file("tests", "fixtures", "studio-json", "probe.rbxm");
const PROBE_XML = new TextEncoder().encode(writeXmlPlace(readRbx(PROBE)));

const FILES: Record<string, Uint8Array> = {
	"place.rbxl": PLACE,
	"Tiles.rbxm": TILES,
	// The same bytes under another name: nothing but the file's name tells them apart.
	"models/Tiles.rbxm": TILES,
	"models/Probe.rbxmx": PROBE_XML,
};

type Tree = {
	file: string;
	stamp: string;
	outline: { classes: string[]; nodes: [number, string, number, number][] };
	model?: { unread: string[]; copyOnly: boolean };
	unsaved?: boolean;
	diskChanged?: boolean;
	index?: number;
	backup?: string;
	copy?: string;
	undo?: Record<string, unknown>;
	scripts: Record<number, string>;
};

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function project(files: Record<string, Uint8Array>) {
	const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-models-"));
	roots.push(root);
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	for (const [name, bytes] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(root, name)), { recursive: true });
		await writeFile(path.join(root, name), bytes);
	}
	const session = new ApiSession({ checkPlaceEdits: true, checkPlaceEditsAfter: 600_000 });
	await session.openAt(root);
	const read = (name?: string) =>
		session.handle("GET", "/place", name ? { query: { file: name } } : {}) as Promise<Tree>;
	const post = <T = Tree>(route: string, body: object) =>
		session.handle("POST", route, { body }) as Promise<T>;
	const onDisk = async (name: string) => new Uint8Array(await readFile(path.join(root, name)));
	return { root, session, read, post, onDisk };
}

/** A document as plain data: its own ids, made at random as things are made, left out. */
function plain(doc: RbxDocument): unknown[] {
	const at = new Map(doc.instances.map((inst) => [inst as object, inst.name]));
	const each = (inst: RbxInstance): unknown => [
		inst.className,
		inst.name,
		Object.fromEntries(
			[...inst.props]
				.filter(([name]) => !["UniqueId", "HistoryId", "ScriptGuid"].includes(name))
				.sort(([a], [b]) => (a < b ? -1 : 1))
				.map(([name, { type, value }]) => [
					name,
					value instanceof Uint8Array
						? `${type}:${Buffer.from(value).toString("base64")}`
						: typeof value === "object" && value !== null && at.has(value)
							? `ref ${at.get(value)}`
							: typeof value === "bigint"
								? `${value}n`
								: value,
				]),
		),
		inst.children.map(each),
	];
	return doc.roots.map(each);
}

/** One file worked in as the page works in one: its version, and its own undo and redo. */
class Working {
	tree!: Tree;
	undo: Record<string, unknown>[] = [];
	redo: Record<string, unknown>[] = [];
	private readonly next: () => number;
	constructor(
		private readonly at: Awaited<ReturnType<typeof project>>,
		readonly name: string,
		seed: number,
	) {
		this.next = seeded(seed);
	}
	async open() {
		this.tree = await this.at.read(this.name);
		return this;
	}
	private async send(body: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
		const route = "raw" in body ? "/place/property" : "/place/instance";
		const answer = await this.at.post(route, { ...body, stamp: this.tree.stamp });
		expect(stampFile(answer.stamp)).toBe(this.name);
		this.tree = await this.at.read(this.name);
		expect(this.tree.stamp).toBe(answer.stamp);
		const back = answer.undo;
		return back && "raw" in back
			? { ...back, index: (answer as unknown as { instance: { index: number } }).instance.index }
			: back;
	}
	/** One change, an undo or a redo, by this file's own numbers. */
	async step(): Promise<void> {
		const { next } = this;
		const whole = (n: number) => Math.floor(next() * n);
		const { nodes } = this.tree.outline;
		const roll = next();
		if (roll < 0.25 && this.undo.length) {
			this.redo.push((await this.send(this.undo.pop()!))!);
			return;
		}
		if (roll < 0.32 && this.redo.length) {
			this.undo.push((await this.send(this.redo.pop()!))!);
			return;
		}
		const inside = nodes.flatMap(([, , parent], i) => (parent === -1 ? [] : [i]));
		if (inside.length === 0) return;
		const one = inside[whole(inside.length)];
		const top = nodes.findIndex(
			([cls, , parent]) => parent === -1 && this.tree.outline.classes[cls] === "Workspace",
		);
		const body: Record<string, unknown> =
			roll < 0.5
				? { index: one, property: "Name", value: `N${whole(1000)}` }
				: roll < 0.62
					? { kind: "add", index: next() < 0.5 ? top : one, className: "Part", name: "Made" }
					: roll < 0.72
						? { kind: "duplicate", index: one }
						: roll < 0.8
							? { kind: "delete", index: one, unlink: true }
							: roll < 0.9
								? { kind: "group", index: one, items: [one], className: "Folder" }
								: { kind: "move", index: one, parent: top };
		try {
			const route = "property" in body ? "/place/property" : "/place/instance";
			const answer = await this.at.post(route, { ...body, stamp: this.tree.stamp });
			expect(stampFile(answer.stamp)).toBe(this.name);
			this.tree = await this.at.read(this.name);
			const back = answer.undo;
			if (back)
				this.undo.push(
					"raw" in back
						? {
								...back,
								index: (answer as unknown as { instance: { index: number } }).instance.index,
							}
						: back,
				);
			this.redo = [];
		} catch (err) {
			if (!(err instanceof HttpError) || err.status >= 500) throw err;
		}
	}
	async save() {
		this.tree = await this.at.post("/place/save", { file: this.name, stamp: this.tree.stamp });
		expect(this.tree.file).toBe(this.name);
		expect(this.tree.unsaved).toBeUndefined();
	}
	async undoAll() {
		for (let step = this.undo.pop(); step; step = this.undo.pop()) await this.send(step);
	}
}

describe("a place and model files open at once", () => {
	it.each([3, 11, 58])(
		"each edited, undone and saved as if it were alone (%i)",
		async (seed) => {
			const together = await project(FILES);
			const names = Object.keys(FILES);
			const open = await Promise.all(
				names.map((name, i) => new Working(together, name, seed * 10 + i).open()),
			);
			const alone = await Promise.all(
				names.map(async (name, i) => {
					const by = name === "place.rbxl" ? FILES : { ...FILES, "place.rbxl": undefined! };
					if (name !== "place.rbxl") delete (by as Record<string, unknown>)["place.rbxl"];
					return new Working(await project(by), name, seed * 10 + i).open();
				}),
			);
			const next = seeded(seed);
			const held = { ...FILES };
			for (let turn = 0; turn < 45; turn++) {
				const k = Math.floor(next() * names.length);
				const save = next() < 0.12;
				for (const one of [open[k], alone[k]]) await (save ? one.save() : one.step());
				expect(open[k].tree.outline).toEqual(alone[k].tree.outline);
				expect(open[k].tree.unsaved).toBe(alone[k].tree.unsaved);
				if (save) held[names[k]] = await together.onDisk(names[k]);
				// Nothing but the file saved was written.
				for (const name of names) expect(await together.onDisk(name)).toEqual(held[name]);
			}
			for (const [i, one] of open.entries()) {
				await one.save();
				await alone[i].save();
				const made = readRbx(await together.onDisk(names[i]));
				expect(plain(made)).toEqual(
					plain(readRbx(new Uint8Array(await readFile(path.join(aloneRoot(alone[i]), names[i]))))),
				);
				expect(made.format).toBe(readRbx(FILES[names[i]]).format);
			}
		},
		120_000,
	);

	it("undone to the start, each is as its file has it, with nothing to save", async () => {
		const at = await project(FILES);
		const names = Object.keys(FILES).filter((name) => name !== "place.rbxl");
		const open = await Promise.all(names.map((name, i) => new Working(at, name, 90 + i).open()));
		const began = open.map((one) => one.tree.outline);
		for (let turn = 0; turn < 36; turn++) await open[turn % open.length].step();
		for (const [i, one] of open.entries()) {
			await one.undoAll();
			expect(one.tree.outline).toEqual(began[i]);
			const { data } = await at.post<{ data: Uint8Array }>("/model/bytes", {
				file: names[i],
				stamp: one.tree.stamp,
			});
			const ids = (from: Uint8Array) => plain(readRbx(from));
			expect(ids(data)).toEqual(ids(FILES[names[i]]));
			expect(await at.onDisk(names[i])).toEqual(FILES[names[i]]);
		}
	}, 30_000);

	it("a version of one file is no version of another", async () => {
		const at = await project(FILES);
		const [a, b] = [await at.read("Tiles.rbxm"), await at.read("models/Tiles.rbxm")];
		// The same bytes: the same fingerprint, and a stamp apart.
		expect(a.stamp.split(":")[1]).not.toBe("");
		expect(a.stamp).not.toBe(b.stamp);
		await expect(
			at.post("/place/save", { file: "Tiles.rbxm", stamp: b.stamp }),
		).rejects.toMatchObject({ status: 409 });
		await expect(
			at.post("/place/property", {
				file: "Tiles.rbxm",
				stamp: b.stamp,
				index: 1,
				property: "Name",
				value: "X",
			}),
		).rejects.toMatchObject({ status: 409 });
		// Without a stamp, a save of a model is refused; without a file, it is the place's.
		await expect(at.post("/place/save", { file: "Tiles.rbxm" })).rejects.toMatchObject({
			status: 400,
		});
		await at.post("/place/property", { stamp: b.stamp, index: 1, property: "Name", value: "Mine" });
		await at.post("/place/save", {});
		for (const [name, bytes] of Object.entries(FILES)) expect(await at.onDisk(name)).toEqual(bytes);
		expect((await at.read("Tiles.rbxm")).unsaved).toBeUndefined();
		expect((await at.read()).unsaved).toBeUndefined();
		expect((await at.read("models/Tiles.rbxm")).unsaved).toBe(true);
		// Nor one outside the project.
		await expect(at.read("../Tiles.rbxm")).rejects.toThrow();
	});

	it("letting one's edits go leaves the others'", async () => {
		const at = await project(FILES);
		for (const name of Object.keys(FILES)) {
			const tree = await at.read(name);
			const index = tree.outline.nodes.findIndex(([, , parent]) => parent !== -1);
			await at.post("/place/property", {
				stamp: tree.stamp,
				index,
				property: "Name",
				value: "Changed",
			});
		}
		await at.post("/place/revert", { file: "models/Tiles.rbxm" });
		const unsaved = async () =>
			(await Promise.all(Object.keys(FILES).map((name) => at.read(name)))).map(
				(tree) => tree.unsaved === true,
			);
		expect(await unsaved()).toEqual([true, true, false, true]);
		await at.post("/place/revert", {});
		expect(await unsaved()).toEqual([false, true, false, true]);
	});

	it("a model's scripts have no part in the place's links", async () => {
		const at = await project({ "place.rbxl": PLACE, "m.rbxm": M103 });
		const links = JSON.stringify({ version: 1, links: [] });
		await mkdir(path.join(at.root, ".roswaal"), { recursive: true });
		await writeFile(path.join(at.root, ".roswaal", "place.json"), links);
		const one = await new Working(at, "m.rbxm", 5).open();
		expect(one.tree.scripts).toEqual({});
		for (let i = 0; i < 30; i++) await one.step();
		await one.save();
		await at.post("/place/revert", { file: "m.rbxm" });
		expect(await readFile(path.join(at.root, ".roswaal", "place.json"), "utf8")).toBe(links);
	});
});

const aloneRoot = (one: Working) => (one as unknown as { at: { root: string } }).at.root;

describe("saving a model file", () => {
	const rename = async (at: Awaited<ReturnType<typeof project>>, name: string, value: string) => {
		const tree = await at.read(name);
		const index = tree.outline.nodes.findIndex(([, , parent]) => parent !== -1);
		await at.post("/place/property", { stamp: tree.stamp, index, property: "Name", value });
		return at.read(name);
	};
	const names = (bytes: Uint8Array) => readRbx(bytes).instances.map((inst) => inst.name);

	it("keeps the file as it was once, and the version on screen the same", async () => {
		const at = await project({ "a.rbxm": TILES });
		const tree = await rename(at, "a.rbxm", "One");
		const saved = await at.post("/place/save", { file: "a.rbxm", stamp: tree.stamp });
		expect(saved.stamp).toBe(tree.stamp);
		expect(await at.onDisk(saved.backup!)).toEqual(TILES);
		expect(saved.backup).toMatch(/^\.roswaal\/backups\/a\.\d+-\d+\.rbxm$/);
		expect(names(await at.onDisk("a.rbxm"))).toContain("One");
		const again = await rename(at, "a.rbxm", "Two");
		const second = await at.post("/place/save", { file: "a.rbxm", stamp: again.stamp });
		expect(second.backup).toBeUndefined();
		expect((await readdir(path.join(at.root, ".roswaal", "backups"))).length).toBe(1);
		// Read by a session that never had it open.
		const fresh = new ApiSession();
		await fresh.openAt(at.root);
		const seen = (await fresh.handle("GET", "/place", { query: { file: "a.rbxm" } })) as Tree;
		expect(seen.outline).toEqual(second.outline);
	});

	it("saves a copy beside it, and nothing over it", async () => {
		const at = await project({ "models/a.rbxmx": PROBE_XML });
		const tree = await rename(at, "models/a.rbxmx", "One");
		const save = () =>
			at.post("/place/save", { file: "models/a.rbxmx", stamp: tree.stamp, copy: true });
		expect((await save()).copy).toBe("models/a copy.rbxmx");
		expect((await save()).copy).toBe("models/a copy 2.rbxmx");
		expect(await at.onDisk("models/a.rbxmx")).toEqual(PROBE_XML);
		expect(names(await at.onDisk("models/a copy.rbxmx"))).toContain("One");
		expect((await at.read("models/a.rbxmx")).unsaved).toBe(true);
	});

	it("never writes over a file holding what is not read", async () => {
		const parts = readChunks(PROBE).map((chunk) => {
			if (chunk.name !== "PROP") return chunk.whole;
			const data = chunkData(chunk).slice();
			const at = 8 + data[4];
			if (text.decode(data.subarray(8, at)) !== "SourceAssetId") return chunk.whole;
			data[at] = 77;
			return sealChunk("PROP", data);
		});
		const bytes = new Uint8Array([...PROBE.subarray(0, 32), ...parts.flatMap((p) => [...p])]);
		const at = await project({ "new.rbxm": bytes });
		const { model } = await at.read("new.rbxm");
		expect(model?.copyOnly).toBe(true);
		expect(model?.unread.every((name) => name.endsWith(".SourceAssetId"))).toBe(true);
		const tree = await rename(at, "new.rbxm", "One");
		for (const overwrite of [false, true])
			await expect(
				at.post("/place/save", { file: "new.rbxm", stamp: tree.stamp, overwrite }),
			).rejects.toMatchObject({ status: 422, message: expect.stringContaining("SourceAssetId") });
		expect(await at.onDisk("new.rbxm")).toEqual(bytes);
		const { copy } = await at.post("/place/save", {
			file: "new.rbxm",
			stamp: tree.stamp,
			copy: true,
		});
		// The copy has them still, and is one written here: it can be saved over.
		const made = await at.read(copy);
		expect(made.model?.unread).toEqual(model?.unread);
		expect(made.model?.copyOnly).toBe(false);
		const two = await rename(at, copy!, "Two");
		await at.post("/place/save", { file: copy, stamp: two.stamp });
		expect(names(await at.onDisk(copy!))).toContain("Two");
		// Not by a session that did not write it.
		const fresh = new ApiSession();
		await fresh.openAt(at.root);
		const seen = (await fresh.handle("GET", "/place", { query: { file: copy } })) as Tree;
		expect(seen.model?.copyOnly).toBe(true);
	});

	it("asks where the file changed on disk, and writes it again where it is gone", async () => {
		const at = await project({ "a.rbxm": TILES });
		let tree = await rename(at, "a.rbxm", "One");
		await writeFile(path.join(at.root, "a.rbxm"), PROBE);
		tree = await at.read("a.rbxm");
		expect(tree).toMatchObject({ unsaved: true, diskChanged: true });
		const save = (more = {}) =>
			at.post("/place/save", { file: "a.rbxm", stamp: tree.stamp, ...more });
		await expect(save()).rejects.toMatchObject({
			details: { code: "place-changed-on-disk" },
		});
		expect(await at.onDisk("a.rbxm")).toEqual(PROBE);
		await rm(path.join(at.root, "a.rbxm"));
		expect(await at.read("a.rbxm")).toMatchObject({ unsaved: true, diskChanged: true });
		await expect(save()).rejects.toMatchObject({ status: 409 });
		await save({ overwrite: true });
		expect(names(await at.onDisk("a.rbxm"))).toContain("One");
		expect((await at.read("a.rbxm")).unsaved).toBeUndefined();
		await rm(path.join(at.root, "a.rbxm"));
		await expect(at.read("a.rbxm")).rejects.toMatchObject({ status: 404 });
	});

	it("does not save one with nothing in it, move or delete one with edits not saved", async () => {
		const at = await project({ "models/a.rbxm": PROBE });
		let tree = await at.read("models/a.rbxm");
		while (tree.outline.nodes.length > 1)
			tree = await at.post("/place/instance", { kind: "delete", stamp: tree.stamp, index: 1 });
		await expect(
			at.post("/place/save", { file: "models/a.rbxm", stamp: tree.stamp }),
		).rejects.toMatchObject({ status: 422 });
		for (const [route, body] of [
			["/script/move", { from: "models/a.rbxm", toDir: "" }],
			["/script/delete", { path: "models/a.rbxm" }],
			["/script/delete", { path: "models" }],
			["/entry/rename", { path: "models/a.rbxm", name: "b" }],
		] as const)
			await expect(at.post(route, body)).rejects.toMatchObject({ status: 409 });
		expect(await at.onDisk("models/a.rbxm")).toEqual(PROBE);
		// Let go, it can be: and keeps its ending where none is typed.
		await at.post("/place/revert", { file: "models/a.rbxm" });
		expect(await at.post("/entry/rename", { path: "models/a.rbxm", name: "b" })).toMatchObject({
			path: "models/b.rbxm",
		});
		expect((await at.read("models/b.rbxm")).file).toBe("models/b.rbxm");
	});

	it("says what is wrong with a file it cannot open", async () => {
		const at = await project({
			"empty.rbxm": new Uint8Array(0),
			"cut.rbxm": TILES.slice(0, 4000),
			"place.rbxl": PLACE,
			"really.rbxm": PLACE,
		});
		for (const [name, why] of [
			["empty.rbxm", /could not be read: the file is empty/],
			["cut.rbxm", /could not be read/],
			["really.rbxm", /a model does not/],
			["none.rbxm", /not there/],
		] as const)
			await expect(at.read(name)).rejects.toThrow(why);
		// The place beside them opens as ever.
		expect((await at.read()).file).toBe("place.rbxl");
	});
});

describe("a shape in a model file", () => {
	it("is made, read back and saved in that file, and not in the place", async () => {
		const at = await project({ "place.rbxl": PLACE, "a.rbxm": TILES, "b.rbxmx": PROBE_XML });
		const path = fitted(tidy(somePath(4)));
		for (const name of ["a.rbxm", "b.rbxmx"]) {
			const before = await at.read(name);
			const made = await at.post<Tree & { shapes: number[] }>("/place/instance", {
				...making(0, [path]),
				stamp: before.stamp,
			});
			expect(made.file).toBe(name);
			const read = () =>
				at.post<{ shapes: unknown[] }>("/place/shapes", {
					stamp: made.stamp,
					indexes: made.shapes,
				});
			expect((await read()).shapes).toMatchObject([{ shape: path, same: true }]);
			await at.post("/place/save", { file: name, stamp: made.stamp });
			const roots = readRbx(await at.onDisk(name)).roots.map((inst) => inst.name);
			expect(roots.at(-1)).toBe("Path 1");
			expect((await read()).shapes).toMatchObject([{ shape: path, same: true }]);
		}
		expect((await at.read()).unsaved).toBeUndefined();
		expect(await at.onDisk("place.rbxl")).toEqual(PLACE);
	});

	it("is at its top, one or many, with no Folder round them but one that was picked", async () => {
		const at = await project({ "place.rbxl": PLACE, "a.rbxm": TILES, "b.rbxmx": PROBE_XML });
		const [path, rope] = [4, 7].map((seed) => fitted(tidy(somePath(seed))));
		type Made = Tree & { shapes: number[] };
		for (const name of ["a.rbxm", "b.rbxmx"]) {
			const first = await at.read(name);
			const send = (stamp: string, body: object) =>
				at.post<Made>("/place/instance", { ...body, stamp });
			/** Each of what was made, and what it is in. */
			const where = ({ shapes, outline: { nodes } }: Made) =>
				shapes.map((row) => [nodes[row][1], nodes[row][2]]);
			const two = await send(first.stamp, making(0, [path, rope]));
			expect(where(two)).toEqual([
				["Path 1", 0],
				["Path 2", 0],
			]);
			await at.post("/place/save", { file: name, stamp: two.stamp });
			const roots = readRbx(await at.onDisk(name)).roots;
			expect(roots.slice(-2).map((inst) => [inst.className, inst.name])).toEqual([
				["Model", "Path 1"],
				["Model", "Path 2"],
			]);
			// One of them made again, with another drawn beside it.
			const more = await send(two.stamp, making(0, [path, rope], { replaces: [two.shapes[0]] }));
			expect(where(more)).toEqual([
				["Path 1", 0],
				["Path 3", 0],
			]);
			let last = await send(more.stamp, more.undo as object);
			expect(last.outline).toEqual(two.outline);
			last = await send(last.stamp, two.undo as object);
			expect(last.outline).toEqual(first.outline);
			// A Folder in it that is picked has them.
			const added = await send(last.stamp, {
				kind: "add",
				index: 0,
				className: "Folder",
				name: "Garden",
			});
			const garden = added.index as number;
			expect(shapesParent(added.outline as never, [garden])).toBe(garden);
			expect(shapesParent(added.outline as never, [0])).toBeUndefined();
			const inside = await send(added.stamp, making(garden, [path, rope]));
			const { nodes } = inside.outline;
			expect(where(inside).map(([, up]) => nodes[up as number][1])).toEqual(["Garden", "Garden"]);
			expect(nodes.some(([, own]) => own === "Shapes")).toBe(false);
		}
	});
});

describe("a model file's scene", () => {
	const scene = (at: Awaited<ReturnType<typeof project>>, stamp: string, since = "") =>
		at.session.handle("GET", "/place/scene", { query: { stamp, since } }) as Promise<{
			patch?: true;
			kinds: { block: { count: number } };
			lighting: object;
		}>;

	it("is its parts in Isolate's light, and never another file's with what changed", async () => {
		const at = await project(FILES);
		const [place, a, b] = [
			await at.read(),
			await at.read("Tiles.rbxm"),
			await at.read("models/Tiles.rbxm"),
		];
		expect((await scene(at, place.stamp)).lighting).not.toEqual(isolateLight());
		const first = await scene(at, a.stamp, place.stamp);
		expect(first.patch).toBeUndefined();
		expect(first.lighting).toEqual(isolateLight());
		expect(first.kinds.block.count).toBeGreaterThan(10);
		// The same outline, and the same bytes: still another file.
		expect((await scene(at, b.stamp, a.stamp)).patch).toBeUndefined();
		const index = a.outline.nodes.findIndex(([, , parent]) => parent !== -1);
		const changed = (await at.session.handle("POST", "/place/property", {
			query: { scene: b.stamp },
			body: { stamp: a.stamp, index, property: "Name", value: "X" },
		})) as { stamp: string; carried?: { scene: { patch?: true } } };
		expect(changed.carried?.scene.patch).toBeUndefined();
		expect((await scene(at, changed.stamp, a.stamp)).patch).toBe(true);
	});
});

describe("a model file brought into the project", () => {
	it("is kept in models/ once, and is what was given", async () => {
		const at = await project({});
		const add = (fileName: string, data: Uint8Array) =>
			at.post<{ file: string }>("/model/add", { fileName, data });
		expect(await add("Tree.rbxm", TILES)).toEqual({ file: "models/Tree.rbxm" });
		expect(await add("Tree.rbxm", TILES)).toEqual({ file: "models/Tree.rbxm" });
		expect(await add("Tree.rbxm", PROBE)).toEqual({ file: "models/Tree 2.rbxm" });
		expect(await at.onDisk("models/Tree.rbxm")).toEqual(TILES);
		await expect(add("Tree.rbxl", TILES)).rejects.toThrow(/not a model/);
		await expect(add("Bad.rbxm", TILES.slice(0, 900))).rejects.toMatchObject({ status: 422 });
		expect((await add('../../x:y"?.rbxm', PROBE)).file).toBe("models/x-y-.rbxm");
		expect((await readdir(path.join(at.root, "models"))).sort()).toEqual([
			"Tree 2.rbxm",
			"Tree.rbxm",
			"x-y-.rbxm",
		]);
	});
});
