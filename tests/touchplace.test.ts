/**
 * The touch controls where a user put them: kept from the nearest edges, in
 * the nearest clear place where a spot is off the screen or taken, and the
 * default for anything stored that does not read.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	type Anchor,
	type Arrangement,
	anchorOf,
	anchorsOf,
	arranged,
	type Box,
	type Boxes,
	boxAt,
	isClear,
	NUDGE,
	nearestClear,
	nudged,
	readArrangements,
	TOUCH_CONTROLS,
} from "../src/extensions/placeEditor/app/viewport/touchPlace.js";

/** A phone held upright, 393 by 852: the area, and the bar, the row and the View button. */
const AREA: Box = { x: 10, y: 66, w: 373, h: 776 };
const KEPT: Box[] = [
	{ x: 9.5, y: 788, w: 374, h: 54 },
	{ x: 21.5, y: 736, w: 350, h: 44 },
	{ x: 329, y: 66, w: 44, h: 44 },
];
/** The default there, as theme.css has it. */
const DEFAULT: Boxes = {
	move: { x: 40, y: 604, w: 120, h: 120 },
	look: { x: 233, y: 604, w: 120, h: 120 },
	rise: { x: 173, y: 618, w: 48, h: 106 },
};
const ARRANGED = anchorsOf(DEFAULT, AREA);

/** Wholly on the screen, off what is kept clear, and off each other. */
function sound(boxes: Boxes, area: Box, kept: Box[]): boolean {
	return TOUCH_CONTROLS.every((id) =>
		isClear(boxes[id], area, [
			...kept,
			...TOUCH_CONTROLS.filter((o) => o !== id).map((o) => boxes[o]),
		]),
	);
}

describe("a control's place", () => {
	it("is its distance from the nearest two edges, and comes back the same", () => {
		expect(ARRANGED.move).toEqual({ h: "left", x: 30, v: "bottom", y: 118 });
		expect(ARRANGED.look).toEqual({ h: "right", x: 30, v: "bottom", y: 118 });
		expect(arranged(ARRANGED, DEFAULT, AREA, KEPT)).toEqual(DEFAULT);
	});

	it("stays by its own edges in a wider and shorter window", () => {
		const area = { x: 10, y: 66, w: 900, h: 700 };
		const boxes = arranged(ARRANGED, DEFAULT, area, []);
		expect(boxes?.move).toMatchObject({ x: 40, y: 528 });
		expect(boxes?.look).toMatchObject({ x: 760, y: 528 });
	});

	it("comes wholly inside a window too small for it, off everything there", () => {
		const far: Arrangement = {
			move: { h: "left", x: 900, v: "bottom", y: 2000 },
			look: { h: "right", x: 900, v: "top", y: 2000 },
			rise: { h: "left", x: 0, v: "top", y: 0 },
		};
		const boxes = arranged(far, DEFAULT, AREA, KEPT);
		expect(boxes && sound(boxes, AREA, KEPT)).toBe(true);
	});

	it("is the default's to draw where the three do not fit", () => {
		expect(arranged(ARRANGED, DEFAULT, { x: 0, y: 0, w: 200, h: 130 }, [])).toBeNull();
	});
});

describe("a control moved onto what it may not cover", () => {
	it("goes to the nearest clear place, wherever it is dropped", () => {
		const taken = [...KEPT, DEFAULT.look, DEFAULT.rise];
		for (let x = -80; x <= 420; x += 20)
			for (let y = -80; y <= 900; y += 20) {
				const box = nearestClear({ ...DEFAULT.move, x, y }, AREA, taken);
				expect(box && isClear(box, AREA, taken, 8)).toBe(true);
			}
	});

	it("stays where it is dropped where that is clear", () => {
		const at = { ...DEFAULT.move, x: 100, y: 300 };
		expect(nearestClear(at, AREA, KEPT)).toEqual(at);
	});

	it("has no nearer clear place than the one given", () => {
		const taken = [...KEPT, DEFAULT.look, DEFAULT.rise];
		const from = { ...DEFAULT.move, x: 200, y: 640 };
		const box = nearestClear(from, AREA, taken);
		if (!box) throw new Error("no place");
		const least = Math.hypot(box.x - from.x, box.y - from.y);
		for (let x = AREA.x; x <= AREA.x + AREA.w; x += 3)
			for (let y = AREA.y; y <= AREA.y + AREA.h; y += 3)
				if (isClear({ ...from, x, y }, AREA, taken, 8))
					expect(Math.hypot(x - from.x, y - from.y)).toBeGreaterThanOrEqual(least - 1);
	});
});

describe("a control moved a step", () => {
	it("goes one step, and stops at the edge", () => {
		const box = { ...DEFAULT.move, x: 13, y: 300 };
		expect(nudged(box, 0, -1, AREA, KEPT).y).toBe(300 - NUDGE);
		expect(nudged(box, -1, 0, AREA, KEPT).x).toBe(AREA.x);
		expect(nudged({ ...box, x: AREA.x }, -1, 0, AREA, KEPT).x).toBe(AREA.x);
	});

	it("goes past what is in its way, and stays put with nothing past it", () => {
		const wide = { ...AREA, w: 900 };
		const past = nudged({ ...DEFAULT.move, x: 45 }, 1, 0, wide, [DEFAULT.rise]);
		expect(past.x).toBeGreaterThanOrEqual(DEFAULT.rise.x + DEFAULT.rise.w + 8);
		expect(past.y).toBe(DEFAULT.move.y);
		const low = { ...DEFAULT.move, y: 608 };
		expect(nudged(low, 0, 1, AREA, KEPT)).toEqual(low);
	});
});

describe("what is stored", () => {
	it("reads back as it was saved, each way up apart", () => {
		expect(readArrangements(JSON.stringify({ upright: ARRANGED }))).toEqual({ upright: ARRANGED });
		expect(readArrangements(null)).toEqual({});
	});

	it("is the default for a shape with anything wrong in it, and keeps the other", () => {
		const wrong = [
			null,
			7,
			"x",
			[],
			{},
			{ ...ARRANGED, move: undefined },
			{ ...ARRANGED, look: { ...ARRANGED.look, h: "middle" } },
			{ ...ARRANGED, rise: { ...ARRANGED.rise, y: -5 } },
			{ ...ARRANGED, rise: { ...ARRANGED.rise, x: "30" } },
			{ ...ARRANGED, rise: { ...ARRANGED.rise, x: 1e300 } },
		];
		for (const upright of wrong)
			expect(readArrangements(JSON.stringify({ upright, sideways: ARRANGED }))).toEqual({
				sideways: ARRANGED,
			});
		for (const text of ["", "{", "null", "[]", "3", '"x"'])
			expect(readArrangements(text)).toEqual({});
	});

	it("keeps a place in whole pixels, never off the edge", () => {
		const anchor: Anchor = anchorOf({ x: 9.6, y: 700.4, w: 120, h: 120 }, AREA);
		expect(anchor).toEqual({ h: "left", x: 0, v: "bottom", y: 22 });
		expect(boxAt(anchor, { w: 120, h: 120 }, AREA)).toEqual({ x: 10, y: 700, w: 120, h: 120 });
	});
});

describe("the arranging mode", () => {
	const read = (path: string) =>
		readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
	const mode = read("../src/extensions/placeEditor/app/TouchLayout.tsx");
	const css = read("../src/app/theme.css");

	it("keeps Safari's own press off what is dragged, as the sticks do", () => {
		const quiet = mode.slice(mode.indexOf("function useQuiet"), mode.indexOf("function Quiet("));
		expect(quiet).toContain('addEventListener("touchstart", hold, { passive: false })');
		expect(quiet).toContain('addEventListener("touchmove", hold, { passive: false })');
		expect(quiet).toContain('addEventListener("contextmenu", hold)');
	});

	it("puts the sticks to sleep, and leaves the default's rules alone", () => {
		expect(css).toContain(
			".workspace[data-arranging] :is(.vp-view, .vp-touch *, .vp-rise--beside, .vp-rise--beside *) {\n\tpointer-events: none;",
		);
		expect(css).toContain("left: calc(40px + env(safe-area-inset-left, 0px));");
	});
});
