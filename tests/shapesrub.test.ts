/** Rubbing out with the brushes there are, as a hand does it: `shapes/rubHand.ts`, `rubSpot.ts` and the session. */

import { beforeEach, describe, expect, it } from "vitest";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { tipCopies } from "../src/core/flow/paths.js";
import { FORM, PIECE_MIDDLE, PIECE_STRIDE, PieceWriter } from "../src/core/flow/pieces.js";
import { type FlowShape, type PathShape, readRecipe, type Vec } from "../src/core/flow/recipe.js";
import { shapePieces, writeShape } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { rubberRound } from "../src/extensions/placeEditor/app/shapes/rubHand.js";
import { RubSpot } from "../src/extensions/placeEditor/app/shapes/rubSpot.js";
import { firstRings, Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import type { ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";
import { camera, clock, event } from "./shapeshand.js";

const LINES = OWN_BRUSHES.flatMap((set) => set.brushes).filter((one) => !("kind" in one));
const strokeOf = (s: unknown, long = 24): PathShape => {
	const { shape, problem } = readRecipe({
		type: "path",
		face: [0, 0, 1],
		s,
		pts: Array.from({ length: 7 }, (_, i) => ({
			p: [(i / 6 - 0.5) * long, Math.sin(i) * 0.8, Math.cos(i * 1.3) * 0.6],
		})),
	});
	if (!shape) throw new Error(problem);
	return shape as PathShape;
};

const FRONT = camera([0, 0, 36], [0, 0, 0]);
const VIEWS = [FRONT, camera([20, 16, 26], [0, 0, 0]), camera([-14, -18, 24], [0, 0, 0])];

/** What a place has in it: `blocks` as middles and sizes, each with its id. */
function place(blocks: { p: Vec; s: Vec; id: number }[]): PlaceScene {
	const empty = () =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	const rows = blocks.flatMap(({ p, s, id }) => [
		...[s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]],
		...p,
		0xff336699,
		id,
		0,
	]);
	return {
		kinds: { ...empty(), block: { data: instanceData(rows), count: blocks.length } },
		translucent: empty(),
		centre: [0, 0, 0],
		radius: 10,
		transparent: 0,
	};
}

function open(
	shapes: readonly FlowShape[],
	see = FRONT,
	scene = place([]),
	models = new Map<number, FlowShape>(),
) {
	const taken: (readonly number[])[] = [];
	const right = [1, 0, 0].map((_, i) => see.ray(501, 400)[i] - see.ray(500, 400)[i]);
	const up = [0, 1, 0].map((_, i) => see.ray(500, 399)[i] - see.ray(500, 400)[i]);
	const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
	const shot: ViewShot = {
		eye: see.eye,
		forward: see.back.map((v) => -v),
		right: unit(right),
		up: unit(up),
		tan: 0.5,
		width: 1000,
		height: 800,
	};
	const host = {
		scene: () => scene,
		view: () => ({ setScene: () => true, moveRows: () => true }),
		canvas: () => null,
		shot: () => shot,
		look: () => see,
		ray: see.ray,
		grid: () => null,
		marked: () => false,
		stamp: () => "s1",
		without: (rows: readonly number[]) => taken.push(rows),
		shapeRows: () => [...models.keys()],
		madeAt: (id: number) => (models.has(id) ? id : -1),
		nameOf: () => "Shape",
		read: (rows: readonly number[]) =>
			Promise.resolve(
				rows.map((row) => ({ shape: models.get(row), same: true, changes: [], collide: true })),
			),
		outline: () => undefined,
		pointing: () => undefined,
		redraw: () => undefined,
		letGo: () => undefined,
		capture: () => undefined,
		settled: () => undefined,
		ground: () => Promise.resolve(null),
	} as unknown as ShapesHost;
	const sculpture = new Sculpture();
	for (const f of shapes) sculpture.add(f);
	sculpture.choose(-1);
	sculpture.commit();
	const session = new ShapesSession(sculpture, host, new BrushHand(null));
	(session.editing as unknown as { draw(): void }).draw = () => undefined;
	session.tool("rub");
	session.setRubber({ size: 28, whole: false });
	session.placeDrawn();
	session.frame();
	return { session, sculpture, taken };
}
type Rubbing = ReturnType<typeof open>;

/** The hand down, through `points` and up again. */
function rub(
	{ session }: Rubbing,
	points: readonly (readonly [number, number])[],
	more = {},
): void {
	const { hands } = session;
	hands.down(event(...points[0], { type: "pointerdown", ...more }));
	for (const [x, y] of points.slice(1)) {
		clock.now += 8;
		hands.move(event(x, y, more));
		session.frame();
	}
	const last = points[points.length - 1];
	hands.up(event(...last, { type: "pointerup", ...more }));
	session.frame();
}
/** Where the pieces of `shapes` are on the page: the middles, and the box round them. */
function onPage(shapes: readonly FlowShape[], see = FRONT) {
	const at = shapes.flatMap((f) => shapePieces(f).map(({ p }) => see.page(p)));
	const [x, y] = [at.map((p) => p[0]), at.map((p) => p[1])];
	return { at, box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const };
}
/** Up and down over all of a box, no row further from the next than the rubber is wide. */
function scribble([x0, y0, x1, y1]: readonly number[]): [number, number][] {
	const out: [number, number][] = [];
	for (let x = x0 - 20, i = 0; x <= x1 + 20; x += 20, i++) {
		const ends: [number, number][] = [
			[x, y0 - 30],
			[x, y1 + 30],
		];
		out.push(...(i % 2 ? ends.reverse() : ends));
	}
	return out;
}

beforeEach(() => {
	clock.now = 1000;
});

describe("rubbing out", () => {
	it("leaves nothing of any brush that is scribbled over, however few samples say so", () => {
		for (const { id, s } of LINES) {
			const on = open([strokeOf(s)]);
			rub(on, scribble(onPage(on.sculpture.shapes).box));
			expect(on.sculpture.shapes, id).toHaveLength(0);
			on.session.step("undo");
			expect(on.sculpture.shapes, id).toHaveLength(1);
		}
	});

	it("cuts a line of any brush in two where it is crossed, in one step", () => {
		for (const { id, s } of LINES) {
			// Long, so that both sides are more than a scrap whatever the pieces are.
			const f = strokeOf(s, 46);
			const see = camera([0, 0, 70], [0, 0, 0]);
			const on = open([f], see);
			const { box } = onPage([f], see);
			rub(on, [
				[500, box[1] - 60],
				[500, box[3] + 60],
			]);
			const { shapes } = on.sculpture;
			expect(shapes, id).toHaveLength(2);
			// And nothing of either is where the spot went: a piece's own half is all it may come near.
			for (const [x] of onPage(shapes, see).at) expect(Math.abs(x - 500), id).toBeGreaterThan(2);
			on.session.step("undo");
			expect(on.sculpture.shapes).toEqual([f]);
		}
	});

	it("takes a stretch of the whole line at one tap on the outermost of its pieces, from any side", () => {
		for (const see of VIEWS)
			for (const { id, s } of LINES) {
				const f = strokeOf(s);
				const on = open([f], see);
				// The piece furthest from the line there is, of those in its middle half.
				let far = 0;
				let tap: readonly [number, number] = [0, 0];
				for (const { p } of shapePieces(f)) {
					const off = Math.hypot(p[1], p[2]);
					if (Math.abs(p[0]) > 6 || off < far) continue;
					far = off;
					tap = see.page(p);
				}
				rub(on, [[tap[0], tap[1]]]);
				expect(on.sculpture.shapes, id).not.toEqual([f]);
				expect(on.sculpture.canUndo).toBe(true);
			}
	});

	it("takes all of a line at two taps, as one step, and one with Whole", () => {
		const f = strokeOf(LINES[0].s, 40);
		const on = open([f]);
		const [x, y] = onPage([f]).at[8];
		rub(on, [[x, y]]);
		expect(on.sculpture.shapes.length).toBeGreaterThan(0);
		clock.now += 150;
		rub(on, [[x, y]]);
		expect(on.sculpture.shapes).toHaveLength(0);
		on.session.step("undo");
		expect(on.sculpture.shapes).toEqual([f]);

		on.session.setRubber({ whole: true });
		clock.now += 5000;
		rub(on, [[x, y]]);
		expect(on.sculpture.shapes).toHaveLength(0);
	});

	it("opens a line that closes where it is crossed, and takes all of it at two taps", () => {
		const { shape } = readRecipe({
			...strokeOf(LINES[0].s),
			closed: true,
			pts: Array.from({ length: 10 }, (_, i) => {
				const a = (i / 10) * Math.PI * 2;
				return { p: [Math.cos(a) * 9, Math.sin(a) * 9, 0] };
			}),
		});
		const on = open([shape as FlowShape]);
		const [x, y] = FRONT.page([9, 0, 0]);
		rub(on, [
			[x - 40, y],
			[x + 40, y],
		]);
		const [left, ...none] = on.sculpture.shapes as PathShape[];
		expect(none).toHaveLength(0);
		expect(left.closed).toBeUndefined();
		expect(left.pts.length).toBeGreaterThan(6);
		on.session.step("undo");
		rub(on, [[x, y]]);
		rub(on, [[x, y]]);
		expect(on.sculpture.shapes).toHaveLength(0);
	});

	it("takes another shape once it is well over it, not where it only passes, and at a tap", () => {
		const rings = firstRings([0, -4, 0], 1);
		const on = open([rings]);
		const [kept] = on.sculpture.shapes;
		const { box } = onPage([rings]);
		const y = box[3] - 6;
		// Across a corner of it.
		rub(on, [
			[box[0] - 40, box[3] + 4],
			[box[0] + 12, box[3] - 4],
		]);
		expect(on.sculpture.shapes).toHaveLength(1);

		const { hands } = on.session;
		hands.down(event(box[0] - 10, y, { type: "pointerdown" }));
		for (let x = box[0]; x < box[2]; x += 12) hands.move(event(x, y));
		// Only lit until the hand is up.
		expect(on.sculpture.shapes).toHaveLength(1);
		hands.up(event(box[2], y, { type: "pointerup" }));
		expect(on.sculpture.shapes).toHaveLength(0);
		on.session.step("undo");
		expect(on.sculpture.shapes).toEqual([kept]);
		clock.now += 5000;
		rub(on, [[500, 400]]);
		expect(on.sculpture.shapes).toHaveLength(0);
	});

	it("takes shapes made before, each a step, and they come back with an undo", async () => {
		const rings = firstRings([0, -4, 0], 1);
		const models = new Map<number, FlowShape>([
			[7, rings],
			[9, strokeOf(LINES[0].s)],
		]);
		const scene = place([
			{ p: [-6, 0, 0], s: [4, 4, 1], id: 7 },
			{ p: [6, 0, 0], s: [4, 4, 1], id: 9 },
		]);
		const on = open([], FRONT, scene, models);
		rub(on, [
			[300, 400],
			[700, 400],
		]);
		await Promise.resolve();
		await Promise.resolve();
		on.session.frame();
		expect(on.sculpture.opened.map(({ row }) => row)).toEqual([7, 9]);
		expect(on.sculpture.shapes).toHaveLength(0);
		expect(on.taken.at(-1)).toEqual([7, 9]);
		on.session.step("undo");
		expect(on.sculpture.opened.map(({ row }) => row)).toEqual([7]);
		on.session.step("undo");
		on.session.frame();
		expect(on.taken.at(-1)).toEqual([]);
	});

	it("does not take what is behind something of the place", () => {
		const f = strokeOf(LINES[0].s);
		const wall = place([{ p: [0, 0, 12], s: [60, 40, 1], id: 3 }]);
		const on = open([f], FRONT, wall);
		rub(on, scribble(onPage([f]).box));
		expect(on.sculpture.shapes).toEqual([f]);
	});

	it("keeps its size between the least and the most, and a finger's is larger", () => {
		const on = open([]);
		on.session.setRubber({ size: 3 });
		expect(on.session.getState().rubber.size).toBe(12);
		on.session.wider(1.08);
		expect(on.session.getState().rubber.size).toBe(13);
		on.session.setRubber({ size: 12 });
		const round = (more: object) =>
			rubberRound(
				on.session.getState().rubber,
				{ pointerType: "mouse", pressure: 0.5, ...more },
				true,
			);
		expect(round({})).toBe(6);
		expect(round({ pointerType: "touch" })).toBe(10);
		expect(round({ pointerType: "pen", pressure: 1 })).toBeCloseTo(7.8);
	});
});

it("asks 5,000 pieces in far less than a frame", () => {
	const out = new PieceWriter();
	for (let i = 0; out.count < 5000; i++)
		writeShape({ ...strokeOf(LINES[i % LINES.length].s), o: [0, (i % 9) - 4, 0] }, out);
	const spot = new RubSpot();
	const { eye, back } = FRONT;
	spot.look({
		eye,
		forward: back.map((v) => -v),
		right: [1, 0, 0],
		up: [0, 1, 0],
		tan: 0.5,
		width: 1000,
		height: 800,
	});
	let met = 0;
	const ask = () => {
		spot.go([480, 380, 500, 400, 520, 410], 14);
		for (let k = 0; k < out.count; k++) {
			const at = k * PIECE_STRIDE;
			const corners = (out.kinds[k] & FORM) === 1 ? 6 : 8;
			if (spot.touches(out.data, at, at + PIECE_MIDDLE, at + PIECE_MIDDLE + 3, corners)) met++;
		}
	};
	ask();
	const from = performance.now();
	for (let i = 0; i < 20; i++) ask();
	expect(met).toBeGreaterThan(20);
	// A tenth of that here; there is room for a machine that is busy.
	expect((performance.now() - from) / 20).toBeLessThan(8);
});

it("keeps the strands of what is left where they were", () => {
	const hair = LINES.find(({ id }) => id === "long-hair");
	const f = strokeOf(hair?.s, 40);
	const on = open([f], camera([0, 0, 60], [0, 0, 0]));
	const was = shapePieces(on.sculpture.shapes[0]);
	rub(on, [
		[500, 200],
		[500, 600],
	]);
	expect(on.sculpture.shapes).toHaveLength(2);
	const off = shapePieces(on.sculpture.shapes[1])
		.map(({ p }) => Math.min(...was.map((q) => Math.hypot(...p.map((v, i) => v - q.p[i])))))
		.sort((a, b) => a - b);
	// Most by less than half a piece's length; they would be studs off, parting anew from there.
	expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(0.6);
});

describe("a line by a post, in the session", () => {
	const POST = { p: [0, 0, 0] as Vec, s: [2, 24, 2] as Vec, id: 7 };
	const draws = () => {
		const on = open([], FRONT, place([POST]));
		// No Terrain there, whose answer would come later.
		(on.session as unknown as { host: { ground: () => null } }).host.ground = () => null;
		on.session.brushes.take("paper-streamers");
		on.session.tool("draw");
		return on;
	};
	const across = (y: number): [number, number][] =>
		Array.from({ length: 30 }, (_, i) => [380 + i * 8, y + i * 0.6]);

	it("goes another way round it for the asking, which is no step more", async () => {
		const on = draws();
		rub(on, across(400));
		const [drawn] = on.sculpture.shapes;
		// It is told after the frame.
		await Promise.resolve();
		expect(on.session.getState().round).toBe("over");
		on.session.goRound("twice");
		const [round] = on.sculpture.shapes;
		expect(shapePieces(round).length).toBeGreaterThan(shapePieces(drawn).length);
		on.session.goRound("behind");
		on.session.goRound("over");
		expect(on.sculpture.shapes[0]).toEqual(drawn);
		on.session.goRound("once");
		on.session.step("undo");
		expect(on.sculpture.shapes).toHaveLength(0);
		on.session.step("redo");
		expect(on.sculpture.shapes[0]).not.toEqual(drawn);
	});

	it("is gone on with from its end: one shape, a step of its own, and as it was where that is dropped", () => {
		const on = draws();
		rub(on, [
			[200, 380],
			[230, 384],
			[260, 390],
			[300, 392],
			[340, 390],
		]);
		const [first] = on.sculpture.shapes;
		if (first.type !== "path") throw new Error("no line");
		const [x, y] = FRONT.page(first.pts[first.pts.length - 1].p);
		const on_ = Array.from({ length: 12 }, (_, i): [number, number] => [x + i * 9, y + i]);
		// Dropped half way, as a second finger does.
		on.session.hands.down(event(x, y, { type: "pointerdown" }));
		for (const [u, v] of on_) {
			on.session.hands.move(event(u, v));
			on.session.frame();
		}
		on.session.hands.cancel();
		on.session.hands.up(event(x, y, { type: "pointerup" }));
		on.session.frame();
		expect(on.sculpture.shapes).toEqual([first]);
		rub(on, on_);
		expect(on.sculpture.shapes).toHaveLength(1);
		const [whole] = on.sculpture.shapes;
		if (whole.type !== "path") throw new Error("no line");
		const [was, now] = [first, whole].map(({ pts }) => pts[pts.length - 1].p[0]);
		expect(now - was).toBeGreaterThan(3);
		expect(whole.s).toEqual(first.s);
		on.session.step("undo");
		expect(on.sculpture.shapes).toEqual([first]);
		// Beside its end it is another line.
		rub(
			on,
			on_.map(([u, v]) => [u, v + 60] as [number, number]),
		);
		expect(on.sculpture.shapes).toHaveLength(2);
	});
});

describe("what hangs", () => {
	const roof = place([{ p: [0, 9.5, 0], s: [60, 1, 20], id: 5 }]);
	const lamps = LINES.find(({ id }) => id === "lanterns") as (typeof LINES)[number];
	const hangsIn = (f: FlowShape) =>
		tipCopies(f as PathShape).map(({ hangs }) => ({ ...hangs, y: hangs?.top?.p[1] }));

	/** Lanterns in the air under a roof, hung from it as the session does that. */
	function hung(): Rubbing {
		const on = open([strokeOf(lamps.s, 40)], camera([0, 0, 60], [0, 0, 0]), roof);
		on.sculpture.choose(0);
		on.session.act((all) => all.put({ ...(all.shapes[0] as PathShape), seed: 7 }));
		on.sculpture.choose(-1);
		on.session.frame();
		return on;
	}

	it("hangs anew from what is above it when it is changed, in the same step", () => {
		const on = hung();
		for (const { y } of hangsIn(on.sculpture.shapes[0])) expect(y).toBeCloseTo(9, 2);
		on.session.step("undo");
		expect((on.sculpture.shapes[0] as PathShape).hung).toBeUndefined();
	});
	it("goes with its cord and its mount, and those left keep theirs", () => {
		const on = hung();
		const see = camera([0, 0, 60], [0, 0, 0]);
		const before = tipCopies(on.sculpture.shapes[0] as PathShape);
		const one = before[before.length >> 1].hangs;
		if (!one?.top) throw new Error("not hung");
		// On the cord alone, half way up.
		const [x, y] = see.page([one.head[0], (one.head[1] + one.top.p[1]) / 2, one.head[2]]);
		rub(on, [
			[x, y],
			[x + 3, y],
			[x - 3, y],
		]);
		const { shapes } = on.sculpture;
		expect(shapes).toHaveLength(2);
		expect(shapes.flatMap((f) => tipCopies(f as PathShape))).toHaveLength(before.length - 1);
		for (const f of shapes) for (const { y } of hangsIn(f)) expect(y).toBeCloseTo(9, 2);
	});
});

describe("Escape in Shapes", () => {
	const words = (on: Rubbing) => {
		(on.session as unknown as { tell(): void }).tell();
		return on.session.getState().said;
	};
	const leaves = (on: Rubbing) => {
		let left = 0;
		(on.session as unknown as { host: { over(): void } }).host.over = () => {
			left++;
		};
		return () => left;
	};

	it("puts down one thing at a time, and never leaves with work that is not in the place", () => {
		const on = open([strokeOf(LINES[0].s)]);
		const left = leaves(on);
		on.sculpture.choose(0);
		on.session.tool("edit");
		on.session.setOpen("pen");
		on.session.stepOut();
		expect(on.session.getState().open).toBeNull();
		on.session.stepOut();
		expect(on.sculpture.pick).toBe(-1);
		on.session.stepOut();
		expect(on.sculpture.tool).toBe("draw");
		for (let i = 0; i < 3; i++) on.session.stepOut();
		expect(left()).toBe(0);
		expect(words(on)).toBe("Your shapes are not in the place yet. Done puts them there.");
		expect(on.sculpture.shapes).toHaveLength(1);
		// With its own button it is left, and they are kept.
		on.session.close();
		expect(left()).toBe(1);
		expect(on.sculpture.waits).toBe(true);
	});
	it("leaves where nothing waits", () => {
		const on = open([]);
		const left = leaves(on);
		on.session.tool("draw");
		on.session.stepOut();
		expect(left()).toBe(1);
	});
});
