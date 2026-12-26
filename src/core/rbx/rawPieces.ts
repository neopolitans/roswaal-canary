/**
 * The pieces of a shape in a tree an undo or a redo puts back
 * (`rawValue.ts`), as the recipe that makes them rather than as parts: a
 * shape of 2,000 pieces was 5.5 million characters of JSON, and a touch
 * device keeps 16 million for every step there is.
 *
 * Pieces in a row are one entry, a `RawRun`: for each property of their
 * class one column. A column is the one value every piece has, or what the
 * recipe makes it, with those few that are otherwise beside it: a piece
 * recoloured by hand costs that one colour. Pieces moved or scaled as a whole
 * are not where the recipe makes them any more, and their numbers are kept as
 * the file does, 32 bits each. Every value is held to the part's own as it is
 * written, so what comes back is what was there, to the last bit.
 *
 * What the recipe made is summed up beside it, as a page may outlive the
 * host that gave it the entry: one that shapes the recipe otherwise refuses
 * it, and the place is as it was.
 */

import { fromBase64, toBase64 } from "../base64.js";
import { PIECE_STRIDE, PieceWriter } from "../flow/pieces.js";
import { type FlowShape, readRecipe } from "../flow/recipe.js";
import { writeShape } from "../flow/shape.js";
import { exactly } from "./compare.js";
import { type CFrameValue, type Prop, type PropType, type RbxInstance, text } from "./dom.js";
import { isFlowModel } from "./flowMark.js";
import { FLOW_MOST, pieceAt, readFlow } from "./instanceFlow.js";
import { decodeRaw, encodeRaw, type Raw, type RawPacker, type RawUnpacker } from "./rawValue.js";
import { float32Text } from "./serialize.js";

/** One property of every part of a class in a run. The first of these there is says what each holds. */
interface RawColumn {
	type: PropType;
	/** Those that are not what the column says: which of the class, and its value. */
	but?: [number, Raw][];
	/** What the recipe makes it. */
	made?: true;
	/** Ids that count up from this one. */
	ids?: string;
	/** Numbers of 32 bits, one part's after another's. */
	f32?: string;
	each?: Raw[];
	/** The same for all. */
	all?: Raw;
}

interface RawRun {
	/** How many parts, and their parent's place in the list. */
	run: number;
	parent: number;
	/** The shape where it was made, which piece of it each part is where not each in turn, and the sum of them. */
	shape?: Raw;
	numbers?: number[];
	sum?: number;
	/** The numbers are as an XML place writes them. */
	xml?: true;
	/** Each part's class: its place among `classes`, where there is more than one. */
	of?: string;
	classes: { className: string; props: [string, RawColumn][] }[];
}

/** Fewer than this are as well off as parts. */
const LEAST = 8;

/** Types that are numbers of 32 bits, how many, and each way between. */
const NUMBERS: Partial<
	Record<PropType, { n: number; out: (v: never) => number[]; back: (list: number[]) => unknown }>
> = {
	CFrame: {
		n: 12,
		out: (v: CFrameValue) => [...v.position, ...v.rotation],
		back: (list) => ({ position: list.slice(0, 3), rotation: list.slice(3) }),
	},
	Vector3: { n: 3, out: (v: number[]) => v, back: (list) => list },
};

const itself = (a: object, b: object) => a === b;

/** The id `by` after `id`: its last eight digits count. */
const idAfter = (id: string, by: number): string =>
	id.slice(0, -8) + ((Number.parseInt(id.slice(-8), 16) + by) >>> 0).toString(16).padStart(8, "0");

/** A number as an XML place reads back once written. */
const written = (v: number) => Number(float32Text(v));

/** What the recipe makes of each property it decides, for one piece. */
type Made = ReadonlyMap<string, unknown>;

/** The pieces of `shape` as parts hold them, asked for by number, and their sum. */
function piecesOf(shape: FlowShape, xml: boolean) {
	const out = new PieceWriter(512, FLOW_MOST);
	writeShape(shape, out);
	const words = new Uint32Array(out.data.buffer, out.data.byteOffset, out.count * PIECE_STRIDE);
	let sum = 0x811c9dc5;
	for (const word of words) sum = Math.imul(sum ^ word, 0x01000193);
	for (let k = 0; k < out.count; k++) sum = Math.imul(sum ^ out.kinds[k], 0x01000193);
	const utf8 = new TextEncoder();
	const names = new Map<string, Uint8Array>();
	const as = (list: number[]) => (xml ? list.map(written) : list);
	return {
		sum: sum >>> 0,
		count: out.count,
		at(k: number): Made {
			const { name, frame, size, colour, shape: form } = pieceAt(shape, out, k);
			let called = names.get(name);
			if (!called) {
				called = utf8.encode(name);
				names.set(name, called);
			}
			return new Map<string, unknown>([
				["Name", called],
				["CFrame", { position: as(frame.position), rotation: as(frame.rotation) }],
				["size", as(size)],
				["Color3uint8", colour],
				["shape", form],
			]);
		},
	};
}

const numbersAt = (list: Float32Array, i: number, n: number, xml: boolean): number[] => {
	const own = [...list.subarray(i * n, (i + 1) * n)];
	return xml ? own.map(written) : own;
};

/** `values` as the shortest column that is exactly them. `made` is what the recipe makes of each, where it does. */
function columnOf(
	type: PropType,
	values: readonly unknown[],
	made: ((i: number) => unknown) | null,
	xml: boolean,
	raw: (value: unknown) => Raw,
): RawColumn {
	const few = values.length >> 2;
	/** Those `is` is not right about, or null past a few. */
	const others = (is: (i: number) => unknown): [number, Raw][] | null => {
		const but: [number, Raw][] = [];
		for (let i = 0; i < values.length; i++)
			if (!exactly(values[i], is(i), itself)) {
				if (but.length === few) return null;
				but.push([i, raw(values[i])]);
			}
		return but;
	};
	const column = (but: [number, Raw][], rest: Partial<RawColumn>): RawColumn => ({
		type,
		...rest,
		...(but.length ? { but } : {}),
	});
	const first = values[0];
	if (type === "UniqueId" && typeof first === "string" && /^[0-9a-f]{32}$/.test(first)) {
		const but = others((i) => idAfter(first, i));
		if (but) return column(but, { ids: first });
	}
	const recipe = made && others(made);
	if (recipe) return column(recipe, { made: true });
	for (const one of new Set([first, values[values.length >> 1], values[values.length - 1]])) {
		const but = others(() => one);
		if (but) return column(but, { all: raw(one) });
	}
	const numbers = NUMBERS[type];
	if (numbers && values.every((v) => v !== null)) {
		const list = new Float32Array(values.flatMap((v) => numbers.out(v as never)));
		const but = others((i) => numbers.back(numbersAt(list, i, numbers.n, xml)));
		if (but) return column(but, { f32: toBase64(new Uint8Array(list.buffer)) });
	}
	return { type, each: values.map(raw) };
}

/** A run of `parts`, pieces in a row of a Model at `parent` in the list; null where it cannot be one. */
function runOf(
	parts: readonly RbxInstance[],
	parent: number,
	shape: FlowShape | null,
	numbers: readonly number[],
	xml: boolean,
	raw: (value: unknown) => Raw,
): RawRun | null {
	const all = shape && piecesOf(shape, xml);
	// One scaled may be made of others than it was.
	const pieces = all && numbers.every((k) => k < all.count) ? all : null;
	const made = pieces && numbers.map((k) => pieces.at(k));
	const byClass = new Map<string, number[]>();
	parts.forEach((part, i) => {
		const list = byClass.get(part.className);
		if (list) list.push(i);
		else byClass.set(part.className, [i]);
	});
	const classes: RawRun["classes"] = [];
	for (const [className, slots] of byClass) {
		const { props } = parts[slots[0]];
		// Every one has the same properties in the same order, each of one type: a class's do in a place.
		const keys = [...props.keys()];
		for (const slot of slots) {
			const own = parts[slot].props;
			if (own.size !== keys.length) return null;
			let i = 0;
			for (const [key, prop] of own)
				if (key !== keys[i++] || prop.type !== props.get(key)?.type) return null;
		}
		classes.push({
			className,
			props: keys.map((key) => [
				key,
				columnOf(
					(props.get(key) as Prop).type,
					slots.map((slot) => parts[slot].props.get(key)?.value),
					made?.[slots[0]].has(key) ? (i) => made[slots[i]].get(key) : null,
					xml,
					raw,
				),
			]),
		});
	}
	const names = [...byClass.keys()];
	const recipe = pieces && classes.some(({ props }) => props.some(([, column]) => column.made));
	return {
		run: parts.length,
		parent,
		...(recipe
			? {
					shape: raw(shape),
					sum: pieces.sum,
					...(numbers.every((k, i) => k === i) ? {} : { numbers: [...numbers] }),
				}
			: {}),
		...(xml ? { xml } : {}),
		...(names.length > 1
			? { of: toBase64(Uint8Array.from(parts, (part) => names.indexOf(part.className))) }
			: {}),
		classes,
	};
}

/** For `encodeTree`: the pieces in a row of a Model that is a shape, each row of them as one entry. */
export const packPieces: RawPacker = (model, parent, pointer) => {
	const { children } = model;
	if (children.length < LEAST || !isFlowModel(model)) return [];
	const flow = readFlow(model);
	if (!flow || "problem" in flow) return [];
	const { numbers } = flow;
	const numberOf = new Map(flow.pieces.map((part, i) => [part, numbers?.[i] ?? 0]));
	const xml = typeof model.ref === "string";
	const raw = (value: unknown) => encodeRaw(value, pointer);
	const runs: ReturnType<RawPacker> = [];
	for (let from = 0; from < children.length; ) {
		let to = from;
		while (to < children.length && numberOf.has(children[to]) && !children[to].children.length)
			to++;
		if (to - from >= LEAST) {
			const parts = children.slice(from, to);
			const each = parts.map((part) => numberOf.get(part) as number);
			const entry = runOf(parts, parent, numbers ? flow.shape : null, each, xml, raw);
			if (entry && comesBack(entry, parts, pointer)) runs.push({ from, count: to - from, entry });
		}
		from = Math.max(to, from + 1);
	}
	return runs;
};

/**
 * Whether `parts` are what `entry` gives back: kept as parts where they would
 * not be, as an undo that lost one would lose it for good.
 */
function comesBack(
	entry: RawRun,
	parts: readonly RbxInstance[],
	pointer: (inst: RbxInstance) => Raw,
): boolean {
	const named = new Map<string, RbxInstance>();
	// What is pointed at, by what stands for it: a pointer says no more than that.
	const raw = (value: unknown): unknown =>
		encodeRaw(value, (inst) => {
			const at = pointer(inst);
			named.set(JSON.stringify(at), inst);
			return at;
		});
	for (const part of parts)
		for (const { type, value } of part.props.values()) if (type === "Ref" && value) raw(value);
	const back = unpackPieces.parts(entry, (at) => named.get(JSON.stringify(at)) ?? null);
	return parts.every((part, i) => {
		const now = back[i];
		if (now?.className !== part.className || now.props.size !== part.props.size) return false;
		for (const [key, { type, value }] of part.props) {
			const other = now.props.get(key);
			if (other?.type !== type) return false;
			if (other.value !== value && !exactly(value, other.value, itself)) return false;
		}
		return true;
	});
}

const whole = (n: unknown, most: number): n is number =>
	typeof n === "number" && Number.isInteger(n) && n >= 0 && n < most;

/** One column's values, as `columnOf` had them; throws for anything it would not have made. */
function valuesOf(
	column: RawColumn,
	count: number,
	made: ((i: number) => unknown) | null,
	xml: boolean,
	pointed: (pointer: Raw) => unknown,
): unknown[] {
	const { all, ids, f32, each, but = [], type } = column;
	const numbers = NUMBERS[type];
	let is: (i: number) => unknown;
	if (column.made) {
		if (!made) throw new Error("the pieces of a shape");
		is = made;
	} else if (typeof ids === "string") {
		if (!/^[0-9a-f]{32}$/.test(ids)) throw new Error("an id");
		is = (i) => idAfter(ids, i);
	} else if (typeof f32 === "string" && numbers) {
		const bytes = fromBase64(f32);
		if (bytes.length !== count * numbers.n * 4) throw new Error("the numbers of a shape");
		const list = new Float32Array(bytes.slice().buffer);
		is = (i) => numbers.back(numbersAt(list, i, numbers.n, xml));
	} else if (Array.isArray(each)) {
		if (each.length !== count) throw new Error("the values of a shape");
		is = (i) => decodeRaw(each[i], pointed);
	} else {
		if (all === undefined) throw new Error("a column of a shape");
		const one = decodeRaw(all, pointed);
		is = () => one;
	}
	const values = Array.from({ length: count }, (_, i) => is(i));
	for (const [i, value] of but) {
		if (!whole(i, count)) throw new Error("a piece of a shape");
		values[i] = decodeRaw(value, pointed);
	}
	return values;
}

/** For `decodeTree`: how many parts an entry is, and those parts. Throws on one `packPieces` would not have made. */
export const unpackPieces: RawUnpacker = {
	count(entry) {
		const { run } = entry as Partial<RawRun>;
		if (run === undefined) return null;
		if (!whole(run, FLOW_MOST + 1) || run === 0) throw new Error("how many pieces");
		return run;
	},
	parts(entry, pointed) {
		const { run, shape: given, numbers, sum, xml, of, classes } = entry as RawRun;
		if (!Array.isArray(classes) || classes.length === 0) throw new Error("the classes of a shape");
		let made: Made[] | null = null;
		if (given !== undefined) {
			const { shape } = readRecipe(decodeRaw(given, () => null));
			const pieces = shape && piecesOf(shape, xml === true);
			if (!pieces || pieces.sum !== sum) throw new Error("a shape that comes out differently now");
			made = Array.from({ length: run }, (_, i) => {
				const k = numbers ? numbers[i] : i;
				if (!whole(k, pieces.count)) throw new Error("a piece of a shape");
				return pieces.at(k);
			});
		}
		const kinds = of === undefined ? new Uint8Array(run) : fromBase64(of);
		if (kinds.length !== run) throw new Error("the classes of a shape");
		const slots: number[][] = classes.map(() => []);
		const parts = Array.from(kinds, (kind, i): RbxInstance => {
			const className = classes[kind]?.className;
			if (typeof className !== "string" || className === "") throw new Error("a piece's class");
			slots[kind].push(i);
			return { className, name: "", parent: null, children: [], props: new Map(), service: false };
		});
		classes.forEach(({ props }, kind) => {
			for (const [key, column] of props) {
				const is = made && ((i: number) => (made as Made[])[slots[kind][i]].get(key));
				let last: Prop | undefined;
				valuesOf(column, slots[kind].length, is, xml === true, pointed).forEach((value, i) => {
					// A value many share is one Prop, as nothing changes one in place.
					if (last?.value !== value || !last) last = { type: column.type, value };
					parts[slots[kind][i]].props.set(key, last);
				});
			}
		});
		for (const part of parts) part.name = text(part.props.get("Name")?.value);
		return parts;
	},
};
