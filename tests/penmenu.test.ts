/** The browser's own menu does not come over what one is setting: see `penMenu.ts`. */

import { expect, it } from "vitest";
import { keptAway } from "../src/app/penMenu.js";

it("is kept away, whatever hand asks, and left to writing, to links and to text picked out", () => {
	expect(keptAway(false, false, false)).toBe(true);
	expect(keptAway(true, false, false)).toBe(false);
	expect(keptAway(false, true, false)).toBe(false);
	// Whoever has a menu of its own there has heard it already.
	expect(keptAway(false, false, true)).toBe(false);
});
