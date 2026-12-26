/**
 * A small picture of pieces, drawn here without a graphics card: for a brush
 * in a list, where a page would otherwise need a renderer for each.
 *
 * Every face of a piece is a flat patch, so a picture is patches filled in the
 * order they come with the nearest kept, then lit once for each dot. It is
 * drawn larger and evened out, so that its edges are smooth.
 */

import {
	BALL,
	CYLINDER,
	FORM,
	PIECE_COLOUR,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	type PieceWriter,
	WEDGE,
} from "./pieces.js";
import type { Vec } from "./recipe.js";

export interface PictureView {
	/** The way from what is seen to the eye, and the way that is up. */
	to?: Vec;
	up?: Vec;
	/** The way to the sun. */
	sun?: Vec;
	/** Whether pieces throw shadows on each other. */
	shadow?: boolean;
	/** Dots left round what is seen, and how many times larger it is drawn before it is evened out. */
	margin?: number;
	fine?: 1 | 2 | 3;
	/** How many of the first pieces are to be seen whole: the rest, a ground, may run past the edges. */
	fit?: number;
	/** What is in the middle, and how many dots a stud is, in place of all of it being seen. */
	middle?: Vec;
	per?: number;
	/** How many flat sides a cylinder is drawn with. */
	sides?: number;
}

/** What a patch is filled as: all of it, the half under its slant, or the round in it. */
const FULL = 0;
const HALF = 1;
const ROUND = 2;

/** Dots, how near each is, and which patch it shows. */
class Sheet {
	near = new Float32Array(0);
	patch = new Int32Array(0);
	w = 0;
	h = 0;

	size(w: number, h: number): void {
		this.w = w;
		this.h = h;
		if (this.near.length < w * h) {
			this.near = new Float32Array(w * h);
			this.patch = new Int32Array(w * h);
		}
		this.near.fill(-1e9, 0, w * h);
		this.patch.fill(-1, 0, w * h);
	}
}

/** A patch as a sheet has it: its middle and its two half sides, each as right, down and near. */
const C = new Float64Array(3);
const U = new Float64Array(3);
const V = new Float64Array(3);

/** Fills the patch in `C`, `U` and `V`, leaving `number` where it is the nearest. */
function fill(on: Sheet, kind: number, number: number): void {
	const { w, h, near, patch } = on;
	const ex = Math.abs(U[0]) + Math.abs(V[0]);
	const ey = Math.abs(U[1]) + Math.abs(V[1]);
	const x0 = Math.max(0, Math.ceil(C[0] - ex - 0.5));
	const x1 = Math.min(w - 1, Math.floor(C[0] + ex - 0.5));
	const y0 = Math.max(0, Math.ceil(C[1] - ey - 0.5));
	const y1 = Math.min(h - 1, Math.floor(C[1] + ey - 0.5));
	if (x0 > x1 || y0 > y1) return;
	const area = U[0] * V[1] - U[1] * V[0];
	if (Math.abs(area) < 1e-9) return;
	// How far along each side a dot is, and how that changes to the right and down.
	const ax = V[1] / area;
	const ay = -V[0] / area;
	const bx = -U[1] / area;
	const by = U[0] / area;
	const deep = U[2] * ax + V[2] * bx;
	for (let y = y0; y <= y1; y++) {
		const dy = y + 0.5 - C[1];
		const dx = x0 + 0.5 - C[0];
		let a = ax * dx + ay * dy;
		let b = bx * dx + by * dy;
		let z = C[2] + U[2] * a + V[2] * b;
		let o = y * w + x0;
		for (let x = x0; x <= x1; x++, o++, a += ax, b += bx, z += deep) {
			if (a < -1 || a > 1 || b < -1 || b > 1 || z <= near[o]) continue;
			if (kind === HALF ? a + b > 0 : kind === ROUND && a * a + b * b > 1) continue;
			near[o] = z;
			patch[o] = number;
		}
	}
}

/** Fills a ball `r` dots across from its middle at `C`. */
function fillBall(on: Sheet, r: number, number: number): void {
	const { w, h, near, patch } = on;
	const y1 = Math.min(h - 1, Math.floor(C[1] + r - 0.5));
	for (let y = Math.max(0, Math.ceil(C[1] - r - 0.5)); y <= y1; y++) {
		const dy = y + 0.5 - C[1];
		const half = r * r - dy * dy;
		if (half <= 0) continue;
		const reach = Math.sqrt(half);
		const x1 = Math.min(w - 1, Math.floor(C[0] + reach - 0.5));
		for (let x = Math.max(0, Math.ceil(C[0] - reach - 0.5)); x <= x1; x++) {
			const dx = x + 0.5 - C[0];
			const z = C[2] + Math.sqrt(Math.max(0, half - dx * dx));
			const o = y * w + x;
			if (z <= near[o]) continue;
			near[o] = z;
			patch[o] = number;
		}
	}
}

const unit = (v: readonly number[]): Vec => {
	const l = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2) || 1;
	return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: readonly number[], b: readonly number[]): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];

/** Where the world is on a sheet: its ways right, down and near, what is taken from each, and dots a stud. */
interface Eye {
	rows: [Vec, Vec, Vec];
	from: Vec;
	per: number;
}

/** An eye that looks from `to` and sees the first `fit` pieces whole in `w` by `h`, `margin` in from its edges. */
function eyeFor(
	p: PieceWriter,
	fit: number,
	to: Vec,
	up: Vec,
	[w, h, margin]: readonly [number, number, number],
): Eye {
	const near = unit(to);
	const right = unit(cross(up, near));
	const rows: [Vec, Vec, Vec] = [right, cross(right, near), near];
	const low: Vec = [1e9, 1e9, 1e9];
	const high: Vec = [-1e9, -1e9, -1e9];
	const { data } = p;
	for (let i = 0; i < fit; i++) {
		const o = i * PIECE_STRIDE;
		const size = o + PIECE_SIZE;
		const isBall = (p.kinds[i] & FORM) === BALL;
		for (let k = 0; k < 3; k++) {
			const r = rows[k];
			const m = o + PIECE_MIDDLE;
			const middle = r[0] * data[m] + r[1] * data[m + 1] + r[2] * data[m + 2];
			let half = isBall ? data[size] : 0;
			for (let j = 0; j < 3 && !isBall; j++) {
				const a = o + j * 3;
				half += Math.abs(r[0] * data[a] + r[1] * data[a + 1] + r[2] * data[a + 2]) * data[size + j];
			}
			low[k] = Math.min(low[k], middle - half / 2);
			high[k] = Math.max(high[k], middle + half / 2);
		}
	}
	const per = Math.min(
		(w - 2 * margin) / Math.max(high[0] - low[0], 1e-3),
		(h - 2 * margin) / Math.max(high[1] - low[1], 1e-3),
	);
	return {
		rows,
		from: [
			(low[0] + high[0]) / 2 - w / 2 / per,
			(low[1] + high[1]) / 2 - h / 2 / per,
			(low[2] + high[2]) / 2,
		],
		per,
	};
}

/** Each patch's way out, and the piece it is of; for a ball its middle, and one less than minus that. */
let ways = new Float32Array(0);
let owners = new Int32Array(0);
let patches = 0;

function patchOf(x: number, y: number, z: number, owner: number): number {
	if (patches === owners.length) {
		const n = Math.max(1024, patches * 2);
		const more = new Float32Array(n * 3);
		more.set(ways);
		ways = more;
		const whose = new Int32Array(n);
		whose.set(owners);
		owners = whose;
	}
	ways[patches * 3] = x;
	ways[patches * 3 + 1] = y;
	ways[patches * 3 + 2] = z;
	owners[patches] = owner;
	return patches++;
}

/**
 * The faces of each kind of piece, in its half axes: the middle of each, one
 * half side and the other, in the order that has them face outwards, and what
 * it is filled as.
 */
type Face = readonly [middle: Vec, one: Vec, other: Vec, kind: number];
const X: Vec = [1, 0, 0];
const Y: Vec = [0, 1, 0];
const Z: Vec = [0, 0, 1];
const back = ([x, y, z]: Vec): Vec => [-x, -y, -z];
const BLOCK_FACES: readonly Face[] = [
	[X, Y, Z, FULL],
	[back(X), Z, Y, FULL],
	[Y, Z, X, FULL],
	[back(Y), X, Z, FULL],
	[Z, X, Y, FULL],
	[back(Z), Y, X, FULL],
];
/** Full height at +Z, falling to nothing at -Z. */
const WEDGE_FACES: readonly Face[] = [
	[back(Y), X, Z, FULL],
	[Z, X, Y, FULL],
	[[0, 0, 0], [0, 1, 1], X, FULL],
	[X, Y, back(Z), HALF],
	[back(X), back(Z), Y, HALF],
];
const cylinderFaces = (sides: number): Face[] => {
	const half = Math.PI / sides;
	const c = Math.cos(half);
	const s = Math.sin(half);
	return [
		[X, Y, Z, ROUND],
		[back(X), Z, Y, ROUND],
		...Array.from({ length: sides }, (_, k): Face => {
			const y = Math.cos(2 * half * k);
			const z = Math.sin(2 * half * k);
			return [[0, y * c, z * c], [0, -z * s, y * s], X, FULL];
		}),
	];
};
const rounds = new Map<number, Face[]>();

const H = new Float64Array(9);
/** Draws every piece on `sheet` as `eye` sees it. */
function lay(p: PieceWriter, sheet: Sheet, { rows, from, per }: Eye, sides: number): void {
	const { data, kinds } = p;
	patches = 0;
	const near = rows[2];
	let round = rounds.get(sides);
	if (!round) {
		round = cylinderFaces(sides);
		rounds.set(sides, round);
	}
	for (let i = 0; i < p.count; i++) {
		const o = i * PIECE_STRIDE;
		const kind = kinds[i] & FORM;
		const m = o + PIECE_MIDDLE;
		if (kind === BALL) {
			for (let k = 0; k < 3; k++) {
				const r = rows[k];
				C[k] = (r[0] * data[m] + r[1] * data[m + 1] + r[2] * data[m + 2] - from[k]) * per;
			}
			const number = patchOf(data[m], data[m + 1], data[m + 2], -1 - i);
			fillBall(sheet, (data[o + PIECE_SIZE] / 2) * per, number);
			continue;
		}
		for (let j = 0; j < 3; j++)
			for (let k = 0; k < 3; k++)
				H[j * 3 + k] = (data[o + j * 3 + k] * data[o + PIECE_SIZE + j]) / 2;
		const faces = kind === CYLINDER ? round : kind === WEDGE ? WEDGE_FACES : BLOCK_FACES;
		for (let f = 0; f < faces.length; f++) {
			const [c, a, b, how] = faces[f];
			const x1 = H[0] * a[0] + H[3] * a[1] + H[6] * a[2];
			const y1 = H[1] * a[0] + H[4] * a[1] + H[7] * a[2];
			const z1 = H[2] * a[0] + H[5] * a[1] + H[8] * a[2];
			const x2 = H[0] * b[0] + H[3] * b[1] + H[6] * b[2];
			const y2 = H[1] * b[0] + H[4] * b[1] + H[7] * b[2];
			const z2 = H[2] * b[0] + H[5] * b[1] + H[8] * b[2];
			const nx = y1 * z2 - z1 * y2;
			const ny = z1 * x2 - x1 * z2;
			const nz = x1 * y2 - y1 * x2;
			if (nx * near[0] + ny * near[1] + nz * near[2] <= 0) continue;
			const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
			const px = data[m] + H[0] * c[0] + H[3] * c[1] + H[6] * c[2];
			const py = data[m + 1] + H[1] * c[0] + H[4] * c[1] + H[7] * c[2];
			const pz = data[m + 2] + H[2] * c[0] + H[5] * c[1] + H[8] * c[2];
			for (let k = 0; k < 3; k++) {
				const r = rows[k];
				C[k] = (r[0] * px + r[1] * py + r[2] * pz - from[k]) * per;
				U[k] = (r[0] * x1 + r[1] * y1 + r[2] * z1) * per;
				V[k] = (r[0] * x2 + r[1] * y2 + r[2] * z2) * per;
			}
			fill(sheet, how, patchOf(nx / l, ny / l, nz / l, i));
		}
	}
}

const seen = new Sheet();
const lit = new Sheet();
let large = new Float32Array(0);
/** Each piece's colour as light. */
let tints = new Float32Array(0);

/** Light from 0 to 1, as a screen has it. */
const SCREEN = Uint8ClampedArray.from({ length: 1025 }, (_, i) =>
	Math.round((i / 1024) ** (1 / 2.2) * 255),
);
const screen = (light: number) => SCREEN[Math.min(1024, (light * 1024) | 0)];

/** The pieces in `p` as `width` by `height` dots of red, green, blue and how solid; clear where there are none. */
export function drawPieces(
	p: PieceWriter,
	width: number,
	height: number,
	view: PictureView = {},
): Uint8ClampedArray<ArrayBuffer> {
	const { to = [0.2, 0.55, 1], up = Y, sun = [-0.5, 0.8, 0.6], shadow = true } = view;
	const { margin = 2, fine = 2, sides = 12 } = view;
	const out = new Uint8ClampedArray(width * height * 4);
	if (!p.count) return out;
	const fit = Math.min(view.fit || p.count, p.count);
	const w = width * fine;
	const h = height * fine;
	const S = unit(sun);
	const eye = eyeFor(p, fit, to, up, [w, h, margin * fine]);
	const { middle, per } = view;
	if (middle && per) {
		eye.per = per * fine;
		eye.from = eye.rows.map((r, k) => {
			const at = r[0] * middle[0] + r[1] * middle[1] + r[2] * middle[2];
			return k < 2 ? at - [w, h][k] / 2 / eye.per : at;
		}) as Vec;
	}
	let shade: Eye | null = null;
	if (shadow) {
		const across = Math.min(900, Math.round(Math.max(w, h) * 0.75));
		lit.size(across, across);
		shade = eyeFor(p, fit, S, Math.abs(S[1]) > 0.95 ? X : Y, [across, across, 2]);
		lay(p, lit, shade, sides);
	}
	seen.size(w, h);
	lay(p, seen, eye, sides);
	if (large.length < w * h * 4) large = new Float32Array(w * h * 4);
	large.fill(0, 0, w * h * 4);
	const { data } = p;
	if (tints.length < p.count * 3) tints = new Float32Array(p.count * 6);
	for (let i = 0; i < p.count; i++)
		for (let q = 0; q < 3; q++) tints[i * 3 + q] = data[i * PIECE_STRIDE + PIECE_COLOUR + q] ** 2.2;
	const [R, D, N] = eye.rows;
	for (let y = 0, o = 0; y < h; y++)
		for (let x = 0; x < w; x++, o++) {
			const q = o * 4;
			const k = seen.patch[o];
			if (k < 0) continue;
			// Where it is in the world.
			const r = (x + 0.5) / eye.per + eye.from[0];
			const d = (y + 0.5) / eye.per + eye.from[1];
			const n = seen.near[o] / eye.per + eye.from[2];
			const px = R[0] * r + D[0] * d + N[0] * n;
			const py = R[1] * r + D[1] * d + N[1] * n;
			const pz = R[2] * r + D[2] * d + N[2] * n;
			let nx = ways[k * 3];
			let ny = ways[k * 3 + 1];
			let nz = ways[k * 3 + 2];
			let i = owners[k];
			if (i < 0) {
				i = -1 - i;
				const by = 2 / data[i * PIECE_STRIDE + PIECE_SIZE];
				nx = (px - nx) * by;
				ny = (py - ny) * by;
				nz = (pz - nz) * by;
			}
			let bright = Math.max(0, nx * S[0] + ny * S[1] + nz * S[2]);
			if (shade && bright > 0) {
				const [A, B, F] = shade.rows;
				const a = Math.floor((A[0] * px + A[1] * py + A[2] * pz - shade.from[0]) * shade.per);
				const b = Math.floor((B[0] * px + B[1] * py + B[2] * pz - shade.from[1]) * shade.per);
				const c = (F[0] * px + F[1] * py + F[2] * pz - shade.from[2]) * shade.per;
				if (a >= 0 && b >= 0 && a < lit.w && b < lit.h)
					if (lit.near[b * lit.w + a] > c + 1 + 1.2 / (bright + 0.15)) bright = 0;
			}
			const sky = 0.3 + 0.16 * ny;
			large[q] = tints[i * 3] * (bright * 0.86 + sky * 0.95);
			large[q + 1] = tints[i * 3 + 1] * (bright * 0.8 + sky);
			large[q + 2] = tints[i * 3 + 2] * (bright * 0.7 + sky * 1.12);
			large[q + 3] = 1;
		}
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			let r = 0;
			let g = 0;
			let b = 0;
			let a = 0;
			for (let j = 0; j < fine; j++)
				for (let i = 0; i < fine; i++) {
					const q = ((y * fine + j) * w + x * fine + i) * 4;
					r += large[q];
					g += large[q + 1];
					b += large[q + 2];
					a += large[q + 3];
				}
			if (!a) continue;
			const o = (y * width + x) * 4;
			out[o] = screen(r / a);
			out[o + 1] = screen(g / a);
			out[o + 2] = screen(b / a);
			out[o + 3] = Math.round((a * 255) / (fine * fine));
		}
	return out;
}
