/**
 * A stack of rings with cloth between them: a net of points, and a flat piece
 * between each four of them.
 *
 * 'plates' lays a flat plate wherever one fits. Where the cloth turns, flares
 * or folds too much within one, blocks and wedges are cut to it, and where a
 * corner still shows between plates it is filled from behind. 'fitted' cuts
 * all of it. 'loose' lays plates everywhere, corners flying.
 */

import { Bend, chance, clamp, colourAt, RAD, stepsOn, valueAt } from "./along.js";
import {
	allCovered,
	around,
	covered,
	FLAT,
	FLAT_WORDS,
	farApart,
	ink,
	inside,
	LEAST,
	LEFT,
	lining,
	PLATE_WORDS,
	RIGHT,
	slack,
	THICK,
	trapezoid,
	twoTriangles,
	WHOLE,
} from "./cut.js";
import { layOutline, outlineSteps } from "./outline.js";
import { BLOCK, LINING, type PieceWriter } from "./pieces.js";
import type { Ring, RingsShape } from "./recipe.js";

/** The net a stack makes: `rows` + 1 rings of `n` points, three words each, from the top down. */
export interface Net {
	points: Float64Array<ArrayBuffer>;
	n: number;
	rows: number;
	/** How far down the stack each ring of it is, 0 to 1, by height and by rings: those are evenly apart in that. */
	down: Float64Array<ArrayBuffer>;
	steps: Float64Array<ArrayBuffer>;
	/** How each ring is tilted as it is drawn, from the top down; null where none is. */
	tilts: [number, number][] | null;
}

const net: Net = {
	points: new Float64Array(0),
	n: 0,
	rows: 0,
	down: new Float64Array(0),
	steps: new Float64Array(0),
	tilts: null,
};
let laid = new Float64Array(0);
const bend = new Bend();

/** `array`, or a larger one: what was in it is not kept. */
const roomy = (array: Float64Array<ArrayBuffer>, words: number): Float64Array<ArrayBuffer> =>
	array.length >= words ? array : new Float64Array(Math.ceil(words * 1.5));

/** How near the cloth between two rings may come to turning back on itself, of how far apart they are. */
const TURNS_BACK = 0.15;
/** A smooth line goes past a point and back where it comes to that this many times steeper than the way there is. */
const STEEPEST = 3;

/** Places on four rings, one after another down a stack, the two between them first as they would be tilted alike. */
const T = new Float64Array(18);

/** The point `k` of ring `i`, as it is once that is tilted by `tilt`: into `T` at `o`. `laid` has the outlines, `n` points each. */
function tiltInto(
	rings: readonly Ring[],
	i: number,
	n: number,
	k: number,
	tilt: readonly number[],
	o: number,
): void {
	const ring = rings[i];
	const turn = (ring.turn ?? 0) * RAD;
	const lx = laid[(i * n + k) * 2] * ring.rx;
	const lz = laid[(i * n + k) * 2 + 1] * ring.rz;
	const x = lx * Math.cos(turn) + lz * Math.sin(turn);
	const z = lz * Math.cos(turn) - lx * Math.sin(turn);
	const l = Math.hypot(tilt[0], tilt[1]);
	const ax = l ? tilt[0] / l : 1;
	const az = l ? tilt[1] / l : 0;
	const on = x * ax + z * az;
	const off = z * ax - x * az;
	T[o] = ring.x + ax * on - az * off * Math.cos(l * RAD);
	T[o + 1] = ring.y - off * Math.sin(l * RAD);
	T[o + 2] = ring.z + az * on + ax * off * Math.cos(l * RAD);
}

/** How steeply a smooth line comes to either of two places from one before them and one after, of the way between those two. */
function steepness(before: number, from: number, to: number, after: number, way: number): number {
	let between = 0;
	let start = 0;
	let end = 0;
	for (let q = 0; q < 3; q++) {
		const d = T[way + 3 + q] - T[way + q];
		between += (T[to + q] - T[from + q]) * d;
		start += ((T[to + q] - T[before + q]) * d) / 2;
		end += ((T[after + q] - T[from + q]) * d) / 2;
	}
	return Math.max(start, end) / Math.max(between, 1e-9);
}

/**
 * How far each ring is tilted, so that none cuts through the next: two that
 * would are drawn towards the tilt half way between them until the cloth
 * between runs on from one to the other all the way round. Null where none is
 * tilted at all.
 */
function heldApart(rings: readonly Ring[], n: number): [number, number][] | null {
	if (!rings.some((ring) => ring.tilt)) return null;
	const tilts = rings.map((ring): [number, number] => (ring.tilt ? [...ring.tilt] : [0, 0]));
	const step = Math.max(1, Math.floor(n / 24));
	const last = rings.length - 1;
	const clear = (
		i: number,
		half: readonly number[],
		a: readonly number[],
		b: readonly number[],
	) => {
		const before = rings[i].sharp ? i : Math.max(0, i - 1);
		const after = rings[i + 1].sharp ? i + 1 : Math.min(last, i + 2);
		for (let k = 0; k < n; k += step) {
			tiltInto(rings, i, n, k, half, 0);
			tiltInto(rings, i + 1, n, k, half, 3);
			tiltInto(rings, i, n, k, a, 6);
			tiltInto(rings, i + 1, n, k, b, 9);
			tiltInto(rings, before, n, k, before === i ? a : tilts[before], 12);
			tiltInto(rings, after, n, k, after === i + 1 ? b : tilts[after], 15);
			let was = 0;
			let now = 0;
			for (let q = 0; q < 3; q++) {
				was += (T[3 + q] - T[q]) ** 2;
				now += (T[3 + q] - T[q]) * (T[9 + q] - T[6 + q]);
			}
			if (was < 1e-6) continue;
			if (now < was * TURNS_BACK) return false;
			const steep = steepness(12, 6, 9, 15, 0);
			// Rings that far from evenly apart do that untilted too, and then it is not the tilt's doing.
			if (steep > STEEPEST && steep > steepness(12, 0, 3, 15, 0) * 1.1) return false;
		}
		return true;
	};
	for (let pass = 0; pass < 3; pass++)
		for (let i = 0; i + 1 < rings.length; i++) {
			const [a, b] = [tilts[i], tilts[i + 1]];
			const half = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
			if (clear(i, half, a, b)) continue;
			const part = (one: readonly number[], k: number): [number, number] => [
				half[0] + (one[0] - half[0]) * k,
				half[1] + (one[1] - half[1]) * k,
			];
			let low = 0;
			let high = 1;
			for (let k = 0; k < 12; k++) {
				const mid = (low + high) / 2;
				if (clear(i, half, part(a, mid), part(b, mid))) low = mid;
				else high = mid;
			}
			tilts[i] = part(a, low);
			tilts[i + 1] = part(b, low);
		}
	return tilts;
}

/**
 * The net of `f`, good until the next is asked for. It has as many rows as
 * the style says, and points enough round it to keep every outline's corners.
 * Chance moves the points rather than the pieces, so what they bound still
 * meets.
 */
export function ringNet(f: RingsShape): Net {
	const { s } = f;
	const curves = s.curves ?? {};
	const rings = [...f.rings].sort((a, b) => b.y - a.y);
	const most = Math.max(...rings.map((ring) => outlineSteps(ring.o)));
	const want = Math.max(3, Math.round(s.sides) * 2);
	// Even all the way round, so that folds go in and out.
	const n = most > 1 ? most * Math.max(1, Math.round(want / most)) : want + (want % 2);
	const creases = rings.flatMap(({ sharp }, i) =>
		sharp && i > 0 && i < rings.length - 1 ? [i / (rings.length - 1)] : [],
	);
	const rows = Math.max(Math.round(s.rows), creases.length + 1);
	// A row on each crease, so that it is not cut off.
	net.steps = roomy(net.steps, rows + 1);
	const { steps } = net;
	stepsOn(creases, rows, steps);
	laid = roomy(laid, rings.length * n * 2);
	rings.forEach((ring, i) => {
		layOutline(ring.o, n, laid, i * n * 2);
	});
	net.points = roomy(net.points, (rows + 1) * n * 3);
	net.down = roomy(net.down, rows + 1);
	net.n = n;
	net.rows = rows;
	const { points, down } = net;
	const top = rings[0].y;
	const tall = top - rings[rings.length - 1].y || 1;
	const creased = (i: number) => !!rings[i].sharp;
	const turned = rings.some((ring) => ring.turn);
	const tilts = heldApart(rings, n);
	net.tilts = tilts;
	for (let i = 0; i <= rows; i++) {
		const { a, b, c, d, wa, wb, wc, wd } = bend.at(rings.length, steps[i], creased);
		const A = rings[a];
		const B = rings[b];
		const C = rings[c];
		const D = rings[d];
		const mid = (key: keyof Pick<Ring, "x" | "y" | "z">) =>
			A[key] * wa + B[key] * wb + C[key] * wc + D[key] * wd;
		const mx = mid("x");
		const my = mid("y");
		const mz = mid("z");
		const h = clamp((top - my) / tall, 0, 1);
		down[i] = h;
		const own = turned
			? (A.turn ?? 0) * wa + (B.turn ?? 0) * wb + (C.turn ?? 0) * wc + (D.turn ?? 0) * wd
			: 0;
		const turn =
			((curves.twist ? valueAt(curves.twist, h, chance(i, 21)) : s.turn * h * h) + own) * RAD;
		const ct = Math.cos(turn);
		const st = Math.sin(turn);
		// Out of level: about X and Z at once, which is about the one way between them.
		let tx = 0;
		let tz = 0;
		if (tilts) {
			tx = tilts[a][0] * wa + tilts[b][0] * wb + tilts[c][0] * wc + tilts[d][0] * wd;
			tz = tilts[a][1] * wa + tilts[b][1] * wb + tilts[c][1] * wc + tilts[d][1] * wd;
		}
		const both = Math.hypot(tx, tz);
		const ax = both ? tx / both : 1;
		const az = both ? tz / both : 0;
		const cl = Math.cos(both * RAD);
		const sl = Math.sin(both * RAD);
		const fold = s.fold * (0.3 + 0.7 * h);
		for (let k = 0; k < n; k++) {
			const at = i * n + k;
			const la = (a * n + k) * 2;
			const lb = (b * n + k) * 2;
			const lc = (c * n + k) * 2;
			const ld = (d * n + k) * 2;
			const x =
				laid[la] * A.rx * wa + laid[lb] * B.rx * wb + laid[lc] * C.rx * wc + laid[ld] * D.rx * wd;
			const z =
				laid[la + 1] * A.rz * wa +
				laid[lb + 1] * B.rz * wb +
				laid[lc + 1] * C.rz * wc +
				laid[ld + 1] * D.rz * wd;
			const drawn = curves.fold ? clamp(valueAt(curves.fold, h, chance(at, 22)), 0, 0.95) : fold;
			const wide = curves.width ? Math.max(0, valueAt(curves.width, h, chance(at, 23))) : 1;
			const m = (1 - (k % 2) * drawn) * wide;
			const px = (x * ct + z * st) * m;
			const pz = (z * ct - x * st) * m;
			// Along the way it leans about it stays; across that it goes round.
			const on = px * ax + pz * az;
			const off = pz * ax - px * az;
			points[at * 3] = mx + ax * on - az * off * cl;
			points[at * 3 + 1] = my - off * sl;
			points[at * 3 + 2] = mz + az * on + ax * off * cl;
		}
	}
	return net;
}

/** Each four points' plate and flat shape, and whether they have them: kept from one build to the next. */
let plates = new Float64Array(0);
let flats = new Float64Array(0);
let thicks = new Float64Array(0);
let tips = new Float64Array(0);
let has = new Uint8Array(0);
const PLATE = 1;
const TRAPEZOID = 2;
/** The four corners being looked at, and points found between them. */
const Q = new Float64Array(15);
const [a, b, c, d, e] = [0, 3, 6, 9, 12];
const x = new Float64Array(4);
const y = new Float64Array(4);
const hue = new Float64Array(3);
const row = new Float64Array(1);

function corners({ points, n }: Net, i: number, k: number): void {
	const l = (k + 1) % n;
	const low = (i + 1) * n;
	for (let q = 0; q < 3; q++) {
		Q[a + q] = points[(low + k) * 3 + q];
		Q[b + q] = points[(low + l) * 3 + q];
		Q[c + q] = points[(i * n + l) * 3 + q];
		Q[d + q] = points[(i * n + k) * 3 + q];
	}
}

/** `size` made to reach `most` of `at` from the middle, where a little more is enough. */
function reach(size: number, at: Float64Array, little: number): number {
	const needs =
		2 * Math.max(Math.abs(at[0]), Math.abs(at[1]), Math.abs(at[2]), Math.abs(at[3])) + 0.002;
	return needs > size && needs - size <= 2 * little ? needs : size;
}

/** Looks at the corners in `Q`: `z`'s flat shape, where they are flat, and its plate, where one fits. */
function lay(f: RingsShape, z: number): void {
	const { skin, overlap, close } = f.s;
	has[z] = 0;
	const thick = thicks[z];
	const Xx = Q[b] - Q[a] + (Q[c] - Q[d]);
	const Xy = Q[b + 1] - Q[a + 1] + (Q[c + 1] - Q[d + 1]);
	const Xz = Q[b + 2] - Q[a + 2] + (Q[c + 2] - Q[d + 2]);
	let yx = Q[d] - Q[a] + (Q[c] - Q[b]);
	let yy = Q[d + 1] - Q[a + 1] + (Q[c + 1] - Q[b + 1]);
	let yz = Q[d + 2] - Q[a + 2] + (Q[c + 2] - Q[b + 2]);
	const lx = Math.sqrt(Xx * Xx + Xy * Xy + Xz * Xz);
	const ly = Math.sqrt(yx * yx + yy * yy + yz * yz);
	if (lx < 1e-4 || ly < 1e-4) return;
	const xx = Xx / lx;
	const xy = Xy / lx;
	const xz = Xz / lx;
	const along = (yx * xx + yy * xy + yz * xz) / ly;
	const slant = Math.abs(along);
	yx = yx / ly - xx * along;
	yy = yy / ly - xy * along;
	yz = yz / ly - xz * along;
	const lv = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1;
	yx /= lv;
	yy /= lv;
	yz /= lv;
	let zx = xy * yz - xz * yy;
	let zy = xz * yx - xx * yz;
	let zz = xx * yy - xy * yx;
	const lz = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1;
	zx /= lz;
	zy /= lz;
	zz /= lz;
	const mx = (Q[a] + Q[b] + Q[c] + Q[d]) / 4;
	const my = (Q[a + 1] + Q[b + 1] + Q[c + 1] + Q[d + 1]) / 4;
	const mz = (Q[a + 2] + Q[b + 2] + Q[c + 2] + Q[d + 2]) / 4;
	let warp = 0;
	for (let q = 0; q < 4; q++) {
		const px = Q[q * 3] - mx;
		const py = Q[q * 3 + 1] - my;
		const pz = Q[q * 3 + 2] - mz;
		x[q] = px * xx + py * xy + pz * xz;
		y[q] = px * yx + py * yy + pz * yz;
		warp = Math.max(warp, Math.abs(px * zx + py * zy + pz * zz));
	}
	const little = slack(thick);
	// Flat enough, its rings side by side: where its two ends start and stop along them.
	if (
		warp <= thick * FLAT &&
		Math.abs(y[0] - y[1]) <= little &&
		Math.abs(y[2] - y[3]) <= little &&
		y[3] - y[0] > LEAST &&
		y[2] - y[1] > LEAST
	) {
		const low = Math.min(y[0], y[1]);
		const high = Math.max(y[2], y[3]);
		const left = (x[3] - x[0]) / (y[3] - y[0]);
		const right = (x[2] - x[1]) / (y[2] - y[1]);
		const at = z * FLAT_WORDS;
		const mid = (low + high) / 2;
		flats[at] = mx + yx * mid;
		flats[at + 1] = my + yy * mid;
		flats[at + 2] = mz + yz * mid;
		flats[at + 3] = xx;
		flats[at + 4] = xy;
		flats[at + 5] = xz;
		flats[at + 6] = yx;
		flats[at + 7] = yy;
		flats[at + 8] = yz;
		flats[at + 9] = high - low;
		flats[at + 10] = x[0] + (low - y[0]) * left;
		flats[at + 11] = x[1] + (low - y[1]) * right;
		flats[at + 12] = x[3] + (high - y[3]) * left;
		flats[at + 13] = x[2] + (high - y[2]) * right;
		has[z] |= TRAPEZOID;
	}
	if (skin === "fitted") return;
	const foot = farApart(Q, a, b);
	const head = farApart(Q, d, c);
	const w = Math.max(foot, head);
	const h = (farApart(Q, a, d) + farApart(Q, b, c)) / 2;
	if (skin === "plates") {
		const lean = Math.max(Math.abs(x[0] - x[3]), Math.abs(x[1] - x[2])) / 2;
		if (
			warp > thick * FLAT ||
			slant * h > w * 0.3 ||
			lean > Math.max(0.25, thick * 0.8) ||
			(w - Math.min(foot, head)) / 2 > Math.max(0.12, thick * 0.8)
		)
			return;
	}
	const ct = Math.cos(tips[z]);
	const st = Math.sin(tips[z]);
	const at = z * PLATE_WORDS;
	plates[at] = mx;
	plates[at + 1] = my;
	plates[at + 2] = mz;
	plates[at + 3] = xx;
	plates[at + 4] = xy;
	plates[at + 5] = xz;
	plates[at + 6] = yx * ct + zx * st;
	plates[at + 7] = yy * ct + zy * st;
	plates[at + 8] = yz * ct + zz * st;
	plates[at + 9] = zx * ct - yx * st;
	plates[at + 10] = zy * ct - yy * st;
	plates[at + 11] = zz * ct - yz * st;
	const across = w * 1.03 + 0.03;
	const up = h * (1 + overlap);
	plates[at + 12] = close ? reach(across, x, little) : across;
	plates[at + 13] = close ? reach(up, y, little) : up;
	plates[at + 14] = thick;
	has[z] |= PLATE;
}

/** How far off the flat shape at `z` its corners are, those in `Q`. */
function warpOf(z: number): number {
	const F = flats;
	const f = z * FLAT_WORDS;
	const nx = F[f + 4] * F[f + 8] - F[f + 5] * F[f + 7];
	const ny = F[f + 5] * F[f + 6] - F[f + 3] * F[f + 8];
	const nz = F[f + 3] * F[f + 7] - F[f + 4] * F[f + 6];
	let warp = 0;
	for (let q = 0; q < 12; q += 3)
		warp = Math.max(
			warp,
			Math.abs((Q[q] - F[f]) * nx + (Q[q + 1] - F[f + 1]) * ny + (Q[q + 2] - F[f + 2]) * nz),
		);
	return warp;
}

/** Cuts pieces to the corners in `Q`: its flat shape's, or two triangles. */
function cut(out: PieceWriter, z: number, kind: number, what: number): void {
	if (has[z] & TRAPEZOID && trapezoid(out, flats, z * FLAT_WORDS, kind, what)) return;
	twoTriangles(out, Q, a, b, c, d, kind);
}

/** The point of the side from `p` to `q` that is at `to` where they are at `from` and `end`, at the end of `Q`. */
function between(p: number, q: number, from: number, end: number, to: number): void {
	const k = clamp((to - from) / (end - from || 1), 0, 1);
	for (let i = 0; i < 3; i++) Q[e + i] = Q[p + i] + (Q[q + i] - Q[p + i]) * k;
}

/**
 * Which ends of the flat shape at `z` show past its plate: `LEFT`, `RIGHT`,
 * both or neither. `WHOLE` where it has no flat shape, or its plate leaves it
 * by its top or its foot.
 */
function showing(z: number, count: number): number {
	if (!(has[z] & TRAPEZOID)) return WHOLE;
	const p = z * PLATE_WORDS;
	for (let q = 0; q < 12; q += 3) {
		const wx = Q[q] - plates[p];
		const wy = Q[q + 1] - plates[p + 1];
		const wz = Q[q + 2] - plates[p + 2];
		const up = Math.abs(wx * plates[p + 6] + wy * plates[p + 7] + wz * plates[p + 8]);
		const off = Math.abs(wx * plates[p + 9] + wy * plates[p + 10] + wz * plates[p + 11]);
		if (up > plates[p + 13] / 2 || off > plates[p + 14] / 2) return WHOLE;
	}
	const f = z * FLAT_WORDS;
	const l0 = flats[f + 10];
	const r0 = flats[f + 11];
	const l1 = flats[f + 12];
	const r1 = flats[f + 13];
	let what = 0;
	if (!(inside(plates, p, Q, a) && inside(plates, p, Q, d))) {
		if (l0 < l1) between(a, b, l0, r0, l1);
		else between(d, c, l1, r1, l0);
		if (!covered(plates, count, Q, a, d, e)) what |= LEFT;
	}
	if (!(inside(plates, p, Q, b) && inside(plates, p, Q, c))) {
		if (r0 > r1) between(a, b, l0, r0, r1);
		else between(d, c, l1, r1, r0);
		if (!covered(plates, count, Q, b, c, e)) what |= RIGHT;
	}
	return what;
}

/** The plates beside `z`, itself first, in `around`; how many. */
function gather({ n, rows }: Net, i: number, k: number): number {
	let count = 0;
	around[count++] = (i * n + k) * PLATE_WORDS;
	for (let u = -1; u <= 1; u++)
		for (let v = -1; v <= 1; v++) {
			const r = i + u;
			if ((u === 0 && v === 0) || r < 0 || r >= rows) continue;
			const z = r * n + ((k + v + n) % n);
			if (has[z] & PLATE) around[count++] = z * PLATE_WORDS;
		}
	return count;
}

/** The pieces of a stack of rings, added to `out` in its own space. */
export function ringPieces(f: RingsShape, out: PieceWriter): void {
	const { s } = f;
	const curves = s.curves ?? {};
	const net = ringNet(f);
	const { n, rows, down } = net;
	const total = n * rows;
	plates = roomy(plates, total * PLATE_WORDS);
	flats = roomy(flats, total * FLAT_WORDS);
	thicks = roomy(thicks, total);
	tips = roomy(tips, total);
	if (has.length < total) has = new Uint8Array(Math.ceil(total * 1.5));
	for (let i = 0; i < rows; i++) {
		const h = (down[i] + down[i + 1]) / 2;
		for (let k = 0; k < n; k++) {
			const z = i * n + k;
			corners(net, i, k);
			thicks[z] = curves.thick ? Math.max(0.05, valueAt(curves.thick, h, chance(z, 25))) : s.thick;
			tips[z] = (curves.tip ? valueAt(curves.tip, h, chance(z, 24)) : s.tip) * RAD;
			lay(f, z);
		}
	}
	const colour = colourAt(s);
	const dye = (shade: number) => {
		for (let q = 0; q < 3; q++) ink[q] = hue[q] * shade;
	};
	for (let i = 0; i < rows; i++) {
		row[0] = rows > 1 ? i / (rows - 1) : 0;
		colour(row, 0, hue);
		for (let k = 0; k < n; k++) {
			const z = i * n + k;
			out.cell = z;
			const shade = k % 2 ? 1 : 0.86;
			const thick = thicks[z];
			corners(net, i, k);
			dye(shade);
			if (!(has[z] & PLATE)) {
				ink[THICK] = thick;
				cut(out, z, BLOCK, WHOLE);
				continue;
			}
			const p = z * PLATE_WORDS;
			out.add(plates, p, ink, BLOCK);
			if (!s.close) continue;
			// Whatever of the cloth is not in this plate or one beside it shows through: fill that, and no more.
			if (
				inside(plates, p, Q, a) &&
				inside(plates, p, Q, b) &&
				inside(plates, p, Q, c) &&
				inside(plates, p, Q, d)
			)
				continue;
			const count = gather(net, i, k);
			if (allCovered(plates, count, Q, a, b, c, d)) continue;
			const what = showing(z, count);
			if (what === 0) continue;
			dye(shade * 0.93);
			ink[THICK] = lining(thick, has[z] & TRAPEZOID ? warpOf(z) : 0);
			cut(out, z, LINING, what);
		}
	}
}
