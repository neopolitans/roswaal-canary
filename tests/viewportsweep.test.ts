/**
 * The wedge a Rotate ring shows while it is dragged: its angles and way
 * round, the whole turns laid over each other and the cap on how dense they
 * go, the snapped turn it shows, and the controller's, there only while a
 * ring is held.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { ringAngle, snapAngle } from "../src/extensions/placeEditor/app/viewport/handleDrag.js";
import {
	ringAngleNear,
	SWEEP_ALPHA,
	SWEEP_MOST_LAYERS,
	sweepDensity,
	sweepLayers,
	wedgePoints,
} from "../src/extensions/placeEditor/app/viewport/sweep.js";
import { SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

const deg = (d: number) => (d * Math.PI) / 180;

describe("a ring's turn shown", () => {
	it("is one wedge from where the drag began, the way it turned", () => {
		expect(sweepLayers(0.5, deg(90))).toEqual({ turns: 0, layers: [{ from: 0.5, span: deg(90) }] });
		expect(sweepLayers(0.5, deg(-30))).toEqual({
			turns: 0,
			layers: [{ from: 0.5, span: deg(-30) }],
		});
		expect(sweepLayers(0, 0).layers).toEqual([]);
	});

	it("lays a whole disc for each full turn, the rest on top", () => {
		const { turns, layers } = sweepLayers(0, deg(450));
		expect(turns).toBe(1);
		expect(layers).toHaveLength(2);
		expect(layers[0].span).toBeCloseTo(deg(360));
		expect(layers[1].span).toBeCloseTo(deg(90));
		// The other way, the same, turned round.
		const back = sweepLayers(0, deg(-720));
		expect(back.turns).toBe(2);
		expect(back.layers.map((l) => l.span)).toEqual([deg(-360), deg(-360)].map((v) => v));
	});

	it("never goes past its densest", () => {
		const { turns, layers } = sweepLayers(0, deg(360 * 9 + 45));
		expect(turns).toBe(9);
		expect(layers).toHaveLength(SWEEP_MOST_LAYERS);
		// What is left stays on top.
		expect(layers.at(-1)?.span).toBeCloseTo(deg(45));
		expect(sweepDensity(SWEEP_MOST_LAYERS)).toBeLessThan(0.75);
		expect(sweepDensity(1)).toBeCloseTo(SWEEP_ALPHA);
	});

	it("shows the snapped turn", () => {
		const shown = snapAngle(deg(52), 15);
		expect(sweepLayers(0, shown).layers[0].span).toBeCloseTo(deg(45));
	});

	it("reaches round the ring where ringAngle reads its angles", () => {
		const axis = [0, 1, 0];
		const points = wedgePoints([0, 0, 0], axis, 2, { from: 0.3, span: deg(90) });
		expect(points[0]).toEqual([0, 0, 0]);
		const angleOf = (p: number[]) => ringAngle([p[0], 10, p[2]], [0, -1, 0], [0, 0, 0], axis);
		expect(angleOf(points[1])).toBeCloseTo(0.3);
		expect(angleOf(points.at(-1) as number[])).toBeCloseTo(0.3 + deg(90));
		for (const p of points.slice(1)) expect(Math.hypot(p[0], p[2])).toBeCloseTo(2);
	});

	it("starts a ring read on screen at the point on it nearest the press", () => {
		// Looking down Y at a ring of 2 about Y, the world's X and Z as the page's x and y.
		const project = (p: number[]) => [100 + p[0] * 10, 100 + p[2] * 10];
		const from = ringAngleNear(project, [0, 0, 0], [0, 1, 0], 2, 100, 125) as number;
		const [p] = wedgePoints([0, 0, 0], [0, 1, 0], 2, { from, span: 0 }).slice(1);
		expect(p[0]).toBeCloseTo(0, 5);
		expect(p[2]).toBeCloseTo(2, 5);
	});
});

describe("the controller's wedge", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is there while a ring is dragged, and gone once it is let go", async () => {
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		const c = new ViewportController(() => undefined);
		const none = () =>
			Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
		const place = {
			stamp: "v",
			outline: { nodes: [[0, "Part", -1, 0]], classes: ["Part"] },
			kinds: none(),
			translucent: none(),
		};
		const inside = c as unknown as {
			place: unknown;
			host: unknown;
			drag: unknown;
			cam: { target: number[]; dist: number; yaw: number; pitch: number };
			endDrag(): Promise<void>;
			sweepNow(box: { width: number; height: number }): { layers: number[][][] } | null;
		};
		inside.place = place;
		inside.host = place;
		inside.cam.target = [0, 0, 0];
		inside.cam.dist = 20;
		inside.cam.yaw = 0;
		inside.cam.pitch = 0.6;
		c.setMover(async () => "v.1");
		const frame = {
			centre: [0, 0, 0],
			axes: [
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, 1],
			],
			half: [1, 1, 1],
			k: 0.3,
		};
		inside.drag = {
			items: [0],
			ids: new Set([0]),
			start: { byPivot: false },
			turn: [1, 0, 0, 0, 1, 0, 0, 0, 1],
			move: { r: [0, 0, 1, 0, 1, 0, -1, 0, 0], t: [0, 0, 0] },
			at: { x: 0, y: 0 },
			base: { place, words: new Map(), pivots: new Map() },
			moving: null,
			handle: {
				use: "rotate",
				hit: { kind: "ring", axis: 1 },
				frame,
				at: { x: 0, y: 0 },
				both: false,
				radius: 3,
				dir: [0, 1, 0],
				from: 0,
				last: deg(450),
				shown: deg(450),
				size: 0,
				sized: 0,
			},
		};
		const box = { width: 800, height: 600 };
		expect(inside.sweepNow(box)?.layers).toHaveLength(2);
		await inside.endDrag();
		expect(inside.drag).toBeNull();
		expect(inside.sweepNow(box)).toBeNull();
	});
});
