/** A pinch and a wheel along the middle of the view, and the walls there: `viewport/zoomAhead.ts`. */

import { describe, expect, it } from "vitest";
import { ZoomAhead } from "../src/extensions/placeEditor/app/viewport/zoomAhead.js";
import { STOPS } from "../src/extensions/placeEditor/app/viewport/zoomOn.js";

/** A camera at 0 that looks along a line with `walls` on it, each from one place to another, and turns round what is `dist` ahead. */
function along(dist: number, walls: readonly (readonly [number, number])[]) {
	const cam = { at: 0, dist, zoom: null as ZoomAhead | null };
	const far = () => {
		// A wall one is in is passed through.
		const ahead = walls.filter(([from]) => from > cam.at).map(([from]) => from - cam.at);
		return ahead.length > 0 ? Math.min(...ahead) : null;
	};
	const go = (factor: number) => {
		const goes = (cam.zoom as ZoomAhead).goes(factor, cam.dist, far());
		cam.at += goes;
		cam.dist = Math.max(Math.min(cam.dist, 2), cam.dist - goes);
	};
	return {
		cam,
		/** Fingers that spread to so many times as far apart, in many small steps; and perhaps back again. */
		pinch: (...times: number[]) => {
			cam.zoom = new ZoomAhead(cam.dist, "hand");
			for (const by of times) for (let i = 0; i < 40; i++) go((1 / by) ** (1 / 40));
			return cam.at;
		},
		/** So many notches ahead, or back; as one with those before it, or `anew`. */
		turn: (notches: number, anew = false) => {
			if (anew || !cam.zoom) cam.zoom = new ZoomAhead(cam.dist, "wheel");
			for (let i = 0; i < Math.abs(notches); i++) go(Math.exp(notches > 0 ? -0.12 : 0.12));
			return cam.at;
		},
	};
}

describe("a pinch", () => {
	it("stops before a wall however far it goes, and goes through with another", () => {
		const view = along(60, [[40, 41]]);
		expect(view.pinch(30)).toBeLessThanOrEqual(40 - STOPS);
		expect(view.cam.at).toBeGreaterThan(40 - STOPS * 1.35);
		expect(view.pinch(2.5)).toBeGreaterThan(41);
	});
	it("is where it was once the fingers are back, though they went on at the wall", () => {
		expect(along(60, [[40, 41]]).pinch(8, 1 / 8)).toBeCloseTo(0);
		expect(along(60, []).pinch(8, 1 / 8)).toBeCloseTo(0);
	});
	it("is as it was with nothing there, and away from a wall", () => {
		expect(along(60, []).pinch(2)).toBeCloseTo(30);
		expect(along(60, [[3, 4]]).pinch(0.5)).toBeCloseTo(-60);
	});
	it("goes on from the one to the next, and stops there", () => {
		const view = along(60, [
			[20, 21],
			[50, 51],
		]);
		view.pinch(30);
		expect(view.pinch(30)).toBeGreaterThan(21);
		expect(view.cam.at).toBeLessThanOrEqual(50 - STOPS);
	});
});

describe("a wheel", () => {
	it("slows down at a wall, holds a few notches and goes through, without being let go of", () => {
		const view = along(60, [[40, 41]]);
		let there = 0;
		let through = 0;
		for (let i = 1; !through && i < 100; i++) {
			const at = view.turn(1);
			if (!there && at > 40 - STOPS * 1.35) there = i;
			if (at > 41) through = i;
		}
		expect(there).toBeGreaterThan(5);
		// Three that hold, and three for the wall and what is before it.
		expect(through - there).toBeGreaterThanOrEqual(4);
		expect(through - there).toBeLessThanOrEqual(8);
	});
	it("is not held again by what stands close behind", () => {
		const view = along(30, [
			[20, 20.5],
			[21, 21.3],
			[22.5, 23],
		]);
		let last = 0;
		let held = 0;
		for (let i = 0; i < 60 && view.cam.at < 24; i++) {
			const at = view.turn(1);
			if (at - last < 0.4) held++;
			last = at;
		}
		expect(view.cam.at).toBeGreaterThan(23);
		expect(held).toBeLessThanOrEqual(6);
	});
	it("goes through at once where it is turned anew there", () => {
		const view = along(60, [[40, 41]]);
		while (view.cam.at < 40 - STOPS * 1.3) view.turn(1);
		const at = view.cam.at;
		expect(view.turn(1, true) - at).toBeGreaterThan(1);
	});
	it("goes back freely, a wall before it or not", () => {
		const view = along(60, [[40, 41]]);
		view.turn(14);
		const { at, dist } = view.cam;
		expect(at - view.turn(-1)).toBeCloseTo(dist * (Math.exp(0.12) - 1));
	});
});
