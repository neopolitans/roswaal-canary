/**
 * A panel tucked aside while something is dragged out of it: which edge it
 * goes to, how far, and when it comes back. The slide itself is checked in a
 * browser; this is the arithmetic and the order of events.
 */

import { describe, expect, it } from "vitest";
import {
	overTucked,
	TUCK_SLIVER,
	type TuckPhase,
	tuckEdge,
	tuckOffset,
	tuckPhase,
} from "../src/app/dragTuck.js";

const tablet = { width: 1024, height: 768 };
const phone = { width: 390, height: 844 };

describe("the edge a panel tucks toward", () => {
	it("is a drawer's own side", () => {
		expect(tuckEdge({ left: 8, top: 60, width: 340, height: 700 }, tablet)).toBe("left");
		expect(tuckEdge({ left: 676, top: 60, width: 340, height: 700 }, tablet)).toBe("right");
	});

	it("is the nearer side of the window for a floating card", () => {
		expect(tuckEdge({ left: 200, top: 100, width: 300, height: 400 }, tablet)).toBe("left");
		expect(tuckEdge({ left: 520, top: 100, width: 300, height: 400 }, tablet)).toBe("right");
	});

	it("is down for a phone's sheet, which is as wide as the screen", () => {
		expect(tuckEdge({ left: 6, top: 300, width: 378, height: 538 }, phone)).toBe("bottom");
	});

	it("is up for a wide panel in the top half", () => {
		expect(tuckEdge({ left: 6, top: 10, width: 378, height: 200 }, phone)).toBe("top");
	});
});

describe("how far a tucked panel moves", () => {
	it("leaves a strip of a left drawer at the left edge", () => {
		const rect = { left: 8, top: 60, width: 340, height: 700 };
		const offset = tuckOffset(rect, tablet);
		expect(offset).toEqual({ x: TUCK_SLIVER - 348, y: 0 });
		expect(rect.left + rect.width + offset.x).toBe(TUCK_SLIVER);
	});

	it("leaves a strip of a right drawer at the right edge", () => {
		const rect = { left: 676, top: 60, width: 340, height: 700 };
		const offset = tuckOffset(rect, tablet);
		expect(rect.left + offset.x).toBe(tablet.width - TUCK_SLIVER);
		expect(offset.y).toBe(0);
	});

	it("leaves a strip of a phone's sheet along the bottom", () => {
		const rect = { left: 6, top: 300, width: 378, height: 538 };
		const offset = tuckOffset(rect, phone);
		expect(offset.x).toBe(0);
		expect(rect.top + offset.y).toBe(phone.height - TUCK_SLIVER);
	});

	it("never moves a panel back toward the middle", () => {
		// Already further off each edge than a strip.
		expect(tuckOffset({ left: -290, top: 0, width: 300, height: 300 }, tablet, "left").x).toBe(0);
		expect(tuckOffset({ left: 1010, top: 0, width: 300, height: 300 }, tablet, "right").x).toBe(0);
		expect(tuckOffset({ left: 0, top: -290, width: 300, height: 300 }, tablet, "top").y).toBe(0);
		expect(tuckOffset({ left: 0, top: 760, width: 300, height: 300 }, tablet, "bottom").y).toBe(0);
	});
});

describe("a drag over a tucked panel's strip", () => {
	const rect = { left: 300, top: 100, width: 300, height: 400 };
	const offset = tuckOffset(rect, tablet);

	it("is on it where the panel rests, not where it was", () => {
		expect(offset.x).toBe(TUCK_SLIVER - 600);
		expect(overTucked({ x: 20, y: 200 }, rect, offset)).toBe(true);
		expect(overTucked({ x: 400, y: 200 }, rect, offset)).toBe(false);
		expect(overTucked({ x: 20, y: 600 }, rect, offset)).toBe(false);
	});
});

describe("a panel through one drag", () => {
	const run = (steps: [inside: boolean, onStrip: boolean][], from: TuckPhase = "home") =>
		steps.reduce<TuckPhase[]>((seen, [inside, onStrip]) => {
			seen.push(tuckPhase(seen[seen.length - 1] ?? from, inside, onStrip));
			return seen;
		}, []);

	it("stays while the drag is inside it, for a drop into a folder", () => {
		expect(
			run([
				[true, false],
				[true, false],
			]),
		).toEqual(["home", "home"]);
	});

	it("tucks once the drag leaves it, and stays tucked over the editor", () => {
		expect(
			run([
				[true, false],
				[false, false],
				[false, false],
			]),
		).toEqual(["home", "tucked", "tucked"]);
	});

	it("does not come back for sliding under a pointer that has just left it", () => {
		expect(tuckPhase("tucked", true, false)).toBe("tucked");
	});

	it("comes back when the drag is over its strip", () => {
		expect(tuckPhase("tucked", true, true)).toBe("returning");
	});

	it("does not tuck again until the drag has been inside it", () => {
		// A window comes back to where it was, which need not be under the pointer.
		expect(
			run(
				[
					[false, false],
					[false, true],
					[true, false],
					[false, false],
				],
				"returning",
			),
		).toEqual(["returning", "returning", "home", "tucked"]);
	});
});
