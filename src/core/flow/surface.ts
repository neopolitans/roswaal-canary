/**
 * Things on a shape: a bird on a sleeve, a lantern hung from a hem, a ribbon
 * round a skirt. Each keeps its spot on the cloth when the shape under it is
 * widened, folded, turned or drawn again.
 *
 * A shape's surface is one or more sheets, each a net of points in rows and
 * columns, which its pieces were cut to. A spot is an address on one: how far
 * down it in the points or rings the shape is drawn from, how far across, and
 * which side. The net says where that is, and then the pieces that were made
 * of that part of it say where their surface is over it, so that a thing
 * stands on what is drawn, tipped as it is tipped, and not on a smooth cloth
 * inside it.
 *
 * What stands there is moved as a rigid thing. How it stood off the surface,
 * and was turned from it, is kept, and nothing about it is measured again
 * while a shape is dragged.
 */

import { skinThick } from "./cut.js";
import { fallNet } from "./falls.js";
import { enters, faced } from "./meet.js";
import { pathStrands } from "./paths.js";
import { PIECE_STRIDE, PieceWriter } from "./pieces.js";
import type {
	FallShape,
	FlowShape,
	Frame,
	PathShape,
	RingsShape,
	RipplesShape,
	SurfaceAddress,
	SwellShape,
	Vec,
	WaveShape,
} from "./recipe.js";
import { ringNet } from "./rings.js";
import { breakerNet } from "./sea/breaker.js";
import { writeShape } from "./shape.js";
import { swellNet } from "./swell.js";
import { into, outOf, shapeAxes } from "./transform.js";
import { waveNet } from "./waves.js";

export type { Frame, SurfaceAddress } from "./recipe.js";

/** How far from a surface a thing may be and still be on it, in studs. */
export const ON_SURFACE = 6;

export interface Spot extends Frame {
	/** That spot is gone, and this is the nearest there is. */
	lost?: true;
}
export interface Carried extends Spot {
	/** It was not on the shape, and only went where the whole of that did. */
	loose?: true;
}
export interface Found {
	address: SurfaceAddress;
	/** What was asked for, seen from the frame of the spot. */
	off: Frame;
	/** How far off the surface it is, in studs. */
	far: number;
}

/** One net of a surface. Its points are in the shape's own space, `cols` + 1 to a row. */
interface Sheet {
	part?: [number, number];
	rows: number;
	cols: number;
	points: Float64Array;
	/** How far down each row is, in what the shape is drawn from and as a share, and how many of those there are. */
	down: number[];
	shares: number[];
	of: number;
	/** Its last row, or its last column, is its first again. */
	rowsMeet: boolean;
	colsMeet: boolean;
	/** 1 where across, then down, turns to the outside as X, then Y, does to Z; else -1. */
	outside: 1 | -1;
	/** Things stand on the inside of it too. */
	bothSides: boolean;
	/** The `cell` of the pieces made for its first part, and how many columns of parts those have; none for a sheet no piece was cut to. */
	cell: number;
	end: number;
	perRow: number;
	/** How far out of the net its pieces may be. */
	reach: number;
}

const sub = (a: ArrayLike<number>, b: ArrayLike<number>): Vec => [
	a[0] - b[0],
	a[1] - b[1],
	a[2] - b[2],
];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const more = (a: ArrayLike<number>, b: ArrayLike<number>, k: number): Vec => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
function unit(a: ArrayLike<number>): Vec | null {
	const l = Math.sqrt(dot(a, a));
	return l < 1e-9 ? null : [a[0] / l, a[1] / l, a[2] / l];
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------------------
// The sheets of each kind of shape
// ---------------------------------------------------------------------------

/** The most a style's number comes to, its curve's stops and what they stray by included. */
const mostOf = (own: number, stops: readonly { v: number; e?: number }[] | undefined): number =>
	stops ? Math.max(...stops.map(({ v, e }) => Math.abs(v) + (e ?? 0))) : Math.abs(own);

const filled = (rows: number, cols: number, at: (i: number, j: number) => ArrayLike<number>) => {
	const points = new Float64Array((rows + 1) * (cols + 1) * 3);
	for (let i = 0; i <= rows; i++)
		for (let j = 0; j <= cols; j++) points.set(at(i, j), (i * (cols + 1) + j) * 3);
	return points;
};

function ringSheet(f: RingsShape): Sheet {
	const { points, n, rows, down, steps } = ringNet(f);
	const { s } = f;
	const spans = f.rings.length - 1;
	const thick = mostOf(s.thick, s.curves?.thick);
	const tip = Math.sin(Math.min(80, mostOf(s.tip, s.curves?.tip)) * (Math.PI / 180));
	let tall = 0;
	for (let i = 0; i < rows; i++)
		for (let k = 0; k < n; k++)
			tall = Math.max(
				tall,
				Math.sqrt(
					[0, 1, 2].reduce(
						(sum, q) =>
							sum + (points[(i * n + k) * 3 + q] - points[((i + 1) * n + k) * 3 + q]) ** 2,
						0,
					),
				),
			);
	return {
		rows,
		cols: n,
		points: filled(rows, n, (i, k) => {
			const at = (i * n + (k % n)) * 3;
			return points.subarray(at, at + 3);
		}),
		down: Array.from({ length: rows + 1 }, (_, i) => steps[i] * spans),
		shares: [...down.subarray(0, rows + 1)],
		of: f.rings.length,
		rowsMeet: false,
		colsMeet: true,
		// Its points go from the front to the right of it, seen from above, and its rows down.
		outside: -1,
		bothSides: true,
		cell: 0,
		end: rows * n,
		perRow: n,
		reach: thick * 0.5 + tall * 0.6 * (1 + s.overlap) * tip + 0.1,
	};
}

/** Sides a round piece's sheet has. */
const ROUND = 16;

function pathSheets(f: PathShape): Sheet[] {
	let first = 0;
	const { s } = f;
	return pathStrands(f).flatMap((strand): Sheet[] => {
		const cell = first;
		const { bends } = strand;
		const cols = bends ? bends[0].length - 1 : 1;
		first += strand.along.length * cols;
		if (strand.heart) return [];
		const rows = strand.joints.length - 1;
		if (rows < 1) return [];
		const own = {
			part: [strand.lock, strand.index] as [number, number],
			rows,
			down: strand.points,
			shares: strand.shares,
			of: f.pts.length,
			rowsMeet: strand.loop && !s.tips && s.shape !== "bead",
			cell,
			end: first,
			perRow: 1,
		};
		const long = Math.max(...strand.length);
		const tip = Math.sin(Math.min(1.4, Math.max(...strand.tip.map(Math.abs))));
		if (!s.tips && s.shape === "plate")
			return [
				{
					...own,
					cols,
					perRow: cols,
					points: filled(rows, cols, (i, j) => (bends ?? strand.edges)[i][j]),
					colsMeet: false,
					outside: 1,
					bothSides: true,
					reach: Math.max(...strand.thick) * 0.5 + (long / (1 - s.overlap)) * 0.6 * tip + 0.1,
				},
			];
		const last = strand.along.length - 1;
		const wide = Math.max(...strand.width);
		// Round its line, half way between the two pieces that meet at each joint; round a fin, about its middle.
		const at = (i: number, j: number) => {
			const next = strand.loop ? i % (last + 1) : Math.min(i, last);
			const before = strand.loop ? (i + last) % (last + 1) : Math.max(0, i - 1);
			const a = (j / ROUND) * 2 * Math.PI;
			const w = (strand.width[next] + strand.width[before]) / 4;
			const face = unit(more(strand.out[next], strand.out[before], 1)) ?? strand.out[next];
			const side = unit(more(strand.across[next], strand.across[before], 1)) ?? strand.across[next];
			const middle = s.shape === "fin" ? more(strand.joints[i], face, w) : strand.joints[i];
			return more(more(middle, face, Math.cos(a) * w), side, Math.sin(a) * w);
		};
		return [
			{
				...own,
				cols: ROUND,
				points: filled(rows, ROUND, at),
				colsMeet: true,
				outside: 1,
				bothSides: false,
				reach: wide * 0.5 + long * 0.6 * tip + 0.1,
			},
		];
	});
}

/** A sheet over `rows` of `cols` places, by shares of it alone: what it is drawn from has no points to go by. */
const evenly = (rows: number) => {
	const down = Array.from({ length: rows + 1 }, (_, i) => i / rows);
	return { rows, down, shares: down, of: 1, rowsMeet: false };
};

function waveSheet(f: WaveShape): Sheet[] {
	const { points, stations, across, closed, shares, places } =
		(f.made ?? 1) > 1 ? breakerNet(f) : waveNet(f);
	if (stations < 2) return [];
	const [rows, cols] = [stations - 1, across - 1];
	return [
		{
			rows,
			cols,
			points: points.slice(0, stations * across * 3),
			down: places,
			shares,
			of: f.pts.length,
			rowsMeet: closed,
			colsMeet: false,
			// Up its back and over, and along it, turns outward or in by the side it breaks to.
			outside: f.s.breaks === "left" ? -1 : 1,
			bothSides: false,
			cell: 0,
			end: rows * cols,
			perRow: cols,
			reach: skinThick(f.s, f.s.thick) * 0.5 + 0.1,
		},
	];
}

function fallSheets(f: FallShape): Sheet[] {
	const { points, rows, strands, down } = fallNet(f);
	const from = down[0];
	const shares = down.map((h) => (h - from) / (1 - from));
	return Array.from({ length: strands }, (_, j) => ({
		...evenly(rows),
		part: [j, 0] as [number, number],
		cols: 2,
		points: filled(rows, 2, (i, c) => {
			const at = (i * strands * 3 + j * 3 + c) * 3;
			return points.subarray(at, at + 3);
		}),
		down: shares,
		shares,
		colsMeet: false,
		outside: -1 as const,
		bothSides: true,
		cell: j * 2,
		end: rows * strands * 2,
		perRow: strands * 2,
		reach: mostOf(f.s.thick, f.s.curves?.thick) * 0.5 + 0.1,
	}));
}

function swellSheet(f: SwellShape): Sheet {
	const { points, side } = swellNet(f);
	return {
		...evenly(side - 1),
		cols: side - 1,
		points: points.slice(0, side * side * 3),
		colsMeet: false,
		outside: -1,
		bothSides: false,
		cell: 0,
		end: (side - 1) ** 2,
		perRow: side - 1,
		reach: skinThick(f.s, f.s.thick) * 0.5 + 0.1,
	};
}

/** Ripples are mostly gaps: what is on them is on the level of the water, out as far as they go. */
function rippleSheet(f: RipplesShape): Sheet {
	const { s, pts } = f;
	const far = s.first + s.gap * (s.rings - 1) + s.width;
	const y = s.thick / 2;
	const middle = [0, 1, 2].map((q) => pts.reduce((sum, { p }) => sum + p[q], 0) / pts.length);
	const out = Math.max(...pts.map(({ p }) => Math.hypot(p[0] - middle[0], p[2] - middle[2]))) + far;
	const cols = 24;
	const rows = 4;
	return {
		...evenly(rows),
		cols,
		points: filled(rows, cols, (i, j) => {
			const a = (j / cols) * 2 * Math.PI;
			const r = (out * i) / rows;
			return [middle[0] + Math.sin(a) * r, middle[1] + y, middle[2] + Math.cos(a) * r];
		}),
		colsMeet: true,
		outside: -1,
		bothSides: false,
		cell: -1,
		end: -1,
		perRow: 0,
		reach: 0,
	};
}

/** The six sides of a block: which way each looks, and which of its axes are across it and down it. */
const SIDES = [0, 1, 2].flatMap((axis) => [1, -1].map((way) => ({ axis, way })));

function blockSheets(out: PieceWriter): Sheet[] {
	return Array.from({ length: out.count }, (_, block) => {
		const at = (k: number): Vec => {
			const o = block * PIECE_STRIDE + k;
			return [out.data[o], out.data[o + 1], out.data[o + 2]];
		};
		const [middle, size] = [at(9), at(12)];
		return SIDES.map(({ axis, way }, side): Sheet => {
			const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
			const face = more(middle, at(axis * 3), (way * size[axis]) / 2);
			return {
				part: [block, side],
				rows: 1,
				cols: 1,
				points: filled(1, 1, (i, j) =>
					more(more(face, at(b * 3), (j - 0.5) * size[b]), at(c * 3), (i - 0.5) * size[c]),
				),
				down: [0, 1],
				shares: [0, 1],
				of: 1,
				rowsMeet: false,
				colsMeet: false,
				outside: way as 1 | -1,
				bothSides: false,
				cell: -1,
				end: -1,
				perRow: 0,
				reach: 0,
			};
		});
	}).flat();
}

/** The sheets of `f`, which is in its own space; `out` has its pieces. */
function sheetsOf(f: FlowShape, out: PieceWriter): Sheet[] {
	switch (f.type) {
		case "path":
			return pathSheets(f);
		case "rings":
			return [ringSheet(f)];
		case "blocks":
			return blockSheets(out);
		case "wave":
			return waveSheet(f);
		case "fall":
			return fallSheets(f);
		case "ripples":
			return [rippleSheet(f)];
		case "swell":
			return [swellSheet(f)];
		// Nothing stands on foam, or on what is thrown up.
		case "foam":
		case "sea":
			return [];
	}
}

// ---------------------------------------------------------------------------
// A surface
// ---------------------------------------------------------------------------

/** Rows and columns of facets looked at together: none of them, where all of them are further than what was found. */
const PATCH = 4;

/** Steps along a facet in which a piece is looked for where there is none over a spot. */
const ASIDE = 6;

const hit = new Float64Array(3);
const near = new Float64Array(3);

export class Surface {
	private readonly sheets: Sheet[];
	private readonly out = new PieceWriter(512);
	/** The first piece of each part, and how many it has. */
	private from = new Int32Array(0);
	private many = new Int32Array(0);
	/** Each facet's sheet, row and column; where each group of them starts; and the ball round each: its middle and how far that reaches. */
	private readonly facets: Int32Array;
	private readonly groups: Int32Array;
	private readonly balls: Float64Array;
	/** How far each group is from the point being looked for, at the least. */
	private readonly away: Float64Array;
	/** The most any piece may be out of the net. */
	private readonly reach: number;
	private readonly axes: [Vec, Vec, Vec];

	constructor(readonly shape: FlowShape) {
		const own = { ...shape, o: undefined, r: undefined } as FlowShape;
		this.axes = shapeAxes(shape);
		writeShape(own, this.out);
		this.sheets = sheetsOf(own, this.out);
		this.sortPieces();
		const facets: number[] = [];
		// In patches, each a group: what is near one another in a sheet is looked at together.
		const groups = [0];
		this.sheets.forEach(({ rows, cols }, k) => {
			for (let a = 0; a < rows; a += PATCH)
				for (let b = 0; b < cols; b += PATCH) {
					for (let i = a; i < Math.min(rows, a + PATCH); i++)
						for (let j = b; j < Math.min(cols, b + PATCH); j++) facets.push(k, i, j);
					groups.push(facets.length / 3);
				}
		});
		this.facets = Int32Array.from(facets);
		this.groups = Int32Array.from(groups);
		this.balls = this.ballsRound();
		this.away = new Float64Array(groups.length - 1);
		this.reach = Math.max(0, ...this.sheets.map((sheet) => sheet.reach));
	}

	/** The surface at `address`, in the world; null where that is on another kind of shape, or nothing is there at all. */
	at(address: SurfaceAddress): Spot | null {
		if (address.on !== this.shape.type || this.sheets.length === 0) return null;
		let lost = false;
		let sheet = this.sheets[0];
		if (address.part) {
			// The same part, or the nearest to it that is left.
			let least = Number.POSITIVE_INFINITY;
			for (const one of this.sheets) {
				const [p, q] = one.part ?? [0, 0];
				const off = Math.abs(p - address.part[0]) * 1000 + Math.abs(q - address.part[1]);
				if (off < least) {
					least = off;
					sheet = one;
				}
			}
			lost = least > 0;
		}
		// By the points it is drawn from; by its share of the whole where there are others than there were.
		const down = address.of === sheet.of ? sheet.down : sheet.shares;
		const v = address.of === sheet.of ? address.v : address.h;
		const last = sheet.rows;
		if (v < down[0] - 1e-6 || v > down[last] + 1e-6) lost = true;
		let i = 0;
		while (i < last - 1 && down[i + 1] < v) i++;
		const f = clamp((v - down[i]) / (down[i + 1] - down[i] || 1), 0, 1);
		const x = clamp(address.u, 0, 1) * sheet.cols;
		const j = Math.min(sheet.cols - 1, Math.floor(x));
		const spot = this.spotOn(sheet, i, j, f, x - j, address.side);
		return lost ? { ...spot, lost } : spot;
	}

	/**
	 * The nearest spot to `point`, and how that stands off it, turned so that
	 * its Y is `normal` if there is one. Null where the surface is further than
	 * `within`.
	 */
	find(point: Vec, normal?: Vec, within = ON_SURFACE): Found | null {
		const address = this.nearest(point, normal, within);
		if (!address) return null;
		const spot = this.at(address);
		if (!spot) return null;
		const up = normal && unit(normal);
		let r = spot.r;
		if (up) {
			const x = unit(cross(up, spot.r[2])) ?? spot.r[0];
			r = [x, up, cross(x, up)];
		}
		const far = Math.sqrt(dot(sub(point, spot.o), sub(point, spot.o)));
		return far > within ? null : { address, off: seenFrom(spot, { o: point, r }), far };
	}

	/** Where each part's pieces are among all of them: those of one part follow each other. */
	private sortPieces(): void {
		const { cells, count } = this.out;
		let most = -1;
		for (let k = 0; k < count; k++) most = Math.max(most, cells[k]);
		this.from = new Int32Array(most + 1);
		this.many = new Int32Array(most + 1);
		for (let k = 0; k < count; k++) {
			const cell = cells[k];
			if (cell < 0) continue;
			if (this.many[cell] === 0) this.from[cell] = k;
			this.many[cell]++;
		}
	}

	private ballsRound(): Float64Array {
		const { facets, groups } = this;
		const balls = new Float64Array((groups.length - 1) * 4);
		for (let g = 0; g + 1 < groups.length; g++) {
			const low = [Infinity, Infinity, Infinity];
			const high = [-Infinity, -Infinity, -Infinity];
			for (let k = groups[g]; k < groups[g + 1]; k++) {
				const { points, cols } = this.sheets[facets[k * 3]];
				const p = facets[k * 3 + 1] * (cols + 1) + facets[k * 3 + 2];
				for (const c of [p, p + 1, p + cols + 1, p + cols + 2])
					for (let q = 0; q < 3; q++) {
						low[q] = Math.min(low[q], points[c * 3 + q]);
						high[q] = Math.max(high[q], points[c * 3 + q]);
					}
			}
			let r = 0;
			for (let q = 0; q < 3; q++) {
				balls[g * 4 + q] = (low[q] + high[q]) / 2;
				r += ((high[q] - low[q]) / 2) ** 2;
			}
			balls[g * 4 + 3] = Math.sqrt(r);
		}
		return balls;
	}

	/** The nearest facet to `point`, as an address. */
	private nearest(point: Vec, normal: Vec | undefined, within: number): SurfaceAddress | null {
		const p = into(this.shape, point);
		const { facets, groups, balls, away } = this;
		// The most a piece may be out of the net is let through here, and what is found measured from the pieces.
		let best = within + this.reach;
		let first = -1;
		let least = best;
		for (let g = 0; g < away.length; g++) {
			const x = balls[g * 4] - p[0];
			const y = balls[g * 4 + 1] - p[1];
			const z = balls[g * 4 + 2] - p[2];
			const d = Math.sqrt(x * x + y * y + z * z) - balls[g * 4 + 3];
			away[g] = d;
			if (d < least) {
				least = d;
				first = g;
			}
		}
		if (first < 0) return null;
		let found = -1;
		let f = 0;
		let u = 0;
		// The nearest group first: what is found there says which of the others need be looked at.
		for (let turn = -1; turn < away.length; turn++) {
			const g = turn < 0 ? first : turn;
			if (away[g] >= best || turn === first) continue;
			for (let k = groups[g]; k < groups[g + 1]; k++) {
				const sheet = this.sheets[facets[k * 3]];
				const d = nearestOn(sheet, facets[k * 3 + 1], facets[k * 3 + 2], p);
				if (d < best) {
					best = d;
					found = k;
					f = near[0];
					u = near[1];
				}
			}
		}
		if (found < 0) return null;
		const sheet = this.sheets[facets[found * 3]];
		const [i, j] = [facets[found * 3 + 1], facets[found * 3 + 2]];
		const spot = netAt(sheet, i, j, f, u);
		const own: Vec | undefined =
			normal && (this.axes.map((axis) => dot(axis, normal)) as unknown as Vec);
		const facing = dot(own ?? sub(p, spot.p), spot.n);
		return {
			on: this.shape.type,
			...(sheet.part ? { part: sheet.part } : {}),
			v: sheet.down[i] + (sheet.down[i + 1] - sheet.down[i]) * f,
			of: sheet.of,
			h: sheet.shares[i] + (sheet.shares[i + 1] - sheet.shares[i]) * f,
			u: (j + u) / sheet.cols,
			side: sheet.bothSides && facing < -1e-9 ? -1 : 1,
		};
	}

	/** The drawn surface over one place of the net, as a frame in the world. */
	private spotOn(sheet: Sheet, i: number, j: number, f: number, u: number, side: 1 | -1): Frame {
		let place = netAt(sheet, i, j, f, u);
		let up = more([0, 0, 0], place.n, side);
		let t = this.over(sheet, i, j, place.p, up);
		// Between two beads, or over the low end of a fin, there is no piece: then the nearest there is to either side.
		for (let k = 1; t === null && sheet.cell >= 0 && k <= ASIDE * 2; k++) {
			const g = f + ((k % 2 ? 1 : -1) * Math.ceil(k / 2)) / ASIDE;
			if (g < 0 || g > 1) continue;
			place = netAt(sheet, i, j, g, u);
			up = more([0, 0, 0], place.n, side);
			t = this.over(sheet, i, j, place.p, up);
		}
		if (t === null) place = netAt(sheet, i, j, f, u);
		const o = t === null ? place.p : more(place.p, up, t);
		// A plate's edge, met where two part on a fold, is not a side to stand on: there it is the way the cloth faces.
		const out: Vec =
			t === null || dot(hit, up) < 0.7 ? more([0, 0, 0], place.n, side) : [hit[0], hit[1], hit[2]];
		const { along } = place;
		const z =
			unit(more(along, out, -dot(along, out))) ??
			unit(cross(out, [out[1], out[2], out[0]])) ??
			([0, 0, 1] as Vec);
		const r = [cross(out, z), out, z].map((axis) => this.outward(axis)) as [Vec, Vec, Vec];
		return { o: outOf(this.shape, o), r };
	}

	private outward(v: Vec): Vec {
		const [x, y, z] = this.axes;
		return [0, 1, 2].map((q) => x[q] * v[0] + y[q] * v[1] + z[q] * v[2]) as Vec;
	}

	/** How far over `p` the outermost of the pieces made there, and beside there, is; which way it faces is in `hit`. Null where there is none. */
	private over(sheet: Sheet, i: number, j: number, p: Vec, up: Vec): number | null {
		if (sheet.cell < 0) return null;
		const { rows, cols, perRow } = sheet;
		const wide = perRow > 1 ? 1 : 0;
		// From further out where that is inside a piece already.
		for (let k = 0, reach = sheet.reach; k < 5; k++, reach *= 1.7) {
			const top = more(p, up, reach);
			let best = Number.POSITIVE_INFINITY;
			for (let a = -1; a <= 1 && best >= 0; a++) {
				const r = sheet.rowsMeet ? (i + a + rows) % rows : i + a;
				if (r < 0) continue;
				for (let b = -wide; b <= wide; b++) {
					const c = perRow === 1 ? 0 : sheet.colsMeet ? (j + b + cols) % cols : j + b;
					if (c < 0 || c >= (perRow === 1 ? 1 : cols)) continue;
					const cell = sheet.cell + r * perRow + c;
					if (cell >= sheet.end) continue;
					for (let q = 0; q < this.many[cell]; q++) {
						const t = enters(this.out, this.from[cell] + q, top, up);
						if (t >= best) continue;
						best = t;
						hit.set(faced);
					}
				}
			}
			if (best < 0) continue;
			// No further in than it could be out: past that it is the other side of something.
			return best <= reach * 2 + 1e-6 ? reach - best : null;
		}
		return null;
	}
}

/** Whether a facet's four corners part from the lower left to the upper right: as pieces are cut, the shorter way. */
function parts(P: Float64Array, a: number, b: number, c: number, d: number): boolean {
	const long = (p: number, q: number) =>
		(P[p] - P[q]) ** 2 + (P[p + 1] - P[q + 1]) ** 2 + (P[p + 2] - P[q + 2]) ** 2;
	return long(c, b) <= long(a, d) + 1e-9;
}

/** A place of the net: `f` of the way down its facet and `u` across, where that is, the way out of it, and the way down it. */
function netAt(
	sheet: Sheet,
	i: number,
	j: number,
	f: number,
	u: number,
): { p: Vec; n: Vec; along: Vec } {
	const { points, cols, outside } = sheet;
	const a = (i * (cols + 1) + j) * 3;
	const b = a + 3;
	const c = a + (cols + 1) * 3;
	const d = c + 3;
	const at = (o: number): Vec => [points[o], points[o + 1], points[o + 2]];
	const [A, B, C, D] = [at(a), at(b), at(c), at(d)];
	let p: Vec;
	let down: Vec;
	let across: Vec;
	if (parts(points, a, b, c, d)) {
		if (f + u <= 1) {
			down = sub(C, A);
			across = sub(B, A);
			p = more(more(A, down, f), across, u);
		} else {
			down = sub(D, B);
			across = sub(D, C);
			p = more(more(D, down, f - 1), across, u - 1);
		}
	} else if (f >= u) {
		down = sub(C, A);
		across = sub(D, C);
		p = more(more(A, down, f), across, u);
	} else {
		across = sub(B, A);
		down = sub(D, B);
		p = more(more(A, across, u), down, f);
	}
	const flat = unit(cross(across, down)) ?? unit(cross(sub(D, A), sub(C, B)));
	const n: Vec = flat ? [flat[0] * outside, flat[1] * outside, flat[2] * outside] : [0, 1, 0];
	const mid = more(sub(C, A), sub(D, B), 1);
	return { p, n, along: unit(mid) ?? unit(down) ?? [0, 0, 1] };
}

/** How far `p` is from a facet; the nearest place of it is left in `near`: down, then across. */
function nearestOn(sheet: Sheet, i: number, j: number, p: Vec): number {
	const { points, cols } = sheet;
	const a = (i * (cols + 1) + j) * 3;
	const b = a + 3;
	const c = a + (cols + 1) * 3;
	const d = c + 3;
	let least: number;
	if (parts(points, a, b, c, d)) {
		least = toTriangle(points, a, c, b, p);
		const f = near[0];
		const u = near[1];
		const other = toTriangle(points, d, b, c, p);
		if (other < least) {
			least = other;
			near[0] = 1 - near[0];
			near[1] = 1 - near[1];
		} else {
			near[0] = f;
			near[1] = u;
		}
	} else {
		// By the corner both are at: first the one down from it, then the one across.
		least = toTriangle(points, a, c, d, p);
		const f = near[0] + near[1];
		const u = near[1];
		const other = toTriangle(points, a, b, d, p);
		if (other < least) {
			least = other;
			const x = near[0] + near[1];
			near[0] = near[1];
			near[1] = x;
		} else {
			near[0] = f;
			near[1] = u;
		}
	}
	return Math.sqrt(least);
}

const INWARD = 5e-4;

/** The square of how far `p` is from a triangle, and how much of the way to `b` and to `c` from `a` its nearest point is, in `near`. */
function toTriangle(P: Float64Array, a: number, b: number, c: number, p: Vec): number {
	const abx = P[b] - P[a];
	const aby = P[b + 1] - P[a + 1];
	const abz = P[b + 2] - P[a + 2];
	const acx = P[c] - P[a];
	const acy = P[c + 1] - P[a + 1];
	const acz = P[c + 2] - P[a + 2];
	const apx = p[0] - P[a];
	const apy = p[1] - P[a + 1];
	const apz = p[2] - P[a + 2];
	const d1 = abx * apx + aby * apy + abz * apz;
	const d2 = acx * apx + acy * apy + acz * apz;
	const bb = abx * abx + aby * aby + abz * abz;
	const cc = acx * acx + acy * acy + acz * acz;
	const bc = abx * acx + aby * acy + abz * acz;
	const whole = bb * cc - bc * bc;
	let v = whole > 1e-14 ? (d1 * cc - d2 * bc) / whole : -1;
	let w = whole > 1e-14 ? (d2 * bb - d1 * bc) / whole : -1;
	if (v < 0 || w < 0 || v + w > 1) {
		// Outside it: the nearest of its three sides. How far each is goes by the same sums.
		const x1 = clamp(d1 / (bb || 1), 0, 1);
		const x2 = clamp(d2 / (cc || 1), 0, 1);
		const x3 = clamp((d2 - d1 + bb - bc) / (bb + cc - 2 * bc || 1), 0, 1);
		const f1 = x1 * (x1 * bb - 2 * d1);
		const f2 = x2 * (x2 * cc - 2 * d2);
		const y3 = 1 - x3;
		const f3 = y3 * (y3 * bb - 2 * d1) + x3 * (x3 * cc - 2 * d2) + 2 * y3 * x3 * bc;
		if (f1 <= f2 && f1 <= f3) {
			v = x1;
			w = 0;
		} else if (f2 <= f3) {
			v = 0;
			w = x2;
		} else {
			v = y3;
			w = x3;
		}
	}
	const dx = abx * v + acx * w - apx;
	const dy = aby * v + acy * w - apy;
	const dz = abz * v + acz * w - apz;
	const least = dx * dx + dy * dy + dz * dz;
	// A hair in from its edges, so that which facet a spot is on is never left to rounding.
	near[0] = v * (1 - 3 * INWARD) + INWARD;
	near[1] = w * (1 - 3 * INWARD) + INWARD;
	return least;
}

// ---------------------------------------------------------------------------
// What stands on it
// ---------------------------------------------------------------------------

/** `thing` as it is seen from `frame`. */
function seenFrom(frame: Frame, thing: Frame): Frame {
	const own = (v: Vec): Vec => frame.r.map((axis) => dot(axis, v)) as unknown as Vec;
	return { o: own(sub(thing.o, frame.o)), r: thing.r.map(own) as [Vec, Vec, Vec] };
}

/** `thing`, seen from `frame`, in the world. */
function putFrom(frame: Frame, thing: Frame): Frame {
	const [x, y, z] = frame.r;
	const out = (v: Vec): Vec => more(more(more([0, 0, 0], x, v[0]), y, v[1]), z, v[2]);
	const o = out(thing.o);
	return {
		o: [frame.o[0] + o[0], frame.o[1] + o[1], frame.o[2] + o[2]],
		r: thing.r.map(out) as [Vec, Vec, Vec],
	};
}

const frameOf = (f: FlowShape): Frame => ({ o: f.o ?? [0, 0, 0], r: shapeAxes(f) });

export const surfaceOf = (shape: FlowShape): Surface => new Surface(shape);

/** The drawn surface at `address`: see `Surface.at`. */
export const surfaceAt = (shape: FlowShape, address: SurfaceAddress): Spot | null =>
	surfaceOf(shape).at(address);

/** The nearest spot of `shape` to `point`: see `Surface.find`. */
export const addressOf = (
	shape: FlowShape,
	point: Vec,
	normal?: Vec,
	within?: number,
): Found | null => surfaceOf(shape).find(point, normal, within);

/** What a shape is drawn from, one after another down or along it, to be told apart from what it was. */
function drawnFrom(f: FlowShape): string[] {
	if (f.type === "path" || f.type === "wave") return f.pts.map(({ p }) => JSON.stringify(p));
	if (f.type === "rings")
		return [...f.rings].sort((a, b) => b.y - a.y).map((ring) => JSON.stringify(ring));
	return [];
}

/** Where what was `u` across or round a line is once that is drawn the other way. */
function turnedAcross(f: FlowShape, u: number): number {
	if (f.type === "wave") return u;
	return f.type === "path" && f.s.shape === "plate" ? 1 - u : (1 - u) % 1;
}

type Moved = (address: SurfaceAddress) => { address: SurfaceAddress; lost: boolean };

/**
 * Where a spot of `before` is in `after`. The points and rings are matched
 * from both ends: a spot between two that are still there keeps to those, one
 * where some were put in or taken out keeps its share of that stretch, and
 * one past where the shape now ends is lost.
 */
function matched(before: FlowShape, after: FlowShape): Moved {
	const was = drawnFrom(before);
	const now = drawnFrom(after);
	const same: Moved = (address) => ({ address, lost: false });
	if (was.length < 2 || now.length < 2) return same;
	const loop = (before.type === "path" || before.type === "wave") && !!before.closed;
	if (was.length === now.length) {
		// Drawn the other way round: the other end of it is the same spot.
		const n = was.length;
		const turned = was.every((one, i) => one === now[n - 1 - i]);
		if (!turned || was.every((one, i) => one === now[i])) return same;
		return (address) => ({
			address: {
				...address,
				v: loop ? (n - 1 - address.v + n) % n : n - 1 - address.v,
				h: 1 - address.h,
				u: turnedAcross(before, address.u),
			},
			lost: false,
		});
	}
	const short = Math.min(was.length, now.length);
	let head = 0;
	while (head < short && was[head] === now[head]) head++;
	let tail = 0;
	while (tail < short - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
	const a0 = Math.max(0, head - 1);
	const [a1, b1] = [was.length - Math.max(1, tail), now.length - Math.max(1, tail)];
	// How far down a point is, of the whole: between two that stay, that is what a spot keeps its share of.
	const share = (f: FlowShape): ((v: number) => number)[] => {
		const { down, shares } = surfaceShares(f);
		const read = (from: number[], to: number[]) => (v: number) => {
			let i = 0;
			while (i < from.length - 2 && from[i + 1] < v) i++;
			const k = clamp((v - from[i]) / (from[i + 1] - from[i] || 1), 0, 1);
			return to[i] + (to[i + 1] - to[i]) * k;
		};
		return [read(down, shares), read(shares, down)];
	};
	const [toShare] = share(before);
	const [nowShare, fromShare] = share(after);
	return (address) => {
		const { v } = address;
		const of = now.length;
		if (v <= a0) return { address: { ...address, of }, lost: false };
		if (tail > 0 && v >= a1) return { address: { ...address, of, v: v - a1 + b1 }, lost: false };
		// Cut short: what was past the end has nowhere to be.
		if (tail === 0 && head === now.length)
			return { address: { ...address, of, v: of - 1 }, lost: v > of - 1 + 1e-6 };
		const from = toShare(a0);
		const k = (toShare(v) - from) / (toShare(a1) - from || 1);
		const to = nowShare(a0);
		return { address: { ...address, of, v: fromShare(to + (nowShare(b1) - to) * k) }, lost: false };
	};
}

/** How far down each row of a shape is, in what it is drawn from and as a share of the whole. */
function surfaceShares(f: FlowShape): { down: number[]; shares: number[] } {
	const own = { ...f, o: undefined, r: undefined } as FlowShape;
	return sheetsOf(own, new PieceWriter(1))[0] ?? { down: [0, 1], shares: [0, 1] };
}

/**
 * Takes hold of `frames` as they stand on `before`, and answers what puts
 * them on any other state of it, in the same order. What is further off than
 * `within` goes only where the whole shape does.
 */
export function carrier(
	before: FlowShape,
	frames: readonly Frame[],
	within = ON_SURFACE,
): (after: FlowShape) => Carried[] {
	const surface = surfaceOf(before);
	const held = frames.map((thing) => {
		const found = surface.find(thing.o, undefined, within);
		const spot = found && surface.at(found.address);
		return found && spot ? { address: found.address, off: seenFrom(spot, thing) } : null;
	});
	const own = frames.map((thing) => seenFrom(frameOf(before), thing));
	return (after) => {
		const now = surfaceOf(after);
		const to = matched(before, after);
		return held.map((thing, i): Carried => {
			if (thing) {
				const { address, lost } = to(thing.address);
				const spot = now.at(address);
				if (spot) {
					const put = putFrom(spot, thing.off);
					return lost || spot.lost ? { ...put, lost: true } : put;
				}
			}
			return { ...putFrom(frameOf(after), own[i]), loose: true };
		});
	};
}

/** `frames`, rigid things that stand on `before`, as they stand on `after`: see `carrier`. */
export const carry = (
	before: FlowShape,
	after: FlowShape,
	frames: readonly Frame[],
	within?: number,
): Carried[] => carrier(before, frames, within)(after);

// ---------------------------------------------------------------------------
// A path drawn on a shape
// ---------------------------------------------------------------------------

const fine = (v: number, by: number) => Math.round(v * by) / by || 0;

/** `path`, whose points are on or near `under`, made to lie on it: `id` is what that is called. A point far from it is held as it is. */
export function drawnOn(path: PathShape, under: FlowShape, id: string): PathShape {
	const surface = surfaceOf(under);
	const axes = shapeAxes(path);
	const at = path.pts.map(({ p, n }) => {
		const facing =
			n && (more(more(more([0, 0, 0], axes[0], n[0]), axes[1], n[1]), axes[2], n[2]) as Vec);
		const found = surface.find(outOf(path, p), facing, Number.POSITIVE_INFINITY);
		if (!found) throw new Error("There is no surface to draw on");
		const { address, off } = found;
		return {
			address: {
				...address,
				v: fine(address.v, 1e6),
				h: fine(address.h, 1e6),
				u: fine(address.u, 1e6),
			},
			off: {
				o: off.o.map((v) => fine(v, 1e4)) as Vec,
				r: off.r.map((axis) => axis.map((v) => clamp(fine(v, 1e7), -1, 1))) as [Vec, Vec, Vec],
			},
		};
	});
	return layOn({ ...path, on: { shape: id, at } }, under).path;
}

/**
 * `path` laid anew on `under`: each of its points where its spot is now, its
 * pieces facing as the surface does there. `lost` points had a spot that is
 * gone. The path itself, where it lies on nothing.
 */
export function layOn(path: PathShape, under: FlowShape): { path: PathShape; lost: number } {
	const { on } = path;
	if (!on || on.at.length !== path.pts.length) return { path, lost: 0 };
	const surface = surfaceOf(under);
	const axes = shapeAxes(path);
	let lost = 0;
	const pts = path.pts.map((q, i) => {
		const { address, off } = on.at[i];
		const spot = surface.at(address);
		if (!spot || spot.lost) lost++;
		if (!spot) return q;
		const { o, r } = putFrom(spot, off);
		return { ...q, p: into(path, o), n: axes.map((axis) => dot(axis, r[1])) as unknown as Vec };
	});
	return { path: { ...path, pts }, lost };
}
