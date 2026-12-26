/** Lines, the sculpture they go in, and its rows in the view: `extensions/placeEditor/app/shapes`. */

import { describe, expect, it } from "vitest";
import { pick } from "../src/app/showkeys/gestures.js";
import { PIECE_SIZE, PieceWriter } from "../src/core/flow/pieces.js";
import {
	type FlowShape,
	PATH_STYLE,
	type PathShape,
	RINGS_STYLE,
} from "../src/core/flow/recipe.js";
import { writeShape } from "../src/core/flow/shape.js";
import { shapeAxes, shapePivot } from "../src/core/flow/transform.js";
import {
	GESTURES,
	shapeGestures,
	shapeKey,
} from "../src/extensions/placeEditor/app/shapes/gestures.js";
import { GripDrag, type GripView, gripAt } from "../src/extensions/placeEditor/app/shapes/grips.js";
import {
	LIVE_KINDS,
	LiveRows,
	rowOfShape,
	shapeOfRow,
} from "../src/extensions/placeEditor/app/shapes/liveRows.js";
import { targetOf, WHOLE } from "../src/extensions/placeEditor/app/shapes/picking.js";
import {
	type ArrangeMode,
	firstRings,
	Sculpture,
} from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	previewed,
	SHAPES_MOST,
	type ShapesHost,
	ShapesSession,
	standingIn,
	widened,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	colourKeys,
	colourStops,
	curvesOf,
	firstCurve,
	LOOKS,
	withColours,
	withCurve,
} from "../src/extensions/placeEditor/app/shapes/settings.js";
import {
	lean,
	lieOff,
	onPlane,
	PEN,
	type PenEvent,
	pathOf,
	Stroke,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { rayHit } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { screenPoint, type ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import {
	listMove,
	moveList,
	partGroups,
} from "../src/extensions/placeEditor/app/viewport/rowMoves.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

const path = (pts: [number, number, number][], s = {}): PathShape => ({
	type: "path",
	pts: pts.map((p) => ({ p })),
	face: [0, 0, 1],
	s: { ...PATH_STYLE, ...s },
});
const LINE = path([
	[0, 0, 0],
	[10, 0, 0],
	[20, 4, 0],
]);
const straight = (long: number, s = {}, y = 0) =>
	path(
		[
			[0, y, 0],
			[long, y, 0],
		],
		s,
	);

/** A place of `blocks` unit blocks in a row, a thousand studs off. */
function place(blocks: number): PlaceScene {
	const rows: number[] = [];
	for (let i = 0; i < blocks; i++)
		rows.push(1, 0, 0, 0, 1, 0, 0, 0, 1, 1000 + i * 2, 0, 0, 0xff336699, i, 0);
	const empty = () =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
		) as PlaceScene["kinds"];
	return {
		kinds: { ...empty(), block: { data: instanceData(rows), count: blocks } },
		translucent: empty(),
		centre: [0, 0, 0],
		radius: 10,
		transparent: 0,
	};
}

const drawn = (pressures: readonly number[], pen = true): Stroke => {
	const s = new Stroke(pen, 40);
	pressures.forEach((w, i) => {
		s.hear(w);
		s.add([i, 0, 0], w, 0, 0.1);
	});
	return s;
};
const pointsOf = (s: Stroke, pen = PEN) => s.points(pen) ?? [];
const flat = (p: readonly number[]): [number, number] => [p[0] * 10, p[1] * 10];

describe("a line", () => {
	it("is evened out into a point every few studs, its ends where they were", () => {
		const pts = pointsOf(drawn(Array(25).fill(0.7)));
		expect(pts).toHaveLength(11);
		expect(pts[0].p).toEqual([0, 0, 0]);
		expect(pts[10].p[0]).toBeCloseTo(24);
	});

	it("is wider where a pen is pressed harder, unless that is off", () => {
		const s = drawn(Array.from({ length: 25 }, (_, i) => i / 24));
		const pressed = pointsOf(s);
		expect(pressed[0].w).toBeLessThan(0.5);
		expect(pressed[10].w).toBeGreaterThan(1.6);
		expect(pointsOf(s, { ...PEN, press: false }).every((q) => q.w === 1)).toBe(true);
	});

	it.each([0, 0.5])("is even from a pen that says %s all the time, which tells nothing", (w) => {
		const s = drawn(Array(25).fill(w));
		expect(s.deaf).toBe(true);
		expect(pointsOf(s).every((q) => q.w === 1)).toBe(true);
	});

	it("is even from a mouse and a finger", () => {
		const s = drawn(Array(25).fill(0.5), false);
		expect(s.deaf).toBe(false);
		expect(pointsOf(s).every((q) => q.w === 1)).toBe(true);
	});

	it("keeps the last pressure where a pen lifts and says none", () => {
		const s = drawn(Array(25).fill(0.8));
		s.add([25, 0, 0], -1, 0, 0.0005, true);
		expect(pointsOf(s).at(-1)?.w).toBeCloseTo(0.3 + 1.5 * 0.8);
	});

	it("keeps what each sample lies on", () => {
		const s = new Stroke(false, 40);
		s.add([0, 0, 0], 0, 0, 0, false, { normal: [0, 1, 0], id: 7 });
		s.add([1, 0, 0], 0, 0, 0);
		expect(s.sample(0)).toEqual({ at: [0, 0, 0], under: { normal: [0, 1, 0], id: 7 } });
		expect(s.sample(1)).toEqual({ at: [1, 0, 0], under: null });
	});

	it("is none while it is too short to be one", () => {
		const s = new Stroke(false, 40);
		s.add([0, 0, 0], 0, 0, 0);
		s.add([0.2, 0, 0], 0, 0, 0);
		expect(s.points(PEN)).toBeNull();
		expect(pathOf(s, PATH_STYLE, PEN, flat)).toBeNull();
	});

	it("closes where it ends on its own start, and not where it only bends", () => {
		const round = new Stroke(false, 40);
		const bend = new Stroke(false, 40);
		for (let i = 0; i <= 60; i++) {
			const a = (i / 60) * 2 * Math.PI;
			round.add([Math.cos(a) * 8, Math.sin(a) * 8, 0], 0, 0, 0);
			bend.add([Math.cos(a / 2) * 8, Math.sin(a / 2) * 8, 0], 0, 0, 0);
		}
		expect(pathOf(round, PATH_STYLE, PEN, flat)?.closed).toBe(true);
		expect(pathOf(bend, PATH_STYLE, PEN, flat)?.closed).toBeUndefined();
	});

	it("reads a pen's lean from either way of saying it, and none from one that says neither", () => {
		const pen = (more: Partial<PenEvent>): PenEvent => ({
			pointerType: "pen",
			pressure: 0.5,
			tiltX: 0,
			tiltY: 0,
			...more,
		});
		expect(lean(pen({}), PEN)).toBe(0);
		expect(lean(pen({ altitudeAngle: 0 }), PEN)).toBe(0);
		expect(lean(pen({ altitudeAngle: Math.PI / 2 }), PEN)).toBe(0);
		expect(lean(pen({ altitudeAngle: 0.4 }), PEN)).toBeGreaterThan(0.6);
		expect(lean(pen({ tiltX: 60 }), PEN)).toBeGreaterThan(0.5);
		expect(lean(pen({ tiltX: 60 }), { ...PEN, tilt: false })).toBe(0);
		expect(lean({ ...pen({ tiltX: 60 }), pointerType: "touch" }, PEN)).toBe(0);
	});

	it("lies on what it is drawn on: plates flat, a rope beside it", () => {
		expect(lieOff(PATH_STYLE)).toBeCloseTo(0.17);
		expect(lieOff({ ...PATH_STYLE, shape: "round" })).toBeCloseTo(0.85);
		expect(lieOff({ ...PATH_STYLE, shape: "fin" })).toBe(0.05);
	});

	it("meets a sheet in front of the camera alone", () => {
		expect(onPlane([0, 0, 10], [0, 0, -2], [0, 0, 0], [0, 0, 1])).toEqual([0, 0, 0]);
		expect(onPlane([0, 0, 10], [0, 0, 2], [0, 0, 0], [0, 0, 1])).toBeNull();
		expect(onPlane([0, 0, 10], [1, 0, 0], [0, 0, 0], [0, 0, 1])).toBeNull();
	});
});

describe("a sculpture", () => {
	it("steps back and on, and a change under way is taken back", () => {
		const s = new Sculpture();
		s.add(LINE);
		s.commit();
		s.add(firstRings([0, 0, 0], 1));
		s.commit();
		expect(s.pick).toBe(1);
		s.put({ ...LINE, s: widened(LINE.s, 2) }, 0);
		s.revert();
		expect(s.shapes[0]).toMatchObject({ s: { w1: PATH_STYLE.w1 } });
		expect(s.step("undo")).toBe(true);
		expect([s.shapes.length, s.pick]).toEqual([1, 0]);
		expect(s.step("undo")).toBe(true);
		expect([s.shapes.length, s.pick]).toEqual([0, -1]);
		expect(s.step("undo")).toBe(false);
		s.step("redo");
		expect(s.step("redo")).toBe(true);
		expect([s.shapes.length, s.pick, s.canRedo]).toEqual([2, 1, false]);
	});

	it("is no step where nothing changed, and one new step leaves nothing to redo", () => {
		const s = new Sculpture();
		s.add(LINE);
		s.commit();
		s.commit();
		s.step("undo");
		expect([s.canUndo, s.canRedo]).toEqual([false, true]);
		s.add(LINE);
		s.commit();
		expect(s.canRedo).toBe(false);
	});

	it("comes back from the browser's storage, what cannot be read left out", () => {
		const s = new Sculpture();
		s.add(LINE);
		s.add(firstRings([1, 2, 3], 1));
		s.collide = false;
		s.commit();
		const back = new Sculpture();
		expect(back.read(s.written())).toBe(0);
		expect(back.shapes).toEqual(s.shapes);
		expect([back.pick, back.collide, back.canUndo]).toEqual([1, false, false]);
		const broken = JSON.parse(s.written());
		broken.shapes[0].pts = "no";
		expect(back.read(JSON.stringify(broken))).toBe(1);
		expect(back.shapes).toHaveLength(1);
		expect(new Sculpture().read("{")).toBe(0);
	});

	it("draws the next line as the last path picked", () => {
		const s = new Sculpture();
		s.add(straight(5, { w1: 3 }));
		s.commit();
		s.remove();
		s.commit();
		expect(s.styleNow.w1).toBe(3);
	});
});

describe("the rows of the shapes", () => {
	const pieces = (shape: Parameters<typeof writeShape>[0]) => {
		const out = new PieceWriter();
		writeShape(shape, out);
		return out;
	};

	it("are the place's own, and a row for each piece where it is", () => {
		const base = place(3);
		const rows = new LiveRows(base, 512);
		const list = pieces(LINE);
		expect(rows.write([list])).toBe(0);
		expect(rows.count).toBe(list.count);
		const { block } = rows.scene.kinds;
		expect(block.count).toBe(3 + 512);
		expect([...block.data.subarray(0, SCENE_STRIDE)]).toEqual([
			...base.kinds.block.data.subarray(0, SCENE_STRIDE),
		]);
		const size = Math.hypot(...block.data.subarray(3 * SCENE_STRIDE, 3 * SCENE_STRIDE + 3));
		expect(size).toBeCloseTo(list.data[PIECE_SIZE]);
	});

	it("write only from the shape that changed, and give up those not needed", () => {
		const rows = new LiveRows(place(0), 512);
		const a = pieces(straight(20, { shape: "round" }));
		rows.write([a, pieces(straight(30, { shape: "round" }, 9))]);
		const all = rows.count;
		const short = pieces(straight(6, { shape: "round" }, 9));
		rows.write([a, short], 1);
		expect(rows.count).toBe(a.count + short.count);
		expect(rows.count).toBeLessThan(all);
		expect(rows.touched.cylinder?.[0]).toBeGreaterThan(0);
		// Those given up have no size.
		const { data } = rows.scene.kinds.cylinder;
		const at = rows.own.kinds.cylinder.count * SCENE_STRIDE;
		expect([...data.subarray(at, at + 9)].every((v) => v === 0)).toBe(true);
	});

	it("leave the view with an undo, the last one too, and come back with a redo", () => {
		const base = place(2);
		const seen = { rows: 0, frames: 0 };
		const count = (scene: PlaceScene) => {
			seen.rows = 0;
			for (const kind of LIVE_KINDS) {
				const { data, count: n } = scene.kinds[kind];
				for (let i = base.kinds[kind].count; i < n; i++)
					if (Math.hypot(...data.subarray(i * SCENE_STRIDE, i * SCENE_STRIDE + 9)) > 0) seen.rows++;
			}
			return true;
		};
		const host = {
			scene: () => base,
			view: () => ({ setScene: count, moveRows: count }),
			canvas: () => null,
			shot: () => null,
			look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
			marked: () => true,
			stamp: () => "s1",
			without: () => undefined,
			shapeRows: () => [],
			outline: () => undefined,
			redraw: () => seen.frames++,
			letGo: () => undefined,
			settled: () => undefined,
		} as unknown as ShapesHost;
		const sculpture = new Sculpture();
		const session = new ShapesSession(sculpture, host);
		const shown = () => {
			session.frame();
			return seen.rows;
		};
		expect(shown()).toBe(0);
		sculpture.add(LINE);
		sculpture.commit();
		session.placeDrawn();
		const one = shown();
		expect(one).toBe(pieces(LINE).count);
		sculpture.add(straight(30, {}, 9));
		sculpture.commit();
		session.placeDrawn();
		const two = shown();
		expect(two).toBeGreaterThan(one);
		for (const [step, rows] of [
			["undo", one],
			["undo", 0],
			["redo", one],
			["redo", two],
			["undo", one],
		] as const) {
			const { frames } = seen;
			session.step(step);
			expect(seen.frames).toBeGreaterThan(frames);
			expect(shown()).toBe(rows);
		}
		session.end();
	});

	it("are in the very next frame after anything that changes them", async () => {
		const base = place(1);
		const seen = { rows: 0, asked: 0 };
		const count = (scene: PlaceScene) => {
			seen.rows = LIVE_KINDS.reduce((sum, kind) => {
				const { data, count: n } = scene.kinds[kind];
				let more = sum;
				for (let i = base.kinds[kind].count; i < n; i++)
					if (Math.hypot(...data.subarray(i * SCENE_STRIDE, i * SCENE_STRIDE + 9)) > 0) more++;
				return more;
			}, 0);
			return true;
		};
		let answer: (made: boolean) => void = () => undefined;
		const host = {
			scene: () => base,
			view: () => ({ setScene: count, moveRows: count }),
			canvas: () => null,
			shot: () => null,
			look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
			grid: () => null,
			marked: () => true,
			stamp: () => "s1",
			without: () => undefined,
			shapeRows: () => [],
			outline: () => undefined,
			pointing: () => undefined,
			redraw: () => seen.asked++,
			settled: () => undefined,
			over: () => undefined,
			make: () =>
				new Promise<boolean>((done) => {
					answer = done;
				}),
		} as unknown as ShapesHost;
		const session = new ShapesSession(new Sculpture(), host);
		const { sculpture } = session;
		const own = () => sculpture.shapes.reduce((sum, f) => sum + pieces(f).count, 0);
		/** `change` asks for a frame, and that one has what it left. */
		const seenAfter = (change: () => void) => {
			const { asked } = seen;
			change();
			expect(seen.asked).toBeGreaterThan(asked);
			session.frame();
			expect(seen.rows).toBe(own());
		};
		seenAfter(() => session.act((s) => s.add(LINE)));
		seenAfter(() => session.act((s) => s.add(straight(40, {}, 5))));
		seenAfter(() => session.restyle((f) => ({ ...f, s: { ...f.s, piece: 0.5 } }) as typeof f));
		seenAfter(() => session.settle());
		seenAfter(() => session.step("undo"));
		seenAfter(() => session.step("redo"));
		seenAfter(() => session.setWide(4));
		seenAfter(() => session.sizeSet());
		seenAfter(() => session.brush({ id: "beads", s: { ...PATH_STYLE, shape: "bead" } }));
		seenAfter(() => session.duplicate());
		seenAfter(() => session.mirror());
		seenAfter(() => session.remove());
		seenAfter(() => session.addRings());
		seenAfter(() => session.replace(firstRings([3, 3, 3], 1)));
		seenAfter(() => session.pickParts({ parts: [1], dots: [] }));
		seenAfter(() => session.addRing());
		// Refused: they are all still there.
		const made = session.make();
		session.frame();
		answer(false);
		await made;
		seenAfter(() => session.revert());
		// Given to the view again without them.
		seen.rows = 0;
		session.placeDrawn();
		expect(seen.rows).toBe(own());
		// Put away with its tab, and another session of the same sculpture begun.
		session.end();
		const back = new ShapesSession(sculpture, host);
		seen.rows = 0;
		back.frame();
		expect(seen.rows).toBe(own());
		while (sculpture.canUndo) back.step("undo");
		back.frame();
		expect(seen.rows).toBe(0);
		back.end();
	});

	it("say how many had no room", () => {
		const rows = new LiveRows(place(0), 8);
		const list = pieces(straight(90, { shape: "round" }));
		expect(rows.write([list])).toBe(list.count - rows.count);
	});

	it("are met by a ray, each its own shape's", () => {
		const rows = new LiveRows(place(0), 512);
		rows.write([pieces(LINE), pieces(straight(20, {}, 9))]);
		const hit = rayHit(rows.own, [10, 9, 50], [0, 0, -1]);
		expect(hit && shapeOfRow(hit.id)).toBe(1);
		expect(rayHit(rows.own, [10, 9, 50], [0, 0, -1], (id) => id === rowOfShape(1))).toBeNull();
	});

	it("are uploaded alone, whole, from the list a renderer has them in", () => {
		const rows = new LiveRows(place(300), 512);
		// Given with nothing in it, as the session gives it.
		const groups = partGroups(rows.scene, { glassHides: false, slots: [], glow: false });
		const list = groups.find((g) => g.kind === "block")?.solid;
		const move = list && listMove(list, rows.ids);
		if (!list || !move) throw new Error("the rows are in no list");
		rows.write([pieces(LINE)]);
		const runs = moveList(move, rows.scene, rows.touched);
		const sent = runs.filter((_, i) => i % 2 === 1).reduce((sum, n) => sum + n, 0);
		expect(sent).toBe(256);
		const words = new Uint32Array(list.data.buffer);
		const from = new Uint32Array(rows.scene.kinds.block.data.buffer);
		const at = runs[0] * SCENE_STRIDE;
		expect([...words.subarray(at, at + SCENE_STRIDE)]).toEqual([
			...from.subarray(300 * SCENE_STRIDE, 301 * SCENE_STRIDE),
		]);
		// The chunk they are in is round them, and not down where the spare ones lie.
		const mine = move.own.find(({ chunk }) => chunk.first === runs[0])?.chunk;
		expect(mine?.min[1]).toBeGreaterThan(-20);
		expect(mine?.max[0]).toBeGreaterThan(19);
		// Nothing touched, nothing sent.
		expect(moveList(move, rows.scene, { block: [300, 300] })).toEqual([]);
	});

	it("have every form a piece has", () => {
		const rows = new LiveRows(place(0), 2048);
		rows.write([
			pieces(straight(9, { shape: "round" })),
			pieces(straight(9, { shape: "bead" })),
			pieces(straight(9, { shape: "fin" })),
			pieces({ type: "rings", rings: firstRings([0, 0, 0], 1).rings, s: RINGS_STYLE }),
		]);
		for (const kind of LIVE_KINDS) expect(rows.own.kinds[kind].count, kind).toBeGreaterThan(0);
	});
});

describe("the settings", () => {
	it("have a range, and a curve's first points, for everything the panel shows", () => {
		for (const [type, look] of Object.entries(LOOKS))
			for (const row of look.rows) {
				expect(look.ranges[row.key], `${type} ${row.key}`).toBeDefined();
				if (row.curve) expect(look.curves[row.curve]).toBeDefined();
			}
		const curved = withCurve(LINE, "width", firstCurve(LINE, "width"));
		expect(curvesOf(curved).width).toHaveLength(4);
		expect(withCurve(curved, "width", null).s).toEqual(LINE.s);
	});

	it("keep two colours as the first and the last, and round a loop the last as the first", () => {
		expect(withColours(LINE, colourStops(colourKeys(LINE)))).toEqual(LINE);
		const loop: PathShape = { ...LINE, closed: true };
		const stops = [
			{ t: 0, c: "#ff0000" },
			{ t: 0.5, c: "#00ff00" },
			{ t: 1, c: "#0000ff" },
		];
		expect(withColours(loop, stops).s).toMatchObject({
			c1: "#ff0000",
			c2: "#00ff00",
			colours: [{ c: "#ff0000" }, { c: "#00ff00" }, { c: "#ff0000" }],
		});
	});

	it("show fewer strands of what is far too many pieces, and all of what is not", () => {
		expect(previewed(LINE)).toBe(LINE);
		// As many as can be made, in as many strands as there are: all of it.
		const hair = straight(80, { locks: 16, piece: 0.6 });
		const whole = new PieceWriter();
		writeShape(hair, whole);
		expect(whole.count).toBeGreaterThan(1500);
		expect(whole.count).toBeLessThan(SHAPES_MOST);
		expect(previewed(hair)).toBe(hair);
		const shown = previewed(straight(300, { locks: 16, strands: 6, shape: "round" }));
		expect(shown.type === "path" && shown.s.locks * (shown.s.strands ?? 1)).toBeLessThan(96);
	});
});

it("gives the parts of a Model as a loop is tied round them", () => {
	const parts = standingIn(place(4), new Set([1, 2]));
	expect(parts.map((q) => q.p[0])).toEqual([1002, 1004]);
	expect(parts[0]).toMatchObject({ s: [1, 1, 1], x: [1, 0, 0], g: 0 });
});

describe("the handles", () => {
	const shot = {
		eye: [0, 0, 60],
		forward: [0, 0, -1],
		right: [1, 0, 0],
		up: [0, 1, 0],
		tan: 0.5,
		width: 1000,
		height: 1000,
	} as ViewShot;
	const view: GripView = { eye: [0, 0, 60], back: [0, 0, 1], shot, scale: 1, world: false };
	const at = (p: readonly number[]) => screenPoint(shot, [...p]) as number[];
	const ray = (x: number, y: number) => [(x - 500) / 1000, (500 - y) / 1000, -1];
	const line = straight(20);
	const free = { move: 0, rotate: 0 };
	const drag = (
		f: FlowShape,
		mode: ArrangeMode,
		from: number[],
		to: number[],
		{ step = free, parts = WHOLE, reach = 0 } = {},
	) => {
		const target = targetOf(f, parts);
		const grip = gripAt(target, mode, view, [from[0], from[1]], 12);
		if (!grip) throw new Error("no handle there");
		const at = ([x, y]: number[]) => ({ x, y, ray: ray(x, y) });
		const held = new GripDrag(grip, { shape: f, target, mode, reach }, view, at(from));
		const done = held.to(at(to), step);
		if (!done?.shape) throw new Error("it did nothing");
		return { grip, said: done.said, shape: done.shape as PathShape };
	};
	const k = 0.016 * Math.hypot(10, 60);

	it("stand at the pivot, the middle first", () => {
		const [x, y] = at([10, 0, 0]);
		const target = targetOf(line, WHOLE);
		expect(gripAt(target, "move", view, [x, y], 12)).toEqual({ kind: "middle" });
		expect(gripAt(target, "move", view, [x + 400, y], 12)).toBeNull();
	});

	it("slide it along an arrow, and by whole steps with the snap", () => {
		const from = at([10 + k * 5, 0, 0]);
		const to = at([13.4 + k * 5, 0, 0]);
		const { grip, shape } = drag(line, "move", from, to);
		expect(grip).toEqual({ kind: "arrow", axis: 0, sign: 1 });
		expect(shape.o?.[0]).toBeCloseTo(3.4, 5);
		expect(drag(line, "move", from, to, { step: { move: 1, rotate: 15 } }).shape.o).toEqual([
			3, 0, 0,
		]);
	});

	it("move it across the view by the middle", () => {
		const { shape } = drag(line, "move", at([10, 0, 0]), at([12, -3, 0]));
		expect(shape.o?.map((v) => Math.round(v * 1000) / 1000)).toEqual([2, -3, 0]);
	});

	it("turn it round a ring, about its pivot", () => {
		const r = k * 11;
		const spot = (degrees: number) => {
			const a = (degrees * Math.PI) / 180;
			return at([10 + r * Math.cos(a), r * Math.sin(a), 0]);
		};
		const [from, to] = [spot(40), spot(70)];
		const { grip, shape, said: words } = drag(line, "turn", from, to);
		expect(grip).toEqual({ kind: "ring", axis: 2 });
		expect(words).toBe("Turned 30°");
		expect(shapePivot(shape).map((v) => Math.round(v * 1000))).toEqual([10000, 0, 0]);
		expect(shapeAxes(shape)[0][1]).toBeCloseTo(0.5);
	});

	it("scale it one way by an end, and every way by the middle", () => {
		const one = drag(line, "size", at([10 + k * 7, 0, 0]), at([10 + k * (7 + 7.3), 0, 0]));
		expect(one.shape.pts[1].p[0]).toBeCloseTo(30);
		const all = drag(line, "size", at([10, 0, 0]), [at([10, 0, 0])[0] + Math.log(2) / 0.006, 500]);
		expect(all.said).toBe("Size 200%");
		expect(all.shape.s.w1).toBeCloseTo(PATH_STYLE.w1 * 2);
	});

	it("put the pivot on a point it is dragged to, and leave the shape", () => {
		const { shape } = drag(line, "pivot", at([10, 0, 0]), at([19.9, 0.1, 0]));
		expect(shape.piv?.map((v) => Math.round(v * 1000))).toEqual([20000, 0, 0]);
		expect(shape.pts).toEqual(line.pts);
	});
});

it("hears each of its keys once, and no other", () => {
	const press = (key: string, more = {}) =>
		shapeKey({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });
	expect(["1", "2", "3", "4", "l", "[", " ", "Escape", "Delete"].map((key) => press(key))).toEqual([
		"draw",
		"move",
		"turn",
		"size",
		"loop",
		"narrower",
		"hold",
		"back",
		"delete",
	]);
	expect(press("z", { ctrlKey: true })).toBe("undo");
	expect(press("Z", { metaKey: true, shiftKey: true })).toBe("redo");
	expect(press("w")).toBeNull();
	expect(press("1", { ctrlKey: true })).toBeNull();
	const keys = GESTURES.map(({ keys, beside, tool }) => [...keys, beside, tool].join("+"));
	expect(new Set(keys).size).toBe(keys.length);
});

it("hears its numbers by their place, where a keyboard types another sign there", () => {
	const none = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
	const heard = ["1", "2", "3", "4"].map((n) => shapeKey({ ...none, key: "&", code: `Digit${n}` }));
	expect(heard).toEqual(["draw", "move", "turn", "size"]);
	expect(shapeKey({ ...none, key: "1", code: "Digit1" })).toBe("draw");
});

it("gives Show keys what the tool in hand does, once each", () => {
	const holding = { mods: [], codes: [], typed: [], buttons: 0 };
	const ask = { hand: "mouse" as const, mac: false, holding, dropping: null, typing: false };
	const said = pick(shapeGestures("draw", ask), holding, 5).hints.map(({ say }) => say);
	expect(said).toContain("Turn the view");
	expect(said).not.toContain("Delete");
	const edit = shapeGestures("edit", { ...ask, mac: true });
	expect(edit.find(({ say }) => say === "Undo")?.mods).toEqual(["meta"]);
	expect(edit.some(({ say }) => say === "Loop")).toBe(false);
});
