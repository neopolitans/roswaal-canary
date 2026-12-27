/**
 * The points of a drawn line as short text, for a sketch's file. It begins
 * `p1:`, and the rest is bits, written as the letters of URL-safe base64 with
 * no padding. Nothing is lost by it: the same numbers come back, to the last
 * digit.
 *
 * `p1`, in its order, the highest bit of each byte first:
 *
 * - 16 bits, a sum of all the bytes after them and of the way out of the flat.
 * - A count of the points, which are one or more.
 * - `wide`, as at most four digits (14 bits) and the power of ten they are of,
 *   16 more than it is (5 bits). The step of its places is a fiftieth of that,
 *   to two digits.
 * - Where it begins, in ten-thousandths of a stud: X, Y and Z, each as its
 *   length in bits (6 bits), and that many.
 * - Four bits: it has a Z; it has a lean; it lies on its flat; and its first
 *   point is some steps off where it begins, as one finer than that is. Then
 *   how many, in X, Y and Z, folded, each a count.
 * - The press of the first point, in hundredths (7 bits), and its lean, where
 *   it has one.
 * - Then for each of X, Y, Z, press and lean that it has, all of its numbers
 *   after the first one's, as `ints` has them. A place is so many steps from
 *   where the line begins.
 *
 * On a flat, the one of X, Y and Z that the way out goes along most is not
 * written, but how many steps it is off where the flat has it for the other
 * two: nought mostly, and never far.
 *
 * A number of either sign is folded to one of none: 0, -1, 1, -2, 2 are 0, 1,
 * 2, 3, 4. This never changes once it has been in a release: another way of it
 * is `p2`, and this one is read for good.
 */

import { fromBase64, toBase64 } from "../base64.js";
import type { Vec } from "../flow/recipe.js";
import { POINT } from "./line.js";

const MARK = "p1:";
const PACKED = /^p(\d+):[\w-]*$/;
/** Which `p` a text is of; null for no such text. */
export const packOf = (text: string): number | null => Number(PACKED.exec(text)?.[1] ?? 0) || null;
export const PACK = 1;

export interface PackedLine {
	wide: number;
	points: Float64Array;
}

/** In a ten-thousandth of a stud, and a hundredth of the press and the lean. */
const FIRST = 1e4;
const SHARE = 100;
/** `p1`'s own, whatever a line drawn later has. */
const stepOf = (wide: number): number => Number((wide / 50).toPrecision(2));

/** The text is damaged: caught by `unpackLine` alone. */
class Damaged extends Error {}
const damaged = (): never => {
	throw new Damaged();
};

// -- bits ---------------------------------------------------------------------------------

/** The most a code's leading ones run to before the number is written plainly, in so many bits. */
const LONG = 20;
const PLAIN = 53;
const folded = (v: number): number => (v < 0 ? -v * 2 - 1 : v * 2);
const unfolded = (z: number): number => (z % 2 ? -(z + 1) / 2 : z / 2);

class BitWriter {
	private bytes = new Uint8Array(256);
	private n = 0;
	private byte = 0;
	private has = 0;

	/** The lowest `n` bits of `v`, 24 of them at most. */
	private few(v: number, n: number): void {
		let left = n;
		while (left > 0) {
			const take = Math.min(8 - this.has, left);
			left -= take;
			this.byte = (this.byte << take) | ((v >>> left) & ((1 << take) - 1));
			this.has += take;
			if (this.has < 8) return;
			if (this.n === this.bytes.length) {
				const more = new Uint8Array(this.n * 2);
				more.set(this.bytes);
				this.bytes = more;
			}
			this.bytes[this.n++] = this.byte;
			this.byte = 0;
			this.has = 0;
		}
	}
	bits(v: number, n: number): void {
		if (n > 24) this.bits(Math.floor(v / 2 ** 24), n - 24);
		this.few(v % 2 ** 24, Math.min(n, 24));
	}
	count(v: number): void {
		const n = bitsOf(v + 1) - 1;
		this.bits(0, n);
		this.bits(v + 1, n + 1);
	}
	/** Each in so many leading ones, a nought, and `k` bits more. */
	rice(z: ArrayLike<number>, n: number, k: number): void {
		const by = 2 ** k;
		for (let i = 0; i < n; i++) {
			const v = z[i];
			const over = Math.floor(v / by);
			if (over >= LONG) {
				this.few(0xfffff, LONG);
				this.bits(v, PLAIN);
			} else {
				this.few((1 << (over + 1)) - 2, over + 1);
				this.bits(v % by, k);
			}
		}
	}
	done(): Uint8Array {
		if (this.has > 0) this.few(0, 8 - this.has);
		return this.bytes.subarray(0, this.n);
	}
}

/** How many bits a whole number has; one for nought. */
function bitsOf(v: number): number {
	let n = 1;
	while (2 ** n <= v) n++;
	return n;
}

class BitReader {
	private at = 0;
	constructor(private readonly bytes: Uint8Array) {}
	get left(): number {
		return this.bytes.length * 8 - this.at;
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
	rice(k: number): number {
		let over = 0;
		while (over < LONG && this.bit()) over++;
		return over === LONG ? this.bits(PLAIN) : over * 2 ** k + this.bits(k);
	}
}

// -- numbers that go on from each other --------------------------------------------------------

/** How a number is guessed from the three before it: as nought, or as going on by some of the way it went. */
const WAYS = 7;
function guess(way: number, a: number, b: number, c: number): number {
	if (way === 0) return 0;
	if (way === 6) return a + Math.floor((3 * (2 * (a - b) - (b - c)) + 2) / 4);
	return a + Math.floor(((a - b) * (way - 1) + 2) / 4);
}

/** What a code of `k` bits takes for the first `n` of `z`. */
function costOf(z: ArrayLike<number>, n: number, k: number): number {
	const by = 2 ** k;
	let cost = 0;
	for (let i = 0; i < n; i++) {
		const over = Math.floor(z[i] / by);
		cost += over >= LONG ? LONG + PLAIN : over + 1 + k;
	}
	return cost;
}

/** What is left of a list by each way of guessing it, written over for each list. */
let offs = Array.from({ length: WAYS }, () => new Float64Array(256));

/**
 * The numbers of `list` after its first, each by how far it is from its guess:
 * the way it is guessed (3 bits), and how many bits each has after its leading
 * ones (5 bits), for all of them whichever takes the least.
 */
function putInts(to: BitWriter, list: Float64Array): void {
	const n = list.length - 1;
	if (n === 0) return;
	if (n > offs[0].length) offs = offs.map(() => new Float64Array(2 * n));
	let best = { way: 0, k: 0, cost: Number.POSITIVE_INFINITY };
	for (let way = 0; way < WAYS; way++) {
		const z = offs[way];
		let [a, b, c] = [list[0], list[0], list[0]];
		let sum = 0;
		for (let i = 0; i < n; i++) {
			const v = list[i + 1];
			z[i] = folded(v - guess(way, a, b, c));
			sum += z[i];
			c = b;
			b = a;
			a = v;
		}
		// The best is about as long as they are in the middle.
		const near = bitsOf(sum / n);
		for (let k = Math.max(0, near - 2); k <= near + 1; k++) {
			const cost = costOf(z, n, k);
			if (cost < best.cost) best = { way, k, cost };
		}
	}
	to.bits(best.way, 3);
	to.bits(best.k, 5);
	to.rice(offs[best.way], n, best.k);
}
function getInts(from: BitReader, n: number, before: number): number[] {
	const out: number[] = [];
	if (n === 0) return out;
	const way = from.bits(3);
	if (way >= WAYS) return damaged();
	const k = from.bits(5);
	let [a, b, c] = [before, before, before];
	for (let i = 0; i < n; i++) {
		const v = unfolded(from.rice(k)) + guess(way, a, b, c);
		out.push(v);
		[a, b, c] = [v, a, b];
	}
	return out;
}

// -- a line ------------------------------------------------------------------------------------

/** Of the way out `out`: the one of X, Y and Z it goes along most, and the other two. */
function flatOf(out: Vec): [across: number, u: number, v: number] {
	const [x, y, z] = out.map(Math.abs);
	return x >= y && x >= z ? [0, 1, 2] : y >= z ? [1, 0, 2] : [2, 0, 1];
}
/** Where the flat has that one, for so many steps along the other two. */
const onFlat = (out: Vec, [a, u, v]: readonly number[], du: number, dv: number): number =>
	Math.round(-(out[u] * du + out[v] * dv) / out[a]) + 0;

function sumOf(bytes: Uint8Array, out: Vec | undefined): number {
	let [a, b] = [1, 0];
	const add = (v: number) => {
		a = (a + v) % 251;
		b = (b + a) % 251;
	};
	for (const byte of bytes) add(byte);
	for (const v of out ?? []) {
		let left = folded(Math.round(v * 1e6));
		for (let i = 0; i < 3; i++) {
			add(left % 256);
			left = Math.floor(left / 256);
		}
	}
	return a * 256 + b;
}

/** `wide` as digits and a power of ten; null where four digits are not all of it. */
function digitsOf(wide: number): [digits: number, power: number] | null {
	const [digits, power] = wide.toExponential(3).split("e");
	const whole = Number(digits.replace(".", ""));
	const by = Number(power) - 3;
	return Number(`${whole}e${by}`) === wide && by >= -16 && by < 16 ? [whole, by] : null;
}

/** Further off its flat than this, in steps, a line may be shorter without it. */
const STRAYS = 3;

/**
 * The points of a line `keptLine` has been over; `out`, the way out of the
 * flat it lies on. Null for one that would not come back just as it is.
 */
export function packLine({ wide, points }: PackedLine, out?: Vec): string | null {
	const n = points.length / POINT;
	const digits = digitsOf(wide);
	if (n < 1 || !digits) return null;
	const step = stepOf(wide);
	const at: number[] = [];
	const all: Float64Array[] = [];
	for (let k = 0; k < POINT; k++) {
		const near = Math.round(points[k] * FIRST);
		// A step finer than where it begins may have taken its first point to the next of those.
		const starts = k < 3 ? [near, near - 1, near + 1] : [0];
		const one = starts.find((start) => {
			all[k] = new Float64Array(n);
			const from = start / FIRST;
			for (let i = 0; i < n; i++) {
				const v = points[i * POINT + k];
				const whole = Math.round(k < 3 ? (v - from) / step : v * SHARE);
				if (k < 3 ? from + whole * step !== v : whole / SHARE !== v || v < 0 || v > 1) return false;
				all[k][i] = whole;
			}
			return true;
		});
		if (one === undefined) return null;
		if (k < 3) at.push(one);
	}
	const line: Whole = { n, digits, at, all };
	if (!out) return written(line);
	const flat = flatOf(out);
	const [across, u, v] = flat.map((k) => all[k]);
	const off = across.map((z, i) => z - onFlat(out, flat, u[i], v[i]));
	const lying = written({ ...line, all: all.map((list, k) => (k === flat[0] ? off : list)) }, out);
	if (off.every((z) => Math.abs(z) <= STRAYS)) return lying;
	const plain = written(line, out, false);
	return plain.length < lying.length ? plain : lying;
}

/** A line in whole numbers: its width as digits, where it begins, and X, Y, Z, press and lean from there. */
interface Whole {
	n: number;
	digits: [digits: number, power: number];
	at: readonly number[];
	all: readonly Float64Array[];
}
function written({ n, digits, at, all }: Whole, out?: Vec, flat = !!out): string {
	const deep = flat || at[2] !== 0 || all[2].some((v) => v !== 0);
	const leans = all[4].some((v) => v !== 0);
	const to = new BitWriter();
	to.count(n - 1);
	to.bits(digits[0], 14);
	to.bits(digits[1] + 16, 5);
	for (const v of at) {
		const z = folded(v);
		const long = z === 0 ? 0 : bitsOf(z);
		to.bits(long, 6);
		to.bits(z, long);
	}
	const off = all.slice(0, 3).some(([first]) => first !== 0);
	for (const is of [deep, leans, flat, off]) to.bits(is ? 1 : 0, 1);
	if (off) for (const k of [0, 1, 2]) to.count(folded(all[k][0]));
	to.bits(all[3][0], 7);
	if (leans) to.bits(all[4][0], 7);
	all.forEach((list, k) => {
		if ((k !== 2 || deep) && (k !== 4 || leans)) putInts(to, list);
	});
	const bytes = to.done();
	const whole = new Uint8Array(bytes.length + 2);
	const sum = sumOf(bytes, out);
	whole.set([sum >> 8, sum & 255]);
	whole.set(bytes, 2);
	return MARK + toBase64(whole).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The line in `text`, with at most `most` points; null where it is damaged. */
export function unpackLine(text: string, out: Vec | undefined, most: number): PackedLine | null {
	if (packOf(text) !== PACK) return null;
	try {
		const letters = text.slice(MARK.length).replace(/-/g, "+").replace(/_/g, "/");
		const whole = fromBase64(letters.padEnd(Math.ceil(letters.length / 4) * 4, "="));
		const bytes = whole.subarray(2);
		if (whole.length < 3 || whole[0] * 256 + whole[1] !== sumOf(bytes, out)) return null;
		return readLine(new BitReader(bytes), out, most);
	} catch (err) {
		// `atob` throws an error of its own for letters that are none.
		if (err instanceof Damaged || (err as Error).name === "InvalidCharacterError") return null;
		if (err instanceof SyntaxError) return null;
		throw err;
	}
}

function readLine(from: BitReader, out: Vec | undefined, most: number): PackedLine {
	const n = from.count() + 1;
	// No point is less than a bit.
	if (n > most || n - 1 > from.left) return damaged();
	const digits = from.bits(14);
	const wide = Number(`${digits}e${from.bits(5) - 16}`);
	const step = stepOf(wide);
	if (!(step > 0)) return damaged();
	const at = [0, 1, 2].map(() => unfolded(from.bits(from.bits(6))) / FIRST);
	const [deep, leans, flat] = [from.bit() === 1, from.bit() === 1, from.bit() === 1];
	if (flat && !out) return damaged();
	const axes = flat && out ? flatOf(out) : null;
	const start = from.bit() === 1 ? [0, 1, 2].map(() => unfolded(from.count())) : [0, 0, 0];
	const first = [...start, from.bits(7), leans ? from.bits(7) : 0];
	const all = first.map((v, k) => {
		if ((k === 2 && !deep) || (k === 4 && !leans)) return null;
		return [v, ...getInts(from, n - 1, v)];
	});
	const points = new Float64Array(n * POINT);
	for (let i = 0; i < n; i++) {
		const now = all.map((list) => list?.[i] ?? 0);
		if (axes && out) now[axes[0]] += onFlat(out, axes, now[axes[1]], now[axes[2]]);
		for (let k = 0; k < POINT; k++)
			points[i * POINT + k] = k < 3 ? at[k] + now[k] * step : now[k] / SHARE;
	}
	return { wide, points };
}
