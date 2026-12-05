/**
 * The light grid: the setting's finest cell, where each cascade stands as
 * the eye moves, and how many samples a cell averages.
 */

import { describe, expect, it } from "vitest";

import {
	boxIndex,
	COARSE_PAD,
	cellBlock,
} from "../src/extensions/placeEditor/app/viewport/cellSpans.js";
import { REALTIME_AMBIENT } from "../src/extensions/placeEditor/app/viewport/levels.js";
import {
	ambientGrid,
	autoLightGrid,
	brickRegion,
	coarseOrigin,
	coarseReach,
	coarseRestarts,
	GRID_POP_BUDGET,
	GRID_WHOLE_BUDGET,
	GridFillPlan,
	LIGHT_CELL,
	LIGHT_GRID_CELLS,
	LIGHT_GRID_SLACK,
	type LightGridRegion,
	type LightGridState,
	lightGridCascades,
	lightGridCell,
	lightGridCost,
	lightGridFilling,
	lightGridMove,
	lightGridOuter,
	lightGridRank,
	lightGridSamples,
	planLightGrid,
	SKY_COARSE_BAND,
	SKY_COARSE_CELLS,
	SKY_COARSE_SIZE,
	SKY_COARSE_SLICES,
	SKY_COARSE_SNAP,
	SKY_COARSE_SNAP_Y,
	SKY_LIGHT_REACH_FADE,
	SKY_LIGHT_REACH_TOUCH,
	SOFT_LIGHT_CELL,
	skyLightReach,
	TOUCH_LIGHT_CELL,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { VIEWPORT_SKY_REACHES } from "../src/extensions/placeEditor/settings.js";

describe("the light grid", () => {
	it("is off, a cell, or Automatic", () => {
		expect(lightGridCell("off")).toBeNull();
		expect(lightGridCell(undefined)).toBe("auto");
		expect(lightGridCell("auto")).toBe("auto");
		expect(lightGridCell("4")).toBe(4);
		expect(lightGridCell("32")).toBe(32);
	});

	it("is 8-stud cells when Automatic on a touch screen, whatever the style; as set otherwise", () => {
		expect(lightGridCell("auto", true)).toBe(TOUCH_LIGHT_CELL);
		expect(lightGridCell(undefined, true)).toBe(4);
		expect(lightGridCell("4", true)).toBe(4);
		expect(lightGridCell("off", true)).toBeNull();
	});

	it("is Soft's 4-stud cells when Automatic and the place is Soft, otherwise as set", () => {
		expect(autoLightGrid("auto", true)).toBe(SOFT_LIGHT_CELL);
		expect(autoLightGrid("auto", false)).toBeNull();
		expect(autoLightGrid(16, true)).toBe(16);
		expect(autoLightGrid(null, true)).toBeNull();
	});

	it("centres a cascade on the eye in whole cells, filling it all first", () => {
		const move = lightGridMove([100, 20, -50], 8, null);
		expect(move.origin).toEqual([12 - 16, 2 - 16, -7 - 16]);
		expect(move.fill).toEqual([{ min: move.origin, count: [32, 32, 32] }]);
	});

	it("fills nothing for a small step, and only the new edge for a longer one", () => {
		const was = lightGridMove([0, 0, 0], 8, null).origin;
		expect(lightGridMove([8 * LIGHT_GRID_SLACK, 0, 0], 8, was).fill).toEqual([]);
		// Five cells along x: five slices of cells, the ones the eye now reaches.
		const on = lightGridMove([40, 0, 0], 8, was);
		expect(on.origin).toEqual([was[0] + 5, was[1], was[2]]);
		expect(on.fill).toEqual([
			{ min: [was[0] + LIGHT_GRID_CELLS, was[1], was[2]], count: [5, 32, 32] },
		]);
		// Back the other way along z: the slices below.
		const back = lightGridMove([0, 0, -40], 8, was);
		expect(back.fill).toEqual([{ min: [was[0], was[1], was[2] - 5], count: [32, 32, 5] }]);
	});

	it("fills only the new layers going up or down, as across", () => {
		const was = lightGridMove([0, 0, 0], 8, null).origin;
		expect(lightGridMove([0, 8 * LIGHT_GRID_SLACK, 0], 8, was).fill).toEqual([]);
		const up = lightGridMove([0, 8 * 9, 0], 8, was);
		expect(up.origin).toEqual([was[0], was[1] + 9, was[2]]);
		expect(up.fill).toEqual([
			{ min: [was[0], was[1] + LIGHT_GRID_CELLS, was[2]], count: [32, 9, 32] },
		]);
		const down = lightGridMove([0, -8 * 3, 0], 8, was);
		expect(down.fill).toEqual([{ min: [was[0], was[1] - 3, was[2]], count: [32, 3, 32] }]);
	});

	it("fills a slab for each axis a diagonal step moves along", () => {
		const was = lightGridMove([0, 0, 0], 8, null).origin;
		const move = lightGridMove([40, -40, 0], 8, was);
		expect(move.fill.map((r) => r.count)).toEqual([
			[5, 32, 32],
			[32, 5, 32],
		]);
	});

	it("fills it all again for a jump past it", () => {
		const was = lightGridMove([0, 0, 0], 8, null).origin;
		expect(lightGridMove([1000, 0, 0], 8, was).fill[0].count).toEqual([32, 32, 32]);
		expect(lightGridMove([0, -1000, 0], 8, was).fill[0].count).toEqual([32, 32, 32]);
	});

	/** Each sample one lighting cell or less: its lights are never another sample's too. */
	it("averages samples a lighting cell apart at most", () => {
		expect(lightGridSamples(8)).toBe(1);
		expect(lightGridSamples(16)).toBe(1);
		expect(lightGridSamples(32)).toBe(2);
		expect(lightGridSamples(128)).toBe(128 / LIGHT_CELL);
	});
});

const fresh = (): LightGridState => ({
	origins: [],
	hidden: [],
	refill: [],
	plan: new GridFillPlan(),
});
const cells = (r: LightGridRegion) => r.count.reduce((n, c) => n * c, 1);
const jumpTo = [5600, 0, 0];
/** A grid of 4-stud cells, Far light grid's five cascades, filled round `eye`. */
const settled = (eye: number[]) => {
	const s = fresh();
	planLightGrid(s, eye, 4, true, true, [], true, {});
	for (let i = 0; i < 400 && lightGridFilling(s, 4, false); i++)
		planLightGrid(s, eye, 4, false, true, [], true, {});
	expect(lightGridFilling(s, 4, false)).toBe(false);
	return s;
};

/**
 * Popping in (5 Dec 2026): after a jump the cascades move at once, cleared,
 * and are read as they fill, in view first. Hidden until filled, every light
 * was worked out at each pixel meanwhile, which held an A12X's place pass at
 * 22-35 ms for five seconds after a jump, against 11-13 ms there at rest.
 */
describe("the light grid popping in after a jump", () => {
	it("moves every cascade the eye jumps past at once, cleared, none hidden", () => {
		const s = settled([0, 0, 0]);
		const jump = planLightGrid(s, jumpTo, 4, false, true, [], true, {});
		const count = lightGridCascades(4);
		expect(jump.clears).toEqual([...Array(count).keys()]);
		for (let k = 0; k < count; k++) {
			expect(s.origins[k]).toEqual(lightGridMove(jumpTo, 4 * 2 ** k, null).origin);
			expect(s.hidden[k]).toBe(false);
		}
		// The coarsest read at once: a part inside it is lit by the grid alone.
		expect(lightGridOuter(s, 4)?.size).toBe(64);
		expect(jump.jobs.length).toBeGreaterThan(0);
		expect(jump.jobs.every((j) => j.fresh)).toBe(true);
		expect(lightGridFilling(s, 4, false)).toBe(true);
	});

	it("fills a jump's bricks GRID_POP_BUDGET a frame, every cell once", () => {
		const s = settled([0, 0, 0]);
		const filled = new Array(lightGridCascades(4)).fill(0);
		let cost = 0;
		let frames = 0;
		while (frames === 0 || lightGridFilling(s, 4, false)) {
			const f = planLightGrid(s, jumpTo, 4, false, true, [], true, {});
			let frame = 0;
			for (const { k, region } of f.jobs) {
				frame += cells(region) * lightGridCost(4 * 2 ** k);
				filled[k] += cells(region);
			}
			expect(frame).toBeLessThanOrEqual(GRID_POP_BUDGET);
			cost += frame;
			frames++;
			expect(frames).toBeLessThan(400);
		}
		expect(filled).toEqual(filled.map(() => LIGHT_GRID_CELLS ** 3));
		// Every frame a full budget but the last: twice the whole fill's.
		expect(frames).toBe(Math.ceil(cost / GRID_POP_BUDGET));
		expect(GRID_POP_BUDGET).toBe(2 * GRID_WHOLE_BUDGET);
		// Done: nothing more.
		expect(planLightGrid(s, jumpTo, 4, false, true, [], true, {}).jobs).toEqual([]);
	});

	it("starts again where the eye is when it jumps on before the fill is done", () => {
		const s = settled([0, 0, 0]);
		planLightGrid(s, jumpTo, 4, false, true, [], true, {});
		const back = [-5600, 40, 0];
		const again = planLightGrid(s, back, 4, false, true, [], true, {});
		expect(again.clears).toEqual([...Array(lightGridCascades(4)).keys()]);
		expect(s.origins[4]).toEqual(lightGridMove(back, 64, null).origin);
	});

	it("jumps at once from a step under way, not after it", () => {
		const s = settled([0, 0, 0]);
		// Five 64-stud cells along x: the coarsest cascade's slab, many frames' worth.
		planLightGrid(s, [320, 0, 0], 4, false, true, [], true, {});
		expect(s.plan.busy(4)).toBe(true);
		expect(s.plan.fresh(4)).toBe(false);
		const jump = planLightGrid(s, jumpTo, 4, false, true, [], true, {});
		expect(jump.clears).toContain(4);
		expect(s.origins[4]).toEqual(lightGridMove(jumpTo, 64, null).origin);
	});

	it("leaves a changed light's cells to a refill once a cascade popping in is done", () => {
		const s = settled([0, 0, 0]);
		planLightGrid(s, jumpTo, 4, false, true, [], true, {});
		const near = { min: [5590, -10, -10], max: [5610, 10, 10] };
		const f = planLightGrid(s, jumpTo, 4, false, true, [near], true, {});
		// In a cascade still popping in, only its own bricks: a cell filled now
		// would be filled again, and ease in twice. Filled again whole after.
		const popping = [...Array(lightGridCascades(4)).keys()].filter((k) => s.plan.fresh(k));
		expect(popping).toContain(4);
		for (const k of popping) {
			expect(f.jobs.filter((j) => j.k === k).every((j) => j.fresh)).toBe(true);
			expect(s.refill[k]).toBe(true);
		}
	});

	it("is as before without it: a jump hides the cascade, the next coarser read", () => {
		const s = fresh();
		planLightGrid(s, [0, 0, 0], 4, true, true, []);
		for (let i = 0; i < 400 && lightGridFilling(s, 4, false); i++)
			planLightGrid(s, [0, 0, 0], 4, false, true, []);
		const jump = planLightGrid(s, jumpTo, 4, false, true, []);
		expect(jump.clears).toEqual([]);
		expect(s.hidden[0]).toBe(true);
	});
});

describe("a jump's bricks", () => {
	it("fills the bricks in view before those out of it, each nearest the eye first", () => {
		const s = settled([0, 0, 0]);
		// Looking along +x from the eye: the view is the half past it.
		const inView = (_min: readonly number[], max: readonly number[]) => max[0] > jumpTo[0];
		const rank = lightGridRank(s, jumpTo, 4, inView);
		const frames: { rank: number; inView: boolean; near: boolean }[][] = [];
		for (let i = 0; i < 400 && (i === 0 || lightGridFilling(s, 4, false)); i++) {
			const f = planLightGrid(s, jumpTo, 4, false, true, [], true, { rank });
			frames.push(
				f.jobs.map(({ k, region }) => {
					const size = 4 * 2 ** k;
					const min = region.min.map((c) => c * size);
					const max = region.min.map((c, a) => (c + region.count[a]) * size);
					// Near it: in it once grown by its own longest side.
					const grow = Math.max(...region.count) * size;
					const near = inView(
						min.map((v) => v - grow),
						max.map((v) => v + grow),
					);
					return { rank: rank(k, region), inView: inView(min, max), near };
				}),
			);
		}
		// Taken in rank, across every cascade: each frame's after the last's.
		for (let f = 1; f < frames.length; f++)
			expect(Math.min(...frames[f].map((j) => j.rank))).toBeGreaterThanOrEqual(
				Math.max(...frames[f - 1].map((j) => j.rank)),
			);
		// The first frame's all in view or beside it, and none away from it
		// before the last in it, but those a finer cascade covers (ranked last).
		expect(frames[0].every((j) => j.near)).toBe(true);
		let lastIn = -1;
		frames.forEach((f, i) => {
			if (f.some((j) => j.inView && j.rank < 2e7)) lastIn = i;
		});
		const firstOut = frames.findIndex((f) => f.some((j) => !j.near));
		expect(firstOut).toBeGreaterThan(0);
		expect(lastIn).toBeLessThanOrEqual(firstOut);
	});

	it("ranks a brick a finer cascade covers last, and one beside the view as in it", () => {
		const s = settled([0, 0, 0]);
		const eye = [0, 0, 0];
		const rank = lightGridRank(s, eye, 4, (_min, max) => max[0] > 0);
		// The 8-stud cascade's bricks at the eye, under the 4-stud one: last.
		const under = { min: [-4, -4, -4], count: [8, 8, 8] };
		const out = { min: [-16, -16, -16], count: [8, 8, 8] };
		expect(rank(1, under)).toBeGreaterThan(rank(1, out));
		// Wholly behind the eye, but within its own size of the view: near it, so in.
		const beside = { min: [-8, 0, 0], count: [8, 8, 8] };
		expect(rank(0, beside)).toBeLessThan(1e7);
		const behind = { min: [-32, 0, 0], count: [8, 8, 8] };
		expect(rank(0, behind)).toBeGreaterThan(1e7);
	});

	it("cuts a region into bricks of the budget, every cell once", () => {
		const r = { min: [3, -16, 40], count: [32, 32, 32] };
		const bricks = brickRegion(r, 2048);
		expect(bricks.length).toBe(16);
		expect(bricks.every((b) => cells(b) === 2048)).toBe(true);
		expect(bricks.every((b) => Math.max(...b.count) <= 2 * Math.min(...b.count))).toBe(true);
		const seen = new Set<string>();
		for (const b of bricks)
			for (let x = 0; x < b.count[0]; x++)
				for (let y = 0; y < b.count[1]; y++)
					for (let z = 0; z < b.count[2]; z++)
						seen.add(`${b.min[0] + x},${b.min[1] + y},${b.min[2] + z}`);
		expect(seen.size).toBe(cells(r));
		expect(brickRegion({ min: [0, 0, 0], count: [3, 1, 1] }, 1).length).toBe(3);
	});
});

describe("Ambient lighting (1.1.0-canary.129)", () => {
	it("is Grid on a touch screen and Realtime elsewhere, unless set", () => {
		expect(ambientGrid(undefined)).toBe(false);
		expect(ambientGrid("auto")).toBe(false);
		expect(ambientGrid("auto", true)).toBe(true);
		expect(ambientGrid("grid")).toBe(true);
		expect(ambientGrid("realtime", true)).toBe(false);
	});
});

describe("Sky light reach", () => {
	it("is Studio's 512 studs on a touch screen and unlimited (0) elsewhere, unless set", () => {
		expect(SKY_LIGHT_REACH_TOUCH).toBe(512);
		expect(skyLightReach(undefined)).toBe(0);
		expect(skyLightReach("auto")).toBe(0);
		expect(skyLightReach("auto", true)).toBe(SKY_LIGHT_REACH_TOUCH);
		expect(skyLightReach("128")).toBe(128);
		expect(skyLightReach("256", true)).toBe(256);
		expect(skyLightReach("512")).toBe(512);
		expect(skyLightReach("unlimited", true)).toBe(0);
	});

	it("is unlimited on any screen from Level 24, as Ambient lighting's Realtime, unless set", () => {
		expect(skyLightReach("auto", true, 23)).toBe(SKY_LIGHT_REACH_TOUCH);
		expect(skyLightReach("auto", true, REALTIME_AMBIENT)).toBe(0);
		expect(skyLightReach("128", false, 25)).toBe(128);
	});

	it("offers each choice in Settings, Automatic first", () => {
		expect(VIEWPORT_SKY_REACHES.map((c) => c.value)).toEqual([
			"auto",
			"128",
			"256",
			"512",
			"unlimited",
		]);
		for (const c of VIEWPORT_SKY_REACHES)
			if (c.value !== "auto") expect(skyLightReach(c.value) === 0).toBe(c.value === "unlimited");
	});
});

describe("the coarse cells (1.1.0-canary.130)", () => {
	const middle = (o: number[]) =>
		o.map((v, a) => v + (SKY_COARSE_CELLS[a] * SKY_COARSE_SIZE[a]) / 2);

	it("stand round the eye, their middle on the step's grid", () => {
		expect(middle(coarseOrigin([0, 0, 0]))).toEqual([0, 0, 0]);
		// Along y on its own, finer step (SKY_COARSE_SNAP_Y).
		expect(middle(coarseOrigin([1079, 601, -625]))).toEqual([1024, 576, -640]);
		expect(coarseOrigin([1079, 601, -625]).every((v, a) => v % SKY_COARSE_SIZE[a] === 0)).toBe(
			true,
		);
	});

	it("move only once the eye crosses half a step", () => {
		const at = coarseOrigin([10, 10, 10]);
		expect(coarseOrigin([SKY_COARSE_SNAP / 2 - 1, 10, -SKY_COARSE_SNAP / 2 + 1])).toEqual(at);
		expect(coarseOrigin([SKY_COARSE_SNAP / 2 + 1, 10, 10])).not.toEqual(at);
		expect(coarseOrigin([10, SKY_COARSE_SNAP_Y / 2 - 1, 10])).toEqual(at);
		expect(coarseOrigin([10, SKY_COARSE_SNAP_Y / 2 + 1, 10])).not.toEqual(at);
	});

	/**
	 * Every point a touch screen looks the sky up for (within Sky light reach
	 * and its fade band) is read from the coarse cells alone, past their blend
	 * band, wherever the eye is in its step: an A12X's auditorium took the
	 * maps past the old box's edge, 450 studs ahead (5 Dec 2026).
	 */
	it("hold all of Sky light reach on a touch screen, past their blend band", () => {
		const [across, up] = coarseReach();
		expect(across).toBeGreaterThanOrEqual(SKY_LIGHT_REACH_TOUCH * SKY_LIGHT_REACH_FADE);
		// That auditorium's ceiling, 128 to 160 studs over the camera, and its floor 100 under.
		expect(up).toBeGreaterThanOrEqual(192);
		// Any eye, any point within reach of it: inside the box, the band away from each side.
		const span = SKY_COARSE_CELLS.map((n, a) => n * SKY_COARSE_SIZE[a]);
		const far = SKY_LIGHT_REACH_TOUCH * SKY_LIGHT_REACH_FADE;
		let seed = 7;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (let i = 0; i < 2000; i++) {
			const eye = [random() * 4000 - 2000, random() * 2000 - 500, random() * 4000 - 2000];
			const o = coarseOrigin(eye);
			const turn = random() * Math.PI * 2;
			const d = random() * far;
			const h = (random() * 2 - 1) * up;
			const p = [eye[0] + Math.cos(turn) * d, eye[1] + h, eye[2] + Math.sin(turn) * d];
			for (let a = 0; a < 3; a++) {
				expect(p[a] - o[a]).toBeGreaterThanOrEqual(SKY_COARSE_BAND[a] - 1e-9);
				expect(o[a] + span[a] - p[a]).toBeGreaterThanOrEqual(SKY_COARSE_BAND[a] - 1e-9);
			}
		}
	});

	/** A refill a frame's share at a time costs no more a frame than the 128 x 64 x 128 box's four slices did. */
	it("fill no more cells a frame than they did", () => {
		expect(SKY_COARSE_CELLS[0] * SKY_COARSE_CELLS[2] * SKY_COARSE_SLICES).toBeLessThanOrEqual(
			128 * 128 * 4 * 1.05,
		);
		// Two r8 textures and the mask: 13 MB.
		expect(3 * SKY_COARSE_CELLS[0] * SKY_COARSE_CELLS[1] * SKY_COARSE_CELLS[2]).toBeLessThan(
			14_000_000,
		);
	});

	it("are marked a frame's slices at a time as the whole box marks them", () => {
		const boxes = boxIndex(
			new Float32Array([
				// A floor, a slab over it, a tall wall and a beam across the top.
				-600, -2, -600, 600, 0, 600, -100, 8.5, -100, 100, 10.5, 100, 300, 0, -400, 304, 240, 400,
				-500, 200, -4, 500, 206, 4,
			]),
		);
		const origin = coarseOrigin([13, 40, -77]);
		const whole = cellBlock(boxes, origin, SKY_COARSE_CELLS, SKY_COARSE_SIZE, COARSE_PAD);
		const [nx, ny, nz] = SKY_COARSE_CELLS;
		for (let from = 0; from < ny; from += SKY_COARSE_SLICES) {
			const to = Math.min(ny, from + SKY_COARSE_SLICES);
			const part = cellBlock(
				boxes,
				[origin[0], origin[1] + from * SKY_COARSE_SIZE[1], origin[2]],
				[nx, to - from, nz],
				SKY_COARSE_SIZE,
				COARSE_PAD,
			);
			expect(part.spans).toEqual(whole.spans.slice(from, to));
			expect(part.mask).toEqual(whole.mask.subarray(from * nx * nz, to * nx * nz));
		}
		expect(whole.marked).toBeGreaterThan(0);
	});

	it("are filled again after one under way is finished, unless barely begun or the camera jumped", () => {
		const from = coarseOrigin([0, 0, 0]);
		const next = coarseOrigin([SKY_COARSE_SNAP, 0, 0]);
		const jump = coarseOrigin([3 * SKY_COARSE_SNAP, 0, 0]);
		const ny = SKY_COARSE_CELLS[1];
		expect(coarseRestarts(from, next, 0)).toBe(true);
		expect(coarseRestarts(from, next, ny / 4 - 1)).toBe(true);
		expect(coarseRestarts(from, next, ny / 4)).toBe(false);
		expect(coarseRestarts(from, next, ny - 2)).toBe(false);
		expect(coarseRestarts(from, jump, ny / 2)).toBe(true);
		expect(coarseRestarts(from, coarseOrigin([0, 3 * SKY_COARSE_SNAP_Y, 0]), ny / 2)).toBe(true);
	});
});
