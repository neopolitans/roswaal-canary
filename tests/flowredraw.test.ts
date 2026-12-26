/** Lines changed by hand: drawn over (`core/flow/redraw.ts`), and by the points that matter (`handles.ts`). */

import { describe, expect, it } from "vitest";
import { keyPoints, sharesOf } from "../src/core/flow/handles.js";
import {
	PATH_STYLE,
	type PathPoint,
	type PathShape,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { drawnOver } from "../src/core/flow/redraw.js";
import { somePath, tidy, zigzag } from "./flowshapes.js";

const line = (n: number, y: (t: number) => number, more: Partial<PathShape> = {}): PathShape =>
	tidy({
		type: "path",
		pts: Array.from({ length: n }, (_, i): PathPoint => {
			const t = i / (n - 1);
			return { p: [t * 40, y(t), 0], w: 1 + t };
		}),
		face: [0, 0, 1],
		s: PATH_STYLE,
		...more,
	});
const way = (places: readonly Vec[]): PathPoint[] => places.map((p) => ({ p }));
const run = (a: Vec, b: Vec, bow: number, n = 9): Vec[] =>
	Array.from({ length: n }, (_, i) => {
		const t = i / (n - 1);
		return [
			a[0] + (b[0] - a[0]) * t,
			a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * bow,
			a[2] + (b[2] - a[2]) * t,
		];
	});
const bends = ({ pts, closed }: PathShape) => {
	let most = 0;
	const n = pts.length;
	for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
		const [a, b, c] = [pts[(i + n - 1) % n].p, pts[i].p, pts[(i + 1) % n].p];
		const [u, v] = [b.map((x, q) => x - a[q]), c.map((x, q) => x - b[q])];
		const [l, m] = [Math.hypot(...u), Math.hypot(...v)];
		if (l < 0.01 || m < 0.01) return 180;
		const cos = u.reduce((sum, x, q) => sum + x * v[q], 0) / (l * m);
		most = Math.max(most, (Math.acos(Math.min(1, cos)) * 180) / Math.PI);
	}
	return most;
};

describe("a line drawn over", () => {
	const flat = line(11, () => 0);
	it("has the hand's way between where that left it and came back, and is as it was beside that", () => {
		for (const back of [false, true]) {
			const over = run([10, 0.6, 0], [30, -0.5, 0], 6);
			const own = way(back ? [...over].reverse() : over);
			const ends = back ? { from: 7.5, to: 2.5 } : { from: 2.5, to: 7.5 };
			const made = drawnOver(flat, own, ends);
			expect(made.pts[0]).toEqual(flat.pts[0]);
			expect(made.pts.at(-1)).toEqual(flat.pts.at(-1));
			const at = (x: number) =>
				made.pts.reduce((a, b) => (Math.abs(b.p[0] - x) < Math.abs(a.p[0] - x) ? b : a));
			expect(at(20).p[1]).toBeCloseTo(6, 0);
			expect(at(10).p[1]).toBeCloseTo(0, 1);
			expect(at(30).p[1]).toBeCloseTo(0, 1);
			expect(made.pts.map(({ p }) => p[0])).toEqual(
				[...made.pts.map(({ p }) => p[0])].sort((a, b) => a - b),
			);
			expect(bends(made)).toBeLessThan(60);
			// Twice as wide at its end as at its start still, and evenly.
			for (const { p, w = 1 } of made.pts) expect(w).toBeCloseTo(1 + p[0] / 40, 1);
		}
	});
	it("goes where the hand went where that does not come back, and is drawn on from an end", () => {
		const off = drawnOver(flat, way(run([12, 0, 0], [26, 14, 0], 0)), { from: 3, to: null });
		expect(off.pts[0]).toEqual(flat.pts[0]);
		expect(off.pts.at(-1)?.p).toEqual([26, 14, 0]);
		expect(off.pts.every(({ p }) => p[0] <= 26)).toBe(true);
		const other = drawnOver(flat, way(run([28, 0, 0], [14, 14, 0], 0)), { from: 7, to: null });
		expect(other.pts[0].p).toEqual([14, 14, 0]);
		expect(other.pts.at(-1)).toEqual(flat.pts.at(-1));
		const on = drawnOver(flat, way(run([40, 0, 0], [30, 14, 0], 0)), { from: 10, to: null });
		expect(on.pts.slice(0, 10)).toEqual(flat.pts.slice(0, 10));
		expect(on.pts.at(-1)?.p).toEqual([30, 14, 0]);
		const before = drawnOver(flat, way(run([0, 0, 0], [12, 9, 0], 0)), { from: 0, to: null });
		expect(before.pts[0].p).toEqual([12, 9, 0]);
		expect(before.pts.slice(-10)).toEqual(flat.pts.slice(-10));
	});
	it("stays a loop, on the side that was drawn", () => {
		const round = tidy({
			...flat,
			closed: true,
			pts: Array.from({ length: 12 }, (_, i): PathPoint => {
				const a = (i / 12) * Math.PI * 2;
				return { p: [Math.cos(a) * 10, Math.sin(a) * 10, 0] };
			}),
		});
		// Over its start, from two hours before that to two after, further out.
		const own = Array.from({ length: 9 }, (_, i): Vec => {
			const a = ((i - 4) / 4) * (Math.PI / 3);
			const r = 10 + Math.cos(((i - 4) / 4) * (Math.PI / 2)) * 5;
			return [Math.cos(a) * r, Math.sin(a) * r, 0];
		});
		for (const goes of [own, [...own].reverse()]) {
			const [from, to] = goes === own ? [10, 2] : [2, 10];
			const made = drawnOver(round, way(goes), { from, to });
			expect(made.closed).toBe(true);
			expect(Math.max(...made.pts.map(({ p }) => p[0]))).toBeCloseTo(15, 0);
			expect(Math.min(...made.pts.map(({ p }) => p[0]))).toBeCloseTo(-10, 0);
			expect(bends(made)).toBeLessThan(60);
		}
	});
	it("can be made whatever is drawn over whatever, with no more points than a line may have", () => {
		for (let seed = 1; seed < 40; seed++) {
			const f = seed % 2 ? somePath(seed) : zigzag(seed);
			const top = f.pts.length - 1;
			const from = (seed * 0.37) % top;
			const to = seed % 3 ? (seed * 0.71) % top : null;
			const own = way(run(f.pts[Math.round(from)].p, [seed, 9, 4], 3, seed % 5 ? 12 : 250));
			const made = drawnOver(f, own, { from, to });
			expect(readRecipe(made).problem, String(seed)).toBeUndefined();
			expect(made.s).toEqual(f.s);
		}
	});
});

describe("the points that matter", () => {
	it("are the two ends of a hand's line between two posts, and not the twenty it has", () => {
		expect(keyPoints(line(24, (t) => Math.sin(t * 40) * 0.2))).toEqual([0, 23]);
	});
	it("are its ends, its corners, and where it bends round", () => {
		const bent = line(33, (t) => Math.sin(t * Math.PI * 2) * 12);
		const keys = keyPoints(bent);
		expect(keys.length).toBeLessThan(8);
		expect(keys).toEqual(expect.arrayContaining([0, 32]));
		// The top of the one bend, and the foot of the other.
		expect(keys.some((i) => Math.abs(i - 8) < 3)).toBe(true);
		expect(keys.some((i) => Math.abs(i - 24) < 3)).toBe(true);
		const pts = bent.pts.map((q, i) => (i === 5 ? { ...q, sharp: true } : q));
		expect(keyPoints({ ...bent, pts })).toContain(5);
	});
	it("take what is between them along, less the nearer that is to one that stays", () => {
		const f = line(11, () => 0);
		const part = sharesOf(f, [5], [0, 5, 10]);
		expect(part[5]).toBe(1);
		expect([part[0], part[10]]).toEqual([0, 0]);
		expect(part.slice(0, 6)).toEqual([...part.slice(0, 6)].sort((a, b) => a - b));
		expect(sharesOf(f, [0, 10], [0, 10])).toEqual(Array(11).fill(1));
		const loop = { ...f, closed: true };
		const round = sharesOf(loop, [0], [0, 5]);
		// A third of the way back to its start from where it stays, the other way round.
		expect(round[10]).toBeCloseTo(0.26, 2);
	});
});
