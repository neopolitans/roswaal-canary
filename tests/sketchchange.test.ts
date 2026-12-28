/** What one hand did to a sketch, done to what another has made of it since (`core/sketches/change.ts`), and each hand's own steps back (`book.ts`). */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import {
	type ChangeSent,
	changeSent,
	lineMark,
	markSent,
	readChange,
	settled,
	sketchChange,
	tooMuch,
	withChange,
} from "../src/core/sketches/change.js";
import {
	keptLine,
	newLayer,
	pageId,
	type Sketch,
	type SketchLine,
	type SketchPage,
} from "../src/core/sketches/sketch.js";
import { writeSketch } from "../src/core/sketches/sketchFile.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { randomOf } from "./manylines.js";

let drawn = 0;
const line = (more: Partial<SketchLine> = {}): SketchLine => {
	const x = ++drawn * 1.37;
	const points = Array.from({ length: 9 }, (_, i) => [
		...[x + i * 0.313, Math.sin(i + x) * 2.7, x / 3, 0.5 + 0.3 * Math.sin(i), 0],
	]);
	return keptLine({
		...{ kind: "pencil", colour: "#23282f", wide: 0.1234, strong: 1 },
		points: new Float64Array(points.flat()),
		lies: { group: drawn, eye: [x, 5, 20] as Vec, out: [0, 0, 1] as Vec },
		note: true,
		...more,
	});
};
const page = (...lines: SketchLine[]): SketchPage => ({
	...{ id: pageId(), name: "In the place", hidden: false, paper: null },
	layers: [newLayer(lines)],
});
const sketch = (...pages: SketchPage[]): Sketch => ({ pages });
/** Over the wire and read there, as another device has it. */
const there = (sent: ChangeSent) => {
	const read = readChange(JSON.parse(JSON.stringify(sent)));
	if ("problem" in read) throw new Error(read.problem);
	return read.change;
};
const change = (was: Sketch, now: Sketch) =>
	there(changeSent(sketchChange(was, now, markSent) ?? []));
const onLayer = (
	was: Sketch,
	to: (lines: readonly SketchLine[]) => readonly SketchLine[],
	at = 0,
) => ({
	pages: was.pages.map((own, i) =>
		i > 0
			? own
			: { ...own, layers: own.layers.map((l, k) => (k === at ? { ...l, lines: to(l.lines) } : l)) },
	),
});
const marksOf = ({ pages }: Sketch) =>
	pages.map(({ layers }) => layers.map(({ lines }) => lines.map(lineMark)));

describe("a change", () => {
	it("makes the one into the other on another device, whatever was done", () => {
		const random = randomOf(11);
		const pick = (n: number) => Math.floor(random() * n);
		let here = sketch(page(line(), line()));
		let far = structuredClone(here);
		for (let i = 0; i < 300; i++) {
			const was = here;
			const at = pick(was.pages.length);
			const own = was.pages[at];
			const k = pick(own.layers.length);
			const layer = own.layers[k];
			const set = (to: SketchPage) => ({ pages: was.pages.map((one, n) => (n === at ? to : one)) });
			const put = (to: typeof layer) =>
				set({ ...own, layers: own.layers.map((one, n) => (n === k ? to : one)) });
			const what = pick(9);
			if (what === 0 && was.pages.length < 6)
				here = {
					pages: [
						...was.pages,
						{
							...page(line()),
							paper: { at: [i, 0, 0], right: [1, 0, 0], up: [0, 1, 0], size: [9, 6], solid: 1 },
						},
					],
				};
			else if (what === 1 && at > 0) here = { pages: was.pages.filter((one) => one !== own) };
			else if (what === 2) here = set({ ...own, layers: [...own.layers, newLayer([line()])] });
			else if (what === 3 && own.layers.length > 1)
				here = set({ ...own, layers: own.layers.filter((one) => one !== layer) });
			else if (what === 4) here = set({ ...own, layers: [...own.layers].reverse() });
			else if (what === 5) here = put({ ...layer, hidden: !layer.hidden, name: `L${i}` });
			else if (what === 6)
				here = put({ ...layer, lines: layer.lines.filter(() => random() > 0.4) });
			else if (what === 7 && layer.lines.length > 0) {
				const n = pick(layer.lines.length);
				here = put({
					...layer,
					lines: layer.lines.flatMap((one, m) => (m === n ? [line(), line()] : one)),
				});
			} else here = put({ ...layer, lines: [...layer.lines, line()] });
			far = withChange(far, change(was, here));
			expect(marksOf(far)).toEqual(marksOf(here));
			expect(far.pages.map(({ layers, ...head }) => head)).toEqual(
				here.pages.map(({ layers, ...head }) => head),
			);
		}
		expect(writeSketch(far)).toBe(writeSketch(here));
	});
	it("is the same line to the last digit once it is back, and is not another", () => {
		const was = sketch(page(line()));
		const own = line();
		const now = onLayer(was, (lines) => [...lines, own]);
		const far = withChange(structuredClone(was), change(was, now));
		const told = structuredClone(far);
		const known = new Map([[lineMark(own), own]]);
		// What comes back is what is here: nothing is drawn anew.
		expect(settled(now, told, (mark) => known.get(mark))).toEqual(now);
		const back = settled(now, told, (mark) => known.get(mark)).pages[0].layers[0].lines;
		expect(back[1]).toBe(own);
	});
	it("is done in a moment however much it names, and none names more than a sketch holds", () => {
		const was = sketch(page(...Array.from({ length: 6000 }, () => line())));
		const [own] = was.pages;
		const none = (i: number) => `${i.toString(36)}-zzz-zzz`;
		const op = (gone: string[], put: unknown[] = []) => ({
			...{ op: "lines", page: { ...own, layers: undefined } },
			...{ layer: { ...own.layers[0], lines: undefined }, gone, put },
		});
		const far = there([op(Array.from({ length: 20_000 }, (_, i) => none(i)))]);
		withChange(was, far);
		const from = performance.now();
		expect(withChange(was, far)).toBe(was);
		expect(performance.now() - from).toBeLessThan(250);
		const all = Array.from({ length: 15_000 }, (_, i) => none(i));
		expect(readChange([op(all), op(all), op(all)])).toEqual({
			problem: "it is of too many lines",
		});
	});
	it("comes to the same by the way for many as line by line", () => {
		const random = randomOf(7);
		const pool = Array.from({ length: 60 }, () => line());
		const some = (n: number) =>
			Array.from({ length: n }, () => pool[Math.floor(random() * pool.length)]);
		for (let i = 0; i < 300; i++) {
			// With lines in it twice, as a copy laid on its own place is.
			const was = sketch(page(...some(1 + Math.floor(random() * 40))));
			const [own] = was.pages;
			const { layers, ...head } = own;
			const { lines, ...layer } = layers[0];
			const gone = some(12).map(lineMark);
			const put = Array.from({ length: 5 }, () => ({
				after: random() < 0.2 ? null : lineMark(some(1)[0]),
				lines: some(3),
			}));
			const expected = [...lines];
			const last = (mark: string) => expected.map(lineMark).lastIndexOf(mark);
			for (const mark of gone) if (last(mark) >= 0) expected.splice(last(mark), 1);
			for (const { after, lines: fresh } of put) {
				const come = fresh.filter((one) => last(lineMark(one)) < 0);
				const at = after === null ? 0 : last(after) + 1 || expected.length;
				expected.splice(at, 0, ...come);
			}
			const now = withChange(was, [{ op: "lines", page: head, layer, gone, put }]);
			expect(now.pages[0].layers[0].lines).toEqual(expected);
		}
	});
	it("done twice is done once, and a line that is gone stays gone", () => {
		const was = sketch(page(line(), line()));
		const now = onLayer(was, (lines) => [lines[0], line()]);
		const once = withChange(was, change(was, now));
		expect(withChange(once, change(was, now))).toBe(once);
		const other = onLayer(was, ([a]) => [a]);
		expect(marksOf(withChange(other, change(was, now)))).toEqual(marksOf(now));
	});
	it("loses nothing where the other took the layer away, or began the page as well", () => {
		const was = sketch(page(line()));
		const now = onLayer(was, (lines) => [...lines, line()]);
		const [own] = was.pages;
		const without = { pages: [{ ...own, layers: [newLayer()] }] };
		expect(withChange(without, change(was, now)).pages[0].layers[1].lines).toHaveLength(1);
		const [a, b] = [sketch(page(line())), sketch(page(line()))];
		const both = withChange(a, change({ pages: [] }, b));
		expect(both.pages).toHaveLength(1);
		expect(both.pages[0].layers.map(({ lines }) => lines.length)).toEqual([1, 1]);
		// A layer that somebody drew on since is not taken away with it.
		const two = { pages: [{ ...own, layers: [...own.layers, newLayer([line()])] }] };
		const one = { pages: [{ ...own, layers: [own.layers[0]] }] };
		const drawnOn = onLayer(two, (lines) => [...lines, line()], 1);
		const left = withChange(drawnOn, change(two, one)).pages[0].layers;
		expect(left.map(({ lines }) => lines.length)).toEqual([1, 1]);
	});
	it("that is broken is refused, and does not throw", () => {
		const was = sketch(page(line()));
		const good = changeSent(
			sketchChange(
				was,
				onLayer(was, (all) => [...all, line()]),
			) ?? [],
		);
		const [op] = JSON.parse(JSON.stringify(good));
		const put = (text: unknown) => [{ ...op, put: [{ after: null, text }] }];
		const bad: unknown[] = [
			...[null, 7, "x", {}, [null], [{}], [{ op: "rm" }], [{ op: "pageGone", page: "1" }]],
			...[put("{"), put(7), put('"p1:zz"'), put("]}]}],["), put('{"kind":"pen","points":[]}')],
			[{ ...op, gone: ["<b>"] }],
			[{ ...op, gone: { length: 1e9 } }],
			[{ ...op, layer: { ...op.layer, strong: 9 } }],
			[{ ...op, layer: { ...op.layer, id: -1 } }],
			[{ ...op, page: null }],
			[{ op: "order", page: 1, layers: Array(999).fill(1) }],
			Array(9999).fill(op),
		];
		for (const one of bad)
			expect(readChange(one), JSON.stringify(one)?.slice(0, 80)).toHaveProperty("problem");
		expect(readChange(good)).toHaveProperty("change");
		const many = { pages: [page(...Array(20_001).fill(line()))] };
		expect(tooMuch(many)).toContain("20,000");
		expect(tooMuch(was)).toBeNull();
	});
});

describe("two hands in one sketch", () => {
	let book: SketchBook;
	const lines = () => book.sketch.pages[0].layers[0].lines;
	const draw = (one = line()) => {
		book.commit();
		book.sketch = onLayer(book.sketch, (all) => [...all, one]);
		book.commit();
		return one;
	};
	const other = (to: (all: readonly SketchLine[]) => readonly SketchLine[]) =>
		book.joinedBy(onLayer(book.lastSketch, to));
	beforeEach(async () => {
		book = new SketchBook({ read: async () => null, write: async () => "" });
		await vi.waitFor(() => expect(book.ready).toBe(true));
		book.startWith(sketch(page()));
	});
	it("each take back their own, however they went on", () => {
		const a = draw();
		const x = line();
		other((all) => [...all, x]);
		const b = draw();
		const y = line();
		other((all) => [...all, y]);
		expect(lines()).toEqual([a, x, b, y]);
		book.step("undo");
		expect(lines()).toEqual([a, x, y]);
		book.step("undo");
		expect(lines()).toEqual([x, y]);
		expect(book.canUndo).toBe(false);
		other((all) => all.filter((one) => one !== x));
		book.step("redo");
		book.step("redo");
		expect(new Set(lines())).toEqual(new Set([a, b, y]));
	});
	it("go on as one did before where the other did nothing", () => {
		const a = draw();
		const before = book.sketch;
		draw();
		book.step("undo");
		expect(book.sketch).toBe(before);
		expect(lines()).toEqual([a]);
	});
	it("do not take what is under way from each other", () => {
		const a = draw();
		// Rubbed, and the hand still down.
		book.sketch = onLayer(book.sketch, () => []);
		const x = line();
		other((all) => [...all, x]);
		expect(lines()).toEqual([x]);
		book.commit();
		book.step("undo");
		expect(new Set(lines())).toEqual(new Set([a, x]));
	});
	it("are any two hands", () => {
		for (let seed = 1; seed <= 40; seed++) {
			const random = randomOf(seed);
			book.startWith(sketch(page()));
			/** What stands of this hand's, what it undid, and the other's. */
			let [own, undone, theirs] = [[], [], []] as SketchLine[][];
			for (let i = 0; i < 60; i++) {
				const r = random();
				if (r < 0.3) {
					own.push(draw());
					undone = [];
				} else if (r < 0.55) {
					const one = line();
					theirs.push(one);
					other((all) => [...all, one]);
				} else if (r < 0.65 && theirs.length > 0) {
					const gone = theirs[Math.floor(random() * theirs.length)];
					theirs = theirs.filter((one) => one !== gone);
					other((all) => all.filter((one) => one !== gone));
				} else if (r < 0.85) {
					book.step("undo");
					undone.push(...own.splice(-1));
				} else {
					book.step("redo");
					own.push(...undone.splice(-1));
				}
				expect(new Set(lines()), `seed ${seed}, ${i}`).toEqual(new Set([...own, ...theirs]));
				expect(lines()).toHaveLength(own.length + theirs.length);
			}
		}
	});
});
