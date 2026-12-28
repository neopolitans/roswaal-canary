/** What there is in a sketch as a person knows it, and the camera each was begun from: `core/sketches/things.ts`. */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { sketchNear } from "../src/core/sketches/near.js";
import {
	keptLine,
	newLayer,
	type Paper,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import {
	begunFrom,
	firstLine,
	framed,
	pictureOf,
	thingAt,
	thingsOf,
	wholeThings,
} from "../src/core/sketches/things.js";
import { camera } from "./shapeshand.js";

const line = (at: Vec, more: Partial<SketchLine> = {}, long = 4): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#23282f",
		wide: 0.1,
		strong: 1,
		points: new Float64Array(
			Array.from({ length: 5 }, (_, i) => [
				at[0] + (long * i) / 4,
				at[1] + (i % 2) * 0.2 * long,
				at[2],
				0.5,
				0,
			]).flat(),
		),
		...more,
	});
const lies = (group: number, eye: Vec = [0, 5, 20], out: Vec = [0, 0, 1]) => ({
	lies: { group, eye, out },
});
const PAPER: Paper = { at: [0, 8, 0], right: [1, 0, 0], up: [0, 1, 0], size: [18, 13], solid: 1 };
const sketch = (lines: SketchLine[], onPaper: SketchLine[] = []): Sketch => ({
	pages: [
		{ id: 1, name: "In the place", hidden: false, paper: null, layers: [newLayer(lines)] },
		{ id: 2, name: "Front", hidden: false, paper: PAPER, layers: [newLayer(onPaper)] },
	],
});

describe("what there is", () => {
	const [a, b, c, a2] = [
		line([0, 5, 0], { ...lies(1), note: true }),
		line([9, 5, 0], lies(2)),
		line([9, 6, 0], lies(2)),
		line([4, 5, 0], { ...lies(1), note: true }),
	];
	it("is a note with all that was written of it, whenever that was", () => {
		expect(wholeThings([a, b, c, a2])).toEqual([
			[a, a2],
			[b, c],
		]);
		const box = { centre: [2, 5, 0], size: [2, 2, 2] };
		expect(sketchNear(sketch([a, b, c, a2]), [box]).count).toEqual({
			notes: 1,
			drawings: 0,
			dots: 0,
		});
	});
	it("has names by what it is, and a paper's lines are one", () => {
		const dot = line([0, 0, 0], { ...lies(3), note: true }, 0.01);
		const all = thingsOf(sketch([a, b, c, dot, a2], [line([0, 0, 0]), line([1, 1, 0])]));
		expect(all.map(({ name, lines }) => [name, lines.length])).toEqual([
			["Note 1", 2],
			["Drawing 1", 2],
			["Dot 1", 1],
			["Drawing 2", 2],
		]);
		expect(new Set(all.map(({ id }) => id)).size).toBe(4);
	});
});

describe("what it is called", () => {
	it("stays while the page is open, though others go, and a new one is past them all", () => {
		const three = [1, 2, 3].map((g) => line([g * 9, 5, 0], { ...lies(g), note: true }));
		const names = (lines: SketchLine[]) => thingsOf(sketch(lines)).map(({ name }) => name);
		expect(names(three)).toEqual(["Note 1", "Note 2", "Note 3"]);
		expect(names([three[0], three[2]])).toEqual(["Note 1", "Note 3"]);
		const fresh = line([40, 5, 0], { ...lies(4), note: true });
		expect(names([fresh, three[0], three[2]])).toEqual(["Note 4", "Note 1", "Note 3"]);
		expect(names(three)).toEqual(["Note 1", "Note 2", "Note 3"]);
	});
	it("is the name it was given, which a stroke more does not take away", () => {
		const named = line([0, 5, 0], { ...lies(1), note: true, name: "Gate" });
		const more = line([4, 5, 0], { ...lies(1), note: true });
		expect(thingsOf(sketch([named, more]))[0]).toMatchObject({ name: "Gate", hidden: false });
	});
});

describe("where it was begun", () => {
	it("is the camera of its first line, to the last digit", () => {
		const view = { eye: [1.2345, 2, 3] as Vec, yaw: 12.34567, pitch: -4.5, dist: 9.8765, fov: 70 };
		const other = { ...view, yaw: 90 };
		expect(begunFrom([line([0, 0, 0], { view }), line([0, 0, 0], { view: other })])).toEqual(view);
	});
	it("is square before a note from before that was kept, and looks at a drawing", () => {
		const note = begunFrom([line([-2, 5, 0], { ...lies(1, [30, 5, 20]), note: true })]);
		expect(note).toMatchObject({ eye: [30, 5, 20], pitch: 0, dist: 20 });
		expect(note?.yaw).toBeCloseTo(0, 6);
		const behind = begunFrom([line([0, 5, 0], { ...lies(1, [0, 5, -20]), note: true })]);
		expect(Math.abs(behind?.yaw ?? 0)).toBeCloseTo(180, 6);
		const drawing = begunFrom([line([18, 5, 0], lies(1, [0, 5, 20]))]);
		expect(drawing?.eye).toEqual([0, 5, 20]);
		// To its right.
		expect(drawing?.yaw).toBeCloseTo(-45, 0);
	});
	it("is not known of a line on what is seen, which is framed from the side one is on", () => {
		const one = [line([10, 5, 0])];
		expect(begunFrom(one)).toBeNull();
		const from = framed(one, [0, 0, 1], 0.5);
		expect(from).toMatchObject({ yaw: 0, pitch: 0 });
		expect(from.eye[0]).toBeCloseTo(12, 5);
		expect(from.eye[2]).toBeCloseTo(from.dist, 5);
	});
});

describe("what a press is on", () => {
	const see = camera([0, 5, 20], [0, 5, 0]);
	const page = (_: unknown, x: number, y: number, z: number) =>
		[...see.page([x, y, z]), 20 - z] as const;
	const note = line([0, 5, 0], { ...lies(1), note: true });
	const drawing = line([0, 0, 0], lies(2));
	const all = thingsOf(sketch([note, drawing]));
	const at = (p: Vec, before?: number) => {
		const [x, y] = see.page(p);
		return thingAt(all, page, x, y, 9, before)?.name;
	};
	it("is the one under it, between its places too, and none beside them", () => {
		expect(at([0.5, 5.4, 0])).toBe("Note 1");
		expect(at([1, 0.8, 0])).toBe("Drawing 1");
		expect(at([2, 2.5, 0])).toBeUndefined();
	});
	it("is a note behind a wall, as that is seen, and not a drawing there", () => {
		expect(at([0, 5, 0], 10)).toBe("Note 1");
		expect(at([0, 0, 0], 10)).toBeUndefined();
	});
	it("is none on a layer that is hidden", () => {
		const { pages } = sketch([note]);
		const hidden = {
			pages: pages.map((one) => ({
				...one,
				layers: one.layers.map((l) => ({ ...l, hidden: true })),
			})),
		};
		const [x, y] = see.page([0, 5, 0]);
		expect(thingAt(thingsOf(hidden), page, x, y, 9)).toBeNull();
	});
});

it("has a small picture, whole and the right way round", () => {
	const { wide, lines } = pictureOf([line([0, 5, 0], { ...lies(1), note: true })], false);
	const all = lines.flat();
	expect(wide).toBeGreaterThan(1);
	for (const [x, y] of all) {
		expect(x).toBeGreaterThanOrEqual(-1e-6);
		expect(x).toBeLessThanOrEqual(wide + 1e-6);
		expect(y).toBeGreaterThanOrEqual(-1e-6);
		expect(y).toBeLessThanOrEqual(1 + 1e-6);
	}
	expect(all[0][0]).toBeLessThan(all[all.length - 1][0]);
	// The first is low, the second high: down on a page is more.
	expect(all[0][1]).toBeGreaterThan(Math.min(...all.map(([, y]) => y)));
});

describe("the first line of a long note", () => {
	const letter = (x: number, y: number, tall = 1) =>
		line([x, y, 0], { ...lies(1), note: true }, tall);
	const drawn = (lines: SketchLine[]) => firstLine(pictureOf(lines, false)).lines.length;
	it("is what stands on it, a stray stroke over it apart, and all of a short one", () => {
		const rows = [30, 24, 18].flatMap((y) => [0, 2, 4, 6, 8].map((x) => letter(x, y)));
		expect(drawn(rows)).toBe(5);
		expect(drawn([letter(5, 36, 0.8), ...rows])).toBe(5);
		expect(drawn([letter(0, 0), letter(2, 0)])).toBe(2);
	});
});
