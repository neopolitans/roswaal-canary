/**
 * The place a session keeps while it is edited: after a property change the
 * document is the one it had, with the value written set in it, and not a new
 * reading of the place. Held here to such a reading after every kind of
 * change, with the changes that still read the place between them; and the
 * 3D view's scene, two edits at once, and the check a canary build makes.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The wait a first edit makes before it is kept -- for the links file, read
 * to put back at a discard -- held where a test asks, so that two edits made
 * at once are kept in an order the test chooses.
 */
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

import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { fingerprint, type PlaceInstanceInfo } from "../src/core/rbx/browse.js";
import { documentDifference } from "../src/core/rbx/compare.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { type EditKind, type PropertyEdit, takeReadBack } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { HttpError } from "../src/server/errors.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";
import { plain, seeded } from "./placeedits.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const studio = () => new Uint8Array(readFileSync(M103));

/** A place as Roswaal writes one: parts that lack most of what Studio keeps for one. */
function written(): Uint8Array {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	for (const [name, x] of [
		["Crate", 0],
		["Barrel", 4],
		["Chest", 8],
	] as const) {
		const part: RbxInstance = {
			className: "Part",
			name,
			parent: ws,
			children: [],
			service: false,
			props: new Map<string, Prop>([
				["Name", { type: "String", value: utf8.encode(name) }],
				["CFrame", { type: "CFrame", value: { position: [x, 1, 0], rotation: IDENTITY } }],
				["size", { type: "Vector3", value: [2, 2, 2] }],
				["Transparency", { type: "Float32", value: 0 }],
			]),
		};
		ws.children.push(part);
		doc.instances.push(part);
	}
	return writeBinaryPlace(doc);
}

type Tree = {
	stamp: string;
	outline: { classes: string[]; nodes: [number, string, number, number][] };
	unsaved?: boolean;
	index?: number;
	undo?: Record<string, unknown>;
};
type Written = { stamp: string; instance: PlaceInstanceInfo; undo?: Record<string, unknown> };

/** What the session keeps, which no route shows: the place parsed, and the edits not saved. */
const inside = (session: ApiSession) =>
	session as unknown as {
		place: LoadedPlace | null;
		unsaved: Map<string, { bytes: Uint8Array; stamp: string }>;
		pendingCheck: object | null;
		checkKept(): void;
	};

let root = "";
afterEach(async () => {
	links.held = null;
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

async function open(bytes: Uint8Array, checkPlaceEdits = true, checkPlaceEditsAfter = 0) {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-inplace-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), bytes);
	await mkdir(path.join(root, ".roswaal"), { recursive: true });
	const session = new ApiSession({ checkPlaceEdits, checkPlaceEditsAfter });
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Tree;
	const at = (t: Tree, name: string) => t.outline.nodes.findIndex(([, n]) => n === name);
	const post = (route: string, body: object) => session.handle("POST", route, { body });
	/** The place as the session has it: its edits not saved, or the file. */
	const bytesNow = async () =>
		[...inside(session).unsaved.values()][0]?.bytes ??
		new Uint8Array(await readFile(path.join(root, "place.rbxl")));
	/** Holds the document the session keeps to a reading of the place as it now is. */
	const inStep = async () => {
		const now = await bytesNow();
		const tree = (await session.handle("GET", "/place")) as Tree;
		const kept = inside(session).place;
		// The edits' own stamp, which a re-reading makes new (see heldToKept), or the file's.
		const held = [...inside(session).unsaved.values()][0];
		expect(kept?.stamp).toBe(held?.stamp ?? `place.rbxl:${fingerprint(now)}`);
		expect(kept?.stamp.startsWith(`place.rbxl:${fingerprint(now)}`)).toBe(true);
		expect(tree.stamp).toBe(kept?.stamp);
		const read = readRbx(now);
		expect(documentDifference(kept!.doc, read)).toBeUndefined();
		// And by a comparison that is not the session's own.
		expect(plain(kept!.doc)).toEqual(plain(read));
		return tree;
	};
	return { session, tree, at, post, bytesNow, inStep };
}

/** A value for `edit`, as Properties would send it. */
function inputFor(edit: PropertyEdit, next: () => number, instances: number): unknown {
	const whole = (span: number) => Math.floor(next() * span);
	const real = (span: number) => (next() - 0.5) * span;
	switch (edit.kind) {
		case "bool":
			return !(edit.value as boolean);
		case "int":
			return whole(2001) - 1000;
		case "number":
			return real(100);
		case "string":
			return `${edit.stored === "Name" ? "Named" : "text "}${whole(1000)}`;
		case "enum":
			return edit.items![whole(edit.items!.length)].value;
		case "color":
			return [whole(256), whole(256), whole(256)];
		case "brickcolor":
			return 1 + whole(1032);
		case "vector": {
			const v = edit.fields!.map((_, i) => (edit.whole?.[i] ? whole(201) - 100 : real(50)));
			return edit.fields![0] === "Min" ? v.sort((a, b) => a - b) : v;
		}
		case "cframe":
			return {
				position: [real(100), real(100), real(100)],
				...(next() < 0.5 ? { orientation: [real(180), real(360), real(360)] } : {}),
			};
		case "ref":
			return next() < 0.3 ? null : whole(instances);
		case "flags":
			return whole(1 << edit.fields!.length);
		case "gradient":
		case "curve": {
			// 2 to 20 keypoints, some at one time.
			const times = Array.from({ length: whole(19) }, () => whole(11) / 10).sort((a, b) => a - b);
			return [0, ...times, 1].map((t) =>
				edit.kind === "gradient" ? [t, next(), next(), next(), 0] : [t, real(20), next()],
			);
		}
	}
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

describe("the document a session keeps through property changes", () => {
	it("is a reading of the place after every kind of change, undone and redone", async () => {
		const { session, tree, post, inStep } = await open(studio());
		const next = seeded(11);
		const count = tree.outline.nodes.length;
		let stamp = tree.stamp;
		const kinds = new Set<EditKind>();
		const info = async (index: number) =>
			(await session.handle("GET", "/place/instance", {
				query: { stamp, index: String(index) },
			})) as PlaceInstanceInfo;
		const change = async (index: number, edit: PropertyEdit) => {
			const doc = inside(session).place?.doc;
			const made = await attempt(
				() =>
					post("/place/property", {
						stamp,
						index,
						property: edit.stored,
						value: inputFor(edit, next, count),
					}) as Promise<Written>,
			);
			if (!made) return;
			kinds.add(edit.kind);
			stamp = made.stamp;
			// The same document, not another reading: and still a reading of the place.
			expect(inside(session).place?.doc).toBe(doc);
			await inStep();
			if (!made.undo || next() < 0.4) return;
			const undone = (await post("/place/property", { stamp, index, ...made.undo })) as Written;
			stamp = undone.stamp;
			await inStep();
			if (next() < 0.5) return;
			stamp = ((await post("/place/property", { stamp, index, ...undone.undo })) as Written).stamp;
			await inStep();
		};
		// One of every kind the place has a property of, then whatever comes.
		const editable: [number, PropertyEdit][] = [];
		for (let index = 0; index < count; index++)
			for (const p of (await info(index)).properties)
				if (p.edit && !p.edit.attribute) editable.push([index, p.edit]);
		const all: EditKind[] = [
			"bool",
			"int",
			"number",
			"string",
			"enum",
			"color",
			"brickcolor",
			"vector",
			"cframe",
			"ref",
		];
		for (const kind of all) {
			const of = editable.filter(([, edit]) => edit.kind === kind);
			expect(of.length, `the place has a ${kind} to change`).toBeGreaterThan(0);
			// A few, as a reference or an enum may be one the place will not take.
			for (let tries = 0; tries < 12 && !kinds.has(kind); tries++)
				await change(...of[Math.floor(next() * of.length)]);
		}
		expect([...kinds].sort()).toEqual([...all].sort());
		for (let i = 0; i < 60; i++) {
			const [index, was] = editable[Math.floor(next() * editable.length)];
			// As it is now: a value changed above is not the one first read.
			const edit = (await info(index)).properties.find((p) => p.edit?.stored === was.stored)?.edit;
			if (edit) await change(index, edit);
		}
	}, 60_000);

	it("is a reading of the place through a rename, a drag, tags, attributes and a save", async () => {
		const { session, tree, at, post, inStep } = await open(written());
		let now = tree;
		const kept = () => inside(session).place;
		const crate = () => at(now, "Crate");

		// A property the file keeps: the document stays, the outline with it.
		const first = kept()!;
		const faded = (await post("/place/property", {
			stamp: now.stamp,
			index: crate(),
			property: "Transparency",
			value: 0.5,
		})) as Written;
		expect(kept()).not.toBe(first);
		expect(kept()!.doc).toBe(first.doc);
		expect(kept()!.outline).toBe(first.outline);
		expect(kept()!.index).toBe(first.index);
		now = await inStep();
		expect(now.stamp).toBe(faded.stamp);

		// A rename: the instance's name with its Name, and the outline sorted again.
		await post("/place/property", {
			stamp: now.stamp,
			index: crate(),
			property: "Name",
			value: "Zebra",
		});
		expect(kept()!.doc).toBe(first.doc);
		expect(kept()!.outline).not.toBe(first.outline);
		now = await inStep();
		const names = now.outline.nodes.filter(([, , parent]) => parent === at(now, "Workspace"));
		expect(names.map(([, n]) => n).slice(-2)).toEqual(["SpawnLocation", "Zebra"]);
		expect(kept()!.order[at(now, "Zebra")].name).toBe("Zebra");

		// A drag: two frames in one write.
		const moved = (await post("/place/instance", {
			stamp: now.stamp,
			kind: "transform",
			items: [at(now, "Zebra"), at(now, "Barrel")],
			by: { position: [0, 3, 0], rotation: IDENTITY },
		})) as Tree;
		expect(kept()!.doc).toBe(first.doc);
		now = await inStep();
		await post("/place/instance", { stamp: now.stamp, ...moved.undo });
		expect(kept()!.doc).toBe(first.doc);
		now = await inStep();

		// A tag is a shared string, and a property the class lacks is added to
		// the file first: both read the place back whole, into a new document.
		await post("/place/tag", { stamp: now.stamp, index: at(now, "Barrel"), tag: "Loot" });
		expect(kept()!.doc).not.toBe(first.doc);
		now = await inStep();
		const tagged = kept()!.doc;
		await post("/place/property", {
			stamp: now.stamp,
			index: at(now, "Barrel"),
			property: "CanCollide",
			value: false,
		});
		expect(kept()!.doc).not.toBe(tagged);
		now = await inStep();
		// And the next one is kept in that document.
		const anchored = kept()!.doc;
		await post("/place/property", {
			stamp: now.stamp,
			index: at(now, "Chest"),
			property: "CanCollide",
			value: false,
		});
		expect(kept()!.doc).toBe(anchored);
		now = await inStep();

		// An attribute added, changed and removed: text the file keeps already.
		const barrel = () => at(now, "Barrel");
		await post("/place/attribute", {
			stamp: now.stamp,
			index: barrel(),
			name: "Gold",
			add: "number",
		});
		now = await inStep();
		await post("/place/attribute", { stamp: now.stamp, index: barrel(), name: "Gold", value: 7 });
		now = await inStep();
		await post("/place/attribute", {
			stamp: now.stamp,
			index: barrel(),
			name: "Gold",
			remove: true,
		});
		now = await inStep();

		// An instance added and deleted, then a property of what is left.
		const added = (await post("/place/instance", {
			stamp: now.stamp,
			kind: "add",
			index: at(now, "Workspace"),
			className: "Part",
			name: "Extra",
		})) as Tree;
		now = await inStep();
		await post("/place/instance", { stamp: now.stamp, ...added.undo });
		now = await inStep();

		// Saved, the file is the place kept; and the next change is kept as before.
		await post("/place/save", {});
		now = await inStep();
		expect(now.unsaved).toBeUndefined();
		const saved = kept()!.doc;
		await post("/place/property", {
			stamp: now.stamp,
			index: at(now, "Chest"),
			property: "Transparency",
			value: 0.25,
		});
		expect(kept()!.doc).toBe(saved);
		now = await inStep();

		// Let go, the place is the file's again, read as it is.
		await post("/place/revert", {});
		now = await inStep();
		expect(now.unsaved).toBeUndefined();
	});

	it("gives the 3D view a changed scene after each change, though the document is the same", async () => {
		const { session, tree, at, post } = await open(written());
		/** Each part's row of the scene, by its id: its transform, colour and look. */
		const rows = async (stamp: string) => {
			const scene = (await session.handle("GET", "/place/scene", { query: { stamp } })) as {
				kinds: Record<string, { data: Float32Array; count: number }>;
				translucent: Record<string, { data: Float32Array; count: number }>;
			};
			const out = new Map<number, string>();
			for (const set of [scene.kinds, scene.translucent])
				for (const kind of SCENE_KINDS) {
					const data = set[kind].data;
					const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
					for (let n = 0; n < set[kind].count; n++)
						out.set(
							words[n * SCENE_STRIDE + 13],
							[...data.subarray(n * SCENE_STRIDE, n * SCENE_STRIDE + 12)].join(),
						);
				}
			return out;
		};
		const crate = at(tree, "Crate");
		const doc = inside(session).place?.doc;
		const before = await rows(tree.stamp);
		let stamp = tree.stamp;
		let last = before.get(crate);
		expect(last).toBeDefined();
		// Twice: the second change is to a document the first was kept in.
		for (const y of [5, 9]) {
			const moved = (await post("/place/property", {
				stamp,
				index: crate,
				property: "CFrame",
				value: { position: [0, y, 0] },
			})) as Written;
			expect(inside(session).place?.doc).toBe(doc);
			const patch = (await session.handle("GET", "/place/scene", {
				query: { stamp: moved.stamp, since: stamp },
			})) as { patch?: boolean; changed?: number[] };
			expect(patch.patch).toBe(true);
			expect(patch.changed).toEqual([crate]);
			const after = await rows(moved.stamp);
			expect(after.get(crate)).not.toBe(last);
			expect(after.get(at(tree, "Barrel"))).toBe(before.get(at(tree, "Barrel")));
			last = after.get(crate);
			stamp = moved.stamp;
		}
	});

	it("keeps one of two first changes made at once, and a document that is its place", async () => {
		// Two kept in the document, then one of them with one read back whole.
		for (const whole of [false, true])
			for (const order of ["as they came", "last first", "together"] as const) {
				const { session, tree, at, post, bytesNow, inStep } = await open(written());
				const first = inside(session).place?.doc;
				const change = (name: string, property: string, value: unknown) =>
					post("/place/property", { stamp: tree.stamp, index: at(tree, name), property, value });
				// Both written from the place as first read, and both held where a
				// first edit waits before it is kept.
				links.held = [];
				const made = [
					change("Crate", "Transparency", 0.5),
					whole
						? post("/place/tag", { stamp: tree.stamp, index: at(tree, "Barrel"), tag: "Loot" })
						: change("Barrel", "Transparency", 0.75),
				] as Promise<Written>[];
				await vi.waitFor(() => expect(links.held).toHaveLength(2));
				const held =
					order === "last first" ? [...(links.held ?? [])].reverse() : (links.held ?? []);
				links.held = null;
				held[0]();
				// One kept and answered before the other goes on, or both let go at once.
				const ahead =
					order === "together"
						? undefined
						: await Promise.race(made.map((answer, i) => answer.then(() => i)));
				held[1]();
				const answers = await Promise.all(made);
				const now = await inStep();
				// The last to be kept is the place; the other's change is not in it.
				expect(answers.map((answer) => answer.stamp)).toContain(now.stamp);
				const read = readRbx(await bytesNow());
				const value = (name: string, stored: string) =>
					read.instances.find((i) => i.name === name)?.props.get(stored)?.value;
				const kept = [
					value("Crate", "Transparency") === 0.5,
					whole
						? (value("Barrel", "Tags") as Uint8Array | undefined)?.length === 4
						: value("Barrel", "Transparency") === 0.75,
				];
				expect(kept.filter(Boolean)).toHaveLength(1);
				if (ahead !== undefined) {
					expect(kept[ahead]).toBe(false);
					// The second was written from a place the first had moved the
					// session on from: it was not kept in the first's document, and
					// the place it wrote was read instead.
					expect(first).toBeDefined();
					expect(inside(session).place?.doc).not.toBe(first);
				}
				// And the session goes on from there.
				await post("/place/property", {
					stamp: now.stamp,
					index: at(now, "Chest"),
					property: "Transparency",
					value: 0.125,
				});
				await inStep();
				await rm(root, { recursive: true, force: true });
			}
	});
});

/** A session whose document says a Barrel is see-through, which its place does not. */
async function drifted(checkPlaceEdits: boolean) {
	// Run by the test, not by a timer.
	const opened = await open(written(), checkPlaceEdits, 60_000);
	const { session, tree, at } = opened;
	const barrel = inside(session).place!.order[at(tree, "Barrel")];
	barrel.props.set("Transparency", { type: "Float32", value: 0.9 });
	// A change to another column: the write's own check does not read this one.
	const change = (stamp = tree.stamp) =>
		opened.post("/place/property", {
			stamp,
			index: at(tree, "Crate"),
			property: "CFrame",
			value: { position: [0, 5, 0] },
		});
	return { ...opened, change };
}

describe("the check a canary build makes of each change kept", () => {
	it("runs once edits pause, lets the document go, and says so at the next change", async () => {
		const { session, change, inStep } = await drifted(true);
		// The change itself is made at once, as a release build's is.
		await expect(change()).resolves.toBeDefined();
		expect(inside(session).place).not.toBeNull();
		const staged = inside(session).unsaved.size;
		expect(staged).toBe(1);
		// Edits pause: the check reads the place written and finds the drift.
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		inside(session).checkKept();
		expect(errors).toHaveBeenCalledWith(expect.stringMatching(/Barrel\.Transparency/));
		errors.mockRestore();
		// The document is let go; the change already made stays.
		expect(inside(session).place).toBeNull();
		expect(inside(session).unsaved.size).toBe(staged);
		// The next change is refused once, saying why, and is not made.
		const step = await inStep();
		const failed = await change(step.stamp).then(
			() => undefined,
			(err: unknown) => err,
		);
		expect(failed).toBeInstanceOf(Error);
		expect(failed).not.toBeInstanceOf(HttpError);
		expect((failed as Error).message).toMatch(/differed in Barrel\.Transparency/);
		// Made again, it goes through, from the place read again.
		await expect(change(step.stamp)).resolves.toBeDefined();
		expect(
			inside(session).place?.order.some((i) => i.props.get("Transparency")?.value === 0.9),
		).toBe(false);
	});

	it("is put off by each change, and checks the last", async () => {
		const { session, change } = await drifted(true);
		await change();
		const first = inside(session).pendingCheck;
		expect(first).not.toBeNull();
		const step = (await session.handle("GET", "/place")) as Tree;
		await change(step.stamp);
		expect(inside(session).pendingCheck).not.toBe(first);
		inside(session).checkKept();
		expect(inside(session).pendingCheck).toBeNull();
	});

	it("says so at a drag too, and only in the project it was found in", async () => {
		const { session, tree, change, at, post } = await drifted(true);
		await change();
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		inside(session).checkKept();
		errors.mockRestore();
		const step = (await session.handle("GET", "/place")) as Tree;
		const drag = () =>
			post("/place/instance", {
				stamp: step.stamp,
				kind: "transform",
				items: [at(step, "Crate")],
				by: { position: [0, 3, 0], rotation: IDENTITY },
			});
		await expect(drag()).rejects.toThrow(/differed in Barrel\.Transparency/);
		await expect(drag()).resolves.toBeDefined();
		expect(tree.stamp).toBeDefined();
	});

	it("is not said in another project than the one it was found in", async () => {
		const { session, change } = await drifted(true);
		await change();
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		inside(session).checkKept();
		errors.mockRestore();
		const other = await mkdtemp(path.join(os.tmpdir(), "roswaal-inplace-other-"));
		try {
			await writeFile(path.join(other, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(path.join(other, "place.rbxl"), written());
			await mkdir(path.join(other, ".roswaal"), { recursive: true });
			await session.openAt(other);
			const there = (await session.handle("GET", "/place")) as Tree;
			const crate = there.outline.nodes.findIndex(([, n]) => n === "Crate");
			await expect(
				session.handle("POST", "/place/property", {
					body: { stamp: there.stamp, index: crate, property: "Transparency", value: 0.5 },
				}),
			).resolves.toBeDefined();
		} finally {
			await rm(other, { recursive: true, force: true });
		}
	});

	it("is not made by a release build", async () => {
		const { session, change } = await drifted(false);
		await expect(change()).resolves.toBeDefined();
		expect(inside(session).pendingCheck).toBeNull();
		expect(
			inside(session).place?.order.some((i) => i.props.get("Transparency")?.value === 0.9),
		).toBe(true);
	});
});

describe("the timer the canary check waits on", () => {
	it("does nothing when it finds a newer place kept than the one it was set for", async () => {
		const { session, tree, at, post } = await open(written(), true, 60_000);
		await post("/place/property", {
			stamp: tree.stamp,
			index: at(tree, "Crate"),
			property: "CFrame",
			value: { position: [0, 5, 0] },
		});
		const waiting = inside(session).pendingCheck as { run: () => void } | null;
		expect(waiting).not.toBeNull();
		// An instance added, under a new stamp; it sets a check of its own, for its place.
		const step = (await session.handle("GET", "/place")) as Tree;
		await post("/place/instance", {
			stamp: step.stamp,
			kind: "add",
			index: at(step, "Workspace"),
			className: "Part",
			name: "Extra",
		});
		const newer = inside(session).place;
		expect(newer?.stamp).not.toBe(step.stamp);
		expect(newer?.order.some((i) => i.name === "Extra")).toBe(true);
		// The add's own check finds the place it was set for; the one set for
		// the place before finds this newer one, and leaves it be.
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			inside(session).checkKept();
			expect(inside(session).place).toBe(newer);
			waiting!.run();
			expect(errors).not.toHaveBeenCalled();
		} finally {
			errors.mockRestore();
		}
		expect(inside(session).pendingCheck).toBeNull();
		expect(inside(session).place).toBe(newer);
		// And nothing is said at the next change.
		const now = (await session.handle("GET", "/place")) as Tree;
		await expect(
			post("/place/property", {
				stamp: now.stamp,
				index: at(now, "Chest"),
				property: "Transparency",
				value: 0.5,
			}),
		).resolves.toBeDefined();
	});

	it("is set again by each change, the one before cleared", async () => {
		const { session, tree, at, post } = await open(written(), true, 1000);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			const fade = async (value: number) => {
				const now = (await session.handle("GET", "/place")) as Tree;
				await post("/place/property", {
					stamp: now.stamp,
					index: at(tree, "Crate"),
					property: "Transparency",
					value,
				});
			};
			await fade(0.25);
			const first = inside(session).pendingCheck;
			expect(first).not.toBeNull();
			expect(vi.getTimerCount()).toBe(1);
			vi.advanceTimersByTime(600);
			await fade(0.5);
			const second = inside(session).pendingCheck;
			expect(second).not.toBe(first);
			// One timer waits, the second change's: the first's is gone.
			expect(vi.getTimerCount()).toBe(1);
			// When the first would have run, the second still waits.
			vi.advanceTimersByTime(600);
			expect(inside(session).pendingCheck).toBe(second);
			// And runs 1000 ms after the change that set it.
			vi.advanceTimersByTime(400);
			expect(inside(session).pendingCheck).toBeNull();
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("edits leaving the session, for the file or a download", () => {
	const disk = async () => new Uint8Array(await readFile(path.join(root, "place.rbxl")));
	const backups = () => readdir(path.join(root, ".roswaal", "backups")).catch(() => []);
	/** The 500 a request fails with, or a failure of the test where it does not. */
	const fault = async (request: Promise<unknown>) => {
		const failed = await request.then(
			() => undefined,
			(err: unknown) => err,
		);
		expect(failed).toBeInstanceOf(HttpError);
		expect((failed as HttpError).status).toBe(500);
		expect((failed as HttpError).details.code).toBe("place-edits-differ");
		return (failed as HttpError).message;
	};

	it("are refused at a save when they do not read as the document kept, and nothing is written", async () => {
		// A release build: no change is held to a reading of its bytes as it is made.
		const { session, change, post, inStep, bytesNow } = await drifted(false);
		const original = await disk();
		const shown = (await change()) as { stamp: string };
		const edits = await bytesNow();
		const message = await fault(post("/place/save", {}));
		expect(message).toMatch(/place\.rbxl was not saved: .* in Barrel\.Transparency/);
		// Nothing that would lose them: on the website a reload would.
		expect(message).toMatch(/still held/);
		expect(message).not.toMatch(/[Rr]eload/);
		// The file as it was, no backup made, and the edits still there to save.
		expect(await disk()).toEqual(original);
		expect(await backups()).toEqual([]);
		expect(await bytesNow()).toBe(edits);
		// The document was let go: the place is read again, and that reading saves.
		expect(inside(session).place).toBeNull();
		// A new stamp, so every view reads the edits again rather than keep what it shows.
		const again = (await session.handle("GET", "/place", {
			query: { known: shown.stamp },
		})) as Tree & {
			unchanged?: true;
		};
		expect(again.unchanged).toBeUndefined();
		expect(again.stamp).not.toBe(shown.stamp);
		expect((await inStep()).unsaved).toBe(true);
		const saved = (await post("/place/save", {})) as Tree & { backup?: string };
		expect(saved.unsaved).toBeUndefined();
		expect(saved.backup).toBeDefined();
		expect(await disk()).toEqual(edits);
		await inStep();
	});

	it("are refused at an export likewise", async () => {
		// As they are, and with the project's scripts written in.
		for (const query of [{}, { place: "modify" }]) {
			const { session, change, bytesNow, inStep } = await drifted(false);
			await change();
			const edits = await bytesNow();
			expect(await fault(session.handle("GET", "/export", { query }))).toMatch(
				/place\.rbxl was not exported: .* in Barrel\.Transparency\. .*export again/,
			);
			// The document was let go: the next export reads the place, and has it.
			await inStep();
			const answer = (await session.handle("GET", "/export")) as {
				binaries: Record<string, Uint8Array>;
			};
			expect(new Uint8Array(answer.binaries["place.rbxl"])).toEqual(new Uint8Array(edits));
			await rm(root, { recursive: true, force: true });
		}
	});

	/** Settings › General › Opening and Saving › Save places faster: whole, not compared. */
	it("are only held to being whole with Fast Export, and still refused when not", async () => {
		// A release build's document that is not the place, saved with Fast Export: written as it is.
		const { post, change, bytesNow } = await drifted(false);
		await change();
		const edits = await bytesNow();
		await post("/place/save", { fast: true });
		expect(await disk()).toEqual(edits);
		await rm(root, { recursive: true, force: true });
		// Edits cut short: refused with Fast Export too, and nothing written.
		const opened = await open(written(), false);
		await opened.post("/place/property", {
			stamp: opened.tree.stamp,
			index: opened.at(opened.tree, "Crate"),
			property: "Transparency",
			value: 0.5,
		});
		const original = await disk();
		const [held] = [...inside(opened.session).unsaved.values()];
		held.bytes = held.bytes.subarray(0, held.bytes.length - 40);
		expect(await fault(opened.post("/place/save", { fast: true }))).toMatch(
			/was not saved: its edits cannot be read/,
		);
		expect(await disk()).toEqual(original);
	});

	it("are refused when they cannot be read at all", async () => {
		const { session, tree, at, post } = await open(written(), false);
		await post("/place/property", {
			stamp: tree.stamp,
			index: at(tree, "Crate"),
			property: "Transparency",
			value: 0.5,
		});
		const original = await disk();
		// The edits cut short, as no write leaves them.
		const [edits] = [...inside(session).unsaved.values()];
		edits.bytes = edits.bytes.subarray(0, edits.bytes.length - 40);
		expect(await fault(post("/place/save", {}))).toMatch(
			/was not saved: its edits cannot be read .*Revert lets them go/,
		);
		expect(await disk()).toEqual(original);
	});

	/**
	 * A change made while a save writes the file is kept: in the file, or held
	 * unsaved and begun from the save, which the next save writes with no
	 * question of the file changing on disk. canary.388 deleted the edits
	 * after any save, so a change sent during one was answered and then lost.
	 */
	/**
	 * A change that read the place's edits before a save wrote them, and is
	 * answered after it: begun from the save, so the next save writes it with
	 * no question of the file having changed on disk. It was recorded as begun
	 * from the file before the save, and the next save refused with "changed on
	 * disk since your edits began" (the canary site's run, 18 Dec 2026).
	 */
	it("keep a change that read the edits before a save wrote them, answered after it", async () => {
		const { session, tree, at, post } = await open(written(), false);
		const crate = at(tree, "Crate");
		const first = (await post("/place/property", {
			stamp: tree.stamp,
			index: crate,
			property: "Transparency",
			value: 0.25,
		})) as { stamp: string };
		// The change's own reading of the place: the save runs whole there, and
		// then the change goes on, with the edits it read now in the file.
		const loads = session as unknown as {
			placeBytes(project: unknown, file: string): Promise<unknown>;
		};
		const real = loads.placeBytes.bind(session);
		let saved: Promise<unknown> | null = null;
		const spy = vi.spyOn(loads, "placeBytes").mockImplementation(async (project, file) => {
			const read = await real(project, file);
			if (!saved) {
				saved = post("/place/save", {});
				await saved;
			}
			return read;
		});
		await post("/place/property", {
			stamp: first.stamp,
			index: crate,
			property: "Reflectance",
			value: 0.75,
		});
		spy.mockRestore();
		expect(saved).not.toBeNull();
		expect(inside(session).unsaved.size).toBe(1);
		await post("/place/save", {});
		const crateNow = readRbx(await readFile(path.join(root, "place.rbxl"))).instances.find(
			(i) => i.name === "Crate",
		);
		expect(crateNow?.props.get("Reflectance")?.value).toBeCloseTo(0.75);
		expect(crateNow?.props.get("Transparency")?.value).toBeCloseTo(0.25);
		expect(inside(session).unsaved.size).toBe(0);
	});

	it("keep a change made while a save writes the file", async () => {
		for (const delay of [0, 1, 3, 10, 30]) {
			const { session, tree, at, post } = await open(written(), false);
			const crate = at(tree, "Crate");
			const first = (await post("/place/property", {
				stamp: tree.stamp,
				index: crate,
				property: "Transparency",
				value: 0.25,
			})) as { stamp: string };
			const saving = post("/place/save", {});
			await new Promise((r) => setTimeout(r, delay));
			const during = post("/place/property", {
				stamp: first.stamp,
				index: crate,
				property: "Reflectance",
				value: 0.75,
			}).catch((err: unknown) => err);
			await saving;
			const made = await during;
			const reflectance = async () =>
				(readRbx(await disk())
					.instances.find((i) => i.name === "Crate")
					?.props.get("Reflectance")?.value as number | undefined) ?? 0;
			// A refusal (409: the place moved under it) is fine; a change answered and then lost is not.
			if (made instanceof Error) {
				// Its words with it: a refusal of another kind says what it was.
				expect((made as HttpError).status, `delay ${delay}: ${made.stack}`).toBe(409);
				await rm(root, { recursive: true, force: true });
				continue;
			}
			if ((await reflectance()) !== 0.75) {
				expect(inside(session).unsaved.size).toBe(1);
				await post("/place/save", {});
			}
			expect(await reflectance()).toBe(0.75);
			expect(inside(session).unsaved.size).toBe(0);
			await rm(root, { recursive: true, force: true });
		}
	});

	it("are saved as they are when they read as the document kept, and a save with none writes nothing", async () => {
		const { tree, at, post, bytesNow, inStep } = await open(written(), false);
		const original = await disk();
		expect(((await post("/place/save", {})) as Tree).stamp).toBe(tree.stamp);
		expect(await disk()).toEqual(original);
		expect(await backups()).toEqual([]);
		await post("/place/property", {
			stamp: tree.stamp,
			index: at(tree, "Crate"),
			property: "Transparency",
			value: 0.5,
		});
		const edits = await bytesNow();
		await post("/place/save", {});
		expect(await disk()).toEqual(edits);
		expect(await backups()).toHaveLength(1);
		await inStep();
	});
});

describe("the reading that checks an instance change", () => {
	const xml = () => utf8.encode(writeXmlPlace(readRbx(written())));

	it("is kept for the bytes written, whatever the change and the format", () => {
		for (const make of [written, studio, xml]) {
			let bytes = make();
			const ref = (name: string) =>
				readRbx(bytes).instances.find((i) => i.name === name || i.className === name)!.ref!;
			const changes: (() => InstanceChange)[] = [
				() => ({ kind: "add", parent: ref("Workspace"), className: "Folder", name: "Added" }),
				() => ({ kind: "add", parent: ref("Added"), className: "Part", name: "Inside" }),
				() => ({ kind: "duplicate", target: ref("Added") }),
				() => ({ kind: "move", target: ref("Inside"), parent: ref("Lighting") }),
				() => ({ kind: "delete", target: ref("Added") }),
			];
			for (const change of changes) {
				const made = changeInstances(bytes, change());
				const kept = takeReadBack(made.bytes);
				expect(kept).toBeDefined();
				expect(plain(kept!)).toEqual(plain(readRbx(made.bytes)));
				// Once, and for those bytes alone.
				expect(takeReadBack(made.bytes)).toBeUndefined();
				bytes = made.bytes;
			}
		}
	});

	it("is the document the session has after one, each undone as well", async () => {
		const { session, tree, at, post, bytesNow, inStep } = await open(written());
		let now = tree;
		const changed = async (body: Record<string, unknown>) => {
			const before = inside(session).place?.doc;
			const made = (await post("/place/instance", { stamp: now.stamp, ...body })) as Tree;
			// Taken by the session: nothing is left for another to take. And the
			// document it had, the change made on it: the place was not read again.
			expect(takeReadBack(await bytesNow())).toBeUndefined();
			expect(inside(session).place?.doc).toBe(before);
			now = await inStep();
			return made;
		};
		const added = await changed({
			kind: "add",
			index: at(now, "Workspace"),
			className: "Folder",
			name: "Added",
		});
		const copied = await changed({ kind: "duplicate", index: at(now, "Crate") });
		const moved = await changed({
			kind: "move",
			index: at(now, "Barrel"),
			parent: at(now, "Added"),
		});
		const deleted = await changed({ kind: "delete", index: at(now, "Chest") });
		// Each undone, last first: a deletion's undo puts back every value it took.
		for (const made of [deleted, moved, copied, added]) await changed(made.undo!);
		expect(now.outline.nodes.map(([, n]) => n)).toEqual(tree.outline.nodes.map(([, n]) => n));
		// And a property of the place as it now is, kept in that document.
		const doc = inside(session).place?.doc;
		await post("/place/property", {
			stamp: now.stamp,
			index: at(now, "Chest"),
			property: "Transparency",
			value: 0.5,
		});
		expect(inside(session).place?.doc).toBe(doc);
		await inStep();
	});
});
