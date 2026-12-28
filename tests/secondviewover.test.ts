/** What an editor tells its second views of what lies over a place: its sketch, and shapes not made yet (`second/`). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlowShape } from "../src/core/flow/recipe.js";
import {
	EMPTY_SKETCH,
	newLayer,
	pageId,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { ShapesSeen } from "../src/extensions/placeEditor/app/second/shapesSeen.js";
import {
	ShapesHearer,
	type ShapesOut,
	ShapesTeller,
} from "../src/extensions/placeEditor/app/second/shapesTold.js";
import { sketchHeard, sketchTold } from "../src/extensions/placeEditor/app/second/sketchTold.js";
import { paced } from "../src/extensions/placeEditor/app/second/tells.js";
import type { ViewRenderer } from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { seeded } from "./placeedits.js";

const put = <T>(list: readonly T[], at: number, one: T): T[] =>
	list.map((was, i) => (i === at ? one : was));

let drawn = 0;
const line = (): SketchLine => ({
	...{ kind: "pencil", colour: "#ffffff", wide: 0.1, strong: 1 },
	points: new Float64Array([++drawn, 0, 0, 1, 0]),
});

describe("a sketch told to a second view", () => {
	it("is the same there after any run of changes, each told as what changed", () => {
		const next = seeded(27);
		const pick = (n: number) => Math.floor(next() * n);
		let sketch: Sketch = EMPTY_SKETCH;
		let there: Sketch = EMPTY_SKETCH;
		const page = () => ({
			...{ id: pageId(), name: "Page", hidden: false, paper: null },
			layers: [newLayer(), newLayer([line()])],
		});
		for (let i = 0; i < 400; i++) {
			const was = sketch;
			const { pages } = sketch;
			const at = pick(Math.max(1, pages.length));
			const own = pages[at];
			const what = pick(8);
			if (!own || what === 0) sketch = { pages: [...pages, page()] };
			else if (what === 1 && pages.length > 2) sketch = { pages: pages.filter((p) => p !== own) };
			else if (what === 2) sketch = { pages: put(pages, at, { ...own, hidden: !own.hidden }) };
			else {
				const k = pick(own.layers.length);
				const layer = own.layers[k];
				const { lines } = layer;
				const now =
					what === 3
						? { ...layer, strong: next() }
						: what === 4
							? { ...layer, lines: lines.filter(() => next() > 0.3) }
							: what === 5 && lines.length > 0
								? { ...layer, lines: put(lines, pick(lines.length), line()) }
								: { ...layer, lines: [...lines, line()] };
				sketch = { pages: put(pages, at, { ...own, layers: put(own.layers, k, now) }) };
			}
			there = sketchHeard(there, structuredClone(sketchTold(was, sketch, false))) as Sketch;
			expect(there).toEqual(sketch);
		}
		// One that comes now is told all of it.
		expect(sketchHeard(EMPTY_SKETCH, structuredClone(sketchTold(null, sketch, true)))).toEqual(
			sketch,
		);
	});

	it("has the line under way with it, until that is one of its own", () => {
		const hand = {
			...{ runs: [new Float32Array([1, 2, 3])], paper: null, air: true, strong: 0.5 },
			line: { kind: "ink", colour: "#ff0000", strong: 1 } as const,
		};
		const told = structuredClone(sketchTold(EMPTY_SKETCH, EMPTY_SKETCH, false, { n: 1, hand }));
		expect(told.hand.hand).toEqual(hand);
		expect(sketchTold(EMPTY_SKETCH, EMPTY_SKETCH, false).hand.hand).toBeNull();
	});

	it("costs a line for a line, and is known for another's where it is", () => {
		const many = Array.from({ length: 5000 }, line);
		const layer = newLayer(many);
		const page = { id: pageId(), name: "", hidden: false, paper: null, layers: [layer] };
		const now = {
			pages: [{ ...page, layers: [{ ...layer, lines: [...many, line()] }] }],
		};
		const told = sketchTold({ pages: [page] }, now, false);
		expect(told.pages[0].layers?.[0].lines).toMatchObject([{ from: 5000, gone: 0 }]);
		expect(told.pages[0].layers?.[0].lines?.[0].put).toHaveLength(1);
		// One rubbed out in two near the start and one gone near the end: those three, and none between.
		const rubbed = [
			...many.slice(0, 10),
			line(),
			line(),
			...many.slice(11, 4000),
			...many.slice(4001),
		];
		const few = sketchTold(
			{ pages: [page] },
			{ pages: [{ ...page, layers: [{ ...layer, lines: rubbed }] }] },
			false,
		);
		expect(few.pages[0].layers?.[0].lines).toMatchObject([
			{ from: 10, gone: 1, put: [{}, {}] },
			{ from: 4000, gone: 1, put: [] },
		]);
		expect(sketchHeard(EMPTY_SKETCH, sketchTold(now, now, false))).toBeNull();
		expect(sketchHeard({ pages: [] }, sketchTold({ pages: [page] }, { pages: [] }, false))).toEqual(
			{
				pages: [],
			},
		);
	});
});

const block = (x: number): FlowShape =>
	({
		type: "blocks",
		v: 1,
		blocks: [{ p: [x, 1, 0], s: [1, 2, 3], c: "#ff0000" }],
	}) as unknown as FlowShape;

describe("shapes told to a second view", () => {
	it("sends each once, and nothing where nothing changed", () => {
		const [teller, hearer] = [new ShapesTeller(), new ShapesHearer()];
		const [a, b, c] = [block(1), block(2), block(3)];
		const out = (...shapes: FlowShape[]): ShapesOut => ({ shapes, taken: [], stamp: "1" });
		const tell = (now: ShapesOut) => {
			const told = teller.next(now);
			return told && { sent: told.fresh.length, there: hearer.hear(structuredClone(told), false) };
		};
		expect(tell(out())).toBeNull();
		expect(tell({ ...out(), stamp: "2" })).toBeNull();
		expect(tell(out(a, b))).toEqual({ sent: 2, there: [a, b] });
		expect(tell(out(a, b))).toBeNull();
		expect(tell(out(b, c))).toEqual({ sent: 1, there: [b, c] });
		// One undone, and made again: it is not there any more, and comes again.
		expect(tell(out(a, b, c))).toEqual({ sent: 1, there: [a, b, c] });
		const late = new ShapesHearer();
		const told = teller.next(out(a, b, c, block(4)));
		expect(told && late.hear(told, false)).toBeNull();
		expect(late.hear(teller.whole(), true)).toHaveLength(4);
		expect(tell({ ...out(), taken: [] })).toEqual({ sent: 0, there: [] });
	});
});

/** A place with nothing in it, but as many rows as are asked for. */
function place(count = 0): PlaceScene {
	const kinds = () => {
		const out = {} as PlaceScene["kinds"];
		for (const kind of SCENE_KINDS) out[kind] = { data: new Float32Array(0), count: 0 };
		return out;
	};
	const scene = { kinds: kinds(), translucent: kinds() } as unknown as PlaceScene;
	scene.kinds.block = { data: new Float32Array(count * SCENE_STRIDE), count };
	return scene;
}

describe("shapes seen in a second view", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it("lie over the place, follow it, and are gone with nothing left of them", () => {
		let scene = place(3);
		const without = place(1);
		let stamp = "1";
		const given: PlaceScene[] = [];
		const moves: number[] = [];
		const view = {
			setScene: (now: PlaceScene) => given.push(now),
			moveRows: (now: PlaceScene) => {
				moves.push(now.kinds.block.count);
				return now === given.at(-1);
			},
			castersMoved: vi.fn(),
		} as unknown as ViewRenderer;
		const seen = new ShapesSeen({
			view: () => view,
			scene: (taken) => (taken.length > 0 ? without : scene),
			stamp: () => stamp,
			redraw: () => undefined,
		});
		const used = () => {
			const { data } = (given.at(-1) as PlaceScene).kinds.block;
			let n = 0;
			for (let i = 0; i < data.length; i += SCENE_STRIDE) if (data[i] !== 0) n++;
			return n;
		};
		seen.show([block(1)], [], "1");
		expect([given.length, used()]).toEqual([1, 1]);
		// One more is written where the first is: the scene is not given again.
		const [a, b] = [block(1), block(2)];
		seen.show([a, b], [], "1");
		expect([given.length, moves.length, used()]).toEqual([1, 1, 2]);
		vi.runAllTimers();
		expect(view.castersMoved).toHaveBeenCalledTimes(1);
		// The Model it was taken up from goes from under it.
		seen.show([a, b], [2], "1");
		expect(given.at(-2)).toBe(without);
		expect(used()).toBe(2);
		// The place is another: the Model's number is of the one before.
		scene = place(5);
		stamp = "2";
		seen.placeDrawn();
		expect((given.at(-1) as PlaceScene).kinds.block.count).toBeGreaterThan(5);
		seen.show([], [], "2");
		expect(given.at(-1)).toBe(scene);
	});

	it("paces what a hand has under way, and never leaves the last of it out", () => {
		const run = vi.fn();
		const ask = paced(run, 60);
		for (let i = 0; i < 10; i++) ask();
		expect(run).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(60);
		expect(run).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(600);
		expect(run).toHaveBeenCalledTimes(2);
	});
});
