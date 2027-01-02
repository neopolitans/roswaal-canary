/** The view's ball of axes: how large it is, and which end a finger takes. */

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matches } from "../src/app/settingsList.js";
import { endUnder } from "../src/extensions/placeEditor/app/viewport/ballPress.js";
import { BALL, BALL_START, readBall } from "../src/extensions/placeEditor/axisBall.js";
import { DRAWING } from "../src/extensions/placeEditor/settings/ownWords.js";

const ENDS = [
	{ id: "-X", x: 160, y: 100 },
	{ id: "+X", x: 40, y: 100 },
	{ id: "+Y", x: 100, y: 40 },
];

describe("a finger on the ball", () => {
	it("takes the nearest end within a fingertip", () => {
		expect(endUnder(40, 100, ENDS)).toBe("+X");
		expect(endUnder(52, 116, ENDS)).toBe("+X");
		expect(endUnder(88, 54, ENDS)).toBe("+Y");
	});

	it("reaches further where no other end is near, and takes none in the middle", () => {
		expect(endUnder(10, 110, ENDS)).toBe("+X");
		expect(endUnder(69, 69, ENDS)).toBeNull();
		expect(endUnder(100, 100, ENDS)).toBeNull();
	});

	it("takes the one in front where two lie over one another", () => {
		const along = [...ENDS, { id: "-Z", x: 101, y: 100 }, { id: "+Z", x: 99, y: 100 }];
		expect(endUnder(104, 100, along)).toBe("+Z");
		expect(endUnder(104, 126, along)).toBe("+Z");
	});
});

describe("its size", () => {
	beforeEach(() => vi.unstubAllGlobals());

	it("is the one kept, where it may have that", () => {
		expect(readBall("1.75")).toBe(1.75);
		for (const none of [null, "", "x", "0.5", "9"]) expect(readBall(none)).toBeNull();
		expect(BALL_START.mouse).toBe(1);
		expect(BALL_START.touch).toBeGreaterThan(1);
		expect(BALL).toEqual({ min: 0.75, max: 2.5 });
	});

	it("is found by what it is called, and stops before a third of the window", () => {
		const { title, help, words } = DRAWING.axisBall;
		for (const said of ["ball", "orb", "axes", "compass", "gizmo", "size"])
			expect(matches(said, title, help, ...words), said).toBe(true);
		const css = readFileSync(new URL("../src/app/rooms.css", import.meta.url), "utf8");
		expect(css).toContain("--ball: min(calc(var(--ball-own) * var(--ball-size, 1)), 30vw, 34vh);");
	});
});
