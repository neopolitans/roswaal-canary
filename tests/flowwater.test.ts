/**
 * Water as shapes (src/core/flow/waves.ts, falls.ts, ripples.ts, swell.ts):
 * the side a wave breaks to, what a fall lands on, how rings are broken, and
 * all of them read, moved, turned, scaled, mirrored and stood on.
 */

import { describe, expect, it } from "vitest";
import { groundOf } from "../src/core/flow/drape.js";
import { fallNet, fallsTo } from "../src/core/flow/falls.js";
import { PieceWriter } from "../src/core/flow/pieces.js";
import {
	type FallShape,
	type FlowShape,
	RIPPLES_STYLE,
	type RipplesShape,
	readRecipe,
	type Vec,
	WAVE_STYLE,
	type WaveShape,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces, writeShape } from "../src/core/flow/shape.js";
import { carry, surfaceOf } from "../src/core/flow/surface.js";
import {
	flipShape,
	moveShape,
	outOf,
	sizeShape,
	spinShape,
	tidyShape,
} from "../src/core/flow/transform.js";
import { waveNet } from "../src/core/flow/waves.js";
import {
	add,
	cross,
	dot,
	length,
	someBreaker,
	someFall,
	someSwell,
	someWake,
	someWave,
	sub,
	tidy,
	type V,
} from "./flowshapes.js";

const wave = (style: Partial<WaveShape["s"]> = {}): WaveShape =>
	tidy({
		type: "wave",
		pts: [{ p: [-15, 0, 0] }, { p: [0, 0, -2] }, { p: [15, 0, 0] }],
		s: { ...WAVE_STYLE, ...style },
	});
const drops = tidy({
	type: "ripples",
	pts: [{ p: [0, 0, 0] }],
	s: RIPPLES_STYLE,
} satisfies RipplesShape);
const ALL: [string, FlowShape][] = [
	["a wave", someWave(3)],
	["a wave round something", someWave(6)],
	["a wave as they are made now", someBreaker(3)],
	["such a wave round something", someBreaker(6)],
	["a fall from an edge", someFall(2)],
	["a fall from a point", someFall(1)],
	["ripples", drops],
	["a wake", someWake()],
	["a swell", someSwell(4)],
];

/** Where the edge of a wave's lip is in the middle of it, and the place on the water under its crest's line there, in the world. */
function lip(f: WaveShape): { tip: V; line: V } {
	const { points, stations, across } = waveNet(f);
	const i = stations >> 1;
	const at = (j: number) => {
		const o = (i * across + j) * 3;
		return outOf(f, [points[o], points[o + 1], points[o + 2]]);
	};
	const foot = [at(0), at(across - 1)];
	return { tip: at((across - 1) / 2), line: add(foot[0], sub(foot[1], foot[0]), f.s.lean) };
}
/** Whether it breaks to the right of the way its line goes, seen from above. */
function toTheRight(f: WaveShape): boolean {
	const { tip, line } = lip(f);
	const [a, b] = [f.pts[0].p, f.pts[f.pts.length - 1].p].map((p) => outOf(f, p));
	const up = sub(outOf(f, [0, 1, 0]), outOf(f, [0, 0, 0]));
	return dot(sub(tip, line), cross(sub(b, a), up)) > 0;
}

describe.each(ALL)("%s", (_, f) => {
	it("is the same every time, in whole pieces", () => {
		const pieces = shapePieces(f);
		expect(pieces.length).toBeGreaterThan(20);
		expect(shapePieces(JSON.parse(JSON.stringify(f)))).toEqual(pieces);
		for (const q of pieces) {
			const numbers = [...q.p, ...q.x, ...q.y, ...q.z, ...q.s, ...q.c];
			if (!numbers.every(Number.isFinite)) throw new Error("a number is not one");
			if (!q.s.every((v) => v > 0)) throw new Error(`a size of ${q.s}`);
			if (Math.abs(dot(q.x, cross(q.y, q.z)) - 1) > 1e-5) throw new Error("not square");
		}
	});
	it("is read back from its recipe as it was", () => {
		expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
		expect(readRecipe({ ...f, s: { ...("s" in f ? f.s : {}), foam: "white" } }).problem).toMatch(
			/not a colour/,
		);
		expect(readRecipe({ type: f.type }).problem).toBeDefined();
	});
	it("is as it was, only larger, sized the same every way", () => {
		const about: Vec = [3, 1, 2];
		const was = shapePieces(f);
		const now = shapePieces(tidyShape(sizeShape(f, [2, 2, 2], about)));
		// Pieces may stand out by so much and no more, whatever their size: a few are cut otherwise.
		expect(Math.abs(now.length - was.length) / was.length).toBeLessThan(0.3);
		const box = (list: typeof was) =>
			[0, 1, 2].map((k) => [
				Math.min(...list.map((q) => q.p[k])),
				Math.max(...list.map((q) => q.p[k])),
			]);
		const [a, b] = [box(was), box(now)];
		for (let k = 0; k < 3; k++)
			for (const end of [0, 1])
				expect(Math.abs(b[k][end] - (about[k] + (a[k][end] - about[k]) * 2))).toBeLessThan(1.6);
	});
	it("holds what stands on it, moved, turned and changed", () => {
		const surface = surfaceOf(f);
		const things = shapePieces(f).flatMap((q, i) => {
			const found = i % 7 === 0 ? surface.find(q.p) : null;
			const spot = found && surface.at(found.address);
			return spot ? [{ o: spot.o, r: spot.r }] : [];
		});
		expect(things.length).toBeGreaterThan(3);
		carry(f, f, things).forEach((put, i) => {
			expect(length(sub(put.o, things[i].o))).toBeLessThan(1e-4);
		});
		const go = (one: FlowShape) => moveShape(spinShape(one, [1, 2, 0], 40, [0, 0, 0]), [9, 1, 4]);
		carry(f, go(f), things).forEach((put, i) => {
			const as = go({ type: "blocks", blocks: [], o: things[i].o, r: things[i].r });
			expect(length(sub(put.o, as.o as Vec))).toBeLessThan(1e-4);
			expect(put.lost ?? put.loose).toBeUndefined();
		});
	});
});

describe("a wave", () => {
	it("breaks to the side it is told, larger or turned as well, and to the other mirrored", () => {
		for (const breaks of ["left", "right"] as const) {
			const f = wave({ breaks, curl: 120 });
			const right = breaks === "right";
			expect(toTheRight(f)).toBe(right);
			expect(toTheRight(sizeShape(f, [3, 3, 3], [0, 0, 0]))).toBe(right);
			expect(toTheRight(spinShape(f, [0.2, 1, 0], 130, [0, 0, 0]))).toBe(right);
			const other = flipShape(f, [0, 0, 0]);
			expect(toTheRight(other)).toBe(!right);
			// And is its mirror.
			const [a, b] = [lip(f).tip, lip(other).tip];
			expect(length(sub([-a[0], a[1], a[2]], b))).toBeLessThan(1e-6);
		}
	});
	it("is as high as it says, and rises out of the water and goes back in", () => {
		const { points, stations, across } = waveNet(wave({ high: 12 }));
		const high = Array.from({ length: stations }, (_, i) =>
			Math.max(...Array.from({ length: across }, (_, j) => points[(i * across + j) * 3 + 1])),
		);
		expect(Math.max(...high)).toBeGreaterThan(11);
		expect(Math.max(...high)).toBeLessThan(12.01);
		expect(high[0]).toBeLessThan(0.1);
		expect(high[stations - 1]).toBeLessThan(0.1);
	});
	it("turns its lip over as far as it is told", () => {
		const reach = (curl: number) => {
			const { tip, line } = lip(wave({ curl, high: 10 }));
			return { out: Math.hypot(tip[0] - line[0], tip[2] - line[2]), up: tip[1] };
		};
		// Upright, then thrown forward, then down under itself.
		expect(reach(0).up).toBeCloseTo(10, 0);
		expect(reach(100).out).toBeGreaterThan(reach(0).out + 1);
		expect(reach(230).up).toBeLessThan(reach(100).up - 1);
	});
	it("has claws, lines and drops, or none", () => {
		const count = (s: Partial<WaveShape["s"]>) => shapePieces(wave(s)).length;
		const bare = count({ claws: 0, lines: 0, drops: 0 });
		expect(count({ claws: 20, lines: 0, drops: 0 })).toBeGreaterThan(bare + 60);
		expect(count({ claws: 0, lines: 3, drops: 0 })).toBeGreaterThan(bare + 30);
		expect(count({ claws: 0, lines: 0, drops: 9 })).toBeGreaterThan(bare + 4);
	});
	it("is drawn in fewer pieces where it is low", () => {
		const none = { claws: 0, lines: 0, drops: 0, foamAt: 1, vary: 0, rows: 10 };
		const f = wave({ ...none, ends: 0.5 });
		const { stations, across } = waveNet(f);
		const out = new PieceWriter();
		writeShape(f, out);
		/** How many parts of its surface have a piece to themselves, from station `i` to the next. */
		const row = (i: number) =>
			new Set(out.cells.subarray(0, out.count).filter((c) => Math.floor(c / (across - 1)) === i))
				.size;
		expect(row(stations >> 1)).toBe(across - 1);
		expect(row(1)).toBeLessThan(across - 1);
	});
	it("has more claws where it is high than towards its ends", () => {
		const count = (f: WaveShape) => shapePieces(f).map((q) => Math.abs(q.p[0]));
		const plain = { lines: 0, drops: 0, ends: 0.5, claw: 1 };
		const [all, bare] = [count(wave({ ...plain, claws: 30 })), count(wave({ ...plain, claws: 0 }))];
		const within = (xs: number[], a: number, b: number) => xs.filter((x) => x >= a && x < b).length;
		const claws = (a: number, b: number) => within(all, a, b) - within(bare, a, b);
		expect(claws(0, 5)).toBeGreaterThan(claws(5, 10));
		expect(claws(5, 10)).toBeGreaterThan(claws(10, 99));
	});
});

describe("a fall", () => {
	const fall: FallShape = tidy({
		...someFall(2),
		pts: [{ p: [0, 20, 0] }],
		way: [0, 0, 1],
		s: { ...someFall(2).s, drop: 20, speed: 2, width: 3, vary: 0, curves: undefined },
	});
	const block = (p: Vec, s: Vec): FlowShape => ({
		type: "blocks",
		blocks: [{ p, s, c: "#808080" }],
	});

	it("goes out and down as what is thrown does", () => {
		const { points, rows, strands, down } = fallNet(fall);
		for (let i = 0; i <= rows; i++) {
			if (down[i] < 0) continue;
			// The outer edge of the first strand, which has no fold.
			const o = i * strands * 9;
			const fallen = 20 - points[o + 1];
			expect(points[o + 2]).toBeCloseTo(Math.sqrt(2 * fallen), 0);
		}
	});
	it("runs together at its edge and where it lands, and parts in a few places between, low down", () => {
		const { points, rows, strands, down } = fallNet({
			...fall,
			s: { ...fall.s, width: 20, strands: 14, part: 0.6 },
		});
		let gaps = 0;
		for (let i = 0; i <= rows; i++)
			for (let j = 1; j < strands; j++) {
				const [a, b] = [i * strands * 3 + j * 3 - 1, i * strands * 3 + j * 3].map((k) =>
					points.slice(k * 3, k * 3 + 3),
				);
				if (length(sub([...a], [...b])) < 1e-6) continue;
				gaps++;
				expect(down[i]).toBeGreaterThan(0.3);
				expect(down[i]).toBeLessThan(0.95);
			}
		expect(gaps).toBeGreaterThan(0);
		expect(gaps).toBeLessThan((rows * strands) / 4);
	});
	it("lands on the first thing below it, past the edge it left", () => {
		const cliff = block([0, 9.95, -5], [20, 19.9, 10]);
		const pool = block([0, 0, 10], [40, 1, 40]);
		const ledge = block([0, 7, 6], [10, 1, 4]);
		const on = (...shapes: FlowShape[]) => groundOf(shapes.flatMap((f) => shapePieces(f)));
		expect(fallsTo(fall, on(cliff, pool))).toBeCloseTo(19.5, 1);
		expect(fallsTo(fall, on(cliff, pool, ledge))).toBeCloseTo(12.5, 1);
		expect(fallsTo(fall, on(cliff))).toBeNull();
		const go = <F extends FlowShape>(f: F): F =>
			moveShape(spinShape(f, [0, 1, 0], 70, [0, 0, 0]), [5, 3, 1]);
		expect(fallsTo(go(fall), on(go(cliff), go(pool)))).toBeCloseTo(19.5, 1);
	});
});

describe("ripples", () => {
	const of = (s: Partial<RipplesShape["s"]>) =>
		shapePieces(tidy({ ...drops, s: { ...drops.s, ...s } }));
	const far = (q: { p: V }) => Math.hypot(q.p[0], q.p[2]);

	it("are as many rings as it says, as far apart, and flat", () => {
		const pieces = of({ rings: 4, first: 5, gap: 5, vary: 0 });
		expect(new Set(pieces.map((q) => Math.round(far(q) / 5)))).toEqual(new Set([1, 2, 3, 4]));
		for (const q of pieces) expect(Math.abs(q.p[1])).toBeLessThan(1e-6);
	});
	it("are broken as much as it says, and whole with nothing left out", () => {
		const long = (broken: number) =>
			of({ rings: 1, first: 12, vary: 0, broken })
				.map((q) => q.s[0] * (q.g ? q.s[1] * q.s[2] * 0.5 : q.s[1] * q.s[2]))
				.reduce((sum, v) => sum + v, 0);
		expect(long(0.5) / long(0)).toBeGreaterThan(0.3);
		expect(long(0.5) / long(0)).toBeLessThan(0.75);
	});
	it("open out behind a boat, which is at the end of its line", () => {
		const pieces = shapePieces(
			tidy({
				...someWake({ rings: 1, open: 20, vary: 0 }),
				pts: [{ p: [0, 0, 0] }, { p: [0, 0, 30] }],
			}),
		);
		const wide = (from: number, to: number) =>
			Math.max(...pieces.filter((q) => q.p[2] > from && q.p[2] < to).map((q) => Math.abs(q.p[0])));
		expect(wide(24, 30)).toBeLessThan(4.5);
		expect(wide(0, 8)).toBeGreaterThan(9);
	});
});
