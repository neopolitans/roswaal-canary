/** The points of a line, by hand: put down one by one, and picked, pulled and drawn over once they are there. */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { PATH_STYLE, type PathShape, readRecipe, type Vec } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { packRecipe, unpackRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { shapeGestures } from "../src/extensions/placeEditor/app/shapes/gestures.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	apart,
	pointPut,
	pointTaken,
} from "../src/extensions/placeEditor/app/shapes/linePoints.js";
import {
	lineThrough,
	lowsOf,
	seenPlaces,
	shownPoints,
} from "../src/extensions/placeEditor/app/shapes/picking.js";
import { without } from "../src/extensions/placeEditor/app/shapes/rub.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapeBack,
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { cross, dot, length, sub, unit } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import type { ViewShot } from "../src/extensions/placeEditor/app/viewport/marquee.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { tidy } from "./flowshapes.js";
import { type Box, camera, clock, event } from "./shapeshand.js";

const see = camera([0, 14, 60], [0, 10, 0]);
/** Two posts and a shorter one between them, and a floor. */
const BOXES: Box[] = [
	...[-14, 14].map((x): Box => ({ p: [x, 10, 0], s: [1.6, 20, 1.6] })),
	{ p: [0, 4.5, 0], s: [1.6, 9, 1.6] },
	{ p: [0, -1, 0], s: [200, 2, 200] },
];
const none = () =>
	Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
const scene = (() => {
	const data = new Float32Array(BOXES.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	BOXES.forEach(({ p, s }, i) => {
		data.set([s[0], 0, 0, 0, s[1], 0, 0, 0, s[2], ...p], i * SCENE_STRIDE);
		words[i * SCENE_STRIDE + 13] = i;
	});
	return {
		kinds: { ...none(), block: { data, count: BOXES.length } },
		translucent: none(),
	} as unknown as PlaceScene;
})();
const forward = unit(sub([0, 0, 0], see.back));
const right = unit(cross([0, 1, 0], see.back));
const shot = {
	eye: see.eye,
	forward,
	right,
	up: cross(see.back, right),
	tan: 0.5,
	width: 1000,
	height: 800,
} as unknown as ViewShot;

/** A canvas that is drawn on and never looked at: where the marks are is what is asked. */
const paper = () => ({
	style: {},
	setAttribute: () => undefined,
	remove: () => undefined,
	getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }),
});
const canvas = {
	parentElement: { append: () => undefined },
	clientWidth: 1000,
	clientHeight: 800,
	getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
};

/** The Models in the place, and what Terrain answers a tap with. */
let models: Map<number, ShapeBack>;
let earth: () => Promise<null> | null;
let session: ShapesSession;
let sculpture: Sculpture;
beforeEach(() => {
	clock.now = 1000;
	models = new Map();
	earth = () => null;
	vi.stubGlobal("document", { createElement: paper });
	vi.stubGlobal("devicePixelRatio", 1);
	vi.spyOn(performance, "now").mockImplementation(() => clock.now);
	const host = {
		look: () => see,
		ray: see.ray,
		grid: () => null,
		scene: () => scene,
		view: () => null,
		canvas: () => canvas,
		shot: () => shot,
		shapeRows: () => [...models.keys()],
		read: async (rows: readonly number[]) => rows.map((row) => models.get(row) ?? null),
		nameOf: () => "Line",
		madeAt: () => -1,
		ground: () => earth(),
		without: () => undefined,
		stamp: () => "a",
		marked: () => true,
		pointing: () => undefined,
		outline: () => undefined,
		settled: () => undefined,
		capture: () => undefined,
		letGo: () => undefined,
		onStick: () => false,
		redraw: () => undefined,
		world: () => false,
		gizmoSize: () => 1,
		snap: () => ({ move: 0, rotate: 0 }),
		steps: () => ({ move: 1, rotate: 0.1 }),
	} as unknown as ShapesHost;
	sculpture = new Sculpture();
	session = new ShapesSession(sculpture, host, new BrushHand(null));
});

afterAll(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const PEN = { pointerType: "pen" } as const;
const press = (at: readonly number[], more: Partial<HandEvent> = PEN) =>
	session.hands.down(event(at[0], at[1], { type: "pointerdown", ...more }));
const lift = (at: readonly number[], more: Partial<HandEvent> = PEN) =>
	session.hands.up(event(at[0], at[1], { type: "pointerup", buttons: 0, ...more }));
const goes = (at: readonly number[], more: Partial<HandEvent> = PEN) => {
	clock.now += 12;
	session.hands.move(event(at[0], at[1], more));
	session.frame();
};
async function tap(at: readonly number[], more: Partial<HandEvent> = PEN) {
	press(at, more);
	clock.now += 40;
	lift(at, more);
	await Promise.resolve();
	await Promise.resolve();
	session.frame();
	clock.now += 500;
}
const drags = (...way: (readonly number[])[]) => {
	press(way[0]);
	session.frame();
	for (let k = 1; k < way.length; k++)
		for (let i = 1; i <= 24; i++)
			goes([0, 1].map((q) => way[k - 1][q] + ((way[k][q] - way[k - 1][q]) * i) / 24));
	lift(way[way.length - 1]);
	session.frame();
};
/** What the bars are told, once they are. */
const told = () => {
	(session as unknown as { tell: () => void }).tell();
	return session.getState();
};
const post = (x: number, y: number) => see.page([x, y, 0.8]);
const line = () => sculpture.shapes.at(-1) as PathShape;

describe("taps with a line's brush in hand", () => {
	it("put a string from post to post, a step each, and Undo takes one point back", async () => {
		session.brushes.take("lantern-string");
		await tap(post(-14, 16));
		expect(sculpture.shapes).toHaveLength(0);
		await tap(post(0, 8));
		expect(sculpture.shapes).toHaveLength(1);
		await tap(post(14, 16));
		expect(sculpture.shapes).toHaveLength(1);
		const [a, b] = [line().pts[0].p, line().pts.at(-1)?.p as Vec];
		expect(length(sub(a, [-14, 16, 0.8]))).toBeLessThan(1);
		expect(length(sub(b, [14, 16, 0.8]))).toBeLessThan(1);
		// It hangs from the one in the middle, too.
		expect(line().pts.some(({ p, sharp }) => sharp && Math.abs(p[0]) < 1)).toBe(true);
		session.step("undo");
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(0, 0);
		session.step("redo");
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
		for (let i = 0; i < 2; i++) session.step("undo");
		expect(sculpture.shapes).toHaveLength(0);
		// One is there still, and the next goes on from it.
		await tap(post(0, 7));
		expect(sculpture.shapes).toHaveLength(1);
		for (let i = 0; i < 2; i++) session.step("undo");
		expect(told().waits).toBe(false);
	});
	it("end at a tap on the last, with Enter and with Esc, and close at a tap on the first", async () => {
		session.brushes.take("silk");
		const at = [see.page([-10, 0, 20]), see.page([10, 0, 20]), see.page([0, 0, 4])];
		for (const one of at) await tap(one);
		await tap(at[0]);
		expect(line().closed).toBe(true);
		const ends = [
			() => tap(see.page([12, 0, 26])),
			() => session.enter(),
			() => session.letGo(),
			() => session.tool("draw"),
		];
		for (const end of ends) {
			await tap(see.page([-10, 0, 30]));
			await tap(see.page([12, 0, 26]));
			const n = sculpture.shapes.length;
			await end();
			// The next tap is the first of another.
			await tap(see.page([0, 0, 34]));
			expect(sculpture.shapes).toHaveLength(n);
			session.letGo();
		}
	});
	it("never cost anybody a line that is drawn", async () => {
		session.brushes.take("silk");
		await tap(see.page([-10, 0, 20]));
		drags(see.page([-8, 0, 30]), see.page([8, 0, 30]));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts[0].p[0]).toBeCloseTo(-8, 0);
	});
});

describe("taps with a brush of loose things", () => {
	const floor = (x: number, z: number) => see.page([x, 0, z]);
	it("are dabs, all of one shape and an Undo each, with nothing between them", async () => {
		session.brushes.take("foam");
		const at = [floor(-10, 20), floor(8, 24), floor(0, 34)];
		for (const [i, one] of at.entries()) {
			await tap(one);
			expect(sculpture.shapes).toHaveLength(1);
			expect(line()).toMatchObject({ dabs: true, brush: "Foam" });
			expect(line().pts).toHaveLength(i + 1);
		}
		const [a, b] = line().pts;
		expect(length(sub(a.p, [-10, 0, 20]))).toBeLessThan(0.6);
		const far = shapePieces(line()).map(({ p }) =>
			Math.min(...line().pts.map((q) => length(sub(p, q.p)))),
		);
		expect(Math.max(...far)).toBeLessThan(length(sub(a.p, b.p)) / 3);
		expect(told().points).toBe(3);
		session.step("undo");
		expect(line().pts).toHaveLength(2);
		session.step("redo");
		expect(line().pts).toHaveLength(3);
		for (let i = 0; i < 3; i++) session.step("undo");
		expect(sculpture.shapes).toHaveLength(0);
		expect(told().waits).toBe(false);
	});
	it("go on as quickly as a hand taps, on the same spot too, till Enter", async () => {
		session.brushes.take("petals");
		for (let i = 0; i < 4; i++) {
			await tap(floor(2, 25));
			clock.now -= 430;
		}
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts).toHaveLength(4);
		session.enter();
		await tap(floor(2, 25));
		expect(sculpture.shapes).toHaveLength(2);
		// A line that is drawn is a line still, and a shape of its own.
		drags(floor(-8, 30), floor(8, 30));
		expect(sculpture.shapes).toHaveLength(3);
		expect(line().dabs).toBeUndefined();
	});
	it("are rubbed out one by one, and are the same once they are read back", async () => {
		session.brushes.take("foam");
		for (const x of [-12, 0, 12]) await tap(floor(x, 24));
		session.enter();
		const f = line();
		const back = readRecipe(packRecipe({ v: 1, ...f }) ?? "").shape;
		expect(back).toEqual(tidy(f));
		expect(readFlow(flowModel(f, "Foam 1"))).toMatchObject({ same: true, remakes: true });
		expect(fitted(f).pts).toHaveLength(3);
		const [left] = without(f, [[0.4, 0.6]]);
		expect(left.pts.map(({ p }) => Math.round(p[0] / 12))).toEqual([-1, 1]);
		expect(without(f, [[0, 1]])).toEqual([]);
		expect(readRecipe({ ...f, dabs: undefined, pts: f.pts.slice(0, 1) }).shape).toBeUndefined();
		expect(shapePieces({ ...f, pts: f.pts.slice(0, 1) }).length).toBeGreaterThan(4);
	});
	it("are said to be dabs at the hand, and points where they are points", () => {
		const holding = {
			mods: new Set<never>(),
			codes: new Set<string>(),
			typed: new Set<string>(),
			buttons: 0,
		};
		const ask = {
			hand: "pen" as const,
			mac: false,
			holding,
			dropping: null,
			typing: false,
		} as never;
		const says = (points: number, dabs: boolean) =>
			shapeGestures("draw", ask, true, points, dabs).map(({ say }) => say);
		expect(says(0, true)).toContain("Put a dab");
		expect(says(0, false)).toContain("Set points");
		expect(says(2, true)).toEqual(expect.arrayContaining(["Another dab", "A dab back"]));
		expect(says(2, true)).not.toContain("The next point");
	});
	it("are of the brushes that are of loose things, and of no line, cloth or fence", () => {
		const all = OWN_BRUSHES.flatMap(({ brushes }) => brushes);
		const names = all.filter(({ dabs }) => dabs).map(({ name }) => name);
		expect(names).toHaveLength(16);
		expect(all.filter(({ dabs, s, folds }) => dabs && (s.hang || s.sag || folds))).toEqual([]);
		// Each is a patch by itself: no more pieces than a stroke, and near where it is put.
		for (const brush of all.filter(({ dabs }) => dabs)) {
			const f = tidy({
				type: "path",
				dabs: true,
				pts: [{ p: [0, 0, 0], n: [0, 1, 0] }],
				face: [0, 1, 0],
				seed: 7,
				brush: brush.name,
				s: brush.s,
			}) as PathShape;
			const pieces = shapePieces(f);
			expect(pieces.length, brush.name).toBeGreaterThan(1);
			expect(pieces.length, brush.name).toBeLessThan(150);
		}
	});
});

describe("the end of a line there is", () => {
	const settled = async () => {
		for (let i = 0; i < 4; i++) await Promise.resolve();
		session.frame();
	};
	const string = async () => {
		session.brushes.take("lantern-string");
		await tap(post(-14, 16));
		await tap(post(0, 8));
		session.enter();
		return line();
	};
	it("goes on with taps: the same line, a step each, held where it was", async () => {
		const was = await string();
		await tap(post(0, 8));
		expect(line()).toBe(was);
		expect(told().points).toBe(1);
		await tap(post(14, 16));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts[0].p).toEqual(was.pts[0].p);
		expect(line().pts.some(({ p, sharp }) => sharp && Math.abs(p[0]) < 1)).toBe(true);
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
		session.step("undo");
		expect(line()).toEqual(was);
		session.step("redo");
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
		session.enter();
		// From its start as well, and that is one more line of the same.
		await tap(post(-14, 16));
		await tap(see.page([-6, 0, 20]));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts[0].p[0]).toBeCloseTo(-6, 0);
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
	});
	it("goes on with a stroke, and not for another brush", async () => {
		const was = await string();
		const [x, y] = post(0, 8);
		drags([x + 6, y - 4], [x + 100, y + 40], post(14, 16));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts.length).toBeGreaterThan(was.pts.length);
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
		session.step("undo");
		expect(line()).toEqual(was);
		session.brushes.take("bunting");
		drags([x, y], [x + 100, y + 40], post(14, 16));
		expect(sculpture.shapes).toHaveLength(2);
		expect(sculpture.shapes[0]).toEqual(was);
	});
	it.each(["taps", "a stroke"])(
		"goes on with %s where the line is in the place, which one undo gives back",
		async (by) => {
			const shape = await string();
			sculpture.open([], -1);
			models.set(7, { shape, same: true, changes: [], collide: false });
			models.set(9, {
				shape: {
					...shape,
					pts: shape.pts.map(({ p, ...q }) => ({ ...q, p: [p[0], p[1] - 4, p[2]] as Vec })),
				},
				same: false,
				changes: ["1 part was moved"],
				collide: true,
			});
			session.placeDrawn();
			// Another version of the place, so that it is read.
			const { host } = session as unknown as { host: { stamp: () => string } };
			host.stamp = () => "b";
			session.frame();
			await settled();
			if (by === "taps") {
				await tap(post(0, 8));
				expect(sculpture.shapes).toHaveLength(0);
				await tap(post(14, 16));
			} else drags(post(0, 8), post(14, 16));
			expect(sculpture.shapes).toHaveLength(1);
			expect(sculpture.opened.map(({ row }) => row)).toEqual([7]);
			expect(line().pts.at(-1)?.p[0]).toBeCloseTo(14, 0);
			expect(sculpture.waits).toBe(true);
			session.step("undo");
			expect(sculpture.shapes).toHaveLength(0);
			expect(sculpture.opened).toHaveLength(0);
			expect(told().waits).toBe(false);
		},
	);
	it("of one that was changed by hand in the place is not gone on with", async () => {
		const shape = await string();
		sculpture.open([], -1);
		models.set(7, { shape, same: false, changes: ["1 part was moved"], collide: true });
		(session as unknown as { host: { stamp: () => string } }).host.stamp = () => "b";
		session.frame();
		await settled();
		await tap(post(0, 8));
		await tap(post(14, 16));
		expect(sculpture.opened).toHaveLength(0);
	});
});

describe("the last point of a line put down by taps", () => {
	const two = async () => {
		session.brushes.take("silk");
		await tap(see.page([-10, 0, 30]));
		await tap(see.page([12, 0, 26]));
	};
	/** What is shown at the pen, and is no part of the line. */
	const hanging = () => (session as unknown as { live: unknown }).live;
	const hovers = (at: readonly number[] | null) => {
		clock.now += 12;
		if (at) session.hands.move(event(at[0], at[1], { ...PEN, buttons: 0 }));
		else session.hands.leave(event(0, 0, { ...PEN, buttons: 0 }));
		session.frame();
	};
	it.each([false, true])(
		"is put, and is the last, by two taps there: with Terrain asked %s",
		async (slow) => {
			let answer: (() => void)[] = [];
			if (slow) earth = () => new Promise((done) => answer.push(() => done(null)));
			const answers = async () => {
				for (let i = 0; i < 6; i++) {
					for (const one of answer.splice(0)) one();
					await Promise.resolve();
				}
			};
			session.brushes.take("silk");
			await tap(see.page([-10, 0, 30]));
			await answers();
			const [x, y] = see.page([12, 0, 26]);
			for (const by of [0, 6]) {
				press([x + by, y]);
				clock.now += 40;
				lift([x + by, y]);
				clock.now += 120;
			}
			await answers();
			answer = [];
			expect(line().pts.at(-1)?.p[0]).toBeCloseTo(12, 0);
			expect(told().points).toBe(0);
			expect(sculpture.shapes).toHaveLength(1);
		},
	);
	it("has the next stretch at the pen, but over itself, away from the view and in another tool", async () => {
		await two();
		const was = line();
		const ways = [
			() => hovers(see.page([12, 0, 26])),
			() => hovers(null),
			() => session.tool("rub"),
		];
		for (const away of ways) {
			hovers(see.page([0, 0, 40]));
			expect(hanging()).not.toBeNull();
			away();
			session.frame();
			expect(hanging()).toBeNull();
			expect(line()).toBe(was);
		}
		expect(told().points).toBe(0);
	});
	it("is put by a pen that slides a little as it touches, and ended by one", async () => {
		await two();
		const n = line().pts.length;
		const at = see.page([10, 0, 8]);
		const dab = async () => {
			press(at);
			for (const by of [4, 9]) goes([at[0] + by, at[1]]);
			lift([at[0] + 9, at[1]]);
			await Promise.resolve();
			session.frame();
			clock.now += 100;
		};
		await dab();
		expect(told().points).toBe(3);
		expect(line().pts.length).toBeGreaterThan(n);
		const put = line();
		await dab();
		expect(told().points).toBe(0);
		expect(line()).toEqual(put);
	});
	it("is where a hand that draws goes on from, and the taps after it", async () => {
		await two();
		const was = line();
		drags(see.page([14, 0, 20]), see.page([10, 0, 8]));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts.at(-1)?.p[2]).toBeCloseTo(8, 0);
		const drawn = line();
		await tap(see.page([-8, 0, 8]));
		expect(sculpture.shapes).toHaveLength(1);
		expect(line().pts.at(-1)?.p[0]).toBeCloseTo(-8, 0);
		session.step("undo");
		expect(line()).toEqual(drawn);
		session.step("undo");
		expect(line()).toEqual(was);
		session.step("redo");
		expect(line()).toEqual(drawn);
	});
	it("goes on in Edit from the plus beyond an end, by a drag or by taps, and it is Edit again after", async () => {
		await two();
		session.tool("edit");
		session.frame();
		const was = line();
		// 44 pixels beyond it, the way it is seen to leave.
		const seen = lineThrough(was).map((p) => see.page(p));
		const end = seen[seen.length - 1];
		const off = ([x, y]: readonly number[]) => Math.hypot(end[0] - x, end[1] - y);
		const near = [...seen].reverse().find((one) => off(one) > 24) as [number, number];
		const plus = [0, 1].map((q) => end[q] + ((end[q] - near[q]) / off(near)) * 44);
		drags(plus, see.page([10, 0, 8]));
		expect(sculpture.tool).toBe("edit");
		expect(line().pts[0].p).toEqual(was.pts[0].p);
		expect(line().pts.at(-1)?.p[2]).toBeCloseTo(8, 0);
		session.step("undo");
		session.frame();
		await tap(plus);
		expect(line()).toEqual(was);
		await tap(see.page([10, 0, 8]));
		expect(line().pts.at(-1)?.p[2]).toBeCloseTo(8, 0);
		session.enter();
		expect(sculpture.tool).toBe("edit");
		expect(sculpture.pick).toBe(0);
		// An end itself is moved by a drag, as ever.
		session.frame();
		const at = see.page(line().pts[0].p);
		drags(at, [at[0] - 40, at[1]]);
		expect(length(sub(line().pts[0].p, was.pts[0].p))).toBeGreaterThan(1);
	});
});

describe("a point put on a line, and taken away", () => {
	const FORMS: Record<string, Vec[]> = {
		"two points": [
			[0, 0, 0],
			[20, 3, 0],
		],
		three: [
			[0, 0, 0],
			[10, 10, 0],
			[20, 0, 0],
		],
		"four, not evenly": [
			[0, 0, 0],
			[2, 3, 0],
			[30, 3, 0],
			[31, 9, 0],
		],
		"a hand's": Array.from({ length: 30 }, (_, i) => [i * 1.2, Math.sin(i * 0.4) * 5, 0] as Vec),
	};
	const cases = Object.keys(FORMS).flatMap((form) =>
		[false, true].flatMap((closed) => [undefined, 0.15].map((sag) => ({ form, closed, sag }))),
	);
	it.each(cases)(
		"leaves a line of $form as it went, closed $closed, hanging $sag",
		({ form, closed, sag }) => {
			const pts = FORMS[form];
			if (closed && pts.length < 3) return;
			const f = tidy({
				type: "path",
				pts: pts.map((p) => ({ p })),
				face: [0, 0, 1],
				s: { ...PATH_STYLE, ...(sag ? { sag } : {}) },
				...(closed ? { closed: true } : {}),
			} as PathShape) as PathShape;
			const way = lineThrough(f);
			for (const share of [0.07, 0.3, 0.44, 0.77]) {
				const at = Math.round((way.length - 1) * share);
				const { shape, part } = pointPut(f, at);
				expect(apart(f, shape)).toBeLessThan(0.051);
				expect(length(sub(seenPlaces(shape)[part], way[at]))).toBeLessThan(0.8);
				expect(shownPoints(shape, false, [])).toContain(part);
				if (shape === f) continue;
				const gone = pointTaken(shape, part);
				expect(typeof gone === "object" && apart(f, gone)).toBeLessThan(0.051);
			}
		},
	);
});

describe("a string that is picked", () => {
	beforeEach(() => {
		session.brushes.take("lantern-string");
		// From the first post to the third, by a hand that shakes.
		const [a, b] = [post(-14, 17), post(14, 17)];
		const way = Array.from({ length: 40 }, (_, i) => {
			const t = i / 39;
			return [a[0] + (b[0] - a[0]) * t, a[1] + Math.sin(i * 1.3) * 1.5];
		});
		press(way[0]);
		for (const one of way) goes(one);
		lift(b);
		session.frame();
		session.tool("edit");
		session.frame();
		clock.now += 1000;
	});
	const seen = (i: number) => see.page(lineThrough(line())[i]);
	const low = () => lowsOf(line())[0];
	const whole = () => line().s.sag ?? 0;

	it("has its two ends and its lowest place to be changed by, and all of its points where that is asked", () => {
		expect(line().pts.length).toBeGreaterThan(5);
		expect(shownPoints(line(), false, [])).toEqual([0, line().pts.length - 1]);
		expect(lowsOf(line())).toHaveLength(1);
		expect(shownPoints(line(), true, [])).toHaveLength(line().pts.length);
	});
	it("is not let go of by a tap that just missed one of them, and is by one that is nowhere near", async () => {
		const last = line().pts.length - 1;
		const [x, y] = post(14, 17);
		await tap([x + 12, y + 8]);
		expect(sculpture.at.parts).toEqual([last]);
		await tap([x + 26, y + 18]);
		expect(sculpture.at.parts).toEqual([last]);
		const [u, v] = see.page(low().p);
		await tap([u - 60, v + 22]);
		expect(sculpture.at.parts).toEqual([last]);
		// Out, a step each.
		await tap([u, v + 160]);
		expect(sculpture.at.parts).toEqual([]);
		expect(sculpture.pick).toBe(0);
		await tap([u, v + 160]);
		expect(sculpture.pick).toBe(-1);
	});
	const twice = async (at: readonly number[], slide = 0) => {
		for (const by of [0, 3]) {
			press([at[0] + by, at[1]]);
			if (slide) goes([at[0] + by + slide, at[1]]);
			clock.now += 30;
			lift([at[0] + by + slide, at[1]]);
			await Promise.resolve();
			session.frame();
			clock.now += 110;
		}
	};
	it.each([0, 8])(
		"has a point more where it is tapped twice, and goes as it went: a pen that slides %s pixels",
		async (slide) => {
			const was = line();
			const at = Math.round((lineThrough(was).length - 1) * 0.3);
			const spot = lineThrough(was)[at];
			await twice(seen(at), slide);
			expect(shownPoints(line(), false, [])).toHaveLength(3);
			expect(apart(was, line())).toBeLessThan(0.06);
			const [i] = sculpture.at.parts;
			expect(length(sub(seenPlaces(line())[i], spot))).toBeLessThan(0.4);
			expect(told().said).toMatch(/A point more/);
			// It is there still with nothing picked, and in the place.
			const kept = fitted(line());
			expect(kept.pts.filter(({ put }) => put)).toHaveLength(1);
			expect(unpackRecipe(packRecipe(kept) ?? "")).toEqual(kept);
			// Moved, the ends stay.
			clock.now += 1000;
			const [x, y] = see.page(seenPlaces(line())[i]);
			drags([x, y], [x + 4, y - 60]);
			expect(line().pts[0].p).toEqual(was.pts[0].p);
			expect(apart(was, line())).toBeGreaterThan(2);
			session.step("undo");
			session.step("undo");
			expect(line()).toEqual(was);
		},
	);
	it.each(["pick", "move"] as const)(
		"has it at its lowest place too, and tapping on does no more: %s",
		async (mode) => {
			session.mode(mode);
			session.frame();
			const at = see.page(low().p);
			await twice(at);
			const now = line();
			expect(shownPoints(now, false, [])).toHaveLength(3);
			await twice(at);
			expect(line()).toEqual(now);
		},
	);
	it("loses a point that is tapped twice, and never an end", async () => {
		const was = line();
		const at = Math.round((lineThrough(was).length - 1) * 0.3);
		await twice(seen(at));
		clock.now += 1000;
		const [i] = sculpture.at.parts;
		const [x, y] = see.page(seenPlaces(line())[i]);
		drags([x, y], [x, y - 60]);
		clock.now += 1000;
		await twice(see.page(seenPlaces(line())[i]));
		expect(told().said).toMatch(/The point is gone/);
		expect(shownPoints(line(), false, [])).toHaveLength(2);
		expect(apart(was, line())).toBeLessThan(2.5);
		session.step("undo");
		expect(shownPoints(line(), false, [])).toHaveLength(3);
		session.step("undo");
		session.step("undo");
		session.frame();
		clock.now += 1000;
		await twice(see.page(seenPlaces(was)[0]));
		expect(line()).toEqual(was);
		expect(told().said).toMatch(/An end stays/);
	});
	it("is pulled lower by its lowest place, as far as the hand goes", () => {
		const was = low().p;
		const [x, y] = see.page(was);
		drags([x + 4, y - 3], [x + 4, y + 57]);
		const at = see.page(low().p);
		expect(at[1] - y).toBeGreaterThan(52);
		expect(at[1] - y).toBeLessThan(68);
		session.step("undo");
		expect(low().p[1]).toBeCloseTo(was[1], 5);
	});
	it("is pulled anywhere by a hand that rests on it first, and drawn anew by one that goes at once", () => {
		const n = line().pts.length;
		const [x, y] = seen(Math.round((lineThrough(line()).length - 1) * 0.28));
		press([x, y]);
		session.frame();
		clock.now += 400;
		for (let i = 1; i < 20; i++) goes([x, y + i * 2]);
		lift([x, y + 38]);
		session.frame();
		expect(whole()).toBeGreaterThan(0.12);
		expect(line().pts).toHaveLength(n);
		session.step("undo");
		session.frame();
		const [hung, sag] = [line(), whole()];
		const back = seen(Math.round((lineThrough(hung).length - 1) * 0.72));
		drags([x, y], [(x + back[0]) / 2, y + 90], back);
		expect(whole()).toBe(sag);
		expect(line().s).toEqual(hung.s);
		const ends = [line().pts[0].p, line().pts.at(-1)?.p as Vec];
		expect(length(sub(ends[0], hung.pts[0].p))).toBeLessThan(0.01);
		expect(length(sub(ends[1], hung.pts.at(-1)?.p as Vec))).toBeLessThan(0.01);
		const deepest = Math.max(...lineThrough(line()).map((p) => see.page(p)[1]));
		expect(Math.abs(deepest - (y + 90))).toBeLessThan(22);
		// Before it and after it is what it was.
		const [first] = lineThrough(line());
		expect(dot(sub(first, see.eye), see.back)).toBeLessThan(0);
		session.step("undo");
		expect(line()).toEqual(hung);
	});
	it("goes along with an end that is moved, all of it", () => {
		const last = line().pts.length - 1;
		const was = line().pts.map(({ p }) => p);
		const [x, y] = see.page(was[last]);
		drags([x, y], [x + 40, y - 90]);
		const now = line().pts.map(({ p }) => p);
		expect(now[last][1] - was[last][1]).toBeGreaterThan(4);
		expect(length(sub(now[0], was[0]))).toBeLessThan(0.01);
		// No kink: each has gone up no less than the one before it.
		const up = now.map((p, i) => p[1] - was[i][1]);
		expect(up.every((v, i) => i === 0 || v >= up[i - 1] - 0.4)).toBe(true);
	});
});
