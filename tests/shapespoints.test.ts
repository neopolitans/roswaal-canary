/** The points of a line, by hand: put down one by one, and picked, pulled and drawn over once they are there. */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	lineThrough,
	lowsOf,
	shownPoints,
} from "../src/extensions/placeEditor/app/shapes/picking.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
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

let session: ShapesSession;
let sculpture: Sculpture;
beforeEach(() => {
	clock.now = 1000;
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
		shapeRows: () => [],
		madeAt: () => -1,
		ground: () => null,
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
		expect(session.getState().waits).toBe(false);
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
