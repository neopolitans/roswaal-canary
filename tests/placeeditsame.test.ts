/**
 * A place written one property at a time comes out as 1.1.0-canary.388 wrote
 * it, byte for byte, whatever is written and however the write is checked:
 * random writes of every kind, to places Studio, Rojo and Roswaal wrote, each
 * held to that version's writer (`placeedit388.ts`). And the document written
 * to, kept with each value written set in it, is what reading the place
 * written gives, after every one of them.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { layoutOf } from "../src/core/rbx/binary.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { documentDifference, sameBytes } from "../src/core/rbx/compare.js";
import type { Prop, PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import {
	applyChecked,
	checkWrite,
	type PropertyWrite,
	takeChecked,
	takeReadBack,
	unstoredValue,
	withProperty,
	writeProperties,
	writeProperty,
} from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import * as canary388 from "./placeedit388.js";
import {
	plain,
	randomBatch,
	randomValue,
	randomWrite,
	seeded,
	WRITTEN,
	writesIn,
} from "./placeedits.js";
import { buildPlace, type Compression, type FixtureInstance, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M103 = path.join(import.meta.dirname, "..", "examples", "m103");

/** A place of every type the fixtures write, three or four instances a class. */
function fixture(compression: Compression): Uint8Array {
	const part = (name: string, n: number): FixtureInstance => ({
		className: "Part",
		name,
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
		},
	});
	const frame = (name: string, n: number): FixtureInstance => ({
		className: "Frame",
		name,
		props: {
			Size: { type: 7, value: [0.5, n, 0.25, -n] },
			Corner: { type: 6, value: [0.1 * n, n] },
			AnchorPoint: { type: 13, value: [0.5, n] },
			Slice: { type: 24, value: [n, 2, 3, 4] },
			BackgroundColor3: { type: 12, value: [0.5, 0.25, 1] },
			Range: { type: 23, value: [n, n + 1] },
			Tags: { type: 28, value: n % 2 },
		},
	});
	return buildPlace(
		[
			service("Workspace", [part("A", 1), part("B", 2), part("C", 3), part("D", 4)]),
			service("StarterGui", [frame("One", 1), frame("Two", 2), frame("Three", 3)]),
			{ className: "NumberValue", name: "Gold", props: { Value: { type: 5, value: 1.5 } } },
			{ className: "NumberValue", name: "Silver", props: { Value: { type: 5, value: -2 } } },
			{ className: "IntValue", name: "Coins", props: { Value: { type: 27, value: -4 } } },
			{ className: "IntValue", name: "Gems", props: { Value: { type: 27, value: 9 } } },
			{ className: "Team", name: "Red", props: { TeamColor: { type: 11, value: 21 } } },
			{ className: "Team", name: "Blue", props: { TeamColor: { type: 11, value: 23 } } },
			{ className: "SpawnLocation", name: "Spawn", props: { Duration: { type: 3, value: 10 } } },
			{ className: "ObjectValue", name: "Target", props: { Value: { type: 19, value: 1 } } },
			{ className: "ObjectValue", name: "Other", props: { Value: { type: 19, value: -1 } } },
			{ className: "ObjectValue", name: "Third", props: { Value: { type: 19, value: 3 } } },
		],
		compression,
		[utf8.encode("first"), new Uint8Array(0)],
	);
}

/** A place as Roswaal writes one: only the properties set, so most classes lack some. */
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
			]),
		};
		ws.children.push(part);
		doc.instances.push(part);
	}
	return writeBinaryPlace(doc);
}

/** Each place, and how many of `WRITTEN`'s types it holds: every one but an OptionalCFrame, in a fixture. */
const PLACES: [string, () => Uint8Array, number][] = [
	["a place Studio saved", () => new Uint8Array(readFileSync(path.join(M103, "place.rbxl"))), 20],
	[
		"a second place Studio saved",
		() => new Uint8Array(readFileSync(path.join(M103, "native", "place.rbxl"))),
		20,
	],
	["a place stored as it is", () => fixture("none"), 19],
	["an LZ4 place", () => fixture("lz4"), 19],
	["a zstd place", () => fixture("zstd"), 19],
	["a place Roswaal wrote", written, 12],
];

/** What a write gave: its bytes, or the words it refused with. */
function outcome(write: () => Uint8Array): Uint8Array | string {
	try {
		return write();
	} catch (err) {
		return `refused: ${err instanceof Error ? err.message : String(err)}`;
	}
}

/**
 * Makes `writes` to `bytes`, which `doc` is the reading of, and holds the
 * result to canary.388's from a reading of its own. Answers the place as
 * written, or undefined when both refused alike.
 */
function sameAs388(
	bytes: Uint8Array,
	doc: RbxDocument,
	writes: PropertyWrite[],
): Uint8Array | undefined {
	const fresh = readRbx(bytes);
	const expected = outcome(() =>
		canary388.writeProperties(bytes, fresh, writesIn(writes, doc, fresh)),
	);
	const got = outcome(() => writeProperties(bytes, doc, writes));
	if (typeof expected === "string" || typeof got === "string") {
		expect(got).toBe(expected);
		return undefined;
	}
	// Not `toEqual`, which would print two whole places for one differing byte.
	expect(sameBytes(got, expected), "the bytes canary.388 writes").toBe(true);
	return got;
}

describe("a place written a property at a time", () => {
	for (const [name, make, holds] of PLACES) {
		it(`is what canary.388 wrote, for every kind of value: ${name}`, () => {
			const next = seeded(388);
			let bytes = make();
			let doc = readRbx(bytes);
			const kinds = new Set<PropType>();
			let refused = 0;
			let kept = 0;
			const step = (writes: PropertyWrite[]) => {
				const types = writes.map((w) => w.inst.props.get(w.stored)!.type);
				const out = sameAs388(bytes, doc, writes);
				if (!out) {
					refused++;
					return;
				}
				for (const type of types) kinds.add(type);
				// Checked where it changed, all but a shared string: and so not read back whole.
				const shared = types.includes("SharedString");
				expect(checkWrite(bytes, out, doc, writes)).toBe(!shared);
				const readBack = takeReadBack(out);
				const write = takeChecked(out);
				expect(readBack !== undefined).toBe(shared);
				expect(write !== undefined).toBe(!shared);
				const again = readRbx(out);
				bytes = out;
				if (write) {
					// The document written to, with what was written set in it, is the
					// reading of the place written: to the order of every instance's
					// properties, and its name.
					expect(write.doc).toBe(doc);
					expect(applyChecked(write)).toBeDefined();
					kept++;
					// Once: a document moved on is not moved again.
					expect(applyChecked(write)).toBeUndefined();
				} else doc = readBack as RbxDocument;
				expect(plain(doc)).toEqual(plain(again));
				expect(documentDifference(doc, again)).toBeUndefined();
				// Its index of the place's chunks too: where each one now is.
				expect(layoutOf(doc)?.source).toBe(out);
				expect(layoutOf(doc)?.at).toEqual(layoutOf(again)?.at);
				expect(layoutOf(doc)?.sizes).toEqual(layoutOf(again)?.sizes);
			};
			// One of every type the place holds, a Name, then whatever comes.
			for (const type of WRITTEN) {
				const write = randomWrite(doc, next, type);
				if (write) step([write]);
			}
			const named = doc.instances.find((inst) => !inst.service && inst.ref !== undefined)!;
			step([
				{
					inst: named,
					stored: "Name",
					value: randomValue("String", undefined, doc, next, "Name"),
				},
			]);
			for (let i = 0; i < 120; i++)
				step(next() < 0.35 ? randomBatch(doc, next) : [randomWrite(doc, next)!]);
			// Every kind the place holds was written, and none of it refused.
			expect([kinds.size, refused]).toEqual([holds, 0]);
			expect(kept).toBeGreaterThan(100);
		}, 60_000);
	}

	const LACKING: [string, () => Uint8Array, [string, string][]][] = [
		[
			"attributes and tags, beside a table of shared strings",
			() => fixture("none"),
			[
				["Part", "AttributesSerialize"],
				["Part", "Tags"],
				["NumberValue", "Tags"],
				["Workspace", "AttributesSerialize"],
			],
		],
		[
			"tags, and the table they are kept in",
			() =>
				buildPlace(
					[
						service("Workspace", [
							{ className: "Part", name: "A" },
							{ className: "Part", name: "B" },
						]),
					],
					"zstd",
				),
			[
				["Part", "Tags"],
				["Part", "AttributesSerialize"],
				["Workspace", "Tags"],
			],
		],
		[
			"what a class's instances start with",
			written,
			[
				["Part", "Transparency"],
				["Part", "CanCollide"],
				["Part", "Material"],
			],
		],
	];
	for (const [name, make, lacking] of LACKING) {
		it(`is what canary.388 wrote where the place is given a property first: ${name}`, () => {
			const next = seeded(7);
			let bytes = make();
			let doc = readRbx(bytes);
			for (const [className, stored] of lacking) {
				const inst = doc.instances.find((other) => other.className === className)!;
				const missing = unstoredValue(inst, stored);
				expect(missing, `${className}.${stored} is not stored yet`).toBeDefined();
				const fresh = readRbx(bytes);
				const given = withProperty(bytes, doc, className, stored, missing!);
				expect(
					sameBytes(given, canary388.withProperty(bytes, fresh, className, stored, missing!)),
				).toBe(true);
				const [has, had] = [readRbx(given), readRbx(given)];
				const at = doc.instances.indexOf(inst);
				const value = randomValue(missing!.type, missing!.value, has, next, stored);
				const out = writeProperty(given, has, has.instances[at], stored, value, { whole: true });
				const expected = canary388.writeProperty(given, had, had.instances[at], stored, value);
				expect(sameBytes(out, expected), `${className}.${stored}`).toBe(true);
				// Read back whole, as it always was, and that reading handed on.
				const readBack = takeReadBack(out);
				expect(readBack).toBeDefined();
				bytes = out;
				doc = readRbx(out);
				expect(plain(readBack!)).toEqual(plain(doc));
				expect(doc.instances[at].props.get(stored)?.type).toBe(missing!.type);
			}
		});
	}
});
