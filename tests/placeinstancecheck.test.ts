/**
 * The check an instance change gets: a binary place judged where it differs
 * from the one changed, in place of being read back whole
 * (`instanceCheck.ts`).
 *
 * Two things are held here. That a column judged by its instances' bytes is
 * judged as the reader reads it, for every type judged that way: whatever
 * `separateColumn` passes, `readValues` reads as the instances it had and
 * the new ones it was told of. And that whatever `checkChange` passes reads
 * as the document, through every fault a written place could have: a byte of
 * any chunk changed, a chunk gone, twice, stale or another's, a header that
 * counts wrong, a file cut short.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { type BinaryLayout, layoutOf, Reader, readValues } from "../src/core/rbx/binary.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import {
	chunkData,
	FIRST_CHUNK,
	putU32,
	readChunks,
	sealChunk,
	u32,
} from "../src/core/rbx/chunks.js";
import { exactly, sameBytes } from "../src/core/rbx/compare.js";
import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { takeReadBack } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	applyChange,
	checkChange,
	type Run,
	SEPARATE,
	separateColumn,
} from "../src/core/rbx/instanceCheck.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { lz4Decompress } from "../src/core/rbx/lz4.js";
import {
	Bytes,
	binaryValues,
	classChunks,
	SharedStrings,
	uniqueIdInto,
	writeBinaryPlace,
} from "../src/core/rbx/serialize.js";
import { uniqueIdToBinary } from "../src/core/rbx/uniqueId.js";
import { plain, seeded } from "./placeedits.js";
import * as canary388 from "./placeserialize388.js";
import { buildPlace, type Compression, type FixtureInstance, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");

// ---------------------------------------------------------------------------
// A column judged by its instances' bytes
// ---------------------------------------------------------------------------

/** The types judged by their bytes: the byte naming each, and the name the writer knows it by. */
const TYPES: [number, string][] = [
	[1, "String"],
	[2, "Bool"],
	[3, "Int32"],
	[4, "Float32"],
	[5, "Float64"],
	[6, "UDim"],
	[7, "UDim2"],
	[8, "Ray"],
	[9, "Faces"],
	[10, "Axes"],
	[11, "BrickColor"],
	[12, "Color3"],
	[13, "Vector2"],
	[14, "Vector3"],
	[16, "CFrame"],
	[18, "Enum"],
	[20, "Vector3int16"],
	[21, "NumberSequence"],
	[22, "ColorSequence"],
	[23, "NumberRange"],
	[24, "Rect"],
	[25, "PhysicalProperties"],
	[26, "Color3uint8"],
	[27, "Int64"],
	[28, "SharedString"],
	[29, "String"],
	[31, "UniqueId"],
	[32, "Font"],
	[33, "SecurityCapabilities"],
];

/** A value of a type, as the document holds one. */
function valueOf(type: string, next: () => number): unknown {
	const whole = (span: number) => Math.floor(next() * span);
	const real = () =>
		next() < 0.1 ? [0, -0, Number.NaN, Infinity][whole(4)] : (next() - 0.5) * 2000;
	const reals = (n: number) => Array.from({ length: n }, real);
	const letters = () => Array.from({ length: whole(9) }, () => "abé✓ 0"[whole(6)]).join("");
	const hex = (n: number) =>
		Array.from({ length: n }, () => "0123456789abcdef"[whole(16)]).join("");
	switch (type) {
		case "String":
		case "SharedString":
			return utf8.encode(letters());
		case "Bool":
			return next() < 0.5;
		case "Int32":
			return next() < 0.2 ? [-(2 ** 31), 2 ** 31 - 1, 0, -1][whole(4)] : whole(2001) - 1000;
		case "Float32":
		case "Float64":
			return real();
		case "UDim":
			return [real(), whole(2001) - 1000];
		case "UDim2":
			return [real(), whole(2001) - 1000, real(), whole(2001) - 1000];
		case "Ray":
			return reals(6);
		case "Faces":
		case "Axes":
			return whole(64);
		case "BrickColor":
		case "Enum":
			return whole(2 ** 32);
		case "Color3":
		case "Vector3":
			return reals(3);
		case "Vector2":
		case "NumberRange":
			return reals(2);
		case "Rect":
			return reals(4);
		case "CFrame":
			return { position: reals(3), rotation: next() < 0.4 ? [...IDENTITY] : reals(9) };
		case "Vector3int16":
			return [whole(65536) - 32768, whole(65536) - 32768, whole(65536) - 32768];
		case "NumberSequence":
			return Array.from({ length: whole(4) }, () => reals(3));
		case "ColorSequence":
			return Array.from({ length: whole(4) }, () => reals(5));
		case "PhysicalProperties": {
			const flag = [0, 1, 3][whole(3)];
			return { flag, values: flag ? reals(flag === 3 ? 6 : 5) : [] };
		}
		case "Color3uint8":
			return [whole(256), whole(256), whole(256)];
		case "Int64":
		case "SecurityCapabilities": {
			const big = (BigInt(whole(2 ** 31)) << 32n) | BigInt(whole(2 ** 32));
			return type === "Int64" && next() < 0.5 ? -big : big;
		}
		case "UniqueId":
			return hex(32);
		case "Font":
			return {
				family: letters(),
				weight: 100 * (1 + whole(9)),
				style: whole(2),
				cachedFaceId: letters(),
			};
		default:
			throw new Error(`no ${type}`);
	}
}

/** A PROP chunk's payload: class 7's column `Value`, of the type `byte` names, holding `values`. */
function column(byte: number, type: string, values: unknown[], shared: SharedStrings): Uint8Array {
	const w = new Bytes();
	w.u32(7);
	w.string("Value");
	w.u8(byte);
	binaryValues(w, "Value", type, values, new Map(), shared);
	return w.done();
}

/** A CFrame column as Studio writes one: a square turn as one byte, any other as its nine floats. */
function studioFrames(
	values: { position: number[]; rotation: number[]; id: number }[],
): Uint8Array {
	const w = new Bytes();
	w.u32(7);
	w.string("Value");
	w.u8(16);
	for (const v of values) {
		w.u8(v.id);
		if (v.id === 0) for (const c of v.rotation) w.f32(c);
	}
	for (let k = 0; k < 3; k++) w.floats(values.map((v) => v.position[k]));
	return w.done();
}

/** The values of a column, as the reader reads them; undefined where it will not. */
function read(data: Uint8Array, count: number, table: Uint8Array[]): unknown[] | undefined {
	const r = new Reader(data);
	r.u32();
	r.string();
	try {
		return readValues(r, r.u8(), count, table)?.[1];
	} catch {
		return undefined;
	}
}

/** The values `mine` holds, the bytes `separateColumn` answered with, as the reader reads them. */
function readMine(
	type: number,
	mine: Uint8Array,
	count: number,
	table: Uint8Array[],
): unknown[] | undefined {
	try {
		return readValues(new Reader(mine), type, count, table)?.[1];
	} catch {
		return undefined;
	}
}

/** A column's instances after a change: some it had, in what order they come, and some new. */
function changed(countBefore: number, next: () => number) {
	const from: (number | undefined)[] = [];
	for (let slot = 0; slot < countBefore; slot++) if (next() < 0.8) from.push(slot);
	// Now and then out of their order, which no change makes and the check must still judge.
	if (next() < 0.2 && from.length > 1) {
		const [a, b] = [Math.floor(next() * from.length), Math.floor(next() * from.length)];
		[from[a], from[b]] = [from[b], from[a]];
	}
	for (let n = Math.floor(next() * 3); n > 0; n--)
		from.splice(Math.floor(next() * (from.length + 1)), 0, undefined);
	const runs: Run[] = [];
	const added: number[] = [];
	let run: Run | undefined;
	from.forEach((was, slot) => {
		if (was === undefined) {
			added.push(slot);
			run = undefined;
		} else if (run && run.from + run.count === was) run.count++;
		else {
			run = { to: slot, from: was, count: 1 };
			runs.push(run);
		}
	});
	return { from, runs, added };
}

describe("a column judged by its instances' bytes", () => {
	it("has a shape for every type that keeps its instances' bytes apart", () => {
		expect(Object.keys(SEPARATE).map(Number)).toEqual(TYPES.map(([byte]) => byte));
	});

	for (const [byte, type] of TYPES) {
		it(`is read as it was judged, whatever byte of it is wrong: type ${byte}`, () => {
			const next = seeded(1000 + byte);
			let passed = 0;
			let caught = 0;
			let harmless = 0;
			for (let round = 0; round < 60; round++) {
				const shared = new SharedStrings();
				const countBefore = Math.floor(next() * 9);
				const old = Array.from({ length: countBefore }, () => valueOf(type, next));
				const { from, runs, added } = changed(countBefore, next);
				const values = from.map((was) => (was === undefined ? valueOf(type, next) : old[was]));
				const before = column(byte, type, old, shared);
				const now = column(byte, type, values, shared);
				const table = shared.values.map((v) => v.bytes);
				const had = read(before, countBefore, table) as unknown[];
				expect(had).toBeDefined();

				/** What `separateColumn` passes is what the reader reads: or it passes nothing. */
				const judge = (data: Uint8Array): "passed" | "refused" => {
					const mine = separateColumn(byte, before, countBefore, data, from.length, runs, added);
					const fresh = mine && readMine(byte, mine, added.length, table);
					if (!fresh) return "refused";
					const whole = read(data, from.length, table);
					expect(whole, "a column passed is one the reader reads").toBeDefined();
					from.forEach((was, slot) => {
						const meant = was === undefined ? fresh[added.indexOf(slot)] : had[was];
						expect(exactly(whole?.[slot], meant), `instance ${slot}`).toBe(true);
					});
					return "passed";
				};
				// As written: passed, each new instance read as it was written.
				expect(judge(now)).toBe("passed");
				passed++;
				// A byte of it wrong, anywhere from its first value to its end.
				const start = 8 + u32(now, 4) + 1;
				for (let at = start; at < now.length; at++) {
					const wrong = now.slice();
					wrong[at] ^= 1 << Math.floor(next() * 8);
					if (judge(wrong) === "refused") caught++;
					else harmless++;
				}
				// A byte short, and a byte over.
				expect(judge(now.subarray(0, now.length - 1))).toBe("refused");
				const over = new Uint8Array(now.length + 1);
				over.set(now);
				expect(judge(over)).toBe("refused");
			}
			expect(passed).toBe(60);
			// A wrong byte of an instance the column had is always caught; of a new one, it is read.
			expect(caught).toBeGreaterThan(harmless / 4);
		});
	}

	it("judges a CFrame column by its bytes whether Studio wrote it or Roswaal", () => {
		const next = seeded(16);
		for (let round = 0; round < 80; round++) {
			const frame = () => ({
				position: [next() * 100, next() * 100, next() * 100],
				rotation: Array.from({ length: 9 }, () => next() - 0.5),
				id: next() < 0.6 ? [2, 3, 5, 6, 7, 9, 10, 12, 20, 36][Math.floor(next() * 10)] : 0,
			});
			const countBefore = 1 + Math.floor(next() * 8);
			const old = Array.from({ length: countBefore }, frame);
			const { from, runs, added } = changed(countBefore, next);
			const values = from.map((was) => (was === undefined ? frame() : old[was]));
			const [before, now] = [studioFrames(old), studioFrames(values)];
			const had = read(before, countBefore, []) as unknown[];
			const mine = separateColumn(16, before, countBefore, now, from.length, runs, added);
			expect(mine).toBeDefined();
			const fresh = readMine(16, mine as Uint8Array, added.length, []) as unknown[];
			const whole = read(now, from.length, []) as unknown[];
			from.forEach((was, slot) => {
				const meant = was === undefined ? fresh[added.indexOf(slot)] : had[was];
				expect(exactly(whole[slot], meant)).toBe(true);
			});
			// The same instances as Roswaal writes them, the whole matrix each: not the same
			// bytes as Studio's, so not judged by them, unless no instance has a square turn.
			const canonical = column(
				16,
				"CFrame",
				whole.map((v) => v),
				new SharedStrings(),
			);
			const judged = separateColumn(16, before, countBefore, canonical, from.length, runs, added);
			const turned = from.some((was) => was !== undefined && old[was].id !== 0);
			if (turned) expect(judged).toBeUndefined();
		}
	});

	it("writes a UniqueId's bytes as the slow way does, and leaves any other id to it", () => {
		const next = seeded(31);
		const out = new Uint8Array(16);
		for (let i = 0; i < 2000; i++) {
			const digits = i % 3 === 0 ? "0123456789ABCDEF" : "0123456789abcdef";
			const id = Array.from({ length: 32 }, () => digits[Math.floor(next() * 16)]).join("");
			expect(uniqueIdInto(out, id)).toBe(true);
			expect(sameBytes(out, uniqueIdToBinary(id))).toBe(true);
		}
		for (const id of ["f".repeat(32), "0".repeat(32), `8${"0".repeat(31)}`, `7${"f".repeat(31)}`]) {
			expect(uniqueIdInto(out, id)).toBe(true);
			expect(sameBytes(out, uniqueIdToBinary(id))).toBe(true);
		}
		for (const id of ["", "abc", "g".repeat(32), "0".repeat(33), `0x${"0".repeat(30)}`, 5, null])
			expect(uniqueIdInto(out, id)).toBe(false);
	});
});

describe("a column written", () => {
	it("is the bytes canary.388 wrote for it, for every type and whatever it holds", () => {
		const next = seeded(388);
		const types: [number, string][] = [
			...TYPES,
			[19, "Ref"],
			[30, "OptionalCFrame"],
			[34, "Content"],
		];
		for (const [byte, type] of types) {
			let made = 0;
			for (let round = 0; round < 40 || made < 20; round++) {
				const count = Math.floor(next() * 12);
				const targets = Array.from(
					{ length: 5 },
					() => ({ children: [] }) as unknown as RbxInstance,
				);
				const refs = new Map(targets.map((inst, i) => [inst, 7 * i - 3]));
				const value = () => {
					if (type === "Ref") return next() < 0.3 ? null : targets[Math.floor(next() * 6)];
					if (type === "OptionalCFrame") return next() < 0.4 ? null : valueOf("CFrame", next);
					if (type === "Content")
						return next() < 0.5 ? { source: 0 } : { source: 1, uri: `rbxassetid://${count}` };
					// Now and then nothing where a value should be, and a number that is not whole.
					if (type === "Int32" && next() < 0.1) return next() * 100;
					return next() < 0.03 ? undefined : valueOf(type, next);
				};
				const values = Array.from({ length: count }, value);
				const [mine, theirs] = [new Bytes(), new canary388.Bytes()];
				const [a, b] = [new SharedStrings(), new canary388.SharedStrings()];
				const written = (write: () => void): string => {
					try {
						write();
						return "written";
					} catch (err) {
						return err instanceof Error ? err.message : String(err);
					}
				};
				// Written the same, or refused the same: a value that is not the type's.
				const wrote = written(() => binaryValues(mine, "Value", type, values, refs, a));
				expect(wrote).toBe(
					written(() => canary388.binaryValues(theirs, "Value", type, values, refs, b)),
				);
				if (wrote !== "written") continue;
				made++;
				expect(sameBytes(mine.done(), theirs.done()), `${type} (${byte})`).toBe(true);
				expect(a.values.map((v) => v.key)).toEqual(b.values.map((v) => v.key));
			}
		}
	});

	it("is the bytes canary.388 wrote for a whole class, with and without its columns kept", () => {
		const next = seeded(9);
		for (let round = 0; round < 30; round++) {
			const kinds = TYPES.filter(([byte]) => byte !== 29 && next() < 0.5);
			const make = (name: string, lacking: boolean): RbxInstance => ({
				className: "Thing",
				name,
				parent: null,
				children: [],
				service: false,
				props: new Map<string, Prop>(
					kinds
						// Now and then an instance without one of them: a blank is written for it.
						.filter(() => !lacking || next() < 0.9)
						.map(([byte, type]) => [
							`P${byte}`,
							{ type: type as Prop["type"], value: valueOf(type, next) },
						]),
				),
			});
			const had = Array.from({ length: 1 + Math.floor(next() * 8) }, (_, i) =>
				make(`Had${i}`, false),
			);
			const slots = new Map(had.map((inst, slot) => [inst, slot]));
			const known = {
				slot: (inst: RbxInstance) => slots.get(inst),
				columns: new Map(
					kinds.map(([byte, type]) => [
						`P${byte}`,
						{ type, values: had.map((inst) => inst.props.get(`P${byte}`)?.value) },
					]),
				),
			};
			// Some of those it had, in their order, and some new.
			const members = [
				...had.filter(() => next() < 0.8),
				...Array.from({ length: Math.floor(next() * 3) }, (_, i) => make(`New${i}`, true)),
			];
			const refs = new Map(members.map((inst, i) => [inst, i]));
			const expected = canary388.classChunks(
				3,
				"Thing",
				members,
				refs,
				new canary388.SharedStrings(),
			);
			for (const given of [undefined, known]) {
				const got = classChunks(3, "Thing", members, refs, new SharedStrings(), given);
				expect(sameBytes(got.inst, expected.inst)).toBe(true);
				expect(got.props.length).toBe(expected.props.length);
				got.props.forEach((chunk, i) => expect(sameBytes(chunk, expected.props[i])).toBe(true));
			}
		}
	});
});

describe("an LZ4 match", () => {
	it("is copied as a byte at a time would copy it, whatever its offset and length", () => {
		const next = seeded(4);
		for (let offset = 1; offset <= 70; offset++)
			for (const match of [4, 5, 15, 16, 17, 31, 64, 69, 70, 71, 140, 300, 1000]) {
				// Some literals, a match that far back and that long, and five literals to end on.
				const literals = Uint8Array.from({ length: offset + 3 }, () => Math.floor(next() * 256));
				const tail = Uint8Array.from({ length: 5 }, () => Math.floor(next() * 256));
				const block: number[] = [];
				const lengths = (n: number) => {
					for (; n >= 255; n -= 255) block.push(255);
					block.push(n);
				};
				block.push((Math.min(literals.length, 15) << 4) | Math.min(match - 4, 15));
				if (literals.length >= 15) lengths(literals.length - 15);
				block.push(...literals, offset & 255, offset >> 8);
				if (match - 4 >= 15) lengths(match - 4 - 15);
				block.push(tail.length << 4, ...tail);
				const expected = [...literals];
				for (let i = 0; i < match; i++) expected.push(expected[expected.length - offset]);
				expected.push(...tail);
				const out = lz4Decompress(Uint8Array.from(block), expected.length);
				expect(sameBytes(out, Uint8Array.from(expected)), `offset ${offset}, ${match} long`).toBe(
					true,
				);
			}
	});
});

// ---------------------------------------------------------------------------
// A place judged where it changed
// ---------------------------------------------------------------------------

/** A place with trees, references between and into them, and a table of shared strings. */
function fixture(compression: Compression): Uint8Array {
	const part = (name: string, n: number, children: FixtureInstance[] = []): FixtureInstance => ({
		className: "Part",
		name,
		children,
		props: {
			Anchored: { type: 2, value: n % 2 === 0 },
			Transparency: { type: 4, value: n / 10 },
			size: { type: 14, value: [n, 2, 4] },
			CFrame: {
				type: 16,
				value: { position: [n, 2 * n, 3 * n], rotation: IDENTITY, ...(n % 2 ? { id: 2 } : {}) },
			},
			UniqueId: { type: 31, value: n.toString(16).padStart(32, "0") },
			Tags: { type: 28, value: n % 2 },
		},
	});
	const pointer = (name: string, at: number): FixtureInstance => ({
		className: "ObjectValue",
		name,
		props: { Value: { type: 19, value: at } },
	});
	// Referents: Workspace 0, Car 1, Body 2, Hook 3, Wheel 4, Loose 5, Stuff 6, ...
	return buildPlace(
		[
			service("Workspace", [
				{
					className: "Model",
					name: "Car",
					props: { PrimaryPart: { type: 19, value: 2 } },
					children: [
						part("Body", 1, [
							{
								className: "Attachment",
								name: "Hook",
								props: { CFrame: { type: 16, value: { position: [0, 1, 0], rotation: IDENTITY } } },
							},
						]),
						part("Wheel", 2),
					],
				},
				part("Loose", 3),
				{
					className: "Folder",
					name: "Stuff",
					children: [pointer("ToBody", 2), pointer("ToNothing", -1), pointer("ToLoose", 5)],
				},
				{ className: "SpawnLocation", name: "Spawn", props: { Duration: { type: 3, value: 10 } } },
			]),
			service("Lighting", []),
		],
		compression,
		[utf8.encode("first"), new Uint8Array(0)],
	);
}

/** A place as Roswaal writes one. */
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

const refOf = (doc: RbxDocument, name: string) =>
	doc.instances.find((inst) => inst.name === name || inst.className === name)?.ref as number;

/** Each place, and changes to make to it one after another, each naming instances by name. */
const SCENES: [string, () => Uint8Array, ((doc: RbxDocument) => InstanceChange)[]][] = [
	[
		"a zstd place",
		() => fixture("zstd"),
		[
			(doc) => ({ kind: "add", parent: refOf(doc, "Workspace"), className: "Part", name: "New" }),
			(doc) => ({ kind: "duplicate", target: refOf(doc, "Car") }),
			// Takes what three references point at, and leaves a referent to close up.
			(doc) => ({ kind: "delete", target: refOf(doc, "Body") }),
			(doc) => ({ kind: "add", parent: refOf(doc, "Stuff"), className: "Beam", name: "Beam" }),
			(doc) => ({ kind: "move", target: refOf(doc, "Loose"), parent: refOf(doc, "Stuff") }),
			// The last of its class.
			(doc) => ({ kind: "delete", target: refOf(doc, "Spawn") }),
			(doc) => ({
				kind: "group",
				targets: [refOf(doc, "Loose"), refOf(doc, "Car")],
				className: "Folder",
			}),
			(doc) => ({ kind: "ungroup", targets: [refOf(doc, "Car")] }),
		],
	],
	[
		"a place stored as it is",
		() => fixture("none"),
		[
			(doc) => ({ kind: "delete", target: refOf(doc, "Car") }),
			(doc) => ({ kind: "add", parent: refOf(doc, "Lighting"), className: "Folder", name: "F" }),
		],
	],
	[
		"a place Roswaal wrote",
		written,
		[
			(doc) => ({ kind: "duplicate", target: refOf(doc, "Barrel") }),
			(doc) => ({ kind: "delete", target: refOf(doc, "Crate") }),
			(doc) => ({ kind: "add", parent: refOf(doc, "Workspace"), className: "Script", name: "S" }),
		],
	],
	[
		"a place Studio saved",
		() => new Uint8Array(readFileSync(M103)),
		[
			(doc) => ({ kind: "add", parent: refOf(doc, "Workspace"), className: "Part", name: "New" }),
			(doc) => ({ kind: "duplicate", target: refOf(doc, "New") }),
			(doc) => ({ kind: "delete", target: refOf(doc, "New") }),
		],
	],
];

/**
 * A place with `count` of a scene's changes made, the last of them just now:
 * the place before it, that place's layout, the place written, and the
 * document, which is the reading of the place written.
 */
function made(
	make: () => Uint8Array,
	changes: ((doc: RbxDocument) => InstanceChange)[],
	count: number,
) {
	let bytes = make();
	const doc = readRbx(bytes);
	let before = bytes;
	let layout = layoutOf(doc) as BinaryLayout;
	let moved = new Set<RbxInstance>();
	for (const change of changes.slice(0, count)) {
		before = bytes;
		layout = layoutOf(doc) as BinaryLayout;
		const asked = change(doc);
		// The instances a move or a group takes elsewhere: those whose parent the check lets differ.
		const elsewhere: unknown[] =
			asked.kind === "move" ? [asked.target] : asked.kind === "group" ? [...asked.targets] : [];
		moved = new Set(
			doc.instances.filter(
				(i) =>
					elsewhere.includes(i.ref) ||
					(asked.kind === "ungroup" && asked.targets.includes(i.parent?.ref as number)),
			),
		);
		bytes = changeInstances(bytes, asked, { doc }).bytes;
		// Checked where it changed, and so the document kept: not read back whole.
		expect(takeReadBack(bytes)).toBe(doc);
	}
	return { before, layout, out: bytes, doc, moved };
}

/** A binary place from its header and chunks. */
function joined(header: Uint8Array, chunks: readonly Uint8Array[]): Uint8Array {
	const parts = [header, ...chunks];
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

/** `out` with its chunks, or its header, put through `change`. */
function rebuilt(
	out: Uint8Array,
	change: (chunks: Uint8Array[], header: Uint8Array) => Uint8Array[] | undefined,
): Uint8Array {
	const header = out.slice(0, FIRST_CHUNK);
	const chunks = readChunks(out).map((chunk) => chunk.whole);
	return joined(header, change(chunks, header) ?? chunks);
}

/** The reading of `bytes` as plain data, or why it cannot be read. */
function reading(bytes: Uint8Array): unknown {
	try {
		return plain(readRbx(bytes));
	} catch (err) {
		return `unreadable: ${err instanceof Error ? err.message : String(err)}`;
	}
}

describe("a place judged where an instance change changed it", () => {
	for (const [name, make, changes] of SCENES) {
		it(`passes only what reads as the document, a byte of any chunk wrong: ${name}`, () => {
			const next = seeded(77);
			let caught = 0;
			let harmless = 0;
			for (let count = 1; count <= changes.length; count++) {
				let scene = made(make, changes, count);
				// As written, it passes, and passing it leaves the document as it is.
				const shown = plain(scene.doc);
				const passed = checkChange(scene.before, scene.out, scene.doc, scene.layout, {
					moved: scene.moved,
				});
				expect(passed).toBeDefined();
				expect(plain(scene.doc)).toEqual(shown);
				expect(shown).toEqual(reading(scene.out));

				const old = readChunks(scene.before).map((chunk) => chunk.whole);
				let chunks = readChunks(scene.out);
				// Every chunk the change wrote, and some of those it left.
				const picked = chunks.flatMap((chunk, at) =>
					chunk.name !== "END\0" &&
					(!old.some((whole) => sameBytes(whole, chunk.whole)) || next() < 40 / chunks.length)
						? [at]
						: [],
				);
				for (const at of picked) {
					const length = chunkData(chunks[at]).length;
					const places = new Set([
						0,
						4,
						length - 1,
						...Array.from({ length: 5 }, () => Math.floor(next() * length)),
					]);
					for (const p of places) {
						if (p < 0 || p >= length) continue;
						const wrong = rebuilt(scene.out, (all) => {
							const data = chunkData(chunks[at]).slice();
							data[p] ^= 1 << Math.floor(next() * 8);
							all[at] = sealChunk(chunks[at].name, data);
							return all;
						});
						const verdict = checkChange(scene.before, wrong, scene.doc, scene.layout, {
							moved: scene.moved,
						});
						if (!verdict) {
							caught++;
							continue;
						}
						// Passed: then with what it found applied, the document is the reading of it.
						harmless++;
						applyChange(verdict);
						expect(plain(scene.doc), `${chunks[at].name} ${at}, byte ${p}`).toEqual(reading(wrong));
						// Made again: with new ids of its own, so its chunks are read again too.
						scene = made(make, changes, count);
						chunks = readChunks(scene.out);
					}
				}
			}
			expect(caught).toBeGreaterThan(20);
			// Passed with a byte changed: one the reader does not read, or reads the same.
			expect(harmless).toBeLessThan(caught / 4);
		}, 120_000);

		it(`passes nothing with a chunk gone, twice, stale or miscounted: ${name}`, () => {
			let refused = 0;
			const harmless: string[] = [];
			for (let count = 1; count <= changes.length; count++) {
				const scene = made(make, changes, count);
				const old = readChunks(scene.before);
				const now = readChunks(scene.out);
				const refuses = (what: string, wrong: Uint8Array) => {
					const verdict = checkChange(scene.before, wrong, scene.doc, scene.layout, {
						moved: scene.moved,
					});
					// What it does pass must still be the document: a stale chunk that
					// holds what the one written does, say.
					if (verdict && JSON.stringify(reading(wrong)) === JSON.stringify(plain(scene.doc))) {
						harmless.push(what);
						return;
					}
					expect(verdict, what).toBeUndefined();
					refused++;
				};
				const fresh = now.flatMap((chunk, at) =>
					old.some((o) => sameBytes(o.whole, chunk.whole)) ? [] : [at],
				);
				const kept = now.flatMap((chunk, at) =>
					chunk.name === "PROP" && old.some((o) => sameBytes(o.whole, chunk.whole)) ? [at] : [],
				);
				for (const at of [...fresh, ...kept.slice(0, 6)]) {
					refuses(
						`chunk ${at} gone`,
						rebuilt(scene.out, (all) => all.filter((_, i) => i !== at)),
					);
					refuses(
						`chunk ${at} twice`,
						rebuilt(scene.out, (all) => [...all.slice(0, at + 1), ...all.slice(at)]),
					);
				}
				// A chunk of the place before in place of the one written for the same column.
				for (const at of fresh) {
					if (now[at].name !== "PROP") continue;
					const head = (chunk: (typeof now)[number]) => {
						const data = chunkData(chunk);
						return data.subarray(0, 8 + u32(data, 4) + 1);
					};
					const stale = old.find((o) => o.name === "PROP" && sameBytes(head(o), head(now[at])));
					if (!stale) continue;
					refuses(
						`chunk ${at} stale`,
						rebuilt(scene.out, (all) => {
							all[at] = stale.whole;
							return all;
						}),
					);
				}
				// Another's: each written chunk in the place of the next of its kind.
				for (let i = 0; i + 1 < fresh.length; i++) {
					const [a, b] = [fresh[i], fresh[i + 1]];
					if (now[a].name !== now[b].name) continue;
					refuses(
						`chunks ${a} and ${b} each other's`,
						rebuilt(scene.out, (all) => {
							// The same bytes in the other's place: a column under the wrong class, or twice.
							all[a] = now[b].whole;
							return all;
						}),
					);
				}
				for (const [what, offset] of [
					["classes", 16],
					["instances", 20],
				] as const)
					for (const by of [1, -1])
						refuses(
							`the header's count of ${what}`,
							rebuilt(scene.out, (_, header) => {
								putU32(header, offset, u32(header, offset) + by);
								return undefined;
							}),
						);
				refuses(
					"a byte of the header",
					rebuilt(scene.out, (_, header) => {
						header[9] ^= 1;
						return undefined;
					}),
				);
				refuses("cut short", scene.out.subarray(0, scene.out.length - 5));
				const longer = new Uint8Array(scene.out.length + 3);
				longer.set(scene.out);
				refuses("bytes after its end", longer);
				// And the place before in place of the place written.
				refuses("the place as it was", scene.before);
			}
			expect(refused).toBeGreaterThan(30);
			// Passed, and the same place: only ever a chunk of the place before that reads as the one written.
			expect(harmless.filter((what) => !/ stale$/.test(what))).toEqual([]);
		}, 30_000); // Many whole readings of a Studio-saved place: slow on a loaded machine.
	}

	it("says nothing of a document that is not the reading of the place changed", () => {
		const [, make, changes] = SCENES[0];
		const { before, out, doc, layout } = made(make, changes, 1);
		expect(checkChange(before, out, doc, layout)).toBeDefined();
		// Another place's layout, and another's document.
		const other = readRbx(written());
		expect(checkChange(before, out, doc, layoutOf(other) as BinaryLayout)).toBeUndefined();
		expect(checkChange(before, out, other, layout)).toBeUndefined();
		expect(checkChange(out, out, doc, layout)).toBeUndefined();
		// A value the document has that the file does not.
		const part = doc.instances.find((inst) => inst.name === "New") as RbxInstance;
		const was = part.props.get("Transparency") as Prop;
		part.props.set("Transparency", { type: "Float32", value: 0.5 });
		expect(checkChange(before, out, doc, layout)).toBeUndefined();
		part.props.set("Transparency", was);
		expect(checkChange(before, out, doc, layout)).toBeDefined();
		// A reference that points elsewhere, in a class the change left as it was.
		const pointer = doc.instances.find((inst) => inst.name === "ToNothing") as RbxInstance;
		pointer.props.set("Value", { type: "Ref", value: part });
		expect(checkChange(before, out, doc, layout)).toBeUndefined();
		pointer.props.set("Value", { type: "Ref", value: null });
		expect(checkChange(before, out, doc, layout)).toBeDefined();
		// An instance in another's place among its parent's children is the parent table's to say.
		const stuff = doc.instances.find((inst) => inst.name === "Stuff") as RbxInstance;
		stuff.parent = part;
		expect(checkChange(before, out, doc, layout)).toBeUndefined();
	});
});
