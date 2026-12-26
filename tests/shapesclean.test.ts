/** A line kept still at its end, made the clean shape it was meant to be: `shapes/clean.ts`, `drawing.ts` and `session.ts`. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Drawing } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { length, PEN, sub } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";
import {
	type Box,
	brush,
	camera,
	clock,
	event,
	held,
	hostOf,
	made,
	middle,
	round,
	uneven,
} from "./shapeshand.js";

beforeEach(() => {
	clock.now = 1000;
});

const FRONT = camera([0, 0, 40], [0, 0, 0]);

describe("a line kept still", () => {
	it("is a circle in the air, closed and round, by the same brush", () => {
		const line = held(hostOf([], FRONT), round(500, 400, 150));
		expect(line.clean?.name).toBe("Circle");
		const path = made(line);
		expect(path).toMatchObject({ closed: true, brush: "Silk" });
		expect(uneven(path)).toBeLessThan(1.02);
		expect(path.pts.length).toBeLessThan(26);
		for (const { p } of path.pts) expect(p[2]).toBeCloseTo(0, 6);
	});

	it("is round where it lies on a floor seen aslant", () => {
		const see = camera([0, 24, 30], [0, 0, 0]);
		const host = hostOf([{ p: [0, -1, 0], s: [200, 2, 200] }], see);
		const steep = see.back[1];
		for (const high of [steep, 1]) {
			const path = made(held(host, round(500, 400, 150, high)));
			expect(uneven(path)).toBeLessThan(1.05);
			for (const q of path.pts) {
				expect(q.p[1]).toBeGreaterThan(0);
				expect(q.p[1]).toBeLessThan(0.4);
				expect(q.n?.[1]).toBeGreaterThan(0.95);
			}
		}
	});

	it("goes over what stands on that floor", () => {
		const see = camera([0, 24, 30], [0, 0, 0]);
		const floor = { p: [0, -1, 0] as Vec, s: [200, 2, 200] as Vec };
		const step = { p: [6, 0.5, 0] as Vec, s: [6, 1, 40] as Vec };
		const path = made(held(hostOf([floor, step], see), round(500, 400, 150)));
		const on = path.pts.filter((q) => q.p[0] > 4 && q.p[0] < 8);
		expect(on.length).toBeGreaterThan(0);
		for (const q of on) expect(q.p[1]).toBeGreaterThan(0.95);
		expect(path.pts.filter((q) => q.p[0] < 0).every((q) => q.p[1] < 0.4)).toBe(true);
	});

	it("keeps the corners of a rectangle, and sides with no more points than it takes", () => {
		const at: [number, number][] = [
			[300, 300],
			[700, 305],
			[702, 500],
			[298, 497],
			[301, 303],
		];
		const line = at
			.slice(1)
			.flatMap(([x, y], i) =>
				Array.from({ length: 20 }, (_, k): [number, number] => [
					at[i][0] + ((x - at[i][0]) * k) / 19,
					at[i][1] + ((y - at[i][1]) * k) / 19,
				]),
			);
		const path = made(held(hostOf([], FRONT), line));
		expect(path.pts).toHaveLength(4);
		expect(path.pts.every((q) => q.sharp)).toBe(true);
	});

	it("follows the pen, and is even while it is asked to be", () => {
		const line = held(hostOf([], FRONT), round(500, 400, 100, 0.7));
		const clean = line.clean;
		if (!clean) throw new Error("nothing clean");
		expect(clean.name).toBe("Ellipse");
		const was = middle(made(line));
		const [x, y] = round(500, 400, 100, 0.7)[69];
		clock.now += 400;
		line.hear(event(x, y));
		// Twice as far from the middle.
		line.hear(event(500 + (x - 500) * 2, 400 + (y - 400) * 2));
		const larger = made(line);
		expect(length(sub(middle(larger), was))).toBeLessThan(0.2);
		const wide = (path: PathShape) =>
			Math.max(...path.pts.map(({ p }) => p[0])) - Math.min(...path.pts.map(({ p }) => p[0]));
		expect(wide(larger)).toBeCloseTo(20, 0);
		clean.even = true;
		expect(uneven(made(line))).toBeLessThan(1.02);
	});

	it("goes on as the hand's own line after a stop at a corner", () => {
		const line = held(hostOf([], FRONT), round(500, 400, 100).slice(0, 40));
		expect(line.clean).not.toBeNull();
		const { clientX, clientY } = line.last;
		clock.now += 60;
		line.hear(event(clientX + 12, clientY + 12));
		line.feed();
		expect(line.clean).toBeNull();
		expect(line.resting).toBe(true);
	});

	it("is left alone where that is turned off", () => {
		const pen = { ...PEN, hold: false };
		expect(held(hostOf([], FRONT), round(500, 400, 100), { pen }).clean).toBeNull();
	});

	it("takes how hard the pen pressed, the same all round", () => {
		let i = 0;
		const line = new Drawing(
			hostOf([], FRONT),
			{ brush: brush("silk"), width: 1, thick: 1 },
			() => PEN,
			"auto",
			true,
			() => clock.now,
		);
		for (const [x, y] of round(500, 400, 150)) {
			clock.now += 12;
			line.hear(event(x, y, { pointerType: "pen", pressure: 0.3 + (i++ % 20) * 0.02 }));
			line.feed();
		}
		for (let k = 0; k < 60 && !line.clean; k++) {
			clock.now += 16;
			line.rested();
		}
		const said = made(line).pts.map((q) => q.pen?.[0]);
		expect(new Set(said).size).toBe(1);
		expect(said[0]).toBeCloseTo(0.49, 1);
	});

	it("hangs a straight line for the air from post to post", () => {
		const posts: Box[] = [
			{ p: [-10, 0, 2], s: [1, 20, 1] },
			{ p: [10, 0, -3], s: [1, 20, 1] },
		];
		const from = FRONT.page([-10, 5, 2.5]);
		const to = FRONT.page([10, 5, -2.5]);
		const line = Array.from({ length: 50 }, (_, i): [number, number] => [
			from[0] + ((to[0] - from[0]) * i) / 49,
			from[1] + ((to[1] - from[1]) * i) / 49 + Math.sin(i * 0.5) * 2,
		]);
		const drawn = held(hostOf(posts, FRONT), line, { id: "lantern-string" });
		expect(drawn.clean?.name).toBe("Line");
		const { pts } = made(drawn);
		expect(length(sub(pts[0].p, [-10, 5, 2.5]))).toBeLessThan(0.2);
		expect(length(sub(pts[pts.length - 1].p, [10, 5, -2.5]))).toBeLessThan(0.2);
	});

	it("is a stack of rings that stands out of a wall", () => {
		const wall: Box = { p: [0, 0, -1], s: [200, 200, 2] };
		const line = held(hostOf([wall], FRONT), round(500, 400, 100));
		const rings = line.clean?.rings(made(line).s);
		if (!rings) throw new Error("no rings");
		const pieces = shapePieces(rings);
		expect(pieces.length).toBeGreaterThan(20);
		const deep = pieces.map(({ p }) => p[2]);
		expect(Math.min(...deep)).toBeGreaterThan(-0.6);
		expect(Math.max(...deep)).toBeGreaterThan(5);
	});
});

describe("in a session", () => {
	const empty = Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	const wall = instanceData([200, 0, 0, 0, 200, 0, 0, 0, 2, 0, 0, -1, 0xff336699, 3, 0]);
	const scene = {
		kinds: { ...empty, block: { data: wall, count: 1 } },
		translucent: empty,
	} as PlaceScene;
	let sculpture: Sculpture;
	let session: ShapesSession;
	const host = {
		scene: () => scene,
		view: () => ({ setScene: () => true, moveRows: () => true }),
		canvas: () => null,
		shot: () => null,
		without: () => undefined,
		stamp: () => "a",
		shapeRows: () => [],
		outline: () => undefined,
		capture: () => undefined,
		letGo: () => undefined,
		look: () => FRONT,
		ray: FRONT.ray,
		ground: () => null,
		grid: () => null,
		marked: () => false,
		pointing: () => undefined,
		redraw: () => undefined,
		settled: () => undefined,
		over: () => undefined,
	} as unknown as ShapesHost;

	/** Time goes on, with a frame every 16 ms. */
	const wait = async (ms: number) => {
		for (let t = 0; t < ms; t += 16) {
			vi.advanceTimersByTime(16);
			clock.now = performance.now();
			session.frame();
			// What it tells, it tells after the frame.
			await Promise.resolve();
		}
	};
	const draw = async (points: readonly [number, number][], still = 700) => {
		clock.now = performance.now();
		session.hands.down(event(...points[0], { type: "pointerdown" }));
		for (const [x, y] of points.slice(1)) {
			await wait(16);
			session.hands.move(event(x, y));
		}
		await wait(still);
	};
	const up = async ([x, y]: readonly [number, number], more = {}) => {
		session.hands.up(event(x, y, { type: "pointerup", ...more }));
		await wait(32);
	};

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
		vi.advanceTimersByTime(1000);
		sculpture = new Sculpture();
		session = new ShapesSession(sculpture, host, new BrushHand(null));
	});
	afterEach(() => {
		session.end();
		vi.useRealTimers();
	});

	it("is a step after the hand's own line, so that Undo gives that back", async () => {
		const points = round(500, 400, 100);
		await draw(points);
		expect(session.getState().said).toBe("Move to size and turn it.");
		await up(points[69]);
		const { tidy } = session.getState();
		expect(tidy).toMatchObject({ name: "Circle", closed: true, edit: false });
		expect(sculpture.shapes).toHaveLength(1);
		expect(uneven(sculpture.shapes[0] as PathShape)).toBeLessThan(1.01);
		session.tidyUndo();
		await wait(32);
		expect(session.getState().tidy).toBeNull();
		expect(sculpture.shapes).toHaveLength(1);
		expect(uneven(sculpture.shapes[0] as PathShape)).toBeGreaterThan(1.02);
		session.step("undo");
		expect(sculpture.shapes).toHaveLength(0);
	});

	it("is changed for another it may be, which is no step, until a moment is over", async () => {
		const points = round(500, 400, 100, 0.8);
		await draw(points);
		await up(points[69]);
		expect(session.getState().tidy?.name).toBe("Ellipse");
		session.tidyTo(null);
		await wait(32);
		expect(session.getState().tidy?.name).toBe("Circle");
		session.step("undo");
		session.step("redo");
		expect(uneven(sculpture.shapes[0] as PathShape)).toBeLessThan(1.01);
		await draw(points.map(([x, y]): [number, number] => [x + 5, y]));
		await up(points[69]);
		expect(session.getState().tidy).not.toBeNull();
		await wait(6200);
		expect(session.getState().tidy).toBeNull();
	});

	it("is even while another finger is down beside it", async () => {
		const points = round(500, 400, 100, 0.8);
		const touch = { pointerType: "touch" };
		clock.now = performance.now();
		session.hands.down(event(...points[0], { type: "pointerdown", ...touch }));
		for (const [x, y] of points.slice(1)) {
			await wait(16);
			session.hands.move(event(x, y, touch));
		}
		await wait(700);
		session.hands.down(event(100, 100, { type: "pointerdown", pointerId: 2, ...touch }));
		await up(points[69], touch);
		expect(session.getState().tidy?.name).toBe("Circle");
	});

	it("becomes rings, picked for Edit", async () => {
		const points = round(500, 400, 100);
		await draw(points);
		await up(points[69]);
		session.tidyRings();
		await wait(32);
		expect(sculpture.shapes.map((f) => f.type)).toEqual(["rings"]);
		expect([sculpture.tool, sculpture.pick]).toEqual(["edit", 0]);
		session.step("undo");
		expect(sculpture.shapes.map((f) => f.type)).toEqual(["path"]);
	});

	it("is only the hand's own line where the hand did not wait", async () => {
		const points = round(500, 400, 100);
		await draw(points, 60);
		await up(points[69]);
		expect(session.getState().tidy).toBeNull();
		session.step("undo");
		expect(sculpture.shapes).toHaveLength(0);
	});
});
