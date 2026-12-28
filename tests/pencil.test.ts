/** A sketch as a renderer is given it (`viewport/pencil.ts`), and what is seen read back (`deepShot.ts`). */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { JOINT } from "../src/core/sketches/line.js";
import { keptLine, lineJoints, type SketchLine } from "../src/core/sketches/sketch.js";
import { DeepShot } from "../src/extensions/placeEditor/app/viewport/deepShot.js";
import {
	inOrder,
	isOrdered,
	LINE_FS_GLSL,
	LineRows,
	PENCIL_BLOCK,
	type PencilPage,
	pencilBlock,
	pencilWgsl,
	ROW,
	stepsOf,
} from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { camera } from "./shapeshand.js";

const line = (x: number, n = 3, z = 0): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#102030",
		wide: 0.1,
		strong: 0.5,
		points: new Float64Array(Array.from({ length: n }, (_, i) => [x + i, 0, z, 0.5, 0]).flat()),
	});
const joints = (one: SketchLine) => lineJoints(one).length / JOINT;

describe("the rows of lines", () => {
	it("are one for each joint, a blank before them and two after, and tell where lines end", () => {
		const rows = new LineRows();
		const [a, b] = [line(0), line(10)];
		rows.set([a, b]);
		const n = joints(a);
		expect(rows.count).toBe(n + joints(b));
		expect(rows.rows).toHaveLength((rows.count + 3) * ROW);
		expect([...rows.rows.slice(0, 3)]).toEqual([0, 0, 0]);
		expect(rows.rows[ROW]).toBe(0);
		expect(rows.rows[(n + 1) * ROW]).toBe(10);
		const bytes = new Uint8Array(rows.rows.buffer);
		const flags = (i: number) => bytes[((i + 1) * ROW + JOINT) * 4 + 4];
		expect(flags(0) & 1).toBe(0);
		expect(flags(0) & 4).toBe(4);
		// The last joint of a line has no piece after it.
		expect(flags(n - 1)).toBe(0);
		const colour = (n + 1) * ROW * 4 + JOINT * 4;
		expect([...bytes.subarray(colour, colour + 4)]).toEqual([16, 32, 48, 0]);
		expect(rows.low).toEqual([0, 0, 0]);
		expect(rows.high[0]).toBeCloseTo(12);
	});

	it("say what alone has changed: the lines that lead both lists are not written again", () => {
		const rows = new LineRows();
		const all = Array.from({ length: 40 }, (_, i) => line(i * 5, 9));
		rows.set(all.slice(0, 39));
		const { count, version } = rows;
		rows.set(all);
		expect(rows.version).toBe(version + 1);
		expect(rows.from).toBe(count);
		// An undo.
		rows.set(all.slice(0, 39));
		expect(rows.count).toBe(count);
		expect([...rows.rows.slice(-2 * ROW)].every((v) => v === 0)).toBe(true);
		// And another in the middle of them.
		const other = [...all.slice(0, 5), line(500), ...all.slice(6, 39)];
		rows.set(other);
		expect(rows.from).toBe(all.slice(0, 5).reduce((n, one) => n + joints(one), 0));
		const same = new LineRows();
		same.set(other);
		expect([...rows.rows]).toEqual([...same.rows]);
	});

	it("go round where a line ends as it began", () => {
		const ring = keptLine({
			...line(0),
			points: new Float64Array(
				Array.from({ length: 13 }, (_, i) => {
					const a = ((i % 12) / 12) * Math.PI * 2;
					return [Math.cos(a), Math.sin(a), 0, 0.5, 0];
				}).flat(),
			),
		});
		const rows = new LineRows();
		rows.set([ring]);
		expect(rows.count).toBe(joints(ring) + 2);
		const flags = new Uint8Array(rows.rows.buffer);
		// Its first piece knows the one before it, which is its last.
		expect(flags[(2 * ROW + JOINT) * 4 + 4]).toBe(7);
	});
});

const RIGHT: Vec = [1, 0, 0];
const UP: Vec = [0, 1, 0];
const paper = (name: string, at: Vec, right = RIGHT, size: [number, number] = [10, 10]) => ({
	name,
	paper: { at, right, up: UP, size, solid: 1, picked: false },
	layers: [],
});
const names = (pages: PencilPage[], eye: Vec) =>
	inOrder(pages, eye).map(({ page }) => (page as PencilPage & { name: string }).name);

describe("the order it is drawn in", () => {
	it("is from the furthest, from whichever side it is seen", () => {
		const pages = [paper("a", [0, 0, 0]), paper("c", [0, 0, 6]), paper("b", [0, 0, 3])];
		expect(names(pages, [0, 0, 20])).toEqual(["a", "b", "c"]);
		expect(names(pages, [0, 0, -20])).toEqual(["c", "b", "a"]);
	});

	it("parts two that cross along each other", () => {
		const pages = [paper("front", [0, 0, 0]), paper("side", [0, 0, 0], [0, 0, -1])];
		const parts = inOrder(pages, [5, 0, 20]);
		expect(parts.map(({ page }) => (page as PencilPage & { name: string }).name)).toEqual([
			"side",
			"front",
			"side",
		]);
		expect(parts[1].cuts).toEqual([]);
		// Behind the front, and then before it.
		expect(parts[0].cuts[0][2]).toBe(-1);
		expect(parts[2].cuts[0][2]).toBe(1);
	});

	it("has the lines of the place on both sides of a paper, but where they are on one", () => {
		const rows = new LineRows();
		const loose = { name: "loose", paper: null, layers: [{ rows, strong: 1 }] };
		rows.set([line(0, 3, 4)]);
		const sheet = paper("sheet", [0, 0, 0]);
		expect(names([loose, sheet], [0, 0, 20])).toEqual(["sheet", "loose"]);
		rows.set([line(0, 3, 4), line(0, 3, -4)]);
		expect(names([loose, sheet], [0, 0, 20])).toEqual(["loose", "sheet", "loose"]);
	});
});

describe("the steps it is drawn in", () => {
	const rowsOf = (...lines: SketchLine[]) => {
		const rows = new LineRows();
		rows.set(lines);
		return rows;
	};
	const wash = keptLine({ ...line(0), kind: "wash" });

	it("are a veil, then each paper and its layers from the lowest up, each after the last in order", () => {
		const [low, high, none] = [rowsOf(line(0), line(5)), rowsOf(wash), rowsOf()];
		const page = {
			...paper("a", [0, 0, 0]),
			layers: [
				{ rows: low, strong: 1 },
				{ rows: none, strong: 1 },
				{ rows: high, strong: 0.5 },
			],
		};
		const steps = stepsOf(inOrder([page], [0, 0, 20]), 0.4);
		expect(steps.map(({ draws, strong }) => [draws, strong])).toEqual([
			["veil", 0.4],
			["sheet", 1],
			["lines", 1],
			["lines", 0.5],
		]);
		expect(steps[3].base).toBe(low.order);
		expect(stepsOf(inOrder([page], [0, 0, 20])).map(({ draws }) => draws)).not.toContain("veil");
		expect(isOrdered(steps)).toBe(true);
	});

	it("go by an order only where a line is to be even over itself", () => {
		const ink = keptLine({ ...line(0), kind: "ink", strong: 1 });
		expect(rowsOf(line(0), ink).even).toBe(false);
		expect(rowsOf(line(0), { ...ink, strong: 0.5 }).even).toBe(true);
		const rows = rowsOf(line(0), wash);
		expect(rows.even).toBe(true);
		// Eight times over, all of them one place in the order.
		expect(rows.count).toBe(joints(line(0)) + 8 * joints(wash));
		expect(rows.order).toBe(joints(line(0)) + 1);
		rows.set([line(0)]);
		expect(rows.even).toBe(false);
	});
});

describe("a pencil's tooth", () => {
	it("goes by the page's pixels, which each step is told, never fewer than the screen's", () => {
		const page = { paper: null, layers: [{ rows: new LineRows(), strong: 1 }] };
		const step = {
			draws: "lines" as const,
			part: { page, cuts: [] },
			rows: null,
			strong: 1,
			base: 0,
		};
		const size = { width: 100, height: 100, deepWidth: 100, deepHeight: 100 };
		const viewProj = new Float32Array(16).fill(1);
		for (const [ratio, told] of [
			[1, 1],
			[2, 2],
			[0.6, 1],
		]) {
			const out = new Float32Array(PENCIL_BLOCK);
			pencilBlock(step, { ...size, viewProj, eye: [0, 0, 0], ratio }, out, 0, false);
			expect(out[67]).toBe(told);
		}
	});
	it("is the same sum in both renderers", () => {
		const sums = (code: string) =>
			["float k = ", "let k = ", "lean = mix(L.x, L.y, t), k = "]
				.concat("least = ")
				.flatMap((from) => {
					const at = code.indexOf(from);
					return at < 0 ? [] : [code.slice(at + from.length, code.indexOf(";", at))];
				})
				.map((sum) => sum.replaceAll("P.more", "pMore").replace(/\s/g, ""));
		expect(sums(LINE_FS_GLSL)).toEqual(sums(pencilWgsl(1)));
		expect(sums(LINE_FS_GLSL)).toHaveLength(2);
	});
});

describe("what is seen, read back", () => {
	const see = camera([0, 5, 20], [0, 5, 0]);
	/** A floor at 0 with a wall at z = -10 behind it, and nothing over 8 studs up. */
	const far = (x: number, y: number) => {
		const d = see.ray(x, y);
		const wall = 30;
		const floor = d[1] < 0 ? -5 / d[1] : Number.POSITIVE_INFINITY;
		const at = Math.min(wall, floor);
		return 5 + d[1] * at > 8 ? 0 : 1 / at;
	};
	const [width, height] = [500, 400];
	const depth = new Float32Array(width * height);
	for (let j = 0; j < height; j++)
		for (let i = 0; i < width; i++) depth[j * width + i] = far(i * 2 + 1, j * 2 + 1);
	const read = {
		width,
		height,
		depth,
		studs: (d: number) => (d > 0 ? 1 / d : Number.POSITIVE_INFINITY),
	};
	const shot = new DeepShot(read, see.eye, see.ray, { width: 1000, height: 800 });

	it("gives the place under a point and the way out of it", () => {
		for (const at of [
			[1, 0, 2],
			[-4, 0, 8],
			[2, 3, -10],
		] as Vec[]) {
			const spot = shot.spot(...see.page(at));
			at.forEach((v, a) => expect(spot?.p[a]).toBeCloseTo(v, 1));
			const out = at[1] === 0 ? [0, 1, 0] : [0, 0, 1];
			out.forEach((v, a) => expect(spot?.n[a]).toBeCloseTo(v, 1));
		}
	});
	it("is nothing where nothing is", () => {
		expect(shot.spot(500, 5)).toBeNull();
		expect(shot.spot(-5, 5)).toBeNull();
	});
	it("knows how near the nearest of it is", () => {
		expect(shot.nearest(0.8)).toBeGreaterThan(9);
		expect(shot.nearest(0.8)).toBeLessThan(shot.nearest(0.3));
	});
});
