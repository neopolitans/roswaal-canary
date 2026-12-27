/**
 * Recipes written as `r1:`. NOTHING HERE CHANGES: places are full of these,
 * and a table with one more field would read all of them wrongly. What recipes
 * need next goes in an `r2.ts` beside this one, with a step that brings these
 * up to it (`../recipePack.ts`); `tests/recipes` holds some of every kind to
 * what they were. Programs that are not ours read these by a description of
 * just this, so it is the format and not only our way of reading it. What is
 * exported is for `r2.ts`, which goes on from these tables.
 *
 * After the mark come bits, as the letters of URL-safe base64 with no padding.
 * What a recipe has is known by a table, `RECIPE` below: a field is a bit that
 * says it is there, and is left out where it is what the table has for it. A
 * list of points is written a field at a time, all the X and then all the Y,
 * each number as how far it is from where the ones before it lead
 * (`BitWriter.ints`). Every number is a whole one of the field's step, so
 * nothing is lost by it.
 *
 * What the table does not know, or has as something else, goes after all that
 * as JSON, and comes back where it was: a recipe with a field from a newer
 * Roswaal is whole after an older one has read it and written it again.
 *
 * Two bytes of the bits' own sum lead, so what was cut short or changed on
 * the way is known not to be a recipe. No text at all makes `readR1` throw, or
 * take long.
 */

import { fromBase64, toBase64 } from "../../base64.js";

/** The text is no recipe: caught by `readR1` alone. */
export class Damaged extends Error {}
const damaged = (): never => {
	throw new Damaged();
};

// -- bits ----------------------------------------------------------------------------------

/** The most a code's leading ones run to before the number is written out plainly. */
const LONG = 20;
/** Bits of a number written plainly: any that a double holds whole. */
const PLAIN = 53;
/** A whole number of either sign as one of none: 0, -1, 1, -2, 2. */
const folded = (v: number): number => (v < 0 ? -v * 2 - 1 : v * 2);
const unfolded = (z: number): number => (z % 2 ? -(z + 1) / 2 : z / 2);

function common(a: number, b: number): number {
	while (b) [a, b] = [b, a % b];
	return a;
}

export class BitWriter {
	private bytes: number[] = [];
	private byte = 0;
	private free = 8;

	bit(on: boolean | number): void {
		this.free--;
		if (on) this.byte |= 1 << this.free;
		if (this.free > 0) return;
		this.bytes.push(this.byte);
		this.byte = 0;
		this.free = 8;
	}
	bits(v: number, n: number): void {
		for (let i = n - 1; i >= 0; i--) this.bit(Math.floor(v / 2 ** i) % 2);
	}
	/** A count, short where it is small: 0 is one bit. */
	count(v: number): void {
		let n = 0;
		while (2 ** (n + 1) <= v + 1) n++;
		for (let i = 0; i < n; i++) this.bit(0);
		this.bits(v + 1, n + 1);
	}
	/** `z` in so many leading ones and `k` bits more. */
	private rice(z: number, k: number): void {
		const over = Math.floor(z / 2 ** k);
		for (let i = 0; i < Math.min(over, LONG); i++) this.bit(1);
		if (over >= LONG) return this.bits(z, PLAIN);
		this.bit(0);
		this.bits(z % 2 ** k, k);
	}

	/**
	 * Whole numbers that go together. One alone is written without the noughts
	 * it ends in. Of more, what is left once each is guessed from those before
	 * it: as none, as the last, as going on as they went, or as the one `lag`
	 * before it, whichever leaves the least; over what divides them all.
	 */
	ints(list: readonly number[], lag: number): void {
		if (list.length === 0) return;
		if (list.length === 1) {
			let [v] = list;
			let tens = 0;
			for (; tens < 3 && v !== 0 && v % 10 === 0; tens++) v /= 10;
			this.bits(tens, 2);
			this.count(folded(v));
			return;
		}
		let best: { how: number; by: number; k: number; left: number[]; cost: number } | null = null;
		for (let how = 0; how < (lag > 0 && lag < list.length ? 4 : 3); how++) {
			const left = list.map((v, i) => v - guess(list, i, how, lag));
			const by = left.reduce((a, v) => common(a, Math.abs(v)), 0) || 1;
			const z = left.map((v) => folded(v / by));
			for (let k = 0; k < 32; k++) {
				let cost = 0;
				for (const v of z) {
					const over = Math.floor(v / 2 ** k);
					cost += over >= LONG ? LONG + PLAIN : over + 1 + k;
				}
				if (!best || cost < best.cost) best = { how, by, k, left: z, cost };
			}
		}
		if (!best) return;
		this.bits(best.how, 2);
		this.count(best.by - 1);
		this.bits(best.k, 5);
		for (const v of best.left) this.rice(v, best.k);
	}

	done(): Uint8Array {
		return new Uint8Array(this.free < 8 ? [...this.bytes, this.byte] : this.bytes);
	}
}

/** What the number at `i` is guessed to be. */
function guess(list: readonly number[], i: number, how: number, lag: number): number {
	if (how === 3) return i >= lag ? list[i - lag] : 0;
	if (how === 0 || i === 0) return 0;
	return how === 1 || i === 1 ? list[i - 1] : 2 * list[i - 1] - list[i - 2];
}

/** The most of anything there may be in one, so that no text takes long. */
const MOST = 200_000;

export class BitReader {
	private at = 0;
	private left = MOST;
	constructor(private readonly bytes: Uint8Array) {}

	/** So many more things are to be read. */
	take(n: number): number {
		this.left -= n;
		return this.left < 0 ? damaged() : n;
	}
	bit(): number {
		const byte = this.bytes[this.at >> 3];
		if (byte === undefined) return damaged();
		return (byte >> (7 - (this.at++ & 7))) & 1;
	}
	bits(n: number): number {
		let v = 0;
		for (let i = 0; i < n; i++) v = v * 2 + this.bit();
		return v;
	}
	count(): number {
		let n = 0;
		while (!this.bit()) if (++n > PLAIN) return damaged();
		return 2 ** n + this.bits(n) - 1;
	}
	private rice(k: number): number {
		let over = 0;
		while (over < LONG && this.bit()) over++;
		return over === LONG ? this.bits(PLAIN) : over * 2 ** k + this.bits(k);
	}
	ints(n: number, lag: number): number[] {
		if (n === 0) return [];
		if (n === 1) {
			const tens = this.bits(2);
			return [unfolded(this.count()) * 10 ** tens];
		}
		const how = this.bits(2);
		const by = this.count() + 1;
		const k = this.bits(5);
		const out: number[] = [];
		for (let i = 0; i < n; i++) out.push(unfolded(this.rice(k)) * by + guess(out, i, how, lag));
		return out;
	}
}

// -- what there is to write --------------------------------------------------------------------

export type Loose = Record<string, unknown>;
export const isObject = (v: unknown): v is Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v);

/** One kind of value: many of it are written together. `lag`: how far back one like it may be. */
export interface Kind {
	/** An object's fields. */
	known?: ReadonlySet<string>;
	/** Its fields again, and what a list is of: for the tables that go on from these. */
	fields?: readonly Field[];
	of?: Kind;
	/** Parts what of `v` it can write from what it cannot, which is undefined for nothing. */
	split(v: unknown): { own?: unknown; rest?: unknown };
	put(to: BitWriter, all: readonly unknown[], lag: number): void;
	get(from: BitReader, n: number, lag: number): unknown[];
}

/** A value that is written whole or not at all. */
const leaf = (fits: (v: unknown) => boolean, put: Kind["put"], get: Kind["get"]): Kind => ({
	split: (v) => (fits(v) ? { own: v } : { rest: v }),
	put,
	get,
});

/** Whether `v` is a whole number of `1 / per`, and small enough to be sure of. */
const isWhole = (v: unknown, per: number): boolean =>
	typeof v === "number" && Math.abs(v) * per < 2 ** 48 && Math.round(v * per) / per === v;

/** A whole number of `1 / per`. */
export const number = (per: number): Kind =>
	leaf(
		(v) => isWhole(v, per),
		(to, all, lag) =>
			to.ints(
				all.map((v) => Math.round((v as number) * per)),
				lag,
			),
		(from, n, lag) => from.ints(n, lag).map((v) => v / per || 0),
	);

/** `n` numbers together, each such a one. */
function numbers(n: number, per: number): Kind {
	const one = number(per);
	return leaf(
		(v) => Array.isArray(v) && v.length === n && v.every((x) => isWhole(x, per)),
		(to, all, lag) => {
			for (let k = 0; k < n; k++)
				one.put(
					to,
					all.map((v) => (v as number[])[k]),
					lag,
				);
		},
		(from, many, lag) => {
			const each = Array.from({ length: n }, () => one.get(from, many, lag) as number[]);
			return Array.from({ length: many }, (_, i) => each.map((column) => column[i]));
		},
	);
}

/** Yes: what says no is left out. */
export const YES = leaf(
	(v) => v === true,
	() => undefined,
	(_, n) => Array.from({ length: n }, () => true),
);
/** Yes or no. */
const EITHER = leaf(
	(v) => typeof v === "boolean",
	(to, all) => {
		for (const v of all) to.bit(v === true);
	},
	(from, n) => Array.from({ length: n }, () => from.bit() === 1),
);
export const COLOUR = leaf(
	(v) => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v),
	(to, all) => {
		for (const v of all) to.bits(Number.parseInt((v as string).slice(1), 16), 24);
	},
	(from, n) => Array.from({ length: n }, () => `#${from.bits(24).toString(16).padStart(6, "0")}`),
);

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();
export function putText(to: BitWriter, text: string): void {
	const bytes = utf8.encode(text);
	to.count(bytes.length);
	for (const byte of bytes) to.bits(byte, 8);
}
export function getText(from: BitReader): string {
	const n = from.take(from.count());
	return fromUtf8.decode(Uint8Array.from({ length: n }, () => from.bits(8)));
}
export const TEXT = leaf(
	(v) => typeof v === "string" && fromUtf8.decode(utf8.encode(v)) === v,
	(to, all) => {
		for (const v of all) putText(to, v as string);
	},
	(from, n) => Array.from({ length: n }, () => getText(from)),
);

/** One of a few words, by where it is among them: words are only ever added at the end. */
export const oneOf = (...words: readonly string[]): Kind =>
	leaf(
		(v) => words.includes(v as string),
		(to, all, lag) =>
			to.ints(
				all.map((v) => words.indexOf(v as string)),
				lag,
			),
		(from, n, lag) => from.ints(n, lag).map((i) => words[i] ?? damaged()),
	);

type Three = [number, number, number];
/** The third of three axes, as it is rounded: written only where it is another. */
const third = ([x, y]: readonly Three[]): Three => {
	const at = (a: number, b: number) => Math.round((x[a] * y[b] - x[b] * y[a]) * 1e7) / 1e7 || 0;
	return [at(1, 2), at(2, 0), at(0, 1)];
};
export const AXIS = numbers(3, 1e7);
const AXES: Kind = leaf(
	(v) => Array.isArray(v) && v.length === 3 && v.every((one) => AXIS.split(one).rest === undefined),
	(to, all, lag) => {
		const axes = all as Three[][];
		for (const i of [0, 1])
			AXIS.put(
				to,
				axes.map((r) => r[i]),
				lag,
			);
		const odd = axes.map((r) => third(r).some((v, i) => v !== r[2][i]));
		for (const is of odd) to.bit(is);
		AXIS.put(
			to,
			axes.flatMap((r, i) => (odd[i] ? [r[2]] : [])),
			0,
		);
	},
	(from, n, lag) => {
		const x = AXIS.get(from, n, lag) as Three[];
		const y = AXIS.get(from, n, lag) as Three[];
		const odd = x.map(() => from.bit() === 1);
		const own = AXIS.get(from, odd.filter(Boolean).length, 0) as Three[];
		let next = 0;
		return x.map((one, i) => [one, y[i], odd[i] ? own[next++] : third([one, y[i]])]);
	},
);

export type Field = readonly [key: string, kind: Kind, otherwise?: unknown];
const same = (a: unknown, b: unknown): boolean =>
	a === b || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));

/** An object, by its fields in their order. One that has what a field has `otherwise` leaves it out. */
export function object(fields: readonly Field[]): Kind {
	const known = new Set(fields.map(([key]) => key));
	return {
		known,
		fields,
		split(v) {
			if (!isObject(v)) return { rest: v };
			const own: Loose = {};
			const rest: Loose = {};
			for (const [key, kind, otherwise] of fields) {
				// Left out, though it would come back as what the field has otherwise: that it was is kept.
				if (v[key] === undefined) {
					if (otherwise !== undefined) rest[key] = null;
					continue;
				}
				const parts = kind.split(v[key]);
				if (parts.own !== undefined) own[key] = parts.own;
				if (parts.rest !== undefined) rest[key] = parts.rest;
			}
			for (const key of Object.keys(v))
				if (!known.has(key) && v[key] !== undefined) rest[key] = v[key];
			return { own, ...(Object.keys(rest).length > 0 ? { rest } : {}) };
		},
		put(to, all, lag) {
			for (const [key, kind, otherwise] of fields) {
				const there = all.map((v) => {
					const own = (v as Loose)[key];
					return own !== undefined && !same(own, otherwise);
				});
				const some = there.includes(true);
				to.bit(some);
				if (!some) continue;
				const every = !there.includes(false);
				if (all.length > 1) to.bit(every);
				if (!every) for (const is of there) to.bit(is);
				kind.put(
					to,
					all.flatMap((v, i) => (there[i] ? [(v as Loose)[key]] : [])),
					every ? lag : 0,
				);
			}
		},
		get(from, n, lag) {
			const out = Array.from({ length: n }, (): Loose => ({}));
			for (const [key, kind, otherwise] of fields) {
				const some = from.bit() === 1;
				const every = some && (n < 2 || from.bit() === 1);
				const there = out.map(() => every || (some && from.bit() === 1));
				const values = some ? kind.get(from, there.filter(Boolean).length, every ? lag : 0) : [];
				let next = 0;
				out.forEach((one, i) => {
					const v = there[i] ? values[next++] : otherwise;
					if (v !== undefined) one[key] = v;
				});
			}
			return out;
		},
	};
}

/** Lists of one kind, all that is in them together. One that is just as the last is said to be that. */
export function list(of: Kind): Kind {
	const spread = (all: readonly unknown[][]) => ({
		counts: all.map((one) => one.length),
		lag: all.length > 1 && all.every((one) => one.length === all[0].length) ? all[0].length : 0,
	});
	return {
		of,
		split(v) {
			if (!Array.isArray(v)) return { rest: v };
			const parts = v.map((one) => of.split(one));
			// A thing that is none of its kind: the list is no list of them.
			if (parts.some(({ own }) => own === undefined)) return { rest: v };
			const rest: Loose = {};
			parts.forEach((part, i) => {
				if (part.rest !== undefined) rest[i] = part.rest;
			});
			return {
				own: parts.map(({ own }) => own),
				...(Object.keys(rest).length > 0 ? { rest } : {}),
			};
		},
		put(to, all) {
			const lists = all as unknown[][];
			const fresh = lists.filter((one, i) => {
				const again = i > 0 && same(one, lists[i - 1]);
				if (i > 0) to.bit(again);
				return !again;
			});
			const { counts, lag } = spread(fresh);
			to.ints(counts, 0);
			of.put(to, fresh.flat(), lag);
		},
		get(from, n) {
			const again = Array.from({ length: n }, (_, i) => i > 0 && from.bit() === 1);
			const counts = from.ints(again.filter((is) => !is).length, 0);
			for (const count of counts) if (count < 0 || count > from.take(count)) damaged();
			const lag = counts.length > 1 && counts.every((c) => c === counts[0]) ? counts[0] : 0;
			const all = of.get(
				from,
				counts.reduce((sum, count) => sum + count, 0),
				lag,
			);
			let at = 0;
			const fresh = counts.map((count) => all.slice(at, (at += count)));
			let last: unknown[] = [];
			let next = 0;
			// Each its own: what is read may be changed by whoever has it.
			return again.map((is) => {
				last = is ? structuredClone(last) : fresh[next++];
				return last;
			});
		},
	};
}

/** A list of numbers that are `kinds` in turn, over and over. */
function turns(kinds: readonly Kind[]): Kind {
	const n = kinds.length;
	const each = list(object(kinds.map((kind, k) => [String(k), kind])));
	const rows = (v: readonly unknown[]) =>
		Array.from({ length: v.length / n }, (_, i) => ({ ...v.slice(i * n, i * n + n) }));
	return {
		split(v) {
			if (!Array.isArray(v) || v.length % n !== 0) return { rest: v };
			return each.split(rows(v)).rest === undefined ? { own: v } : { rest: v };
		},
		put: (to, all, lag) => each.put(to, (all as unknown[][]).map(rows), lag),
		get: (from, many, lag) =>
			(each.get(from, many, lag) as Loose[][]).map((one) =>
				one.flatMap((row) => kinds.map((_, k) => row[k])),
			),
	};
}

// -- the table: what a recipe has, as of r1 ---------------------------------------------------

/** Whole numbers, and of thousandths of a stud, of ten-thousandths and hundredths. */
export const COUNT = number(1);
export const STUDS = number(1e3);
export const SHARE = number(1e4);
const FINE = number(1e2);
const EXACT = number(1e6);
export const PLACE = numbers(3, 1e3);

const STOPS = (value: Kind) =>
	list(
		object([
			["t", SHARE],
			["v", value],
			["e", value],
		]),
	);
export const COLOURS = list(
	object([
		["t", SHARE],
		["c", COLOUR],
	]),
);
const TAPER_END = object([
	["long", SHARE],
	["studs", YES],
	["shape", SHARE],
]);
const TIPS = object([
	[
		"list",
		list(
			object([
				["name", TEXT],
				["size", PLACE],
				[
					"parts",
					list(
						object([
							["g", COUNT],
							["p", PLACE],
							["r", AXES],
							["s", PLACE],
							["c", COLOUR],
							["box", YES],
							["down", YES],
						]),
					),
				],
				["often", SHARE],
			]),
		),
	],
	["order", oneOf("turn", "chance")],
	["fit", oneOf("whole", "stretch")],
	["gap", SHARE],
	["up", oneOf("y", "-y", "x", "-x", "z", "-z")],
	["turn", FINE],
	["at", oneOf("foot", "middle", "head")],
	["upright", YES],
	["rise", STUDS],
	["real", TEXT],
]);

const pathStyle = (more: readonly Field[]): readonly Field[] => [
	["piece", STUDS, 1.5],
	["overlap", SHARE, 0.28],
	["w0", STUDS, 1.1],
	["w1", STUDS, 1.7],
	["w2", STUDS, 0.4],
	[
		"taper",
		object([
			["start", TAPER_END],
			["end", TAPER_END],
		]),
	],
	["thick0", STUDS],
	["thick2", STUDS],
	["twist", FINE, 0],
	["wavy", EITHER, false],
	["tip", FINE, 4],
	["thick", STUDS, 0.28],
	["locks", COUNT, 1],
	["spread", STUDS, 3],
	["curl", SHARE, 0],
	["strands", COUNT],
	["wind", SHARE],
	["coil", SHARE],
	["level", YES],
	["abreast", YES],
	["sag", SHARE],
	["shift", numbers(2, 1e3)],
	["upright", YES],
	["shape", oneOf("plate", "rope", "scale", "round", "bead", "fin"), "plate"],
	["close", EITHER, true],
	["transparency", SHARE],
	["c1", COLOUR, "#e9e4d8"],
	["c2", COLOUR, "#4f8ea3"],
	["colours", COLOURS],
	["across", YES],
	[
		"strays",
		object([
			["size", SHARE],
			["turn", FINE],
			["place", SHARE],
			["wander", SHARE],
			["ends", SHARE],
			["colour", SHARE],
		]),
	],
	["tips", TIPS],
	["bow", STUDS],
	["lie", oneOf("free", "on", "over")],
	["off", STUDS],
	[
		"curves",
		object([
			["width", STOPS(STUDS)],
			["twist", STOPS(FINE)],
			["tip", STOPS(FINE)],
			["thick", STOPS(STUDS)],
		]),
	],
	...more,
];
const OUTLINE = object([
	["kind", oneOf("round", "square", "polygon", "star", "flower", "leaf", "heart", "own"), "round"],
	["rot", FINE],
	["corner", SHARE],
	["points", COUNT],
	["inner", SHARE],
	[
		"pts",
		list(
			object([
				["x", SHARE],
				["z", SHARE],
				["sharp", YES],
			]),
		),
	],
	["front", COUNT],
]);
export const WATER_POINTS = list(
	object([
		["p", PLACE],
		["sharp", YES],
	]),
);
export const LOOK = (c1: string, c2: string): readonly Field[] => [
	["c1", COLOUR, c1],
	["c2", COLOUR, c2],
	["colours", COLOURS],
	["foam", COLOUR, "#ecf4f2"],
	["transparency", SHARE],
];

/** What every kind of shape may have, and what a Model's has beside it (`rbx/instanceFlow.ts`). */
export const EVERY: readonly Field[] = [
	["v", COUNT, 1],
	["o", PLACE],
	["r", AXES],
	["piv", PLACE],
	["id", TEXT],
	["brush", TEXT],
	["base", PLACE],
	[
		"print",
		object([
			["n", numbers(4, 1)],
			["p", numbers(4, 1e3)],
			["r", numbers(6, 1e3)],
			["s", numbers(3, 1e3)],
			["c", numbers(3, 1)],
		]),
	],
	[
		"at",
		object([
			["o", PLACE],
			["r", AXES],
		]),
	],
	["collide", EITHER],
];

export const KINDS: Readonly<Record<string, readonly Field[]>> = {
	path: [
		[
			"pts",
			list(
				object([
					["p", PLACE],
					["n", AXIS],
					["sharp", YES],
					["w", STUDS],
					["t", STUDS],
					["roll", FINE],
					["lean", FINE],
					["thick", STUDS],
					["piece", STUDS],
					["hue", SHARE],
					["bow", STUDS],
					["pen", numbers(3, 1e2)],
				]),
			),
		],
		["closed", YES],
		["face", AXIS, [0, 0, 1]],
		["seed", COUNT],
		[
			"parted",
			object([
				["of", COUNT],
				["long", STUDS],
				["strands", list(turns([SHARE, FINE, FINE, FINE, FINE]))],
			]),
		],
		[
			"on",
			object([
				["shape", TEXT],
				[
					"at",
					list(
						object([
							[
								"address",
								object([
									["on", oneOf("path", "rings", "blocks", "wave", "fall", "ripples", "swell")],
									["part", numbers(2, 1)],
									["v", EXACT],
									["of", COUNT],
									["h", EXACT],
									["u", EXACT],
									["side", COUNT],
								]),
							],
							[
								"off",
								object([
									["o", numbers(3, 1e4)],
									["r", AXES],
								]),
							],
						]),
					),
				],
			]),
		],
		["s", object(pathStyle([["also", list(object(pathStyle([])))]]))],
	],
	rings: [
		[
			"rings",
			list(
				object([
					["y", STUDS],
					["rx", STUDS],
					["rz", STUDS],
					["x", STUDS, 0],
					["z", STUDS, 0],
					["turn", FINE],
					["tilt", numbers(2, 1e2)],
					["sharp", YES],
					["o", OUTLINE],
				]),
			),
		],
		[
			"s",
			object([
				["sides", COUNT, 11],
				["rows", COUNT, 9],
				["fold", SHARE, 0.14],
				["turn", FINE, 38],
				["overlap", SHARE, 0.12],
				["tip", FINE, 4],
				["thick", STUDS, 0.3],
				["skin", oneOf("plates", "fitted", "loose"), "plates"],
				["close", EITHER, true],
				["transparency", SHARE],
				["c1", COLOUR, "#ece7db"],
				["c2", COLOUR, "#2f6f88"],
				["colours", COLOURS],
				[
					"curves",
					object([
						["width", STOPS(SHARE)],
						["twist", STOPS(FINE)],
						["tip", STOPS(FINE)],
						["thick", STOPS(STUDS)],
						["fold", STOPS(SHARE)],
					]),
				],
			]),
		],
	],
	blocks: [
		[
			"blocks",
			list(
				object([
					["p", PLACE],
					["s", PLACE],
					["c", COLOUR],
					["a", FINE],
				]),
			),
		],
	],
	wave: [
		["pts", WATER_POINTS],
		["closed", YES],
		[
			"s",
			object([
				["high", STUDS, 10],
				["base", STUDS, 12],
				["lean", SHARE, 0.6],
				["curl", FINE, 200],
				["hollow", SHARE, 0.6],
				["lip", STUDS, 1.1],
				["breaks", oneOf("left", "right"), "right"],
				["ends", SHARE, 0.4],
				["piece", STUDS, 2.2],
				["rows", COUNT, 8],
				["thick", STUDS, 0.3],
				["foamAt", SHARE, 0.82],
				["claws", COUNT, 14],
				["claw", STUDS, 2.6],
				["hook", FINE, 80],
				["vary", SHARE, 0.6],
				["lines", COUNT, 3],
				["drops", COUNT, 6],
				...LOOK("#1a3e54", "#80bac8"),
				[
					"curves",
					object([
						["high", STOPS(STUDS)],
						["base", STOPS(STUDS)],
						["lean", STOPS(SHARE)],
						["curl", STOPS(FINE)],
						["hollow", STOPS(SHARE)],
						["lip", STOPS(STUDS)],
					]),
				],
			]),
		],
	],
	fall: [
		["pts", WATER_POINTS],
		["way", AXIS, [0, 0, 1]],
		[
			"s",
			object([
				["width", STUDS, 4],
				["drop", STUDS, 20],
				["speed", STUDS, 1.6],
				["spread", SHARE, 1.3],
				["strands", COUNT, 4],
				["part", SHARE, 0.5],
				["vary", SHARE, 0.6],
				["fold", SHARE, 0.3],
				["run", STUDS, 1],
				["rows", COUNT, 12],
				["thick", STUDS, 0.3],
				["foamAt", SHARE, 0.75],
				["splash", COUNT, 10],
				["leap", STUDS, 2.4],
				["ripples", COUNT, 2],
				...LOOK("#80bac8", "#cfe4e4"),
				[
					"curves",
					object([
						["width", STOPS(SHARE)],
						["thick", STOPS(STUDS)],
					]),
				],
			]),
		],
	],
	ripples: [
		["pts", WATER_POINTS],
		["closed", YES],
		[
			"s",
			object([
				["rings", COUNT, 3],
				["first", STUDS, 3],
				["gap", STUDS, 2.4],
				["width", STUDS, 0.5],
				["thin", SHARE, 0.45],
				["broken", SHARE, 0.35],
				["vary", SHARE, 0.6],
				["piece", STUDS, 1.6],
				["open", FINE, 19],
				["thick", STUDS, 0.2],
				...LOOK("#dcebea", "#8fc3cf"),
			]),
		],
	],
	swell: [
		["rx", STUDS],
		["rz", STUDS],
		["edge", OUTLINE],
		[
			"s",
			object([
				["high", STUDS, 1.2],
				["long", STUDS, 9],
				["way", FINE, 20],
				["sharp", SHARE, 0.5],
				["vary", SHARE, 0.5],
				["piece", STUDS, 2.4],
				["thick", STUDS, 0.3],
				["foamAt", SHARE, 0.9],
				...LOOK("#1a3e54", "#5fa3b8"),
			]),
		],
	],
};
const TYPES = Object.keys(KINDS);
const RECIPE = TYPES.map((type) => object([...KINDS[type], ...EVERY]));

/** The fields the table has for a recipe of the kind `type`, or for its style. */
export function fieldsOfR1(type: unknown, of?: "s"): string[] {
	const fields = [...(KINDS[type as string] ?? []), ...EVERY];
	if (of) return [...(fields.find(([key]) => key === of)?.[1].known ?? [])];
	return ["type", ...fields.map(([key]) => key)];
}

// -- the text ------------------------------------------------------------------------------------

/** Two bytes that tell these from others. */
export function sumOf(bytes: Uint8Array): [number, number] {
	let [a, b] = [1, 0];
	for (const byte of bytes) {
		a = (a + byte) % 251;
		b = (b + a) % 251;
	}
	return [a, b];
}

/** `held`, a recipe with what a Model keeps beside it, as the letters after the mark; null for a shape the table does not know. */
export function writeR1(held: object): string | null {
	const { type, ...from } = held as Loose;
	const which = TYPES.indexOf(type as string);
	if (which === -1) return null;
	const { own, rest } = RECIPE[which].split(from);
	const to = new BitWriter();
	to.count(which);
	RECIPE[which].put(to, [own], 0);
	to.bit(rest !== undefined);
	if (rest !== undefined) putText(to, JSON.stringify(rest));
	const bits = to.done();
	const bytes = new Uint8Array(bits.length + 2);
	bytes.set(sumOf(bits));
	bytes.set(bits, 2);
	return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `rest` put back into `own`. What is null there was left out. */
export function rejoined(own: unknown, rest: unknown): unknown {
	if (!isObject(rest) || typeof own !== "object" || own === null) return rest;
	const into = own as Loose;
	for (const key of Object.keys(rest)) {
		if (key === "__proto__") continue;
		if (rest[key] === null) delete into[key];
		else into[key] = key in into ? rejoined(into[key], rest[key]) : rest[key];
	}
	return own;
}

/** What `writeR1` was given; null where the letters are not whole, or none of its own. */
export function readR1(letters: string): Record<string, unknown> | null {
	try {
		if (!/^[\w-]*$/.test(letters)) return null;
		const plain = letters.replace(/-/g, "+").replace(/_/g, "/");
		const bytes = fromBase64(plain + "=".repeat((4 - (plain.length % 4)) % 4));
		const bits = bytes.subarray(2);
		const sum = sumOf(bits);
		if (bytes.length < 3 || sum[0] !== bytes[0] || sum[1] !== bytes[1]) return null;
		const from = new BitReader(bits);
		const which = from.count();
		if (!RECIPE[which]) return null;
		const [own] = RECIPE[which].get(from, 1, 0) as Loose[];
		const held = from.bit() ? (rejoined(own, JSON.parse(getText(from))) as Loose) : own;
		return { type: TYPES[which], ...held };
	} catch (err) {
		// Letters that are no base64, JSON that is none, or bits that run out.
		if (err instanceof Damaged || err instanceof SyntaxError || err instanceof DOMException)
			return null;
		throw err;
	}
}
