/** A sketch as its file (`core/sketches/sketchFile.ts`), and the points of a line (`line.ts`). */

import { describe, expect, it } from "vitest";
import { eased, JOINT, jointsOf, POINT, steadied, thinned } from "../src/core/sketches/line.js";
import {
	keptLine,
	linesGone,
	newLayer,
	outOf,
	type Paper,
	pageId,
	type Sketch,
	type SketchLine,
	withLines,
} from "../src/core/sketches/sketch.js";
import { readSketch, sketchMark, writeSketch } from "../src/core/sketches/sketchFile.js";

/** A line of `n` points a hand might draw, far from the middle of the place. */
const wave = (n: number, z = 0, lean = 0): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#23282f",
		wide: 0.1234567,
		strong: 1,
		points: new Float64Array(
			Array.from({ length: n }, (_, i) => [
				1843.1234 + i * 0.217,
				-3 + Math.sin(i / 5) * 2.3456,
				z && z + i / 7,
				0.5 + 0.4 * Math.sin(i / 9),
				lean && lean * Math.abs(Math.sin(i)),
			]).flat(),
		),
	});
const PAPER: Paper = {
	at: [1, 8, 2],
	right: [1, 0, 0],
	up: [0, 1, 0],
	size: [18, 13],
	solid: 0.86,
};
const sketch = (...lines: SketchLine[]): Sketch => ({
	pages: [
		{ id: pageId(), name: "Lines", hidden: false, paper: null, layers: [newLayer(lines)] },
		{ id: pageId(), name: "Front", hidden: true, paper: PAPER, layers: [newLayer([wave(4)])] },
	],
});
const read = (text: string): Sketch => {
	const back = readSketch(text);
	if ("problem" in back) throw new Error(back.problem);
	return back.sketch;
};
const plain = ({ pages }: Sketch) => pages.map(({ id: _, ...page }) => page);

describe("a sketch file", () => {
	it("is read as it was, and written again the same", () => {
		const all = sketch(wave(300), wave(80, 40, 0.6), wave(1));
		const text = writeSketch(all);
		const back = read(text);
		expect(plain(back)).toEqual(plain(all));
		expect(writeSketch(back)).toBe(text);
		// What was read has the kept text of nothing: made again from its points.
		expect(writeSketch(read(writeSketch(back)))).toBe(text);
	});

	it("is small, and a line drawn is a line of text", () => {
		const one = writeSketch(sketch(wave(300)));
		const two = writeSketch(sketch(wave(300), wave(200)));
		expect(two.split("\n").length - one.split("\n").length).toBe(1);
		expect((two.length - one.length) / 200).toBeLessThan(12);
	});

	it("says why it cannot be read", () => {
		const text = writeSketch(sketch(wave(3)));
		const without = (from: string, to: string) => readSketch(text.replace(from, to));
		expect(readSketch("{")).toEqual({ problem: "it is not JSON" });
		expect(readSketch("{}")).toEqual({ problem: "it is no sketch file" });
		expect(without('"version":1', '"version":2')).toEqual({
			problem: "it is from a newer Roswaal",
		});
		expect(without("#23282f", "red")).toEqual({ problem: "a line's colour is not #rrggbb" });
		expect(without('"pencil"', '"spray"')).toEqual({
			problem: "a line is of a kind not known here",
		});
		expect(without('"of":"xyp"', '"of":"xyq"')).toHaveProperty("problem");
		expect(without('"points":[0,', '"points":[0.5,')).toHaveProperty("problem");
		expect(without('"points":[0,', '"points":[1e300,')).toHaveProperty("problem");
		expect(without('"up":[0,1,0]', '"up":[1,1,0]')).toHaveProperty("problem");
	});

	it("is told from another by its mark", () => {
		expect(sketchMark(null)).toBe("");
		expect(sketchMark("a")).not.toBe(sketchMark("b"));
	});
});

describe("a change to a sketch", () => {
	it("leaves the one before as it was, and says what went", () => {
		const was = sketch(wave(5));
		const [page] = was.pages;
		const line = wave(9);
		const now = withLines(was, page.id, (lines) => [...lines, line]);
		expect(was.pages[0].layers[0].lines).toHaveLength(1);
		expect(now.pages[1]).toBe(was.pages[1]);
		expect(linesGone(was, now)).toEqual([]);
		expect(linesGone(now, was).map((gone) => gone.line)).toEqual([line]);
	});
	it("knows which way a paper faces", () => {
		expect(outOf(PAPER)).toEqual([0, 0, 1]);
	});
});

describe("a line's points", () => {
	const hand = (n: number, at: (i: number) => [number, number]) =>
		Array.from({ length: n }, (_, i) => {
			const [x, y] = at(i);
			return { x, y, p: [x / 10, y / 10, 0], press: 0.5, lean: 0 };
		});

	it("are steadied without being left behind: the ends stay where the hand was", () => {
		const raw = hand(60, (i) => [i * 4, (i % 2) * 2]);
		const q = steadied(raw, 9);
		expect([q[0], q[1]]).toEqual([0, 0]);
		expect(q[q.length - POINT]).toBeCloseTo(23.6);
		const middle = Array.from({ length: 40 }, (_, i) => q[(i + 10) * POINT + 1]);
		expect(Math.max(...middle) - Math.min(...middle)).toBeLessThan(0.1);
	});

	it("keep a shape's corners when they are thinned", () => {
		// A side of each, as far apart as a clean shape is traced and as a hand's own line is.
		const shapes: Record<string, [number, number][]> = {
			rectangle: [
				[0, 0],
				[300, 0],
				[300, 200],
				[0, 200],
				[0, 0],
			],
			wide: [
				[0, 0],
				[250, 90],
				[500, 0],
				[250, -90],
				[0, 0],
			],
			triangle: [
				[0, 0],
				[90, 240],
				[180, 0],
				[0, 0],
			],
			house: [
				[0, 0],
				[0, 150],
				[100, 220],
				[200, 150],
				[200, 0],
			],
			step: [
				[0, 0],
				[400, 0],
				[400, 6],
				[800, 6],
			],
		};
		for (const [name, turns] of Object.entries(shapes))
			for (const apart of [1.3, 8]) {
				const dense = turns.flatMap(([x, y], i) => {
					if (i === 0) return [[x, y]];
					const [a, b] = turns[i - 1];
					const n = Math.ceil(Math.hypot(x - a, y - b) / apart);
					return Array.from({ length: n }, (_, k) => [
						a + ((x - a) * (k + 1)) / n,
						b + ((y - b) * (k + 1)) / n,
					]);
				});
				const q = new Float64Array(dense.flatMap(([x, y]) => [x, y, 0, 0.6, 0]));
				const few = thinned(q, 0.18);
				expect(few.length, name).toBeLessThan(q.length);
				expect(few.length / POINT, name).toBeLessThan(turns.length * 4);
				const joints = jointsOf(few, 1);
				let most = 0;
				for (let i = 0; i < joints.length; i += JOINT) {
					const off = turns.slice(1).map(([x, y], k) => {
						const [a, b] = turns[k];
						const [u, v] = [x - a, y - b];
						const s = ((joints[i] - a) * u + (joints[i + 1] - b) * v) / (u * u + v * v);
						const t = Math.min(1, Math.max(0, s));
						return Math.hypot(joints[i] - a - u * t, joints[i + 1] - b - v * t);
					});
					most = Math.max(most, Math.min(...off));
				}
				// A right angle swung out by a tenth of its side.
				expect(most, `${name} ${apart}`).toBeLessThan(apart * 0.2);
			}
	});

	it("are thinned to what the line needs", () => {
		const straight = steadied(
			hand(200, (i) => [i * 3, 0]),
			7,
		);
		expect(thinned(straight, 0.01).length / POINT).toBe(2);
		const round = steadied(
			hand(200, (i) => [Math.sin(i / 32) * 300, Math.cos(i / 32) * 300]),
			7,
		);
		const few = thinned(round, 0.1);
		expect(few.length / POINT).toBeLessThan(80);
		expect(few.length / POINT).toBeGreaterThan(12);
	});

	it("give joints that run through them, close enough together, their length told", () => {
		const q = wave(30).points;
		const joints = jointsOf(q, 0.1);
		const n = joints.length / JOINT;
		expect(n).toBeGreaterThan(30);
		for (let i = 1; i < n; i++)
			expect(joints[i * JOINT + 6]).toBeGreaterThan(joints[i * JOINT - JOINT + 6]);
		expect(joints[(n - 1) * JOINT + 1]).toBeCloseTo(q[q.length - 4], 3);
		expect(jointsOf(new Float64Array(0), 1)).toHaveLength(0);
		expect(jointsOf([1, 2, 3, 0.5, 0], 1)).toHaveLength(2 * JOINT);
	});

	it("narrow to both ends where no pen says how it was pressed", () => {
		const q = eased(
			steadied(
				hand(40, (i) => [i * 5, 0]),
				7,
			),
			3,
		);
		const press = Array.from({ length: q.length / POINT }, (_, i) => q[i * POINT + 3]);
		expect(press[0]).toBeLessThan(0.2);
		expect(press[press.length - 1]).toBeLessThan(0.2);
		expect(press[press.length >> 1]).toBeCloseTo(0.5);
	});
});
