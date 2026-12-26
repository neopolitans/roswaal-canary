/**
 * Checking an instance change where the place changed, and keeping the
 * document it was made on as the reading of the place written.
 *
 * `instances.ts` once read every place it wrote back whole, and compared the
 * whole of it: on a place of twenty thousand instances that was most of what
 * adding one part cost. This judges the written file where it differs from
 * the one before, as `edit.ts` does for a property:
 *
 * - the header, and the chunks from first to `END`, framed as the reader
 *   frames them, with nothing after;
 * - a chunk that is byte for byte one the place had before holds what it
 *   held, which the document has, where its class's instances are the same;
 * - every other chunk is opened and read with the reader's own functions
 *   (`readInst`, `readValues`), and held to the document, value by value.
 *
 * A class of thousands of parts is rewritten whole to gain or lose one, so
 * reading every value of it back is still most of a whole read. Where a
 * column keeps each instance's bytes apart from every other's (a number, a
 * vector, a string: `SEPARATE`), an instance that was there before is held to
 * the bytes the place had for it before, and only the new instances' values
 * are read. Any column that cannot be judged that way is read whole, in the
 * file written and in the file before.
 *
 * So what was written for an instance the place already had is held to the
 * file before, not only to the document: its values, what it points at, its
 * parent, and whether its class is a service. A class is written again from
 * the document, and a document that had come to differ from its file would
 * otherwise have that difference written into the place, where nothing
 * after could tell. Here it is found, and nothing is said.
 *
 * This never refuses a place. Where it cannot say the file is the document
 * -- for whatever reason -- it says nothing, and `instances.ts` makes the
 * change again from a new reading of the place, as it always did, and reads
 * what that wrote back whole, which refuses what is wrong.
 */

import {
	type BinaryLayout,
	type ChunkEntry,
	type ClassChunk,
	columnKey,
	Reader,
	readInst,
	readValues,
	setLayout,
	slotIn,
} from "./binary.js";
import { type Chunk, chunkData, FIRST_CHUNK, readChunks, u32 } from "./chunks.js";
import { exactly, sameAsWritten, sameBytes } from "./compare.js";
import { type Prop, type RbxDocument, type RbxInstance, text } from "./dom.js";

/**
 * How a column of one type keeps each instance's bytes apart from every other
 * instance's, for the types that do:
 *
 * - `planes`: so many bytes an instance, the first byte of each instance,
 *   then the second -- a transposed array, or several one after another;
 * - `records`: so many bytes an instance, each instance's together;
 * - `each`: each instance's bytes together and of a length of their own,
 *   which the bytes themselves say: where the one starting at `at` ends;
 * - both, for a CFrame: each instance's rotation, then every position.
 *
 * A reference is not here: each is stored as its difference from the one
 * before. Nor is anything kept in tables beside the instances' own bytes.
 *
 * `placeinstancecheck.test.ts` holds every one of these to `readValues`.
 */
interface Shape {
	planes?: number;
	records?: number;
	each?: (data: Uint8Array, at: number) => number;
}

/** Where a string starting at `at` ends: its length, then its bytes. */
const string = (data: Uint8Array, at: number) =>
	at + 4 <= data.length ? at + 4 + u32(data, at) : -1;
/** Where a list of keypoints of `size` bytes ends: how many, then each. */
const keypoints = (size: number) => (data: Uint8Array, at: number) =>
	at + 4 <= data.length ? at + 4 + size * u32(data, at) : -1;

/** Each type's `Shape`, by the byte naming the type. */
export const SEPARATE: Readonly<Record<number, Shape>> = {
	1: { each: string }, // String
	2: { planes: 1 }, // Bool
	3: { planes: 4 }, // Int32
	4: { planes: 4 }, // Float32
	5: { records: 8 }, // Float64
	6: { planes: 8 }, // UDim
	7: { planes: 16 }, // UDim2
	8: { records: 24 }, // Ray
	9: { planes: 1 }, // Faces
	10: { planes: 1 }, // Axes
	11: { planes: 4 }, // BrickColor
	12: { planes: 12 }, // Color3
	13: { planes: 8 }, // Vector2
	14: { planes: 12 }, // Vector3
	// CFrame: a byte naming a square turn, or 0 and the nine floats of any other; then the positions.
	16: {
		each: (data, at) => (at < data.length ? at + 1 + (data[at] === 0 ? 36 : 0) : -1),
		planes: 12,
	},
	18: { planes: 4 }, // Enum
	20: { records: 6 }, // Vector3int16
	21: { each: keypoints(12) }, // NumberSequence
	22: { each: keypoints(20) }, // ColorSequence
	23: { records: 8 }, // NumberRange
	24: { planes: 16 }, // Rect
	// PhysicalProperties: a flag, and where it says they are custom, five floats or six.
	25: {
		each: (data, at) =>
			at < data.length ? at + 1 + (data[at] & 1 ? (data[at] & 2 ? 24 : 20) : 0) : -1,
	},
	26: { planes: 3 }, // Color3uint8
	27: { planes: 8 }, // Int64
	28: { planes: 4 }, // SharedString: its place in the table
	29: { each: string }, // ProtectedString
	31: { planes: 16 }, // UniqueId
	// Font: the family, the weight and style, the cached face.
	32: {
		each: (data, at) => {
			const family = string(data, at);
			return family < 0 ? -1 : string(data, family + 3);
		},
	},
	33: { planes: 8 }, // SecurityCapabilities
};

const REF = 19;
const SHARED = 28;

/** Instances of a column that stand together in the file before and in the one written. */
export interface Run {
	/** The first one's slot in the file written, and in the file before. */
	to: number;
	from: number;
	count: number;
}

/** Whether `count` bytes of `a` from `at` are those of `b` from `bt`. */
function sameRun(a: Uint8Array, at: number, b: Uint8Array, bt: number, count: number): boolean {
	if (at < 0 || bt < 0 || at + count > a.length || bt + count > b.length) return false;
	for (let i = 0; i < count; i++) if (a[at + i] !== b[bt + i]) return false;
	return true;
}

/** Where a PROP chunk's values start: past its class, name and type. Undefined for one too short to say. */
function valuesAt(data: Uint8Array): number | undefined {
	if (data.length < 9) return undefined;
	const at = 8 + u32(data, 4) + 1;
	return at <= data.length ? at : undefined;
}

/**
 * Where a column of `count` instances keeps each one's bytes, from `at` to
 * the end of `data`: where each record starts, and one past the last, for a
 * shape with records; and where the planes start. Undefined for a column
 * that is not so many instances of that shape, exactly.
 */
function laidOut(
	shape: Shape,
	data: Uint8Array,
	at: number,
	count: number,
): { starts?: Int32Array; planes: number } | undefined {
	let starts: Int32Array | undefined;
	let planes = at;
	const { each, records } = shape;
	if (each || records !== undefined) {
		starts = new Int32Array(count + 1);
		let p = at;
		for (let i = 0; i < count; i++) {
			starts[i] = p;
			const next = each ? each(data, p) : p + (records as number);
			if (next < p || next > data.length) return undefined;
			p = next;
		}
		starts[count] = p;
		planes = p;
	}
	if (planes + count * (shape.planes ?? 0) !== data.length) return undefined;
	return { starts, planes };
}

/**
 * Judges a column written for `count` instances by the bytes of the column
 * before, of `countBefore`: whether each instance of `runs` has the bytes it
 * had, in a column that is nothing but its instances' bytes. Answers the
 * bytes of the instances at `added`, as the values of a column of their own
 * for `readValues`; undefined when it cannot say, and the column is to be read.
 */
export function separateColumn(
	type: number,
	before: Uint8Array,
	countBefore: number,
	now: Uint8Array,
	count: number,
	runs: readonly Run[],
	added: readonly number[],
): Uint8Array | undefined {
	const shape = SEPARATE[type];
	const [beforeAt, nowAt] = [valuesAt(before), valuesAt(now)];
	if (!shape || beforeAt === undefined || nowAt === undefined) return undefined;
	const was = laidOut(shape, before, beforeAt, countBefore);
	const is = laidOut(shape, now, nowAt, count);
	if (!was || !is) return undefined;
	const wide = shape.planes ?? 0;
	// Each instance's records, then its place in each plane.
	let length = wide * added.length;
	if (was.starts && is.starts) {
		const [p, q] = [was.starts, is.starts];
		for (const run of runs) {
			const bytes = p[run.from + run.count] - p[run.from];
			if (q[run.to + run.count] - q[run.to] !== bytes) return undefined;
			if (!sameRun(before, p[run.from], now, q[run.to], bytes)) return undefined;
		}
		for (const slot of added) length += q[slot + 1] - q[slot];
	}
	for (let plane = 0; plane < wide; plane++) {
		const [p, q] = [was.planes + plane * countBefore, is.planes + plane * count];
		for (const run of runs)
			if (!sameRun(before, p + run.from, now, q + run.to, run.count)) return undefined;
	}
	const mine = new Uint8Array(length);
	let o = 0;
	if (is.starts)
		for (const slot of added) {
			mine.set(now.subarray(is.starts[slot], is.starts[slot + 1]), o);
			o += is.starts[slot + 1] - is.starts[slot];
		}
	for (let plane = 0; plane < wide; plane++)
		for (const slot of added) mine[o++] = now[is.planes + plane * count + slot];
	return mine;
}

/** A class as the written file has it. */
interface WrittenClass {
	id: number;
	cls: ClassChunk;
	/** The class as the file before had it, where it had it. */
	before?: { id: number; cls: ClassChunk };
	/** Whether its instances are the ones it had before, in their order. */
	sameMembers: boolean;
	/** Where each of its instances stood in the class before, and the slots of those that are new. */
	runs: Run[];
	added: number[];
	/** Each new instance's place among `added`, by its slot. */
	addedAt: Map<number, number>;
	/** Where each instance stood in the class before, by its slot now; -1 for a new one. */
	from: Int32Array;
	/** The first of its instances that is not new. */
	had: RbxInstance | undefined;
	/** Its columns in the file's order, and whether the document holds each. */
	columns: { stored: string; type: number; held: boolean }[];
	seen: Set<string>;
	/** Each new instance's values as the file reads, by column. */
	values: Map<string, unknown[]>;
}

/**
 * An instance change checked where the place changed: what the document it
 * was made on needs, to be the reading of the place written. See `applyChange`.
 */
export interface CheckedChange {
	doc: RbxDocument;
	/** Every instance, in the order the written file lists them. */
	instances: RbxInstance[];
	roots: RbxInstance[];
	/** Each instance's children by its referent, in the order the written file's parent table gives; none where it has none. */
	children: (RbxInstance[] | undefined)[];
	/** The properties of each instance the file lists them differently for: new, or of a class written in a new order. */
	props: Map<RbxInstance, Map<string, Prop>>;
	/** The name the file gives each new instance. */
	names: Map<RbxInstance, string>;
	/** The written file's layout. */
	to: BinaryLayout;
}

/** What a change did beside adding instances and taking them out: see `checkChange`. */
export interface Changed {
	moved?: ReadonlySet<RbxInstance>;
	instead?: ReadonlyMap<RbxInstance, RbxInstance>;
	edited?: ReadonlyMap<RbxInstance, ReadonlySet<string>>;
}

/** `cls` for one column, those of its instances with a value set in it read as the new ones are. */
function withSet(cls: WrittenClass, set: readonly number[]): Pick<WrittenClass, "runs" | "added"> {
	if (set.length === 0) return cls;
	const apart = new Set(set);
	const runs: Run[] = [];
	for (const run of cls.runs) {
		let from = 0;
		for (let i = 0; i <= run.count; i++) {
			if (i < run.count && !apart.has(run.to + i)) continue;
			if (i > from) runs.push({ to: run.to + from, from: run.from + from, count: i - from });
			from = i + 1;
		}
	}
	return { runs, added: [...cls.added, ...set] };
}

/** A column's properties in the order the reader gives an instance them: references last. */
function orderOf(columns: WrittenClass["columns"]): string[] {
	const held = columns.filter((c) => c.held);
	return [...held.filter((c) => c.type !== REF), ...held.filter((c) => c.type === REF)].map(
		(c) => c.stored,
	);
}

/**
 * Whether `out` is a binary place that reads as `doc`: the document
 * `layout` was the layout of, the reading of `before`, with an instance
 * change made to it since -- instances added, taken out and given other
 * referents, references to what was taken cleared or to what was added set,
 * those to each of `instead` taken now to what it gave way to, each of `moved`
 * put under another parent, the properties `edited` set, and nothing else. Answers what
 * `applyChange` needs; undefined where it cannot say so, for any reason at all.
 */
export function checkChange(
	before: Uint8Array,
	out: Uint8Array,
	doc: RbxDocument,
	layout: BinaryLayout,
	how: Changed = {},
): CheckedChange | undefined {
	try {
		return judged(before, out, doc, layout, how);
	} catch {
		// A chunk that cannot be read, or a value that is not what its type holds.
		return undefined;
	}
}

function judged(
	before: Uint8Array,
	out: Uint8Array,
	doc: RbxDocument,
	layout: BinaryLayout,
	{ moved = new Set(), instead = new Map(), edited = new Map() }: Changed,
): CheckedChange | undefined {
	if (doc.format !== "binary" || !sameBytes(layout.source, before)) return undefined;
	const was = readChunks(before);
	const now = readChunks(out);
	if (was.length !== layout.chunks.length) return undefined;
	for (let i = 0; i < was.length; i++)
		if (
			was[i].name !== layout.chunks[i].name ||
			was[i].whole.byteOffset - before.byteOffset !== layout.at[i] ||
			was[i].whole.length !== layout.sizes[i]
		)
			return undefined;
	const end = now[now.length - 1].whole;
	if (end.byteOffset - out.byteOffset + end.length !== out.length) return undefined;

	// What the document says the file holds: each class's instances in their
	// order, and each instance by a referent of its own from nought up.
	const total = doc.instances.length;
	const members = new Map<string, RbxInstance[]>();
	const byRef = new Map<number, RbxInstance>();
	for (const inst of doc.instances) {
		const ref = inst.ref;
		if (typeof ref !== "number" || !Number.isInteger(ref) || ref < 0 || ref >= total)
			return undefined;
		if (byRef.has(ref)) return undefined;
		byRef.set(ref, inst);
		const list = members.get(inst.className);
		if (list) list.push(inst);
		else members.set(inst.className, [inst]);
	}

	/** Whether the document still has `inst`, which the file before had. */
	const stays = (inst: RbxInstance) => byRef.get(inst.ref as number) === inst;
	/** Whether the file before had `inst`. */
	const hadBefore = (inst: RbxInstance) => {
		const id = layout.ids.get(inst.className);
		const cls = id === undefined ? undefined : layout.classes.get(id);
		return cls !== undefined && slotIn(cls, inst) !== undefined;
	};

	// The header: as it was, but for how many classes and instances it counts.
	if (
		!sameBytes(before.subarray(0, 16), out.subarray(0, 16)) ||
		!sameBytes(before.subarray(24, FIRST_CHUNK), out.subarray(24, FIRST_CHUNK)) ||
		u32(out, 16) !== members.size ||
		u32(out, 20) !== total
	)
		return undefined;

	// The chunks the place had, to find one again by its bytes. No two are
	// the same: each names its class, and a class has each column once.
	const bySize = new Map<number, number[]>();
	was.forEach((chunk, i) => {
		const same = bySize.get(chunk.whole.length);
		if (same) same.push(i);
		else bySize.set(chunk.whole.length, [i]);
	});
	const found = new Set<number>();
	const asBefore = (chunk: Chunk): number | undefined => {
		for (const i of bySize.get(chunk.whole.length) ?? [])
			if (!found.has(i) && sameBytes(was[i].whole, chunk.whole)) return i;
		return undefined;
	};

	const classes = new Map<number, WrittenClass>();
	const named = new Set<string>();
	const entries: ChunkEntry[] = [];
	const insts = new Map<number, number>();
	const columns = new Map<string, number>();
	let table: Uint8Array[] | undefined;
	let tableAt = -1;
	/** The written file's shared strings, read as the reader reads them. */
	const shared = (): Uint8Array[] => {
		if (table) return table;
		if (tableAt === -1) return [];
		table = [];
		const r = new Reader(chunkData(now[tableAt]));
		r.u32();
		for (let i = r.u32(); i > 0; i--) {
			r.bytes(16);
			table.push(r.string());
		}
		return table;
	};
	let undecoded = 0;
	let parented: { roots: RbxInstance[]; children: RbxInstance[][] } | undefined;

	/** The properties set of each class, to ask no other column of its instances. */
	const sets = new Map<string, Set<string>>();
	for (const [{ className }, props] of edited)
		for (const prop of props) sets.set(className, (sets.get(className) ?? new Set()).add(prop));
	/** Where in `cls` those with a value set in the column `prop` are. */
	const editedIn = (cls: WrittenClass, prop: string): number[] =>
		sets.get(cls.cls.name)?.has(prop)
			? cls.cls.instances.flatMap((inst, slot) => (edited.get(inst)?.has(prop) ? [slot] : []))
			: [];

	for (let at = 0; at < now.length; at++) {
		const chunk = now[at];
		const same = asBefore(chunk);
		const entry = same === undefined ? undefined : layout.chunks[same];

		if (chunk.name === "INST") {
			let id: number;
			let cls: ClassChunk;
			let service: boolean | undefined;
			const kept = entry?.name === "INST" ? layout.classes.get(entry.classId as number) : undefined;
			const were = kept && members.get(kept.name);
			if (
				kept &&
				were?.length === kept.instances.length &&
				// As many new ones as were taken out have their referents, in a chunk that is byte for byte the one it was.
				were.every(
					(inst, slot) =>
						inst === kept.instances[slot] && layout.byRef.get(inst.ref as number) === inst,
				)
			) {
				// The chunk it was: the class's number, and its instances' referents, are as they were.
				id = entry?.classId as number;
				cls = kept;
				found.add(same as number);
			} else {
				const read = readInst(new Reader(chunkData(chunk)));
				id = read.id;
				const list = members.get(read.className);
				if (!list || list.length !== read.refs.length) return undefined;
				for (let slot = 0; slot < list.length; slot++)
					if (list[slot].ref !== read.refs[slot] || list[slot].service !== read.isService)
						return undefined;
				cls = { name: read.className, instances: list };
				service = read.isService;
			}
			if (classes.has(id) || named.has(cls.name) || id >= members.size) return undefined;
			named.add(cls.name);
			const oldId = layout.ids.get(cls.name);
			const old = oldId === undefined ? undefined : layout.classes.get(oldId);
			if (service !== undefined && old && oldId !== undefined) {
				// Written again: a service, or not, as the file before had the class.
				const oldAt = layout.insts.get(oldId);
				const had = oldAt === undefined ? undefined : readInst(new Reader(chunkData(was[oldAt])));
				if (had?.id !== oldId || had.className !== cls.name || had.isService !== service)
					return undefined;
			}
			const list = cls.instances;
			const sameMembers =
				old !== undefined &&
				(list === old.instances ||
					(list.length === old.instances.length &&
						list.every((inst, slot) => inst === old.instances[slot])));
			// Where each instance stood in the class before; a new one stood nowhere.
			const runs: Run[] = [];
			const added: number[] = [];
			const fromOf = new Int32Array(list.length);
			if (sameMembers) {
				runs.push({ to: 0, from: 0, count: list.length });
				for (let slot = 0; slot < list.length; slot++) fromOf[slot] = slot;
			} else {
				let run: Run | undefined;
				list.forEach((inst, slot) => {
					const from = old ? slotIn(old, inst) : undefined;
					fromOf[slot] = from ?? -1;
					if (from === undefined) {
						added.push(slot);
						run = undefined;
					} else if (run && run.from + run.count === from) run.count++;
					else {
						run = { to: slot, from, count: 1 };
						runs.push(run);
					}
				});
			}
			classes.set(id, {
				id,
				cls,
				...(old && oldId !== undefined ? { before: { id: oldId, cls: old } } : {}),
				sameMembers,
				runs,
				added,
				addedAt: new Map(added.map((slot, i) => [slot, i])),
				from: fromOf,
				had: runs.length ? list[runs[0].to] : undefined,
				columns: [],
				seen: new Set(),
				values: new Map(),
			});
			insts.set(id, at);
			entries.push({ name: "INST", classId: id });
			continue;
		}

		if (chunk.name === "PROP") {
			// A column as it was, of a class whose instances are as they were:
			// it holds what it held. Never a reference, whose instances may have
			// other referents now, or be gone.
			if (entry?.name === "PROP" && entry.classId !== undefined && entry.prop !== undefined) {
				const cls = classes.get(entry.classId);
				if (
					cls?.sameMembers &&
					cls.before?.id === entry.classId &&
					entry.type !== REF &&
					!cls.seen.has(entry.prop) &&
					!editedIn(cls, entry.prop).length
				) {
					const held = cls.cls.instances[0]?.props.has(entry.prop) ?? false;
					if (!held) undecoded++;
					cls.seen.add(entry.prop);
					cls.columns.push({ stored: entry.prop, type: entry.type as number, held });
					columns.set(columnKey(cls.id, entry.prop), at);
					entries.push(entry);
					found.add(same as number);
					continue;
				}
			}
			const data = chunkData(chunk);
			const r = new Reader(data);
			const id = r.u32();
			const stored = text(r.string());
			const type = r.u8();
			const cls = classes.get(id);
			if (!cls || cls.seen.has(stored)) return undefined;
			const list = cls.cls.instances;
			const count = list.length;
			const { runs, added } = withSet(cls, editedIn(cls, stored));

			let read: unknown[] | undefined;
			if (type !== REF && cls.before) {
				// Each instance it had before by the bytes it had, the new ones read.
				const old = layout.columns.get(columnKey(cls.before.id, stored));
				const oldEntry = old === undefined ? undefined : layout.chunks[old];
				if (old !== undefined && oldEntry?.type === type && SEPARATE[type]) {
					const oldData = chunkData(was[old]);
					const oldAt = valuesAt(oldData);
					const mine =
						oldAt !== undefined &&
						u32(oldData, 0) === cls.before.id &&
						oldData[oldAt - 1] === type &&
						sameBytes(oldData.subarray(4, oldAt - 1), data.subarray(4, r.o - 1))
							? separateColumn(
									type,
									oldData,
									cls.before.cls.instances.length,
									data,
									count,
									runs,
									added,
								)
							: undefined;
					const decoded =
						mine &&
						readValues(new Reader(mine), type, added.length, type === SHARED ? shared() : []);
					if (decoded) {
						// The type the reader gives the column is the one the document
						// has it as: for an instance it had, and below for each new one.
						const kind = decoded[0];
						if (cls.had && cls.had.props.get(stored)?.type !== kind) return undefined;
						read = decoded[1];
						for (let i = 0; i < added.length; i++) {
							const prop = list[added[i]].props.get(stored);
							// A value set is the document's already, and is to be the file's to the last bit.
							const same = i < cls.added.length ? sameAsWritten : exactly;
							if (prop?.type !== kind || !same(prop.value, read[i])) return undefined;
						}
					}
				}
			}
			if (!read) {
				// Read whole, and every instance's value held to the document's.
				const decoded = readValues(r, type, count, type === SHARED ? shared() : []);
				if (!decoded) return undefined;
				const [kind, values] = decoded;
				// And the column the file before had, read whole too: what the
				// document has for an instance it had is what that file held.
				let held: unknown[] | undefined;
				if (cls.before && cls.had) {
					const old = layout.columns.get(columnKey(cls.before.id, stored));
					if (old === undefined) return undefined;
					const o = new Reader(chunkData(was[old]));
					if (o.u32() !== cls.before.id || text(o.string()) !== stored) return undefined;
					const oldType = o.u8();
					const had = readValues(
						o,
						oldType,
						cls.before.cls.instances.length,
						oldType === SHARED ? shared() : [],
					);
					if (had?.[0] !== kind) return undefined;
					held = had[1];
				}
				read = [];
				for (let slot = 0; slot < count; slot++) {
					const prop = list[slot].props.get(stored);
					if (prop?.type !== kind) return undefined;
					const from = cls.from[slot];
					if (from >= 0 && !held) return undefined;
					if (kind === "Ref") {
						// The instance the referent names in the file written, or none.
						const target = byRef.get(values[slot] as number) ?? null;
						if (target !== (prop.value ?? null)) return undefined;
						if (from < 0) read.push(target);
						else {
							// What it pointed at before, if that is still here; what that gave
							// way to or nothing, if it was taken out; and only a new instance
							// where it pointed at nothing.
							const was = layout.byRef.get((held as number[])[from]) ?? null;
							const now = was && !stays(was) ? instead.get(was) : undefined;
							if (now) {
								if (target !== now || hadBefore(now)) return undefined;
							} else if (was && stays(was) ? target !== was : target && (was || hadBefore(target)))
								return undefined;
						}
					} else if (from < 0) {
						if (!sameAsWritten(prop.value, values[slot])) return undefined;
						read.push(values[slot]);
					} else if (
						!exactly(prop.value, values[slot]) ||
						!exactly(prop.value, (held as unknown[])[from])
					)
						return undefined;
				}
			}
			cls.seen.add(stored);
			cls.columns.push({ stored, type, held: true });
			cls.values.set(stored, read);
			columns.set(columnKey(id, stored), at);
			entries.push({ name: "PROP", classId: id, prop: stored, type });
			continue;
		}

		if (chunk.name === "PRNT") {
			if (parented) return undefined;
			const r = new Reader(chunkData(chunk));
			r.u8();
			const count = r.u32();
			if (count !== total) return undefined;
			const childRefs = r.referents(count);
			const parentRefs = r.referents(count);
			const roots: RbxInstance[] = [];
			// Each instance's children by its referent, which the document has from nought up.
			const children: RbxInstance[][] = new Array(total);
			const done = new Uint8Array(total);
			for (let i = 0; i < count; i++) {
				const child = byRef.get(childRefs[i]);
				if (!child || done[childRefs[i]]) return undefined;
				done[childRefs[i]] = 1;
				const parent = byRef.get(parentRefs[i]);
				if ((parent ?? null) !== child.parent) return undefined;
				if (!parent) {
					if (parentRefs[i] !== -1) return undefined;
					roots.push(child);
				} else (children[parentRefs[i]] ??= []).push(child);
			}
			// An instance the place had is where the file before had it, unless it was moved.
			const oldAt = layout.chunks.findIndex((entry) => entry.name === "PRNT");
			if (oldAt === -1 || layout.chunks.filter((entry) => entry.name === "PRNT").length !== 1)
				return undefined;
			const o = new Reader(chunkData(was[oldAt]));
			o.u8();
			const oldCount = o.u32();
			if (oldCount !== layout.byRef.size) return undefined;
			const oldChildren = o.referents(oldCount);
			const oldParents = o.referents(oldCount);
			let stayed = 0;
			for (let i = 0; i < oldCount; i++) {
				const child = layout.byRef.get(oldChildren[i]);
				if (!child) return undefined;
				if (!stays(child)) continue;
				stayed++;
				if (!moved.has(child) && child.parent !== (layout.byRef.get(oldParents[i]) ?? null))
					return undefined;
			}
			if (stayed + [...classes.values()].reduce((n, cls) => n + cls.added.length, 0) !== total)
				return undefined;
			// Every instance under the top of the tree, as the reader insists.
			const reaches = new Uint8Array(total);
			const chain: number[] = [];
			for (const inst of doc.instances) {
				chain.length = 0;
				let cur: RbxInstance | null = inst;
				while (cur && !reaches[cur.ref as number]) {
					// A chain longer than the place has instances comes back round.
					if (chain.length > total || byRef.get(cur.ref as number) !== cur) return undefined;
					chain.push(cur.ref as number);
					cur = cur.parent;
				}
				for (const ref of chain) reaches[ref] = 1;
			}
			parented = { roots, children };
			entries.push({ name: "PRNT" });
			continue;
		}

		// The shared strings, and anything else: as it was, or it is not judged here.
		if (same === undefined || entry?.name !== chunk.name) return undefined;
		if (chunk.name === "SSTR") {
			if (tableAt !== -1) return undefined;
			tableAt = at;
		}
		found.add(same);
		entries.push(entry);
	}

	// Nothing the place had is gone but what was written again: every other
	// chunk of the file before is in the file written, once.
	if (!parented || classes.size !== members.size) return undefined;
	const byName = new Map<string, WrittenClass>();
	for (const cls of classes.values()) byName.set(cls.cls.name, cls);
	for (let i = 0; i < was.length; i++) {
		if (found.has(i)) continue;
		const entry = layout.chunks[i];
		if (entry.name === "PRNT") continue;
		if (entry.name !== "INST" && entry.name !== "PROP") return undefined;
		const old = layout.classes.get(entry.classId as number);
		if (!old) return undefined;
		const cls = byName.get(old.name);
		// A class with no instance left has no chunks left; any other, every column it had.
		if (cls ? entry.name === "PROP" && !cls.seen.has(entry.prop as string) : members.has(old.name))
			return undefined;
	}
	// What the reader does not decode is counted a column, and every one is still there.
	let skipped = 0;
	for (const n of doc.undecoded.values()) skipped += n;
	if (undecoded !== skipped) return undefined;

	// Each class has the columns the document's instances have properties,
	// and each new instance a value in every one.
	const props = new Map<RbxInstance, Map<string, Prop>>();
	const names = new Map<RbxInstance, string>();
	const toClasses = new Map<number, ClassChunk>();
	const ids = new Map<string, number>();
	const instances: RbxInstance[] = [];
	for (const at of [...insts.values()].sort((a, b) => a - b)) {
		const cls = classes.get(entries[at].classId as number) as WrittenClass;
		const list = cls.cls.instances;
		toClasses.set(cls.id, cls.cls);
		ids.set(cls.cls.name, cls.id);
		for (const inst of list) instances.push(inst);
		const order = orderOf(cls.columns);
		const sameOrder = (inst: RbxInstance): boolean => {
			if (inst.props.size !== order.length) return false;
			let i = 0;
			for (const stored of inst.props.keys()) if (stored !== order[i++]) return false;
			return true;
		};
		// The instances it had hold the same properties in the same order, as
		// the reader gave them: the first one speaks for them all.
		const first = cls.had;
		if (first && first.props.size !== order.length) return undefined;
		const reorder = first !== undefined && !sameOrder(first);
		for (let slot = 0; slot < list.length; slot++) {
			const inst = list[slot];
			const i = cls.addedAt.get(slot);
			if (i === undefined && !reorder) continue;
			if (inst.props.size !== order.length) return undefined;
			const fresh = new Map<string, Prop>();
			for (const stored of order) {
				const had = inst.props.get(stored);
				if (!had) return undefined;
				if (i === undefined) fresh.set(stored, had);
				else {
					// A new instance's value as the file reads it.
					const values = cls.values.get(stored);
					if (!values) return undefined;
					fresh.set(stored, { type: had.type, value: values[i] });
				}
			}
			props.set(inst, fresh);
			if (i === undefined) continue;
			const name = fresh.get("Name");
			names.set(
				inst,
				name && (name.type === "String" || name.type === "ProtectedString")
					? text(name.value)
					: inst.className,
			);
		}
	}
	if (instances.length !== total) return undefined;

	const to: BinaryLayout = {
		source: out,
		classes: toClasses,
		ids,
		byRef,
		chunks: entries,
		at: now.map((chunk) => chunk.whole.byteOffset - out.byteOffset),
		sizes: now.map((chunk) => chunk.whole.length),
		insts,
		columns,
	};
	return {
		doc,
		instances,
		roots: parented.roots,
		children: parented.children,
		props,
		names,
		to,
	};
}

/**
 * Makes `change.doc` the reading of the place written: its instances in
 * the file's order, each one's children in the parent table's, and each new
 * instance's values as the file reads them, a float its 32 bits. No value is
 * changed where it stands: a new instance's properties are new ones, and an
 * instance listed in another order has a new map of the ones it had.
 */
export function applyChange(change: CheckedChange): void {
	const { doc } = change;
	doc.instances = change.instances;
	doc.roots = change.roots;
	for (const inst of doc.instances) {
		inst.children = change.children[inst.ref as number] ?? [];
		const props = change.props.get(inst);
		if (props) inst.props = props;
		const name = change.names.get(inst);
		if (name !== undefined) inst.name = name;
	}
	setLayout(doc, change.to);
}
