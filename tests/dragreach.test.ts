/** A drag goes as far as what is under the hand is: see `dragReach.ts`. */

import { expect, it } from "vitest";
import { dragReach } from "../src/extensions/placeEditor/app/viewport/dragReach.js";

it("is never less than it was, and more where the point turned round is nearer than what is seen", () => {
	expect(dragReach(60, 40)).toBe(60);
	expect(dragReach(60, null)).toBe(60);
	expect(dragReach(2, null)).toBe(2);
	// Zoomed in, with a cliff 200 studs off under the hand.
	expect(dragReach(2, 200)).toBeCloseTo(160, 9);
	expect(dragReach(2, 5000)).toBe(240);
	expect(dragReach(100, 5000)).toBe(800);
	expect(dragReach(100, Number.POSITIVE_INFINITY)).toBe(100);
});
