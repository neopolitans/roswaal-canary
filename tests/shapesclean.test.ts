/** A line kept still at its end, made the clean shape it was meant to be: `shapes/clean.ts`, `drawing.ts` and `session.ts`. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Ground, groundOf } from "../src/core/flow/drape.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Drawing, type Hit, TERRAIN } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	add,
	dot,
	length,
	PEN,
	sub,
	unit,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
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
	piece,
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

	const FLOOR: Box = { p: [0, -1, 0], s: [200, 2, 200] };
	const ABOVE = camera([0, 24, 30], [0, 0, 0]);

	it("lies over what is hardly higher than the rest", () => {
		const step: Box = { p: [6, 0.15, 0], s: [6, 0.3, 40] };
		const path = made(held(hostOf([FLOOR, step], ABOVE), round(500, 400, 150)));
		expect(path.s.lie).toBe("on");
		const on = path.pts.filter((q) => q.p[0] > 4 && q.p[0] < 8);
		expect(on.length).toBeGreaterThan(0);
		for (const q of on) expect(q.p[1]).toBeGreaterThan(0.25);
		expect(path.pts.filter((q) => q.p[0] < 0).every((q) => q.p[1] < 0.25)).toBe(true);
	});

	it.each<[string, Box[]]>([
		["a rail", [FLOOR, { p: [3, 1.2, 0], s: [0.4, 2.4, 60] }]],
		[
			"steps",
			[1, 2, 3, 4].map((i): Box => ({ p: [4 + i * 1.5, i / 2, 0], s: [1.5, i, 40] })).concat(FLOOR),
		],
		["an edge, and the open air past it", [{ p: [50, -1, 0], s: [104, 2, 200] }]],
		[
			"an edge, and ground far under it",
			[
				{ p: [50, -1, 0], s: [104, 2, 200] },
				{ p: [0, -30, 0], s: [400, 2, 400] },
			],
		],
	])("keeps its form over %s: on one plane, clear of it", (_, boxes) => {
		const line = held(hostOf(boxes, ABOVE), round(500, 400, 150, 0.8));
		const path = made(line);
		expect(path.closed).toBe(true);
		expect(uneven(path)).toBeLessThan(1.05);
		const { p, n } = path.pts[0];
		expect(n?.[1]).toBeCloseTo(1, 3);
		for (const q of path.pts) expect(q.p[1]).toBeCloseTo(p[1], 3);
		// Nothing of it is in what is there.
		const ground = groundOf(boxes.map(piece));
		for (const one of shapePieces(path)) {
			const hit = ground([one.p[0], 40, one.p[2]], [0, -1, 0], 100);
			expect(one.p[1] - one.s[2] / 2).toBeGreaterThan((hit?.p[1] ?? -99) - 0.02);
		}
		// The line as it was drawn is still laid on all of it.
		expect(line.path(true)?.s.lie).toBe("on");
	});

	it("is laid round a pillar, and on ground that rises and falls", () => {
		const pillar = Array.from({ length: 24 }, (_, i): Box & { turn: number } => ({
			p: [0, 0, 0],
			s: [1.6, 60, 12],
			turn: (i / 24) * Math.PI,
		}));
		const see = camera([0, 6, 40], [0, 0, 0]);
		const across = Array.from({ length: 50 }, (_, i): [number, number] => [
			410 + i * 3.7,
			400 + Math.sin(i * 0.4) * 2,
		]);
		const path = made(held(hostOf(pillar, see), across));
		expect(path.s.lie).toBe("on");
		for (const { p } of path.pts) expect(Math.hypot(p[0], p[2])).toBeCloseTo(6.1, 0);
		const hills = Array.from({ length: 80 }, (_, i): Box => {
			const x = i * 0.5 - 20;
			return { p: [x, Math.sin(x * 0.35) * 0.9 - 5, 0], s: [0.5, 10, 80] };
		});
		expect(made(held(hostOf(hills, ABOVE), round(500, 400, 150))).s.lie).toBe("on");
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

	it("hangs from the posts it was drawn to, made straight of a line that hung between them", () => {
		// A room: a post on either side, each with a bracket at its top that the line is tied to, and the wall behind.
		const room: Box[] = [
			{ p: [-11, 0, 0], s: [1.5, 12, 1.5] },
			{ p: [11, 0, 0], s: [1.5, 12, 1.5] },
			{ p: [-10, 5.6, 0], s: [1.5, 1, 1.5] },
			{ p: [10, 5.6, 0], s: [1.5, 1, 1.5] },
			{ p: [0, 0, -14], s: [80, 60, 1] },
		];
		for (const id of ["noren-curtain", "bunting", "lantern-string"])
			for (const tilt of [0, 0.4]) {
				const from = FRONT.page([-9.4, 5.6, 0.75]);
				const to = FRONT.page([9.4, 5.6 - tilt, 0.75]);
				const line = Array.from({ length: 60 }, (_, i): [number, number] => {
					const t = i / 59;
					const [x, y] = [0, 1].map((k) => from[k] + (to[k] - from[k]) * t);
					return [x, y + 4 * t * (1 - t) * (to[0] - from[0]) * 0.055];
				});
				const drawn = held(hostOf(room, FRONT), line, { id });
				expect(drawn.clean?.name, id).toBe("Line");
				const { pts } = made(drawn);
				// As near as a hand's width to where each end was tied, and none of it at the wall.
				const [a, b] = [pts[0].p, pts[pts.length - 1].p];
				expect(length(sub(a, [-9.4, 5.6, 0.75])), `${id}, where it begins`).toBeLessThan(0.6);
				expect(length(sub(b, [9.4, 5.6 - tilt, 0.75])), `${id}, where it ends`).toBeLessThan(0.6);
			}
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

describe("over Terrain", () => {
	/** Ground that slopes up and away, met by the hand alone and by nothing that is asked of parts. */
	const slope = (see: ReturnType<typeof camera>, to: number) => {
		const n = unit([0, 1, 0.3]);
		return {
			...hostOf([], see),
			ground: (eye: V3, dir: V3): Hit | null => {
				const down = dot(dir, n);
				const t = -dot(eye, n) / down;
				if (down >= 0 || t < 0 || add(eye, dir, t)[2] < -to) return null;
				return { t, normal: n, id: TERRAIN };
			},
		};
	};

	it("looks along a ray and not through the whole box round it", () => {
		const see = camera([30, 16, 60], [-20, 0, -40]);
		const began = performance.now();
		const line = held(slope(see, 60), round(500, 420, 180, 0.7));
		// It took 19 seconds: a ray of 4,000 studs that slants has a box of millions of cubes round it.
		expect(performance.now() - began).toBeLessThan(3000);
		expect(line.path(true)?.pts.length).toBeGreaterThan(3);
	});

	it("finds the same place as asking every one it has met", () => {
		const see = camera([30, 16, 60], [-20, 0, -40]);
		const line = held(slope(see, 200), round(500, 420, 180, 0.7), { still: false });
		type Place = { p: Vec; n: Vec };
		const { patches } = line as unknown as {
			patches: { ground: Ground; places: Place[]; wide: number };
		};
		const { ground: earth, places, wide } = patches;
		// The near ones are walked to, and a far ray is asked of the list.
		const NEAR = 90;
		expect(places.length).toBeGreaterThan(NEAR / wide);
		expect(places.length).toBeLessThan(4000 / wide);
		let found = 0;
		for (const { p } of [...places])
			for (const off of [0, 0.4, -0.7, 1.6]) {
				const from: Vec = [see.eye[0] + off, see.eye[1], see.eye[2] - off];
				const way = unit(sub(add(p, [off * wide, 0, 0]), from));
				for (const far of [NEAR, 4000]) {
					let least = far;
					for (const one of places) {
						const t = dot(sub(one.p, from), one.n) / dot(way, one.n);
						if (t >= 0 && t < least && length(sub(add(from, way, t), one.p)) <= wide) least = t;
					}
					const hit = earth(from, way, far);
					if (least === far) expect(hit).toBeNull();
					else expect(length(sub(hit?.p ?? from, from))).toBeCloseTo(least, 5);
					if (least < NEAR) found++;
				}
			}
		expect(found).toBeGreaterThan(100);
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
