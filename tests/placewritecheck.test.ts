/**
 * The check a property write gets: a binary place judged where it differs
 * from the one written to, rather than read back whole. What it passes, each
 * fault it refuses -- one of them a fault reading the place back whole let
 * through -- and the writes still read back whole.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
	chunkData,
	FIRST_CHUNK,
	putReferents,
	readChunks,
	readReferents,
	u32,
} from "../src/core/rbx/chunks.js";
import { sameBytes } from "../src/core/rbx/compare.js";
import type { CFrameValue, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import {
	checkWrite,
	type PropertyWrite,
	takeReadBack,
	writeProperties,
	writeProperty,
} from "../src/core/rbx/edit.js";
import { RbxError, readRbx } from "../src/core/rbx/index.js";
import { writeXmlPlace } from "../src/core/rbx/serialize.js";
import { withChunk } from "./placeedits.js";
import { buildPlace, type Compression, type FixtureInstance, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");

const part = (name: string, n: number): FixtureInstance => ({
	className: "Part",
	name,
	props: {
		Anchored: { type: 2, value: n % 2 === 0 },
		Transparency: { type: 4, value: n / 10 },
		Material: { type: 18, value: 256 },
	},
});

const place = (compression: Compression = "none") =>
	buildPlace(
		[
			service("Workspace", [part("A", 1), part("B", 2), part("C", 3), part("D", 4)]),
			{ className: "Folder", name: "Tags", props: { Tags: { type: 28, value: 0 } } },
		],
		compression,
		[utf8.encode("first")],
	);

const named = (doc: RbxDocument, name: string): RbxInstance =>
	doc.instances.find((i) => i.name === name)!;

/** B's Transparency set to 0.75: the place, its reading, the write, and what was written. */
function written(compression: Compression = "none") {
	const bytes = place(compression);
	const doc = readRbx(bytes);
	const writes: PropertyWrite[] = [{ inst: named(doc, "B"), stored: "Transparency", value: 0.75 }];
	const out = writeProperties(bytes, doc, writes);
	return { bytes, doc, writes, out, at: rewritten(bytes, out)[0] };
}

/** Which chunks of `out` are not the bytes `bytes` has there. */
function rewritten(bytes: Uint8Array, out: Uint8Array): number[] {
	const was = readChunks(bytes);
	return readChunks(out).flatMap((chunk, i) => (sameBytes(chunk.whole, was[i].whole) ? [] : [i]));
}

/** Where a PROP chunk's values start: after its class, its name and its type. */
const valuesAt = (data: Uint8Array) => 8 + u32(data, 4) + 1;

/** One chunk's bytes, cut from `from`, put into `into` in place of chunk `at`, or after it. */
function spliced(into: Uint8Array, at: number, from: Uint8Array, replace: boolean): Uint8Array {
	const chunks = readChunks(into);
	const parts = [into.subarray(0, FIRST_CHUNK)];
	chunks.forEach((chunk, i) => {
		if (i !== at || !replace) parts.push(chunk.whole);
		if (i === at) parts.push(from);
	});
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

const refused = (bytes: Uint8Array, out: Uint8Array, doc: RbxDocument, writes: PropertyWrite[]) =>
	expect(() => checkWrite(bytes, out, doc, writes)).toThrow(RbxError);

describe("a property write, checked where the place changed", () => {
	it("passes what was written, and is not read back whole", () => {
		for (const compression of ["none", "lz4", "zstd"] as const) {
			const { bytes, doc, writes, out, at } = written(compression);
			expect(rewritten(bytes, out)).toEqual([at]);
			expect(checkWrite(bytes, out, doc, writes)).toBe(true);
			expect(takeReadBack(out)).toBeUndefined();
			expect(named(readRbx(out), "B").props.get("Transparency")?.value).toBe(0.75);
		}
	});

	it("refuses a new value that is not the one asked for", () => {
		const { bytes, doc, writes, out, at } = written();
		// B is the second of four: its float's last byte, in the transposed run.
		const bad = withChunk(out, at, (data) => {
			data[valuesAt(data) + 3 * 4 + 1] ^= 2;
			return data;
		});
		expect(named(readRbx(bad), "B").props.get("Transparency")?.value).not.toBe(0.75);
		refused(bytes, bad, doc, writes);
	});

	it("refuses another value of the rewritten chunk changed, which a whole read-back let through", () => {
		const { bytes, doc, writes, out, at } = written();
		// C's float, beside B's.
		const bad = withChunk(out, at, (data) => {
			data[valuesAt(data) + 3 * 4 + 2] ^= 2;
			return data;
		});
		// What canary.388 asked of the place read back: every instance, and the value written.
		const again = readRbx(bad);
		expect(again.instances.length).toBe(doc.instances.length);
		expect(named(again, "B").props.get("Transparency")?.value).toBe(0.75);
		expect(named(again, "C").props.get("Transparency")?.value).not.toBe(
			named(doc, "C").props.get("Transparency")?.value,
		);
		refused(bytes, bad, doc, writes);
	});

	it("refuses another value changed in a column of text, and of CFrames", () => {
		const bytes = new Uint8Array(readFileSync(M103));
		const doc = readRbx(bytes);
		const parts = doc.instances.filter((i) => i.className === "Part");
		const second = parts[1];
		// A name: the strings are one after another, so the first is at the start.
		const rename: PropertyWrite[] = [
			{ inst: second, stored: "Name", value: utf8.encode("Renamed") },
		];
		const renamed = writeProperties(bytes, doc, rename);
		expect(checkWrite(bytes, renamed, doc, rename)).toBe(true);
		const at = rewritten(bytes, renamed)[0];
		const misnamed = withChunk(renamed, at, (data) => {
			data[valuesAt(data) + 4] ^= 1;
			return data;
		});
		expect(readRbx(misnamed).instances.length).toBe(doc.instances.length);
		refused(bytes, misnamed, doc, rename);

		// A CFrame: every X is after the rotations, the last value's X last among them.
		const was = second.props.get("CFrame")!.value as CFrameValue;
		const move: PropertyWrite[] = [
			{
				inst: second,
				stored: "CFrame",
				value: { position: [1, 2, 3], rotation: [...was.rotation] },
			},
		];
		const moved = writeProperties(bytes, doc, move);
		expect(checkWrite(bytes, moved, doc, move)).toBe(true);
		const frames = rewritten(bytes, moved)[0];
		const nudged = withChunk(moved, frames, (data) => {
			// The last byte of the chunk: the last part's Z.
			data[data.length - 1] ^= 2;
			return data;
		});
		const again = readRbx(nudged);
		expect(again.instances.length).toBe(doc.instances.length);
		expect(
			(again.instances[doc.instances.indexOf(second)].props.get("CFrame")!.value as CFrameValue)
				.position,
		).toEqual([1, 2, 3]);
		refused(bytes, nudged, doc, move);
	});

	it("refuses another reference changed in a column of references", () => {
		// Four ObjectValues, each pointing at a part: referents 1-4 are A-D, 6-9 the values.
		const link = (name: string, to: number): FixtureInstance => ({
			className: "ObjectValue",
			name,
			props: { Value: { type: 19, value: to } },
		});
		const bytes = buildPlace([
			service("Workspace", [part("A", 1), part("B", 2), part("C", 3), part("D", 4)]),
			{
				className: "Folder",
				name: "Links",
				children: [link("L1", 1), link("L2", 2), link("L3", 3), link("L4", 4)],
			},
		]);
		const doc = readRbx(bytes);
		expect(named(doc, "L3").props.get("Value")?.value).toBe(named(doc, "C"));
		const writes: PropertyWrite[] = [
			{ inst: named(doc, "L2"), stored: "Value", value: named(doc, "D") },
		];
		const out = writeProperties(bytes, doc, writes);
		expect(checkWrite(bytes, out, doc, writes)).toBe(true);
		const [at] = rewritten(bytes, out);
		const refs = (data: Uint8Array) => readReferents(data, valuesAt(data), 4);
		expect(refs(chunkData(readChunks(out)[at]))).toEqual([1, 4, 3, 4]);
		// L3, beside L2, pointed elsewhere: at A, at nothing, and at a referent no instance has.
		for (const to of [1, -1, 99]) {
			const bad = withChunk(out, at, (data) => {
				const now = refs(data);
				now[2] = to;
				putReferents(data, valuesAt(data), now);
				return data;
			});
			expect(refs(chunkData(readChunks(bad)[at]))).toEqual([1, 4, to, 4]);
			// What canary.388 asked of the place read back: every instance, and the value written.
			const again = readRbx(bad);
			expect(again.instances.length).toBe(doc.instances.length);
			expect(named(again, "L2").props.get("Value")?.value).toBe(named(again, "D"));
			expect(named(again, "L3").props.get("Value")?.value).not.toBe(named(again, "C"));
			refused(bytes, bad, doc, writes);
		}
	});

	it("refuses a change to a chunk no edit names", () => {
		const { bytes, doc, writes, out, at } = written();
		const chunks = readChunks(out);
		// Another column of the same class, then the class's own list of instances.
		const anchored = chunks.findIndex(
			(c, i) =>
				i !== at &&
				c.name === "PROP" &&
				utf8.encode("Anchored").every((b, k) => c.raw[8 + k] === b),
		);
		expect(anchored).toBeGreaterThan(-1);
		const flipped = withChunk(out, anchored, (data) => {
			data[valuesAt(data)] ^= 1;
			return data;
		});
		expect(readRbx(flipped).instances.length).toBe(doc.instances.length);
		refused(bytes, flipped, doc, writes);

		const listed = chunks.findIndex((c) => c.name === "INST");
		refused(
			bytes,
			withChunk(out, listed, (data) => data),
			doc,
			writes,
		);
		// And the header.
		const header = out.slice();
		header[20] ^= 1;
		refused(bytes, header, doc, writes);
	});

	it("refuses a chunk more, a chunk fewer, and bytes after END", () => {
		const { bytes, doc, writes, out, at } = written();
		const chunk = readChunks(out)[at].whole;
		refused(bytes, spliced(out, at, chunk, false), doc, writes);
		const fewer = spliced(out, at, new Uint8Array(0), true);
		refused(bytes, fewer, doc, writes);
		const longer = new Uint8Array(out.length + 4);
		longer.set(out, 0);
		refused(bytes, longer, doc, writes);
	});

	it("refuses a rewritten chunk cut short, of another type, or of another column", () => {
		const { bytes, doc, writes, out, at } = written();
		refused(
			bytes,
			withChunk(out, at, (data) => data.subarray(0, data.length - 3)),
			doc,
			writes,
		);
		refused(
			bytes,
			withChunk(out, at, (data) => {
				data[valuesAt(data) - 1] = 3;
				return data;
			}),
			doc,
			writes,
		);
		refused(
			bytes,
			withChunk(out, at, (data) => {
				data[8] ^= 1;
				return data;
			}),
			doc,
			writes,
		);
	});

	it("refuses a place nothing was written to, unless nothing was asked", () => {
		const { bytes, doc, writes } = written("lz4");
		refused(bytes, bytes, doc, writes);
		const same: PropertyWrite[] = [{ inst: named(doc, "B"), stored: "Transparency", value: 0.2 }];
		expect(checkWrite(bytes, bytes, doc, same)).toBe(true);
	});

	it("is what refuses a write, through writeProperties", () => {
		// A document that holds C's Transparency as something the file does not:
		// the rewritten chunk reads back unlike it, and nothing is handed over.
		const { bytes, doc, writes } = written();
		named(doc, "C").props.set("Transparency", { type: "Float32", value: 0.5 });
		expect(() => writeProperties(bytes, doc, writes)).toThrow(/C\.Transparency did not read back/);
	});

	it("leaves a document read from other bytes to the whole read-back", () => {
		const { bytes, doc, writes, out } = written();
		// The same place, one value on: `doc` is no reading of it.
		const other = writeProperty(bytes, doc, named(doc, "D"), "Transparency", 0.125);
		const onward = writeProperties(other, doc, writes);
		expect(checkWrite(other, onward, doc, writes)).toBe(false);
		const readBack = takeReadBack(onward);
		expect(readBack).toBeDefined();
		expect(named(readBack!, "B").props.get("Transparency")?.value).toBe(0.75);
		expect(named(readBack!, "D").props.get("Transparency")?.value).toBe(0.125);
		// A reading of the same bytes from another buffer is a reading of them.
		expect(checkWrite(bytes.slice(), out, doc, writes)).toBe(true);
	});

	it("reads the whole place back for a shared string, an XML place, and when asked to", () => {
		const bytes = place();
		const doc = readRbx(bytes);
		const tags: PropertyWrite[] = [
			{ inst: named(doc, "Tags"), stored: "Tags", value: utf8.encode("second") },
		];
		const tagged = writeProperties(bytes, doc, tags);
		expect(checkWrite(bytes, tagged, doc, tags)).toBe(false);
		expect(takeReadBack(tagged)).toBeDefined();

		const asked = writeProperty(bytes, doc, named(doc, "B"), "Transparency", 0.75, { whole: true });
		expect(takeReadBack(asked)).toBeDefined();

		const xml = utf8.encode(writeXmlPlace(doc));
		const xmlDoc = readRbx(xml);
		const out = writeProperty(xml, xmlDoc, named(xmlDoc, "B"), "Transparency", 0.75);
		expect(takeReadBack(out)).toBeDefined();
	});

	it("passes a second write, to the chunk as the first sealed it", () => {
		const { out } = written("zstd");
		const doc = readRbx(out);
		const writes: PropertyWrite[] = [{ inst: named(doc, "A"), stored: "Transparency", value: 0.5 }];
		const again = writeProperties(out, doc, writes);
		expect(rewritten(out, again)).toHaveLength(1);
		expect(checkWrite(out, again, doc, writes)).toBe(true);
	});
});
