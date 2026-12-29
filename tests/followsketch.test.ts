/**
 * A brush along a sketched line: which lines are details of another, what is
 * made and how it is known again, where a line lights and where a tap is what
 * it always was, and that one Undo takes back the shape and what became of
 * the sketch.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY, type PlaceStep, setHistory } from "../src/app/placeHistory.js";
import { lineOf, StepLine } from "../src/app/stepOrder.js";
import {
	alongSketch,
	byItsEnds,
	isAlong,
	pointsOf,
	withCount,
} from "../src/core/flow/alongSketch.js";
import { tipCopies } from "../src/core/flow/paths.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { tidyShape } from "../src/core/flow/transform.js";
import { hangingFrom, mainsIn } from "../src/core/sketches/details.js";
import {
	FADED,
	keptLine,
	newLayer,
	type Paper,
	type Sketch,
	type SketchLayer,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { asUsed, linesIn, readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { followable } from "../src/extensions/placeEditor/app/shapes/followSketch.js";
import { shapeGestures } from "../src/extensions/placeEditor/app/shapes/gestures.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { setUses, usesOfAll } from "../src/extensions/placeEditor/app/shapes/usedBy.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { setAfterUse, shownUsed } from "../src/extensions/placeEditor/app/sketches/used.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";
import { type Box, brush, camera, clock, event } from "./shapeshand.js";

const EYE: Vec = [0, 10, 40];
/** A sketched line through `places`, a point each tenth of a stud or so between them. */
function drawn(places: readonly Vec[], more: Partial<SketchLine> = {}, group = 1): SketchLine {
	const out: number[] = [];
	places.slice(1).forEach((b, i) => {
		const a = places[i];
		const n = Math.max(2, Math.ceil(Math.hypot(...a.map((v, k) => b[k] - v)) * 4));
		for (let k = i ? 1 : 0; k <= n; k++)
			out.push(...a.map((v, q) => v + ((b[q] - v) * k) / n), 0.5, 0);
	});
	return keptLine({
		...{ kind: "pencil", colour: "#ffffff", wide: 0.1, strong: 1 },
		points: new Float64Array(out),
		lies: { out: [0, 0, 1], eye: EYE, group },
		...more,
	} as SketchLine);
}
/** A string from `x`, 8 long, that dips by one; and flags under it. */
const string = (x: number, y = 12, group = 1) =>
	drawn(
		Array.from({ length: 17 }, (_, i): Vec => [x + i / 2, y - Math.sin((i / 16) * Math.PI), 0]),
		{},
		group,
	);
const flag = (x: number, y: number, group = 1) =>
	drawn(
		[
			[x, y, 0],
			[x + 0.5, y - 1.2, 0],
			[x + 1, y, 0],
		],
		{},
		group,
	);
const sketchOf = (lines: readonly SketchLine[], more: Partial<SketchLayer> = {}): Sketch => ({
	pages: [
		{
			...{ id: 1, name: "In the place", hidden: false, paper: null },
			layers: [{ ...newLayer(lines), ...more }],
		},
	],
});

beforeEach(() => {
	clock.now = 1000;
	setAfterUse("fades");
});

describe("the details of a line", () => {
	const ofWhich = (lines: readonly SketchLine[]) => {
		const mains = mainsIn(lines);
		return lines.map((line) => lines.indexOf(mains.get(line) ?? line));
	};
	it("are what was drawn after it, touches it and is much smaller", () => {
		expect(ofWhich([string(0), flag(1, 11.6), flag(4, 11), flag(6, 11.6)])).toEqual([0, 0, 0, 0]);
	});
	it("hang from it by one another: a ring from its cord", () => {
		const cord = drawn([
			[4, 11, 0],
			[4, 10, 0],
		]);
		const ring = drawn([
			[4, 10, 0],
			[4.5, 9.5, 0],
			[4, 9, 0],
			[3.5, 9.5, 0],
			[4, 10, 0],
		]);
		expect(ofWhich([string(0), cord, ring])).toEqual([0, 0, 0]);
	});
	it("are each of the string they are nearest to, though they touch each other all the way", () => {
		const flags = Array.from({ length: 16 }, (_, i) => flag(i, i < 8 ? 11.5 : 11.4));
		const got = ofWhich([string(0), string(8), ...flags]).slice(2);
		expect(got.slice(0, 7)).toEqual(Array(7).fill(0));
		expect(got.slice(9)).toEqual(Array(7).fill(1));
	});
	it("are counted by where they hang, one drawn in two strokes once", () => {
		const straight = drawn([
			[0, 12, 0],
			[8, 12, 0],
		]);
		const cord = (x: number) =>
			drawn([
				[x, 12, 0],
				[x, 11, 0],
			]);
		const rings = [cord(1), cord(3), cord(3.1), cord(5), cord(7)];
		expect(hangingFrom(straight, rings)).toBe(4);
		const few = keptLine({
			...straight,
			points: new Float64Array([0, 12, 0, 1, 0, 8, 12, 0, 1, 0]),
		});
		expect(hangingFrom(few, rings)).toBe(4);
		expect(hangingFrom(straight, [])).toBe(0);
	});
	it("are none of these: as large as it, apart from it, drawn before it or at another time, or writing", () => {
		expect(
			ofWhich([
				string(0),
				drawn([
					[0, 12, 0],
					[4, 8, 0],
				]),
			]),
		).toEqual([0, 1]);
		expect(ofWhich([string(0), flag(1, 8)])).toEqual([0, 1]);
		expect(ofWhich([flag(1, 11.6), string(0)])).toEqual([0, 1]);
		expect(ofWhich([string(0), flag(1, 11.6, 2)])).toEqual([0, 1]);
		const note = { ...flag(1, 11.6), note: true };
		expect(mainsIn([string(0), note]).size).toBe(0);
	});
});

describe("a used line", () => {
	const lines = [string(0), flag(1, 11.6), string(20, 12, 2)];
	it("is so in the file, its points as they were to the letter", () => {
		const before = writeSketch(sketchOf(lines));
		const used = lines.map((line, i) => asUsed(line, i < 2));
		const text = writeSketch(sketchOf(used));
		const read = readSketch(text);
		if ("problem" in read) throw new Error(read.problem);
		expect(linesIn(read.sketch).map((line) => !!line.used)).toEqual([true, true, false]);
		expect(writeSketch(sketchOf(used.map((line) => asUsed(line, false))))).toBe(before);
		const packed = (of: string) => of.match(/"p1:[^"]+"/g);
		expect(packed(text)).toEqual(packed(before));
	});
	it("fades back, stays or goes, and the list is the same one where none is used", () => {
		expect(shownUsed(lines, "fades")).toBe(lines);
		const some = [asUsed(lines[0], true), lines[1]];
		expect(shownUsed(some, "stays")).toBe(some);
		expect(shownUsed(some, "goes")).toEqual([lines[1]]);
		expect(shownUsed(some, "fades").map(({ strong }) => strong)).toEqual([FADED, 1]);
		// The same lines each time, so that the view writes no rows anew.
		expect(shownUsed(some, "fades")[0]).toBe(shownUsed([...some], "fades")[0]);
	});
	it("is used in every step of the sketch, and is no step of it", async () => {
		const book = new SketchBook({ read: async () => null, write: async () => "" });
		book.sketch = sketchOf(lines.slice(0, 1));
		book.commit();
		book.sketch = sketchOf(lines);
		book.commit();
		book.use(new Set([lines[0].points]), true);
		expect(book.used).toBe(1);
		book.step("undo");
		expect(book.used).toBe(1);
		book.use(new Set([lines[0].points]), false);
		book.step("redo");
		expect(book.used).toBe(0);
		expect(linesIn(book.sketch)).toHaveLength(3);
	});
	it("is cleared away with the others in one step, but for those on a locked layer", () => {
		const book = new SketchBook({ read: async () => null, write: async () => "" });
		const used = lines.map((line) => asUsed(line, true));
		const [open, locked] = [sketchOf(used.slice(0, 2)), sketchOf(used.slice(2), { locked: true })];
		book.sketch = { pages: [...open.pages, ...locked.pages] };
		book.commit();
		expect(book.clearUsed()).toBe(2);
		expect(linesIn(book.sketch)).toEqual([used[2]]);
		book.step("undo");
		expect(linesIn(book.sketch)).toHaveLength(3);
	});
});

describe("what is made along a line", () => {
	const line = string(0);
	const make = (id: string, of = line) => alongSketch(brush(id), of, { level: true }) as PathShape;
	it("goes through the sketched points as they are", () => {
		const { pts } = make("silk");
		const near = pointsOf(line);
		for (const { p } of pts)
			expect(Math.min(...near.map((q) => Math.hypot(...q.map((v, k) => v - p[k]))))).toBeLessThan(
				0.15,
			);
		expect(pts.length).toBeGreaterThan(20);
	});
	it("hangs no lower than it was drawn, whatever the brush would add", () => {
		for (const id of ["bunting", "lantern-string", "shrine-rope"]) {
			expect(brush(id).s.sag, id).toBeGreaterThan(0);
			expect(make(id).s.sag, id).toBeUndefined();
		}
	});
	it("faces whoever drew it, whichever way it was drawn", () => {
		const back = drawn([...pointsOf(line)].reverse().filter((_, i) => i % 6 === 0));
		for (const one of [line, back]) expect(make("bunting", one).face[2]).toBeGreaterThan(0.9);
	});
	it("is known again rounded, turned round and hung, and not once it was moved", () => {
		const made = tidyShape(make("bunting")) as PathShape;
		expect(isAlong(made, line)).toBe(true);
		expect(isAlong({ ...made, pts: [...made.pts].reverse() }, line)).toBe(true);
		const moved = made.pts.map((q) => ({ ...q, p: [q.p[0], q.p[1] + 1, q.p[2]] as Vec }));
		expect(isAlong({ ...made, pts: moved }, line)).toBe(false);
		expect(isAlong(made, string(8))).toBe(false);
	});
	it("has as many flags or lanterns as were drawn, where that is about as many as it would have", () => {
		const of = make("lantern-string");
		const count = (f: PathShape) =>
			(f.s.also ?? []).reduce((n, s) => n + tipCopies({ ...f, s }).length, 0);
		const own = count(of);
		expect(count(withCount(of, own + 1))).toBe(own + 1);
		expect(withCount(of, 1)).toBe(of);
		expect(withCount(of, own * 5)).toBe(of);
		// A brush with nothing to count is as it was.
		expect(withCount(make("silk"), 5).s).toEqual(make("silk").s);
	});
	it("hangs by its ends: a tie under a roof would give it dips it was not drawn with", () => {
		const made = make("bunting");
		const e: Vec = [4, 11, 0];
		const tied = {
			...made,
			pts: made.pts.map((q, i) => (i === 5 ? { ...q, sharp: true } : q)),
			hung: { start: { p: e }, ties: [{ p: e, e, at: 0.5 }] },
		} as unknown as PathShape;
		const own = byItsEnds(tied);
		expect(own.hung).toEqual({ start: { p: e } });
		expect(own.pts.some(({ sharp }) => sharp)).toBe(false);
	});
});

const PAPER: Paper = {
	...{ at: [0, 8, 0], right: [1, 0, 0], up: [0, 1, 0], size: [18, 13], solid: 0.8 },
};
const see = camera(EYE, [0, 10, 0]);
let places = 0;
/** Sculpt over a sketch of `lines`, a pen in hand and `boxes` in the place. */
function open(sketch: Sketch, boxes: readonly Box[] = [], id = "bunting") {
	const none = () =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	const rows = boxes.flatMap(({ p, s }, i) => [
		...[s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]],
		...[...p, 0xff336699, i + 1, 0],
	]);
	const scene = {
		kinds: { ...none(), block: { data: instanceData(rows), count: boxes.length } },
		translucent: none(),
		...{ centre: [0, 0, 0], radius: 10, transparent: 0 },
	} as PlaceScene;
	const nothing = () => undefined;
	const steps = lineOf(`follow-${places++}`);
	const book = new SketchBook({ read: async () => null, write: async () => "" }, undefined, steps);
	book.sketch = sketch;
	book.commit();
	const shot = {
		...{ eye: see.eye, forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] },
		...{ tan: 0.5, width: 1000, height: 800 },
	};
	const host = {
		sketch: () => book,
		scene: () => scene,
		view: () => ({ setScene: () => true, moveRows: () => true }),
		...{ canvas: () => null, shot: () => shot, look: () => see, ray: see.ray, grid: () => null },
		...{ marked: () => true, stamp: () => "s1", shapeRows: () => [], ground: () => null },
		...{ madeAt: () => -1, snap: () => ({ move: 0, rotate: 0 }), gizmoSize: () => 1 },
		...{
			without: nothing,
			outline: nothing,
			pointing: nothing,
			redraw: nothing,
			world: () => true,
		},
		...{ letGo: nothing, capture: nothing, settled: nothing, onStick: () => false },
		...{ pose: () => nothing, give: nothing },
	} as unknown as ShapesHost;
	const sculpture = new Sculpture(undefined, steps);
	const session = new ShapesSession(sculpture, host, new BrushHand(null));
	session.takeBrush(id);
	const PEN = { pointerType: "pen" } as const;
	const hover = (p: Vec, more: [number, number] = [0, 0]) => {
		const [x, y] = see.page(p);
		session.hands.move(event(x + more[0], y + more[1], { ...PEN, buttons: 0, pressure: 0 }));
		session.frame();
		return session.sketched.lit;
	};
	const press = async (p: Vec, to = p, more: Parameters<typeof event>[2] = PEN) => {
		const [[x, y], [u, v]] = [see.page(p), see.page(to)];
		session.hands.down(event(x, y, { type: "pointerdown", ...more }));
		session.frame();
		const lit = session.sketched.lit;
		if (to !== p)
			for (let i = 1; i <= 20; i++) {
				clock.now += 12;
				session.hands.move(event(x + ((u - x) * i) / 20, y + ((v - y) * i) / 20, more));
				session.frame();
			}
		session.hands.up(event(u, v, { type: "pointerup", ...more, buttons: 0 }));
		session.frame();
		await Promise.resolve();
		return lit;
	};
	return { session, sculpture, book, hover, press, page: (p: Vec) => see.page(p) };
}
const MID: Vec = [4, 11, 0];

describe("a sketched line under a pen", () => {
	const lines = [string(0), flag(1, 11.6), flag(5, 11.2), string(-12, 12, 2)];

	it("lights with its details, and with what the brush would make of it; a detail lights its line", async () => {
		const on = open(sketchOf(lines));
		const lit = on.hover(MID);
		expect(lit?.line).toBe(lines[0]);
		expect(lit?.details).toEqual([lines[1], lines[2]]);
		expect(on.session.sketched.preview?.s.transparency).toBeGreaterThan(0.3);
		expect(on.sculpture.shapes).toHaveLength(0);
		expect(on.hover([1.5, 10.4, 0])?.line).toBe(lines[0]);
		const says = () =>
			shapeGestures(
				"draw",
				{ mac: false } as never,
				true,
				0,
				false,
				on.session.getState().follows,
			).map(({ say }) => say);
		await Promise.resolve();
		expect(says()).toContain("Follow the sketched line");
		expect(on.hover([4, 4, 0])).toBe(null);
		await Promise.resolve();
		expect(says()).toContain("Set points");
		expect(on.session.sketched.preview).toBe(null);
		on.session.end();
	});

	it("is followed by one tap; one Undo takes back the shape and what became of the sketch, and Redo brings both", async () => {
		const on = open(sketchOf(lines));
		on.hover(MID);
		await on.press(MID);
		expect(on.sculpture.shapes.map((f) => f.brush)).toEqual(["Bunting"]);
		expect(on.book.used).toBe(3);
		on.session.step("undo");
		expect([on.sculpture.shapes.length, on.book.used]).toEqual([0, 0]);
		on.session.step("redo");
		expect([on.sculpture.shapes.length, on.book.used]).toEqual([1, 3]);
		on.session.end();
	});

	it("gives another brush its place, and the same one nothing to do", async () => {
		const on = open(sketchOf(lines));
		await on.press(MID);
		expect(on.hover(MID)).toBe(null);
		on.session.takeBrush("wish-slips");
		expect(on.hover(MID)?.had?.f.brush).toBe("Bunting");
		await on.press(MID);
		expect(on.sculpture.shapes.map((f) => f.brush)).toEqual(["Wish Slips"]);
		on.session.step("undo");
		expect(on.sculpture.shapes.map((f) => f.brush)).toEqual(["Bunting"]);
		expect(on.book.used).toBe(3);
		on.session.end();
	});

	it("lets a detail be a line of its own once its line is made: a wrong guess is no dead end", async () => {
		const on = open(sketchOf(lines));
		await on.press(MID);
		const lit = on.hover([1.5, 10.4, 0]);
		expect([lit?.line.points, lit?.details]).toEqual([lines[1].points, []]);
		on.session.end();
	});

	it("is left alone by a drag, by points under way, and where that is turned off", async () => {
		const on = open(sketchOf(lines));
		await on.press(MID, [4, 6, 0]);
		expect(on.sculpture.shapes).toHaveLength(1);
		expect(on.book.used).toBe(0);
		on.session.step("undo");
		clock.now += 2000;
		await on.press([4, 2, 0]);
		expect(on.session.getState().points).toBe(1);
		expect(on.hover(MID)).toBe(null);
		on.session.letGo();
		expect(on.hover(MID, [1, 0])).not.toBe(null);
		on.session.followSketch(false);
		expect(on.hover(MID)).toBe(null);
		on.session.followSketch(true);
		on.session.end();
	});

	it("lights as a finger presses, and is made as it lets go", async () => {
		const on = open(sketchOf(lines));
		// A pen was seen before: fingers are told to draw beside it.
		on.session.setPen({}, true);
		expect((await on.press(MID, MID, { pointerType: "touch" }))?.line).toBe(lines[0]);
		expect(on.sculpture.shapes).toHaveLength(1);
		on.session.end();
	});

	it("does not light where it is writing, hidden, locked, on a paper, or behind something", () => {
		const notes = lines.map((line) => ({ ...line, note: true }));
		for (const sketch of [
			sketchOf(notes),
			sketchOf(lines, { hidden: true }),
			sketchOf(lines, { locked: true }),
			{ pages: sketchOf(lines).pages.map((page) => ({ ...page, hidden: true })) },
			{ pages: sketchOf(lines).pages.map((page) => ({ ...page, paper: PAPER })) },
		]) {
			expect(followable(sketch)).toEqual([]);
			const on = open(sketch);
			expect(on.hover(MID)).toBe(null);
			on.session.end();
		}
		// And whoever taps a note as if it were is told: not of a line, nor beside the note.
		const noted = open(sketchOf(notes));
		const at = (px: number, py: number) => noted.session.sketched.isNoteAt(px, py);
		const [x, y] = noted.page(MID);
		expect([at(x, y), at(x, y - 200)]).toEqual([true, false]);
		noted.session.followSketch(false);
		expect(at(x, y)).toBe(false);
		noted.session.followSketch(true);
		noted.session.end();
		const drawnOnes = open(sketchOf(lines));
		expect(drawnOnes.session.sketched.isNoteAt(x, y)).toBe(false);
		drawnOnes.session.end();
		const wall = open(sketchOf(lines), [{ p: [4, 10, 10], s: [30, 30, 1] }]);
		expect(wall.hover(MID)).toBe(null);
		wall.session.end();
	});

	it("is taken with all that was drawn as one thing with it, by a tap with Shift: one step", async () => {
		const both = [string(0), flag(1, 11.6), string(-9)];
		const on = open(sketchOf([...both, string(12, 12, 2)]));
		await on.press(MID, MID, { pointerType: "pen", shiftKey: true });
		expect(on.sculpture.shapes).toHaveLength(2);
		expect(on.book.used).toBe(3);
		on.session.step("undo");
		expect([on.sculpture.shapes.length, on.book.used]).toEqual([0, 0]);
		on.session.end();
	});

	it("is found by keys alone, each in turn, and said; Enter follows it", () => {
		const on = open(sketchOf(lines));
		on.session.nextSketched();
		expect(on.session.getState().said).toBe("Sketched line 1 of 2. Enter: Bunting along it.");
		on.session.nextSketched();
		expect(on.session.getState().said).toBe(
			"Sketched line 2 of 2, with 2 details. Enter: Bunting along it.",
		);
		on.session.enter();
		expect(on.sculpture.shapes).toHaveLength(1);
		expect(on.book.used).toBe(3);
		on.session.end();
	});

	it("goes with a step of the sketch when used lines are cleared, which Undo takes back in its turn", async () => {
		const on = open(sketchOf(lines));
		await on.press(MID);
		on.session.clearSketched();
		expect(linesIn(on.book.sketch)).toHaveLength(1);
		on.session.step("undo");
		expect(linesIn(on.book.sketch)).toHaveLength(4);
		expect([on.sculpture.shapes.length, on.book.used]).toEqual([1, 3]);
		on.session.step("undo");
		expect([on.sculpture.shapes.length, on.book.used]).toEqual([0, 0]);
		on.session.end();
	});

	it("is found among thousands with few of them looked at closely", () => {
		const many = Array.from({ length: 6000 }, (_, i) =>
			drawn(
				[
					[(i % 100) * 4 - 200, 60 + Math.floor(i / 100), -20],
					[(i % 100) * 4 - 197, 61 + Math.floor(i / 100), -20],
				],
				{},
				i + 5,
			),
		);
		const on = open(sketchOf([...many, ...lines]));
		on.hover(MID);
		const from = performance.now();
		for (let i = 0; i < 40; i++) expect(on.hover(MID, [(i % 3) * 0.5, 0])?.line).toBe(lines[0]);
		// Some 0.3 ms each here: far under a frame, however slow the machine.
		expect((performance.now() - from) / 40).toBeLessThan(8);
		on.session.end();
	});
});

it("comes back with each shape that is undone in the place, one by one, and goes again as that is redone", async () => {
	const on = open(sketchOf([string(-9), string(0), flag(1, 11.6)]));
	await on.press([-5, 11, 0]);
	await on.press(MID);
	expect(on.book.used).toBe(3);
	const shapes = on.sculpture.shapes;
	on.session.sketched.put("shapes-7", shapes);
	on.sculpture.empty("shapes-7");
	const one = {
		kind: "instance",
		change: {},
		label: "Make",
		by: "shapes-7",
		of: 2,
	} as unknown as PlaceStep;
	const place = (there: number) => {
		const undo = Array.from({ length: there }, () => ({ ...one }));
		const redo = Array.from({ length: 2 - there }, () => ({ ...one }));
		setHistory("one-by-one", { ...EMPTY, undo, redo });
	};
	const used = () => linesIn(on.book.sketch).map((line) => !!line.used);
	place(2);
	expect(used()).toEqual([true, true, true]);
	place(1);
	expect(used()).toEqual([true, false, false]);
	place(0);
	expect(used()).toEqual([false, false, false]);
	place(1);
	expect(used()).toEqual([true, false, false]);
	place(2);
	expect(used()).toEqual([true, true, true]);
	setHistory("one-by-one", EMPTY);
	on.session.end();
});

it("goes from a shape to what that is changed into, and is not lost with the shapes that Done puts in the place", () => {
	const sculpture = new Sculpture(undefined, new StepLine());
	const told: string[] = [];
	const points = new Set([string(0).points]);
	sculpture.wentTo = (was, now) => told.push(`${usesOfAll(was).size}>${usesOfAll(now).size}`);
	const made = alongSketch(brush("silk"), string(0), { level: false }) as PathShape;
	sculpture.add(made);
	setUses(sculpture.shapes[0], points);
	sculpture.commit();
	sculpture.put({ ...made, seed: 4 }, 0);
	sculpture.commit();
	sculpture.step("undo");
	sculpture.step("undo");
	sculpture.step("redo");
	sculpture.empty("shapes-1");
	sculpture.step("undo");
	sculpture.step("redo");
	expect(told).toEqual(["1>1", "1>0", "0>1", "0>1", "1>1"]);
});
