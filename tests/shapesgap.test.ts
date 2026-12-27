/** Lines drawn over what one can see through -- a railing, a fence, a lattice -- with more behind it: `shapes/feel.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import { tipCopies } from "../src/core/flow/paths.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import type { Hit, LineHost } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { type Felt, isParted, startsOn } from "../src/extensions/placeEditor/app/shapes/feel.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { dot, sub, unit, type V3 } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";
import { type Box, camera, clock, event, held, hostOf } from "./shapeshand.js";

const see = camera([4, 14, 34], [0, 10, 0]);
const row = (from: number, to: number, by: number, of: (at: number) => Box): Box[] => {
	const out: Box[] = [];
	for (let at = from; at <= to; at += by) out.push(of(at));
	return out;
};
/** Stairs up a hill, 40 studs behind what is drawn over. */
const STAIRS = row(-20, 40, 2, (y): Box => ({ p: [0, y, -40 - y], s: [200, 2, 6] }));
const RAILING: Box[] = [
	{ p: [0, 12, 0], s: [40, 0.5, 0.5] },
	{ p: [0, 8, 0], s: [40, 0.5, 0.5] },
	...row(-20, 20, 2.5, (x): Box => ({ p: [x, 10, 0], s: [0.4, 4, 0.4] })),
	...STAIRS,
];
const FENCE: Box[] = [
	...row(-20, 20, 1.5, (x): Box => ({ p: [x, 8, 0], s: [0.3, 16, 0.3] })),
	...STAIRS,
];
const LATTICE: Box[] = [
	...row(-20, 20, 1.6, (x): Box => ({ p: [x, 10, 0], s: [0.15, 24, 0.15] })),
	...row(0, 22, 1.6, (y): Box => ({ p: [0, y, 0], s: [40, 0.15, 0.15] })),
	...STAIRS,
];
const deep = (p: readonly number[]) => -dot(sub(p as Vec, see.eye), see.back);
function host(boxes: readonly Box[], last?: Vec): LineHost {
	const own = hostOf(boxes, see);
	return {
		...own,
		feel: (eye, dirs) => dirs.map((dir) => own.ground(eye, dir)),
		last: (x, y) => {
			if (!last) return null;
			const [u, v] = see.page(last);
			return { p: last, off: Math.hypot(u - x, v - y) };
		},
	};
}
/** How far each point of a line from `a` to `b`, places as they are seen, is behind the flat the fence stands in. */
function behind(on: LineHost, id: string, a: Vec, b: Vec, steps = 50) {
	const [from, to] = [see.page(a), see.page(b)];
	const points = Array.from({ length: steps }, (_, i): [number, number] => [
		from[0] + ((to[0] - from[0]) * i) / (steps - 1),
		from[1] + ((to[1] - from[1]) * i) / (steps - 1),
	]);
	const path = held(on, points, { id, still: false }).path(true);
	if (path?.type !== "path") throw new Error("nothing drawn");
	return path.pts.map(({ p }) => -p[2]);
}

beforeEach(() => {
	clock.now = 1000;
});

describe("a line drawn over what one can see through", () => {
	it.each([
		["a railing", RAILING],
		["a fence", FENCE],
		["a lattice", LATTICE],
	])("is on %s, wherever it is begun", (_, boxes) => {
		for (const id of ["torn-cloth", "silk", "quilt"])
			for (let x = -6; x < 6; x += 0.74)
				for (const far of behind(host(boxes), id, [x, 11, 0], [x + 0.6, 9, 0]))
					expect(far, `${id} from ${x}`).toBeLessThan(4);
	});
	it("does not go through with a hand that is quick", () => {
		for (const steps of [3, 4, 6, 9])
			for (let x = -8; x < 0; x += 0.61)
				for (const far of behind(host(RAILING), "silk", [x, 10, 0], [x + 9, 10.4, 0], steps))
					expect(far, `${steps} from ${x}`).toBeLessThan(3);
	});
	it("goes on what is behind, well clear of it", () => {
		for (const far of behind(host(RAILING), "silk", [0, 22, -60], [8, 23, -60]))
			expect(far).toBeGreaterThan(30);
	});
	it("goes through a gap that is wide for the brush, but beside a line on this side of it", () => {
		const POSTS: Box[] = [
			{ p: [-2, 10, 0], s: [0.4, 30, 0.4] },
			{ p: [1.4, 10, 0], s: [0.4, 30, 0.4] },
			...STAIRS,
		];
		const [a, b]: Vec[] = [
			[-0.4, 10, 0],
			[-0.3, 9, 0],
		];
		for (const far of behind(host(POSTS), "hemp-rope", a, b)) expect(far).toBeGreaterThan(30);
		for (const far of behind(host(POSTS, [-1.6, 10, 0.3]), "silk", a, b))
			expect(far).toBeLessThan(3);
	});
	it("goes on behind it, beside a line that is there", () => {
		const own = host(RAILING);
		const [x, y] = see.page([0.8, 10, 0]);
		const dir = see.ray(x, y);
		const there = own.ground(see.eye, dir)?.t ?? 0;
		const last: Vec = [0, 1, 2].map((q) => see.eye[q] + dir[q] * there) as Vec;
		expect(deep(last)).toBeGreaterThan(deep([0, 10, 0]) + 30);
		for (const far of behind(host(RAILING, last), "torn-cloth", [0.8, 10, 0], [1, 9.8, 0]).slice(
			0,
			2,
		))
			expect(far).toBeGreaterThan(30);
	});
});

describe("what finds its place by itself", () => {
	const FLOOR: Box = { p: [0, 0, 0], s: [60, 1, 60] };
	/** Joists 4 apart and a stud deep, under a ceiling at 14. */
	const JOISTS: Box[] = [
		FLOOR,
		{ p: [0, 14.5, -4], s: [44, 1, 20] },
		...row(-20, 20, 4, (x): Box => ({ p: [x, 13.5, -4], s: [0.6, 1, 20] })),
	];
	const under = camera([3, 4, 24], [0, 10, -3]);
	function drawn(id: string, from: number, steps: number) {
		const own = hostOf(JOISTS, under);
		const on: LineHost = { ...own, feel: (eye, dirs) => dirs.map((dir) => own.ground(eye, dir)) };
		const [a, b] = [under.page([from, 13.5, -4]), under.page([from + 15, 13.5, -4])];
		const points = Array.from({ length: steps }, (_, i): [number, number] => [
			a[0] + ((b[0] - a[0]) * i) / (steps - 1),
			a[1] + ((b[1] - a[1]) * i) / (steps - 1),
		]);
		const path = held(on, points, { id, still: false }).path(true);
		if (path?.type !== "path") throw new Error("nothing drawn");
		return path;
	}
	it("hangs in one row under a ceiling, hollows and beams alike, wherever it is begun and however quick", () => {
		for (const id of ["lanterns", "shop-signs"])
			for (const steps of [12, 25, 60])
				for (let from = -9; from < -5; from += 0.7) {
					const path = drawn(id, from, steps);
					const { long = 0, vary = 0 } = path.s.hang ?? {};
					const high = tipCopies(path).map(({ hangs }) => hangs?.head[1] ?? 0);
					const what = `${id} from ${from}, ${steps}`;
					expect(high.length, what).toBeGreaterThan(4);
					expect(Math.max(...high) - Math.min(...high), what).toBeLessThan(long * vary + 0.15);
				}
	});
	it("holds what hangs to a railing all the same: what is behind that is no ceiling", () => {
		for (const id of ["lanterns", "bunting"])
			for (let x = -6; x < 0; x += 0.61)
				expect(behind(host(RAILING), id, [x, 10, 0], [x + 8, 10, 0])[0], id).toBeLessThan(4);
	});
	it("puts loose things exactly there: foam on the water between two rocks", () => {
		const cam = camera([0, 14, 40], [0, 0, 0]);
		const rocks: Box[] = [
			{ p: [0, -1, 0], s: [400, 2, 400] },
			{ p: [-1.6, 2, 12], s: [1.4, 8, 2] },
			{ p: [1.6, 2, 12], s: [1.4, 8, 2] },
		];
		const own = hostOf(rocks, cam);
		const on: LineHost = { ...own, feel: (eye, dirs) => dirs.map((dir) => own.ground(eye, dir)) };
		const [x, y] = cam.page([0, 0, 4]);
		const points = Array.from({ length: 12 }, (_, i): [number, number] => [x, y - i * 6]);
		const first = (id: string) => {
			const path = held(on, points, { id, still: false }).path(true);
			return path?.type === "path" ? path.pts[0].p[2] : Number.NaN;
		};
		expect(first("foam")).toBeCloseTo(4, 0);
		expect(first("silk")).toBeGreaterThan(11);
	});
});

it("begins on nothing one-sided further off than right beside the tip", () => {
	const hit = (t: number): Hit => ({ t, normal: [0, 0, 1], id: 1 });
	const none = Array.from({ length: 14 }, () => null);
	const wall = none.map((_, i) => (i > 3 ? hit(10) : null));
	const felt: Felt = {
		...{
			near: [hit(100)],
			deep: (t) => t,
			broad: () => 40,
			any: 24,
			place: () => false,
			last: null,
		},
		ways: [wall, wall, none, none, none, none, none, none],
	};
	expect(startsOn(felt, hit(100))?.t).toBe(100);
	// Half of a brush that wide would be behind it.
	expect(startsOn({ ...felt, broad: () => 70 }, hit(100))?.t).toBe(10);
	expect(startsOn({ ...felt, last: 10 }, hit(100))?.t).toBe(10);
	expect(startsOn({ ...felt, last: 100 }, hit(100))?.t).toBe(100);
	expect(
		startsOn({ ...felt, ways: [wall, none, none, none, wall, none, none, none] }, null)?.t,
	).toBe(10);
});

it("a floor seen from low over it, and stairs, are not parted; a wall's edge is", () => {
	const of = (boxes: Box[], eye: Vec, at: Vec) => {
		const cam = camera(eye, at);
		const own = hostOf(boxes, cam);
		const ask = (x: number, y: number) => {
			const dir = cam.ray(x, y);
			const hit = own.ground(cam.eye, dir);
			const p = hit && (cam.eye.map((c, q) => c + dir[q] * hit.t) as V3);
			return hit && p && { far: hit.t, n: hit.normal, p };
		};
		return (a: Vec, b: Vec) => isParted(ask, cam.page(a), cam.page(b));
	};
	const floor = of([{ p: [0, -1, 0], s: [2000, 2, 2000] }], [0, 5, 0], [0, 4, -100]);
	expect(floor([0, 0, -30], [4, 0, -400])).toBe(false);
	const stairs = of([...STAIRS], [0, 30, 40], [0, 10, -40]);
	expect(stairs([0, 0, -36], [5, 30, -66])).toBe(false);
	const wall = of(
		[
			{ p: [-10, 5, 0], s: [20, 10, 1] },
			{ p: [0, 0, -80], s: [400, 400, 1] },
		],
		[0, 5, 40],
		[0, 5, 0],
	);
	expect(wall([-1, 5, 0], [3, 5, 0])).toBe(true);
});

describe("a stroke that lands far behind the one beside it", () => {
	function open(boxes: readonly Box[]) {
		const none = () =>
			Object.fromEntries(
				SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
			) as PlaceScene["kinds"];
		const rows = boxes.flatMap(({ p, s }, i) => [
			...[s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]],
			...[...p, 0xff336699, i + 1, 0],
		]);
		const scene = {
			kinds: { ...none(), block: { data: instanceData(rows), count: boxes.length } },
			translucent: none(),
			...{ centre: [0, 0, 0], radius: 10, transparent: 0 },
		} as PlaceScene;
		const step = (u: number, v: number) => unit(sub(see.ray(u, v), see.ray(500, 400)));
		const shot = {
			...{ eye: see.eye, forward: see.back.map((v) => -v), right: step(501, 400) },
			...{ up: step(500, 399), tan: 0.5, width: 1000, height: 800 },
		};
		const nothing = () => undefined;
		const host = {
			scene: () => scene,
			view: () => ({ setScene: () => true, moveRows: () => true }),
			...{ canvas: () => null, shot: () => shot, look: () => see, ray: see.ray, grid: () => null },
			...{ marked: () => false, stamp: () => "s1", shapeRows: () => [], ground: () => null },
			...{ without: nothing, outline: nothing, pointing: nothing, redraw: nothing },
			...{ letGo: nothing, capture: nothing, settled: nothing },
		} as unknown as ShapesHost;
		const sculpture = new Sculpture();
		const session = new ShapesSession(sculpture, host, new BrushHand(null));
		session.takeBrush("hemp-rope");
		const stroke = (a: Vec, b: Vec) => {
			const [from, to] = [see.page(a), see.page(b)];
			const { hands } = session;
			hands.down(event(...from, { type: "pointerdown" }));
			for (let i = 1; i <= 20; i++) {
				clock.now += 12;
				const at = [0, 1].map((q) => from[q] + ((to[q] - from[q]) * i) / 20);
				hands.move(event(at[0], at[1]));
				session.frame();
			}
			hands.up(event(...to, { type: "pointerup" }));
			session.frame();
			return session.getState().said;
		};
		return { session, sculpture, stroke };
	}
	const WALL: Box = { p: [-20, 10, 0], s: [40, 40, 1] };

	it("is said, once, with what takes it back", () => {
		const { session, sculpture, stroke } = open([WALL, { p: [0, 0, -60], s: [900, 900, 2] }]);
		expect(stroke([-4, 10, 0.5], [-1.5, 10, 0.5])).toBe(null);
		expect(stroke([1.3, 9, 0.5], [6, 9, 0.5])).toMatch(
			/^60 studs behind the last one\. Undo takes it back\.$/,
		);
		expect(sculpture.shapes).toHaveLength(2);
		// The next beside that is where it is.
		session.say("", 0);
		expect(stroke([1.5, 7, 0.5], [6, 7, 0.5])).not.toMatch(/behind/);
		session.end();
	});
	it("is not said of one that is as far off along the ground, or elsewhere in the view", () => {
		const floor = open([{ p: [0, 0, 0], s: [900, 1, 900] }]);
		expect(floor.stroke([-4, 0.5, 0], [0, 0.5, 0])).toBe(null);
		expect(floor.stroke([-1, 0.5, -12], [5, 0.5, -30])).toBe(null);
		floor.session.end();
		const far = open([WALL, { p: [0, 0, -60], s: [900, 900, 2] }]);
		far.stroke([-12, 10, 0.5], [-9, 10, 0.5]);
		expect(far.stroke([8, 9, 0.5], [11, 9, 0.5])).toBe(null);
		far.session.end();
	});
});
