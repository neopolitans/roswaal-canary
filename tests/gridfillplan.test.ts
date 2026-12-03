/**
 * The light grid's steps filled a budget a frame (1.1.0-canary.115): a
 * step's slabs cut into pieces, filled over the frames after, the cascade
 * moving only once they are all filled.
 */

import { describe, expect, it } from "vitest";
import {
	GRID_FILL_BUDGET,
	GRID_WHOLE_BUDGET,
	GridFillPlan,
	LIGHT_GRID_CASCADES,
	LIGHT_GRID_CELLS,
	type LightGridState,
	lightGridCascades,
	lightGridCost,
	lightGridFilling,
	lightGridMove,
	lightGridOuter,
	planLightGrid,
	splitRegion,
} from "../src/extensions/placeEditor/app/viewport/view.js";

const cells = (r: { count: number[] }) => r.count.reduce((n, c) => n * c, 1);

describe("a region cut to a budget", () => {
	it("keeps a region that fits whole", () => {
		const r = { min: [0, 0, 0], count: [2, 32, 32] };
		expect(splitRegion(r, 2048)).toEqual([r]);
	});

	it("cuts a slab across its longest side, every cell once, none over the budget", () => {
		const r = { min: [5, -16, 40], count: [3, 32, 32] };
		const pieces = splitRegion(r, 2048);
		expect(pieces.length).toBe(2);
		expect(pieces.every((p) => cells(p) <= 2048)).toBe(true);
		expect(pieces.reduce((n, p) => n + cells(p), 0)).toBe(cells(r));
		expect(pieces[0].min).toEqual([5, -16, 40]);
		expect(pieces[1].min[1] + pieces[1].count[1]).toBe(16);
	});
});

describe("a step filled over frames", () => {
	it("goes on being read where it was until every cell it takes in is filled", () => {
		const plan = new GridFillPlan();
		// Three 4-stud cells along x, past the slack: a slab 3 cells thick.
		const move = lightGridMove([13, 0, 0], 4, [-16, -16, -16]);
		const step = move.fill.reduce((n, r) => n + cells(r), 0);
		expect(step).toBeGreaterThan(GRID_FILL_BUDGET);
		plan.start(0, move.origin, move.fill);
		expect(plan.target(0)).toEqual(move.origin);
		let filled = 0;
		let frames = 0;
		let done: number[] | null = null;
		while (!done) {
			const part = plan.take(0, GRID_FILL_BUDGET);
			expect(part.cells).toBeLessThanOrEqual(GRID_FILL_BUDGET);
			filled += part.cells;
			done = part.done;
			frames++;
			expect(frames).toBeLessThan(10);
		}
		expect(done).toEqual(move.origin);
		expect(filled).toBe(step);
		expect(frames).toBeGreaterThan(1);
		expect(plan.busy(0)).toBe(false);
	});

	it("takes nothing with no budget left, and forgets a step dropped or reset", () => {
		const plan = new GridFillPlan();
		plan.start(1, [0, 0, 0], [{ min: [32, 0, 0], count: [1, LIGHT_GRID_CELLS, LIGHT_GRID_CELLS] }]);
		expect(plan.take(1, 0)).toEqual({ jobs: [], cells: 0, cost: 0, done: null });
		plan.drop(1);
		expect(plan.busy(1)).toBe(false);
		plan.start(2, [0, 0, 0], [{ min: [32, 0, 0], count: [1, 2, 2] }]);
		plan.reset();
		expect(plan.busy(2)).toBe(false);
	});
});

describe("the far cascades (1.1.0-canary.218)", () => {
	const fresh = (): LightGridState => ({
		origins: [],
		hidden: [],
		refill: [],
		plan: new GridFillPlan(),
	});

	it("are added for 4- and 8-stud cells, up to 64-stud cells", () => {
		expect(lightGridCascades(4)).toBe(5);
		expect(lightGridCascades(8)).toBe(4);
		expect(lightGridCascades(16)).toBe(3);
		expect(lightGridCascades(32)).toBe(3);
		expect(LIGHT_GRID_CASCADES).toBe(5);
		expect(lightGridCost(16)).toBe(1);
		expect(lightGridCost(32)).toBe(8);
		expect(lightGridCost(64)).toBe(64);
	});

	it("cut a layer into rows and cells where one costs more than the budget", () => {
		const r = { min: [0, 0, 0], count: [32, 3, 32] };
		const pieces = splitRegion(r, 32);
		expect(pieces.every((p) => cells(p) <= 32)).toBe(true);
		expect(pieces.reduce((n, p) => n + cells(p), 0)).toBe(cells(r));
		const tiny = splitRegion({ min: [0, 0, 0], count: [4, 1, 1] }, 1);
		expect(tiny.map((p) => p.min[0])).toEqual([0, 1, 2, 3]);
	});

	it("fill the first three at once, the costlier ones a budget a frame, unread until filled", () => {
		const s = fresh();
		const eye = [100, 20, -40];
		const first = planLightGrid(s, eye, 4, true, true, []);
		// The first three whole now, read at once.
		for (const k of [0, 1, 2]) expect(s.origins[k]).toBeTruthy();
		expect(first.jobs.filter((j) => j.k < 3).length).toBe(3);
		// The 32- and 64-stud cascades not read yet.
		expect(s.origins[3]).toBeFalsy();
		expect(s.origins[4]).toBeFalsy();
		expect(first.more).toBe(true);
		expect(lightGridFilling(s, 4, false)).toBe(true);
		expect(lightGridOuter(s, 4)?.size).toBe(16);
		let frames = 1;
		let samples = 0;
		for (const { k, region } of first.jobs)
			if (k >= 3) samples += cells(region) * lightGridCost(4 * 2 ** k);
		while (lightGridFilling(s, 4, false)) {
			const next = planLightGrid(s, eye, 4, false, true, []);
			for (const { k, region } of next.jobs) samples += cells(region) * lightGridCost(4 * 2 ** k);
			frames++;
			expect(frames).toBeLessThan(400);
		}
		// Every cell of both, a whole fill's budget a frame.
		expect(samples).toBe(LIGHT_GRID_CELLS ** 3 * (8 + 64));
		expect(frames).toBe(Math.ceil(samples / GRID_WHOLE_BUDGET));
		expect(lightGridOuter(s, 4)?.size).toBe(64);
		// Steady: nothing more.
		const still = planLightGrid(s, eye, 4, false, true, []);
		expect(still.jobs).toEqual([]);
		expect(still.more).toBe(false);
	});

	it("leave a coarser cascade's whole fill behind a finer one's jump", () => {
		const s = fresh();
		planLightGrid(s, [0, 0, 0], 4, true, true, []);
		// The camera goes 5,000 studs off while the 32-stud cascade is still filling.
		const far = planLightGrid(s, [5000, 0, 0], 4, false, true, []);
		// The finest jumps: hidden, filled a budget a frame from the first.
		expect(s.hidden[0]).toBe(true);
		expect(far.jobs.some((j) => j.k === 0)).toBe(true);
	});

	it("are left out with Far light grid off, the grid as before", () => {
		expect(lightGridCascades(4, false)).toBe(3);
		const s = fresh();
		for (let i = 0; i < 4; i++) planLightGrid(s, [0, 0, 0], 4, i === 0, true, [], false);
		expect(s.origins[3]).toBeNull();
		expect(s.origins[4]).toBeNull();
		expect(lightGridFilling(s, 4, false, false)).toBe(false);
		expect(lightGridOuter(s, 4, false)?.size).toBe(16);
	});

	it("are never read past the grid's own cascades", () => {
		const s = fresh();
		planLightGrid(s, [0, 0, 0], 16, true, true, []);
		expect(s.origins.length).toBe(LIGHT_GRID_CASCADES);
		expect(s.origins[3]).toBeNull();
		expect(s.origins[4]).toBeNull();
		// Its 32- and 64-stud cascades costly too: filled a budget a frame.
		for (let i = 0; i < 400 && lightGridFilling(s, 16, false); i++)
			planLightGrid(s, [0, 0, 0], 16, false, true, []);
		expect(lightGridFilling(s, 16, false)).toBe(false);
		expect(lightGridOuter(s, 16)?.size).toBe(64);
	});
});
