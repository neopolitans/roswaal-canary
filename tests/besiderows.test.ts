/** DataModel's rows beside the place (`placeEditor/app/sketches/rows.ts`), and what is done from them. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import {
	keptLine,
	newLayer,
	type Paper,
	type Sketch,
	type SketchLayer,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import {
	besideRows,
	goesTo,
	LISTED,
	MORE,
	pickedBeside,
	type RowsAsked,
} from "../src/extensions/placeEditor/app/sketches/rows.js";

const line = (x: number, group: number, more: Partial<SketchLine> = {}): SketchLine =>
	keptLine({
		...{ kind: "pencil", colour: "#23282f", wide: 0.1, strong: 1 },
		points: new Float64Array([x, 0, 0, 0.5, 0, x + 3, 1, 0, 0.5, 0]),
		lies: { group, eye: [0, 5, 20] as Vec, out: [0, 0, 1] as Vec },
		note: true,
		...more,
	});
const PAPER: Paper = { at: [0, 8, 0], right: [1, 0, 0], up: [0, 1, 0], size: [18, 13], solid: 1 };
const layer = (name: string, lines: SketchLine[], more: Partial<SketchLayer> = {}) => ({
	...newLayer(lines),
	name,
	...more,
});
const sketchOf = (): Sketch => ({
	pages: [
		{
			...{ id: 1, name: "In the place", hidden: false, paper: null },
			layers: [
				layer("Under", [line(0, 1), line(9, 2, { note: undefined })]),
				layer("Over", [line(20, 3), line(29, 4), line(24, 3)], { hidden: true }),
			],
		},
		{
			...{ id: 2, name: "Front", hidden: false, paper: PAPER },
			layers: [layer("Lines", [line(1, 1, { lies: undefined, note: undefined })])],
		},
	],
});
const rowsOf = (sketch: Sketch, more: Partial<RowsAsked> = {}) =>
	besideRows({
		...{ sketch, shapes: [], hiddenShapes: new Set(), shut: new Set(), most: new Map() },
		...{ filter: "", ...more },
	});
const told = (rows: ReturnType<typeof rowsOf>) =>
	rows.map(({ depth, name, detail }) => `${"  ".repeat(depth)}${name}${detail && ` (${detail})`}`);

describe("the rows", () => {
	it("are the layers, the uppermost first, with what was drawn on last on top, then papers and sculptures", () => {
		const shapes = [{ index: 7, name: "Rail" }];
		const rows = rowsOf(sketchOf(), { shapes });
		expect(told(rows)).toEqual([
			"Sketches",
			"  Over (2 notes)",
			// Gone on with after Note 3 was drawn.
			"    Note 2",
			"    Note 3",
			"  Under (1 note, 1 drawing)",
			"    Drawing 1",
			"    Note 1",
			"  Front (Paper)",
			"Sculptures",
			"  Rail",
		]);
		expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
		// What is on a hidden layer is not seen, though it is not hidden by itself.
		expect(rows[2]).toMatchObject({ hidden: false, unseen: true });
	});
	it("say so where there is nothing yet", () => {
		expect(told(rowsOf({ pages: [] }))).toEqual(["Sketches (None yet)", "Sculptures (None yet)"]);
	});
	it("fold, each by itself", () => {
		const sketch = sketchOf();
		const over = rowsOf(sketch)[1].id;
		expect(told(rowsOf(sketch, { shut: new Set([over]) })).slice(0, 3)).toEqual([
			"Sketches",
			"  Over (2 notes)",
			"  Under (1 note, 1 drawing)",
		]);
		expect(told(rowsOf(sketch, { shut: new Set(["sketches"]) }))).toEqual([
			"Sketches",
			"Sculptures (None yet)",
		]);
	});
	it("list so many of thousands, and more for each press", () => {
		const lines = Array.from({ length: 2000 }, (_, i) => line(i * 5, i + 1));
		const sketch: Sketch = {
			pages: [{ id: 1, name: "", hidden: false, paper: null, layers: [layer("Lines", lines)] }],
		};
		const rows = rowsOf(sketch);
		expect(rows).toHaveLength(LISTED + 4);
		const more = rows.at(-2)!;
		expect(more).toMatchObject({
			name: `Show ${MORE} More`,
			of: { kind: "more", list: rows[1].id },
		});
		expect(rowsOf(sketch, { most: new Map([[rows[1].id, MORE]]) })).toHaveLength(LISTED + MORE + 4);
	});
	it("are found by name, wherever they are", () => {
		const shapes = [{ index: 7, name: "Drawn rail" }];
		expect(told(rowsOf(sketchOf(), { shapes, filter: "draw" }))).toEqual([
			"Drawing 1",
			"Drawn rail",
		]);
		expect(told(rowsOf(sketchOf(), { filter: "front" }))).toEqual(["Front (Paper)"]);
	});
	it("find what is picked again after a change, and what one goes to", () => {
		const sketch = sketchOf();
		const rows = rowsOf(sketch);
		const [over, second] = [rows[1], rows[2]];
		expect(pickedBeside(sketch, second.id)).toMatchObject({
			kind: "thing",
			thing: { name: "Note 2" },
		});
		expect(pickedBeside(sketch, "thing:9/9n")).toBeNull();
		expect(pickedBeside(sketch, null)).toBeNull();
		// To the last that was drawn on it.
		expect(goesTo(sketch, over.of)?.name).toBe("Note 2");
		expect(goesTo(sketch, rows[7].of)?.lines).toHaveLength(1);
	});
});

describe("what is done from them", () => {
	let book: SketchBook;
	let kept: string | null;
	beforeEach(async () => {
		kept = writeSketch(sketchOf());
		book = new SketchBook({
			read: async () => kept,
			write: async (text) => {
				kept = text;
				return "";
			},
		});
		await vi.waitFor(() => expect(book.ready).toBe(true));
	});
	const names = () => told(rowsOf(book.sketch));
	const rowOf = (name: string) => rowsOf(book.sketch).find((row) => row.name === name)!;
	const thing = (name: string) => {
		const { of } = rowOf(name);
		return of.kind === "thing" ? of.thing.id : "";
	};
	it("is a step each, that leaves all else as it was, and is in the file", async () => {
		const before = writeSketch(book.sketch);
		book.markThing(thing("Note 1"), { name: "Gate" }, "Rename Note 1");
		book.markThing(thing("Gate"), { hidden: true }, "Hide Gate");
		expect(rowOf("Gate")).toMatchObject({ hidden: true });
		expect(book.pages()[0].layers.flatMap(({ rows }) => rows.count)).toHaveLength(1);
		book.removeThing(thing("Note 3"), "Delete Note 3");
		expect(names()).not.toContain("    Note 3");
		await book.keep();
		const read = readSketch(kept ?? "");
		expect("sketch" in read && read.sketch.pages[0].layers[0].lines[0]).toMatchObject({
			name: "Gate",
			hidden: true,
		});
		for (const label of ["Delete Note 3", "Hide Gate", "Rename Note 1"]) {
			expect(book.nextThere("undo")?.label).toBe(label);
			book.stepThere("undo");
		}
		expect(writeSketch(book.sketch)).toBe(before);
		expect(book.nextThere("undo")).toBeNull();
	});
	it("is done to a layer and a paper too", () => {
		const { of } = rowOf("Over");
		if (of.kind !== "layer") throw new Error("no layer");
		book.setLayer(of.layer.id, { hidden: false }, false, "Show Over");
		const front = rowOf("Front").of;
		if (front.kind !== "page") throw new Error("no paper");
		const { id } = front.page;
		book.setPage(id, { name: "Gable", hidden: true }, "Rename Front");
		expect(rowOf("Gable")).toMatchObject({ hidden: true });
		book.removePage(id, "Delete Gable");
		expect(names().some((name) => name.includes("Paper"))).toBe(false);
		book.stepThere("undo");
		expect(rowOf("Gable").of.kind).toBe("page");
	});
});
