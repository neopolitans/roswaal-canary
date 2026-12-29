/** Drawing in a second view (`second/drawnHere.ts`), done by the editor (`drawnThere.ts`), over a link that may lose, repeat and break. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Actor, EditorSide, type Wire } from "../src/app/secondView/editorSide.js";
import { ViewSide } from "../src/app/secondView/viewSide.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { lineMark } from "../src/core/sketches/change.js";
import {
	EMPTY_SKETCH,
	keptLine,
	newLayer,
	pageId,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { DrawnHere, waitingKey } from "../src/extensions/placeEditor/app/second/drawnHere.js";
import {
	type Act,
	DrawnThere,
	readHand,
} from "../src/extensions/placeEditor/app/second/drawnThere.js";
import {
	type SketchTold,
	sketchHeard,
	sketchTold,
} from "../src/extensions/placeEditor/app/second/sketchTold.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { randomOf } from "./manylines.js";

let drawn = 0;
const line = (): SketchLine => {
	const x = ++drawn * 0.731;
	return keptLine({
		...{ kind: "pencil", colour: "#23282f", wide: 0.1, strong: 1, note: true },
		points: new Float64Array(
			Array.from({ length: 6 }, (_, i) => [x + i / 3, Math.sin(i * x), 0, 0.5, 0]).flat(),
		),
		lies: { group: drawn, eye: [0, 5, 20] as Vec, out: [0, 0, 1] as Vec },
	});
};
const add = (book: SketchBook, one = line()) => {
	book.commit();
	const [page] = book.sketch.pages;
	const [layer] = page.layers;
	const layers = [{ ...layer, lines: [...layer.lines, one] }];
	book.sketch = { pages: [{ ...page, layers }] };
	book.commit();
	return one;
};
const rub = (book: SketchBook, at: number) => {
	const [page] = book.sketch.pages;
	const [layer] = page.layers;
	const gone = layer.lines[at];
	const layers = [{ ...layer, lines: layer.lines.filter((one) => one !== gone) }];
	book.sketch = { pages: [{ ...page, layers }] };
	book.commit();
	return gone;
};
const marks = ({ sketch }: SketchBook) =>
	sketch.pages.flatMap(({ layers }) => layers.flatMap(({ lines }) => lines.map(lineMark))).sort();

const books: SketchBook[] = [];
const made = async () => {
	const book = new SketchBook({ read: async () => null, write: async () => "" });
	books.push(book);
	for (let i = 0; i < 10 && !book.ready; i++) await Promise.resolve();
	return book;
};
class Store {
	readonly all = new Map<string, string>();
	get length() {
		return this.all.size;
	}
	key = (i: number) => [...this.all.keys()][i] ?? null;
	getItem = (key: string) => this.all.get(key) ?? null;
	setItem = (key: string, value: string) => void this.all.set(key, value);
	removeItem = (key: string) => void this.all.delete(key);
}

/** A link between two, each message copied, as `fate` has it: how often it arrives. */
function link(fate: (way: "up" | "down", message: { t: string }) => number) {
	const wires = new Set<Wire & { way: "up" | "down" }>();
	const queue: (() => void)[] = [];
	const open = (way: "up" | "down") => (): Wire => {
		const wire = {
			way,
			onmessage: null as Wire["onmessage"],
			postMessage: (message: unknown) => {
				const times = fate(way, message as { t: string });
				for (let i = 0; i < times; i++) {
					const data = structuredClone(message);
					// As whoever carries it to another device says.
					if ((data as { t: string }).t === "here") (data as { draws: boolean }).draws = true;
					queue.push(() => {
						for (const one of wires) if (one !== wire) one.onmessage?.({ data } as MessageEvent);
					});
				}
			},
			close: () => void wires.delete(wire),
		};
		wires.add(wire);
		return wire;
	};
	const run = async (most = 1000) => {
		for (let i = 0; i < most && queue.length > 0; i++) queue.shift()?.();
		await Promise.resolve();
	};
	return { open, run, wires };
}

/** An editor with a sketch, and what it tells of it. */
async function editorOn(open: () => Wire, start: Sketch) {
	const book = await made();
	book.startWith(start);
	const side = new EditorSide(open);
	const seen: unknown[] = [];
	const there = new DrawnThere({
		sketchOut: () => ({ of: "city", book }),
		seeOther: (hand) => seen.push(hand),
	});
	let was = book.sketch;
	let acts = there.acts;
	side.offer("sketch", () => ({ ...sketchTold(null, was, false), of: "city", acts }));
	side.onAct(there.act as Actor);
	side.open("city");
	const tell = () => {
		if (was === book.sketch && acts === there.acts) return;
		const told: SketchTold = {
			...sketchTold(was, book.sketch, false),
			of: "city",
			acts: there.acts,
		};
		was = book.sketch;
		acts = there.acts;
		side.tell("sketch", told, true);
	};
	return { book, side, tell, there, seen };
}
async function viewOn(open: () => Wire, store: Store, as = "pad", busy = () => false) {
	const book = await made();
	const side = new ViewSide("city", open, () => Date.now(), as);
	const here = new DrawnHere(side, book, busy, store as never, () => Date.now());
	let sketch: Sketch = EMPTY_SKETCH;
	side.on<SketchTold>("sketch", (told, whole) => {
		const now = sketchHeard(whole ? EMPTY_SKETCH : sketch, told);
		if (!now) return side.again("sketch");
		sketch = now;
		here.told(now, told.of ?? "", told.acts?.[side.id] ?? 0);
	});
	const stop = here.start();
	side.start();
	return { book, side, here, stop: () => (stop(), side.rest()) };
}
const start = (): Sketch => ({
	pages: [
		{ ...{ id: pageId(), name: "", hidden: false, paper: null }, layers: [newLayer([line()])] },
	],
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a second view that draws", () => {
	it("has its line at once, the same one once the editor has it, and draws nothing anew for that", async () => {
		const wire = link(() => 1);
		const editor = await editorOn(wire.open("down"), start());
		const pad = await viewOn(wire.open("up"), new Store());
		for (let i = 0; i < 4; i++) await wire.run();
		const one = add(pad.book);
		const { sketch } = pad.book;
		const told = vi.fn();
		pad.book.subscribe(told);
		await wire.run();
		editor.tell();
		await wire.run();
		expect(marks(editor.book)).toEqual(marks(pad.book));
		expect(editor.book.sketch.pages[0].layers[0].lines).toHaveLength(2);
		expect(pad.book.sketch).toBe(sketch);
		expect(pad.book.sketch.pages[0].layers[0].lines[1]).toBe(one);
		expect(told).not.toHaveBeenCalled();
		expect(editor.book.canUndo).toBe(false);
	});

	it("and the editor lose nothing of each other, and each undoes its own, however bad the link is", async () => {
		for (let seed = 1; seed <= 25; seed++) {
			const random = randomOf(seed);
			let bad = true;
			let cut = false;
			const wire = link(() => (cut ? 0 : !bad ? 1 : random() < 0.25 ? 0 : random() < 0.2 ? 2 : 1));
			const first = start();
			const editor = await editorOn(wire.open("down"), first);
			const store = new Store();
			let pad = await viewOn(wire.open("up"), store);
			const settle = async (rounds: number) => {
				for (let i = 0; i < rounds; i++) {
					await vi.advanceTimersByTimeAsync(300);
					editor.tell();
					await wire.run();
				}
			};
			await settle(20);
			const own = { pad: [] as SketchLine[], pc: [] as SketchLine[] };
			const undone = { pad: [] as SketchLine[], pc: [] as SketchLine[] };
			for (let i = 0; i < 50; i++) {
				const who = random() < 0.5 ? "pad" : "pc";
				const book = who === "pad" ? pad.book : editor.book;
				const r = random();
				if (book.sketch.pages.length === 0) continue;
				if (r < 0.55) {
					own[who].push(add(book));
					undone[who] = [];
				} else if (r < 0.75) {
					if (own[who].length > 0) {
						book.step("undo");
						undone[who].push(...own[who].splice(-1));
					}
				} else if (r < 0.85) {
					if (undone[who].length > 0) {
						book.step("redo");
						own[who].push(...undone[who].splice(-1));
					}
				} else if (r < 0.92) cut = !cut;
				else if (r < 0.96 && who === "pad") {
					// Loaded again: what waited is there, and so are its steps back.
					pad.stop();
					for (const one of wire.wires) if (one.way === "up") wire.wires.delete(one);
					pad = await viewOn(wire.open("up"), store);
					undone.pad = [];
					cut = false;
					await settle(20);
				}
				if (random() < 0.6) await settle(1);
			}
			bad = false;
			cut = false;
			await settle(60);
			const all = [...first.pages[0].layers[0].lines, ...own.pad, ...own.pc].map(lineMark).sort();
			expect(marks(editor.book), `seed ${seed}`).toEqual(all);
			expect(marks(pad.book), `seed ${seed}`).toEqual(all);
			expect(pad.here.lateNow()).toBe(0);
			pad.stop();
			editor.side.close();
		}
	});

	it("rubs out what the other drew, and undoes that alone", async () => {
		const wire = link(() => 1);
		const editor = await editorOn(wire.open("down"), start());
		const pad = await viewOn(wire.open("up"), new Store());
		const go = async () => {
			for (let i = 0; i < 4; i++) {
				editor.tell();
				await wire.run();
			}
		};
		await go();
		add(editor.book);
		await go();
		const before = marks(editor.book);
		rub(pad.book, 1);
		await go();
		expect(marks(editor.book)).toHaveLength(1);
		add(editor.book);
		await go();
		pad.book.step("undo");
		await go();
		expect(marks(editor.book)).toHaveLength(3);
		expect(marks(editor.book)).toEqual(expect.arrayContaining(before));
		expect(marks(pad.book)).toEqual(marks(editor.book));
	});

	it("lays nothing under a line that is being drawn, and all of it once that is done", async () => {
		const wire = link(() => 1);
		const editor = await editorOn(wire.open("down"), start());
		let busy = false;
		const pad = await viewOn(wire.open("up"), new Store(), "pad", () => busy);
		for (let i = 0; i < 4; i++) await wire.run();
		busy = true;
		const was = pad.book.sketch;
		const theirs = add(editor.book);
		editor.tell();
		await wire.run();
		expect(pad.book.sketch).toBe(was);
		const own = add(pad.book);
		busy = false;
		await vi.advanceTimersByTimeAsync(20);
		expect(marks(pad.book)).toEqual(expect.arrayContaining([theirs, own].map(lineMark)));
	});

	it("keeps what waits in the browser, and what another tab that is gone left there", async () => {
		const store = new Store();
		const wire = link((way) => (way === "up" ? 0 : 1));
		const silent = await viewOn(wire.open("up"), store, "old");
		silent.here.told(start(), "city", 0);
		add(silent.book);
		silent.stop();
		expect(store.getItem(waitingKey("old"))).toContain("p1:");
		const open = link(() => 1);
		const editor = await editorOn(open.open("down"), start());
		await viewOn(open.open("up"), store, "new");
		for (let i = 0; i < 6; i++) {
			await vi.advanceTimersByTimeAsync(300);
			editor.tell();
			await open.run();
		}
		expect(marks(editor.book)).toHaveLength(2);
		expect(store.getItem(waitingKey("old"))).toBeNull();
	});
});

describe("the editor, asked for something else", () => {
	const asked = async () => {
		const book = await made();
		book.startWith(start());
		const seen: unknown[] = [];
		const there = new DrawnThere({
			sketchOut: () => ({ of: "city", book }),
			seeOther: (hand) => seen.push(hand),
		});
		return { book, there, seen, act: (act: unknown) => there.act({ id: "v" }, act) };
	};
	it("does nothing, says why, and does not throw", async () => {
		const { book, act } = await asked();
		const { sketch } = book;
		const change = { kind: "change", of: "city", seq: 1, oldest: 1, change: [] };
		for (const bad of [
			null,
			1,
			"x",
			[],
			{},
			{ kind: "rm" },
			{ ...change, of: "other" },
			{ ...change, seq: "1" },
			{ ...change, seq: 3 },
			{ ...change, change: "x" },
		])
			expect(act(bad), JSON.stringify(bad)).toMatchObject({ ok: false });
		expect(book.sketch).toBe(sketch);
		// Refused, it was counted: the next is done.
		expect(act({ ...change, seq: 2, oldest: 2 })).toEqual({ ok: true });
		expect(act({ ...change, seq: 2, oldest: 2 })).toEqual({ ok: true });
	});
	it("does no change of many steps over many lines, which would hold everything up", async () => {
		const { act, book } = await asked();
		const [first] = book.sketch.pages;
		const lines = Array.from({ length: 6000 }, line);
		book.startWith({ pages: [{ ...first, layers: [{ ...first.layers[0], lines }] }] });
		const [own] = book.sketch.pages;
		const step = { op: "lines", page: { ...own, layers: undefined }, put: [], gone: ["1-1-1"] };
		const steps = (n: number) =>
			Array.from({ length: n }, () => ({ ...step, layer: { ...own.layers[0], lines: undefined } }));
		const change = (seq: number, n: number) =>
			({ kind: "change", of: "city", seq, oldest: seq, change: steps(n) }) as Act;
		expect(act(change(1, 400))).toMatchObject({
			ok: false,
			why: expect.stringMatching(/too much/),
		});
		expect(act(change(2, 50))).toEqual({ ok: true });
	});
	it("shows a line under way, and lets go of it with the line itself, or with the view", async () => {
		const { act, seen, there } = await asked();
		const line = {
			runs: [new Float32Array(16)],
			line: { kind: "pencil", colour: "#ffffff", strong: 1, note: true },
			...{ paper: null, air: true, strong: 1 },
		} as const;
		const hand: Act = { kind: "hand", of: "city", hand: { n: 1, hand: line } };
		expect(act(hand)).toBeNull();
		expect(seen).toHaveLength(1);
		act({ kind: "change", of: "city", seq: 1, oldest: 1, change: [] });
		expect(seen[1]).toBeNull();
		act(hand);
		there.watched([]);
		expect(seen.at(-1)).toBeNull();
		for (const bad of [
			{ ...line, runs: [[1, 2]] },
			{ ...line, runs: [new Float32Array([Number.NaN])] },
			{ ...line, line: { kind: "x" } },
			{ ...line, paper: { at: [1] } },
			7,
		])
			expect(readHand(bad)).toBeNull();
	});
});
