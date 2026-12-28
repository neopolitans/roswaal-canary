/** What the next stroke will be, under a pen that is over the view: `shapes/hoverBrush.ts`, and the session that shows it. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PIECE_MIDDLE, PIECE_STRIDE } from "../src/core/flow/pieces.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	framed,
	HOVER_MOST,
	HoverBrush,
} from "../src/extensions/placeEditor/app/shapes/hoverBrush.js";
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
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { camera, clock, event } from "./shapeshand.js";

const ONE = { width: 1, thick: 1 };
const all = () => new BrushHand(null).sets.flatMap((set) => set.brushes);
const middles = ({ pieces }: HoverBrush): Vec[] =>
	Array.from({ length: pieces.count }, (_, i) => {
		const o = i * PIECE_STRIDE + PIECE_MIDDLE;
		return [pieces.data[o], pieces.data[o + 1], pieces.data[o + 2]];
	});
const mean = (list: readonly Vec[]): Vec =>
	[0, 1, 2].map((a) => list.reduce((sum, p) => sum + p[a], 0) / list.length) as Vec;

beforeEach(() => {
	clock.now = 1000;
});

describe("a little of a brush", () => {
	it("is there for every brush there is, of few pieces", () => {
		const ghost = new HoverBrush();
		for (const brush of all()) {
			ghost.take(brush, ONE);
			ghost.put({ p: [0, 0, 0], n: [0, 1, 0], far: 40 });
			expect(ghost.pieces.count, brush.name).toBeGreaterThan(0);
			expect(ghost.pieces.count, brush.name).toBeLessThanOrEqual(HOVER_MOST);
			for (const p of middles(ghost)) for (const v of p) expect(Number.isFinite(v)).toBe(true);
		}
	});
	it("is made once, and only moved after that", () => {
		const ghost = new HoverBrush();
		const [brush, other] = all();
		for (let i = 0; i < 50; i++) {
			ghost.take(brush, ONE, 0.02 * (i % 3));
			ghost.put({ p: [i, 0, 0], n: [0, 1, 0], far: 40 });
		}
		expect(ghost.times).toBe(1);
		ghost.take(brush, { width: 2, thick: 1 });
		ghost.take(brush, { width: 2, thick: 1 }, 0.8);
		ghost.take(other, ONE);
		expect(ghost.times).toBe(4);
	});
	it("goes the way the hand does, out from where the pen is, on whatever that is", () => {
		const silk = all().find((one) => one.id === "silk");
		if (!silk) throw new Error("no silk");
		for (const n of [[0, 1, 0], [0, 0, 1], unit([1, 1, 0])] as Vec[]) {
			const ghost = new HoverBrush();
			ghost.take(silk, ONE);
			const way = framed([0.3, -0.5, 0.8], n)[0];
			ghost.begin([1, 0, 0]);
			let p: Vec = [5, 5, 5];
			for (let i = 0; i < 30; i++) {
				p = p.map((v, a) => v + way[a] * 0.5) as Vec;
				ghost.put({ p, n, far: 40 });
			}
			const to = sub(mean(middles(ghost)), p);
			expect(dot(unit(to), way), String(n)).toBeGreaterThan(0.9);
			// On it, and not in it.
			for (const at of middles(ghost)) expect(dot(sub(at, p), n)).toBeGreaterThan(-0.05);
		}
	});
	it("keeps upright where it hangs", () => {
		const hung = all().find((one) => one.id === "lanterns");
		if (!hung) throw new Error("no lanterns");
		const ghost = new HoverBrush();
		ghost.take(hung, ONE);
		ghost.put({ p: [0, 20, 0], n: [0, -1, 0], far: 40 });
		expect(mean(middles(ghost))[1]).toBeLessThan(19.8);
	});
});

describe("under a pen in Sculpt", () => {
	const see = camera([0, 14, 34], [0, 0, 0]);
	function open() {
		const none = () =>
			Object.fromEntries(
				SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
			) as PlaceScene["kinds"];
		const floor = [...[400, 0, 0, 0, 1, 0, 0, 0, 400], ...[0, -0.5, 0, 0xff336699, 1, 0]];
		const scene = {
			kinds: { ...none(), block: { data: instanceData(floor), count: 1 } },
			translucent: none(),
			...{ centre: [0, 0, 0], radius: 10, transparent: 0 },
		} as PlaceScene;
		const step = (u: number, v: number) => unit(sub(see.ray(u, v), see.ray(500, 400)));
		const shot = {
			...{ eye: see.eye, forward: see.back.map((v) => -v), right: step(501, 400) },
			...{ up: step(500, 399), tan: 0.5, width: 1000, height: 800 },
		};
		const setScene = vi.fn(() => true);
		const view: { scene: PlaceScene | null } = { scene: null };
		const nothing = () => undefined;
		const host = {
			scene: () => scene,
			view: () => ({
				setScene,
				moveRows: (now: PlaceScene) => {
					view.scene = now;
					return true;
				},
			}),
			...{ canvas: () => null, shot: () => shot, look: () => see, ray: see.ray, grid: () => null },
			...{ marked: () => true, stamp: () => "s1", shapeRows: () => [], ground: () => null },
			...{ without: nothing, outline: nothing, pointing: nothing, redraw: nothing },
			...{ madeAt: () => -1, nameOf: () => "Shape" },
			...{ letGo: nothing, capture: nothing, settled: nothing, gizmoSize: () => 1 },
		} as unknown as ShapesHost;
		const sculpture = new Sculpture();
		const session = new ShapesSession(sculpture, host, new BrushHand(null));
		(session.editing as unknown as { draw(): void }).draw = nothing;
		session.takeBrush("silk");
		session.frame();
		setScene.mockClear();
		const over = (x: number, y: number, more: Partial<HandEvent> = {}) => {
			clock.now += 12;
			const e = { pointerType: "pen", buttons: 0, pressure: 0, ...more } as Partial<HandEvent>;
			session.hands.move(event(x, y, e));
			session.frame();
		};
		/** The clear pieces that are shown, or those of what is drawn, by where they are and their colour. */
		const shown = (of: "translucent" | "kinds" = "translucent") => {
			const { data } = view.scene?.[of].block ?? { data: new Float32Array(0) };
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			const out: { p: Vec; c: number }[] = [];
			for (let o = 0; o < data.length; o += SCENE_STRIDE)
				if (words[o + 13] !== 1 && data[o] ** 2 + data[o + 1] ** 2 + data[o + 2] ** 2 > 0)
					out.push({ p: [data[o + 9], data[o + 10], data[o + 11]], c: words[o + 12] & 0xffffff });
			return out;
		};
		return { session, sculpture, over, shown, setScene };
	}

	it("is shown where the pen is, and the scene is not given again for it", () => {
		const { session, over, shown, setScene } = open();
		for (let i = 0; i < 20; i++) over(300 + i * 10, 420);
		const all = shown();
		expect(all.length).toBeGreaterThan(0);
		const [x] = see.page(mean(all.map(({ p }) => p)));
		expect(x).toBeGreaterThan(490);
		expect(x).toBeLessThan(620);
		expect(setScene).not.toHaveBeenCalled();
		session.end();
	});
	it("is nothing a ray meets: the pen kept there stays on the floor", () => {
		const { session, over, shown } = open();
		over(500, 420);
		const [{ p }] = shown();
		for (let i = 0; i < 12; i++) over(500, 420);
		expect(shown()[0].p[1]).toBeCloseTo(p[1], 5);
		expect(session.ground(see.eye, see.ray(505, 420) as V3)?.id).toBe(1);
		session.end();
	});
	it("is none of what is there", () => {
		const { session, over } = open();
		over(500, 420);
		expect(session.box()).toBe(null);
		session.end();
	});
	it("goes as the pen is down, and what is drawn begins in its colour, there", () => {
		const { session, sculpture, over, shown } = open();
		for (let i = 0; i < 20; i++) over(300 + i * 10, 420);
		const [first] = shown();
		const { hands } = session;
		const pen = { pointerType: "pen", pressure: 0.5 };
		hands.down(event(490, 420, { type: "pointerdown", ...pen }));
		for (let i = 1; i < 30; i++) {
			clock.now += 12;
			hands.move(event(490 + i * 6, 420, pen));
			session.frame();
			expect(shown()).toEqual([]);
		}
		hands.up(event(664, 420, { type: "pointerup", ...pen }));
		session.frame();
		expect(sculpture.shapes).toHaveLength(1);
		// Its first pieces lie where they did, in much the same colour.
		const [stroke] = shown("kinds");
		expect(Math.hypot(...sub(stroke.p, first.p))).toBeLessThan(1.5);
		const parts = (c: number) => [c & 255, (c >> 8) & 255, (c >> 16) & 255];
		const [a, b] = [parts(stroke.c), parts(first.c)];
		expect(Math.hypot(...a.map((v, k) => v - b[k]))).toBeLessThan(60);
		session.end();
	});
	it("is only the ring, or nothing, where that is what is asked for", () => {
		for (const before of ["size", "off"] as const) {
			const { session, over, shown } = open();
			session.setPen({ before });
			over(500, 420);
			expect(shown()).toEqual([]);
			const ring = vi.fn();
			session.draw3d({ ring } as never);
			expect(ring).toHaveBeenCalledTimes(before === "size" ? 1 : 0);
			// As wide as the brush.
			if (before === "size") expect(ring.mock.calls[0][2]).toBeCloseTo(2.3 / 2, 1);
			// There is no storage here: it would last for the tests that follow.
			session.setPen({ before: "brush" });
			session.end();
		}
	});
	it("is there for a mouse, and for no finger", () => {
		const { session, over, shown } = open();
		over(500, 420, { pointerType: "mouse" });
		expect(shown().length).toBeGreaterThan(0);
		session.end();
		const other = open();
		other.over(500, 420, { pointerType: "touch" });
		expect(other.shown()).toEqual([]);
		other.session.end();
	});
	it("goes with a pen that is lifted away without a word", () => {
		vi.useFakeTimers();
		const { session, over, shown } = open();
		over(500, 420);
		expect(shown().length).toBeGreaterThan(0);
		vi.advanceTimersByTime(3500);
		session.frame();
		expect(shown()).toEqual([]);
		session.end();
		vi.useRealTimers();
	});
});
