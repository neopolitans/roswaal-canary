/**
 * Water going over an edge: it lies on that for a little, rolls over it and
 * falls as anything thrown does, further out the faster it left. On the way
 * down it parts in strands that meet again, and where it lands it throws up a
 * crown of foam and sends out ripples.
 */

import { chance, clamp, colourAt, hex, Line, RAD, valueAt } from "./along.js";
import { facet, ink, roomy, skinThick, THICK } from "./cut.js";
import type { Ground } from "./drape.js";
import { facingAt, oneClaw, oneDrop, at as Q, unitAt } from "./foam.js";
import { BLOCK, type PieceWriter } from "./pieces.js";
import { type FallShape, type FallStyle, finer, type Vec } from "./recipe.js";
import { ripplePieces } from "./ripples.js";
import { outOf, shapeAxes } from "./transform.js";

const lip = new Line();
let through = new Float64Array(0);

/** The sheet of a fall: `rows` + 1 levels of `strands` strands, each a left edge, a ridge and a right edge. Two that touch share the edge between them. */
export interface FallNet {
	points: Float64Array<ArrayBuffer>;
	rows: number;
	strands: number;
	/** How far down each level is, 0 at the lip and 1 where it lands; less than nought before the lip. */
	down: number[];
}
const net: FallNet = { points: new Float64Array(0), rows: 0, strands: 0, down: [] };

/** The way it goes over, level and one long. */
function wayOf(f: FallShape): Vec {
	const l = Math.hypot(f.way[0], f.way[2]);
	return l < 1e-6 ? [0, 0, 1] : [f.way[0] / l, 0, f.way[2] / l];
}

/** Where the edge between strand `j` and the one before it is, 0 to 1 across. */
const between = (s: FallStyle, j: number, strands: number): number =>
	j <= 0 || j >= strands ? j / strands : (j + (chance(j, 71) - 0.5) * 0.5 * s.vary) / strands;

/**
 * How far apart the two strands at that edge are `h` of the way down, of a
 * strand's width. Most run on together; some part low down and meet again,
 * and a few of those once more before they land.
 */
function apart(s: FallStyle, j: number, strands: number, h: number): number {
	if (j <= 0 || j >= strands || chance(j, 72) > 0.2 + 0.5 * s.part) return 0;
	const lens = (from: number, to: number, wide: number) => {
		const x = (h - from) / (to - from);
		return x <= 0 || x >= 1 ? 0 : wide * Math.sin(Math.PI * x) ** 1.4;
	};
	const from = 0.32 + 0.22 * chance(j, 73);
	const to = from + 0.24 + 0.14 * chance(j, 74);
	const wide = s.part * (0.4 + 0.5 * chance(j, 70));
	const again = chance(j, 69) < 0.4 ? lens(to + 0.04, Math.min(0.9, to + 0.24), wide * 0.6) : 0;
	return lens(from, Math.min(to, 0.88), wide) + again;
}

/** How far that edge has gone to one side there, of a strand's width: the two that meet at it together. */
const sway = (s: FallStyle, j: number, strands: number, h: number): number =>
	Math.sin(h * 7 + chance(j, 75) * 6.3) * 0.16 * s.vary * (j <= 0 || j >= strands ? 0.6 : 1);

/** Where edge or ridge `c` of strand `j` is `h` of the way down: across, how far off that, and how far forward, the last two of a strand's width. */
function strandAt(s: FallStyle, strands: number, j: number, c: number, h: number, to: number[]) {
	if (c === 1) {
		to[0] = (between(s, j, strands) + between(s, j + 1, strands)) / 2;
		to[1] =
			(h ** 0.6 * (sway(s, j, strands, h) + sway(s, j + 1, strands, h))) / 2 +
			(apart(s, j, strands, h) - apart(s, j + 1, strands, h)) / 4;
		const wander = (Math.cos(j * 2.4 + h * 4) + 1) * 0.12;
		to[2] = s.fold * (0.7 + 0.6 * chance(j, 76)) + wander * s.vary;
		return;
	}
	const e = c === 0 ? j : j + 1;
	to[0] = between(s, e, strands);
	to[1] = h ** 0.6 * sway(s, e, strands, h) + (c === 0 ? 0.5 : -0.5) * apart(s, e, strands, h);
	to[2] = Math.sin(e * 1.9 + h * 5) * 0.14 * s.vary;
}

/** The net of a fall, good until the next is asked for. */
export function fallNet(f: FallShape): FallNet {
	const { s, pts } = f;
	const way = wayOf(f);
	// To the right, as it is seen from in front.
	const right: Vec = [way[2], 0, -way[0]];
	const strands = Math.max(1, Math.round(s.strands));
	const long = pts.length > 1;
	if (long) {
		through = roomy(through, pts.length * 3);
		pts.forEach((q, i) => {
			through.set(q.p, i * 3);
		});
		lip.smooth(through, pts.length, (i) => !!pts[i].sharp, false);
	}
	// Which end of the edge is on the right goes by the way the water goes over it, not by how it was drawn.
	const [p0, p1] = [pts[0].p, pts[pts.length - 1].p];
	const turned = long && (p1[0] - p0[0]) * right[0] + (p1[2] - p0[2]) * right[2] < 0;
	const falls = Math.max(3, Math.round(s.rows * finer(s)));
	net.down = s.run > 0 ? [-1] : [];
	for (let i = 0; i <= falls; i++) net.down.push((i / falls) ** 1.7);
	net.rows = net.down.length - 1;
	net.strands = strands;
	net.points = roomy(net.points, (net.rows + 1) * strands * 9);
	const { points, rows, down } = net;
	const wide = long ? lip.length : s.width;
	const each = wide / strands;
	const p = new Float64Array(3);
	const place = [0, 0, 0];
	for (let i = 0; i <= rows; i++) {
		const h = Math.max(0, down[i]);
		const y = s.drop * h;
		const out = down[i] < 0 ? -s.run : Math.sqrt(s.speed * y);
		const grown = s.curves?.width
			? Math.max(0, valueAt(s.curves.width, h, 0.5))
			: 1 + (s.spread - 1) * h ** 0.7;
		for (let j = 0; j < strands; j++)
			for (let c = 0; c < 3; c++) {
				strandAt(s, strands, j, c, h, place);
				const u = place[0];
				if (long) lip.at(turned ? 1 - u : u, p, 0);
				else p.set(p0);
				const side = ((u - 0.5) * wide + place[1] * each) * grown - (long ? (u - 0.5) * wide : 0);
				const ahead = out + place[2] * each * h ** 0.6;
				const at = (i * strands * 3 + j * 3 + c) * 3;
				points[at] = p[0] + right[0] * side + way[0] * ahead;
				points[at + 1] = p[1] - y;
				points[at + 2] = p[2] + right[2] * side + way[2] * ahead;
			}
	}
	return net;
}

const hue = new Float64Array(3);
const row = new Float64Array(1);

/** The pieces of a fall, added to `out` in its own space. */
export function fallPieces(f: FallShape, out: PieceWriter): void {
	const { s } = f;
	if (!f.pts.length) return;
	const { rows, strands, down, points } = fallNet(f);
	const colour = colourAt(s);
	const foam = hex(s.foam);
	const thick = s.curves?.thick;
	for (let i = 0; i < rows; i++) {
		const h = Math.max(0, (down[i] + down[i + 1]) / 2);
		row[0] = h;
		colour(row, 0, hue);
		for (let j = 0; j < strands; j++) {
			// Each strand is lighter or darker all the way down, and turns to foam sooner or later than the next, a little at a time.
			const begins = s.foamAt + (chance(j, 78) - 0.5) * 0.3 * s.vary;
			const band = Math.floor(i / 3 + chance(j, 68) * 3);
			const streak = chance(j * 40 + band, 77) * 0.3 * s.vary;
			const turned =
				s.foamAt < 1
					? clamp((h - begins) / 0.22 + (chance(j * 40 + i, 80) - 0.5) * 0.5 * s.vary, 0, 1)
					: 0;
			const pale = Math.max(streak, turned);
			const own = thick ? Math.max(0.05, valueAt(thick, h, chance(i * strands + j, 79))) : s.thick;
			const skin = skinThick(s, own);
			ink[THICK] = skin;
			for (let c = 0; c < 2; c++) {
				out.cell = (i * strands + j) * 2 + c;
				for (let q = 0; q < 3; q++) ink[q] = (hue[q] + (foam[q] - hue[q]) * pale) * (c ? 1 : 0.95);
				const a = (i * strands * 3 + j * 3 + c) * 3;
				const d = a + strands * 9;
				facet(out, points, a, a + 3, d + 3, d, BLOCK);
			}
		}
	}
	out.cell = -1;
	landing(f, out);
}

/** What a fall throws up where it lands: claws of foam standing round it and leaning out, drops over them, and ripples. */
function landing(f: FallShape, out: PieceWriter): void {
	const { s } = f;
	const { points, rows, strands } = net;
	const n = Math.round(s.splash);
	const from = rows * strands * 9;
	const to = from + strands * 9 - 3;
	const middle = [0, 1, 2].map((q) => (points[from + q] + points[to + q]) / 2);
	const half = Math.hypot(points[to] - points[from], points[to + 2] - points[from + 2]) / 2;
	const ux = half < 1e-6 ? 1 : (points[to] - points[from]) / 2 / half;
	const uz = half < 1e-6 ? 0 : (points[to + 2] - points[from + 2]) / 2 / half;
	const deep = Math.min(s.leap * 0.45 + 0.3, half + s.leap * 0.3);
	/** A place `x` along where it lands and `z` in front of that, on the ground. */
	const ground = (x: number, z: number): Vec => [
		middle[0] + ux * x - uz * z,
		middle[1],
		middle[2] + uz * x + ux * z,
	];
	const foam = hex(s.foam);
	// Round it as evenly as may be: along its front and its back as well as round both ends of it.
	const reach = half + 0.2 * s.leap;
	const flat = Math.max(0, reach - deep);
	const about = flat * 4 + 2 * Math.PI * deep;
	for (let k = 0; k < n; k++) {
		let on = ((k + (chance(k, 81) - 0.5) * 0.5 * s.vary) / n) * about;
		if (on < 0) on += about;
		// How far along the side it is on, and how far round the end after that.
		const back = on >= about / 2;
		const past = Math.max(0, (back ? on - about / 2 : on) - flat * 2);
		const a = past / deep;
		const side = back ? -1 : 1;
		const c = -side * Math.sin(a);
		const d = side * Math.cos(a);
		const straight = side * (flat - Math.min(flat * 2, back ? on - about / 2 : on));
		const root = ground(straight + c * deep, d * deep);
		const ox = ux * c - uz * d;
		const oz = uz * c + ux * d;
		// Up, and out a little; and across that, round the crown.
		Q.set(root, 0);
		Q[3] = ox * 0.35;
		Q[4] = 1;
		Q[5] = oz * 0.35;
		unitAt(3);
		Q[6] = -oz;
		Q[7] = 0;
		Q[8] = ox;
		facingAt();
		const small = k % 2 === 1;
		const len = s.leap * (small ? 0.6 : 1) * (1 - 0.5 * s.vary * chance(k, 82));
		const wide = Math.min(len * 0.62, ((half + deep) * 4) / n);
		ink[THICK] = Math.max(0.08, wide * 0.35);
		const light = 1 - 0.05 * (k % 3);
		for (let q = 0; q < 3; q++) ink[q] = foam[q] * light;
		// Over is out: the way square to the other two looks in.
		const over = -(0.9 + 0.5 * chance(k, 83));
		oneClaw(out, len, wide, 0, over, chance(k, 84) < 0.5 ? 1 : -1, small);
		if (chance(k, 85) >= 0.4) continue;
		const size = s.leap * (0.07 + 0.08 * chance(k, 86));
		oneDrop(out, size, len * (1.1 + chance(k, 87) * 0.6), -chance(k, 88) * 0.7);
	}
	if (Math.round(s.ripples) < 1) return;
	const ring = 8;
	const pts = Array.from({ length: ring }, (_, k) => {
		const a = (k / ring) * 2 * Math.PI;
		return { p: ground(Math.cos(a) * (half + 0.4), Math.sin(a) * deep) };
	});
	const style = {
		rings: s.ripples,
		first: s.leap * 0.6,
		gap: s.leap * 0.8,
		width: Math.max(0.15, s.leap * 0.16),
		thin: 0.5,
		broken: 0.35,
		vary: s.vary,
		piece: Math.max(0.6, s.leap * 0.6),
		open: 0,
		thick: clamp(s.thick * 0.6, 0.08, 0.3),
		c1: s.foam,
		c2: s.c2,
		foam: s.foam,
	};
	ripplePieces({ type: "ripples", closed: true, pts, s: style }, out);
}

/**
 * How far `f` falls before it meets something, looked for along the way it
 * goes from its middle and both its ends: the first of them, in studs of its
 * own `drop`. Null where there is nothing for `most` studs.
 */
export function fallsTo(f: FallShape, ground: Ground, most = 500): number | null {
	const way = wayOf(f);
	const [x, y, z] = shapeAxes(f);
	const wide = f.pts.length > 1 ? 0 : f.s.width / 2;
	const places = [0, 0.5, 1].map((u): Vec => {
		const { p } = f.pts[Math.round(u * (f.pts.length - 1))];
		return [p[0] + way[2] * wide * (u * 2 - 1), p[1], p[2] - way[0] * wide * (u * 2 - 1)];
	});
	let least = Number.POSITIVE_INFINITY;
	for (const place of places) {
		const at = (down: number): Vec => {
			const out = Math.sqrt(f.s.speed * down);
			return outOf(f, [place[0] + way[0] * out, place[1] - down, place[2] + way[2] * out]);
		};
		// Clear of the edge it goes over, then a step at a time, longer the further it has fallen.
		let down = Math.min(0.4, f.s.speed * 0.25 + 0.05);
		while (down < Math.min(most, least)) {
			const next = down * 1.25 + 0.1;
			const [a, b] = [at(down), at(next)];
			const step: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			const far = Math.hypot(step[0], step[1], step[2]);
			const hit = ground(a, step.map((v) => v / far) as Vec, far);
			// Only what faces up is something to land on: past the side of what it leaves it goes on.
			if (hit && hit.n[0] * y[0] + hit.n[1] * y[1] + hit.n[2] * y[2] > Math.cos(75 * RAD)) {
				const d = [0, 1, 2].map((q) => hit.p[q] - a[q]);
				least = Math.min(least, down + (next - down) * (Math.hypot(d[0], d[1], d[2]) / far));
				break;
			}
			down = next;
		}
	}
	return Number.isFinite(least) && x && z ? least : null;
}
