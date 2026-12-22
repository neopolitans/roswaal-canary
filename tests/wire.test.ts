/**
 * Binary between the editor and what serves it (`src/core/wire.ts`): a value
 * split into its JSON and its binary, and put back, by each of the two ways
 * across -- a worker's message, its buffers moved, and one framed body over
 * HTTP. Every kind of binary, empty and large, alone in its buffer and sharing
 * one; nothing copied that need not be; and a message or body that is not
 * this build's refused, never half read.
 */

import os from "node:os";

import { describe, expect, it } from "vitest";

import {
	frame,
	frameLength,
	fromMessage,
	handOver,
	MAX_REFS,
	pack,
	toMessage,
	unframe,
	unpack,
	WIRE_VERSION,
	WireError,
	type WireMessage,
} from "../src/core/wire.js";
import { HttpError, UserError } from "../src/server/errors.js";
import { safeJoin } from "../src/server/paths.js";
import { optionalQuery, query } from "../src/server/request.js";

/** One body, as a host writes a frame's pieces one after another. */
function body(pieces: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(frameLength(pieces));
	let at = 0;
	for (const piece of pieces) {
		out.set(piece, at);
		at += piece.byteLength;
	}
	return out;
}

/** Each way a value crosses, by name. */
const WAYS: Record<string, (value: unknown) => unknown> = {
	"split and put back": (value) => {
		const { json, refs, parts } = pack(value);
		// As a part arrives: the bytes sent, in a buffer of their own.
		return unpack(
			json,
			JSON.parse(JSON.stringify(refs)),
			parts.map((part) => part.slice().buffer),
		);
	},
	"a worker's message": (value) => {
		const { message, transfer } = toMessage(value);
		return fromMessage(structuredClone(message, { transfer }));
	},
	"a framed body": (value) => unframe(body(frame(pack(value)))),
};

/** Every kind of binary, a few elements of each. */
function everyKind(): Record<string, ArrayBufferView | ArrayBuffer> {
	const view = new DataView(new ArrayBuffer(6));
	view.setUint16(0, 0xbeef);
	view.setFloat32(2, 1.5);
	return {
		i8: Int8Array.of(-128, 0, 127),
		u8: Uint8Array.of(0, 1, 254, 255),
		u8c: Uint8ClampedArray.of(0, 128, 255),
		i16: Int16Array.of(-32768, 7, 32767),
		u16: Uint16Array.of(0, 65535),
		i32: Int32Array.of(-2147483648, 2147483647),
		u32: Uint32Array.of(0, 4294967295),
		f32: Float32Array.of(-0, 1.5, Number.NaN, Number.POSITIVE_INFINITY),
		f64: Float64Array.of(Math.PI, -1e300, Number.NEGATIVE_INFINITY),
		i64: BigInt64Array.of(-(2n ** 63n), 2n ** 63n - 1n),
		u64: BigUint64Array.of(0n, 2n ** 64n - 1n),
		dv: view,
		ab: Uint8Array.of(9, 8, 7).buffer,
	};
}

const bytesOf = (binary: ArrayBufferView | ArrayBuffer) =>
	ArrayBuffer.isView(binary)
		? [...new Uint8Array(binary.buffer, binary.byteOffset, binary.byteLength)]
		: [...new Uint8Array(binary)];

/** Held to be the same binary: its kind, its length and every byte (so NaN and -0 too). */
function expectSame(got: unknown, sent: ArrayBufferView | ArrayBuffer, what: string) {
	expect(Object.prototype.toString.call(got), what).toBe(Object.prototype.toString.call(sent));
	const arrived = got as ArrayBufferView | ArrayBuffer;
	expect(arrived.byteLength, what).toBe(sent.byteLength);
	if (ArrayBuffer.isView(sent) && !(sent instanceof DataView))
		expect((arrived as Uint8Array).length, what).toBe((sent as Uint8Array).length);
	expect(bytesOf(arrived), what).toEqual(bytesOf(sent));
}

describe("a value with binary in it, sent and put back", () => {
	for (const [way, cross] of Object.entries(WAYS)) {
		it(`is the same value by ${way}: every kind of binary, nested`, () => {
			const kinds = everyKind();
			const value = {
				name: "scene",
				count: 3,
				kinds,
				list: [1, "two", { deep: [kinds.f32, null, { deeper: kinds.u8 }] }],
				nothing: null,
			};
			const got = cross(value) as typeof value;
			expect(got.name).toBe("scene");
			expect(got.count).toBe(3);
			expect(got.nothing).toBeNull();
			for (const kind of Object.keys(kinds)) expectSame(got.kinds[kind], kinds[kind], kind);
			const deep = (got.list[2] as { deep: unknown[] }).deep;
			expectSame(deep[0], kinds.f32, "in a list");
			expect(deep[1]).toBeNull();
			expectSame((deep[2] as { deeper: unknown }).deeper, kinds.u8, "under a list");
			expect(got.list.slice(0, 2)).toEqual([1, "two"]);
		});

		it(`is the same value by ${way}: empty binary of every kind`, () => {
			const empty: Record<string, ArrayBufferView | ArrayBuffer> = {};
			for (const [kind, one] of Object.entries(everyKind()))
				empty[kind] = ArrayBuffer.isView(one)
					? new (one.constructor as new (buffer: ArrayBuffer) => ArrayBufferView)(
							new ArrayBuffer(0),
						)
					: new ArrayBuffer(0);
			const got = cross({ empty, list: [new Float32Array(0), new Float32Array(0)] }) as {
				empty: Record<string, ArrayBufferView | ArrayBuffer>;
				list: Float32Array[];
			};
			for (const kind of Object.keys(empty)) expectSame(got.empty[kind], empty[kind], kind);
			// Each its own, though none has a byte.
			expect(got.list[0]).not.toBe(got.list[1]);
			expect(got.list[0].buffer).not.toBe(got.list[1].buffer);
			// An empty view of a buffer that has bytes is as empty.
			const within = cross({ a: new Uint16Array(new ArrayBuffer(8), 4, 0) }) as { a: Uint16Array };
			expectSame(within.a, new Uint16Array(0), "an empty view of a full buffer");
		});

		it(`is the same value by ${way}: binary alone, at the top`, () => {
			for (const [kind, one] of Object.entries(everyKind())) expectSame(cross(one), one, kind);
			expectSame(cross(new Uint8Array(0)), new Uint8Array(0), "empty");
			// And a list at the top, whose places are numbers.
			const list = cross([Float32Array.of(1, 2), "b", [Uint8Array.of(3)]]) as unknown[];
			expect(Array.isArray(list)).toBe(true);
			expectSame(list[0], Float32Array.of(1, 2), "first of a list");
			expect(list[1]).toBe("b");
			expectSame((list[2] as unknown[])[0], Uint8Array.of(3), "in a list in a list");
		});

		it(`is the same value by ${way}: views into one buffer still share it`, () => {
			const buffer = new ArrayBuffer(64);
			new Uint8Array(buffer).forEach((_, i, all) => {
				all[i] = i;
			});
			const bytes = new Uint8Array(buffer, 3, 5);
			const floats = new Float32Array(buffer, 8, 4);
			const doubles = new Float64Array(buffer, 16, 3);
			const words = new Uint32Array(buffer, 40, 2);
			const value = { bytes, floats, nested: { doubles, again: floats }, list: [words, bytes] };
			const got = cross(value) as typeof value;
			expectSame(got.bytes, bytes, "bytes");
			expectSame(got.floats, floats, "floats");
			expectSame(got.nested.doubles, doubles, "doubles");
			expectSame(got.nested.again, floats, "floats again");
			expectSame(got.list[0], words, "words");
			expectSame(got.list[1], bytes, "bytes again");
			// One buffer for them all, and only the bytes between the first and the last sent.
			const shared = got.bytes.buffer;
			for (const view of [
				got.floats,
				got.nested.doubles,
				got.nested.again,
				got.list[0],
				got.list[1],
			])
				expect(view.buffer).toBe(shared);
			expect(shared.byteLength).toBe(48);
			// What they shared they still share: written through one, read through another.
			got.floats[1] = 123.5;
			expect(got.nested.again[1]).toBe(123.5);
			got.bytes[0] = 250;
			expect(got.list[1][0]).toBe(250);
			// Where each starts keeps the distance between them.
			expect(got.floats.byteOffset - got.bytes.byteOffset).toBe(5);
			expect(got.nested.doubles.byteOffset - got.floats.byteOffset).toBe(8);
		});

		it(`is the same value by ${way}: a view that starts far into its buffer, alone`, () => {
			const buffer = new ArrayBuffer(4096);
			const rows = new Float32Array(buffer, 1024, 30);
			rows.forEach((_, i) => {
				rows[i] = i * 0.25;
			});
			const got = cross({ rows }) as { rows: Float32Array };
			expectSame(got.rows, rows, "rows");
			// A buffer of its own, as long as what was sent of it, from its first byte.
			expect(got.rows.byteOffset).toBe(0);
			expect(got.rows.buffer.byteLength).toBe(120);
		});

		it(`is the same value by ${way}: megabytes of binary`, () => {
			const rows = new Float32Array(2_500_000);
			for (let i = 0; i < rows.length; i += 997) rows[i] = i / 3;
			rows[rows.length - 1] = -7.25;
			const place = new Uint8Array(3_000_001);
			for (let i = 0; i < place.length; i += 613) place[i] = i & 255;
			place[place.length - 1] = 77;
			const got = cross({ rows, place, after: "text" }) as {
				rows: Float32Array;
				place: Uint8Array;
				after: string;
			};
			expect(got.after).toBe("text");
			expect(got.rows.length).toBe(rows.length);
			expect(got.place.length).toBe(place.length);
			expect(Buffer.compare(Buffer.from(got.place), Buffer.from(place))).toBe(0);
			expect(
				Buffer.compare(
					Buffer.from(got.rows.buffer, got.rows.byteOffset, got.rows.byteLength),
					Buffer.from(rows.buffer),
				),
			).toBe(0);
		});

		it(`is what JSON makes of it by ${way}, where there is no binary`, () => {
			const value = {
				text: 'näme \u2028 "quoted"',
				numbers: [0, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY],
				gone: undefined,
				list: [undefined, () => 1, Symbol("s")],
				when: new Date(Date.UTC(2026, 11, 18)),
				map: new Map([[1, 2]]),
				$wire: ["u8", 0, 0, 4],
				nested: { $b: "QUJD", __proto__: null, deeper: [{ a: 1 }] },
			};
			expect(cross(value)).toEqual(JSON.parse(JSON.stringify(value)));
			for (const plain of [null, 0, "", "text", true, [], {}, [[]], [1, [2, [3]]]])
				expect(cross(plain)).toEqual(plain);
			expect(cross(undefined)).toBeUndefined();
		});

		it(`is what JSON makes of the rest by ${way}, beside binary`, () => {
			const data = Float32Array.of(1, 2, 3);
			const value = {
				gone: undefined,
				when: new Date(Date.UTC(2026, 11, 18)),
				bad: Number.NaN,
				list: [undefined, data, { toJSON: () => ({ told: data, n: 1 }) }],
				// Node's own bytes are bytes, whatever its toJSON would say.
				node: Buffer.from([1, 2, 3]),
				holder: { toJSON: () => Uint8Array.of(5, 6) },
			};
			const got = cross(value) as Record<string, unknown> & { list: unknown[] };
			expect("gone" in got).toBe(false);
			expect(got.when).toBe("2026-12-18T00:00:00.000Z");
			expect(got.bad).toBeNull();
			expect(got.list[0]).toBeNull();
			expectSame(got.list[1], data, "in a list");
			const told = got.list[2] as { told: unknown; n: number };
			expect(told.n).toBe(1);
			expectSame(told.told, data, "from toJSON");
			expectSame(got.node, Uint8Array.of(1, 2, 3), "a Buffer");
			expectSame(got.holder, Uint8Array.of(5, 6), "toJSON's binary");
		});

		it(`keeps a key that is every object's own by ${way}`, () => {
			const value = JSON.parse('{"__proto__": {"data": null}, "constructor": null}') as Record<
				string,
				unknown
			>;
			const own = Object.getOwnPropertyDescriptor(value, "__proto__")?.value as Record<
				string,
				unknown
			>;
			own.data = Uint8Array.of(1, 2);
			Object.defineProperty(value, "constructor", {
				value: Uint8Array.of(3),
				enumerable: true,
				writable: true,
				configurable: true,
			});
			const got = cross(value) as Record<string, unknown>;
			expect(Object.keys(got).sort()).toEqual(["__proto__", "constructor"]);
			expectSame(
				(Object.getOwnPropertyDescriptor(got, "__proto__")?.value as { data: unknown }).data,
				Uint8Array.of(1, 2),
				"under __proto__",
			);
			expectSame(
				Object.getOwnPropertyDescriptor(got, "constructor")?.value,
				Uint8Array.of(3),
				"constructor",
			);
			expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
			expect(({} as { data?: unknown }).data).toBeUndefined();
		});
	}
});

describe("splitting a value", () => {
	it("copies no binary, and leaves the value as it was", () => {
		const data = new Float32Array(new ArrayBuffer(64), 16, 8);
		const bytes = Uint8Array.of(1, 2, 3);
		const inner = { data, untouched: { a: [1, 2, 3] } };
		const value = { inner, bytes, list: [inner.untouched] };
		const { json, refs, parts } = pack(value);
		// The parts are the value's own bytes, where they are.
		expect(parts).toHaveLength(2);
		expect(parts[0].buffer).toBe(data.buffer);
		expect(parts[0].byteOffset).toBe(16);
		expect(parts[0].byteLength).toBe(32);
		expect(parts[1].buffer).toBe(bytes.buffer);
		expect(refs).toEqual([
			[["inner", "data"], "f32", 0, 0, 8],
			[["bytes"], "u8", 1, 0, 3],
		]);
		expect(JSON.parse(json as string)).toEqual({
			inner: { data: null, untouched: { a: [1, 2, 3] } },
			bytes: null,
			list: [{ a: [1, 2, 3] }],
		});
		// Nothing of the value changed: what holds binary was copied on the way down.
		expect(value.inner).toBe(inner);
		expect(inner.data).toBe(data);
		expect(value.bytes).toBe(bytes);
	});

	it("is the value's own JSON, and nothing else, where there is no binary", () => {
		const value = { a: [1, { b: "c" }], d: null, e: undefined };
		expect(pack(value)).toEqual({ json: JSON.stringify(value), refs: [], parts: [] });
		expect(pack(undefined)).toEqual({ json: undefined, refs: [], parts: [] });
		const { message, transfer } = toMessage(value);
		expect(message).toEqual({ wire: WIRE_VERSION, json: '{"a":[1,{"b":"c"}],"d":null}' });
		expect(transfer).toEqual([]);
	});

	it("starts a part where every view of it is whole elements from the start", () => {
		const buffer = new ArrayBuffer(64);
		const bytes = new Uint8Array(buffer, 9, 3);
		const doubles = new Float64Array(buffer, 16, 2);
		const { refs, parts } = pack({ bytes, doubles });
		// From byte 8, not 9: the doubles are then 8 from the start, not 7.
		expect(parts).toHaveLength(1);
		expect(parts[0].byteOffset).toBe(8);
		expect(parts[0].byteLength).toBe(24);
		expect(refs).toEqual([
			[["bytes"], "u8", 0, 1, 3],
			[["doubles"], "f64", 0, 8, 2],
		]);
	});

	it("sends a view of memory shared between threads as bytes of its own", () => {
		const shared = new SharedArrayBuffer(16);
		const view = new Int32Array(shared, 4, 2);
		view.set([7, -9]);
		for (const cross of Object.values(WAYS)) {
			const got = cross({ view }) as { view: Int32Array };
			expect([...got.view]).toEqual([7, -9]);
			expect(got.view.buffer).toBeInstanceOf(ArrayBuffer);
		}
	});
});

describe("a worker's message", () => {
	it("moves each part: copied once when the sender still holds it", () => {
		const kept = new Float32Array(new ArrayBuffer(4096), 1024, 16).fill(2.5);
		const { message, transfer } = toMessage({ kept });
		expect(transfer).toHaveLength(1);
		expect(message.parts).toEqual(transfer);
		// A copy, of the bytes sent and no others: the sender's is not touched.
		expect(transfer[0]).not.toBe(kept.buffer);
		expect(transfer[0].byteLength).toBe(64);
		const got = fromMessage(structuredClone(message, { transfer })) as { kept: Float32Array };
		expect(transfer[0].byteLength).toBe(0);
		expect(kept.buffer.byteLength).toBe(4096);
		expect([...kept]).toEqual(new Array(16).fill(2.5));
		expect([...got.kept]).toEqual(new Array(16).fill(2.5));
		expect(got.kept.byteOffset).toBe(0);
	});

	it("moves a buffer handed over as it is, with no copy", () => {
		const given = handOver(new Uint8Array(1000).fill(7));
		const buffer = given.buffer;
		const { message, transfer } = toMessage({ given, n: 1 });
		expect(transfer).toEqual([buffer]);
		const got = fromMessage(structuredClone(message, { transfer })) as { given: Uint8Array };
		// Moved: gone from the sender.
		expect(buffer.byteLength).toBe(0);
		expect(got.given.length).toBe(1000);
		expect(got.given.every((b) => b === 7)).toBe(true);
	});

	it("copies a part of a buffer handed over: the rest is not the answer's to send", () => {
		const whole = new Uint8Array(100).fill(1);
		handOver(whole);
		const piece = whole.subarray(10, 20);
		const { transfer } = toMessage({ piece });
		expect(transfer[0]).not.toBe(whole.buffer);
		expect(transfer[0].byteLength).toBe(10);
	});

	it("is refused when it is not this build's", () => {
		const { message } = toMessage({ data: Uint8Array.of(1, 2, 3) });
		for (const wire of [WIRE_VERSION + 1, WIRE_VERSION - 1, undefined, "1"])
			expect(() => fromMessage({ ...message, wire } as unknown as WireMessage)).toThrow(WireError);
		expect(() => fromMessage(null as unknown as WireMessage)).toThrow(/different versions/);
		expect(() => fromMessage({ kind: "response", payload: {} } as unknown as WireMessage)).toThrow(
			/different versions of Roswaal. Reload the page/,
		);
	});
});

describe("a framed body", () => {
	const sent = () => ({
		name: "place",
		rows: Float32Array.of(1, 2, 3, 4),
		bytes: Uint8Array.of(9, 8, 7),
		none: new Uint8Array(0),
	});

	it("is a head, the JSON and each part as it stands", () => {
		const value = sent();
		const pieces = frame(pack(value));
		expect(pieces).toHaveLength(3);
		// The parts are written from where they are.
		expect(pieces[1].buffer).toBe(value.rows.buffer);
		expect(pieces[2].buffer).toBe(value.bytes.buffer);
		expect(new TextDecoder().decode(pieces[0].subarray(0, 4))).toBe("ROSW");
		expect(new DataView(pieces[0].buffer).getUint32(4, true)).toBe(WIRE_VERSION);
		expect(frameLength(pieces)).toBe(pieces[0].byteLength + 16 + 3);
		// Read from the middle of a larger buffer, as a host's own bytes may be.
		const whole = body(pieces);
		const padded = new Uint8Array(whole.byteLength + 11);
		padded.set(whole, 5);
		const got = unframe(padded.subarray(5, 5 + whole.byteLength)) as ReturnType<typeof sent>;
		expect([...got.rows]).toEqual([1, 2, 3, 4]);
		expect([...got.bytes]).toEqual([9, 8, 7]);
		expect(got.none.length).toBe(0);
		// Each part its own buffer: nothing read keeps the body.
		expect(got.rows.buffer).not.toBe(padded.buffer);
		expect(got.rows.buffer.byteLength).toBe(16);
		expect(got.bytes.buffer.byteLength).toBe(3);
	});

	it("is refused when it is not this build's, or does not add up", () => {
		const good = body(frame(pack(sent())));
		const changed = (change: (bytes: Uint8Array, view: DataView) => Uint8Array | undefined) => {
			const copy = good.slice();
			return change(copy, new DataView(copy.buffer)) ?? copy;
		};
		const refused: [string, Uint8Array, RegExp][] = [
			[
				"another version",
				changed((_, v) => v.setUint32(4, WIRE_VERSION + 1, true) as undefined),
				/different versions/,
			],
			[
				"not a frame",
				changed((b) => b.fill(0x7b, 0, 4) as unknown as undefined),
				/different versions/,
			],
			["JSON, not a frame", new TextEncoder().encode('{"error":"no"}'), /different versions/],
			["nothing", new Uint8Array(0), /different versions/],
			["cut short", good.subarray(0, good.byteLength - 1), /cut short/],
			["cut in the head", good.subarray(0, 20), /cut short/],
			["longer than it says", body([good, Uint8Array.of(0)]), /longer than it says/],
			[
				"a head that is not JSON",
				changed((b) => b.fill(0xff, 12, 16) as unknown as undefined),
				/head/,
			],
		];
		for (const [what, bytes, message] of refused) {
			expect(() => unframe(bytes), what).toThrow(WireError);
			expect(() => unframe(bytes), what).toThrow(message);
		}
	});

	it("refuses binary that is not where, or what, it says", () => {
		const { json, parts } = pack({ rows: Float32Array.of(1, 2), list: [Uint8Array.of(1)] });
		const buffers = parts.map((part) => part.slice().buffer);
		const bad: [string, unknown][] = [
			["no such part", [[["rows"], "f32", 5, 0, 2]]],
			["past its part", [[["rows"], "f32", 0, 0, 3]]],
			["not whole elements in", [[["rows"], "f32", 0, 2, 1]]],
			["a kind there is not", [[["rows"], "f128", 0, 0, 2]]],
			["a kind every object has", [[["rows"], "constructor", 0, 0, 2]]],
			["a place that is not there", [[["rows", "deeper"], "f32", 0, 0, 2]]],
			["a key that is not there", [[["other"], "f32", 0, 0, 2]]],
			["a place every object has", [[["toString"], "f32", 0, 0, 2]]],
			["a place holding something else", [[["list"], "f32", 0, 0, 2]]],
			["a length that is not one", [[["rows"], "f32", 0, 0, -1]]],
			["a length that is not whole", [[["rows"], "f32", 0, 0, 1.5]]],
			["an offset that is not one", [[["rows"], "f32", 0, "0", 2]]],
			["a buffer past its part", [[["rows"], "ab", 0, 4, 8]]],
			["a ref that is not one", [["rows"]]],
			["refs that are not a list", { rows: 1 }],
			["a kind that is not text", [[["rows"], { toString: 1 }, 0, 0, 2]]],
			["a key that is not one", [[[{ toString: 1 }], "f32", 0, 0, 2]]],
			[
				"the whole value, and more",
				[
					[[], "f32", 0, 0, 2],
					[["rows"], "f32", 0, 0, 2],
				],
			],
		];
		for (const [what, refs] of bad)
			expect(() => unpack(json, refs as never, buffers), what).toThrow(WireError);
		expect(() => unpack("{not json", [], [])).toThrow(WireError);
		// And a part that is not a buffer at all.
		expect(() => unpack(json, [[["rows"], "f32", 0, 0, 2]], [{} as ArrayBuffer])).toThrow(
			WireError,
		);
	});
});

describe("a framed body's head", () => {
	const encode = (s: string) => new TextEncoder().encode(s);

	/** A frame by hand: `head` as its head, then `json`, then `parts`, as `frame` lays them out. */
	function framed(head: unknown, json: string, parts: Uint8Array[] = []): Uint8Array {
		const said = encode(JSON.stringify(head));
		const prefix = new Uint8Array(12);
		const view = new DataView(prefix.buffer);
		view.setUint32(0, 0x57534f52, true);
		view.setUint32(4, WIRE_VERSION, true);
		view.setUint32(8, said.byteLength, true);
		return body([prefix, said, encode(json), ...parts]);
	}

	// JSON that does not parse: a head let through reaches it, and says so.
	const UNREAD = "{not json";
	const READ_ERROR = "What was sent cannot be read.";
	const part = () => Uint8Array.of(1, 2, 3, 4);
	const good = { json: UNREAD.length, parts: [4], refs: [[[0], "u8", 0, 0, 4]] };

	/** The error `unframe` throws for `bytes`. */
	function refusal(bytes: unknown): unknown {
		try {
			unframe(bytes as Uint8Array);
		} catch (err) {
			return err;
		}
		return undefined;
	}

	it("is read when it is as `frame` writes it", () => {
		expect(unframe(framed({ ...good, json: 6 }, "[null]", [part()]))).toEqual([part()]);
		// And a head that is well formed reaches the JSON.
		const err = refusal(framed(good, UNREAD, [part()]));
		expect(err).toBeInstanceOf(WireError);
		expect((err as Error).message).toBe(READ_ERROR);
	});

	it("is refused, before anything is read past it, for each field that is not what it should be", () => {
		const ref = good.refs[0];
		const withRef = (...changed: unknown[]) => ({ ...good, refs: [changed] });
		const refused: [string, unknown][] = [
			["null", null],
			["a list", [good.json, good.parts, good.refs]],
			["text", "head"],
			["a number", 5],
			["no json", { parts: good.parts, refs: good.refs }],
			["json as text", { ...good, json: "9" }],
			["json not whole", { ...good, json: 8.5 }],
			["json below -1", { ...good, json: -2 }],
			["json past what is exact", { ...good, json: 2 ** 53 }],
			["parts as text", { ...good, parts: "[4]" }],
			["parts as an object", { ...good, parts: { 0: 4, length: 1 } }],
			["a part's length as text", { ...good, parts: ["4"] }],
			["a part's length as a list", { ...good, parts: [[4]] }],
			["a part's length as an object", { ...good, parts: [{}] }],
			["a part's length null", { ...good, parts: [null] }],
			["a part's length below 0", { ...good, parts: [-1] }],
			["a part's length not whole", { ...good, parts: [1.5] }],
			["a part's length past what is exact", { ...good, parts: [2 ** 53 + 2] }],
			["more parts than binaries", { ...good, parts: [4, 0] }],
			["too many parts", { ...good, parts: new Array(MAX_REFS + 1).fill(0) }],
			["refs as text", { ...good, refs: "[]" }],
			["refs as an object", { ...good, refs: { 0: ref, length: 1 } }],
			["too many refs", { ...good, refs: new Array(MAX_REFS + 1).fill(0) }],
			["a ref that is text", { ...good, refs: ["ref"] }],
			["a ref too short", withRef(...ref.slice(0, 4))],
			["a ref too long", withRef(...ref, 0)],
			["a place that is text", withRef("0", "u8", 0, 0, 4)],
			["a key that is an object", withRef([{ toString: 1 }], "u8", 0, 0, 4)],
			["a key that is a list", withRef([["0"]], "u8", 0, 0, 4)],
			["a key that is null", withRef([null], "u8", 0, 0, 4)],
			["a key that is true", withRef([true], "u8", 0, 0, 4)],
			["a key below 0", withRef([-1], "u8", 0, 0, 4)],
			["a key not whole", withRef([0.5], "u8", 0, 0, 4)],
			["a kind that is an object", withRef([0], { toString: 1 }, 0, 0, 4)],
			["a kind that is a list", withRef([0], ["u8"], 0, 0, 4)],
			["a kind that is null", withRef([0], null, 0, 0, 4)],
			["a part that is text", withRef([0], "u8", "0", 0, 4)],
			["a part below -1", withRef([0], "u8", -2, 0, 4)],
			["a part not whole", withRef([0], "u8", 0.5, 0, 4)],
			["a part not sent", withRef([0], "u8", 1, 0, 4)],
			["an offset that is text", withRef([0], "u8", 0, "0", 4)],
			["an offset below 0", withRef([0], "u8", 0, -1, 4)],
			["a length that is text", withRef([0], "u8", 0, 0, "4")],
			["a length below 0", withRef([0], "u8", 0, 0, -1)],
			["a length not whole", withRef([0], "u8", 0, 0, 3.5)],
			["bytes with no part", { ...good, parts: [], refs: [[[0], "u8", -1, 0, 4]] }],
			["the whole value and more besides", { ...good, refs: [[[], "u8", 0, 0, 4], ref] }],
		];
		for (const [what, head] of refused) {
			const err = refusal(framed(head, UNREAD, [part()]));
			expect(err, what).toBeInstanceOf(WireError);
			expect((err as Error).message, what).not.toBe(READ_ERROR);
		}
	});

	it("is refused for a body that is not bytes", () => {
		for (const sent of ["ROSW", [0x52, 0x4f, 0x53, 0x57], { byteLength: 12 }, null, undefined])
			expect(refusal(sent), String(sent)).toBeInstanceOf(WireError);
	});

	it("copies out no more than was sent, however many buffers ask for less than their part", () => {
		const slots = 64;
		const head = {
			json: 0,
			parts: [1024],
			refs: Array.from({ length: slots }, (_, i) => [[i], "ab", 0, 0, 1023]),
		};
		const json = JSON.stringify(new Array(slots).fill(null));
		head.json = json.length;
		const err = refusal(framed(head, json, [new Uint8Array(1024)]));
		expect(err).toBeInstanceOf(WireError);
		// One such buffer is fine.
		const one = { json: 6, parts: [1024], refs: [[[0], "ab", 0, 0, 1023]] };
		const [got] = unframe(framed(one, "[null]", [new Uint8Array(1024)])) as [ArrayBuffer];
		expect(got.byteLength).toBe(1023);
	});

	it("puts a binary at a key named __proto__ as the value's own, and leaves its prototype", () => {
		const json = '{"__proto__":null}';
		const head = { json: json.length, parts: [4], refs: [[["__proto__"], "u8", 0, 0, 4]] };
		const got = unframe(framed(head, json, [part()])) as Record<string, unknown>;
		expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
		expect(Object.getOwnPropertyDescriptor(got, "__proto__")?.value).toEqual(part());
		expect(({} as Record<string, unknown>).length).toBeUndefined();
	});
});

describe("a request's fields that are not text", () => {
	it("refuses a query parameter given twice", () => {
		const req = { query: { format: ["rbxl", "rbxlx"], path: ["a", "b"] } };
		expect(() => optionalQuery(req, "format", ["rbxl", "rbxlx"])).toThrow(HttpError);
		expect(() => query(req, "path")).toThrow(HttpError);
		expect(optionalQuery({ query: { format: "rbxl" } }, "format", ["rbxl", "rbxlx"])).toBe("rbxl");
	});

	it("refuses a path that is not text before joining it", () => {
		for (const given of [["..", "secret"], Uint8Array.of(46, 46), { length: 2 }, 5])
			expect(() => safeJoin(os.tmpdir(), given as never), String(given)).toThrow(UserError);
	});
});
