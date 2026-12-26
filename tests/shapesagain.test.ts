/** Shapes made before, taken up again from their Models: `shapes/session.ts`, with a view and a place that are not there. */

import { beforeEach, describe, expect, it } from "vitest";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	type Lot,
	readLots,
	Sculpture,
} from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapeBack,
	type ShapesHost,
	type ShapesMade,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

const line = (x: number, more: Partial<PathShape> = {}): PathShape => ({
	type: "path",
	pts: [0, 5, 10].map((y) => ({ p: [x, y, 0] as Vec })),
	face: [0, 0, 1],
	s: PATH_STYLE,
	...more,
});
const NONE = Object.fromEntries(
	SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
) as PlaceScene["kinds"];
const EMPTY = { kinds: NONE, translucent: NONE } as PlaceScene;

/** The place: its version, and what each Model in it was made from, by row. */
let stamp = "";
let models: Map<number, { name: string; back: ShapeBack }>;
let without: readonly number[] = [];
let made: ShapesMade[] = [];
let over = 0;
let session: ShapesSession;
let sculpture: Sculpture;

const made1 = (x: number, more = {}): ShapeBack => ({
	shape: line(x),
	same: true,
	changes: [],
	collide: true,
	...more,
});
const host = {
	scene: () => EMPTY,
	without: (rows: readonly number[]) => {
		without = rows;
	},
	stamp: () => stamp,
	shapeRows: () => [...models.keys()],
	nameOf: (row: number) => models.get(row)?.name ?? "",
	read: async (rows: readonly number[]) => rows.map((row) => models.get(row)?.back ?? null),
	outline: () => undefined,
	view: () => ({ setScene: () => true, moveRows: () => true }),
	canvas: () => null,
	shot: () => null,
	look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
	marked: () => true,
	pointing: () => undefined,
	redraw: () => undefined,
	settled: () => undefined,
	over: () => over++,
	make: async (asked: ShapesMade) => {
		made.push(asked);
		return false;
	},
} as unknown as ShapesHost;

/** Whatever was asked of the place has answered, and a frame was drawn. */
const settled = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
	session.frame();
};

beforeEach(() => {
	stamp = "a";
	models = new Map([
		[4, { name: "Path", back: made1(0) }],
		[90, { name: "Skirt", back: made1(20) }],
	]);
	without = [];
	made = [];
	over = 0;
	sculpture = new Sculpture();
	session = new ShapesSession(sculpture, host, new BrushHand(null));
});

describe("a shape taken up again", () => {
	it("is a step, and its Model is not drawn meanwhile", async () => {
		await session.takeUp([4]);
		await settled();
		expect(sculpture.shapes).toHaveLength(1);
		expect(without).toEqual([4]);
		// Not twice.
		await session.takeUp([4]);
		expect(sculpture.shapes).toHaveLength(1);
		session.step("undo");
		await settled();
		expect(sculpture.shapes).toHaveLength(0);
		expect(without).toEqual([]);
		session.step("redo");
		await settled();
		expect(without).toEqual([4]);
	});

	it("takes its own Model's place, before what is new", async () => {
		session.act((s) => s.add(line(50)));
		await session.takeUp([4, 90]);
		session.replace(line(21));
		await session.make();
		expect(made).toHaveLength(1);
		// The one nothing was done to is let be.
		expect(made[0].replaces).toEqual([90]);
		expect(made[0].shapes.map((f) => f.type === "path" && f.pts[0].p[0])).toEqual([21, 50]);
		expect(made[0].counts).toHaveLength(2);
	});

	it("goes from the place where it was deleted here, and the shapes left take their own", async () => {
		await session.takeUp([4, 90]);
		session.act((s) => s.choose(0));
		session.remove();
		session.act((s) => s.choose(0));
		session.replace(line(22));
		await session.make();
		expect(made[0].replaces).toEqual([90, 4]);
		expect(made[0].shapes).toHaveLength(1);
		session.remove();
		await session.make();
		expect(made[1]).toMatchObject({ shapes: [], replaces: [4, 90] });
	});

	it("stays as it is where nothing was done to it", async () => {
		await session.takeUp([4]);
		await session.make();
		expect(made).toEqual([]);
		expect(over).toBe(1);
		expect(sculpture.shapes).toHaveLength(0);
	});

	it("asks first where its parts were changed by hand", async () => {
		models.set(4, {
			name: "Path",
			back: made1(0, { same: false, changes: ["2 parts were moved"] }),
		});
		await session.takeUp([4]);
		expect(session.getState().asking).toMatchObject({ row: 4, changes: ["2 parts were moved"] });
		expect(sculpture.shapes).toHaveLength(0);
		session.answer(null);
		expect(sculpture.shapes).toHaveLength(0);
		await session.takeUp([4]);
		session.answer("beside");
		expect([sculpture.shapes.length, sculpture.opened.length]).toEqual([1, 0]);
		await session.takeUp([4]);
		session.answer("again");
		expect([sculpture.shapes.length, sculpture.opened.length]).toEqual([2, 1]);
	});

	it("says why where its shape cannot be read", async () => {
		models.set(4, { name: "Path", back: { problem: "It is from a later Roswaal" } });
		await session.takeUp([4]);
		expect(session.getState().said).toBe("Path: It is from a later Roswaal");
	});

	it("is found again as the place is another version, and after the page was closed", async () => {
		await session.takeUp([90]);
		session.replace(line(23));
		stamp = "b";
		models = new Map([
			[7, { name: "Path", back: made1(0) }],
			[95, { name: "Skirt", back: made1(20) }],
		]);
		session.placeDrawn();
		await settled();
		expect(without).toEqual([95]);

		const kept = sculpture.written();
		sculpture = new Sculpture();
		sculpture.join([readLots(kept).lot as Lot]);
		session = new ShapesSession(sculpture, host, new BrushHand(null));
		await settled();
		expect(without).toEqual([95]);
		await session.make();
		expect(made[0].replaces).toEqual([95]);
	});

	it("is a new one where its Model is gone", async () => {
		await session.takeUp([4]);
		session.replace(line(3));
		stamp = "b";
		models.delete(4);
		models.delete(90);
		session.placeDrawn();
		await settled();
		await session.make();
		expect(made[0].replaces).toBeUndefined();
		expect(made[0].shapes).toHaveLength(1);
	});
});
