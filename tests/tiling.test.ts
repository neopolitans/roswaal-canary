/**
 * Tiled duplicates' places (core/tiling.ts): a line, a grid, stairs and a
 * bend of a piece at any rotation, with its corners worked out here apart
 * from the maths under test.
 */

import { describe, expect, it } from "vitest";
import {
	firstTile,
	flatAxes,
	isRing,
	nudged,
	TILE_INSTANCES,
	TILE_MOST,
	type TileBlock,
	type TileMove,
	type TileRecipe,
	tileBends,
	tileMost,
	tileMoves,
	tileRadius,
	tileSaid,
	tileSpots,
	tileTotal,
	tileUp,
	turnAboutAxis,
	upAxis,
	withAxis,
	withBend,
	withShape,
	withTile,
} from "../src/core/tiling.js";

type V = readonly number[];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V) => a.map((v, i) => v - b[i]);
const far = (a: V, b: V) => Math.hypot(...sub(a, b));
const cols = (m: V) => [0, 1, 2].map((j) => [m[j], m[3 + j], m[6 + j]]);
const times = (a: V, b: V) =>
	[0, 1, 2].flatMap((i) =>
		[0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]),
	);
const go = (m: TileMove, p: V) =>
	[0, 1, 2].map((i) => m.r[i * 3] * p[0] + m.r[i * 3 + 1] * p[1] + m.r[i * 3 + 2] * p[2] + m.t[i]);
/** A turn about X, then Z, then Y, in degrees. */
const turned = (x: number, y: number, z: number) =>
	times(
		turnAboutAxis([0, 1, 0], y),
		times(turnAboutAxis([0, 0, 1], z), turnAboutAxis([1, 0, 0], x)),
	);
const block = (size: V, turn: V = turned(0, 0, 0), centre: V = [10, 5, -3]): TileBlock => ({
	axes: cols(turn),
	size,
	centre,
});
const corners = (b: TileBlock) =>
	[0, 1, 2, 3, 4, 5, 6, 7].map((c) =>
		[0, 1, 2].map((a) =>
			b.axes.reduce(
				(sum, axis, j) => sum + (axis[a] * b.size[j] * (c & (1 << j) ? 1 : -1)) / 2,
				b.centre[a],
			),
		),
	);
/** How deep two boxes are in one another, by the axis they are least so: 0 or less, apart. */
const overlap = (b: TileBlock, m: TileMove, n: TileMove) => {
	const [p, q] = [m, n].map((move) => corners(b).map((c) => go(move, c)));
	const dirs = [m, n].flatMap((move) => b.axes.map((axis) => sub(go(move, axis), move.t)));
	const cross = dirs
		.slice(0, 3)
		.flatMap((u) =>
			dirs
				.slice(3)
				.map((v) => [
					u[1] * v[2] - u[2] * v[1],
					u[2] * v[0] - u[0] * v[2],
					u[0] * v[1] - u[1] * v[0],
				]),
		);
	let least = Number.POSITIVE_INFINITY;
	for (const d of [...dirs, ...cross]) {
		const l = Math.hypot(...d);
		if (l < 1e-6) continue;
		const [a, c] = [p, q].map((pts) => pts.map((x) => dot(x, d) / l));
		least = Math.min(
			least,
			Math.min(Math.max(...a), Math.max(...c)) - Math.max(Math.min(...a), Math.min(...c)),
		);
	}
	return least;
};

/** Upright, turned, tilted, rolled on its side, and upside down. */
const TURNS: [string, number[]][] = [
	["upright", turned(0, 0, 0)],
	["turned 30", turned(0, 30, 0)],
	["tilted 20", turned(20, 15, 0)],
	["rolled 90", turned(0, 40, 90)],
	["on its back", turned(90, 0, 0)],
	["upside down", turned(180, 25, 0)],
	["every way", turned(33, -71, 12)],
];
const SIZE = [8, 3, 0.5];
const line = (b: TileBlock, more: Partial<TileRecipe> = {}): TileRecipe => ({
	...firstTile(b, TILE_MOST),
	...more,
});

describe("the up axis", () => {
	it("is Y until another is nearer straight up", () => {
		expect(upAxis(block(SIZE))).toEqual({ axis: 1, sign: 1 });
		expect(upAxis(block(SIZE, turned(20, 15, 0)))).toEqual({ axis: 1, sign: 1 });
		expect(upAxis(block(SIZE, turned(180, 25, 0)))).toEqual({ axis: 1, sign: -1 });
		expect(upAxis(block(SIZE, turned(0, 40, 90))).axis).toBe(0);
		expect(upAxis(block(SIZE, turned(90, 0, 0))).axis).toBe(2);
		expect(flatAxes(block(SIZE, turned(0, 40, 90)))).toEqual([1, 2]);
	});

	it("points up at any rotation, so stairs climb", () => {
		for (const [, turn] of TURNS) expect(tileUp(block(SIZE, turn))[1]).toBeGreaterThan(0.5);
	});
});

describe("the list of places", () => {
	it("begins with the original, not moved to the last bit", () => {
		for (const [, turn] of TURNS) {
			const b = block(SIZE, turn);
			for (const r of [
				line(b),
				line(b, { shape: "grid" }),
				line(b, { shape: "stairs", rise: 1 }),
				line(b, { bend: true, turn: 17 }),
			]) {
				const first = tileMoves(r, b)[0];
				expect(first.r).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
				expect(first.t).toEqual([0, 0, 0]);
			}
		}
	});

	it.each(TURNS)("a line touches along each axis, %s", (_, turn) => {
		const b = block(SIZE, turn);
		for (const axis of [0, 1, 2] as const)
			for (const dir of [1, -1] as const)
				for (const gap of [0, 1.25, -0.25]) {
					const moves = tileMoves(line(b, { axis, dir, gap, n: 6 }), b);
					expect(moves).toHaveLength(6);
					moves.forEach((m, i) => {
						const by = sub(go(m, b.centre), b.centre);
						for (const a of [0, 1, 2] as const)
							expect(dot(by, b.axes[a])).toBeCloseTo(a === axis ? i * dir * (SIZE[a] + gap) : 0, 9);
					});
				}
	});

	it("is as true at the 500th copy as at the second", () => {
		const b = block([0.1, 0.1, 0.1]);
		const last = tileMoves(line(b, { n: 500 }), b)[499];
		expect(last.t[0]).toBeCloseTo(49.9, 9);
	});

	it.each(TURNS)("a grid is its counts, each touching its neighbours, %s", (_, turn) => {
		const b = block(SIZE, turn);
		const [u, v] = flatAxes(b);
		const moves = tileMoves(line(b, { shape: "grid", nu: 4, nv: 3, dv: -1 }), b);
		expect(moves).toHaveLength(12);
		const at = (i: number, j: number) => sub(go(moves[j * 4 + i], b.centre), b.centre);
		expect(dot(at(3, 2), b.axes[u])).toBeCloseTo(3 * SIZE[u], 9);
		expect(dot(at(3, 2), b.axes[v])).toBeCloseTo(-2 * SIZE[v], 9);
		expect(overlap(b, moves[0], moves[5])).toBeLessThan(1e-9);
	});

	it.each(TURNS)("stairs rise straight up from the piece's own top, %s", (_, turn) => {
		const b = block(SIZE, turn);
		const r = withShape(line(b), b, TILE_MOST, "stairs", false);
		const up = upAxis(b).axis;
		expect(r.rise).toBe(SIZE[up]);
		const at = go(tileMoves(r, b)[4], b.centre);
		expect(dot(sub(at, b.centre), tileUp(b))).toBeCloseTo(4 * SIZE[up], 9);
		expect(at[1]).toBeGreaterThan(b.centre[1]);
	});

	it.each(TURNS)("a turn on the spot leaves each middle on the line, %s", (_, turn) => {
		const b = block(SIZE, turn);
		const straight = tileMoves(line(b), b);
		const spun = tileMoves(line(b, { turn: 15 }), b);
		spun.forEach((m, i) => {
			expect(far(go(m, b.centre), go(straight[i], b.centre))).toBeLessThan(1e-9);
			expect(far(m.r, turnAboutAxis(tileUp(b), i * 15))).toBeLessThan(1e-9);
		});
	});

	it.each(TURNS)("a bend's near corners meet, and nothing overlaps, %s", (_, turn) => {
		const b = block(SIZE, turn);
		for (const axis of flatAxes(b))
			for (const degrees of [5, 15, -30, 90, 120]) {
				const r = line(b, { axis, bend: true, turn: degrees, n: 3 });
				const moves = tileMoves(r, b);
				const near = Math.min(
					...corners(b).flatMap((c) =>
						corners(b).map((d) => far(go(moves[0], c), go(moves[1], d))),
					),
				);
				expect(near).toBeLessThan(1e-6);
				expect(overlap(b, moves[0], moves[1])).toBeLessThan(1e-6);
			}
	});

	it.each(TURNS)("a ring closes, on one circle, %s", (_, turn) => {
		const b = block(SIZE, turn);
		for (const n of [3, 8, 13, 40]) {
			const r = withTile(withShape(line(b), b, TILE_MOST, "ring", false), b, TILE_MOST, "n", n);
			expect(isRing(r)).toBe(true);
			const moves = tileMoves(r, b);
			const mid = moves.map((m) => go(m, b.centre));
			const middle = [0, 1, 2].map((a) => mid.reduce((s, p) => s + p[a], 0) / n);
			for (const p of mid) expect(far(p, middle)).toBeCloseTo(tileRadius(r, b), 6);
			// The last meets the first as any two do.
			expect(far(mid[0], mid[n - 1])).toBeCloseTo(far(mid[0], mid[1]), 6);
			expect(overlap(b, moves[n - 1], moves[0])).toBeLessThan(1e-6);
		}
	});

	it("moves rigidly: every one is a turn and a shift", () => {
		const b = block(SIZE, turned(33, -71, 12));
		for (const m of tileMoves(
			line(b, { shape: "stairs", rise: 2, bend: true, turn: 22.5, n: 40 }),
			b,
		)) {
			const [x, y, z] = cols(m.r);
			for (const c of [x, y, z]) expect(Math.hypot(...c)).toBeCloseTo(1, 9);
			expect(Math.abs(dot(x, y)) + Math.abs(dot(y, z)) + Math.abs(dot(x, z))).toBeLessThan(1e-9);
		}
	});

	it("turns by whole quarters exactly", () => {
		expect(turnAboutAxis([0, 1, 0], 90)).toEqual([0, 0, 1, 0, 1, 0, -1, 0, 0]);
		expect(turnAboutAxis([0, 1, 0], -270)).toEqual(turnAboutAxis([0, 1, 0], 90));
		expect(turnAboutAxis([0, 1, 0], 720)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
	});
});

describe("changing a recipe", () => {
	const b = block(SIZE);
	it("keeps to 500 copies and 2,000 instances, whichever is first", () => {
		expect(tileMost(1)).toBe(TILE_MOST);
		expect(tileMost(23)).toBe(87);
		expect(tileMost(TILE_INSTANCES)).toBe(2);
		expect(tileMost(TILE_INSTANCES + 1)).toBe(1);
		for (const instances of [1, 4, 5, 23, 900])
			for (const [f, v] of [
				["n", 1e9],
				["nu", 1e9],
				["nv", 1e9],
			] as const) {
				const most = tileMost(instances);
				const r = withTile(
					line(b, f === "n" ? { n: 2 } : { shape: "grid", nu: 1, nv: 2 }),
					b,
					most,
					f,
					v,
				);
				expect(tileTotal(r)).toBeLessThanOrEqual(most);
				expect((tileTotal(r) - 1) * instances).toBeLessThanOrEqual(TILE_INSTANCES);
				expect(tileSpots(r, b)).toHaveLength(tileTotal(r));
			}
	});

	it("opens within them", () => {
		for (const most of [2, 3, 5, 9, 500]) {
			const r = firstTile(b, most);
			expect(r.n).toBeLessThanOrEqual(most);
			expect(r.nu * r.nv).toBeLessThanOrEqual(most);
			expect(r.nu * r.nv).toBeGreaterThan(1);
		}
	});

	it("never makes a set of one, nor a step of nothing", () => {
		expect(withTile(line(b), b, 500, "n", -4).n).toBe(2);
		const grid = line(b, { shape: "grid", nu: 1, nv: 2 });
		expect(tileTotal(withTile(grid, b, 500, "nv", 0))).toBe(2);
		expect(withTile(line(b), b, 500, "gap", -99).gap).toBe(-7.9);
		expect(withTile(line(b), b, 500, "gap", Number.NaN).gap).toBe(0);
	});

	it("closes a ring at any count, and opens it when the turn is set", () => {
		const ring = withShape(line(b), b, 500, "ring", false);
		expect(ring).toMatchObject({ n: 8, turn: 45, bend: true, closed: true });
		expect(withTile(ring, b, 500, "n", 2)).toMatchObject({ n: 3, turn: 120 });
		expect(withTile(ring, b, 500, "turn", 30)).toMatchObject({ turn: 30, closed: false });
		expect(withShape(ring, b, 500, "line", false)).toMatchObject({ turn: 0, closed: false });
		// A spiral: stairs keep the bend.
		expect(withShape(ring, b, 500, "stairs", false)).toMatchObject({
			bend: true,
			turn: 45,
			rise: 3,
		});
	});

	it("bends only along the ground", () => {
		const up = withAxis(line(b, { bend: true, turn: 15 }), b, 1);
		expect(up).toMatchObject({ axis: 1, bend: false, n: 2 });
		expect(tileBends({ ...up, bend: true }, b)).toBe(false);
		expect(withBend(up, b, true)).toMatchObject({ axis: 0, bend: true, turn: 15 });
		expect(withBend(line(b, { turn: 300 }), b, true).turn).toBe(120);
	});

	it("sends stairs along a step's short side, until the line was aimed", () => {
		const step = block([5, 0.5, 2]);
		expect(withShape(line(step), step, 500, "stairs", false).axis).toBe(2);
		expect(withShape(line(step), step, 500, "stairs", true).axis).toBe(0);
	});

	it("nudges to whole steps", () => {
		expect(nudged(1.3, 0.5, 1)).toBe(1.5);
		expect(nudged(1.3, 0.5, -1)).toBe(1);
		expect(nudged(1.5, 0.5, 1)).toBe(2);
		expect(nudged(0.30000000000000004, 0.1, 1)).toBe(0.4);
	});

	it("says what it comes to", () => {
		expect(tileSaid(line(b), b, false)).toBe("8 studs from one to the next, 40 in all");
		expect(tileSaid(line(b, { shape: "grid", nu: 4, nv: 3, gap: 1 }), b, false)).toBe(
			"35 × 3.5 studs",
		);
		expect(tileSaid(withShape(line(b), b, 500, "ring", false), b, true)).toMatch(/a full circle$/);
		expect(tileSaid(line(b, { shape: "stairs", rise: 3 }), b, true)).toBe("40 studs long, 12 up");
	});
});
