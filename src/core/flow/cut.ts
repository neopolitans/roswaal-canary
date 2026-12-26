/**
 * Cutting flat pieces to a surface so that nothing shows through it.
 *
 * Every piece is flat and has a thickness about its own plane, so what is
 * asked of a surface is that all of it lies inside one piece or another: a
 * line of sight through it then always meets one. A triangle, or a flat shape
 * with two sides along each other, is met exactly by blocks and wedges, though
 * a piece may stand out a little where that saves one.
 *
 * Points are three words of an array at an offset, and nothing here makes an
 * object: this runs for thousands of pieces each time a pointer moves.
 */

import { type PieceWriter, WEDGE } from "./pieces.js";

/** `array`, or a larger one: what was in it is not kept. */
export const roomy = (
	array: Float64Array<ArrayBuffer>,
	words: number,
): Float64Array<ArrayBuffer> =>
	array.length >= words ? array : new Float64Array(Math.ceil(words * 1.5));

/** How thick a skin that is seen through may be: thicker, and the edges of its pieces show. */
export const CLEAR = 0.15;
export const skinThick = (s: { transparency?: number }, thick: number): number =>
	s.transparency ? Math.min(thick, CLEAR) : thick;

/** Anything narrower than this, in studs, is not made. */
export const LEAST = 0.004;
/** How far a piece may stand out where that saves another: a quarter of its thickness, a tenth of a stud at most. */
export const slack = (thick: number): number => Math.min(0.1, thick * 0.25);
/** How far off its middle plane the corners of a flat piece may be, of its thickness: inside it, with a little left. */
export const FLAT = 0.45;
/** Rounding allowed when a point is asked for inside a plate. */
const NEAR = 0.001;

/** Two lengths nearer than this are the same: which comes first is then settled by their order, not by rounding. */
const TIE = 1e-7;

/** What pieces are cut in: a colour, from 0 to 1, and a thickness. */
export const ink = new Float64Array(4);
export const THICK = 3;
/** The piece being cut: its middle, its three axes and its size, as a `PieceWriter` takes them. */
const R = new Float64Array(15);

export function farApart(P: Float64Array, a: number, b: number): number {
	const x = P[b] - P[a];
	const y = P[b + 1] - P[a + 1];
	const z = P[b + 2] - P[a + 2];
	return Math.sqrt(x * x + y * y + z * z);
}

/** Whether four corners in order part from `a` to `c`, the shorter way across, rather than from `b` to `d`. */
export const partsAC = (P: Float64Array, a: number, b: number, c: number, d: number): boolean =>
	farApart(P, a, c) <= farApart(P, b, d) + TIE;

/** Adds the wedge in `R`, whose Y and Z are there and as tall and wide as it is: its X is square to them. */
function wedge(out: PieceWriter, kind: number): void {
	R[3] = R[7] * R[11] - R[8] * R[10];
	R[4] = R[8] * R[9] - R[6] * R[11];
	R[5] = R[6] * R[10] - R[7] * R[9];
	R[12] = ink[THICK];
	out.add(R, 0, ink, kind | WEDGE);
}

/**
 * A triangle, as thick as `ink` says about its own plane: one wedge where it has a right
 * angle or nearly, two either side of its height where it has not.
 */
export function triangle(
	out: PieceWriter,
	P: Float64Array,
	A: number,
	B: number,
	C: number,
	kind: number,
): void {
	// `a` its widest corner, across from its longest side; `b` the further of the others from it.
	const across = farApart(P, B, C);
	const next = farApart(P, C, A);
	const last = farApart(P, A, B);
	let a = C;
	let b = A;
	let d = B;
	let ab = next;
	let ad = across;
	if (across >= next - TIE && across >= last - TIE) {
		a = A;
		b = B;
		d = C;
		ab = last;
		ad = next;
	} else if (next >= last - TIE) {
		a = B;
		b = C;
		d = A;
		ab = across;
		ad = last;
	}
	if (ab < ad - TIE) {
		const was = b;
		b = d;
		d = was;
		ab = ad;
	}
	const ux = P[b] - P[a];
	const uy = P[b + 1] - P[a + 1];
	const uz = P[b + 2] - P[a + 2];
	const wx = P[d] - P[a];
	const wy = P[d + 1] - P[a + 1];
	const wz = P[d + 2] - P[a + 2];
	// Square to it, as long as twice its area.
	const nx = wy * uz - wz * uy;
	const ny = wz * ux - wx * uz;
	const nz = wx * uy - wy * ux;
	const area = Math.sqrt(nx * nx + ny * ny + nz * nz);
	if (area < 1e-6) return;
	const along = (wx * ux + wy * uy + wz * uz) / ab;
	if (Math.abs(along) <= slack(ink[THICK])) {
		// Its right angle at `a`, one side along `ab`: made just large enough to hold `d`.
		const up = area / ab;
		if (up < LEAST) return;
		R[9] = -ux / ab;
		R[10] = -uy / ab;
		R[11] = -uz / ab;
		R[6] = (wx + R[9] * along) / up;
		R[7] = (wy + R[10] * along) / up;
		R[8] = (wz + R[11] * along) / up;
		const leans = along > 0;
		R[13] = leans ? (up * ab) / (ab - along) : up;
		R[14] = leans ? ab : ab - along;
		for (let q = 0; q < 3; q++)
			R[q] = (P[b + q] + (leans ? P[a + q] + R[6 + q] * R[13] : P[d + q])) / 2;
		wedge(out, kind);
		return;
	}
	const base = farApart(P, b, d);
	const h = area / base;
	if (h < LEAST) return;
	const zx = (P[d] - P[b]) / base;
	const zy = (P[d + 1] - P[b + 1]) / base;
	const zz = (P[d + 2] - P[b + 2]) / base;
	const w1 = Math.abs(ux * zx + uy * zy + uz * zz);
	const w2 = Math.abs(wx * zx + wy * zy + wz * zz);
	R[6] = (zy * nz - zz * ny) / area;
	R[7] = (zz * nx - zx * nz) / area;
	R[8] = (zx * ny - zy * nx) / area;
	R[13] = h;
	if (w1 > LEAST) {
		R[9] = zx;
		R[10] = zy;
		R[11] = zz;
		R[14] = w1;
		for (let q = 0; q < 3; q++) R[q] = (P[a + q] + P[b + q]) / 2;
		wedge(out, kind);
	}
	if (w2 > LEAST) {
		R[9] = -zx;
		R[10] = -zy;
		R[11] = -zz;
		R[14] = w2;
		for (let q = 0; q < 3; q++) R[q] = (P[a + q] + P[d + q]) / 2;
		wedge(out, kind);
	}
}

/** Four corners in order as two triangles, parted the shorter way across. */
export function twoTriangles(
	out: PieceWriter,
	P: Float64Array,
	a: number,
	b: number,
	c: number,
	d: number,
	kind: number,
): void {
	if (partsAC(P, a, b, c, d)) {
		triangle(out, P, a, b, c, kind);
		triangle(out, P, a, c, d, kind);
	} else {
		triangle(out, P, a, b, d, kind);
		triangle(out, P, b, c, d, kind);
	}
}

/** The parts of a `trapezoid`, added up. */
export const MIDDLE = 1;
export const LEFT = 2;
export const RIGHT = 4;
export const WHOLE = MIDDLE | LEFT | RIGHT;

/** Words of a flat shape: its middle, the two axes in its plane, its height, and where each side of it starts and ends. */
export const FLAT_WORDS = 14;

/**
 * A flat shape with two sides along U, `h` apart along V: the lower from l0
 * to r0, the upper from l1 to r1. A block, and a wedge at each end that
 * slants. False, and nothing made, where no block fits between the ends.
 * `F` holds it at `f`: the middle, U and V, then h, l0, r0, l1 and r1.
 */
export function trapezoid(
	out: PieceWriter,
	F: Float64Array,
	f: number,
	kind: number,
	what: number,
): boolean {
	const h = F[f + 9];
	const l0 = F[f + 10];
	const r0 = F[f + 11];
	const l1 = F[f + 12];
	const r1 = F[f + 13];
	let l = Math.max(l0, l1);
	let r = Math.min(r0, r1);
	if (r - l < -1e-6 || h < LEAST) return false;
	const most = slack(ink[THICK]);
	const wl = Math.abs(l0 - l1);
	const wr = Math.abs(r0 - r1);
	if (wl > most) {
		if (what & LEFT) {
			slope(F, f, l0 < l1 ? 1 : -1, 1);
			endAt(out, F, f, l - wl / 2, wl, kind);
		}
	} else l -= wl;
	if (wr > most) {
		if (what & RIGHT) {
			slope(F, f, r0 > r1 ? 1 : -1, -1);
			endAt(out, F, f, r + wr / 2, wr, kind);
		}
	} else r += wr;
	if (what & MIDDLE && r - l > LEAST) {
		const at = (l + r) / 2;
		for (let q = 0; q < 3; q++) {
			R[q] = F[f + q] + F[f + 3 + q] * at;
			R[3 + q] = F[f + 3 + q];
			R[6 + q] = F[f + 6 + q];
		}
		R[9] = R[4] * R[8] - R[5] * R[7];
		R[10] = R[5] * R[6] - R[3] * R[8];
		R[11] = R[3] * R[7] - R[4] * R[6];
		R[12] = r - l;
		R[13] = h;
		R[14] = ink[THICK];
		out.add(R, 0, ink, kind);
	}
	return true;
}

const FX = new Float64Array(4);
const FY = new Float64Array(4);

/**
 * Four corners in order as a flat shape with its two sides from `a` to `b`
 * and from `d` to `c`, written at the start of `F`. How many of its ends
 * slant, or -1 where it is not one: not flat enough, or those sides not along
 * each other.
 */
function flatten(P: Float64Array, a: number, b: number, c: number, d: number): number {
	FC[0] = a;
	FC[1] = b;
	FC[2] = c;
	FC[3] = d;
	const F = FLATTENED;
	let across = 0;
	let up = 0;
	let along = 0;
	for (let q = 0; q < 3; q++) {
		F[q] = (P[a + q] + P[b + q] + P[c + q] + P[d + q]) / 4;
		F[3 + q] = P[b + q] - P[a + q] + (P[c + q] - P[d + q]);
		F[6 + q] = P[d + q] - P[a + q] + (P[c + q] - P[b + q]);
		across += F[3 + q] ** 2;
	}
	across = Math.sqrt(across);
	if (across < 1e-4) return -1;
	for (let q = 0; q < 3; q++) {
		F[3 + q] /= across;
		along += F[6 + q] * F[3 + q];
	}
	for (let q = 0; q < 3; q++) {
		F[6 + q] -= F[3 + q] * along;
		up += F[6 + q] ** 2;
	}
	up = Math.sqrt(up);
	if (up < 1e-4) return -1;
	for (let q = 0; q < 3; q++) F[6 + q] /= up;
	const zx = F[4] * F[8] - F[5] * F[7];
	const zy = F[5] * F[6] - F[3] * F[8];
	const zz = F[3] * F[7] - F[4] * F[6];
	const thick = ink[THICK];
	for (let k = 0; k < 4; k++) {
		const x = P[FC[k]] - F[0];
		const y = P[FC[k] + 1] - F[1];
		const z = P[FC[k] + 2] - F[2];
		if (Math.abs(x * zx + y * zy + z * zz) > thick * FLAT) return -1;
		FX[k] = x * F[3] + y * F[4] + z * F[5];
		FY[k] = x * F[6] + y * F[7] + z * F[8];
	}
	const little = slack(thick);
	if (Math.abs(FY[0] - FY[1]) > little || Math.abs(FY[2] - FY[3]) > little) return -1;
	if (FY[3] - FY[0] < LEAST || FY[2] - FY[1] < LEAST) return -1;
	const low = Math.min(FY[0], FY[1]);
	const high = Math.max(FY[2], FY[3]);
	const left = (FX[3] - FX[0]) / (FY[3] - FY[0]);
	const right = (FX[2] - FX[1]) / (FY[2] - FY[1]);
	for (let q = 0; q < 3; q++) F[q] += (F[6 + q] * (low + high)) / 2;
	F[9] = high - low;
	F[10] = FX[0] + (low - FY[0]) * left;
	F[11] = FX[1] + (low - FY[1]) * right;
	F[12] = FX[3] + (high - FY[3]) * left;
	F[13] = FX[2] + (high - FY[2]) * right;
	if (Math.min(F[11], F[13]) - Math.max(F[10], F[12]) < -1e-6) return -1;
	return Number(Math.abs(F[10] - F[12]) > little) + Number(Math.abs(F[11] - F[13]) > little);
}
const FC = new Int32Array(4);
const FLATTENED = new Float64Array(FLAT_WORDS);

/**
 * A facet of a skin, its four corners in order: met exactly in as few pieces
 * as it can be, one where it is square, two or three where two of its sides
 * are along each other, else two triangles.
 */
export function facet(
	out: PieceWriter,
	P: Float64Array,
	a: number,
	b: number,
	c: number,
	d: number,
	kind: number,
): void {
	const one = flatten(P, a, b, c, d);
	if (one !== 0) {
		const other = flatten(P, b, c, d, a);
		if (other < 0 || (one > 0 && one <= other)) {
			if (one < 0 || flatten(P, a, b, c, d) < 0) {
				twoTriangles(out, P, a, b, c, d, kind);
				return;
			}
		}
	}
	trapezoid(out, FLATTENED, 0, kind, WHOLE);
}

/** Turns the wedge in `R` to one end of a trapezoid: standing on its lower side, or its upper, and facing in. */
function slope(F: Float64Array, f: number, low: 1 | -1, facing: 1 | -1): void {
	for (let q = 0; q < 3; q++) {
		R[6 + q] = F[f + 6 + q] * low;
		R[9 + q] = F[f + 3 + q] * facing;
	}
}

/** Adds that wedge, `w` wide about `at`. */
function endAt(
	out: PieceWriter,
	F: Float64Array,
	f: number,
	at: number,
	w: number,
	kind: number,
): void {
	for (let q = 0; q < 3; q++) R[q] = F[f + q] + F[f + 3 + q] * at;
	R[13] = F[f + 9];
	R[14] = w;
	wedge(out, kind);
}

/** Words of a plate: its middle, its axes X, Y and Z, and its size. */
export const PLATE_WORDS = 15;

/** Whether the point `p` of `P` is inside the plate at `e` of `L`. */
export function inside(L: Float64Array, e: number, P: Float64Array, p: number): boolean {
	const x = P[p] - L[e];
	const y = P[p + 1] - L[e + 1];
	const z = P[p + 2] - L[e + 2];
	return (
		Math.abs(x * L[e + 3] + y * L[e + 4] + z * L[e + 5]) <= L[e + 12] / 2 + NEAR &&
		Math.abs(x * L[e + 6] + y * L[e + 7] + z * L[e + 8]) <= L[e + 13] / 2 + NEAR &&
		Math.abs(x * L[e + 9] + y * L[e + 10] + z * L[e + 11]) <= L[e + 14] / 2 + NEAR
	);
}

/** How many times `covered` halves a triangle, and the corners of those halved: nine words each, after the first. */
const DEEP = 3;
const halves = new Float64Array(9 * (DEEP + 1));

/** The plates a triangle may be in: where each starts in the array `covered` is given. */
export const around = new Int32Array(9);

function heldBySome(L: Float64Array, plates: number, p: number): boolean {
	for (let i = 0; i < plates; i++) if (inside(L, around[i], halves, p)) return true;
	return false;
}

function held(
	L: Float64Array,
	plates: number,
	a: number,
	b: number,
	c: number,
	deep: number,
): boolean {
	for (let i = 0; i < plates; i++) {
		const e = around[i];
		if (inside(L, e, halves, a) && inside(L, e, halves, b) && inside(L, e, halves, c)) return true;
	}
	if (deep > DEEP) return false;
	if (!heldBySome(L, plates, a) || !heldBySome(L, plates, b) || !heldBySome(L, plates, c))
		return false;
	const m = deep * 9;
	for (let q = 0; q < 3; q++) {
		halves[m + q] = (halves[b + q] + halves[c + q]) / 2;
		halves[m + 3 + q] = (halves[c + q] + halves[a + q]) / 2;
		halves[m + 6 + q] = (halves[a + q] + halves[b + q]) / 2;
	}
	return (
		held(L, plates, m, m + 3, m + 6, deep + 1) &&
		held(L, plates, a, m + 3, m + 6, deep + 1) &&
		held(L, plates, m, b, m + 6, deep + 1) &&
		held(L, plates, m, m + 3, c, deep + 1)
	);
}

/**
 * Whether all of a triangle is inside the first `plates` of `around`, one or
 * another. A plate has no hollows, so three corners in one say it of all
 * between them; a triangle not settled so is halved, three times at most, and
 * then taken as not covered.
 */
export function covered(
	L: Float64Array,
	plates: number,
	P: Float64Array,
	a: number,
	b: number,
	c: number,
): boolean {
	for (let q = 0; q < 3; q++) {
		halves[q] = P[a + q];
		halves[3 + q] = P[b + q];
		halves[6 + q] = P[c + q];
	}
	return held(L, plates, 0, 3, 6, 1);
}

/** Whether all of the two triangles of four corners is. */
export const allCovered = (
	L: Float64Array,
	plates: number,
	P: Float64Array,
	a: number,
	b: number,
	c: number,
	d: number,
): boolean =>
	partsAC(P, a, b, c, d)
		? covered(L, plates, P, a, b, c) && covered(L, plates, P, a, c, d)
		: covered(L, plates, P, a, b, d) && covered(L, plates, P, b, c, d);

/** How thick what fills between plates `thick` thick is, for corners `warp` off its plane. */
export const lining = (thick: number, warp: number): number =>
	Math.max(0.05, Math.min(0.16, thick * 0.6), 2 * warp + 0.01);
