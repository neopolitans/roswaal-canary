/** The touch sticks while something is drawn: a finger's, and never in a pen's way (`stickHands.ts`). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { StickHands } from "../src/extensions/placeEditor/app/viewport/stickHands.js";

const read = (path: string) =>
	readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("a finger on a stick", () => {
	it("has it from the first touch on, and for as long as it is down", () => {
		const hands = new StickHands();
		expect(hands.down(1, 100, 100, 0)).toBe(true);
		expect(hands.move(1, 101, 100)).toBe("stick");
		expect(hands.move(1, 160, 100)).toBe("stick");
		expect(hands.up(1)).toBe(true);
	});

	it("rests there while the pen is down, however far it slides", () => {
		const hands = new StickHands();
		expect(hands.penLands(0)).toEqual([]);
		expect(hands.down(1, 100, 100, 4000)).toBe(false);
		expect(hands.move(1, 180, 100)).toBe("rests");
		expect(hands.up(1)).toBe(false);
	});

	it("has it just after the pen only once it went somewhere, and is told of it once", () => {
		const hands = new StickHands();
		hands.penLands(0);
		hands.penLifts(1000);
		expect(hands.down(1, 100, 100, 1100)).toBe(false);
		expect(hands.move(1, 110, 100)).toBe("rests");
		expect(hands.move(1, 130, 100)).toBe("takes");
		expect(hands.move(1, 140, 100)).toBe("stick");
		expect(hands.up(1)).toBe(true);
		expect(hands.down(2, 100, 100, 2000)).toBe(true);
	});

	it("lets go of it as the pen lands right after it, and flies on where it was there before", () => {
		const hands = new StickHands();
		hands.down(1, 100, 100, 0);
		hands.down(2, 900, 100, 900);
		expect(hands.penLands(1000)).toEqual([2]);
		expect(hands.move(1, 130, 100)).toBe("stick");
		expect(hands.move(2, 930, 100)).toBe("rests");
		expect(hands.up(2)).toBe(false);
	});
});

describe("the sticks in Shape and Sketch", () => {
	it("are in every room, and give way to what draws", () => {
		const css = read("../src/app/rooms.css");
		expect(css).not.toMatch(/\.vp-touch[^{]*\{\s*display: none/);
		expect(css).toContain(":root[data-draw-room] .next-layout .vp-touch:not(.vp-touch--placed)");
		const view = read("../src/extensions/placeEditor/app/Viewport.tsx");
		expect(view).toContain("return sticksGiveWay(");
	});
});
