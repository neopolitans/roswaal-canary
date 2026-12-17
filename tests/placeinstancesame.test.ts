/**
 * A place changed an instance at a time comes out as 1.1.0-canary.388 wrote
 * it, byte for byte: random runs of adding, deleting, duplicating and moving
 * instances of every kind, each undone and redone, with properties written
 * between them, on places Studio, Rojo and Roswaal wrote. Each change is held
 * to that version's writer (`placeinstances388.ts`), which read the place to
 * make it and read what it wrote back whole.
 *
 * And the document the change was made on, kept in place of a reading of the
 * place written, is that reading after every one: every instance, value,
 * order and name, its outline, and its index of the file's chunks.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { type BinaryLayout, layoutOf, setLayout } from "../src/core/rbx/binary.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import { documentDifference, sameBytes } from "../src/core/rbx/compare.js";
import { type Prop, type RbxDocument, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import {
	applyChecked,
	type CheckedWrite,
	type PropertyWrite,
	takeChecked,
	takeReadBack,
	writeProperties,
} from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	changeInstances,
	type InstanceChange,
	type InstanceRef,
	type KeptDocument,
} from "../src/core/rbx/instances.js";
import { decodeTree, encodeTree, type RawItem } from "../src/core/rbx/rawValue.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { plain, randomBatch, randomWrite, seeded } from "./placeedits.js";
import * as canary388 from "./placeinstances388.js";
import { buildPlace, type Compression, type FixtureInstance, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M103 = path.join(import.meta.dirname, "..", "examples", "m103");

afterEach(() => {
	vi.restoreAllMocks();
});

/**
 * The same new ids from both writers: each makes a UniqueId, and a script's
 * GUID, from the clock and from random bytes, in the same order.
 */
function sameIds(seed: number): void {
	vi.restoreAllMocks();
	const next = seeded(seed);
	vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 17));
	vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((out) => {
		const bytes = out as unknown as Uint8Array;
		for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
		return out;
	});
}

/**
 * The same new ids from a writer however often it asks: one that makes a
 * change twice, the second time from a new reading of the place, gives the
 * second what it gave the first.
 */
function flatIds(seed: number): void {
	vi.restoreAllMocks();
	vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 17));
	vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((out) => {
		const bytes = out as unknown as Uint8Array;
		for (let i = 0; i < bytes.length; i++) bytes[i] = (seed * 37 + i * 11) & 255;
		return out;
	});
}

/**
 * A place with something of every kind an instance change meets: Models with
 * what is in them, scripts, attachments and beams between them, references
 * into and out of each tree, a class with one instance and classes with many.
 * `to` names the instance a reference points at.
 */
function fixture(compression: Compression): Uint8Array {
	type Named = FixtureInstance & { to?: Record<string, string>; children?: Named[] };
	let ids = 0;
	const id = () => (++ids).toString(16).padStart(32, "0");
	const part = (name: string, n: number, children: Named[] = []): Named => ({
		className: "Part",
		name,
		children,
		props: {
			Anchored: { type: 2, value: n % 2 === 0 },
			Transparency: { type: 4, value: n / 10 },
			Material: { type: 18, value: 256 },
			Color3uint8: { type: 26, value: [n, 2 * n, 3 * n] },
			size: { type: 14, value: [n, 2, 4] },
			CFrame: {
				type: 16,
				value: { position: [n, 2 * n, 3 * n], rotation: IDENTITY, ...(n % 2 ? { id: 2 } : {}) },
			},
			UniqueId: { type: 31, value: id() },
			Tags: { type: 28, value: n % 2 },
		},
	});
	const attachment = (name: string, n: number): Named => ({
		className: "Attachment",
		name,
		props: {
			CFrame: { type: 16, value: { position: [0, n, 0], rotation: IDENTITY } },
			UniqueId: { type: 31, value: id() },
		},
	});
	const beam = (name: string, from: string, to: string): Named => ({
		className: "Beam",
		name,
		props: { Width0: { type: 4, value: 1.5 }, UniqueId: { type: 31, value: id() } },
		to: { Attachment0: from, Attachment1: to },
	});
	const script = (className: string, name: string, source: string): Named => ({
		className,
		name,
		props: {
			Source: { type: 1, value: source },
			ScriptGuid: { type: 1, value: `{${name}}` },
			UniqueId: { type: 31, value: id() },
			Disabled: { type: 2, value: false },
		},
	});
	const model = (name: string, primary: string | undefined, children: Named[]): Named => ({
		className: "Model",
		name,
		children,
		props: { UniqueId: { type: 31, value: id() }, LevelOfDetail: { type: 18, value: 0 } },
		to: primary ? { PrimaryPart: primary } : { PrimaryPart: "" },
	});
	const pointer = (name: string, at: string): Named => ({
		className: "ObjectValue",
		name,
		to: { Value: at },
	});
	const roots: Named[] = [
		service("Workspace", [
			model("Car", "Body", [
				part("Body", 1, [attachment("A0", 1), attachment("A1", 2)]),
				part("Wheel", 2, [beam("Trail", "A0", "A1")]),
				script("Script", "Engine", "print('vroom')"),
				model("Inner", undefined, [part("Deep", 3)]),
			]),
			part("Loose", 4, [attachment("Far", 3)]),
			beam("Bridge", "A0", "Far"),
			{
				className: "Folder",
				name: "Stuff",
				children: [
					pointer("ToBody", "Body"),
					pointer("ToNothing", ""),
					pointer("ToStuff", "Stuff"),
					pointer("ToDeep", "Deep"),
					{ className: "NumberValue", name: "N", props: { Value: { type: 5, value: 1.5 } } },
					{ className: "IntValue", name: "Coins", props: { Value: { type: 27, value: -4 } } },
				],
			},
			part("Solo", 5),
			{ className: "SpawnLocation", name: "Spawn", props: { Duration: { type: 3, value: 10 } } },
		]),
		service("Lighting", []),
		service("ReplicatedStorage", [
			script("ModuleScript", "Lib", "return {}"),
			{ className: "Folder", name: "Empty" },
			pointer("ToCar", "Car"),
		]),
		service("StarterGui", [
			{
				className: "Frame",
				name: "One",
				props: {
					Size: { type: 7, value: [0.5, 1, 0.25, -1] },
					AnchorPoint: { type: 13, value: [0.5, 1] },
					BackgroundColor3: { type: 12, value: [0.5, 0.25, 1] },
				},
			},
		]),
	];
	// Referents count from nought, parents before children: as `buildPlace` numbers them.
	const refs = new Map<string, number>();
	let n = 0;
	const number = (inst: Named) => {
		refs.set(inst.name, n++);
		for (const child of inst.children ?? []) number(child);
	};
	roots.forEach(number);
	const point = (inst: Named) => {
		for (const [prop, at] of Object.entries(inst.to ?? {}))
			inst.props = { ...inst.props, [prop]: { type: 19, value: refs.get(at) ?? -1 } };
		for (const child of inst.children ?? []) point(child);
	};
	roots.forEach(point);
	return buildPlace(roots, compression, [utf8.encode("first"), new Uint8Array(0)]);
}

/** A place as Roswaal writes one: only the properties set, so most classes lack some. */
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
	const frame = (x: number): [string, Prop] => [
		"CFrame",
		{ type: "CFrame", value: { position: [x, 1, 0], rotation: IDENTITY } },
	];
	const crates = make("Model", "Crates", ws, [["PrimaryPart", { type: "Ref", value: null }]]);
	const crate = make("Part", "Crate", crates, [
		frame(0),
		["size", { type: "Vector3", value: [2, 2, 2] }],
	]);
	make("Part", "Barrel", crates, [frame(4), ["size", { type: "Vector3", value: [1, 3, 1] }]]);
	make("Part", "Chest", ws, [frame(8), ["size", { type: "Vector3", value: [2, 1, 1] }]]);
	crates.props.set("PrimaryPart", { type: "Ref", value: crate });
	make("ObjectValue", "ToCrate", ws, [["Value", { type: "Ref", value: crate }]]);
	make("Script", "Main", ws, [["Source", { type: "String", value: utf8.encode("print(1)") }]]);
	return writeBinaryPlace(doc);
}

const PLACES: [string, () => Uint8Array][] = [
	["a place Studio saved", () => new Uint8Array(readFileSync(path.join(M103, "place.rbxl")))],
	[
		"a second place Studio saved",
		() => new Uint8Array(readFileSync(path.join(M103, "native", "place.rbxl"))),
	],
	["a place stored as it is", () => fixture("none")],
	["an LZ4 place", () => fixture("lz4")],
	["a zstd place", () => fixture("zstd")],
	["a place Roswaal wrote", written],
];

/**
 * A change that names instances by where they are in the place's outline, as
 * the editor's history does: a deletion renumbers what follows it, and the
 * outline's order does not move.
 */
type Step =
	| { kind: "add"; parent: number; className: string; name: string }
	| { kind: "delete" | "duplicate"; target: number }
	| { kind: "move"; target: number; parent: number; before?: number }
	| {
			kind: "restore";
			parent: number;
			before?: number;
			tree: RawItem[];
			repoint: { holder: number; prop: string; target: number }[];
	  };

/** `step` as `changeInstances` takes it, for the place `order` is the outline of: a tree of its own each time. */
function changeOf(step: Step, order: readonly RbxInstance[]): InstanceChange | undefined {
	const ref = (index: number) => order[index]?.ref;
	const all = (...refs: (InstanceRef | undefined)[]) => refs.every((r) => r !== undefined);
	switch (step.kind) {
		case "add": {
			const parent = ref(step.parent);
			return parent === undefined ? undefined : { ...step, parent };
		}
		case "delete":
		case "duplicate": {
			const target = ref(step.target);
			return target === undefined ? undefined : { kind: step.kind, target };
		}
		case "move": {
			const [target, parent] = [ref(step.target), ref(step.parent)];
			const before = step.before === undefined ? undefined : ref(step.before);
			if (!all(target, parent) || (step.before !== undefined && before === undefined))
				return undefined;
			return {
				kind: "move",
				target: target as InstanceRef,
				parent: parent as InstanceRef,
				...(before === undefined ? {} : { before }),
			};
		}
		case "restore": {
			const parent = ref(step.parent);
			const before = step.before === undefined ? undefined : ref(step.before);
			if (parent === undefined || (step.before !== undefined && before === undefined))
				return undefined;
			const tree = decodeTree(structuredClone(step.tree), (index) => {
				const outside = ref(index);
				return outside === undefined ? null : { outside };
			});
			const members = [...walk([tree])];
			const repoint = step.repoint.flatMap((r) => {
				const holder = ref(r.holder);
				return holder === undefined ? [] : [{ holder, prop: r.prop, target: members[r.target] }];
			});
			return {
				kind: "restore",
				parent,
				tree,
				repoint,
				...(before === undefined ? {} : { before }),
			};
		}
	}
}

/** The change that undoes one, as a `Step`: instances named by `indexOf`. */
function stepOf(
	undo: InstanceChange<RbxInstance>,
	indexOf: (inst: RbxInstance) => number | undefined,
): Step | undefined {
	const at = (inst: RbxInstance | undefined) => (inst ? indexOf(inst) : undefined);
	switch (undo.kind) {
		case "delete": {
			const target = at(undo.target);
			return target === undefined ? undefined : { kind: "delete", target };
		}
		case "move": {
			const [target, parent, before] = [at(undo.target), at(undo.parent), at(undo.before)];
			if (target === undefined || parent === undefined) return undefined;
			if (undo.before && before === undefined) return undefined;
			return { kind: "move", target, parent, ...(before === undefined ? {} : { before }) };
		}
		case "restore": {
			const [parent, before] = [at(undo.parent), at(undo.before)];
			if (parent === undefined || (undo.before && before === undefined)) return undefined;
			const members = [...walk([undo.tree])];
			return {
				kind: "restore",
				parent,
				...(before === undefined ? {} : { before }),
				tree: encodeTree(undo.tree, indexOf),
				repoint: (undo.repoint ?? []).flatMap((r) => {
					const holder = indexOf(r.holder);
					return holder === undefined
						? []
						: [{ holder, prop: r.prop, target: members.indexOf(r.target) }];
				}),
			};
		}
		default:
			return undefined;
	}
}

/** What a change gave, as data: to hold one writer's to the other's. */
function told(made: { ref: InstanceRef | undefined; undo: InstanceChange<RbxInstance> }): unknown {
	// An undo names instances of its writer's own reading: by referent, they are the same.
	return { ref: made.ref, undo: stepOf(made.undo, (inst) => inst.ref as number | undefined) };
}

/** An index of a file's chunks, as data: instances by where they are in `doc`. */
function plainLayout(layout: BinaryLayout | undefined, doc: RbxDocument): unknown {
	if (!layout) return undefined;
	const index = new Map(doc.instances.map((inst, i) => [inst, i]));
	return {
		classes: [...layout.classes]
			.sort(([a], [b]) => a - b)
			.map(([id, cls]) => [id, cls.name, cls.instances.map((inst) => index.get(inst))]),
		ids: [...layout.ids].sort(([a], [b]) => (a < b ? -1 : 1)),
		byRef: [...layout.byRef].sort(([a], [b]) => a - b).map(([ref, inst]) => [ref, index.get(inst)]),
		chunks: layout.chunks.map((entry) => ({ ...entry })),
		at: [...layout.at],
		sizes: [...layout.sizes],
		insts: [...layout.insts].sort(([a], [b]) => a - b),
		columns: [...layout.columns].sort(([a], [b]) => (a < b ? -1 : 1)),
	};
}

const ADDED = [
	"Part",
	"Part",
	"Model",
	"Folder",
	"Script",
	"ModuleScript",
	"Attachment",
	"Beam",
	"ObjectValue",
	"WedgePart",
	"PointLight",
	"StringValue",
	"Decal",
	// What Studio will not make there, or at all.
	"Workspace",
	"NoSuchClass",
];

describe("a place changed an instance at a time", () => {
	for (const [name, make] of PLACES) {
		it(`is what canary.388 wrote, and its document the reading of it: ${name}`, () => {
			const next = seeded(1388);
			const whole = (span: number) => Math.floor(next() * span);
			let bytes = make();
			let doc = readRbx(bytes);
			const done: Step[] = [];
			const undone: Step[] = [];
			const made: Record<string, number> = {};
			let refused = 0;
			let inPlace = 0;
			let readBack = 0;
			let seed = 0;

			/** Holds the document kept to a reading of the place as it now is, in every part. */
			const held = () => {
				const again = readRbx(bytes);
				expect(documentDifference(doc, again)).toBeUndefined();
				expect(plain(doc)).toEqual(plain(again));
				const [kept, read] = [outlinePlace(doc), outlinePlace(again)];
				expect(kept.outline).toEqual(read.outline);
				expect(kept.order.map((inst) => doc.instances.indexOf(inst))).toEqual(
					read.order.map((inst) => again.instances.indexOf(inst)),
				);
				expect(layoutOf(doc)?.source).toBe(bytes);
				expect(plainLayout(layoutOf(doc), doc)).toEqual(plainLayout(layoutOf(again), again));
			};

			/** One change, by both writers. Answers the change that undoes it, where it was made. */
			const change = (step: Step, kind: string): Step | undefined => {
				const order = outlinePlace(doc).order;
				const [mine, theirs] = [changeOf(step, order), changeOf(step, order)];
				if (!mine || !theirs) return undefined;
				seed++;
				let expected: ReturnType<typeof canary388.changeInstances> | string;
				sameIds(seed);
				try {
					expected = canary388.changeInstances(bytes, theirs as canary388.InstanceChange);
				} catch (err) {
					expected = `refused: ${err instanceof Error ? err.message : String(err)}`;
				}
				const kept: KeptDocument = { doc };
				let got: ReturnType<typeof changeInstances> | string;
				sameIds(seed);
				try {
					got = changeInstances(bytes, mine, kept);
				} catch (err) {
					got = `refused: ${err instanceof Error ? err.message : String(err)}`;
				}
				vi.restoreAllMocks();
				if (typeof expected === "string" || typeof got === "string") {
					expect(got).toBe(expected);
					refused++;
					// Refused before it was touched, the document is the place's still; after, it is let go.
					if (kept.changed) doc = readRbx(bytes);
					held();
					return undefined;
				}
				// Not `toEqual`, which would print two whole places for one differing byte.
				expect(sameBytes(got.bytes, expected.bytes), `the bytes canary.388 writes: ${kind}`).toBe(
					true,
				);
				expect(told(got)).toEqual(told(expected));
				const reading = takeReadBack(got.bytes);
				expect(reading).toBeDefined();
				expect(kept.changed).toBe(true);
				if (reading === doc) inPlace++;
				else readBack++;
				doc = reading as RbxDocument;
				bytes = got.bytes;
				held();
				made[kind] = (made[kind] ?? 0) + 1;
				const now = new Map(outlinePlace(doc).order.map((inst, i) => [inst, i]));
				return stepOf(got.undo, (inst) => now.get(inst));
			};

			/** Properties written between the changes, kept in the document as the session keeps them. */
			const write = () => {
				let writes: PropertyWrite[] = next() < 0.3 ? randomBatch(doc, next) : [];
				if (writes.length === 0) {
					const one = randomWrite(doc, next);
					writes = one ? [one] : [];
				}
				// A name is what the outline orders by, and the history names instances by the outline.
				writes = writes.filter((w) => w.stored !== "Name");
				if (writes.length === 0) return;
				let out: Uint8Array;
				try {
					out = writeProperties(bytes, doc, writes);
				} catch {
					return;
				}
				// Checked where it changed, by the index of the place's chunks the
				// document has after an instance change: all but a shared string.
				const checked = takeChecked(out);
				const shared = writes.some((w) => w.inst.props.get(w.stored)?.type === "SharedString");
				expect(checked !== undefined).toBe(!shared);
				if (checked) expect(applyChecked(checked)).toBeDefined();
				else doc = takeReadBack(out) as RbxDocument;
				bytes = out;
				made.property = (made.property ?? 0) + 1;
				held();
			};

			const anyOf = (pick: (inst: RbxInstance) => boolean): number | undefined => {
				const order = outlinePlace(doc).order;
				const fits = order.flatMap((inst, i) => (pick(inst) ? [i] : []));
				return fits.length ? fits[whole(fits.length)] : undefined;
			};
			const loose = (inst: RbxInstance) => !inst.service && inst.parent !== null;

			held();
			for (let i = 0; i < 170; i++) {
				// What was just undone is redone as often as not, as a developer goes back and forth.
				if (undone.length && next() < 0.45) {
					const last = undone.pop() as Step;
					const undo = change(last, `redo: ${last.kind}`);
					if (undo) done.push(undo);
					continue;
				}
				const roll = next();
				let step: Step | undefined;
				let kind = "";
				if (roll < 0.26) {
					kind = "add";
					const parent = anyOf(() => true);
					if (parent !== undefined)
						step = {
							kind: "add",
							parent,
							className: ADDED[whole(ADDED.length)],
							name: `New${i}`,
						};
				} else if (roll < 0.4) {
					kind = "delete";
					// Now and then a service, which stays.
					const target = anyOf(next() < 0.05 ? () => true : loose);
					if (target !== undefined) step = { kind: "delete", target };
				} else if (roll < 0.54) {
					kind = "duplicate";
					const target = anyOf(loose);
					if (target !== undefined) step = { kind: "duplicate", target };
				} else if (roll < 0.62) {
					kind = "move";
					const [target, parent] = [anyOf(loose), anyOf(() => true)];
					if (target !== undefined && parent !== undefined) step = { kind: "move", target, parent };
				} else if (roll < 0.78) {
					const last = done.pop();
					if (last) {
						const redo = change(last, `undo: ${last.kind}`);
						if (redo) undone.push(redo);
					}
					continue;
				} else if (roll < 0.86) {
					const last = undone.pop();
					if (last) {
						const undo = change(last, `redo: ${last.kind}`);
						if (undo) done.push(undo);
					}
					continue;
				} else {
					write();
					continue;
				}
				if (!step) continue;
				const undo = change(step, kind);
				if (undo) {
					done.push(undo);
					undone.length = 0;
				}
			}
			// Each undone to the last, the place a property was written to between them.
			while (done.length) {
				const last = done.pop() as Step;
				change(last, `undo: ${last.kind}`);
				if (next() < 0.2) write();
			}

			// Every kind of change was made, undone and redone, and some refused, as
			// canary.388 refused them; and nearly every one was checked where the
			// place changed, its document kept, and not read back whole.
			for (const kind of [
				"add",
				"delete",
				"duplicate",
				"move",
				"undo: delete",
				"undo: restore",
				"undo: move",
				"redo: delete",
				"redo: restore",
				"redo: move",
				"property",
			])
				expect(made[kind] ?? 0, kind).toBeGreaterThan(0);
			expect(refused).toBeGreaterThan(0);
			expect(inPlace).toBeGreaterThan(150);
			expect(readBack).toBe(0);
		}, 120_000);
	}
});

/** A change by both writers from the same place: canary.388's, and this one's on `doc`. */
function both(bytes: Uint8Array, doc: RbxDocument, step: Step, seed: number) {
	const order = outlinePlace(readRbx(bytes)).order;
	// Named by where they are in the place, which is the same in any reading of it.
	const kept: KeptDocument = { doc };
	flatIds(seed);
	const expected = canary388.changeInstances(
		bytes,
		changeOf(step, order) as canary388.InstanceChange,
	);
	const got = changeInstances(bytes, changeOf(step, order) as InstanceChange, kept);
	vi.restoreAllMocks();
	return { expected, got, kept, reading: takeReadBack(got.bytes) as RbxDocument };
}

describe("a document that is not the reading of its place", () => {
	const named = (doc: RbxDocument, name: string) =>
		doc.instances.find((inst) => inst.name === name) as RbxInstance;
	const at = (doc: RbxDocument, name: string) => outlinePlace(doc).order.indexOf(named(doc, name));

	/** Each way a document might differ from its file, in an instance no change here takes out. */
	const DRIFTS: [string, (doc: RbxDocument) => void][] = [
		[
			"a number",
			(doc) => named(doc, "Loose").props.set("Transparency", { type: "Float32", value: 0.5 }),
		],
		[
			"a CFrame",
			(doc) =>
				named(doc, "Solo").props.set("CFrame", {
					type: "CFrame",
					value: { position: [9, 9, 9], rotation: IDENTITY },
				}),
		],
		[
			"text",
			(doc) =>
				named(doc, "Loose").props.set("Name", { type: "String", value: utf8.encode("Loose") }) &&
				named(doc, "Solo").props.set("Name", { type: "String", value: utf8.encode("Sole") }),
		],
		[
			"what a reference points at",
			(doc) =>
				named(doc, "ToNothing").props.set("Value", { type: "Ref", value: named(doc, "Solo") }),
		],
		[
			"a reference to nothing",
			(doc) => named(doc, "ToStuff").props.set("Value", { type: "Ref", value: null }),
		],
		[
			"where an instance is",
			(doc) => {
				named(doc, "Solo").parent = named(doc, "Stuff");
			},
		],
	];
	/** Changes that write the parts' class again, and one that does not. */
	const CHANGES: [string, (doc: RbxDocument) => Step, boolean][] = [
		["a part deleted", (doc) => ({ kind: "delete", target: at(doc, "Wheel") }), true],
		["a model duplicated", (doc) => ({ kind: "duplicate", target: at(doc, "Car") }), true],
		[
			"a part added",
			(doc) => ({ kind: "add", parent: at(doc, "Workspace"), className: "Part", name: "New" }),
			true,
		],
		[
			"a folder moved",
			(doc) => ({ kind: "move", target: at(doc, "Empty"), parent: at(doc, "Stuff") }),
			false,
		],
	];

	for (const [drift, differ] of DRIFTS)
		it(`is let go, and the change made from the place alone: ${drift}`, () => {
			let seed = 0;
			for (const compression of ["zstd", "lz4"] as const)
				for (const [what, step, writesParts] of CHANGES) {
					const bytes = fixture(compression);
					const doc = readRbx(bytes);
					differ(doc);
					const { expected, got, kept, reading } = both(bytes, doc, step(readRbx(bytes)), ++seed);
					// What canary.388 writes from the place, whatever the document held.
					expect(sameBytes(got.bytes, expected.bytes), `${what}, ${compression}`).toBe(true);
					expect(told(got)).toEqual(told(expected));
					// Found, where the change wrote or read what differed: a reference and a
					// parent always, a value where its class was written again. Not found,
					// it was not written either: the place has what it had.
					const read = /reference|where/.test(drift) || writesParts;
					expect(reading !== doc, `${what}, ${compression}`).toBe(read);
					if (read) expect(plain(reading)).toEqual(plain(readRbx(got.bytes)));
					expect(kept.changed).toBe(true);
				}
		});

	it("is not what a tree put back is fitted to: the tree goes back as it came", () => {
		for (const compression of ["zstd", "none"] as const) {
			let bytes = fixture(compression);
			let doc = readRbx(bytes);
			// A wheel, and the beam in it that points at two attachments outside it.
			const deleted = both(bytes, doc, { kind: "delete", target: at(doc, "Wheel") }, 1);
			expect(deleted.reading).toBe(doc);
			bytes = deleted.got.bytes;
			const now = new Map(outlinePlace(doc).order.map((inst, i) => [inst, i]));
			const back = stepOf(deleted.got.undo, (inst) => now.get(inst)) as Step;
			expect(back.kind).toBe("restore");
			// Put back into a document that differs from the place, and into one that does not.
			for (const differs of [true, false]) {
				doc = readRbx(bytes);
				if (differs) named(doc, "Loose").props.set("Transparency", { type: "Float32", value: 0.5 });
				const { expected, got, reading } = both(bytes, doc, back, 2);
				expect(sameBytes(got.bytes, expected.bytes)).toBe(true);
				expect(told(got)).toEqual(told(expected));
				expect(reading !== doc).toBe(differs);
				expect(plain(reading)).toEqual(plain(readRbx(got.bytes)));
				const trail = named(reading, "Trail");
				expect((trail.props.get("Attachment0")?.value as RbxInstance).name).toBe("A0");
				expect(named(reading, "Loose").props.get("Transparency")?.value).toBe(Math.fround(0.4));
			}
		}
	});

	it("is not written from columns kept for a class when a value was set past them", () => {
		for (const told of [false, true]) {
			let bytes = fixture("zstd");
			const doc = readRbx(bytes);
			// A change that writes the parts, and keeps their columns for the next.
			const part: Step = {
				kind: "add",
				parent: at(doc, "Workspace"),
				className: "Part",
				name: "New",
			};
			const first = both(bytes, doc, part, 1);
			expect(first.reading).toBe(doc);
			bytes = first.got.bytes;
			// A value written to the place and set in the document: as a property
			// change does it, which tells the columns kept, and by hand, which does not.
			const out = writeProperties(bytes, doc, [
				{ inst: named(doc, "Loose"), stored: "Transparency", value: 0.75 },
			]);
			const write = takeChecked(out) as CheckedWrite;
			if (told) expect(applyChecked(write)).toBeDefined();
			else {
				for (const { inst, stored, prop } of write.changes) inst.props.set(stored, prop);
				setLayout(doc, write.to);
			}
			bytes = out;
			expect(plain(doc)).toEqual(plain(readRbx(bytes)));
			// The parts written again. From columns that have the value, the document
			// is kept; from columns that do not, the check finds the part written
			// as it was, and the change is made from the place alone.
			const second = both(bytes, doc, { kind: "duplicate", target: at(doc, "Solo") }, 2);
			expect(sameBytes(second.got.bytes, second.expected.bytes)).toBe(true);
			expect(second.reading === doc).toBe(told);
			expect(named(second.reading, "Loose").props.get("Transparency")?.value).toBe(0.75);
			expect(plain(second.reading)).toEqual(plain(readRbx(second.got.bytes)));
		}
	});

	it("is read again where the place's shared strings grew, which the check does not judge", () => {
		// Parts with tags, and no empty one in the table for a new part's to be.
		const part = (name: string): FixtureInstance => ({
			className: "Part",
			name,
			props: { Tags: { type: 28, value: 0 } },
		});
		const bytes = buildPlace([service("Workspace", [part("A"), part("B")])], "lz4", [
			utf8.encode("first"),
		]);
		const doc = readRbx(bytes);
		const step: Step = { kind: "add", parent: at(doc, "Workspace"), className: "Part", name: "C" };
		const { expected, got, reading } = both(bytes, doc, step, 3);
		expect(sameBytes(got.bytes, expected.bytes)).toBe(true);
		expect(reading).not.toBe(doc);
		expect(plain(reading)).toEqual(plain(readRbx(got.bytes)));
		// And from there on it is kept: the table has the empty string now.
		const again: Step = {
			kind: "add",
			parent: at(reading, "Workspace"),
			className: "Part",
			name: "D",
		};
		const next = both(got.bytes, reading, again, 4);
		expect(sameBytes(next.got.bytes, next.expected.bytes)).toBe(true);
		expect(next.reading).toBe(reading);
		expect(plain(reading)).toEqual(plain(readRbx(next.got.bytes)));
	});
});
