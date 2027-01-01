/** Drawing in a place (`placeEditor/app/sketches`): on a paper, on what is seen, kept still, and its steps. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaceNext } from "../src/app/placeHistory.js";
import { ASK_WAITS, stepTime } from "../src/app/stepOrder.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { withLines } from "../src/core/sketches/layers.js";
import { POINT } from "../src/core/sketches/line.js";
import {
	type DrawnFrom,
	newLayer,
	type SketchLine,
	type SketchPage,
} from "../src/core/sketches/sketch.js";
import { readSketch, sketchMark, writeSketch } from "../src/core/sketches/sketchFile.js";
import { thingsOf } from "../src/core/sketches/things.js";
import { PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { pencilLaid, pencilPress } from "../src/extensions/placeEditor/app/sketches/applePencil.js";
import { type BookKeeping, SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { SKETCH_GESTURES, sketchKey } from "../src/extensions/placeEditor/app/sketches/gestures.js";
import type { DrawnOn } from "../src/extensions/placeEditor/app/sketches/session.js";
import { manyLines } from "./manylines.js";
import { clock, event, round } from "./shapeshand.js";
import {
	across,
	draw,
	file,
	linesOf,
	open,
	opened,
	type Sketching,
	see,
	seen,
} from "./sketching.js";

describe("a page that goes before its sketch is written", () => {
	const drawnOver = (text: string | null) => {
		const near = { text: null as string | null };
		const keeping: BookKeeping = {
			read: async () => text,
			// It never comes to that.
			write: () => new Promise(() => undefined),
		};
		return {
			near,
			book: () =>
				new SketchBook(keeping, {
					get: async () => near.text,
					put: (now) => {
						near.text = now;
					},
				}),
		};
	};
	const page = (name: string): SketchPage => ({
		id: 900,
		name,
		hidden: false,
		paper: { at: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], size: [4, 4], solid: 0 },
		layers: [],
	});
	const ready = async (book: SketchBook) => {
		await vi.waitFor(() => expect(book.ready).toBe(true));
		return book;
	};
	it("leaves it for the next, with each step and before any writing is asked for", async () => {
		const there = drawnOver(null);
		const one = await ready(there.book());
		one.sketch = { pages: [page("Mine")] };
		one.commit();
		expect(there.near.text).not.toBeNull();
		const two = await ready(there.book());
		expect(two.sketch.pages.map(({ name }) => name)).toEqual(["Mine"]);
		expect(two.canUndo).toBe(false);
		two.sketch = { pages: [page("Mine"), page("More")] };
		two.commit();
		expect((await ready(there.book())).sketch.pages).toHaveLength(2);
	});
	it("leaves only what differs from a file of many lines, and that is all of it for the next", async () => {
		const all = { ...page("Full"), layers: [newLayer(manyLines(600, 4))] };
		const there = drawnOver(writeSketch({ pages: [all] }));
		const one = await ready(there.book());
		const [own] = one.sketch.pages;
		const [{ lines, ...layer }] = own.layers;
		const now = [...lines.slice(0, 200), ...lines.slice(203), ...manyLines(3, 5)];
		one.sketch = {
			pages: [{ ...own, layers: [{ ...layer, lines: now }, newLayer(manyLines(1, 6))] }],
		};
		one.commit();
		expect(there.near.text?.length).toBeLessThan(5000);
		const two = await ready(there.book());
		expect(writeSketch(two.sketch)).toBe(writeSketch(one.sketch));
	});
	it("writes a file that takes long less often, never under a hand, and has each step near meanwhile", async () => {
		const later = async (ms: number) => {
			for (let t = 0; t < ms; t += 20) {
				clock.now += 20;
				await vi.advanceTimersByTimeAsync(20);
			}
		};
		const [near, writes] = [{ text: null as string | null }, [] as number[]];
		const book = new SketchBook(
			{
				read: async () => null,
				write: async (text) => {
					clock.now += 200;
					writes.push(performance.now());
					return sketchMark(text);
				},
			},
			{ get: async () => null, put: (text) => (near.text = text) },
		);
		await later(20);
		expect(book.ready).toBe(true);
		const step = (name: string) => {
			book.sketch = { pages: [...book.sketch.pages, page(name)] };
			book.commit();
		};
		step("One");
		await later(700);
		expect(writes).toHaveLength(1);
		expect(near.text).toBeNull();
		// Step after step: each is near at once, and all are written once.
		const from = performance.now();
		for (let i = 0; i < 12; i++) {
			step(`More ${i}`);
			expect(near.text).toContain(`More ${i}`);
			await later(400);
		}
		expect(writes).toHaveLength(1);
		book.busy = true;
		await later(2000);
		expect(writes).toHaveLength(1);
		book.busy = false;
		await later(700);
		expect(writes).toHaveLength(2);
		expect(writes[1] - from).toBeGreaterThan(5000);
		expect(near.text).toBeNull();
	});
	it("says once where neither the browser nor the project has it, and not where one does", async () => {
		const drawn = async (near: { full: boolean; alone: boolean }, written: boolean) => {
			const unkept = vi.fn();
			const book = await ready(
				new SketchBook(
					{
						read: async () => null,
						write: () => (written ? Promise.resolve("") : Promise.reject(new Error("full"))),
					},
					{ get: async () => null, put: async () => !near.full, alone: near.alone, unkept },
				),
			);
			for (const name of ["Mine", "More", "Most"]) {
				book.sketch = { pages: [page(name)] };
				book.commit();
				await book.keep();
			}
			return unkept.mock.calls.length;
		};
		expect(await drawn({ full: true, alone: false }, false)).toBe(1);
		expect(await drawn({ full: true, alone: true }, true)).toBe(1);
		expect(await drawn({ full: true, alone: false }, true)).toBe(0);
		expect(await drawn({ full: false, alone: true }, false)).toBe(0);
	});
	it("leaves nothing over a file that is another since, or once it is written", async () => {
		const there = drawnOver(null);
		const one = await ready(there.book());
		one.sketch = { pages: [page("Mine")] };
		one.commit();
		const near = { ...there.near };
		const { kept, book: first } = file(null);
		await ready(first);
		first.sketch = { pages: [page("Another's")] };
		first.commit();
		await first.keep();
		const later = new SketchBook(
			{ read: async () => kept.text, write: async () => "" },
			{ get: async () => near.text, put: (text) => (near.text = text) },
		);
		await ready(later);
		expect(later.sketch.pages.map(({ name }) => name)).toEqual(["Another's"]);
		expect(near.text).toBeNull();
	});
});

const settled = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
	const kept = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
	});
	vi.useFakeTimers();
	vi.spyOn(performance, "now").mockImplementation(() => clock.now);
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("a line on a paper", () => {
	it("puts one in front of whoever draws where there is none, before all that is seen", async () => {
		const on = open();
		await settled();
		// Looked at once the camera rests.
		on.session.frame();
		on.session.frame();
		await settled();
		expect(await draw(on, across(400))).toBe(true);
		const [page] = on.book.sketch.pages;
		expect(page.name).toBe("View");
		const [line] = linesOf(on);
		const far = 20 - (page.paper?.at[2] ?? 0);
		expect(far).toBeLessThan(seen().nearest(0.8));
		expect(far).toBeGreaterThan(5);
		// From side to side of the paper as the hand went, and level.
		const { points } = line;
		const wide = points[points.length - POINT] - points[0];
		expect(wide).toBeCloseTo((400 / 800) * far, 1);
		expect(points[1]).toBeCloseTo(points[points.length - POINT + 1], 2);
		expect(line.wide).toBeCloseTo((4 / 800) * far, 3);
	});

	it("is the view's, and turned by, beside the papers there are", async () => {
		const on = open();
		on.session.addPaper("front");
		expect(await draw(on, across(20, 20, 60))).toBe(true);
		expect(linesOf(on)).toEqual([]);
	});

	it("shows only the line in hand anew while the hand moves", async () => {
		const on = open();
		on.session.addPaper("facing");
		await draw(on, across(400), { lift: false });
		const { look } = on.shown;
		expect(look?.live?.rows.count).toBeGreaterThan(5);
		expect(look?.pages[0].layers).toEqual([]);
		on.session.hands.up(event(700, 400, { type: "pointerup" }));
		expect(on.shown.look?.live).toBeNull();
		expect(on.shown.look?.pages[0].layers[0].rows.count).toBeGreaterThan(5);
	});

	it("is dropped by a second finger, and by Esc, as if it never was", async () => {
		const on = open();
		on.session.addPaper("facing");
		const touch = { pointerType: "touch" };
		await draw(on, across(400).slice(0, 4), { lift: false, more: touch });
		on.session.hands.down(event(500, 500, { type: "pointerdown", pointerId: 2, ...touch }));
		expect(linesOf(on)).toEqual([]);
		const again = open();
		again.session.addPaper("facing");
		await draw(again, across(400), { lift: false });
		expect(again.session.letGo()).toBe(true);
		expect(linesOf(again)).toEqual([]);
	});

	it("is as dark as a pen is pressed, and as wide as it leans", async () => {
		const on = open();
		on.session.addPaper("facing");
		const pressed = across(400).map(([x, y], i) => ({ x, y, pressure: 0.1 + i / 40 }));
		const { hands } = on.session;
		const pen = { pointerType: "pen", tiltX: 50 };
		hands.down(event(300, 400, { type: "pointerdown", ...pen, pressure: 0.1 }));
		for (const { x, y, pressure } of pressed) {
			clock.now += 10;
			hands.move(event(x, y, { ...pen, pressure }));
		}
		hands.up(event(700, 400, { type: "pointerup", ...pen, pressure: 0 }));
		const [{ points }] = linesOf(on);
		const press = Array.from({ length: points.length / POINT }, (_, i) => points[i * POINT + 3]);
		expect(press[0]).toBeLessThan(0.2);
		expect(Math.max(...press)).toBeGreaterThan(0.6);
		expect(points[4]).toBeGreaterThan(0.2);
	});
});

describe("a line by an Apple Pencil", () => {
	const upright = Math.PI / 2;
	/** A line pressed and held as a hand does that writes, 40 degrees off upright, and what is kept of it. */
	const written = async (kind: "pencil" | "ink", ipad: boolean) => {
		vi.stubGlobal("navigator", { maxTouchPoints: ipad ? 5 : 0 });
		vi.stubGlobal("CSS", { supports: (_: string, value: string) => ipad && /apple/.test(value) });
		const on = open();
		on.session.addPaper("facing");
		on.session.take(kind);
		const pen = { pointerType: "pen", altitudeAngle: upright - 0.7, tiltX: 40 };
		await draw(
			on,
			across(400).map(([x, y]) => [x, y] as const),
			{ more: { ...pen, pressure: 0.13 } },
		);
		vi.unstubAllGlobals();
		const [{ points }] = linesOf(on);
		const o = ((points.length / POINT) >> 1) * POINT;
		return { press: points[o + 3], lean: points[o + 4] };
	};

	it("is as firm as a hand that writes means it, and is not laid down till it is", () => {
		expect(pencilPress(0.24)).toBeCloseTo(0.6, 6);
		expect(pencilPress(0.13)).toBeGreaterThan(0.45);
		expect([pencilPress(0), pencilPress(1)]).toEqual([0, 1]);
		for (let p = 0.05; p < 1; p += 0.05)
			expect(pencilPress(p)).toBeGreaterThan(pencilPress(p - 0.05));
		const laid = (altitudeAngle: number | undefined, tiltX = 0) =>
			pencilLaid({ pointerType: "pen", pressure: 1, tiltX, tiltY: 0, altitudeAngle }, PEN);
		for (const off of [0, 0.4, 0.7, 0.8]) expect(laid(upright - off)).toBeCloseTo(0, 9);
		expect(laid(upright - 1.02)).toBeGreaterThan(0.4);
		expect(laid(upright - 1.3)).toBe(1);
		expect([laid(undefined, 40), laid(undefined, 70), laid(0, 0)]).toEqual([
			0,
			expect.any(Number),
			0,
		]);
		expect(laid(undefined, 70)).toBeGreaterThan(0.8);
		expect(
			pencilLaid({ pointerType: "pen", pressure: 1, tiltX: 80, tiltY: 0 }, { ...PEN, lean: 0 }),
		).toBe(0);
	});

	it("is read so on an iPad alone, and ink is as it was", async () => {
		const [there, here] = [await written("pencil", true), await written("pencil", false)];
		expect(there.lean).toBe(0);
		expect(here.lean).toBeGreaterThan(0.2);
		expect(there.press).toBeGreaterThan(here.press * 3);
		expect(await written("ink", true)).toEqual(await written("ink", false));
	});
});

describe("a line on what is seen", () => {
	const page = (p: [number, number, number]) => see.page(p);
	const way = (a: [number, number, number], b: [number, number, number], n = 40) =>
		Array.from({ length: n }, (_, i): [number, number] =>
			page(a.map((v, k) => v + ((b[k] - v) * i) / (n - 1)) as [number, number, number]),
		);

	it("lies on the floor, and goes on up the wall", async () => {
		const on = open();
		on.session.drawOn("surface");
		await draw(on, [...way([0, 0, 4], [0, 0, -9.9]), ...way([0, 0.1, -10], [0, 5, -10])]);
		const lines = linesOf(on);
		expect(lines).toHaveLength(1);
		const { points } = lines[0];
		const n = points.length / POINT;
		for (let i = 0; i < n; i++) {
			const [y, z] = [points[i * POINT + 1], points[i * POINT + 2]];
			expect(Math.min(Math.abs(y), Math.abs(z + 10))).toBeLessThan(0.3);
		}
		expect(points[(n - 1) * POINT + 1]).toBeGreaterThan(4.5);
		expect(on.book.sketch.pages[0]).toMatchObject({ paper: null, name: "In the place" });
	});

	it("is a true circle on the floor once it is kept still, though it is seen aslant", async () => {
		const on = open();
		on.session.drawOn("surface");
		const ring = Array.from({ length: 70 }, (_, i) => {
			const a = (i / 69) * 6.3;
			const r = 3 + Math.sin(i * 0.5) * 0.08;
			return page([r * Math.cos(a), 0, 4 + r * Math.sin(a)]);
		});
		await draw(on, ring, { still: 700 });
		expect(on.session.getState().tidy?.name).toBe("Circle");
		const { points } = linesOf(on)[0];
		const far = Array.from({ length: points.length / POINT }, (_, i) =>
			Math.hypot(points[i * POINT], points[i * POINT + 2] - 4),
		);
		expect(Math.max(...far) - Math.min(...far)).toBeLessThan(0.25);
	});

	it("is said to have nothing to be on, where there is nothing", async () => {
		const on = open();
		on.session.drawOn("surface");
		await draw(on, across(10));
		await settled();
		expect(linesOf(on)).toEqual([]);
		expect(on.session.getState().said).toMatch(/nothing there/);
	});
});

describe("a line kept still", () => {
	it("is made clean, and is given back by an undo as the hand drew it", async () => {
		const on = open();
		on.session.addPaper("facing");
		await draw(on, round(500, 400, 120), { still: 700 });
		const { tidy } = on.session.getState();
		expect(tidy).toMatchObject({ name: "Circle" });
		expect(tidy?.also).toContain("Hexagon");
		const [clean] = linesOf(on);
		on.session.tidyTo("Hexagon");
		expect(linesOf(on)[0]).not.toBe(clean);
		expect(on.session.getState().tidy?.also).toContain("Circle");
		on.session.tidyUndo();
		const [own] = linesOf(on);
		expect(own).not.toEqual(clean);
		on.session.step("undo");
		expect(linesOf(on)).toEqual([]);
		on.session.step("redo");
		expect(linesOf(on)).toEqual([own]);
	});

	it("is only what the hand drew where that is set, for the time that Shapes has too", async () => {
		const on = open();
		on.session.addPaper("facing");
		on.session.setPen({ wait: 2 });
		await draw(on, round(500, 400, 120), { still: 700 });
		expect(on.session.getState().tidy).toBeNull();
		expect(JSON.parse(localStorage.getItem("roswaal.shapes.pen") ?? "{}")).toMatchObject({
			wait: 2,
		});
	});
});

describe("a line in the air", () => {
	it("lies in the place, on a flat it keeps, and the next goes on with it", async () => {
		const on = open(null, "air");
		expect(await draw(on, across(300))).toBe(true);
		const [page] = on.book.sketch.pages;
		expect(page).toMatchObject({ paper: null, name: "In the place" });
		const [line] = linesOf(on);
		expect(line.lies).toMatchObject({ group: 1, out: [0, 0, 1], eye: [0, 5, 20] });
		expect(on.session.getState().flat).toMatchObject({ name: "Front", chosen: false });
		await draw(on, across(420));
		expect(linesOf(on)[1].lies?.group).toBe(1);
		// As it is read again.
		await on.book.keep();
		const read = readSketch(on.kept.text ?? "");
		expect("sketch" in read && read.sketch.pages[0].layers[0].lines[0]).toEqual(line);
		on.session.step("undo");
		on.session.step("undo");
		expect(on.session.getState().flat).toBeNull();
	});
	it("is made clean on its flat", async () => {
		const on = open(null, "air");
		await draw(on, round(500, 300, 80), { still: 900 });
		expect(on.session.getState().tidy?.name).toBe("Circle");
		const [line] = linesOf(on);
		const z = [...line.points].filter((_, i) => i % POINT === 2);
		expect(Math.max(...z) - Math.min(...z)).toBeLessThan(0.01);
		expect(line.lies?.group).toBe(1);
	});
	it("goes on another flat by hand, and the last line can follow", async () => {
		const on = open(null, "air");
		await draw(on, across(300, 420, 560));
		on.session.turnFlat();
		while (on.session.getState().flat?.name !== "Level") on.session.turnFlat();
		expect(on.session.getState().flat).toMatchObject({
			name: "Level",
			chosen: true,
			moves: true,
		});
		on.session.moveLast();
		expect(Math.abs(linesOf(on)[0].lies?.out[1] ?? 0)).toBe(1);
		expect(on.session.getState().flat?.moves).toBe(false);
		on.session.freeFlat();
		expect(on.session.getState().flat?.chosen).toBe(false);
	});
	it("is moved by a scroll while G is held, and by itself G goes on to the next way of drawing", async () => {
		const on = open(null, "air");
		await draw(on, across(300, 420, 560));
		const far = () => on.session.getState().flat?.far ?? 0;
		const was = far();
		on.session.grid.hold(true);
		on.session.grid.push(4);
		on.session.grid.hold(false);
		expect(on.session.getState()).toMatchObject({ on: "air", flat: { chosen: true } });
		expect(far() / was).toBeCloseTo(1.06 ** 4, 2);
		on.session.setFar(20);
		expect(far()).toBeCloseTo(20);
		// What is drawn next is on it.
		await draw(on, across(500, 420, 560));
		const { points } = linesOf(on)[1];
		const { eye } = see;
		const last = [0, 1, 2].map((k) => points[points.length - POINT + k] - eye[k]);
		expect(Math.hypot(...last)).toBeCloseTo(20, 0);
		on.session.grid.hold(true);
		on.session.grid.hold(false);
		expect(on.session.getState().on).toBe("note");
	});
	it("is looked square at", async () => {
		const on = open(null, "air");
		on.session.lookSquare();
		expect(on.session.getState().said).toBe("Draw a line first.");
		await draw(on, across(300));
		on.session.lookSquare();
		expect(on.shown.flown).toHaveLength(1);
		expect(on.shown.flown[0].pitch).toBeCloseTo(0);
	});
});

describe("tools", () => {
	it("draw each with a size and a strength of its own", async () => {
		const on = open();
		on.session.take("wash");
		on.session.setPencil({ size: 60 });
		await draw(on, across(300));
		on.session.take("ink");
		expect(on.session.getState().pencil).toMatchObject({ kind: "ink", size: 9 });
		await draw(on, across(400));
		on.session.take("wash");
		expect(on.session.getState().pencil.size).toBe(60);
		const [wash, ink] = linesOf(on);
		expect([wash.kind, ink.kind]).toEqual(["wash", "ink"]);
		expect(wash.wide / ink.wide).toBeCloseTo(60 / 9, 1);
	});

	it("rub out where they are, as one step, and with Whole or two taps all of a line", async () => {
		const on = open();
		await draw(on, across(300));
		await draw(on, across(500));
		const was = on.book.sketch;
		on.session.take("rub");
		on.session.setRubber({ size: 28, whole: false });
		const down: [number, number][] = Array.from({ length: 12 }, (_, i) => [500, 260 + i * 25]);
		await draw(on, down);
		expect(linesOf(on)).toHaveLength(4);
		on.session.step("undo");
		expect(on.book.sketch).toBe(was);

		await draw(on, [[500, 300]]);
		expect(linesOf(on)).toHaveLength(3);
		await draw(on, [[500, 300]]);
		expect(linesOf(on)).toHaveLength(1);
		on.session.step("undo");
		expect(on.book.sketch).toBe(was);

		on.session.setRubber({ whole: true });
		on.session.hands.down(event(500, 280, { type: "pointerdown" }));
		on.session.hands.move(event(500, 320));
		// Only lit until the hand is up.
		expect(linesOf(on)).toHaveLength(2);
		on.session.hands.up(event(500, 320, { type: "pointerup" }));
		expect(linesOf(on)).toHaveLength(1);
	});
});

describe("layers", () => {
	it("take what is drawn on them, and only from the one drawn on is anything rubbed out", async () => {
		const on = open();
		await draw(on, across(300));
		const first = on.session.getState().layer;
		on.book.addLayer(first);
		const second = on.session.getState().layer;
		expect(second).not.toBe(first);
		await draw(on, across(500));
		const [page] = on.book.sketch.pages;
		expect(page.layers.map(({ lines }) => lines.length)).toEqual([1, 1]);
		on.session.take("rub");
		on.session.setRubber({ whole: true });
		await draw(on, [[500, 300]]);
		expect(linesOf(on)).toHaveLength(2);
		expect(on.session.getState().said).toBe("That is on Lines.");
		await draw(on, [[500, 500]]);
		expect(linesOf(on)).toHaveLength(1);
	});

	it("are not drawn on while they are locked, and are shown by drawing on them", async () => {
		const on = open();
		await draw(on, across(300));
		const { layer } = on.session.getState();
		on.book.setLayer(layer, { locked: true });
		await draw(on, across(400));
		expect(linesOf(on)).toHaveLength(1);
		expect(on.session.getState().said).toBe("Lines is locked.");
		on.book.setLayer(layer, { locked: false, hidden: true });
		expect(on.shown.look?.pages[0].layers).toHaveLength(0);
		await draw(on, across(400));
		expect(on.shown.look?.pages[0].layers).toHaveLength(1);
		expect(linesOf(on)).toHaveLength(2);
	});

	it("are set by whoever lists them, each a step, and a slider's way one", async () => {
		const on = open();
		await draw(on, across(300));
		const { layer } = on.session.getState();
		for (const strong of [0.9, 0.7, 0.5]) on.book.setLayer(layer, { strong }, true);
		on.book.commit();
		expect(on.shown.look?.pages[0].layers[0].strong).toBe(0.5);
		on.session.step("undo");
		expect(on.shown.look?.pages[0].layers[0].strong).toBe(1);
		on.session.setFade(0.6);
		expect(on.shown.look?.fade).toBe(0.6);
		on.session.hide(true);
		expect(on.shown.look?.fade).toBe(0);
	});
});

describe("steps", () => {
	it("go back over a paper, and to the page a line was on", async () => {
		const on = open();
		on.session.addPaper("front");
		on.session.addPaper("side");
		on.session.pickPage(on.book.sketch.pages[0].id);
		on.session.step("undo");
		expect(on.book.sketch.pages.map(({ name }) => name)).toEqual(["Front"]);
		expect(on.session.getState().said).toBe("Paper taken away");
		on.session.step("redo");
		expect(on.session.getState().said).toBe("Paper back");
		expect(on.session.getState().canRedo).toBe(false);
	});

	it("hide and rename, and take away", () => {
		const on = open();
		const page = on.session.addPaper("front");
		const id = page?.id ?? 0;
		on.session.renamePage(id, " Gate ");
		expect(on.book.sketch.pages[0].name).toBe("Gate");
		on.session.hidePage(id);
		expect(on.shown.look?.pages).toEqual([]);
		on.session.step("undo");
		expect(on.shown.look?.pages).toHaveLength(1);
		on.session.removePage(id);
		expect(on.book.sketch.pages).toEqual([]);
	});

	it("look square at a paper, and go back", () => {
		const on = open();
		on.session.lookSquare();
		expect(on.session.getState().said).toBe("Add a paper first.");
		on.session.addPaper("side");
		on.session.lookSquare();
		expect(on.shown.flown[0].yaw).toBeCloseTo(Math.PI / 2);
		expect(on.shown.flown[0].pitch).toBeCloseTo(0);
		on.session.lookSquare();
		expect(on.shown.flown[1]).toMatchObject({ yaw: 0, dist: 20 });
	});
});

describe("its keeping", () => {
	it("is a moment after each step, and none with nothing changed", async () => {
		const on = open();
		await settled();
		on.session.addPaper("facing");
		await draw(on, across(400));
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.writes).toBe(1);
		expect(on.kept.text).toBe(writeSketch(on.book.sketch));
		on.session.end();
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.writes).toBe(1);
		// What was kept is what is there the next time, to the last digit.
		const again = open(on.kept.text);
		await settled();
		expect(linesOf(again)).toEqual(linesOf(on));
		again.session.end();
		await vi.advanceTimersByTimeAsync(1000);
		expect(again.kept.writes).toBe(0);
	});

	it("has what was drawn before it was read over what it had, at every step", async () => {
		const first = open();
		await settled();
		first.session.addPaper("front");
		await vi.advanceTimersByTimeAsync(1000);
		const on = open(first.kept.text);
		on.session.addPaper("side");
		await settled();
		const names = () => on.book.sketch.pages.map(({ name }) => name);
		expect(names()).toEqual(["Front", "Side"]);
		on.session.step("undo");
		expect(names()).toEqual(["Front"]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.text).toBe(first.kept.text);
	});

	it("leaves no file once all is taken away", async () => {
		const on = open();
		await settled();
		const page = on.session.addPaper("facing");
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.text).not.toBeNull();
		on.session.removePage(page?.id ?? 0);
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.text).toBeNull();
	});

	it("never writes over a file it cannot read, or that another window wrote", async () => {
		const newer = writeSketch({ pages: [] }).replace('"version":2', '"version":9');
		expect(readSketch(newer)).toHaveProperty("problem");
		const on = open(newer);
		await settled();
		expect(on.session.getState().problem).toMatch(/newer Roswaal.*not kept/);
		on.session.addPaper("facing");
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.kept.text).toBe(newer);

		const other = open();
		await settled();
		other.kept.refuses = {
			message: "The sketches were changed in another window.",
			code: "sketches-stay",
		};
		other.session.addPaper("facing");
		await vi.advanceTimersByTimeAsync(20_000);
		expect(other.session.getState().problem).toMatch(/another window.*not kept/);
	});

	it("is tried again where the host was away", async () => {
		const on = open();
		await settled();
		on.kept.refuses = { message: "Failed to fetch" };
		on.session.addPaper("facing");
		await vi.advanceTimersByTimeAsync(1000);
		expect(on.session.getState().problem).toBeNull();
		on.kept.refuses = null;
		await vi.advanceTimersByTimeAsync(6000);
		expect(on.kept.writes).toBe(1);
	});
});

describe("the keys", () => {
	it("have one for a note, which is what somebody new begins with, and back to 3D", () => {
		const on = open(null, "surface");
		expect(on.first).toBe("note");
		expect(sketchKey({ key: "n", code: "KeyN" } as KeyboardEvent)).toBe("note");
	});

	it("are each one thing's, and none is one that flies the camera or turns a part", () => {
		const own = SKETCH_GESTURES.filter(({ key }) => key).map(({ keys }) => keys.join("+"));
		expect(new Set(own).size).toBe(own.length);
		for (const taken of ["W", "A", "S", "D", "Q", "E", "R"]) expect(own).not.toContain(taken);
		const press = (key: string, more = {}) =>
			sketchKey({
				key,
				ctrlKey: false,
				metaKey: false,
				shiftKey: false,
				altKey: false,
				...more,
			} as KeyboardEvent);
		expect(press("6", { code: "Digit6" })).toBe("pencil");
		expect(press("Z", { ctrlKey: true, shiftKey: true })).toBe("redo");
		expect(press("5", { code: "Digit5" })).toBeNull();
	});
});

describe("the first colour, which nobody has picked", () => {
	const DARK = "#23282f";
	const LIGHT = "#fbfaf6";
	const colours = (on: Sketching) => linesOf(on).map(({ colour }) => colour);
	beforeEach(() => {
		const kept = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value),
			removeItem: (key: string) => void kept.delete(key),
		});
	});

	it("is light over a dark scene and dark over a bright one", () => {
		expect(open(null, "air", () => 0.03).session.getState().pencil.colour).toBe(LIGHT);
		expect(open(null, "air", () => 0.7).session.getState().pencil.colour).toBe(DARK);
		// A view that cannot be read keeps what was chosen last.
		expect(open(null, "air", () => null).session.getState().pencil.colour).toBe(DARK);
	});

	it("goes by what is under the first line, and is then never chosen again", async () => {
		let behind = 0.7;
		const on = open(null, "air", (at) => (at ? 0.02 : behind));
		expect(on.session.getState().pencil.colour).toBe(DARK);
		await draw(on, across(300));
		await draw(on, across(500));
		expect(colours(on)).toEqual([LIGHT, LIGHT]);
		// Another day, over snow.
		behind = 0.9;
		expect(open(null, "air", () => behind).session.getState().pencil.colour).toBe(LIGHT);
	});

	it("leaves a colour a person picked as it is, the dark one too", async () => {
		const on = open(null, "air", () => 0.02);
		on.session.setPencil({ colour: DARK });
		on.session.settle();
		await draw(on, across(300));
		expect(colours(on)).toEqual([DARK]);
		expect(open(null, "air", () => 0.02).session.getState().pencil.colour).toBe(DARK);
	});
});

describe("the place's own steps, from Sketch", () => {
	it("are taken in the order all was done, and back in the order it was undone", async () => {
		const asked: string[] = [];
		const next: Record<"undo" | "redo", PlaceNext | null> = { undo: null, redo: null };
		const on = open(null, "air", undefined, {
			next: (which) => next[which],
			step: (which) => {
				asked.push(which);
				const back = which === "undo" ? "redo" : "undo";
				next[back] = { label: next[which]?.label ?? "", at: stepTime() };
				next[which] = null;
			},
		});
		await draw(on, across(300));
		const [first] = linesOf(on);
		next.undo = { label: "Make Curtain", at: stepTime() };
		await draw(on, across(400));
		on.session.step("undo");
		expect(linesOf(on)).toEqual([first]);
		// The curtain, by the notice or by Undo: and then the line before it.
		on.session.step("undo");
		expect(asked).toEqual(["undo"]);
		expect(on.session.getState().said).toBe("Undone: Make Curtain");
		on.session.step("undo");
		expect(linesOf(on)).toEqual([]);
		expect(on.session.getState().canRedo).toBe(true);
		on.session.step("redo");
		expect(asked).toEqual(["undo"]);
		on.session.step("redo");
		expect(asked).toEqual(["undo", "redo"]);
		expect(on.session.getState().said).toBe("Redone: Make Curtain");
		on.session.step("redo");
		expect(linesOf(on)).toHaveLength(2);
		on.session.step("redo");
		expect(on.session.getState().said).toBe("Nothing to redo");
	});

	it("ask first where they are from before this visit, and then go on", async () => {
		const asked: string[] = [];
		const before = [1, 2, 3].map((n) => ({ label: `Move ${n} Parts`, at: stepTime() }));
		const on = open(null, "air", undefined, {
			next: (which) => (which === "undo" ? (before.at(-1) ?? null) : null),
			step: () => asked.push(before.pop()?.label ?? ""),
		});
		const undo = (after: number) => {
			clock.now += after;
			on.session.step("undo");
		};
		await draw(on, across(300));
		// One go at it: the line is gone, and none of the rest of it goes into Build's.
		for (let i = 0; i < 6; i++) undo(i === 0 ? 1000 : 120);
		expect(linesOf(on)).toEqual([]);
		expect(asked).toEqual([]);
		expect(on.session.getState().said).toBe("That's all here. Undo again for Move 3 Parts");
		undo(900);
		undo(200);
		expect(asked).toEqual(["Move 3 Parts", "Move 2 Parts"]);
		// Paused, it asks again.
		undo(ASK_WAITS + 1);
		expect(asked).toHaveLength(2);
		undo(800);
		expect(asked).toHaveLength(3);
	});

	it("go without asking where they are what Sculpt put there, and lines of another visit do not", async () => {
		const asked: string[] = [];
		const { book } = file();
		const first = opened(book);
		await draw(first, across(300));
		const curtain = { label: "Make Curtain", by: "shapes-1", at: stepTime() };
		let next: PlaceNext | null = curtain;
		const again = opened(book, {
			next: (which) => (which === "undo" ? next : null),
			step: () => {
				asked.push("curtain");
				next = null;
			},
		});
		again.session.step("undo");
		expect(asked).toEqual(["curtain"]);
		clock.now += 1000;
		again.session.step("undo");
		expect(linesOf(again)).toHaveLength(1);
		expect(again.session.getState().said).toBe(
			"That's all here. Undo again for what was drawn before",
		);
		clock.now += 1000;
		again.session.step("undo");
		expect(linesOf(again)).toHaveLength(0);
	});

	it("are there to redo with nothing sketched at all", () => {
		const next = { undo: null, redo: { label: "Make Curtain", at: 1 } };
		const on = open(null, "air", undefined, {
			next: (which) => next[which],
			step: () => undefined,
		});
		on.session.placeStepped();
		expect(on.session.getState()).toMatchObject({ canUndo: false, canRedo: true });
	});
});

describe("Go to Sketch View", () => {
	/** A camera that may be sent elsewhere. */
	const visiting = () => {
		const at = { eye: [0, 5, 20] as Vec, yaw: 0, pitch: 0, dist: 20, fov: 53 };
		const camera = { now: at as Omit<DrawnFrom, "fov">, went: [] as Omit<DrawnFrom, "fov">[] };
		const { book } = file(null);
		const on = opened(book, undefined, "note", undefined, {
			from: () => ({ ...camera.now, fov: 53 }),
			goTo: async (to) => {
				camera.went.push(to);
				camera.now = to;
				return true;
			},
		});
		return { on, camera, at };
	};
	const things = ({ book }: Sketching) => thingsOf(book.sketch);

	it("goes to where it was begun, takes up its layer, goes on with it, and nothing is a step", async () => {
		const { on, camera, at } = visiting();
		await settled();
		await draw(on, across(300, 300, 340));
		const [note] = things(on);
		expect(note.lines[0].view).toEqual(at);
		on.book.addLayer(note.layer.id);
		on.session.drawOn("air");
		on.session.take("ink");
		camera.now = { eye: [90, 5, 20], yaw: 40, pitch: 0, dist: 20 };
		const { sketch } = on.book;
		clock.now += 90_000;
		await on.session.visit(note.id);
		expect(camera.went).toEqual([at]);
		expect(on.book.sketch).toBe(sketch);
		const { layer, tool, on: where, goesBack } = on.session.getState();
		expect({ layer, tool, where, goesBack }).toEqual({
			layer: note.layer.id,
			tool: "ink",
			where: "note",
			goesBack: true,
		});
		// Far off on the page, and long after: still that note.
		await draw(on, across(700, 800, 850));
		const now = things(on);
		expect(now).toHaveLength(1);
		expect(now[0].lines).toHaveLength(2);
		expect(now[0].lines[0]).toBe(note.lines[0]);
		expect(on.session.getState().goesBack).toBe(false);
		on.session.step("undo");
		expect(things(on)[0].lines).toHaveLength(1);
	});
	it("goes back to where one was, by as many as one went, with what was drawn on there", async () => {
		const { on, camera, at } = visiting();
		await settled();
		await draw(on, across(300, 300, 340));
		const [note] = things(on);
		on.session.drawOn("air");
		const [here, there] = [
			{ eye: [90, 5, 20] as Vec, yaw: 40, pitch: 0, dist: 20 },
			{ eye: [0, 50, 0] as Vec, yaw: 10, pitch: 20, dist: 9 },
		];
		camera.now = here;
		await on.session.visit(note.id);
		camera.now = there;
		await on.session.visit(note.id);
		on.session.goBack();
		expect([camera.now, on.session.getState().on]).toEqual([{ ...there, fov: 53 }, "note"]);
		on.session.goBack();
		expect([camera.now, on.session.getState().on]).toEqual([{ ...here, fov: 53 }, "air"]);
		expect(on.session.getState().goesBack).toBe(false);
		on.session.goBack();
		expect(camera.went).toHaveLength(4);
		expect(camera.went[0]).toEqual(at);
	});
	it("says what is hidden or locked, and leaves it so", async () => {
		const { on } = visiting();
		await settled();
		await draw(on, across(300, 300, 340));
		const [{ layer }] = things(on);
		on.book.setLayer(layer.id, { hidden: true });
		await on.session.visit(things(on)[0].id);
		expect(on.session.getState().said).toBe("Lines is hidden.");
		expect(things(on)[0].layer.hidden).toBe(true);
		on.book.setLayer(layer.id, { hidden: false, locked: true });
		await on.session.visit(things(on)[0].id);
		expect(on.session.getState().said).toBe("Lines is locked.");
		await draw(on, across(700, 800, 850));
		expect(linesOf(on)).toHaveLength(1);
	});
	it("faces a paper, all of it in view", async () => {
		const { on, camera } = visiting();
		on.session.addPaper("front");
		await draw(on, across(400));
		const [drawing] = things(on);
		expect(drawing.lines[0].view).toBeDefined();
		// As those drawn before a camera was kept are.
		on.book.sketch = withLines(on.book.sketch, (lines) =>
			lines.map(({ view: _, ...line }) => line),
		);
		on.book.commit();
		on.session.drawOn("note");
		await on.session.visit(things(on)[0].id);
		expect(camera.now.pitch).toBeCloseTo(0, 5);
		expect(on.session.getState()).toMatchObject({ on: "paper", page: drawing.page.id });
	});
	it("draws nothing with the press that shuts a menu", async () => {
		const { book } = file(null);
		const on = opened(book, undefined, "note", undefined, { shuts: () => true });
		await settled();
		await draw(on, across(300));
		expect(linesOf(on)).toEqual([]);
	});
});

describe("Edit", () => {
	/** Where the ends of a line are on the page. */
	const seenEnds = (line: SketchLine) => {
		const at = (o: number) => {
			const [x, y] = see.page([line.points[o], line.points[o + 1], line.points[o + 2]]);
			return [Math.round(x), Math.round(y)];
		};
		return [at(0), at(line.points.length - POINT)];
	};
	const from = (a: readonly [number, number], b: readonly [number, number], n = 16) =>
		Array.from(
			{ length: n + 1 },
			(_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as const,
		);
	/** A press at each of these, let go at once. */
	const tap = async (own: Sketching, ...at: readonly (readonly [number, number])[]) => {
		for (const spot of at) {
			await draw(own, [spot]);
			clock.now += 60;
		}
	};
	const started = async (on: DrawnOn = "note", y = 200) => {
		const own = opened(file().book, undefined, on);
		await settled();
		own.session.frame();
		await draw(own, across(y));
		clock.now += 9000;
		return own;
	};
	const only = (own: Sketching): SketchLine => {
		const lines = linesOf(own);
		expect(lines).toHaveLength(1);
		return lines[0];
	};

	it("takes up the line drawn last, and an end of it goes where the hand does: one step", async () => {
		for (const on of ["note", "air", "surface"] as const) {
			// On the wall there.
			const y = on === "surface" ? 450 : 200;
			const own = await started(on, y);
			const { session } = own;
			const was = only(own);
			session.edit("pick");
			expect(session.getState().edit).toMatchObject({
				mode: "pick",
				line: true,
				point: false,
				many: 1,
			});
			await draw(own, from([700, y], [760, y + 60]));
			const now = only(own);
			expect(now).not.toBe(was);
			const [a, b] = seenEnds(now);
			expect(a).toEqual(seenEnds(was)[0]);
			expect(Math.hypot(b[0] - 760, b[1] - y - 60)).toBeLessThan(4);
			expect([now.colour, now.wide, now.lies, now.note]).toEqual([
				was.colour,
				was.wide,
				was.lies,
				was.note,
			]);
			session.step("undo");
			expect(only(own)).toBe(was);
			// The line is still the one in hand, and may be pulled again.
			expect(session.getState().edit?.line).toBe(true);
			session.step("redo");
			expect(only(own)).toBe(now);
		}
	});

	/** Three lines, each a note of its own, at these heights of the page. */
	const three = async () => {
		const own = opened(file().book, undefined, "note");
		await settled();
		own.session.frame();
		for (const y of [150, 220, 290]) {
			await draw(own, across(y));
			clock.now += 9000;
			// Another note begins.
			own.session.drawOn("note");
		}
		expect(linesOf(own)).toHaveLength(3);
		return own;
	};
	const heights = (own: Sketching) => linesOf(own).map((line) => seenEnds(line)[0][1]);
	const many = (own: Sketching) => own.session.getState().edit?.many;
	const SHIFT = { more: { shiftKey: true } };

	it("picks more with Shift, or Ctrl for one line, and moves them all by any of them: one step", async () => {
		const own = await three();
		const { session } = own;
		session.edit("pick");
		session.letGo();
		session.edit("pick");
		await tap(own, [500, 150]);
		expect(many(own)).toBe(1);
		await draw(own, [[500, 220]], SHIFT);
		expect(many(own)).toBe(2);
		// The same again takes it out.
		await draw(own, [[500, 220]], SHIFT);
		expect(many(own)).toBe(1);
		await draw(own, [[500, 290]], { more: { ctrlKey: true } });
		expect(many(own)).toBe(2);
		const was = linesOf(own);
		await draw(own, from([400, 290], [400, 330]));
		expect(heights(own).map((y) => Math.round(y / 5) * 5)).toEqual([190, 220, 330]);
		expect(linesOf(own)[1]).toBe(was[1]);
		session.step("undo");
		expect(linesOf(own)).toEqual(was);
		// They are still picked, and go together again.
		expect(many(own)).toBe(2);
		// On nothing they are let go of.
		await tap(own, [500, 600]);
		expect(session.getState().edit?.line).toBe(false);
	});

	it.each([
		["mouse", 4],
		["pen", 8],
	] as const)(
		"puts a point where a %s taps twice, though it shakes by %d pixels",
		async (by, far) => {
			const own = await started();
			const { session } = own;
			session.edit("pick");
			const more = { pointerType: by };
			const was = linesOf(own);
			for (let i = 0; i < 2; i++) {
				await draw(own, from([450, 200], [450 + far * 0.6, 200 + far * 0.8], 4), { more });
				clock.now += 300;
			}
			expect(session.getState().said).toBe("A point more. Drag it");
			expect(linesOf(own)).toEqual(was);
			// A drag that is meant still pulls it.
			clock.now += 2000;
			await draw(own, from([600, 200], [600, 240], 8), { more });
			expect(linesOf(own)).not.toEqual(was);
		},
	);

	it("picks what the hand goes round, with Shift or with Several, and says how many", async () => {
		const own = await three();
		const { session } = own;
		session.edit("pick");
		const loop: [number, number][] = [
			[280, 130],
			[720, 130],
			[720, 250],
			[280, 250],
			[280, 130],
		];
		await draw(own, loop, SHIFT);
		// The line drawn last was picked as Edit was taken up.
		expect(many(own)).toBe(3);
		session.letGo();
		session.edit("pick");
		session.letGo();
		session.take("edit");
		await tap(own, [500, 600]);
		session.pickSeveral(true);
		await draw(own, loop);
		expect(many(own)).toBe(2);
		await draw(own, [[500, 290]]);
		expect(many(own)).toBe(3);
		expect(linesOf(own)).toHaveLength(3);
		session.pickSeveral(false);
	});

	it("duplicates what is picked, as notes of their own, and colours and deletes all of it: a step each", async () => {
		const own = await three();
		const { session, book } = own;
		session.edit("pick");
		await draw(own, [[500, 150]], SHIFT);
		const was = linesOf(own);
		session.duplicateLines();
		expect(linesOf(own)).toHaveLength(5);
		expect(linesOf(own).slice(0, 3)).toEqual(was);
		expect(many(own)).toBe(2);
		expect(thingsOf(book.sketch)).toHaveLength(5);
		expect(new Set(thingsOf(book.sketch).map(({ name }) => name)).size).toBe(5);
		session.setPencil({ colour: "#ff0000" });
		session.edit("move");
		await draw(own, [[10, 790]]);
		expect(linesOf(own).map(({ colour }) => colour === "#ff0000")).toEqual([
			...[false, false, false],
			...[true, true],
		]);
		session.step("undo");
		session.step("undo");
		expect(linesOf(own)).toEqual(was);
	});

	it("moves a line by the line itself with Move in hand, and not by its handles alone", async () => {
		const own = await started();
		own.session.edit("move");
		await draw(own, from([330, 200], [330, 260]));
		const [a, b] = seenEnds(only(own));
		expect(Math.abs(a[1] - 260)).toBeLessThan(4);
		expect(Math.abs(b[1] - 260)).toBeLessThan(4);
	});

	it("takes up what is picked in DataModel", async () => {
		const own = await three();
		const { session, book } = own;
		const ids = thingsOf(book.sketch).map(({ id }) => id);
		session.edit("pick");
		session.pickThings(ids.slice(0, 2));
		expect(many(own)).toBe(2);
		session.deleteLine();
		expect(linesOf(own)).toHaveLength(1);
		session.step("undo");
		expect(linesOf(own)).toHaveLength(3);
		book.markThings(ids, { hidden: true }, "Hide 3 sketches");
		expect(linesOf(own).every(({ hidden }) => hidden)).toBe(true);
		session.step("undo");
		expect(linesOf(own).some(({ hidden }) => hidden)).toBe(false);
	});

	it("bows a line where it is pulled, and stays a line on the paper it is on", async () => {
		const own = await started("paper");
		own.session.edit("pick");
		const was = only(own);
		await draw(own, from([500, 200], [500, 300]));
		const now = only(own);
		expect(seenEnds(now)).toEqual(seenEnds(was));
		const deep = Array.from(now.points).filter((_, i) => i % POINT === 2);
		expect(Math.max(...deep.map(Math.abs))).toBe(0);
		expect(now.points.length).toBeGreaterThan(POINT * 4);
	});

	it("does nothing to a line that is only tapped, puts a point by two, and takes it by two more", async () => {
		const own = await started();
		const { session, book } = own;
		const was = only(own);
		session.take("edit");
		await tap(own, [500, 200]);
		expect(only(own)).toBe(was);
		clock.now += 900;
		await tap(own, [500, 200], [500, 200]);
		expect(session.getState().edit?.point).toBe(true);
		expect(only(own)).toBe(was);
		await draw(own, from([500, 200], [500, 260]));
		const bowed = only(own);
		clock.now += 900;
		await tap(own, [500, 260], [500, 260]);
		expect(session.getState().edit?.point).toBe(false);
		const flat = only(own);
		expect(flat).not.toBe(bowed);
		const heights = Array.from(flat.points).filter((_, i) => i % POINT === 1);
		expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.15);
		// An end stays, and that is said.
		await tap(own, [700, 200], [700, 200]);
		expect(session.getState().said).toContain("An end stays");
		expect(book.sketch).toBe(book.lastSketch);
	});

	it("is deleted whole while an end of it is what was held last", async () => {
		const own = await started();
		const { session } = own;
		session.edit("pick");
		await draw(own, from([700, 200], [760, 260]));
		expect(session.getState().edit?.point).toBe(false);
		session.deleteLine();
		expect(linesOf(own)).toHaveLength(0);
		expect(session.getState().said).toBe("Line taken away");
	});

	it("lets go of the line beside it, by Esc, and by another tool; and leaves a drag there to the view", async () => {
		const own = await started();
		const { session } = own;
		session.edit("pick");
		await tap(own, [300, 700]);
		expect(session.getState().edit?.line).toBe(false);
		await tap(own, [400, 201]);
		expect(session.getState().edit?.line).toBe(true);
		expect(session.letGo()).toBe(true);
		expect(session.getState().edit?.line).toBe(false);
		expect(session.letGo()).toBe(true);
		expect(session.getState().tool).toBe("pencil");
		expect(session.getState().edit).toBeNull();
		expect(linesOf(own)).toHaveLength(1);
	});

	it("moves all of it by its handles, scales it with its width, and gives it a colour, a size and an end", async () => {
		const own = await started();
		const { session } = own;
		const was = only(own);
		session.edit("move");
		// The middle of it, where the ball is.
		await draw(own, from([500, 200], [500, 320]));
		const [a, b] = seenEnds(only(own));
		const [c, d] = seenEnds(was);
		expect([a[0] - c[0], b[0] - d[0]].map((v) => Math.abs(v) < 3)).toEqual([true, true]);
		expect(a[1] - c[1]).toBeGreaterThan(110);
		expect(b[1] - d[1]).toBeCloseTo(a[1] - c[1], -1);
		session.edit("size");
		const { wide } = only(own);
		await draw(own, from([500, 320], [560, 320]));
		expect(only(own).wide).toBeGreaterThan(wide * 1.2);
		session.setPencil({ colour: "#b8493d" });
		session.setPencil({ colour: "#2f7d86" });
		session.settle();
		expect(only(own).colour).toBe("#2f7d86");
		session.setPencil({ size: 12 });
		session.settle();
		expect(session.getState().pencil.size).toBeCloseTo(12, 0);
		// What is drawn next is as it was before.
		session.step("undo");
		session.step("undo");
		expect(only(own).colour).toBe(was.colour);
		session.deleteLine();
		expect(linesOf(own)).toHaveLength(0);
		session.step("undo");
		expect(only(own).colour).toBe(was.colour);
		session.take("pencil");
		expect(session.getState().pencil.colour).not.toBe("#2f7d86");
	});

	it("puts an end on another line, and takes what was joined there along; or neither, where lines do not join", async () => {
		const own = await started("air");
		const { session } = own;
		session.drawOn("air");
		await draw(own, from([700, 200], [700, 420]));
		clock.now += 9000;
		const [long, down] = linesOf(own);
		const end = (line: SketchLine, last: boolean) => {
			const o = last ? line.points.length - POINT : 0;
			return [...line.points.slice(o, o + 3)];
		};
		const off = (p: number[], q: number[]) => Math.hypot(...p.map((v, i) => v - q[i]));
		expect(off(end(long, true), end(down, false))).toBeLessThan(0.02);
		session.edit("pick");
		await tap(own, [400, 200]);
		await draw(own, from([700, 200], [760, 150]));
		const [now, follows] = linesOf(own);
		expect(off(end(now, true), end(long, true))).toBeGreaterThan(0.5);
		expect(off(end(now, true), end(follows, false))).toBeLessThan(0.05);
		expect(off(end(follows, true), end(down, true))).toBeLessThan(0.01);
		session.step("undo");
		expect(linesOf(own)).toEqual([long, down]);
		session.join(false);
		await tap(own, [400, 200]);
		await draw(own, from([700, 200], [760, 150]));
		expect(linesOf(own)[1]).toBe(down);
	});

	it("says that a layer is locked, and is not in the way of another hand", async () => {
		const own = await started();
		const { session, book } = own;
		const line = only(own);
		const [page] = book.sketch.pages;
		session.edit("pick");
		const locked = { ...page, layers: page.layers.map((layer) => ({ ...layer, locked: true })) };
		session.letGo();
		book.joinedBy({ pages: [locked] });
		await tap(own, [400, 200]);
		expect(session.getState().said).toBe(`${page.layers[0].name} is locked.`);
		expect(session.getState().edit?.line).toBe(false);
		book.joinedBy({ pages: [page] });
		await tap(own, [400, 200]);
		expect(session.getState().edit?.line).toBe(true);
		const other = { ...line, colour: "#b8493d" };
		const layers = page.layers.map((layer) => ({ ...layer, lines: [other] }));
		book.joinedBy({ pages: [{ ...page, layers }] });
		expect(session.getState().pencil.colour).toBe("#b8493d");
		book.joinedBy({ pages: [{ ...page, layers: [{ ...page.layers[0], lines: [] }] }] });
		expect(session.getState().edit?.line).toBe(false);
	});

	it("puts all back as it was where the hand is taken away", async () => {
		const own = await started();
		const was = only(own);
		own.session.edit("pick");
		await draw(own, from([700, 200], [760, 260]), { lift: false });
		expect(only(own)).not.toBe(was);
		own.session.hands.cancel();
		expect(only(own)).toBe(was);
		expect(own.book.canUndo).toBe(true);
		own.session.step("undo");
		expect(linesOf(own)).toHaveLength(0);
	});
});
