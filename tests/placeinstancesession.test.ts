/**
 * The place a session keeps through instance changes: after an instance is
 * added, deleted, duplicated, moved or put back, the document is the one it
 * had, with the change made on it, and not a new reading of the place. Held
 * here to such a reading after every change, undone and redone, with
 * properties changed between; and let go, the place left as it was, when
 * what was written is wrong, when a change is made while another waits, and
 * when the document had come to differ from the place.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

/** The wait a first edit makes before it is kept, held where a test asks: see `placeinplace.test.ts`. */
const links = vi.hoisted(() => ({ held: null as (() => void)[] | null }));
vi.mock("../src/server/place.js", async (original) => {
	const real = await original<typeof import("../src/server/place.js")>();
	return {
		...real,
		readLinksText: async (...args: Parameters<typeof real.readLinksText>) => {
			const { held } = links;
			if (held) await new Promise<void>((release) => held.push(release));
			return real.readLinksText(...args);
		},
	};
});

/** A fault in what a class is written as, where a test asks for one. */
type ClassChunks = { inst: Uint8Array; props: Uint8Array[] };
const fault = vi.hoisted(() => ({
	make: null as ((className: string, chunks: ClassChunks) => ClassChunks) | null,
}));
vi.mock("../src/core/rbx/serialize.js", async (original) => {
	const real = await original<typeof import("../src/core/rbx/serialize.js")>();
	return {
		...real,
		classChunks: (...args: Parameters<typeof real.classChunks>) => {
			const chunks = real.classChunks(...args);
			return fault.make ? fault.make(args[1], chunks) : chunks;
		},
	};
});

import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { fingerprint } from "../src/core/rbx/browse.js";
import { sealChunk, u32 } from "../src/core/rbx/chunks.js";
import { documentDifference } from "../src/core/rbx/compare.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { lz4Decompress } from "../src/core/rbx/lz4.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { HttpError } from "../src/server/errors.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";
import { plain, seeded } from "./placeedits.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const studio = () => new Uint8Array(readFileSync(M103));

/** A place as Roswaal writes one: a Model of parts, a part beside it, and a reference to one. */
function written(): Uint8Array {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const make = (className: string, name: string, parent: RbxInstance, more: [string, Prop][]) => {
		const inst: RbxInstance = {
			className,
			name,
			parent,
			children: [],
			service: false,
			props: new Map<string, Prop>([
				["Name", { type: "String", value: utf8.encode(name) }],
				...more,
			]),
		};
		parent.children.push(inst);
		doc.instances.push(inst);
		return inst;
	};
	const part = (name: string, parent: RbxInstance, x: number) =>
		make("Part", name, parent, [
			["CFrame", { type: "CFrame", value: { position: [x, 1, 0], rotation: IDENTITY } }],
			["size", { type: "Vector3", value: [2, 2, 2] }],
			["Transparency", { type: "Float32", value: 0 }],
		]);
	const crates = make("Model", "Crates", ws, []);
	const crate = part("Crate", crates, 0);
	part("Barrel", crates, 4);
	part("Chest", ws, 8);
	make("ObjectValue", "ToCrate", ws, [["Value", { type: "Ref", value: crate }]]);
	return writeBinaryPlace(doc);
}

type Tree = {
	stamp: string;
	outline: { classes: string[]; nodes: [number, string, number, number][] };
	unsaved?: boolean;
	index?: number;
	undo?: Record<string, unknown>;
};

/** What the session keeps, which no route shows. */
const inside = (session: ApiSession) =>
	session as unknown as {
		place: LoadedPlace | null;
		unsaved: Map<string, { bytes: Uint8Array; stamp: string }>;
		pendingCheck: object | null;
		drift: string | null;
		checkKept(): void;
	};

let root = "";
afterEach(async () => {
	links.held = null;
	fault.make = null;
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

async function open(bytes: Uint8Array, checkPlaceEdits = true) {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-instances-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), bytes);
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	// The check a canary build makes, run by the test and not by a timer.
	const session = new ApiSession({ checkPlaceEdits, checkPlaceEditsAfter: 600_000 });
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Tree;
	const at = (t: Tree, name: string) => t.outline.nodes.findIndex(([, n]) => n === name);
	const post = (route: string, body: object) =>
		session.handle("POST", route, { body }) as Promise<Tree>;
	const bytesNow = async () =>
		[...inside(session).unsaved.values()][0]?.bytes ??
		new Uint8Array(await readFile(path.join(root, "place.rbxl")));
	/** Holds the document the session keeps to a reading of the place as it now is. */
	const inStep = async () => {
		const now = await bytesNow();
		const tree = (await session.handle("GET", "/place")) as Tree;
		const kept = inside(session).place;
		expect(kept?.stamp).toBe(`place.rbxl:${fingerprint(now)}`);
		expect(tree.stamp).toBe(kept?.stamp);
		const read = readRbx(now);
		expect(documentDifference(kept!.doc, read)).toBeUndefined();
		expect(plain(kept!.doc)).toEqual(plain(read));
		// Its index of the instances is the outline's order, each once.
		expect(kept!.order).toHaveLength(tree.outline.nodes.length);
		kept!.order.forEach((inst, i) => {
			expect(kept!.index.get(inst)).toBe(i);
			expect(inst.name).toBe(tree.outline.nodes[i][1]);
		});
		return tree;
	};
	return { session, tree, at, post, bytesNow, inStep };
}

/** A change the place would not take is a 4xx; anything else is a failure of the session. */
async function attempt<T>(change: () => Promise<T>): Promise<T | undefined> {
	try {
		return await change();
	} catch (err) {
		if (err instanceof HttpError && err.status >= 400 && err.status < 500) return undefined;
		throw err;
	}
}

describe("the document a session keeps through instance changes", () => {
	for (const [name, make] of [
		["a place Studio saved", studio],
		["a place Roswaal wrote", written],
	] as const)
		it(`is the one it had, and a reading of the place, after every change: ${name}`, async () => {
			const { session, tree, post, inStep, bytesNow } = await open(make());
			const next = seeded(23);
			const whole = (span: number) => Math.floor(next() * span);
			let now = tree;
			const done: Record<string, unknown>[] = [];
			const undone: Record<string, unknown>[] = [];
			const made: Record<string, number> = {};
			const classOf = (i: number) => now.outline.classes[now.outline.nodes[i][0]];
			const any = (fits: (i: number) => boolean) => {
				const all = now.outline.nodes.flatMap((_, i) => (fits(i) ? [i] : []));
				return all[whole(all.length)];
			};
			const loose = (i: number) => now.outline.nodes[i][2] !== -1;

			const change = async (kind: string, body: Record<string, unknown>) => {
				const doc = inside(session).place?.doc;
				const answer = await attempt(() => post("/place/instance", { stamp: now.stamp, ...body }));
				if (answer) {
					// The document the session had, the change made on it: the place is not read again.
					expect(inside(session).place?.doc).toBe(doc);
					made[kind] = (made[kind] ?? 0) + 1;
					// A canary build's check of the document kept finds nothing.
					expect(inside(session).pendingCheck).not.toBeNull();
					inside(session).checkKept();
					expect(inside(session).drift).toBeNull();
					expect(inside(session).place?.doc).toBe(doc);
				}
				now = await inStep();
				return answer;
			};
			const edit = async () => {
				const index = any((i) => classOf(i) === "Part");
				if (index === undefined) return;
				const doc = inside(session).place?.doc;
				const faded = next() < 0.5;
				const answer = await attempt(() =>
					post("/place/property", {
						stamp: now.stamp,
						index,
						property: faded ? "Transparency" : "CFrame",
						value: faded ? next() : { position: [whole(50), whole(50), whole(50)] },
					}),
				);
				if (answer) made.property = (made.property ?? 0) + 1;
				expect(inside(session).place?.doc).toBe(doc);
				now = await inStep();
			};

			for (let i = 0; i < 90; i++) {
				const roll = next();
				let answer: Tree | undefined;
				if (undone.length && next() < 0.4) {
					answer = await change("redo", undone.pop() as Record<string, unknown>);
					if (answer?.undo) done.push(answer.undo);
					continue;
				}
				if (roll < 0.25)
					answer = await change("add", {
						kind: "add",
						index: any(() => true),
						className: ["Part", "Model", "Folder", "Script", "Attachment", "ObjectValue"][whole(6)],
						name: `New${i}`,
					});
				else if (roll < 0.4) answer = await change("delete", { kind: "delete", index: any(loose) });
				else if (roll < 0.46)
					answer = await change("duplicate", { kind: "duplicate", index: any(loose) });
				else if (roll < 0.53) {
					const items = Array.from({ length: 1 + whole(3) }, () => any(loose));
					const className = next() < 0.5 ? "Model" : "Folder";
					answer = await change("group", { kind: "group", index: items[0], items, className });
				} else if (roll < 0.59) {
					const index = any((i) => ["Model", "Folder"].includes(classOf(i)));
					if (index !== undefined)
						answer = await change("ungroup", { kind: "ungroup", index, items: [index] });
				} else if (roll < 0.64)
					answer = await change("move", {
						kind: "move",
						index: any(loose),
						parent: any(() => true),
					});
				else if (roll < 0.82) {
					const last = done.pop();
					if (last) {
						answer = await change("undo", last);
						if (answer?.undo) undone.push(answer.undo);
					}
					continue;
				} else {
					await edit();
					continue;
				}
				if (answer?.undo) {
					done.push(answer.undo);
					undone.length = 0;
				}
			}
			while (done.length) await change("undo", done.pop() as Record<string, unknown>);
			for (const kind of [
				"add",
				"delete",
				"duplicate",
				"move",
				"group",
				"ungroup",
				"undo",
				"redo",
				"property",
			])
				expect(made[kind] ?? 0, kind).toBeGreaterThan(0);

			// Saved: the edits are read whole and held to the document, and are the file.
			const edits = await bytesNow();
			await post("/place/save", {});
			expect(new Uint8Array(await readFile(path.join(root, "place.rbxl")))).toEqual(edits);
			await inStep();
		}, 120_000);

	it("is kept through names changed between the changes, and a save", async () => {
		const { session, tree, at, post, inStep } = await open(written());
		const doc = inside(session).place?.doc;
		let now = await post("/place/instance", {
			stamp: tree.stamp,
			kind: "duplicate",
			index: at(tree, "Crate"),
		});
		// A name is a value of the class just written, and what the outline orders by.
		for (const [from, to] of [
			["Barrel", "Zebra"],
			["Chest", "Aardvark"],
		]) {
			await post("/place/property", {
				stamp: now.stamp,
				index: at(now, from),
				property: "Name",
				value: to,
			});
			now = await inStep();
			expect(at(now, to)).toBeGreaterThan(-1);
		}
		const copied = await post("/place/instance", {
			stamp: now.stamp,
			kind: "duplicate",
			index: at(now, "Zebra"),
		});
		now = await inStep();
		expect(now.outline.nodes.filter(([, n]) => n === "Zebra")).toHaveLength(2);
		const deleted = await post("/place/instance", {
			stamp: now.stamp,
			kind: "delete",
			index: at(now, "Aardvark"),
		});
		now = await inStep();
		// Saved, the place is the file's bytes, read anew: and the document is kept through that too.
		await post("/place/save", {});
		now = await inStep();
		for (const made of [deleted, copied]) {
			await post("/place/instance", { stamp: now.stamp, ...made.undo });
			now = await inStep();
		}
		expect(now.outline.nodes.filter(([, n]) => n === "Zebra")).toHaveLength(1);
		expect(at(now, "Aardvark")).toBeGreaterThan(-1);
		expect(inside(session).place?.doc).toBe(doc);
	});

	it("is kept through a change the place would not take, which touched nothing", async () => {
		const { session, tree, at, post, inStep } = await open(written());
		const doc = inside(session).place?.doc;
		for (const body of [
			{ kind: "add", index: at(tree, "Workspace"), className: "NoSuchClass", name: "X" },
			{ kind: "add", index: at(tree, "Workspace"), className: "Workspace", name: "X" },
			{ kind: "delete", index: at(tree, "Workspace") },
			{ kind: "move", index: at(tree, "Crates"), parent: at(tree, "Crate") },
		]) {
			const failed = await post("/place/instance", { stamp: tree.stamp, ...body }).catch(
				(err: unknown) => err,
			);
			expect(failed).toBeInstanceOf(HttpError);
			expect((failed as HttpError).status).toBe(422);
			expect(inside(session).place?.doc).toBe(doc);
			expect(inside(session).unsaved.size).toBe(0);
		}
		expect((await inStep()).stamp).toBe(tree.stamp);
	});
});

/** A sealed chunk with its payload put through `change`. */
function resealed(chunk: Uint8Array, change: (data: Uint8Array) => Uint8Array): Uint8Array {
	const name = String.fromCharCode(...chunk.subarray(0, 4)).replace(/\0+$/, "");
	const data = lz4Decompress(chunk.subarray(16), u32(chunk, 8));
	return sealChunk(name, change(data));
}

/** Where a PROP chunk's values start, and the name of its property. */
function column(chunk: Uint8Array): { stored: string; at: number; data: Uint8Array } {
	const data = lz4Decompress(chunk.subarray(16), u32(chunk, 8));
	const length = u32(data, 4);
	return { stored: new TextDecoder().decode(data.subarray(8, 8 + length)), at: 9 + length, data };
}

/** Each way a class of parts might be written wrong. */
const FAULTS: [string, (chunks: ClassChunks) => ClassChunks][] = [
	[
		"a value of an instance it had",
		(chunks) => ({
			...chunks,
			props: chunks.props.map((chunk) =>
				column(chunk).stored === "Name"
					? resealed(chunk, (data) => {
							// The first name's first letter.
							data[column(chunk).at + 4] ^= 1;
							return data;
						})
					: chunk,
			),
		}),
	],
	[
		"a value of the new instance",
		(chunks) => ({
			...chunks,
			props: chunks.props.map((chunk) =>
				column(chunk).stored === "Transparency"
					? resealed(chunk, (data) => {
							// The last instance's place in the last plane of the floats.
							data[data.length - 1] ^= 2;
							return data;
						})
					: chunk,
			),
		}),
	],
	[
		"a position",
		(chunks) => ({
			...chunks,
			props: chunks.props.map((chunk) =>
				column(chunk).stored === "CFrame"
					? resealed(chunk, (data) => {
							data[data.length - 2] ^= 0x10;
							return data;
						})
					: chunk,
			),
		}),
	],
	[
		"a column left out",
		(chunks) => ({ ...chunks, props: chunks.props.filter((c) => column(c).stored !== "size") }),
	],
	[
		"a column cut short",
		(chunks) => ({
			...chunks,
			props: chunks.props.map((chunk) =>
				column(chunk).stored === "size"
					? resealed(chunk, (data) => data.subarray(0, data.length - 3))
					: chunk,
			),
		}),
	],
	[
		"the instances it lists",
		(chunks) => ({
			...chunks,
			inst: resealed(chunks.inst, (data) => {
				data[data.length - 1] ^= 2;
				return data;
			}),
		}),
	],
];

describe("an instance change written wrong", () => {
	for (const [name, wrong] of FAULTS)
		it(`is refused, the document let go and the place left as it was: ${name}`, async () => {
			const { session, tree, at, post, bytesNow, inStep } = await open(written());
			// A change made well first: the place has edits, and a document kept through them.
			let now = await post("/place/instance", {
				stamp: tree.stamp,
				kind: "add",
				index: at(tree, "Workspace"),
				className: "Folder",
				name: "Added",
			});
			const doc = inside(session).place?.doc;
			const before = await bytesNow();
			const copy = () =>
				post("/place/instance", { stamp: now.stamp, kind: "duplicate", index: at(now, "Crate") });

			fault.make = (className, chunks) => (className === "Part" ? wrong(chunks) : chunks);
			const failed = await copy().catch((err: unknown) => err);
			fault.make = null;
			expect(failed).toBeInstanceOf(HttpError);
			expect((failed as HttpError).status).toBe(422);
			expect((failed as Error).message).toMatch(/did not read back as written|damaged|chunk ends/);
			// The document it was made on is no longer the session's, and the edits are as they were.
			expect(inside(session).place).toBeNull();
			expect(await bytesNow()).toBe(before);
			now = await inStep();
			expect(inside(session).place?.doc).not.toBe(doc);
			expect(now.outline.nodes.filter(([, n]) => n === "Crate")).toHaveLength(1);
			// Made again without the fault, from the place read again.
			now = await copy();
			expect(now.outline.nodes.filter(([, n]) => n === "Crate")).toHaveLength(2);
			await inStep();
		});
});

describe("an instance change made while another request waits", () => {
	it("answers the place as it was until the change is kept, and never the document half changed", async () => {
		const { session, tree, at, post, inStep } = await open(written());
		const doc = inside(session).place?.doc;
		// The first edit to the place waits for the links file before it is kept.
		links.held = [];
		const adding = post("/place/instance", {
			stamp: tree.stamp,
			kind: "add",
			index: at(tree, "Crates"),
			className: "Part",
			name: "Added",
		});
		await vi.waitFor(() => expect(links.held).toHaveLength(1));
		// Meanwhile the place is the one it was, read anew: not the document being changed.
		expect(inside(session).place).toBeNull();
		const meanwhile = (await session.handle("GET", "/place")) as Tree;
		expect(meanwhile.stamp).toBe(tree.stamp);
		expect(meanwhile.outline).toEqual(tree.outline);
		expect(inside(session).place?.doc).not.toBe(doc);
		expect(plain(inside(session).place!.doc)).toEqual(plain(readRbx(written())));
		const [release] = links.held ?? [];
		links.held = null;
		release();
		const added = await adding;
		expect(added.outline.nodes.some(([, n]) => n === "Added")).toBe(true);
		// Kept: the document it was made on, now the reading of the place written.
		expect(inside(session).place?.doc).toBe(doc);
		expect((await inStep()).stamp).toBe(added.stamp);
	});

	it("keeps one of two made at once, and a document that is its place", async () => {
		for (const other of ["instance", "property"] as const)
			for (const order of ["as they came", "last first"] as const) {
				const { tree, at, post, bytesNow, inStep } = await open(written());
				links.held = [];
				const made = [
					post("/place/instance", {
						stamp: tree.stamp,
						kind: "duplicate",
						index: at(tree, "Crates"),
					}),
					other === "instance"
						? post("/place/instance", {
								stamp: tree.stamp,
								kind: "delete",
								index: at(tree, "Chest"),
							})
						: post("/place/property", {
								stamp: tree.stamp,
								index: at(tree, "Chest"),
								property: "Transparency",
								value: 0.5,
							}),
				];
				await vi.waitFor(() => expect(links.held).toHaveLength(2));
				const held =
					order === "last first" ? [...(links.held ?? [])].reverse() : (links.held ?? []);
				links.held = null;
				held[0]();
				const ahead = await Promise.race(made.map((answer, i) => answer.then(() => i)));
				held[1]();
				const answers = await Promise.all(made);
				const now = await inStep();
				// The last to be kept is the place; the other's change is not in it.
				expect(now.stamp).toBe(answers[1 - ahead].stamp);
				const read = readRbx(await bytesNow());
				const copied = read.instances.filter((i) => i.name === "Crates").length === 2;
				const chest = read.instances.find((i) => i.name === "Chest");
				const second =
					other === "instance" ? !chest : chest?.props.get("Transparency")?.value === 0.5;
				expect([copied, second]).toEqual(ahead === 0 ? [false, true] : [true, false]);
				// And the session goes on from there.
				await post("/place/instance", {
					stamp: now.stamp,
					kind: "duplicate",
					index: at(now, "Barrel"),
				});
				await inStep();
				await rm(root, { recursive: true, force: true });
			}
	});
});

describe("a document that had come to differ from the place", () => {
	/** A session whose document says a Barrel is see-through, which its place does not. */
	async function drifted(checkPlaceEdits: boolean) {
		const opened = await open(written(), checkPlaceEdits);
		const { session, tree, at } = opened;
		const barrel = inside(session).place!.order[at(tree, "Barrel")];
		barrel.props.set("Transparency", { type: "Float32", value: 0.5 });
		return opened;
	}
	const barrelIn = (bytes: Uint8Array) =>
		readRbx(bytes)
			.instances.find((i) => i.name === "Barrel")
			?.props.get("Transparency")?.value;

	it("is not written into the place by a change that writes its class again", async () => {
		const { session, tree, at, post, bytesNow, inStep } = await drifted(false);
		const doc = inside(session).place?.doc;
		const now = await post("/place/instance", {
			stamp: tree.stamp,
			kind: "duplicate",
			index: at(tree, "Crate"),
		});
		// The parts were written from the place, not from the document: found, and let go.
		expect(barrelIn(await bytesNow())).toBe(0);
		expect(inside(session).place?.doc).not.toBe(doc);
		expect((await inStep()).stamp).toBe(now.stamp);
	});

	it("is found by a canary build's check after a change that left its class alone, and said at the next", async () => {
		const { session, tree, at, post, bytesNow, inStep } = await drifted(true);
		const doc = inside(session).place?.doc;
		expect(doc).toBeDefined();
		const add = (stamp: string) =>
			post("/place/instance", {
				stamp,
				kind: "add",
				index: at(tree, "Workspace"),
				className: "Folder",
				name: "Added",
			});
		const added = await add(tree.stamp);
		// No part was written: the document is kept, and the place has what it had.
		expect(inside(session).place?.doc).toBe(doc);
		expect(barrelIn(await bytesNow())).toBe(0);
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		inside(session).checkKept();
		expect(errors).toHaveBeenCalledWith(expect.stringMatching(/Barrel\.Transparency/));
		errors.mockRestore();
		expect(inside(session).place).toBeNull();
		// The next instance change is refused once, saying why, and then goes through.
		const failed = await add(added.stamp).catch((err: unknown) => err);
		expect(failed).toBeInstanceOf(Error);
		expect(failed).not.toBeInstanceOf(HttpError);
		expect((failed as Error).message).toMatch(/differed in Barrel\.Transparency/);
		await expect(add(added.stamp)).resolves.toBeDefined();
		await inStep();
	});
});
