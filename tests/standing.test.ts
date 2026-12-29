/** What a dragged Model goes on: the ground it stood on, unless it is meant for something else (`standing.ts`). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { IDENTITY, STILL } from "../src/extensions/placeEditor/app/viewport/drag.js";
import { HOLDS } from "../src/extensions/placeEditor/app/viewport/standing.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

type V3 = [number, number, number];
interface PartAt {
	/** Its Model's row, or 0 for Workspace. */
	in: number;
	size: V3;
	at: V3;
	/** Leant over about Z, in radians: a roof. */
	lean?: number;
}

/**
 * A street seen from above and to the south, at 45 degrees: a ground, and two
 * houses of a body and a roof each, 20 studs apart. The first is dragged.
 */
const GROUND: PartAt = { in: 0, size: [400, 2, 400], at: [0, -1, 0] };
const house = (row: number, x: number, z = 0): PartAt[] => [
	{ in: row, size: [12, 10, 12], at: [x, 5, z] },
	{ in: row, size: [12, 1, 12], at: [x, 12, z], lean: 0.6 },
];

function street(parts: PartAt[], dragged: number[], land?: object) {
	const place = {
		stamp: "v",
		outline: {
			classes: ["Workspace", "Model", "Part"],
			nodes: [
				[0, "Workspace", -1, 0],
				[1, "House", 0, 0],
				[1, "Next", 0, 0],
				...parts.map((one) => [2, "Part", one.in, 0]),
			],
		},
		kinds: Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }])),
		translucent: Object.fromEntries(
			SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]),
		),
	};
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	const words = new Map<number, Float32Array>();
	parts.forEach(({ size, at, lean = 0 }, i) => {
		const row = data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE);
		const [c, s] = [Math.cos(lean), Math.sin(lean)];
		row.set([size[0] * c, size[0] * s, 0, -size[1] * s, size[1] * c, 0, 0, 0, size[2], ...at]);
		new Uint32Array(data.buffer)[i * SCENE_STRIDE + 13] = i + 3;
		words.set(i + 3, row);
	});
	const block = SCENE_KINDS.includes("block" as never) ? "block" : SCENE_KINDS[0];
	place.kinds[block] = { data, count: parts.length };

	const c = new ViewportController(() => undefined);
	const inside = c as unknown as Record<string, never> & {
		drag: { move: { r: number[]; t: number[] } };
		dragTo(x: number, y: number): void;
		endDrag(): Promise<void>;
	};
	// The pointer's place is where its ray meets the ground, at x and z.
	const eye = [0, 200, 200];
	Object.assign(inside, {
		place,
		words,
		workspace: 0,
		canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }) },
		eye: () => eye,
		rayAt: (x: number, z: number) => [x - eye[0], -eye[1], z - eye[2]],
		showDrag: () => undefined,
	});
	if (land) Object.assign(inside, { terrain: { land } });
	Object.assign((c as unknown as { state: { snap: object } }).state.snap, {
		plane: false,
		moveOn: false,
	});
	inside.drag = {
		items: [1],
		ids: new Set(dragged),
		start: {
			box: {
				cols: [
					[12, 0, 0],
					[0, 14, 0],
					[0, 0, 12],
				],
				centre: [0, 7, 0],
			},
			pivot: [0, 7, 0],
			grab: [0, 0, 6],
			byPivot: false,
		},
		turn: IDENTITY,
		move: STILL,
		at: { x: 0, y: 6 },
		base: { place, words, pivots: new Map() },
		moving: null,
	} as never;
	return {
		c: inside,
		/** How high its foot is now, and how it leans. */
		foot: () => inside.drag.move.t[1],
		upright: () => Math.abs(inside.drag.move.r[4] - 1) < 1e-6,
	};
}

describe("a Model that is dragged", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});
	const DRAGGED = [4, 5];
	const both = () => street([GROUND, ...house(1, 0), ...house(2, 20)], DRAGGED);

	it("stays on the ground, on past its neighbour's roof and walls", () => {
		const { c, foot, upright } = both();
		for (let x = 0; x <= 40; x += 1)
			for (const z of [6, 0, -6, -10]) {
				c.dragTo(x, z);
				expect(foot(), `${x} ${z}`).toBeCloseTo(0, 5);
				expect(upright(), `${x} ${z}`).toBe(true);
			}
	});

	it("goes on the roof where the pointer holds still on it, and down again beside it", () => {
		const { c, foot } = both();
		c.dragTo(20, -10);
		vi.advanceTimersByTime(HOLDS - 50);
		expect(foot()).toBeCloseTo(0, 5);
		vi.advanceTimersByTime(100);
		expect(foot()).toBeGreaterThan(5);
		// On that roof it stays while the pointer goes over it.
		c.dragTo(22, -11);
		expect(foot()).toBeGreaterThan(5);
		c.dragTo(60, 0);
		expect(foot()).toBeCloseTo(0, 5);
		// Passing again is passing.
		c.dragTo(20, -10);
		expect(foot()).toBeCloseTo(0, 5);
	});

	it("is not meant for a roof that is hidden behind where it stood", () => {
		// The neighbour stands behind it, from where one looks.
		const { c, foot } = street([GROUND, ...house(1, 0), ...house(2, 0, -14)], DRAGGED);
		c.dragTo(0, -8);
		vi.advanceTimersByTime(HOLDS * 3);
		expect(foot()).toBeCloseTo(0, 5);
	});

	it("goes at once on what is a floor or a table to it, and up a step", () => {
		const terrace: PartAt = { in: 0, size: [120, 10, 120], at: [100, 5, 0] };
		const kerb: PartAt = { in: 0, size: [14, 1, 14], at: [-40, 0.5, 0] };
		const { c, foot } = street([GROUND, ...house(1, 0), terrace, kerb], DRAGGED);
		c.dragTo(100, 0);
		expect(foot()).toBeCloseTo(10, 5);
		c.dragTo(60, 90);
		c.dragTo(-40, 0);
		expect(foot()).toBeCloseTo(1, 5);
	});

	it("is not put on what Terrain hides", () => {
		// The land at the ground's height, and a slab far below it, as a sea bed is.
		const bed: PartAt = { in: 0, size: [4000, 2, 4000], at: [0, -61, 0] };
		const land = {
			some: true,
			hit: (eye: number[], d: number[], most: number) => {
				const t = (0 - eye[1]) / d[1];
				return t < most ? { t, normal: [0, 1, 0], water: false } : null;
			},
		};
		const { c, foot } = street([...house(1, 0), bed], [3, 4], land);
		c.dragTo(30, 0);
		expect(foot()).toBeCloseTo(0, 5);
	});

	it("leaves a single part to go on whatever is under the pointer, at once", () => {
		const one = street(
			[GROUND, { in: 0, size: [12, 14, 12], at: [0, 7, 0] }, ...house(2, 20)],
			[4],
		);
		one.c.dragTo(20, -10);
		expect(one.foot()).toBeGreaterThan(5);
	});
});
