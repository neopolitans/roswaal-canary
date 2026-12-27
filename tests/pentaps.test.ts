/** A pen that turns the view in short strokes over a part takes hold of nothing: `viewport/penTaps.ts`. */

import { expect, it } from "vitest";
import { PenTaps } from "../src/extensions/placeEditor/app/viewport/penTaps.js";

it("leaves what a stroke that was a tap picked where it is, right after it", () => {
	const taps = new PenTaps();
	expect(taps.holds(0, [7])).toBe(true);
	taps.tapped(1000, []);
	expect(taps.holds(1120, [7])).toBe(false);
	// Another short one, and the next: it was none of theirs to pick either.
	taps.tapped(1150, [7]);
	expect(taps.holds(1300, [7])).toBe(false);
});
it("holds what was picked before, and what has been seen picked", () => {
	const taps = new PenTaps();
	taps.tapped(1000, [7]);
	expect(taps.holds(1100, [7])).toBe(true);
	taps.tapped(5000, [7]);
	expect(taps.holds(5100, [9])).toBe(false);
	expect(taps.holds(5500, [9])).toBe(true);
});
