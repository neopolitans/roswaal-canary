/**
 * Writing a whole place from a document: the binary format and the XML one.
 *
 * `writer.ts` and `adder.ts` change a place that already exists and keep
 * every byte they do not need to touch. This writes one from nothing, which is
 * what a new project's place is, and what a place converted from one format
 * to the other will be.
 *
 * Every property the document holds is written, of every type the readers
 * decode. Shared strings go in a table keyed by the MD5 of each value, as
 * Studio keys them. A property the reader skipped is not in the document, so
 * it is not here either, and Studio gives the instance its own default for
 * it; `convertPlace` says which kinds those were.
 *
 * Instances are written depth first, parents before children, and numbered in
 * that order, so the same document is the same file every time.
 */

import { md5 } from "../md5.js";
import { findProperty } from "../robloxEngine.js";
import { cdata, putU32, sealChunk, zigzag } from "./chunks.js";
import { defaultsOf } from "./classDefaults.js";
import {
	type AssetContentMapValue,
	type CFrameValue,
	type ContentValue,
	type FontValue,
	type PhysicalValue,
	type Prop,
	type RbxDocument,
	RbxError,
	type RbxInstance,
	walk,
} from "./dom.js";
import { readRbx } from "./index.js";
import { uniqueIdToBinary } from "./uniqueId.js";

const utf8 = new TextEncoder();

/** The instances in the order they are written, and the number each is given. */
function order(doc: RbxDocument): { list: RbxInstance[]; ref: Map<RbxInstance, number> } {
	const list = [...walk(doc.roots)];
	return { list, ref: new Map(list.map((inst, i) => [inst, i])) };
}

function refused(prop: string, type: string): never {
	throw new RbxError(`${prop} is a ${type}, which is not written yet`);
}

/** A place's shared strings, each once, in the order first met, keyed by its MD5. */
export class SharedStrings {
	readonly values: { bytes: Uint8Array; hash: Uint8Array; key: string }[] = [];
	private index = new Map<string, number>();
	/** Seeded values not yet in `index`: their own MD5s are worked out when one is first looked for. */
	private unindexed: number[] = [];
	/** A table to seed from when a value is first looked for: see `seedWhenAsked`. */
	private source: (() => readonly { bytes: Uint8Array; hash: Uint8Array }[]) | undefined;
	/** How many values `add` put in the table that were not in it. */
	added = 0;
	/** Where each value already asked for is: a column gives the same bytes object for most instances. */
	private asked = new WeakMap<Uint8Array, number>();
	/**
	 * A table a file already has, in its order and with its own hashes, so the
	 * indices its properties hold stay right and only new strings are added.
	 */
	seed(entries: readonly { bytes: Uint8Array; hash: Uint8Array }[]): void {
		for (const { bytes, hash } of entries)
			this.unindexed.push(this.values.push({ bytes, hash, key: base64(hash) }) - 1);
	}
	/**
	 * `seed`, with what `entries` gives, put off until a value is looked for:
	 * a write that holds no shared string never opens the file's table. Until
	 * then `values` is empty.
	 */
	seedWhenAsked(entries: () => readonly { bytes: Uint8Array; hash: Uint8Array }[]): void {
		this.source = entries;
	}
	/** Where `bytes` is in the table, adding it the first time. */
	add(bytes: Uint8Array): number {
		const before = this.asked.get(bytes);
		if (before !== undefined) return before;
		if (this.source) {
			const entries = this.source;
			this.source = undefined;
			this.seed(entries());
		}
		for (const seeded of this.unindexed) {
			const own = base64(md5(this.values[seeded].bytes));
			if (!this.index.has(own)) this.index.set(own, seeded);
		}
		this.unindexed = [];
		const hash = md5(bytes);
		const key = base64(hash);
		let at = this.index.get(key);
		if (at === undefined) {
			at = this.values.push({ bytes, hash, key }) - 1;
			this.index.set(key, at);
			this.added++;
		}
		this.asked.set(bytes, at);
		return at;
	}
	key(bytes: Uint8Array): string {
		return this.values[this.add(bytes)].key;
	}
}

// ---------------------------------------------------------------------------
// Binary
// ---------------------------------------------------------------------------

export const TYPE_BYTE: Record<string, number> = {
	String: 1,
	Bool: 2,
	Int32: 3,
	Float32: 4,
	Float64: 5,
	UDim: 6,
	UDim2: 7,
	BrickColor: 11,
	Color3: 12,
	Vector2: 13,
	Vector3: 14,
	CFrame: 16,
	Enum: 18,
	Ref: 19,
	NumberRange: 23,
	Rect: 24,
	Color3uint8: 26,
	Int64: 27,
	NumberSequence: 21,
	ColorSequence: 22,
	PhysicalProperties: 25,
	SharedString: 28,
	// A script's Source, which Studio's binary keeps as a plain String whatever
	// the XML called it: given 29, Studio refused the place it was in.
	ProtectedString: 1,
	Ray: 8,
	Faces: 9,
	Axes: 10,
	Vector3int16: 20,
	Font: 32,
	SecurityCapabilities: 33,
	Content: 34,
	AssetContentMap: 35,
	OptionalCFrame: 30,
	UniqueId: 31,
};

/**
 * A chunk's payload, built up a value at a time, in one buffer that grows:
 * a class of thousands of parts is some megabytes, and a list of its bytes as
 * numbers was most of what writing one cost.
 */
export class Bytes {
	private buf = new Uint8Array(256);
	private view = new DataView(this.buf.buffer);
	private n = 0;
	/** Room for `more` bytes at the end, and where they start. */
	private room(more: number): number {
		const at = this.n;
		if (at + more > this.buf.length) {
			const grown = new Uint8Array(Math.max(2 * this.buf.length, at + more));
			grown.set(this.buf.subarray(0, at));
			this.buf = grown;
			this.view = new DataView(grown.buffer);
		}
		this.n = at + more;
		return at;
	}
	u8(v: number) {
		const at = this.room(1);
		this.buf[at] = v & 255;
	}
	u32(v: number) {
		const at = this.room(4);
		for (let i = 0; i < 4; i++) this.buf[at + i] = (v >>> (8 * i)) & 255;
	}
	f32(v: number) {
		const at = this.room(4);
		this.view.setFloat32(at, v, true);
	}
	f64(v: number) {
		const at = this.room(8);
		this.view.setFloat64(at, v, true);
	}
	bytes(b: ArrayLike<number>) {
		const at = this.room(b.length);
		if (b instanceof Uint8Array) this.buf.set(b, at);
		else for (let i = 0; i < b.length; i++) this.buf[at + i] = b[i];
	}
	string(s: string | Uint8Array) {
		const b = typeof s === "string" ? utf8.encode(s) : s;
		this.u32(b.length);
		this.bytes(b);
	}
	/** Big-endian u32s, transposed: every first byte, then every second. */
	transposed(values: readonly number[]) {
		const n = values.length;
		const at = this.room(n * 4);
		const out = this.buf;
		for (let i = 0; i < n; i++) {
			const v = values[i];
			out[at + i] = (v >>> 24) & 255;
			out[at + n + i] = (v >>> 16) & 255;
			out[at + 2 * n + i] = (v >>> 8) & 255;
			out[at + 3 * n + i] = v & 255;
		}
	}
	ints(values: readonly number[]) {
		this.transposed(values.map(zigzag));
	}
	floats(values: readonly number[]) {
		this.transposed(values.map(rotated));
	}
	/** `ints`, of the number at `k` in each of `tuples`: a UDim's offsets, with no list made of them first. */
	intsAt(tuples: readonly (readonly number[])[], k: number) {
		const n = tuples.length;
		const at = this.room(n * 4);
		const out = this.buf;
		for (let i = 0; i < n; i++) {
			const v = zigzag(tuples[i][k]);
			out[at + i] = v >>> 24;
			out[at + n + i] = (v >>> 16) & 255;
			out[at + 2 * n + i] = (v >>> 8) & 255;
			out[at + 3 * n + i] = v & 255;
		}
	}
	/** `floats`, of the number at `k` in each of `tuples`: every X of a column of vectors. */
	floatsAt(tuples: readonly (readonly number[])[], k: number) {
		const n = tuples.length;
		const at = this.room(n * 4);
		const out = this.buf;
		for (let i = 0; i < n; i++) {
			const v = rotated(tuples[i][k]);
			out[at + i] = v >>> 24;
			out[at + n + i] = (v >>> 16) & 255;
			out[at + 2 * n + i] = (v >>> 8) & 255;
			out[at + 3 * n + i] = v & 255;
		}
	}
	/** A byte for each of `values`: 1 for one that holds, 0 for one that does not. */
	bools(values: readonly unknown[]) {
		const at = this.room(values.length);
		for (let i = 0; i < values.length; i++) this.buf[at + i] = values[i] ? 1 : 0;
	}
	/** A zero byte and nine little-endian floats: a CFrame's rotation, in full. */
	rotation(matrix: readonly number[]) {
		const at = this.room(1 + 4 * matrix.length);
		this.buf[at] = 0;
		for (let i = 0; i < matrix.length; i++) this.view.setFloat32(at + 1 + 4 * i, matrix[i], true);
	}
	/** Each the difference from the one before, as INST and PRNT list them. */
	referents(refs: readonly number[]) {
		let last = 0;
		this.ints(
			refs.map((r) => {
				const d = r - last;
				last = r;
				return d;
			}),
		);
	}
	done(): Uint8Array {
		return this.buf.slice(0, this.n);
	}
}

const scratch = new DataView(new ArrayBuffer(8));

/** A float's bits with the sign moved to the bottom, as the format stores them. */
function rotated(v: number): number {
	scratch.setFloat32(0, v);
	const b = scratch.getUint32(0);
	return ((b << 1) | (b >>> 31)) >>> 0;
}

const IDENTITY: CFrameValue = { position: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };

function cframes(w: Bytes, values: readonly (CFrameValue | null)[]) {
	// Rotation id 0 and the whole matrix: always readable, if not the smallest.
	for (const v of values) w.rotation((v ?? IDENTITY).rotation);
	for (let k = 0; k < 3; k++) w.floats(values.map((v) => (v ?? IDENTITY).position[k]));
}

export function binaryValues(
	w: Bytes,
	name: string,
	type: string,
	vs: readonly unknown[],
	ref: Map<RbxInstance, number>,
	shared: SharedStrings,
) {
	const nums = vs as number[];
	const tuples = vs as number[][];
	switch (type) {
		case "String":
		case "ProtectedString":
			for (const v of vs) w.string(v as Uint8Array);
			return;
		case "Bool":
			w.bools(vs);
			return;
		case "Int32":
			w.ints(nums);
			return;
		case "Float32":
			w.floats(nums);
			return;
		case "Float64":
			for (const v of nums) w.f64(v);
			return;
		case "UDim":
			w.floatsAt(tuples, 0);
			w.intsAt(tuples, 1);
			return;
		case "UDim2":
			w.floatsAt(tuples, 0);
			w.floatsAt(tuples, 2);
			w.intsAt(tuples, 1);
			w.intsAt(tuples, 3);
			return;
		case "BrickColor":
		case "Enum":
			w.transposed(nums.map((v) => v >>> 0));
			return;
		case "SharedString":
			w.transposed(vs.map((v) => shared.add(v as Uint8Array)));
			return;
		case "NumberSequence":
		case "ColorSequence":
			for (const keys of vs as number[][][]) {
				w.u32(keys.length);
				for (const key of keys) for (const c of key) w.f32(c);
			}
			return;
		case "PhysicalProperties":
			for (const v of vs as PhysicalValue[]) {
				w.u8(v.flag);
				if (v.flag & 1) for (const c of v.values) w.f32(c);
			}
			return;
		case "Font":
			for (const v of vs as FontValue[]) {
				w.string(v.family);
				w.u8(v.weight & 255);
				w.u8(v.weight >>> 8);
				w.u8(v.style);
				w.string(v.cachedFaceId);
			}
			return;
		case "SecurityCapabilities": {
			const n = vs.length;
			const out = new Uint8Array(n * 8);
			vs.forEach((v, i) => {
				let z = BigInt.asUintN(64, BigInt(v as bigint));
				for (let k = 7; k >= 0; k--) {
					out[k * n + i] = Number(z & 255n);
					z >>= 8n;
				}
			});
			w.bytes(out);
			return;
		}
		case "AssetContentMap":
			// Each value whole, one after another: see binary.ts's reader.
			for (const v of vs as AssetContentMapValue[]) {
				w.u8((v.bundle !== undefined ? 1 : 0) | (v.entries ? 2 : 0));
				if (v.bundle !== undefined) w.string(v.bundle);
				if (v.entries) {
					w.u32(v.entries.length);
					w.u32(0);
					for (const [key, data] of v.entries) {
						w.string(key);
						w.string(data);
					}
				}
			}
			return;
		case "Content": {
			const values = vs as ContentValue[];
			w.ints(values.map((v) => v.source));
			const uris = values.filter((v) => v.source === 1);
			w.u32(uris.length);
			for (const v of uris) w.string(v.uri ?? "");
			w.u32(0);
			w.u32(0);
			return;
		}
		case "Color3":
		case "Vector3":
			for (let k = 0; k < 3; k++) w.floatsAt(tuples, k);
			return;
		case "Ray":
			for (const v of tuples) for (const n of v) w.f32(n);
			return;
		case "Faces":
		case "Axes":
			for (const v of nums) w.u8(v);
			return;
		case "Vector3int16":
			for (const v of tuples) for (const n of v) w.bytes([n & 255, (n >> 8) & 255]);
			return;
		case "Vector2":
			for (let k = 0; k < 2; k++) w.floatsAt(tuples, k);
			return;
		case "Rect":
			for (let k = 0; k < 4; k++) w.floatsAt(tuples, k);
			return;
		case "CFrame":
			cframes(w, vs as CFrameValue[]);
			return;
		case "OptionalCFrame":
			w.u8(16);
			cframes(w, vs as (CFrameValue | null)[]);
			w.u8(2);
			for (const v of vs) w.u8(v ? 1 : 0);
			return;
		case "Ref":
			w.referents(vs.map((v) => (v ? (ref.get(v as RbxInstance) ?? -1) : -1)));
			return;
		case "NumberRange":
			for (const [a, b] of tuples) {
				w.f32(a);
				w.f32(b);
			}
			return;
		case "Color3uint8":
			for (let k = 0; k < 3; k++) w.bytes(tuples.map((v) => v[k]));
			return;
		case "Int64": {
			const n = vs.length;
			const out = new Uint8Array(n * 8);
			vs.forEach((v, i) => {
				const big = BigInt(v as bigint);
				let z = BigInt.asUintN(64, (big << 1n) ^ (big >> 63n));
				for (let k = 7; k >= 0; k--) {
					out[k * n + i] = Number(z & 255n);
					z >>= 8n;
				}
			});
			w.bytes(out);
			return;
		}
		case "UniqueId": {
			const n = vs.length;
			const out = new Uint8Array(n * 16);
			const one = new Uint8Array(16);
			vs.forEach((id, i) => {
				const bytes = uniqueIdInto(one, id) ? one : uniqueIdToBinary(id as string);
				for (let k = 0; k < 16; k++) out[k * n + i] = bytes[k];
			});
			w.bytes(out);
			return;
		}
	}
	refused(name, type);
}

/** Each hex digit's value by its character code, and -1 for any other character. */
const HEX = new Int8Array(128).fill(-1);
for (let d = 0; d < 16; d++) {
	HEX["0123456789abcdef".charCodeAt(d)] = d;
	HEX["0123456789ABCDEF".charCodeAt(d)] = d;
}

const ID_BYTES = new Uint8Array(16);

/**
 * `uniqueIdToBinary(id)` into `out`, for an id of 32 hex digits, which is
 * every one a place read here holds: the same 16 bytes, without the big
 * numbers it works them out with, which were a fifth of writing a class of
 * parts. False, `out` not to be used, for anything else.
 */
export function uniqueIdInto(out: Uint8Array, id: unknown): boolean {
	if (typeof id !== "string" || id.length !== 32) return false;
	// The id's own sixteen bytes: the random part, the time, the index.
	const b = ID_BYTES;
	for (let k = 0; k < 16; k++) {
		const hi = id.charCodeAt(2 * k);
		const lo = id.charCodeAt(2 * k + 1);
		if (hi > 127 || lo > 127) return false;
		const h = HEX[hi];
		const l = HEX[lo];
		if (h < 0 || l < 0) return false;
		b[k] = (h << 4) | l;
	}
	// The index, the time, then the random part zigzagged as one 64-bit number.
	for (let k = 0; k < 4; k++) {
		out[k] = b[12 + k];
		out[4 + k] = b[8 + k];
	}
	const high = (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
	const low = (b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7];
	const sign = high >> 31;
	const zigHigh = ((high << 1) | (low >>> 31)) ^ sign;
	const zigLow = (low << 1) ^ sign;
	for (let k = 0; k < 4; k++) {
		out[8 + k] = (zigHigh >>> (24 - 8 * k)) & 255;
		out[12 + k] = (zigLow >>> (24 - 8 * k)) & 255;
	}
	return true;
}

/**
 * A value for an instance that lacks a property its classmates have. Binary
 * stores every property of a class for each of its instances, so one has to
 * be written: this, where what Studio starts the class with is not known
 * (`classDefaults.ts`). A document read from a binary place never lacks one.
 */
export function blank(type: string): unknown {
	switch (type) {
		case "String":
		case "ProtectedString":
		case "SharedString":
			return new Uint8Array(0);
		case "Bool":
			return false;
		case "Int64":
			return 0n;
		case "UDim":
			return [0, 0];
		case "UDim2":
		case "Rect":
			return [0, 0, 0, 0];
		case "Vector2":
		case "NumberRange":
			return [0, 0];
		case "Color3":
		case "Vector3":
		case "Color3uint8":
		case "Vector3int16":
			return [0, 0, 0];
		case "Ray":
			return [0, 0, 0, 0, 0, 0];
		case "Faces":
		case "Axes":
			return 0;
		case "CFrame":
			return IDENTITY;
		case "Ref":
		case "OptionalCFrame":
			return null;
		case "NumberSequence":
			return [
				[0, 0, 0],
				[1, 0, 0],
			];
		case "ColorSequence":
			return [
				[0, 1, 1, 1, 0],
				[1, 1, 1, 1, 0],
			];
		case "PhysicalProperties":
			return { flag: 0, values: [] } satisfies PhysicalValue;
		case "Font":
			return {
				family: "rbxasset://fonts/families/SourceSansPro.json",
				weight: 400,
				style: 0,
				cachedFaceId: "",
			} satisfies FontValue;
		case "SecurityCapabilities":
			return 0n;
		case "Content":
			return { source: 0 } satisfies ContentValue;
		case "AssetContentMap":
			return { entries: [] } satisfies AssetContentMapValue;
		case "UniqueId":
			return "0".repeat(32);
		default:
			return 0;
	}
}

/** Each class's instances, the classes by name. */
function byClass(list: readonly RbxInstance[]): [string, RbxInstance[]][] {
	const by = new Map<string, RbxInstance[]>();
	for (const inst of list) {
		const same = by.get(inst.className);
		if (same) same.push(inst);
		else by.set(inst.className, [inst]);
	}
	return [...by].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** One property of a class: its name and type, and each instance's value where it has one. */
export interface Column {
	name: string;
	type: string;
	/** A value a member, by its place among them; undefined where a member has none. */
	values: unknown[];
	/** How many members had one. */
	held: number;
}

/**
 * A class's columns as they were gathered before, for `classChunks` to take
 * the values of the instances it had then from, in place of asking each
 * instance for each again.
 */
export interface KnownColumns {
	/** Where an instance stood among those the columns were gathered from; undefined for one that was not. */
	slot(inst: RbxInstance): number | undefined;
	/** Each column kept: its type, and a value for each of those instances. Never a column of references. */
	columns: ReadonlyMap<string, { type: string; values: readonly unknown[] }>;
}

/**
 * Every property a class's instances hold, by name, with each instance's
 * value, read in one pass over the instances. A class's instances nearly
 * always hold the same properties in the same order, so each is tried at the
 * place the one before had it, and looked up by name only when it is not there.
 *
 * With `known`, an instance it has is not asked for what it holds: its values
 * are `known`'s, and only a column `known` does not keep is asked of it, as
 * the first such instance has them. Every other instance is read as above.
 */
function columnsOf(insts: readonly RbxInstance[], known?: KnownColumns): Column[] {
	const columns: Column[] = [];
	const byName = new Map<string, Column>();
	let inst = insts[0];
	let slot = 0;
	let at = 0;
	const differs = (name: string, type: string): never => {
		throw new RbxError(
			`${inst.className}.${name} is a ${byName.get(name)?.type} on one instance and a ${type} on another`,
		);
	};
	// One function for every property of every instance, and no pair made for each.
	const take = (prop: Prop, name: string) => {
		let column: Column | undefined = columns[at++];
		if (column?.name !== name) column = byName.get(name);
		if (!column) {
			column = { name, type: prop.type, values: new Array(insts.length), held: 0 };
			columns.push(column);
			byName.set(name, column);
		} else if (column.type !== prop.type) differs(name, prop.type);
		column.values[slot] = prop.value;
		column.held++;
	};

	// Where each instance stood among the known ones, and those that did not.
	const from = known ? insts.map((one) => known.slot(one) ?? -1) : [];
	const first = from.findIndex((was) => was >= 0);
	if (!known || first === -1) {
		for (slot = 0; slot < insts.length; slot++) {
			inst = insts[slot];
			at = 0;
			inst.props.forEach(take);
		}
	} else {
		const kept = from.reduce((n, was) => (was >= 0 ? n + 1 : n), 0);
		for (const [name, { type, values: had }] of known.columns) {
			const values = new Array(insts.length);
			for (let s = 0; s < insts.length; s++) if (from[s] >= 0) values[s] = had[from[s]];
			const column = { name, type, values, held: kept };
			columns.push(column);
			byName.set(name, column);
		}
		// What is not kept, which is a reference: asked of each instance known.
		for (const [name, prop] of insts[first].props) {
			if (byName.has(name)) continue;
			const column: Column = { name, type: prop.type, values: new Array(insts.length), held: 0 };
			columns.push(column);
			byName.set(name, column);
			for (slot = 0; slot < insts.length; slot++) {
				if (from[slot] < 0) continue;
				inst = insts[slot];
				const own = inst.props.get(name);
				if (!own) continue;
				if (own.type !== column.type) differs(name, own.type);
				column.values[slot] = own.value;
				column.held++;
			}
		}
		for (slot = 0; slot < insts.length; slot++) {
			if (from[slot] >= 0) continue;
			inst = insts[slot];
			at = 0;
			inst.props.forEach(take);
		}
	}
	return columns.sort(({ name: a }, { name: b }) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * One class's chunks: its INST, listing `members` by the referents `ref`
 * gives them, and a PROP for each property any of them holds, a blank where
 * one does not. Also what an instance change rewrites a class with: that
 * gives `known`, and takes `columns`, each as it was written, to give next time.
 */
export function classChunks(
	id: number,
	className: string,
	members: readonly RbxInstance[],
	ref: Map<RbxInstance, number>,
	shared: SharedStrings,
	known?: KnownColumns,
): { inst: Uint8Array; props: Uint8Array[]; columns: Column[] } {
	const service = members.some((inst) => inst.service);
	const w = new Bytes();
	w.u32(id);
	w.string(className);
	w.u8(service ? 1 : 0);
	w.u32(members.length);
	w.referents(members.map((inst) => ref.get(inst)!));
	if (service) for (const _ of members) w.u8(1);
	const props: Uint8Array[] = [];
	const columns = columnsOf(members, known);
	for (const { name, type, values, held } of columns) {
		const typeByte = TYPE_BYTE[type];
		if (typeByte === undefined) refused(`${className}.${name}`, type);
		const p = new Bytes();
		p.u32(id);
		p.string(name);
		p.u8(typeByte);
		// Where a member has no value, what Studio starts the class with, as a file
		// without one means that: a part with an empty CollisionGroup is an error in
		// Studio, and one that is not said to collide does. Else a blank.
		if (held < members.length || values.includes(null) || values.includes(undefined)) {
			const own = defaultsOf(className).get(name);
			const start = own?.type === type ? own.value : undefined;
			for (let slot = 0; slot < values.length; slot++) values[slot] ??= start ?? blank(type);
		}
		binaryValues(p, `${className}.${name}`, type, values, ref, shared);
		props.push(sealChunk("PROP", p.done()));
	}
	return { inst: sealChunk("INST", w.done()), props, columns };
}

/** The document as a binary place, every chunk LZ4-compressed as Rojo writes them. */
export function writeBinaryPlace(doc: RbxDocument): Uint8Array {
	const { list, ref } = order(doc);
	const classes = byClass(list);
	const chunks: Uint8Array[] = [];

	const header = new Bytes();
	header.bytes(utf8.encode("<roblox!"));
	header.bytes([0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a]);
	header.u8(0);
	header.u8(0);
	header.u32(classes.length);
	header.u32(list.length);
	header.u32(0);
	header.u32(0);
	chunks.push(header.done());

	const meta = new Bytes();
	meta.u32(1);
	meta.string("ExplicitAutoJoints");
	meta.string("true");
	chunks.push(sealChunk("META", meta.done()));

	const shared = new SharedStrings();
	const insts: Uint8Array[] = [];
	const props: Uint8Array[] = [];
	classes.forEach(([className, members], id) => {
		const chunks = classChunks(id, className, members, ref, shared);
		insts.push(chunks.inst);
		props.push(...chunks.props);
	});
	// The table goes before the instances, as Studio writes it, once every
	// property that points into it has been met.
	if (shared.values.length) {
		const t = new Bytes();
		t.u32(0);
		t.u32(shared.values.length);
		for (const v of shared.values) {
			t.bytes(v.hash);
			t.string(v.bytes);
		}
		chunks.push(sealChunk("SSTR", t.done()));
	}
	chunks.push(...insts, ...props);

	const prnt = new Bytes();
	prnt.u8(0);
	prnt.u32(list.length);
	prnt.referents(list.map((inst) => ref.get(inst)!));
	prnt.referents(list.map((inst) => (inst.parent ? (ref.get(inst.parent) ?? -1) : -1)));
	chunks.push(sealChunk("PRNT", prnt.done()));

	// END is stored, not compressed, as Studio and Rojo both write it.
	const end = new Uint8Array(16 + 9);
	end.set(utf8.encode("END\0"), 0);
	putU32(end, 8, 9);
	end.set(utf8.encode("</roblox>"), 16);
	chunks.push(end);

	const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

/** Shared strings Studio's XML writes as a `NetAssetRef`: a union's mesh. */
const NET_ASSET_REFS = new Set(["SolidMeshHolder"]);

/** Kept in a `BinaryString` element whatever they hold, as Studio writes them. */
const BINARY_STRINGS = new Set([
	"AttributesSerialize",
	"Tags",
	"SmoothGrid",
	"PhysicsGrid",
	"MaterialColors",
	"CollisionGroupData",
	// A Path2D's points.
	"PropertiesSerialize",
]);

const escapeXml = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The shortest text that reads back as the same 32-bit float. */
export function float32Text(v: number): string {
	if (Number.isNaN(v)) return "NAN";
	if (!Number.isFinite(v)) return v > 0 ? "INF" : "-INF";
	const f = Math.fround(v);
	for (let digits = 1; digits <= 9; digits++) {
		const s = Number(f.toPrecision(digits));
		if (Math.fround(s) === f) return String(s);
	}
	return String(f);
}

function float64(v: number): string {
	if (Number.isNaN(v)) return "NAN";
	if (!Number.isFinite(v)) return v > 0 ? "INF" : "-INF";
	return String(v);
}

const fields = (names: readonly string[], values: readonly number[], f = float32Text) =>
	names.map((n, i) => `<${n}>${f(values[i])}</${n}>`).join("");

function base64(bytes: Uint8Array): string {
	let s = "";
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s);
}

/** Bytes worth writing as text: UTF-8 with no control characters but tabs and newlines. */
function asText(bytes: Uint8Array): string | undefined {
	let s: string;
	try {
		s = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return undefined;
	}
	// eslint-disable-next-line no-control-regex
	return /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) ? undefined : s;
}

const R = ["R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"];

function cframeXml(v: CFrameValue): string {
	return fields(["X", "Y", "Z"], v.position) + fields(R, v.rotation);
}

export function xmlProperty(
	className: string,
	name: string,
	prop: Prop,
	referent: (inst: RbxInstance) => string | undefined,
	shared: SharedStrings,
): string {
	const n = escapeXml(name);
	const v = prop.value;
	const tuple = v as number[];
	const el = (tag: string, body: string) => `<${tag} name="${n}">${body}</${tag}>`;
	switch (prop.type) {
		case "String": {
			const text = asText(v as Uint8Array);
			// A script's Source, which a binary place keeps as a String and
			// Studio's XML as a ProtectedString.
			if (name === "Source" && text !== undefined) return el("ProtectedString", cdata(text));
			// An asset link is a Content element in XML; Studio leaves one
			// written as a string empty.
			if (text !== undefined && findProperty(className, name)?.type === "ContentId")
				return el("Content", text ? `<url>${escapeXml(text)}</url>` : "<null></null>");
			return text === undefined || BINARY_STRINGS.has(name)
				? el("BinaryString", base64(v as Uint8Array))
				: el("string", escapeXml(text));
		}
		case "ProtectedString":
			return el("ProtectedString", cdata(new TextDecoder().decode(v as Uint8Array)));
		case "Bool":
			return el("bool", v ? "true" : "false");
		case "Int32":
			return el("int", String(v));
		case "Int64":
			return el("int64", String(v));
		case "Float32":
			return el("float", float32Text(v as number));
		case "Float64":
			return el("double", float64(v as number));
		case "Enum":
			return el("token", String(v));
		case "BrickColor":
			return el("BrickColor", String(v));
		case "Ref": {
			const target = v ? referent(v as RbxInstance) : undefined;
			return el("Ref", target ?? "null");
		}
		case "UniqueId":
			return el("UniqueId", String(v));
		case "SharedString":
			// A union's mesh, which Studio's XML keeps in its own element.
			return el(
				NET_ASSET_REFS.has(name) ? "NetAssetRef" : "SharedString",
				shared.key(v as Uint8Array),
			);
		case "NumberSequence":
		case "ColorSequence":
			return el(prop.type, `${(v as number[][]).flat().map(float32Text).join(" ")} `);
		case "PhysicalProperties": {
			const p = v as PhysicalValue;
			if (!(p.flag & 1)) return el("PhysicalProperties", "<CustomPhysics>false</CustomPhysics>");
			const names = [
				"Density",
				"Friction",
				"Elasticity",
				"FrictionWeight",
				"ElasticityWeight",
				"AcousticAbsorption",
			];
			return el(
				"PhysicalProperties",
				`<CustomPhysics>true</CustomPhysics>${fields(names.slice(0, p.values.length), p.values)}`,
			);
		}
		case "Font": {
			const f = v as FontValue;
			return el(
				"Font",
				`<Family><url>${escapeXml(f.family)}</url></Family><Weight>${f.weight}</Weight>` +
					`<Style>${f.style === 1 ? "Italic" : "Normal"}</Style>` +
					(f.cachedFaceId
						? `<CachedFaceId><url>${escapeXml(f.cachedFaceId)}</url></CachedFaceId>`
						: ""),
			);
		}
		case "SecurityCapabilities":
			return el("SecurityCapabilities", String(v));
		case "AssetContentMap": {
			const m = v as AssetContentMapValue;
			// XML has no form for a bundle: a map only in one is left out, as
			// rbx-dom's docs/xml.md requires, never written as an empty one.
			if (!m.entries)
				return `<!-- ${n}: AssetContentMap in uploaded bundle ${escapeXml((m.bundle ?? "").replace(/-/g, ""))}, which XML cannot hold -->`;
			// Keys are unique in XML; Roblox keeps the first of a repeated one.
			const seen = new Set<string>();
			const entries = m.entries
				.filter(([key]) => !seen.has(key) && (seen.add(key), true))
				.map(([key, data]) => ({ key, data: base64(data) }));
			return el("AssetContentMap", escapeXml(JSON.stringify(entries)));
		}
		case "Content": {
			const c = v as ContentValue;
			return el(
				"Content",
				c.source === 1 ? `<uri>${escapeXml(c.uri ?? "")}</uri>` : "<null></null>",
			);
		}
		case "Vector2":
			return el("Vector2", fields(["X", "Y"], tuple));
		case "Vector3":
			return el("Vector3", fields(["X", "Y", "Z"], tuple));
		case "Vector3int16":
			return el("Vector3int16", fields(["X", "Y", "Z"], tuple, String));
		case "Ray":
			return el(
				"Ray",
				`<origin>${fields(["X", "Y", "Z"], tuple.slice(0, 3))}</origin>` +
					`<direction>${fields(["X", "Y", "Z"], tuple.slice(3))}</direction>`,
			);
		case "Faces":
			return el("Faces", `<faces>${v}</faces>`);
		case "Axes":
			return el("Axes", `<axes>${v}</axes>`);
		case "Color3":
			return el("Color3", fields(["R", "G", "B"], tuple));
		case "Color3uint8": {
			const [r, g, b] = tuple;
			return el("Color3uint8", String(((255 << 24) | (r << 16) | (g << 8) | b) >>> 0));
		}
		case "CFrame":
			return el("CoordinateFrame", cframeXml(v as CFrameValue));
		case "OptionalCFrame":
			return el(
				"OptionalCoordinateFrame",
				v ? `<CFrame>${cframeXml(v as CFrameValue)}</CFrame>` : "",
			);
		case "UDim":
			return el("UDim", `<S>${float32Text(tuple[0])}</S><O>${tuple[1]}</O>`);
		case "UDim2": {
			const [xs, xo, ys, yo] = tuple;
			return el(
				"UDim2",
				`<XS>${float32Text(xs)}</XS><XO>${xo}</XO><YS>${float32Text(ys)}</YS><YO>${yo}</YO>`,
			);
		}
		case "NumberRange":
			return el("NumberRange", `${float32Text(tuple[0])} ${float32Text(tuple[1])} `);
		case "Rect":
			return el(
				"Rect2D",
				`<min>${fields(["X", "Y"], tuple)}</min><max>${fields(["X", "Y"], tuple.slice(2))}</max>`,
			);
	}
	refused(name, prop.type);
}

/**
 * A referent for each instance, unique in the file. Studio reads any string
 * here; these follow its `RBX` and 32 hex digits so the file looks like one it
 * wrote, and are numbered so the same place is written the same way each time.
 */
function referentOf(n: number): string {
	return `RBX${(n + 1).toString(16).toUpperCase().padStart(32, "0")}`;
}

/** The document as `.rbxlx` text: Studio's legacy format, and readable in a diff. */
export function writeXmlPlace(doc: RbxDocument): string {
	const { ref } = order(doc);
	const shared = new SharedStrings();
	const referent = (inst: RbxInstance) => {
		const n = ref.get(inst);
		return n === undefined ? undefined : referentOf(n);
	};
	const item = (inst: RbxInstance, depth: number): string => {
		const pad = "\t".repeat(depth);
		const props = [...inst.props]
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(
				([name, prop]) => `${pad}\t\t${xmlProperty(inst.className, name, prop, referent, shared)}`,
			);
		return [
			`${pad}<Item class="${escapeXml(inst.className)}" referent="${referent(inst)}">`,
			`${pad}\t<Properties>`,
			...props,
			`${pad}\t</Properties>`,
			...inst.children.map((child) => item(child, depth + 1)),
			`${pad}</Item>`,
		].join("\n");
	};
	const items = doc.roots.map((root) => item(root, 1)).join("\n");
	const table = shared.values.length
		? `\t<SharedStrings>\n${shared.values
				.map((v) => `\t\t<SharedString md5="${v.key}">${base64(v.bytes)}</SharedString>`)
				.join("\n")}\n\t</SharedStrings>\n`
		: "";
	return (
		'<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" ' +
		'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
		'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">\n' +
		'\t<Meta name="ExplicitAutoJoints">true</Meta>\n' +
		"\t<External>null</External>\n" +
		"\t<External>nil</External>\n" +
		`${items}\n` +
		table +
		"</roblox>\n"
	);
}

/** The two formats a place can be saved in. */
export type PlaceFormat = "rbxl" | "rbxlx";

/** A place's format, by its file name. */
export function placeFormatOf(file: string): PlaceFormat {
	return /\.rbxlx$/i.test(file) ? "rbxlx" : "rbxl";
}

/** A place in the other format, and the kinds of property it could not carry over. */
export interface ConvertedPlace {
	bytes: Uint8Array;
	/**
	 * Property types the reader does not decode, with how many properties of
	 * each the place held: left out of the converted file, for Studio to give
	 * their defaults. Empty when nothing was lost.
	 */
	leftOut: [string, number][];
}

/** The kinds of property a conversion of these bytes would leave out. */
export function leftOutOf(
	bytes: Uint8Array,
	doc: Pick<RbxDocument, "undecoded"> = readRbx(bytes),
): [string, number][] {
	return [...doc.undecoded].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * The place saved as `to`. Read and written again from nothing, so everything
 * the reader decodes goes across and nothing else does; bytes already in that
 * format are handed back as they are.
 */
export function convertPlace(bytes: Uint8Array, to: PlaceFormat): ConvertedPlace {
	const doc = readRbx(bytes);
	if ((doc.format === "binary") === (to === "rbxl")) return { bytes, leftOut: [] };
	const leftOut = new Map(doc.undecoded);
	// XML cannot hold an AssetContentMap that is only in an uploaded bundle.
	if (to === "rbxlx") {
		let bundled = 0;
		for (const inst of doc.instances)
			for (const prop of inst.props.values())
				if (prop.type === "AssetContentMap" && !(prop.value as AssetContentMapValue).entries)
					bundled++;
		if (bundled > 0) leftOut.set("AssetContentMap in an uploaded bundle", bundled);
	}
	return {
		bytes: to === "rbxl" ? writeBinaryPlace(doc) : utf8.encode(writeXmlPlace(doc)),
		leftOut: [...leftOut].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
	};
}
