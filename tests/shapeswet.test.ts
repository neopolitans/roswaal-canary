/** Water drawn with a brush of its own, and set: `shapes/wet.ts` and `shapes/water.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import { OWN_WATER } from "../src/core/flow/brushes/waves.js";
import { type AnyBrush, readBrushes, writeBrushes } from "../src/core/flow/brushFile.js";
import { type FlowShape, readRecipe, type Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { type WaterKind, waterShape } from "../src/core/flow/waterBrush.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	type Dyed,
	firstCurve,
	withCurve,
} from "../src/extensions/placeEditor/app/shapes/settings.js";
import { PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import {
	WATER_LOOKS,
	waterSize,
	waterSized,
} from "../src/extensions/placeEditor/app/shapes/water.js";
import { WetStroke } from "../src/extensions/placeEditor/app/shapes/wet.js";
import { type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";
import { type Box, camera, clock, event, hostOf, round } from "./shapeshand.js";

const brush = (id: string) => {
	const found = OWN_WATER.brushes.find((one) => one.id === id);
	if (!found) throw new Error(`no ${id}`);
	return found;
};
const SEE = camera([0, 20, 40], [0, 0, 0]);
const at = (x: number, y: number, z: number) => SEE.page([x, y, z]);

/** `id` drawn through `points` of the page. */
function drawn(
	id: string,
	points: readonly (readonly [number, number])[],
	{ boxes = [] as Box[], more = {} as Partial<HandEvent>, still = false, width = 1 } = {},
): { line: WetStroke; shape: FlowShape | null } {
	const line = new WetStroke(
		hostOf(boxes, SEE, 0),
		{ brush: brush(id), width, thick: 1 },
		() => PEN,
		more.pointerType === "pen",
		() => clock.now,
	);
	for (const [x, y] of points) {
		clock.now += 12;
		line.hear(event(x, y, more));
		line.feed();
	}
	for (let i = 0; still && i < 120 && !line.clean; i++) {
		clock.now += 16;
		line.rested();
	}
	line.end();
	return { line, shape: line.clean ? line.clean.path(true) : line.path() };
}
const way = (from: Vec, to: Vec, n = 40): [number, number][] =>
	Array.from({ length: n }, (_, i) => {
		const k = i / (n - 1);
		return at(...(from.map((v, q) => v + (to[q] - v) * k) as Vec));
	});

beforeEach(() => {
	clock.now = 1000;
});

describe("water drawn", () => {
	it("is a wave along the stroke, all on the level it began on", () => {
		const { shape } = drawn("great-wave", way([-14, 0, 4], [14, 0, -4]));
		if (shape?.type !== "wave") throw new Error("no wave");
		expect(shape.brush).toBe("Great Wave");
		expect(shape.pts.length).toBeGreaterThan(2);
		for (const { p } of shape.pts) expect(p[1]).toBeCloseTo(0, 6);
		expect(shape.pts[0].p[0]).toBeCloseTo(-14, 0);
		expect(shape.pts[shape.pts.length - 1].p[0]).toBeCloseTo(14, 0);
		expect(shapePieces(shape).length).toBeGreaterThan(300);
	});

	it("is rings round a point that is pressed, round what is drawn round, and a boat's wake", () => {
		const type = (one: FlowShape | null) => {
			if (one?.type !== "ripples") throw new Error("no ripples");
			return [one.pts.length === 1, !!one.closed];
		};
		expect(type(drawn("rings-on-water", [at(0, 0, 0)]).shape)).toEqual([true, false]);
		expect(type(drawn("rings-on-water", round(500, 400, 150, 0.5)).shape)).toEqual([false, true]);
		expect(type(drawn("wake", way([-10, 0, 0], [10, 0, 5])).shape)).toEqual([false, false]);
	});

	it("held still is clean: rings round a true circle", () => {
		const { shape, line } = drawn("rings-on-water", round(500, 400, 150, 0.45), { still: true });
		expect(line.clean?.name).toBe("Circle");
		if (shape?.type !== "ripples") throw new Error("no ripples");
		expect(shape.closed).toBe(true);
		const wide = (q: 0 | 2) => {
			const all = shape.pts.map(({ p }) => p[q]);
			return Math.max(...all) - Math.min(...all);
		};
		expect(wide(0) / wide(2)).toBeCloseTo(1, 1);
	});

	it("falls from what it is pressed on, the way it is drawn, to what is under it", () => {
		const cliff: Box = { p: [0, 5, -10], s: [40, 10, 12] };
		const ledge: Box = { p: [0, 1, 0], s: [40, 2, 8] };
		const { shape } = drawn("falls", way([0, 10, -6], [0, 10, 2]), { boxes: [cliff, ledge] });
		if (shape?.type !== "fall") throw new Error("no fall");
		expect(shape.pts[0].p[1]).toBeCloseTo(10, 1);
		expect(shape.way[2]).toBeGreaterThan(0.9);
		// Down to the ledge, and not through it to the grid.
		expect(shape.s.drop).toBeGreaterThan(7);
		expect(shape.s.drop).toBeLessThan(8.6);
		// Pressed on a wall it comes out of it, whichever way the hand went.
		const wall = drawn("thin-stream", way([-3, 5, -4], [3, 5, -4]), { boxes: [cliff] }).shape;
		if (wall?.type !== "fall") throw new Error("no fall");
		expect(wall.way[2]).toBeCloseTo(1, 3);
		expect(wall.s.drop).toBeCloseTo(5, 0);
	});

	it("is wider for a pen pressed harder", () => {
		const wide = (pressure: number) => {
			const { shape } = drawn("falls", way([0, 0, 0], [0, 0, 4]), {
				more: { pointerType: "pen", pressure },
			});
			return shape?.type === "fall" ? shape.s.width : 0;
		};
		expect(wide(0.9)).toBeGreaterThan(wide(0.2) * 2);
	});

	const foamOf = (shape: FlowShape | null) => {
		if (shape?.type !== "foam") throw new Error("no foam");
		return shape;
	};
	it("is foam laid along the wall beside it, on the side the water is", () => {
		const wall: Box = { p: [0, 2, -6], s: [60, 6, 4] };
		for (const [from, to, side] of [
			[[-12, 0, -2], [12, 0, -1.5], "right"],
			[[12, 0, -1.5], [-12, 0, -2], "left"],
		] as const) {
			const edge = foamOf(drawn("foam-edge", way([...from], [...to]), { boxes: [wall] }).shape);
			for (const { p } of edge.pts) expect(Math.abs(p[2] + 4)).toBeLessThan(0.2);
			expect(edge.s.side).toBe(side);
			// All of it is out in the water.
			for (const q of shapePieces(edge)) expect(q.p[2]).toBeGreaterThan(-4.2);
		}
		// With nothing beside it, it stays where it was drawn.
		const free = foamOf(drawn("foam-edge", way([-12, 0, -2], [12, 0, -2])).shape);
		for (const { p } of free.pts) expect(p[2]).toBeCloseTo(-2, 1);
	});
	it("is rings round the post beside a tap, and foam in the corner it was pressed in", () => {
		const post: Box = { p: [3, 4, 0], s: [3, 10, 3] };
		const rings = foamOf(drawn("foam-rings", [at(0.5, 0, 1)], { boxes: [post] }).shape);
		expect(rings.pts[0].p[0]).toBeCloseTo(3, 1);
		expect(rings.pts[0].p[2]).toBeCloseTo(0, 1);
		expect(rings.s.size).toBeCloseTo(1.5, 1);
		const walls: Box[] = [
			{ p: [-8, 2, 0], s: [2, 6, 40] },
			{ p: [0, 2, -8], s: [40, 6, 2] },
		];
		const { pts } = foamOf(drawn("corner-foam", [at(-5, 0, -5)], { boxes: walls }).shape);
		expect(pts[0].p[0]).toBeCloseTo(-7, 1);
		expect(pts[0].p[2]).toBeCloseTo(-7, 1);
		expect(pts[1].p[0]).toBeGreaterThan(-4);
		expect(pts[1].p[2]).toBeGreaterThan(-4);
	});
	it("runs up the beach beside it, and over what it begins on", () => {
		const step: Box = { p: [0, 0, -12], s: [60, 3, 20] };
		const { shape } = drawn("beach-wash", way([-14, 0, -0.5], [14, 0, -0.5]), { boxes: [step] });
		if (shape?.type !== "sea") throw new Error("no wash");
		expect(shape.s.side).toBe("left");
		expect(shape.s.rise).toBeCloseTo(0, 2);
		// On the top of it, and not in it.
		for (const { p } of shape.pts) expect(p[1]).toBeCloseTo(1.5, 1);
		const all = shapePieces(shape);
		expect(Math.min(...all.map((q) => q.p[2]))).toBeLessThan(-8);
	});
	it("is a patch of sea as far as it is drawn out", () => {
		const { shape } = drawn("open-water", way([0, 0, 0], [9, 0, 0]));
		expect(shape).toMatchObject({ type: "swell", rx: expect.closeTo(9, 0) });
	});
});

describe("a brush of water", () => {
	it("goes into a file and comes back, each of Roswaal's own", () => {
		const read = readBrushes(writeBrushes(OWN_WATER));
		if (!read.set) throw new Error(read.problem);
		const { set, notes } = read;
		expect(notes).toEqual([]);
		expect(set.brushes).toEqual(OWN_WATER.brushes);
		for (const one of OWN_WATER.brushes) expect(waterShape(one), one.id).toBeDefined();
		const shown = ["rings-on-water", "wake"].map((id) => waterShape(brush(id)));
		expect(shown.map((f) => f?.type === "ripples" && f.pts.length)).toEqual([1, 4]);
	});

	it("is taken, sized, changed and kept as any other", () => {
		const hand = new BrushHand(null);
		hand.take("great-wave");
		expect([hand.style, hand.wide]).toEqual([null, 15]);
		hand.resize({ width: 2 });
		expect(hand.wide).toBe(30);
		hand.change((was) => ({ ...was, s: { ...was.s, claws: 3 } }) as AnyBrush);
		expect(hand.saveNew()).toBe("Great Wave 2");
		expect(hand.brush).toMatchObject({ kind: "wave", s: { claws: 3 } });
		expect(hand.wide).toBeCloseTo(30);
		expect(hand.find("waterfall").map(({ id }) => id)).toContain("falls");
	});

	it("has every number of its kind among its settings, each within what a recipe takes", () => {
		for (const { kind, s } of OWN_WATER.brushes) {
			const { groups, was, ranges, curves } = WATER_LOOKS[kind];
			const rows = [groups, was ?? {}].flatMap((all) => Object.values(all).flat());
			expect(new Set(rows.map(({ key }) => key))).toEqual(
				new Set([
					// Its own numbers for how finely it is cut are behind Detail.
					...Object.keys(ranges).filter(
						(key) =>
							key !== "thick" &&
							!((kind === "ripples" || kind === "swell") && key === "piece") &&
							!(kind === "fall" && key === "rows"),
					),
					"detail",
					...(kind === "wave" ? ["sets", "apart"] : []),
				]),
			);
			for (const { key, min, max } of rows) {
				if (!ranges[key]) continue;
				expect(min, key).toBeGreaterThanOrEqual(ranges[key][0]);
				expect(max, key).toBeLessThanOrEqual(ranges[key][1]);
			}
			const sample = waterShape({ ...brush(ofKind(kind)), s } as never) as Dyed;
			for (const key of Object.keys(curves)) {
				const next = withCurve(sample, key, firstCurve(sample, key));
				expect(readRecipe(next).problem, `${kind} ${key}`).toBeUndefined();
			}
		}
	});
	const ofKind = (kind: WaterKind) =>
		OWN_WATER.brushes.find((one) => one.kind === kind)?.id as string;

	it("is as much larger as it is made, in all that makes its size", () => {
		const { s } = brush("great-wave") as Extract<AnyBrush, { kind: "wave" }>;
		const large = waterSized("wave", s, 2, 3);
		expect(waterSize("wave", large)).toBe(waterSize("wave", s) * 2);
		expect([large.base, large.curl, large.thick]).toEqual([s.base * 2, s.curl, s.thick * 3]);
		expect(large.curves?.curl).toEqual(s.curves?.curl);
	});
});

describe("in a session", () => {
	const none = Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	const host = {
		scene: () => ({ kinds: none, translucent: none }) as PlaceScene,
		view: () => ({ setScene: () => true, moveRows: () => true }),
		canvas: () => null,
		shot: () => null,
		without: () => undefined,
		stamp: () => "a",
		shapeRows: () => [],
		outline: () => undefined,
		capture: () => undefined,
		letGo: () => undefined,
		look: () => SEE,
		ray: SEE.ray,
		ground: () => null,
		grid: () => 0,
		marked: () => false,
		pointing: () => undefined,
		redraw: () => undefined,
		settled: () => undefined,
		over: () => undefined,
	} as unknown as ShapesHost;

	it("is put where it is pressed, and is set, sized and given another brush once it is picked", () => {
		const sculpture = new Sculpture();
		const session = new ShapesSession(sculpture, host, new BrushHand(null));
		session.takeBrush("rings-on-water");
		const [x, y] = at(0, 0, 0);
		session.hands.down(event(x, y, { type: "pointerdown" }));
		session.frame();
		session.hands.up(event(x, y, { type: "pointerup" }));
		session.frame();
		expect(sculpture.shapes.map(({ type }) => type)).toEqual(["ripples"]);
		expect(sculpture.pick).toBe(-1);
		session.act((s) => s.choose(0));
		session.restyle((was) => ({ ...was, s: { ...was.s, rings: 9 } }) as Dyed);
		session.settle();
		expect(sculpture.shapes[0]).toMatchObject({ s: { rings: 9 } });
		session.setWide(4.4);
		session.sizeSet();
		expect(sculpture.shapes[0]).toMatchObject({ s: { gap: 4.4 } });
		// A tap on it with water in hand picks it, and one beside it puts more there.
		session.tool("draw");
		sculpture.choose(-1);
		const tap = (at_: [number, number]) => {
			session.hands.down(event(...at_, { type: "pointerdown" }));
			session.frame();
			session.hands.up(event(...at_, { type: "pointerup" }));
			session.frame();
		};
		const ring = shapePieces(sculpture.shapes[0]).find(({ s }) => s[0] > 0.3);
		if (!ring) throw new Error("no ring");
		tap(SEE.page(ring.p));
		expect([sculpture.shapes.length, sculpture.pick]).toEqual([1, 0]);
		tap(at(30, 0, 0));
		expect([sculpture.shapes.length, sculpture.pick]).toEqual([2, -1]);
		session.step("undo");
		session.act((s) => s.choose(0));
		// Asked for on its card: else it is the hand's.
		session.setOpen("brushes", true);
		session.takeBrush("wake");
		expect(sculpture.shapes[0]).toMatchObject({ brush: "Wake", s: { gap: 4.5 } });
		// Not one that makes something else: it is for the next stroke.
		session.takeBrush("silk");
		expect(sculpture.pick).toBe(-1);
		expect(sculpture.shapes[0]).toMatchObject({ brush: "Wake" });
		session.end();
	});

	it("keeps its brush and its colours while another is chosen to draw with", async () => {
		const sculpture = new Sculpture();
		const session = new ShapesSession(sculpture, host, new BrushHand(null));
		session.roomy = true;
		session.takeBrush("rings-on-water");
		const [x, y] = at(0, 0, 0);
		session.hands.down(event(x, y, { type: "pointerdown" }));
		session.frame();
		session.hands.up(event(x, y, { type: "pointerup" }));
		session.frame();
		session.tool("edit");
		const was = sculpture.shapes[0];
		expect(sculpture.picked).toBe(was);
		session.setOpen("brushes");
		expect(session.getState().ofPick).toBe(false);
		session.takeBrush("wake");
		expect(sculpture.shapes[0]).toBe(was);
		expect(session.getState()).toMatchObject({ tool: "draw", pick: -1, open: "brushes" });
		// The hand's colour is the next line's: that is drawn next.
		session.tool("edit");
		session.setOpen("colour");
		expect(session.getState()).toMatchObject({ tool: "draw", pick: -1, open: "colour" });
		// And what was open of it is not the picked one's in Edit.
		session.tool("edit");
		session.frame();
		await Promise.resolve();
		expect(session.getState()).toMatchObject({ pick: 0, open: null });
		session.setOpen("colour", true);
		expect(session.getState()).toMatchObject({ tool: "edit", open: "colour", ofPick: true });
		session.end();
	});

	it("puts the brushes away as a line is begun beside them, unless they are pinned", async () => {
		const session = new ShapesSession(new Sculpture(), host, new BrushHand(null));
		session.roomy = true;
		const draw = async () => {
			const [x, y] = at(0, 0, 0);
			session.hands.down(event(x, y, { type: "pointerdown" }));
			session.frame();
			await Promise.resolve();
			const { open } = session.getState();
			session.hands.up(event(x, y, { type: "pointerup" }));
			session.frame();
			return open;
		};
		session.setOpen("brushes");
		session.takeBrush("rings-on-water");
		expect(await draw()).toBeNull();
		// A brush is tried again and again while it is set.
		session.setOpen("studio");
		expect(await draw()).toBe("studio");
		session.pin(true);
		session.setOpen("brushes");
		expect(await draw()).toBe("brushes");
		session.pin(false);
		expect(await draw()).toBeNull();
		session.end();
	});
});
