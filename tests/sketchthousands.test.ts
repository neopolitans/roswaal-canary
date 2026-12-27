/**
 * A sketch of thousands of lines: what is quicker for being done in parts, or
 * for leaving out what is far off, is to the last number what the plain way of
 * it is (`viewport/pencil.ts`'s `LayerRows`, `sketches/rubbing.ts`).
 */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { JOINT } from "../src/core/sketches/line.js";
import { Planes } from "../src/core/sketches/planes.js";
import {
	keptLine,
	LINE_KINDS,
	lineBox,
	lineJoints,
	newLayer,
	pageId,
	SKETCH_MOST,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { linesIn, readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";
import { LineRub } from "../src/extensions/placeEditor/app/sketches/rubbing.js";
import {
	isOut,
	LayerRows,
	LineRows,
	PER_ROWS,
	ROW,
} from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { placeView } from "./airhand.js";
import { manyLines, randomOf } from "./manylines.js";

/** Every number of the rows of `lists` in turn, as one list has them: each line's order after those before it. */
function numbers(lists: readonly LineRows[]): number[] {
	const out: number[] = [];
	let base = 0;
	for (const { rows, count, order } of lists) {
		for (let i = 1; i <= count; i++)
			for (let k = 0; k < ROW; k++) out.push(rows[i * ROW + k] + (k === JOINT + 2 ? base : 0));
		base += order;
	}
	return out;
}
const whole = (lines: readonly SketchLine[]) => {
	const rows = new LineRows();
	rows.set(lines);
	return rows;
};

describe("the rows of a layer, in lists of not many lines", () => {
	it("are those of one list of them all, whatever is added, rubbed out, put back or moved", () => {
		const random = randomOf(11);
		const many = manyLines(900, 5);
		const own = new LayerRows();
		let lines: readonly SketchLine[] = many.slice(0, 600);
		const steps: (readonly SketchLine[])[] = [];
		for (let turn = 0; turn < 60; turn++) {
			steps.push(lines);
			const way = random();
			if (way < 0.4) {
				// Rubbed in a few places far from each other: some gone, some in two.
				const at = new Set(Array.from({ length: 5 }, () => Math.floor(random() * lines.length)));
				lines = lines.flatMap((line, i) =>
					at.has(i) ? (random() < 0.5 ? [] : manyLines(2, turn * 10 + i)) : [line],
				);
			} else if (way < 0.7)
				lines = [...lines, ...manyLines(1 + Math.floor(random() * 40), 1000 + turn)];
			else if (way < 0.9) lines = steps[Math.floor(random() * steps.length)];
			else if (way < 0.95) lines = [...lines].reverse();
			else lines = lines.slice(0, 3);
			own.set(lines);
			expect(own.rows.every(({ count }) => count > 0)).toBe(true);
			expect(own.rows.length).toBeLessThanOrEqual(2 + (2 * lines.length) / (PER_ROWS / 8));
			expect(numbers(own.rows)).toEqual(numbers([whole(lines)]));
		}
	}, 30_000);

	it("sends again no more than the few lines about one that is another", () => {
		const lines = manyLines(1000, 3);
		const own = new LayerRows();
		own.set(lines);
		const versions = own.rows.map(({ version }) => version);
		own.set([...lines.slice(0, 500), ...manyLines(2, 77), ...lines.slice(501)]);
		expect(own.rows.filter(({ version }, i) => version !== versions[i])).toHaveLength(1);
		const [, ...rest] = own.rows;
		own.set([...lines.slice(0, 500), ...manyLines(2, 77), ...lines.slice(501), ...manyLines(1, 8)]);
		expect(own.rows.slice(1, rest.length)).toEqual(rest.slice(0, -1));
	});
});

describe("a rubber among thousands of lines", () => {
	/** A page seen aslant from close by, some of it behind the camera. */
	const page = (x: number, y: number, z: number) => {
		const deep = Math.max(1e-3, 6 + x * 0.35 - z * 0.8);
		const k = 700 / deep;
		return [500 + (y * 0.9 + z * 0.3) * k, 400 - (x * 0.4 - y * 0.2 + z) * k, deep / 700] as const;
	};
	/** The same with no line left out for being far off. */
	class Plain extends LineRub {
		protected override isNear(): boolean {
			return true;
		}
	}
	it.each([false, true])(
		"takes what it would take with each of them looked at, whole %s",
		(all) => {
			const random = randomOf(4);
			let [a, b]: (readonly SketchLine[])[] = [manyLines(1500, 9), []];
			b = a;
			const [quick, plain] = [new LineRub(page, all), new Plain(page, all)];
			for (let turn = 0; turn < 25; turn++) {
				const [x, y, r] = [random() * 1000, random() * 800, 6 + random() * 60];
				const way = [x, y, x + random() * 80 - 40, y + random() * 80 - 40];
				a = quick.go(a, way, r);
				b = plain.go(b, way, r);
				expect(a.length).toBe(b.length);
				expect(a.map(({ points }) => [...points])).toEqual(b.map(({ points }) => [...points]));
				expect(quick.lit).toEqual(plain.lit);
			}
			expect(all ? quick.lit.size : quick.torn.length).toBeGreaterThan(20);
		},
	);

	it("goes by a box that has all of a line's joints in it", () => {
		for (const line of manyLines(50, 2)) {
			const [box, joints] = [lineBox(line), lineJoints(line)];
			for (let i = 0; i < joints.length; i += JOINT) {
				for (let k = 0; k < 3; k++) {
					expect(joints[i + k]).toBeGreaterThanOrEqual(box[k]);
					expect(joints[i + k]).toBeLessThanOrEqual(box[k + 3]);
				}
				expect(joints[i + 3]).toBeLessThanOrEqual(box[6]);
			}
		}
	});
});

describe("lines beside the picture", () => {
	/** Looking along -z from the middle, as wide as it is high. */
	const block = new Float32Array(16);
	block.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0]);
	const size = { width: 800, height: 800 };
	const at = (x: number, y: number, z: number, kind = LINE_KINDS[0], wide = 0.1) =>
		whole([
			keptLine({
				kind,
				colour: "#112233",
				wide,
				strong: 1,
				points: new Float64Array([x, y, z, 1, 0, x + 1, y, z, 1, 0]),
			}),
		]);
	it("are left out only where none of them can be in it", () => {
		expect(isOut(at(0, 0, -10), block, 0, size)).toBe(false);
		expect(isOut(at(12, 0, -10), block, 0, size)).toBe(true);
		expect(isOut(at(-14, 0, -10), block, 0, size)).toBe(true);
		expect(isOut(at(0, 14, -10), block, 0, size)).toBe(true);
		// As far off, and so wide that it reaches in.
		expect(isOut(at(12, 0, -10, "wash", 6), block, 0, size)).toBe(false);
		// Behind the camera nothing is said: the shader leaves it out.
		expect(isOut(at(0, 0, 10), block, 0, size)).toBe(false);
	});
});

describe("what differs from the file", () => {
	const sketchOf = (...layers: (readonly SketchLine[])[]): Sketch => ({
		pages: [
			{
				id: pageId(),
				name: "In the place",
				hidden: false,
				paper: null,
				layers: layers.map((lines) => newLayer(lines)),
			},
		],
	});
	it("is short beside thousands of lines, and is all of the sketch with them", () => {
		// As they are read, which is what a page that opens again has of them.
		const file = readSketch(writeSketch(sketchOf(manyLines(3000, 1), manyLines(200, 2))));
		if ("problem" in file) throw new Error(file.problem);
		const known = linesIn(file.sketch);
		const [a, b] = file.sketch.pages[0].layers.map(({ lines }) => lines);
		const now = sketchOf(
			[...a.slice(0, 700), ...manyLines(2, 9), ...a.slice(703), ...manyLines(1, 10)],
			manyLines(1, 12),
			[...b].reverse().slice(0, 5),
			[],
		);
		const text = writeSketch(now, new Map(known.map((line, i) => [line, i])));
		expect(text.length).toBeLessThan(6000);
		expect(writeSketch(file.sketch).length).toBeGreaterThan(300_000);
		const back = readSketch(text, known);
		if ("problem" in back) throw new Error(back.problem);
		expect(writeSketch(back.sketch)).toBe(writeSketch(now));
		// By itself it is no file; and one that names lines there are none of is refused.
		expect(readSketch(text)).toHaveProperty("problem");
		expect(readSketch(text, known.slice(0, 100))).toHaveProperty("problem");
	});

	it("is no way past the most lines there may be", () => {
		const one = linesIn(sketchOf(manyLines(1, 1)));
		const runs = Array.from({ length: 3 }, () => `[0,${SKETCH_MOST.lines / 2}]`).join();
		const text = `{"format":"roswaal-sketches","version":1,"pages":[{"name":"","layers":[{"lines":[${runs}]}]}]}`;
		const known = Array.from({ length: SKETCH_MOST.lines }, () => one[0]);
		expect(readSketch(text, known)).toEqual({ problem: "its lines are too many" });
	});
});

describe("what a hand comes near, among lines in the air", () => {
	it("is what it is with each of them looked at", () => {
		const lines = manyLines(700, 31);
		const random = randomOf(8);
		class Plain extends Planes {
			protected override screen(): Float32Array {
				return new Float32Array(lines.length * 3).fill(1e9);
			}
		}
		let met = 0;
		// From well before them, and from among them, some behind the camera.
		for (const eye of [
			[0, 2, 16],
			[5, 1, 4],
			[0.5, 0.5, 0.5],
		] as Vec[]) {
			const view = placeView(eye, [0, 0, -1]);
			const [quick, plain] = [new Planes(), new Plain()];
			for (const one of [quick, plain]) one.look(view, lines);
			for (let i = 0; i < 400; i++) {
				const [x, y] = [random() * 1000, random() * 800];
				const touch = quick.touch(x, y, 14, null);
				expect(touch).toEqual(plain.touch(x, y, 14, null));
				if (touch) met++;
			}
		}
		expect(met).toBeGreaterThan(200);
	});
});
