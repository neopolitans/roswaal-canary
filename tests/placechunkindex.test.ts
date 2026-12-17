/**
 * The index of a binary place's chunks: what the reader records of each, the
 * write that goes straight to the chunk it changes by it, the index kept
 * right as chunks change length, and the index that is stale or wrong, which
 * costs a scan of every chunk and never a byte written.
 *
 * Chunks opened are counted, which is how a write by the index is told from
 * one that scanned: they write the same bytes.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const opened = vi.hoisted(() => ({ count: 0 }));
vi.mock("../src/core/rbx/chunks.js", async (original) => {
	const real = await original<typeof import("../src/core/rbx/chunks.js")>();
	return {
		...real,
		chunkData: (chunk: Parameters<typeof real.chunkData>[0]) => {
			opened.count++;
			return real.chunkData(chunk);
		},
	};
});

import { type BinaryLayout, columnKey, layoutOf, setLayout } from "../src/core/rbx/binary.js";
import {
	type Chunk,
	chunkData,
	FIRST_CHUNK,
	putReferents,
	putU32,
	readChunks,
	readReferents,
	sealChunk,
	u32,
} from "../src/core/rbx/chunks.js";
import { sameBytes } from "../src/core/rbx/compare.js";
import type { RbxDocument } from "../src/core/rbx/dom.js";
import {
	applyChecked,
	type PropertyWrite,
	takeChecked,
	takeReadBack,
	writeProperties,
} from "../src/core/rbx/edit.js";
import { RbxError, readRbx } from "../src/core/rbx/index.js";
import * as canary388 from "./placeedit388.js";
import { plain, randomWrite, seeded, writesIn } from "./placeedits.js";
import { buildPlace, type FixtureInstance, folder, service } from "./rbxfixture.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const studio = () => new Uint8Array(readFileSync(M103));
const text = new TextDecoder();

beforeEach(() => {
	opened.count = 0;
});

/** How many chunks `work` opened. */
function opens<T>(work: () => T): [T, number] {
	const before = opened.count;
	const out = work();
	return [out, opened.count - before];
}

/** A layout's index, as plain data. */
const indexOf = (layout: BinaryLayout | undefined) => ({
	chunks: layout?.chunks,
	at: layout?.at,
	sizes: layout?.sizes,
	insts: [...(layout?.insts ?? [])],
	columns: [...(layout?.columns ?? [])],
});

/** One part's Transparency, written to the place Studio saved. */
function aWrite() {
	const bytes = studio();
	const doc = readRbx(bytes);
	const part = doc.instances.filter((i) => i.className === "MeshPart")[3];
	const writes: PropertyWrite[] = [{ inst: part, stored: "Transparency", value: 0.375 }];
	const fresh = readRbx(bytes);
	const expected = canary388.writeProperties(bytes, fresh, writesIn(writes, doc, fresh));
	const layout = layoutOf(doc) as BinaryLayout;
	const classId = layout.ids.get("MeshPart") as number;
	return { bytes, doc, writes, expected, layout, classId };
}

describe("the index of a binary place's chunks", () => {
	it("has each chunk's place, and its class, property and type, as the file has them", () => {
		const bytes = studio();
		const layout = layoutOf(readRbx(bytes)) as BinaryLayout;
		const chunks = readChunks(bytes);
		expect(layout.chunks).toHaveLength(chunks.length);
		expect(layout.chunks.at(-1)?.name).toBe("END\0");
		chunks.forEach((chunk, i) => {
			const entry = layout.chunks[i];
			expect(entry.name).toBe(chunk.name);
			expect(layout.at[i]).toBe(chunk.whole.byteOffset - bytes.byteOffset);
			expect(layout.sizes[i]).toBe(chunk.whole.length);
			if (chunk.name !== "INST" && chunk.name !== "PROP") {
				expect(entry).toEqual({ name: chunk.name });
				return;
			}
			const data = chunkData(chunk);
			const nameLength = u32(data, 4);
			expect(entry.classId).toBe(u32(data, 0));
			if (chunk.name === "INST") {
				expect(layout.insts.get(u32(data, 0))).toBe(i);
				expect(layout.ids.get(text.decode(data.subarray(8, 8 + nameLength)))).toBe(u32(data, 0));
				return;
			}
			const prop = text.decode(data.subarray(8, 8 + nameLength));
			expect(entry).toEqual({
				name: "PROP",
				classId: u32(data, 0),
				prop,
				type: data[8 + nameLength],
			});
			expect(layout.columns.get(columnKey(u32(data, 0), prop))).toBe(i);
		});
	});

	it("takes a write to the chunk it changes, with no other column opened", () => {
		const { bytes, doc, writes, expected } = aWrite();
		const all = readChunks(bytes).filter((c) => c.name === "INST" || c.name === "PROP").length;
		const fresh = readRbx(bytes);
		// As it was: every INST and PROP chunk to find the one, then the place read back.
		const [, scanned] = opens(() =>
			canary388.writeProperties(bytes, fresh, writesIn(writes, doc, fresh)),
		);
		expect(scanned).toBeGreaterThanOrEqual(2 * all);
		// Now: the class's instances and the column to write, and the same two to check.
		const [out, direct] = opens(() => writeProperties(bytes, doc, writes));
		expect(direct).toBe(4);
		expect(sameBytes(out, expected)).toBe(true);
		expect(takeChecked(out)).toBeDefined();
	});

	it("is kept right through writes that change a chunk's length, and still used", () => {
		const next = seeded(5);
		let bytes: Uint8Array = studio();
		const doc = readRbx(bytes);
		const lengths = new Set<number>();
		for (let i = 0; i < 80; i++) {
			const write = randomWrite(doc, next) as PropertyWrite;
			if (write.inst.props.get(write.stored)?.type === "SharedString") continue;
			const fresh = readRbx(bytes);
			const expected = canary388.writeProperties(bytes, fresh, writesIn([write], doc, fresh));
			const [out, direct] = opens(() => writeProperties(bytes, doc, [write]));
			// By the index every time: it is the index of the bytes the last write
			// left. Two chunks to write, and two to check unless nothing changed.
			expect([2, 4]).toContain(direct);
			expect(sameBytes(out, expected)).toBe(true);
			lengths.add(out.length - bytes.length);
			expect(applyChecked(takeChecked(out)!)).toBeDefined();
			const again = readRbx(out);
			expect(layoutOf(doc)?.source).toBe(out);
			expect(indexOf(layoutOf(doc))).toEqual(indexOf(layoutOf(again)));
			bytes = out;
		}
		// Chunks grew and shrank on the way, so every chunk after them moved.
		expect(lengths.size).toBeGreaterThan(10);
		expect(plain(doc)).toEqual(plain(readRbx(bytes)));
	});

	it("is passed over when it is stale: the document a reading of other bytes", () => {
		const { bytes, doc, writes } = aWrite();
		const other = writeProperties(bytes, doc, [
			{ inst: writes[0].inst, stored: "Reflectance", value: 0.5 },
		]);
		takeChecked(other);
		// `doc` is still the reading of `bytes`, and its index theirs.
		const fresh = readRbx(other);
		const expected = canary388.writeProperties(other, fresh, writesIn(writes, doc, fresh));
		const [out, scanned] = opens(() => writeProperties(other, doc, writes));
		expect(scanned).toBeGreaterThan(1000);
		expect(sameBytes(out, expected)).toBe(true);
		// Read back whole, there being no reading of these bytes to check it by.
		expect(takeChecked(out)).toBeUndefined();
		expect(plain(takeReadBack(out) as RbxDocument)).toEqual(plain(readRbx(expected)));
	});

	/** Each a wrong index for the same bytes: what is changed in it, and how. */
	const WRONG: [string, (layout: BinaryLayout, classId: number) => Partial<BinaryLayout>][] = [
		["every chunk a byte further on", (l) => ({ at: l.at.map((at) => at + 1) })],
		[
			"the chunks after the first a little further on",
			(l) => ({ at: l.at.map((at, i) => (i > 0 ? at + 16 : at)) }),
		],
		["one chunk a byte longer", (l) => ({ sizes: l.sizes.map((n, i) => (i === 7 ? n + 1 : n)) })],
		["a chunk fewer", (l) => ({ chunks: l.chunks.slice(0, -1) })],
		[
			"a chunk under another name",
			(l) => ({ chunks: l.chunks.map((c, i) => (i === 3 ? { ...c, name: "META" } : c)) }),
		],
		[
			"the column filed at another column of its class",
			(l, id) => ({
				columns: new Map([
					...l.columns,
					[columnKey(id, "Transparency"), l.columns.get(columnKey(id, "Reflectance")) as number],
				]),
			}),
		],
		[
			"the column filed at the same column of another class",
			(l, id) => {
				const [other] = [...l.columns].filter(
					([key]) => key.endsWith("\0Transparency") && key !== columnKey(id, "Transparency"),
				);
				return { columns: new Map([...l.columns, [columnKey(id, "Transparency"), other[1]]]) };
			},
		],
		[
			"the column filed at a chunk that is not a column",
			(l, id) => ({
				columns: new Map([
					...l.columns,
					[columnKey(id, "Transparency"), l.insts.get(id) as number],
				]),
			}),
		],
		[
			"the column filed nowhere",
			(l, id) => ({
				columns: new Map([...l.columns].filter(([key]) => key !== columnKey(id, "Transparency"))),
			}),
		],
		[
			"the column's chunk said to be of another type",
			(l, id) => {
				const at = l.columns.get(columnKey(id, "Transparency")) as number;
				return { chunks: l.chunks.map((c, i) => (i === at ? { ...c, type: 3 } : c)) };
			},
		],
		[
			"the column's chunk said to be another property's",
			(l, id) => {
				const at = l.columns.get(columnKey(id, "Transparency")) as number;
				return { chunks: l.chunks.map((c, i) => (i === at ? { ...c, prop: "Reflectance" } : c)) };
			},
		],
		[
			"the class's instances filed at another class's",
			(l, id) => {
				const [other] = [...l.insts].filter(([classId]) => classId !== id);
				return { insts: new Map([...l.insts, [id, other[1]]]) };
			},
		],
		[
			"the class's instances filed at a column",
			(l, id) => ({
				insts: new Map([...l.insts, [id, l.columns.get(columnKey(id, "Transparency")) as number]]),
			}),
		],
		[
			"the class's instances filed nowhere",
			(l, id) => ({ insts: new Map([...l.insts].filter(([c]) => c !== id)) }),
		],
	];

	for (const [name, wrong] of WRONG) {
		it(`is found wrong, and the write made by a scan as it always was: ${name}`, () => {
			const { bytes, doc, writes, expected, layout, classId } = aWrite();
			setLayout(doc, { ...layout, ...wrong(layout, classId) });
			const [out, scanned] = opens(() => writeProperties(bytes, doc, writes));
			// Every INST and PROP chunk opened: the scan, not the index.
			expect(scanned).toBeGreaterThan(1000);
			expect(sameBytes(out, expected)).toBe(true);
			// And checked all the same, where it changed: the document takes it.
			const write = takeChecked(out);
			expect(write).toBeDefined();
			expect(applyChecked(write!)).toBeDefined();
			expect(plain(doc)).toEqual(plain(readRbx(out)));
		});
	}

	it("is found wrong where the file lists another instance at the slot it gives", () => {
		// The class's instances in another order than its INST chunk's: every
		// chunk where the index has it, but the slot two instances' each other's.
		const { bytes, doc, writes, expected, layout, classId } = aWrite();
		const cls = layout.classes.get(classId)!;
		const instances = [...cls.instances];
		const slot = instances.indexOf(writes[0].inst);
		[instances[slot], instances[slot + 1]] = [instances[slot + 1], instances[slot]];
		setLayout(doc, {
			...layout,
			classes: new Map([...layout.classes, [classId, { name: cls.name, instances }]]),
		});
		expect(writes[0].inst.props.get("Transparency")?.value).not.toBe(0.375);
		// Read back whole: the partial check would refuse this layout whatever was written.
		const [out, scanned] = opens(() => writeProperties(bytes, doc, writes, { whole: true }));
		expect(scanned).toBeGreaterThan(1000);
		expect(sameBytes(out, expected)).toBe(true);
		expect(plain(takeReadBack(out) as RbxDocument)).toEqual(plain(readRbx(expected)));
	});

	it("has no say where a file is not laid out as Studio writes one", () => {
		// Two columns of one name for a class: no layout, so the scan and the whole read-back.
		const bytes = studio();
		const chunks = readChunks(bytes);
		const column = chunks.findIndex((c) => c.name === "PROP");
		const parts: Uint8Array[] = [bytes.subarray(0, 32)];
		chunks.forEach((chunk, i) => {
			parts.push(chunk.whole);
			if (i === column) parts.push(chunk.whole);
		});
		const doubled = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
		let o = 0;
		for (const p of parts) {
			doubled.set(p, o);
			o += p.length;
		}
		const doc = readRbx(doubled);
		expect(layoutOf(doc)).toBeUndefined();
		const part = doc.instances.filter((i) => i.className === "MeshPart")[3];
		const writes: PropertyWrite[] = [{ inst: part, stored: "Transparency", value: 0.375 }];
		const fresh = readRbx(doubled);
		const expected = canary388.writeProperties(doubled, fresh, writesIn(writes, doc, fresh));
		const out = writeProperties(doubled, doc, writes);
		expect(sameBytes(out, expected)).toBe(true);
		expect(takeChecked(out)).toBeUndefined();
		expect(takeReadBack(out)).toBeDefined();
	});
});

/** A Part, or another class's instance, with two columns of its own. */
const fixturePart = (className: string, name: string, n: number): FixtureInstance => ({
	className,
	name,
	props: {
		Anchored: { type: 2, value: n % 2 === 0 },
		Transparency: { type: 4, value: n / 10 },
	},
});

/**
 * Three Parts, two WedgeParts and two Folders, as Studio lays a place out:
 * referents 0 Workspace, 1-3 A B C, 4-5 W1 W2, 6-7 F1 F2; class ids 0
 * Workspace, 1 Part, 2 WedgePart, 3 Folder.
 */
const studioLaid = () =>
	buildPlace([
		service("Workspace", [
			fixturePart("Part", "A", 1),
			fixturePart("Part", "B", 2),
			fixturePart("Part", "C", 3),
			fixturePart("WedgePart", "W1", 4),
			fixturePart("WedgePart", "W2", 5),
		]),
		folder("F1"),
		folder("F2"),
	]);

/** An INST chunk's payload, read apart to be put together again. */
interface InstPayload {
	id: number;
	name: string;
	service: number;
	refs: number[];
	/** What follows the referents: a service's flags. */
	tail: Uint8Array;
}

function instApart(data: Uint8Array): InstPayload {
	const nameLength = u32(data, 4);
	const count = u32(data, 8 + nameLength + 1);
	return {
		id: u32(data, 0),
		name: text.decode(data.subarray(8, 8 + nameLength)),
		service: data[8 + nameLength],
		refs: readReferents(data, 8 + nameLength + 5, count),
		tail: data.slice(8 + nameLength + 5 + 4 * count),
	};
}

function instTogether({ id, name, service, refs, tail }: InstPayload): Uint8Array {
	const label = new TextEncoder().encode(name);
	const out = new Uint8Array(8 + label.length + 5 + 4 * refs.length + tail.length);
	putU32(out, 0, id);
	putU32(out, 4, label.length);
	out.set(label, 8);
	out[8 + label.length] = service;
	putU32(out, 8 + label.length + 1, refs.length);
	putReferents(out, 8 + label.length + 5, refs);
	out.set(tail, 8 + label.length + 5 + 4 * refs.length);
	return out;
}

/** `bytes` with each chunk put through `each`: the whole chunks to stand in its place. */
function relaid(bytes: Uint8Array, each: (chunk: Chunk) => Uint8Array[]): Uint8Array {
	const parts = [bytes.subarray(0, FIRST_CHUNK), ...readChunks(bytes).flatMap(each)];
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

/** `bytes` with the INST chunk of class `className` changed by `change`. */
function withInst(
	bytes: Uint8Array,
	className: string,
	change: (inst: InstPayload) => InstPayload,
): Uint8Array {
	return relaid(bytes, (chunk) => {
		if (chunk.name !== "INST") return [chunk.whole];
		const inst = instApart(chunkData(chunk));
		return [inst.name === className ? sealChunk("INST", instTogether(change(inst))) : chunk.whole];
	});
}

const instCount = (bytes: Uint8Array) =>
	readChunks(bytes).filter((c) => c.name === "INST" || c.name === "PROP").length;

describe("a file not laid out as Studio writes one", () => {
	/**
	 * `writes`, made to `bytes`, read as `doc`: on the full-scan path, every
	 * INST and PROP chunk opened and the place read back whole, and the bytes
	 * canary.388's writer made, or refused as it refused them.
	 */
	function scannedAs388(bytes: Uint8Array, doc: RbxDocument, writes: PropertyWrite[]) {
		expect(layoutOf(doc)).toBeUndefined();
		const fresh = readRbx(bytes);
		let expected: Uint8Array | undefined;
		let refused: unknown;
		try {
			expected = canary388.writeProperties(bytes, fresh, writesIn(writes, doc, fresh));
		} catch (err) {
			refused = err;
		}
		if (refused) {
			expect(refused).toBeInstanceOf(RbxError);
			expect(() => writeProperties(bytes, doc, writes)).toThrow((refused as Error).message);
			return undefined;
		}
		const [out, scanned] = opens(() => writeProperties(bytes, doc, writes));
		expect(scanned).toBeGreaterThanOrEqual(instCount(bytes));
		expect(sameBytes(out, expected!)).toBe(true);
		expect(takeChecked(out)).toBeUndefined();
		expect(takeReadBack(out)).toBeDefined();
		return out;
	}

	const named = (doc: RbxDocument, name: string) => doc.instances.find((i) => i.name === name)!;

	it("is the laid-out file these are made from, which the index takes", () => {
		const bytes = studioLaid();
		const doc = readRbx(bytes);
		expect(layoutOf(doc)).toBeDefined();
		const writes: PropertyWrite[] = [
			{ inst: named(doc, "W1"), stored: "Transparency", value: 0.75 },
		];
		const [, direct] = opens(() => writeProperties(bytes, doc, writes));
		expect(direct).toBe(4);
	});

	it("is written as canary.388 wrote it where two classes list one referent", () => {
		// W2's referent made B's: the reader keeps both, B's referent the later's, W2's.
		const bytes = withInst(studioLaid(), "WedgePart", (inst) => ({ ...inst, refs: [4, 2] }));
		const doc = readRbx(bytes);
		const b = named(doc, "B");
		expect(b.className).toBe("Part");
		expect(named(doc, "W2").ref).toBe(b.ref);
		// canary.388 wrote B's value into the later class's column, at W2.
		const out = scannedAs388(bytes, doc, [{ inst: b, stored: "Transparency", value: 0.75 }]);
		expect(named(readRbx(out!), "B").props.get("Transparency")?.value).not.toBe(0.75);
		expect(named(readRbx(out!), "W2").props.get("Transparency")?.value).toBe(0.75);
	});

	it("is refused as canary.388 refused it where the later class to list a referent lacks the column", () => {
		// F2's referent made B's: the Folder class, later, has no Transparency.
		const bytes = withInst(studioLaid(), "Folder", (inst) => ({ ...inst, refs: [6, 2] }));
		const doc = readRbx(bytes);
		const b = named(doc, "B");
		expect(b.className).toBe("Part");
		expect(scannedAs388(bytes, doc, [{ inst: b, stored: "Transparency", value: 0.75 }])).toBe(
			undefined,
		);
		expect(() =>
			writeProperties(bytes, doc, [{ inst: b, stored: "Transparency", value: 0.75 }]),
		).toThrow(/stores no Transparency/);
	});

	it("is written by a scan where two classes have one name", () => {
		// The WedgeParts' class called Part as well, under its own id.
		const bytes = withInst(studioLaid(), "WedgePart", (inst) => ({ ...inst, name: "Part" }));
		const doc = readRbx(bytes);
		const w1 = named(doc, "W1");
		expect(w1.className).toBe("Part");
		scannedAs388(bytes, doc, [{ inst: w1, stored: "Transparency", value: 0.75 }]);
		scannedAs388(bytes, doc, [{ inst: named(doc, "A"), stored: "Transparency", value: 0.75 }]);
	});

	it("is written by a scan where two INST chunks have one class id", () => {
		// A class of another name under the Parts' id, listed before them.
		const laid = studioLaid();
		const parts = readChunks(laid).find(
			(c) => c.name === "INST" && instApart(chunkData(c)).name === "Part",
		)!;
		const ghost = sealChunk(
			"INST",
			instTogether({
				id: instApart(chunkData(parts)).id,
				name: "Ghost",
				service: 0,
				refs: [99],
				tail: new Uint8Array(0),
			}),
		);
		const bytes = relaid(laid, (chunk) =>
			sameBytes(chunk.whole, parts.whole) ? [ghost, chunk.whole] : [chunk.whole],
		);
		expect(bytes.length).toBe(laid.length + ghost.length);
		const doc = readRbx(bytes);
		expect(doc.instances.some((i) => i.className === "Ghost")).toBe(true);
		scannedAs388(bytes, doc, [{ inst: named(doc, "B"), stored: "Transparency", value: 0.75 }]);
	});
});
