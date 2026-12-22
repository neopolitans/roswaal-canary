/**
 * Binary data between the editor and whatever serves it, as binary.
 *
 * A route answers with plain data, and until this every byte in it crossed
 * as base64 inside JSON: a third more to send, an encoding on one side and a
 * decoding on the other, each a pass over memory that a tablet or a 4 GB
 * laptop has little bandwidth for. A place's scene is over a megabyte of rows.
 *
 * Here a value is split in two (`pack`): its JSON, with a `null` wherever a
 * typed array, a `DataView` or an `ArrayBuffer` was; and those, as `parts`,
 * each the bytes as they stand, never copied. `refs` says where each belongs
 * and what it was. `unpack` puts them back. A value with no binary in it packs
 * to its own JSON and nothing else, so an answer of text costs what it did.
 *
 * Two ways across, one for each host (`src/app/api.ts` reads both):
 *
 * - **A worker** (`toMessage`, `fromMessage`): the JSON as text, read once
 *   where it arrives, and each part an `ArrayBuffer` moved, not copied, by
 *   `postMessage`. A part the sender still holds is copied once first, since
 *   moving a buffer takes it from the sender; one the sender has `handOver`'d
 *   is moved as it is.
 * - **HTTP** (`frame`, `unframe`): one body under `WIRE_TYPE`, a short head,
 *   the JSON, then the parts end to end. An answer with no binary stays
 *   `application/json`.
 *
 * Views of one buffer travel as one part and are views of one buffer again,
 * so what two arrays shared they still share. Each buffer that arrives is its
 * own, exactly as long as what was sent of it, so an array that had a buffer
 * to itself starts at its buffer's first byte, as one decoded from base64 did.
 *
 * Both ends are always the same build. A page and a server that are not --
 * a tab left open across an update -- must not read each other's bytes as
 * something they are not: every message and frame carries `WIRE_VERSION`, and
 * one that does not match, or does not add up, is a `WireError` saying so.
 */

/** The version of the message and frame below. Raised whenever either changes. */
export const WIRE_VERSION = 1;

/** The content type of a framed body. */
export const WIRE_TYPE = "application/x-roswaal-wire";

/** A message or frame that is not this build's, or is damaged. Never a value half read. */
export class WireError extends Error {
	override name = "WireError";
}

/** What travels as binary. */
export type Binary = ArrayBufferView | ArrayBuffer;

type ViewMaker = new (buffer: ArrayBuffer, byteOffset: number, length: number) => ArrayBufferView;

/** Each kind of view, by the name a ref gives it. `ab` is an `ArrayBuffer` itself. */
const VIEWS: Readonly<Record<string, ViewMaker>> = {
	i8: Int8Array,
	u8: Uint8Array,
	u8c: Uint8ClampedArray,
	i16: Int16Array,
	u16: Uint16Array,
	i32: Int32Array,
	u32: Uint32Array,
	f32: Float32Array,
	f64: Float64Array,
	// Where the browser has them: Safari 14 has neither, and named here
	// outright they stopped the page loading before it could say so
	// (browserFloor.ts).
	...(typeof globalThis.BigInt64Array === "function" ? { i64: BigInt64Array } : {}),
	...(typeof globalThis.BigUint64Array === "function" ? { u64: BigUint64Array } : {}),
	dv: DataView,
	// Where the browser has it: newer than this build's oldest.
	...(typeof (globalThis as { Float16Array?: ViewMaker }).Float16Array === "function"
		? { f16: (globalThis as unknown as { Float16Array: ViewMaker }).Float16Array }
		: {}),
};

/** The name of a view's kind: by what it is an instance of, so a subclass (Node's Buffer) is its base. */
function kindOf(view: ArrayBufferView): string {
	// Uint8Array first: by far the commonest.
	if (view instanceof Uint8Array) return "u8";
	for (const kind in VIEWS) if (view instanceof VIEWS[kind]) return kind;
	throw new WireError(`A ${view.constructor?.name ?? "view"} cannot be sent.`);
}

/**
 * Where one binary belongs: the keys from the value's top down to it, its
 * kind, which part holds its bytes (-1 for one with none), where in the part
 * they start, and how many elements it has (bytes, for a DataView or buffer).
 */
export type WireRef = [
	path: (string | number)[],
	kind: string,
	part: number,
	offset: number,
	length: number,
];

/** A value split for the wire. */
export interface Packed {
	/** The value's JSON, `null` where each binary was; undefined for a value JSON has no text for. */
	json: string | undefined;
	refs: WireRef[];
	/** Each part's bytes, where they are: views of the value's own buffers. */
	parts: Uint8Array[];
}

const isBinary = (v: object): v is Binary => ArrayBuffer.isView(v) || v instanceof ArrayBuffer;

/** Buffers whose holder has given them up: see `handOver`. */
const handedOver = new WeakSet<ArrayBufferLike>();

/**
 * Says nothing else holds `binary`'s buffer, so sending it to a worker or a
 * page may move it rather than copy it: the buffer is then empty here. Only
 * for bytes made for the answer, or read for it, and never looked at again.
 */
export function handOver<T extends Binary>(binary: T): T {
	handedOver.add(ArrayBuffer.isView(binary) ? binary.buffer : binary);
	return binary;
}

/**
 * `value` for the wire: its JSON as `JSON.stringify` gives it, but for the
 * binary in it, which goes beside. Nothing of `value` is changed or copied
 * but the objects on the way down to a binary.
 */
export function pack(value: unknown): Packed {
	const found: { path: (string | number)[]; binary: Binary }[] = [];
	const path: (string | number)[] = [];
	// `value` with each binary swapped for null, sharing all that holds none.
	const swap = (v: unknown, key: string | number): unknown => {
		if (v === null || typeof v !== "object") return v;
		if (isBinary(v)) {
			found.push({ path: [...path, key], binary: v });
			return null;
		}
		const toJSON = (v as { toJSON?: unknown }).toJSON;
		// As JSON.stringify asks it: what it answers is what is sent.
		if (typeof toJSON === "function") {
			const said: unknown = toJSON.call(v, String(key));
			if (said === null || typeof said !== "object") return said;
			v = said;
			if (isBinary(v as object)) return swap(v, key);
		}
		path.push(key);
		let out: unknown = v;
		if (Array.isArray(v)) {
			const list: unknown[] = v;
			let copy: unknown[] | undefined;
			for (let i = 0; i < list.length; i++) {
				const item = list[i];
				if (item === null || typeof item !== "object") continue;
				const swapped = swap(item, i);
				if (swapped === item) continue;
				copy ??= list.slice();
				copy[i] = swapped;
			}
			out = copy ?? v;
		} else {
			const from = v as Record<string, unknown>;
			let copy: Record<string, unknown> | undefined;
			for (const k of Object.keys(from)) {
				const item = from[k];
				if (item === null || typeof item !== "object") continue;
				const swapped = swap(item, k);
				if (swapped === item) continue;
				copy ??= { ...from };
				copy[k] = swapped;
			}
			out = copy ?? v;
		}
		path.pop();
		return out;
	};
	// The top has no key: its path is empty.
	let top: unknown;
	if (value !== null && typeof value === "object" && isBinary(value)) {
		found.push({ path: [], binary: value });
		top = null;
	} else {
		top = swap(value, "");
		for (const one of found) one.path.shift();
	}
	if (found.length === 0) return { json: JSON.stringify(value), refs: [], parts: [] };

	// One part a buffer: from the first byte any view of it holds to the last,
	// starting where each view is still whole elements from the start.
	const spans = new Map<ArrayBufferLike, { from: number; to: number; align: number; at: number }>();
	const ranges = found.map(({ binary }) => {
		const view = ArrayBuffer.isView(binary);
		const buffer = view ? binary.buffer : binary;
		const offset = view ? binary.byteOffset : 0;
		const bytes = binary.byteLength;
		const kind = view ? kindOf(binary) : "ab";
		const size = view ? ((binary as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1) : 1;
		if (bytes > 0) {
			const span = spans.get(buffer);
			if (!span) spans.set(buffer, { from: offset, to: offset + bytes, align: size, at: -1 });
			else {
				span.from = Math.min(span.from, offset);
				span.to = Math.max(span.to, offset + bytes);
				span.align = Math.max(span.align, size);
			}
		}
		return { buffer, offset, bytes, kind, length: bytes / size };
	});
	const parts: Uint8Array[] = [];
	for (const [buffer, span] of spans) {
		span.from -= span.from % span.align;
		span.at = parts.length;
		parts.push(new Uint8Array(buffer, span.from, span.to - span.from));
	}
	const refs = found.map(({ path: where }, i): WireRef => {
		const { buffer, offset, bytes, kind, length } = ranges[i];
		const span = bytes > 0 ? spans.get(buffer) : undefined;
		return [where, kind, span ? span.at : -1, span ? offset - span.from : 0, length];
	});
	return { json: JSON.stringify(top), refs, parts };
}

/**
 * The most binaries, and so parts, one value may carry. Far past any answer
 * or request this build makes; what is sent is refused past it rather than
 * read.
 */
export const MAX_REFS = 1 << 20;

/** A count, an index or a length: a whole number from 0 up, held exactly. */
const isCount = (n: unknown): n is number =>
	typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** A key on the way down to a binary: an object's key, or an array's index. */
const isKey = (key: unknown): key is string | number => typeof key === "string" || isCount(key);

/**
 * `refs` as `pack` makes them for `parts` parts, every field checked for what
 * it is before anything reads it: a `WireError` for any that is not so.
 */
function refsOf(refs: unknown, parts: number): WireRef[] {
	if (!Array.isArray(refs))
		throw new WireError("What was sent does not say where its binary goes.");
	if (refs.length > MAX_REFS) throw new WireError("What was sent has too much binary in it.");
	// Each part holds the bytes of one binary at least.
	if (parts > refs.length) throw new WireError("What was sent has parts nothing goes in.");
	const out: WireRef[] = [];
	for (const ref of refs as unknown[]) {
		if (!Array.isArray(ref) || ref.length !== 5)
			throw new WireError("A binary's place in what was sent is not a place.");
		const [where, kind, part, offset, length] = ref as unknown[];
		if (!Array.isArray(where) || !(where as unknown[]).every(isKey))
			throw new WireError("A binary's place in what was sent is not a place.");
		// The value itself: it is that binary and nothing else.
		if (where.length === 0 && refs.length !== 1)
			throw new WireError("A binary's place in what was sent holds something else.");
		if (typeof kind !== "string")
			throw new WireError("A binary's kind in what was sent is not a kind.");
		if (!isCount(offset) || !isCount(length) || !(part === -1 || isCount(part)))
			throw new WireError("A binary's place in what was sent is not a place.");
		if (part >= parts) throw new WireError(`No part ${part} was sent.`);
		// One with no bytes has no part, and nothing in it.
		if (part === -1 && (offset !== 0 || length !== 0))
			throw new WireError("A binary with no part has bytes.");
		out.push([where as (string | number)[], kind, part, offset, length]);
	}
	return out;
}

/** The binary a ref names, over the part it names. `copied` counts the bytes copied out so far. */
function binaryOf(
	ref: WireRef,
	parts: readonly ArrayBuffer[],
	copied: { bytes: number; most: number },
): Binary {
	const [, kind, part, offset, length] = ref;
	// One with no bytes has no part: an empty buffer of its own.
	const buffer = part === -1 ? new ArrayBuffer(0) : parts[part];
	if (!(buffer instanceof ArrayBuffer)) throw new WireError(`No part ${part} was sent.`);
	if (kind === "ab") {
		if (offset + length > buffer.byteLength) throw new WireError("A buffer runs past its part.");
		if (offset === 0 && length === buffer.byteLength) return buffer;
		// A buffer that is less than its part is a copy: never more of them than was sent.
		copied.bytes += length;
		if (copied.bytes > copied.most)
			throw new WireError("What was sent asks for more than it holds.");
		return buffer.slice(offset, offset + length);
	}
	const maker = Object.hasOwn(VIEWS, kind) ? VIEWS[kind] : undefined;
	if (!maker) throw new WireError(`No kind of binary is called ${kind.slice(0, 40)}.`);
	try {
		return new maker(buffer, offset, length);
	} catch {
		throw new WireError(`A ${kind} of ${length} does not fit its part.`);
	}
}

/** The value `pack` split: its JSON read, and each binary put back where it was. */
export function unpack(
	json: string | undefined,
	refs: readonly WireRef[],
	parts: readonly ArrayBuffer[],
): unknown {
	if (json !== undefined && typeof json !== "string")
		throw new WireError("What was sent cannot be read.");
	if (!Array.isArray(parts)) throw new WireError("What was sent does not say where its binary is.");
	return put(json, refsOf(refs, parts.length), parts);
}

/** `unpack`, for refs checked already. */
function put(
	json: string | undefined,
	refs: readonly WireRef[],
	parts: readonly ArrayBuffer[],
): unknown {
	let value: unknown;
	try {
		value = json === undefined ? undefined : JSON.parse(json);
	} catch {
		throw new WireError("What was sent cannot be read.");
	}
	let most = 0;
	for (const part of parts) if (part instanceof ArrayBuffer) most += part.byteLength;
	const copied = { bytes: 0, most };
	for (const ref of refs) {
		const binary = binaryOf(ref, parts, copied);
		const where = ref[0];
		if (where.length === 0) {
			value = binary;
			continue;
		}
		let holder = value as Record<string | number, unknown> | null;
		for (let i = 0; i < where.length - 1; i++)
			holder = holderAt(holder, where[i]) as Record<string | number, unknown> | null;
		const last = where[where.length - 1];
		if (holderAt(holder, last) !== null)
			throw new WireError("A binary's place in what was sent holds something else.");
		(holder as Record<string | number, unknown>)[last] = binary;
	}
	return value;
}

/** What `holder` has at `key`, its own; a `WireError` where it has no such place. */
function holderAt(holder: unknown, key: string | number): unknown {
	if (holder === null || typeof holder !== "object" || !Object.hasOwn(holder, key))
		throw new WireError("A binary's place in what was sent is not there.");
	return (holder as Record<string | number, unknown>)[key];
}

const MISMATCH = "This page and what serves it are different versions of Roswaal. Reload the page.";

// -- a worker: postMessage ---------------------------------------------------------

/** A packed value as `postMessage` carries it: each part a buffer of its own. */
export interface WireMessage {
	wire: number;
	json?: string;
	refs?: WireRef[];
	parts?: ArrayBuffer[];
}

/**
 * `value` as a message, and the buffers to move with it (`postMessage`'s
 * transfer list): every part. A part is copied first, once, unless its whole
 * buffer was handed over; moved, a buffer is empty for whoever sent it.
 */
export function toMessage(value: unknown): { message: WireMessage; transfer: ArrayBuffer[] } {
	return messageOf(pack(value));
}

/** `toMessage`, for a value split already. */
export function messageOf({ json, refs, parts }: Packed): {
	message: WireMessage;
	transfer: ArrayBuffer[];
} {
	const message: WireMessage = { wire: WIRE_VERSION };
	if (json !== undefined) message.json = json;
	if (parts.length === 0 && refs.length === 0) return { message, transfer: [] };
	const buffers = parts.map((part) => {
		const buffer = part.buffer;
		const whole = part.byteOffset === 0 && part.byteLength === buffer.byteLength;
		if (whole && buffer instanceof ArrayBuffer && handedOver.has(buffer)) return buffer;
		// The bytes sent and no others, in a buffer of their own.
		const copy = new Uint8Array(part.byteLength);
		copy.set(part);
		return copy.buffer;
	});
	message.refs = refs;
	message.parts = buffers;
	return { message, transfer: buffers };
}

/** The value a message carries. A `WireError` for a message that is not this build's. */
export function fromMessage(message: WireMessage): unknown {
	if (message === null || typeof message !== "object" || message.wire !== WIRE_VERSION)
		throw new WireError(MISMATCH);
	return unpack(message.json, message.refs ?? [], message.parts ?? []);
}

// -- HTTP: one body ----------------------------------------------------------------

/** "ROSW", then the version, then the head's length: twelve bytes. */
const MAGIC = 0x57534f52;
const PREFIX = 12;
const utf8 = new TextEncoder();
const text = new TextDecoder("utf-8", { fatal: true });

/** A frame's head: where the binary goes, and how long the JSON and each part are. */
interface FrameHead {
	refs: WireRef[];
	/** The JSON's length in bytes; -1 for a value with none. */
	json: number;
	parts: number[];
}

/**
 * A packed value as one body, in the pieces to write one after another: the
 * head and the JSON in the first, then each part as it stands. Nothing of the
 * parts is copied here.
 */
export function frame(packed: Packed): Uint8Array[] {
	const json = packed.json === undefined ? null : utf8.encode(packed.json);
	const head: FrameHead = {
		refs: packed.refs,
		json: json ? json.byteLength : -1,
		parts: packed.parts.map((part) => part.byteLength),
	};
	const said = utf8.encode(JSON.stringify(head));
	const first = new Uint8Array(PREFIX + said.byteLength + (json?.byteLength ?? 0));
	const prefix = new DataView(first.buffer);
	prefix.setUint32(0, MAGIC, true);
	prefix.setUint32(4, WIRE_VERSION, true);
	prefix.setUint32(8, said.byteLength, true);
	first.set(said, PREFIX);
	if (json) first.set(json, PREFIX + said.byteLength);
	return [first, ...packed.parts];
}

/** How many bytes a frame's pieces come to. */
export function frameLength(pieces: readonly Uint8Array[]): number {
	return pieces.reduce((n, piece) => n + piece.byteLength, 0);
}

/**
 * The value a framed body holds. Each part is copied out into a buffer of
 * its own, once, so nothing that is read keeps the whole body alive. A
 * `WireError` for a body that is not this build's frame, is cut short, or has
 * a head that is not as `frame` writes one: nothing of it is read past that.
 */
export function unframe(body: Uint8Array): unknown {
	if (!(body instanceof Uint8Array) || body.byteLength < PREFIX) throw new WireError(MISMATCH);
	const prefix = new DataView(body.buffer, body.byteOffset, PREFIX);
	if (prefix.getUint32(0, true) !== MAGIC || prefix.getUint32(4, true) !== WIRE_VERSION)
		throw new WireError(MISMATCH);
	const headLength = prefix.getUint32(8, true);
	let at = PREFIX;
	const take = (length: number) => {
		if (!isCount(length) || at + length > body.byteLength)
			throw new WireError("What was sent is cut short.");
		const piece = body.subarray(at, at + length);
		at += length;
		return piece;
	};
	let said: unknown;
	try {
		said = JSON.parse(text.decode(take(headLength)));
	} catch (err) {
		if (err instanceof WireError) throw err;
		throw new WireError("What was sent has a head that cannot be read.");
	}
	const head = headOf(said);
	let json: string | undefined;
	try {
		json = head.json === -1 ? undefined : text.decode(take(head.json));
	} catch (err) {
		if (err instanceof WireError) throw err;
		throw new WireError("What was sent has JSON that cannot be read.");
	}
	const parts = head.parts.map((length) => new Uint8Array(take(length)).buffer);
	if (at !== body.byteLength) throw new WireError("What was sent is longer than it says.");
	return put(json, head.refs, parts);
}

/** A frame's head as `frame` writes it, each field checked for what it is; a `WireError` for any other. */
function headOf(said: unknown): FrameHead {
	if (said === null || typeof said !== "object" || Array.isArray(said))
		throw new WireError("What was sent has no head.");
	const { json, parts, refs } = said as Record<string, unknown>;
	if (!(json === -1 || isCount(json)) || !Array.isArray(parts) || !Array.isArray(refs))
		throw new WireError("What was sent has no head.");
	if (parts.length > MAX_REFS) throw new WireError("What was sent has too much binary in it.");
	const lengths: number[] = [];
	for (const length of parts as unknown[]) {
		if (!isCount(length)) throw new WireError("What was sent has a part that is not a length.");
		lengths.push(length);
	}
	return { json, parts: lengths, refs: refsOf(refs, lengths.length) };
}
