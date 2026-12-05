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
	coarseOrigin,
	coarseReach,
	coarseRestarts,
	LIGHT_CELL,
	LIGHT_GRID_CELLS,
	LIGHT_GRID_SLACK,
	lightGridCell,
	lightGridMove,
	lightGridSamples,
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
