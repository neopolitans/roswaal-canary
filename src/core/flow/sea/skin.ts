/**
 * Pieces laid so that their outer faces are a surface: their thickness goes in
 * from it, so that where two meet no side is seen. Their corners are shared,
 * and so there is no lap and no step.
 *
 * What a piece may stand out by, along its own face, is `give`: a triangle
 * nearly square at one corner is then one wedge and not two, and four corners
 * nearly square one block. It is a hundredth of what they make, so nobody sees
 * it, and it saves a third to half of them.
 */

import { BLOCK, type PieceWriter, WEDGE } from "../pieces.js";
import { add, cross, dot, mix, size, sub, unit, type V } from "./vec.js";

const LEAST = 0.004;
const R = new Float64Array(15);

export interface Skin {
	out: PieceWriter;
	ink: Float64Array;
	thick: number;
	/** How far the middle of a piece is in from its outer face: half its thickness, for the face to be the surface; 0 for a sheet seen from both sides. */
	inwards: number;
	give: number;
	/** How much wider each is all round, for what rounding leaves open. */
	grow: number;
}

/** Off square: how far the foot of the one side is along the other. */
const offSquare = (at: V, a: V, b: V): number => {
	const [u, v] = [sub(a, at), sub(b, at)];
	return Math.abs(dot(u, v)) / Math.max(size(u), size(v), 1e-9);
};
/** How many wedges three corners take. */
export const wedges = (give: number, a: V, b: V, c: V): number =>
	Math.min(offSquare(a, b, c), offSquare(b, c, a), offSquare(c, a, b)) <= give ? 1 : 2;

/** One with its right angle at `at`, high along `y` and running out along `z`. */
function wedge(k: Skin, at: V, y: V, high: number, z: V, long: number, up: V): void {
	if (high < LEAST || long < LEAST) return;
	const x = cross(y, z);
	const m = add(add(add(at, y, high / 2), z, -long / 2), up, -k.inwards);
	R.set(m, 0);
	R.set(x, 3);
	R.set(y, 6);
	R.set(z, 9);
	R[12] = k.thick;
	R[13] = high;
	R[14] = long;
	k.out.add(R, 0, k.ink, WEDGE);
}

/** Three corners, in order with the outside on the left hand. */
export function three(k: Skin, a: V, b: V, c: V): void {
	const n = cross(sub(b, a), sub(c, a));
	if (size(n) < 1e-5) return;
	const up = unit(n);
	const [p, q, r] = grown(k.grow, up, a, b, c);
	// `o` its widest corner, across from its longest side.
	const far = [size(sub(r, q)), size(sub(p, r)), size(sub(q, p))];
	const w = far.indexOf(Math.max(...far));
	const [o, one, two] = w === 0 ? [p, q, r] : w === 1 ? [q, r, p] : [r, p, q];
	const long = size(sub(one, o)) >= size(sub(two, o)) ? one : two;
	const short = long === one ? two : one;
	const ab = size(sub(long, o));
	const z = unit(sub(o, long));
	const side = sub(short, o);
	const along = dot(side, z);
	if (Math.abs(along) <= k.give) {
		// Just large enough to hold them all.
		const y = unit(add(side, z, -along));
		const high = dot(side, y);
		if (along >= 0) wedge(k, add(o, z, along), y, high, z, ab + along, up);
		else wedge(k, o, y, (high * ab) / (ab + along), z, ab, up);
		return;
	}
	// Two, either side of its height.
	const base = unit(sub(two, one));
	const foot = add(one, base, dot(sub(o, one), base));
	const y = unit(sub(o, foot));
	const high = size(sub(o, foot));
	wedge(k, foot, y, high, base, size(sub(foot, one)), up);
	wedge(k, foot, y, high, add([0, 0, 0], base, -1), size(sub(two, foot)), up);
}

/** Corners as far out from what is between them as `by`. */
function grown(by: number, up: V, ...c: V[]): V[] {
	return c.map((p, i) => {
		const before = unit(cross(sub(p, c[(i + c.length - 1) % c.length]), up));
		const after = unit(cross(sub(c[(i + 1) % c.length], p), up));
		return add(p, add(before, after), by / Math.max(0.35, 1 + dot(before, after)));
	});
}

/** Four corners as one block, where they are near enough flat and square; else false, and nothing is made. */
export function square(k: Skin, flat: number, a: V, b: V, c: V, d: V): boolean {
	const n = cross(sub(c, a), sub(d, b));
	if (size(n) < 1e-5) return false;
	const up = unit(n);
	const m = add(add(add(add([0, 0, 0], a, 0.25), b, 0.25), c, 0.25), d, 0.25);
	if (Math.abs(dot(sub(a, m), up)) > flat) return false;
	const x = unit(add(sub(b, a), sub(c, d)));
	const y = cross(up, x);
	const at = [a, b, c, d].map((p) => [dot(sub(p, m), x), dot(sub(p, m), y)]);
	const [l0, r0, r1, l1] = at.map(([v]) => v);
	const [b0, b1, t1, t0] = at.map(([, v]) => v);
	const off = Math.max(Math.abs(l0 - l1), Math.abs(r0 - r1), Math.abs(b0 - b1), Math.abs(t0 - t1));
	if (off > k.give) return false;
	const [l, r] = [Math.min(l0, l1) - k.grow, Math.max(r0, r1) + k.grow];
	const [low, top] = [Math.min(b0, b1) - k.grow, Math.max(t0, t1) + k.grow];
	if (r - l < LEAST || top - low < LEAST) return true;
	R.set(add(add(add(m, x, (l + r) / 2), y, (low + top) / 2), up, -k.inwards), 0);
	R.set(x, 3);
	R.set(y, 6);
	R.set(up, 9);
	R[12] = r - l;
	R[13] = top - low;
	R[14] = k.thick;
	k.out.add(R, 0, k.ink, BLOCK);
	return true;
}

/**
 * Four corners in order, the outside on the left hand: a block, or two
 * triangles, parted the way that is nearer to the surface's own middle `m`
 * there; where that is much the same, the way that takes fewer.
 */
export function four(k: Skin, a: V, b: V, c: V, d: V, m?: V): void {
	if (square(k, k.give * 0.25, a, b, c, d)) return;
	const { give } = k;
	const ac = wedges(give, a, b, c) + wedges(give, a, c, d);
	const bd = wedges(give, a, b, d) + wedges(give, b, c, d);
	let first = size(sub(a, c)) <= size(sub(b, d));
	if (m) {
		const off = size(sub(mix(a, c, 0.5), m)) - size(sub(mix(b, d, 0.5), m));
		first = Math.abs(off) < give * 2 && ac !== bd ? ac < bd : off <= 0;
	} else if (ac !== bd) first = ac < bd;
	if (first) {
		three(k, a, b, c);
		three(k, a, c, d);
	} else {
		three(k, a, b, d);
		three(k, b, c, d);
	}
}
