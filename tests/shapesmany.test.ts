/** Much of it: what is drawn is never lost to how much there is, whatever a device or one shape bears. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/app/api.js";
import { type ShapesMake, sendShapes, shapesParts } from "../src/app/placeShapes.js";
import { countPieces, SHAPE_MOST, withinMost } from "../src/core/flow/most.js";
import {
	type FlowShape,
	PATH_STYLE,
	type PathShape,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	type ShapesMade,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	someBreaker,
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWake,
	someWave,
	tidy,
	zigzag,
} from "./flowshapes.js";
import { opened, rowOf, whole } from "./shapeplaces.js";
import { camera, clock, event, hostOf } from "./shapeshand.js";

const larger = (f: PathShape, by: number): PathShape =>
	tidy({ ...f, pts: f.pts.map((q) => ({ ...q, p: q.p.map((v) => v * by) as Vec })) });

describe("a shape that would be more than one is made of", () => {
	const dense = { piece: 0.05, overlap: 0.9, w0: 0.1, w1: 0.1, w2: 0.1 };
	const wake = someWake();
	const all: [string, FlowShape][] = [
		["strands", larger(somePath(1, { ...dense, locks: 16, strands: 6, wind: 20 }), 40)],
		["beads", larger(somePath(2, { ...dense, shape: "bead", locks: 9 }), 90)],
		["plates", larger(zigzag(3, { ...dense, locks: 16 }), 30)],
		["a loop", larger(someLoop(4, { ...dense, locks: 12, wavy: true }), 30)],
		["rings", someRings(5, { sides: 64, rows: 128, turn: 900 })],
		["a wave", someWave(6, { piece: 0.2, rows: 24, claws: 80, drops: 100, lines: 6 })],
		["a wave as they are made now", someBreaker(6, { detail: 1, claws: 80, drops: 100, high: 30 })],
		["a fall", someFall(7, { strands: 24, rows: 60, splash: 80, ripples: 8 })],
		["ripples", tidy({ ...wake, s: { ...wake.s, piece: 0.2, rings: 24, gap: 20 } })],
		["a swell", someSwell(8, { piece: 0.2 })],
	];
	it.each(all)("is as much of it as that is, and that is made and read back: %s", (_, f) => {
		expect(countPieces(f)).toBeGreaterThan(1000);
		const less = withinMost(f);
		const n = countPieces(less);
		expect(n).toBeLessThanOrEqual(SHAPE_MOST);
		// It is not thrown away for being a little too much.
		if (less !== f) expect(n).toBeGreaterThan(SHAPE_MOST / 10);
		expect(readRecipe(less).shape).toEqual(less);
		expect(withinMost(less)).toBe(less);
		const model = flowModel(less, "Much 1");
		expect(model.children).toHaveLength(n);
		expect(readFlow(model)).toMatchObject({ same: true, remakes: true });
	});
	it("is itself where it is not too much", () => {
		const f = somePath(1);
		expect(withinMost(f)).toBe(f);
	});
});

const line = (x: number, long = 10): PathShape =>
	tidy({
		type: "path",
		pts: [0, 0.5, 1].map((t) => ({ p: [x, 0, t * long] as Vec })),
		face: [0, 1, 0],
		s: { ...PATH_STYLE, piece: 0.1, overlap: 0, locks: 8 },
	});

const see = camera([0, 60, 0.1], [0, 0, 0]);
/** A session over `floor`, and what it has made. */
function sessionOf() {
	const made: ShapesMade[] = [];
	const hand = hostOf([{ p: [0, -1, 0], s: [400, 2, 400] }], see);
	const brushes = new BrushHand(null);
	const host = {
		...hand,
		grid: () => 0,
		scene: () => null,
		view: () => null,
		canvas: () => null,
		shot: () => null,
		shapeRows: () => [],
		without: () => undefined,
		stamp: () => "a",
		marked: () => false,
		pointing: () => undefined,
		outline: () => undefined,
		settled: () => undefined,
		capture: () => undefined,
		letGo: () => undefined,
		onStick: () => false,
		gizmoSize: () => 1,
		snap: () => ({ move: 0, rotate: 0 }),
		// Its floor is the grid: no part is under it.
		ground: () => null,
		over: () => session.end(),
		make: async (one: ShapesMade) => {
			made.push(one);
			session.placeDrawn();
			return true;
		},
	} as unknown as ShapesHost;
	const sculpture = new Sculpture();
	const session = new ShapesSession(sculpture, host, brushes);
	return { session, sculpture, brushes, made };
}

describe("a great many shapes", () => {
	it("are all made at once, and Done is there however many they are", async () => {
		const { session, sculpture, made } = sessionOf();
		const all = Array.from({ length: 30 }, (_, i) => line(i, 100));
		for (const f of all) session.act((s) => s.add(f));
		// Without a view nothing is laid out: what is sent is counted then.
		await session.make();
		expect(made).toHaveLength(1);
		expect(made[0].shapes).toHaveLength(30);
		expect(made[0].counts).toEqual(all.map(countPieces));
		expect(made[0].counts.reduce((a, b) => a + b)).toBeGreaterThan(SHAPE_MOST);
		expect(sculpture.shapes).toHaveLength(0);
	});
});

describe("a line as it is drawn", () => {
	it("goes no further than one shape does, keeps what was drawn, and says so", async () => {
		const { session, sculpture, brushes } = sessionOf();
		brushes.take("silk");
		// A string of small beads side by side: as many as there is line for.
		const fine = { shape: "bead", locks: 12, w0: 0.1, w1: 0.1, w2: 0.1 } as const;
		brushes.change((one) => ({ ...one, s: { ...one.s, ...fine } }) as typeof one);
		vi.spyOn(performance, "now").mockImplementation(() => clock.now);
		const { hands } = session;
		const at = (i: number): [number, number] => [150 + i * 3, 380 + Math.sin(i / 9) * 60];
		const down = { type: "pointerdown", pointerType: "pen" } as const;
		hands.down(event(...at(0), down));
		let said = 0;
		for (let i = 1; i < 230; i++) {
			clock.now += 12;
			hands.move(event(...at(i), { pointerType: "pen" }));
			session.frame();
			await Promise.resolve();
			if (!said && session.getState().said?.includes("long")) said = i;
		}
		hands.up(event(...at(229), { type: "pointerup", pointerType: "pen", buttons: 0 }));
		expect(said).toBeGreaterThan(10);
		const [f] = sculpture.shapes as PathShape[];
		expect(sculpture.shapes).toHaveLength(1);
		// None of its strands went for it, and it ends about where it was said.
		expect(withinMost(f).type === "path" && withinMost(f)).toMatchObject({ s: { locks: 12 } });
		const end = see.page(f.pts[f.pts.length - 1].p);
		const [x] = at(said);
		expect(end[0]).toBeGreaterThan(x - 60);
		expect(end[0]).toBeLessThan(x + 12);
	});
});

describe("what is more than is sent at once", () => {
	const made: ShapesMake = {
		shapes: Array.from({ length: 7 }, (_, i) => line(i * 3)),
		counts: Array(7).fill(100),
	};
	it("goes in several, what takes the place of others in the first", () => {
		const lengths = (one: ShapesMake) => shapesParts(one, 300).map((part) => part.shapes.length);
		expect(lengths(made)).toEqual([3, 3, 1]);
		expect(lengths({ ...made, replaces: [5, 9, 12, 13, 14] })).toEqual([5, 2]);
		const parts = shapesParts({ ...made, replaces: [5, 9] }, 300);
		expect(parts.map(({ replaces }) => replaces)).toEqual([[5, 9], undefined, undefined]);
		expect(shapesParts({ shapes: [], counts: [], replaces: [4] })).toHaveLength(1);
	});

	afterEach(() => vi.restoreAllMocks());
	/** So many lines that they go in three. */
	const many = Array.from({ length: 45 }, (_, i) => line(i, 220));
	const counts = many.map(countPieces);
	it("is one step to undo, or none of it is there", { timeout: 60_000 }, async () => {
		expect(counts.reduce((a, b) => a + b)).toBeGreaterThan(80_000);
		const on = await opened(blankPlaceBytes());
		try {
			// A place has a column more for what its first part has: which instances there are is what is asked.
			const there = async () => whole(await on.saved()).map((one) => [one.is, one.in]);
			const before = await there();
			const now = await on.tree();
			const sent = vi.spyOn(api, "placeChange");
			sent.mockImplementation((stamp, change) => on.send(stamp, change) as never);
			const heard = () => undefined;
			const { answer, step, picked } = await sendShapes({ shapes: many, counts }, now, heard);
			expect(sent).toHaveBeenCalledTimes(3);
			// In the order they were drawn, though each part's went in among the others.
			const named = picked.map((row) => answer.outline.nodes[row][1]);
			expect(named).toEqual(many.map((_, i) => `Path ${i + 1}`));
			for (const row of picked)
				expect(answer.outline.classes[answer.outline.nodes[row][0]]).toBe("Model");
			expect(new Set(picked).size).toBe(45);
			if (step?.kind !== "instances") throw new Error("no step");
			let { stamp } = answer;
			for (const one of [...step.steps].reverse()) ({ stamp } = await on.send(stamp, one.change));
			expect(await there()).toEqual(before);

			// The third is refused: the two before it are taken out again.
			const again = await on.tree();
			const wrong = [...counts.slice(0, -1), 1];
			await expect(sendShapes({ shapes: many, counts: wrong }, again, heard)).rejects.toThrow(
				/differently/,
			);
			expect(await there()).toEqual(before);
			expect(rowOf((await on.tree()).outline, "Workspace")).toBeGreaterThanOrEqual(0);
		} finally {
			await on.done();
		}
	});
});
