/**
 * The steps of a place, of a sketch of it and of what is sculpted in it are
 * one line: held to a plain list of what was done, whatever is done, undone
 * and redone in whichever mode, and however long the place takes to answer.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	applied,
	EMPTY,
	historyOf,
	type PlaceStep,
	placeNext,
	recorded,
	setHistory,
	setPlaceStepper,
	setStepsBeside,
	setWorked,
	stepHere,
	stepPlace,
	stepsHere,
	taken,
} from "../src/app/placeHistory.js";
import { queueChange, queueStep } from "../src/app/placeQueue.js";
import { lineOf } from "../src/app/stepOrder.js";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { keptLine, lineCount } from "../src/core/sketches/sketch.js";
import { thingsOf } from "../src/core/sketches/things.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import {
	type SketchHost,
	SketchSession,
} from "../src/extensions/placeEditor/app/sketches/session.js";
import { randomOf } from "./manylines.js";

type Mode = "build" | "sculpt" | "sketch";
let now = 0;
beforeEach(() => {
	now = 0;
	vi.spyOn(performance, "now").mockImplementation(() => now);
});

const path = (x: number): PathShape => ({
	type: "path",
	pts: [0, 5, 10].map((y) => ({ p: [x, y, 0] as Vec })),
	face: [0, 0, 1],
	s: PATH_STYLE,
});
const change = (label: string): PlaceStep => ({
	kind: "property",
	index: 1,
	property: "Name",
	raw: { type: "String", value: label } as never,
	label,
});

let places = 0;
/** One place with its three histories, its own answered at once. */
function open() {
	const key = `one-line-${places++}`;
	const line = lineOf(key);
	setHistory(key, EMPTY);
	setPlaceStepper({
		project: () => key,
		step: (which) => {
			const next = taken(historyOf(key), which);
			if (next) setHistory(key, applied(next.rest, which, { ...next.step }, "s"));
		},
	});
	const book = new SketchBook({ read: async () => null, write: async () => "" }, undefined, line);
	const sculpture = new Sculpture(undefined, line);
	const place = { next: placeNext, step: stepPlace };
	const nothing = () => undefined;
	const rest = {
		place,
		...{ canvas: () => null, shot: () => null, scene: () => null, view: () => null },
		...{
			look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
		},
		...{ marked: () => false, stamp: () => "a", shapeRows: () => [], ray: () => [0, 0, -1] },
		...{ unmake: () => true, remake: () => true, snap: () => 0, blocks: () => [] },
		...{ redraw: nothing, redrawLine: nothing, show: nothing, without: nothing, outline: nothing },
		...{ pointing: nothing, settled: nothing, over: nothing, capture: nothing, letGo: nothing },
	};
	const session = (mode: Mode) =>
		mode === "sketch"
			? new SketchSession(book, rest as unknown as SketchHost)
			: mode === "sculpt"
				? new ShapesSession(sculpture, rest as unknown as ShapesHost, new BrushHand(null))
				: null;
	let n = 0;
	const work = {
		sketch: () => {
			const points = new Float64Array([++n, 0, 0, 0.5, 0, n, 1, 0, 0.5, 0]);
			const one = { kind: "pencil", colour: "#000000", wide: 0.1, strong: 1, points } as const;
			const page = book.sketch.pages[0];
			book.commit();
			book.sketch = {
				pages: [
					{
						...{ id: 1, name: "In the place", hidden: false, paper: null },
						layers: [
							{
								...{ id: 2, name: "Lines", strong: 1, hidden: false, locked: false },
								lines: [...(page?.layers[0].lines ?? []), keptLine(one)],
							},
						],
					},
				],
			};
			book.commit();
		},
		sculpt: () => {
			sculpture.add(path(++n));
			sculpture.commit();
		},
		build: () => setWorked(key, recorded(historyOf(key), change(`change ${++n}`), "s")),
	};
	/** How much there is of each: what is done of it, one after another. */
	const there = () => ({
		sketch: lineCount(book.sketch),
		sculpt: sculpture.shapes.length,
		build: historyOf(key).undo.length,
	});
	return { key, book, session, work, there };
}

describe("one line of steps", () => {
	it("redoes nothing once something new is done, in whichever mode it is", () => {
		for (const undone of ["build", "sculpt", "sketch"] as const)
			for (const fresh of ["build", "sculpt", "sketch"] as const) {
				const on = open();
				on.work[undone]();
				const own = on.session(undone);
				if (own) own.step("undo");
				else stepPlace("undo");
				// Of before this visit: asked for again.
				now += 1000;
				if (on.there()[undone] > 0) own?.step("undo");
				expect(on.there()[undone]).toBe(0);
				on.work[fresh]();
				const after = on.there();
				for (const mode of ["build", "sculpt", "sketch"] as const) {
					const session = on.session(mode);
					if (session) session.step("redo");
					else stepPlace("redo");
					expect(on.there(), `${undone} undone, ${fresh} new, redo in ${mode}`).toEqual(after);
				}
			}
	});

	it("is what a plain list is, whatever is done", () => {
		for (let seed = 1; seed <= 60; seed++) {
			const random = randomOf(seed);
			const on = open();
			let mode: Mode = "build";
			let session = on.session(mode);
			/** What stands, and what was undone, the last of each at its end. */
			let done: Mode[] = [];
			let undone: Mode[] = [];
			const log: string[] = [];
			for (let i = 0; i < 80; i++) {
				now += 6000;
				const r = random();
				if (r < 0.2) {
					mode = (["build", "sculpt", "sketch"] as const)[Math.floor(random() * 3)];
					session = on.session(mode);
				} else if (r < 0.55) {
					// A panel may change the place with any of them out.
					const what = random() < 0.2 ? "build" : mode;
					on.work[what]();
					done.push(what);
					undone = [];
					log.push(`${what}!`);
				} else {
					const which = r < 0.8 ? "undo" : "redo";
					const [from, to] = which === "undo" ? [done, undone] : [undone, done];
					// The mode's own, and the place's.
					const at = Math.max(from.lastIndexOf(mode), from.lastIndexOf("build"));
					if (session) session.step(which);
					else stepPlace(which);
					// Asked whether to go on to what was before this visit: again, after a moment.
					now += 1000;
					if (session?.getState().said?.startsWith("That's all here")) session.step(which);
					if (at >= 0) to.push(...from.splice(at, 1));
					log.push(`${which} in ${mode}`);
				}
				const count = (what: Mode) => done.filter((one) => one === what).length;
				expect(on.there(), `seed ${seed}: ${log.join(", ")}`).toEqual({
					sketch: count("sketch"),
					sculpt: count("sculpt"),
					build: count("build"),
				});
			}
		}
	});
});

describe("a place that takes its time to answer", () => {
	/** Requests that are answered when they are told to be. */
	function slow(key: string) {
		const waiting: (() => void)[] = [];
		let version = 0;
		const later = <T>(answer: () => T) =>
			new Promise<T>((done) => waiting.push(() => done(answer())));
		const answer = async () => {
			waiting.shift()?.();
			for (let i = 0; i < 20; i++) await Promise.resolve();
		};
		const step = (which: "undo" | "redo") =>
			queueStep(key, which, {
				send: (_stamp: string, one: PlaceStep) =>
					later(() => ({ stamp: `s${++version}`, inverse: { ...one }, after: () => undefined })),
				done: () => undefined,
				failed: () => undefined,
				dropped: () => undefined,
			} as never);
		return { answer, step, later, next: () => `s${++version}` };
	}

	it("brings nothing back that was undone before a stroke, though it is answered after it", async () => {
		const on = open();
		setHistory(on.key, recorded(EMPTY, change("Drag Deck"), "s0"));
		const place = slow(on.key);
		place.step("undo");
		on.work.sculpt();
		await place.answer();
		expect(historyOf(on.key)).toMatchObject({ undo: [], redo: [] });
	});

	it("still does the redo that was asked for before the stroke", async () => {
		const on = open();
		setHistory(on.key, recorded(EMPTY, change("Drag Deck"), "s0"));
		const place = slow(on.key);
		place.step("undo");
		await place.answer();
		expect(historyOf(on.key).redo).toHaveLength(1);
		place.step("redo");
		on.work.sketch();
		await place.answer();
		expect(historyOf(on.key).undo.map(({ label }) => label)).toEqual(["Drag Deck"]);
		expect(historyOf(on.key).redo).toEqual([]);
	});

	it("leaves to redo what was undone since the change was asked for", async () => {
		const on = open();
		on.work.sketch();
		const place = slow(on.key);
		const sent = queueChange(on.key, {
			at: "s0",
			send: () => place.later(() => ({ stamp: place.next(), step: change("Drag Deck") })),
		} as never);
		const sketch = on.session("sketch");
		sketch?.step("undo");
		now += 1000;
		if (on.there().sketch > 0) sketch?.step("undo");
		expect(on.there().sketch).toBe(0);
		await place.answer();
		await sent;
		sketch?.step("redo");
		expect(on.there().sketch).toBe(1);
	});
});

describe("what is done from DataModel to a sketch", () => {
	/** Two notes, a place with nothing done to it, and Build's Undo. */
	const beside = async () => {
		const at = open();
		const { book } = at;
		await vi.waitFor(() => expect(book.ready).toBe(true));
		at.work.sketch();
		at.work.sketch();
		setStepsBeside({
			next: (which) => book.nextThere(which),
			step: (which) => book.stepThere(which),
		});
		const lines = () => book.sketch.pages[0].layers[0].lines;
		return { ...at, lines, ids: () => thingsOf(book.sketch).map(({ id }) => id) };
	};
	it("is Undo's in Build, with the place's own, whichever was last; and what was drawn is not", async () => {
		const { book, key, lines, ids } = await beside();
		expect(stepsHere()).toBe("0|0");
		// Both lines lie on nothing, and are one thing by that.
		const [id] = ids();
		book.markThing(id, { name: "Gate" }, "Rename Drawing 1");
		setWorked(key, recorded(historyOf(key), change("Part.Name"), "s"));
		book.removeThing(id, "Delete Gate");
		expect([stepsHere(), lines().length]).toEqual(["2|0", 0]);
		stepHere("undo");
		expect([stepsHere(), lines().map(({ name }) => name)]).toEqual(["2|1", ["Gate", "Gate"]]);
		stepHere("undo");
		expect([stepsHere(), lines()[0].name]).toEqual(["1|2", "Gate"]);
		stepHere("undo");
		expect([stepsHere(), lines()[0].name]).toEqual(["0|2", undefined]);
		// The strokes under it stay: they are Sketch's to undo.
		stepHere("undo");
		expect(lines()).toHaveLength(2);
		stepHere("redo");
		stepHere("redo");
		stepHere("redo");
		expect([stepsHere(), lines().length]).toEqual(["2|0", 0]);
	});
	it("leaves nothing to redo once something new is done", async () => {
		const { book, key, ids } = await beside();
		book.markThing(ids()[0], { hidden: true }, "Hide Drawing 1");
		stepHere("undo");
		expect(stepsHere()).toBe("0|1");
		setWorked(key, recorded(historyOf(key), change("Part.Name"), "s"));
		expect(stepsHere()).toBe("1|0");
	});
});
