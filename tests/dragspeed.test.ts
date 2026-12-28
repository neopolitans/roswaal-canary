/** A drag of the view goes as far as Speed says, as flying does: the author's film, 28 December 2026. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";

const gone = (speed: number, dx: number, dy: number): number[] => {
	const view = new ViewportController({} as never);
	view.setSpeed(speed);
	const from = view.cameraPose().position;
	view.steerBy(dx, dy);
	return view.cameraPose().position.map((v, a) => v - from[a]);
};

beforeEach(() => vi.stubGlobal("devicePixelRatio", 1));
afterEach(() => vi.unstubAllGlobals());

describe("A drag of the view", () => {
	it("goes Speed times as far, the same way", () => {
		const one = gone(1, 120, -40);
		expect(Math.hypot(...one)).toBeGreaterThan(0);
		for (const speed of [0.25, 4, 20])
			gone(speed, 120, -40).forEach((v, a) => expect(v).toBeCloseTo(one[a] * speed, 6));
	});
});
