/** The browser's own menu does not come over what a pen is setting: see `penMenu.ts`. */

import { expect, it } from "vitest";
import { keptAway } from "../src/app/penMenu.js";

it("is kept away from a pen and a finger, and left to a mouse, to writing and to links", () => {
	expect(keptAway("pen", false, false)).toBe(true);
	expect(keptAway("touch", false, false)).toBe(true);
	expect(keptAway("mouse", false, false)).toBe(false);
	expect(keptAway("pen", true, false)).toBe(false);
	// Whoever has a menu of its own there has heard it already.
	expect(keptAway("pen", false, true)).toBe(false);
});
