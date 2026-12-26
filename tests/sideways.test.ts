/**
 * The 3D view on a phone held sideways: what the rails hold, where a touch may
 * start a stick, and which touch is a stick's rather than a tap or a pinch.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	EDGE,
	FloatingSticks,
	MARGIN,
	PINCH_WITHIN,
	RISE,
	railMore,
	rails,
	railsKept,
	riseArea,
	riseBox,
	riseLeft,
	STICK_GIVE,
	STICK_REACH,
	stickAt,
	stickPush,
	stickZones,
} from "../src/extensions/placeEditor/app/viewport/sideways.js";
import { isClear } from "../src/extensions/placeEditor/app/viewport/touchPlace.js";
import { barGroups } from "../src/extensions/placeEditor/app/viewport/viewActions.js";

const read = (path: string) =>
	readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** An iPhone in Safari and from the Home Screen, a small Android phone, and the smallest iPhones. */
const SIZES = [
	[734, 322],
	[852, 393],
	[640, 360],
	[667, 325],
	[568, 320],
] as const;

describe("the rails", () => {
	it("keep every tile of the wide bar on a rail, in More, or among More's panels", () => {
		const { left, right } = rails(false);
		const held = [...left.head, ...left.foot, ...right.head, ...right.foot, ...railMore()];
		for (const id of barGroups(false, true).flat())
			expect(held.includes(id) || id === "datamodel" || id === "properties", id).toBe(true);
		expect(new Set(held).size).toBe(held.length);
	});

	it("fit the shortest screen at 44 points and 4 between", () => {
		for (const { head, foot } of Object.values(rails(false)))
			expect((head.length + foot.length) * 48 + 8 + 12).toBeLessThanOrEqual(320);
	});

	it("leave Move, Rotate, Scale, Undo and Show when hidden", () => {
		const { left, right } = rails(true);
		expect([...left.head, ...left.foot]).toEqual(["move", "rotate", "scale", "undo"]);
		expect([...right.head, ...right.foot]).toEqual(["show"]);
	});
});

describe("the sticks' zones", () => {
	it("keep a margin from the rails, the row and the edge, and leave a middle", () => {
		for (const [w, h] of SIZES) {
			const { move, look } = stickZones(w, h);
			expect(move.left, `${w}`).toBe(58 + MARGIN);
			expect(w - look.right, `${w}`).toBe(58 + MARGIN);
			expect(h - move.bottom, `${w}`).toBe(50 + MARGIN);
			expect(move.top, `${w}`).toBe(EDGE);
			expect(move.right - move.left, `${w}`).toBeGreaterThanOrEqual(120);
			expect(look.left - move.right, `${w}`).toBeGreaterThanOrEqual(120);
		}
	});

	it("say which stick a touch would be, and none in the margins or the middle", () => {
		const at = (x: number, y: number) => stickAt(x, y, 734, 322);
		expect(at(150, 150)).toBe("move");
		expect(at(600, 150)).toBe("look");
		for (const [x, y] of [
			[66, 150],
			[367, 150],
			[668, 150],
			[150, EDGE - 1],
			[150, 260],
		])
			expect(at(x, y), `${x}, ${y}`).toBeNull();
	});

	it("have Up and Down beside the look stick's, on its left, clear of the other", () => {
		for (const [w, h] of SIZES) {
			const { move, look } = stickZones(w, h);
			const left = riseLeft(w, h);
			expect(left + RISE, `${w}`).toBe(look.left - MARGIN);
			expect(left, `${w}`).toBeGreaterThan(move.right);
		}
	});
});

describe("a stick's push", () => {
	it("is none within the give, and full at its reach and past it", () => {
		expect(stickPush(STICK_GIVE - 1, 0).push).toEqual([0, 0]);
		expect(stickPush(STICK_REACH, 0).push).toEqual([1, 0]);
		const far = stickPush(0, -300);
		expect(far.push[1]).toBeCloseTo(-1);
		expect(far.y).toBeCloseTo(-STICK_REACH);
	});
});

function sticks() {
	const pushes: [string, number, number][] = [];
	const rings: [string, boolean][] = [];
	const s = new FloatingSticks(
		(stick, x, y) => pushes.push([stick, x, y]),
		(stick, thumb) => rings.push([stick, thumb !== null]),
	);
	return { s, pushes, rings };
}

describe("the floating sticks", () => {
	it("are a tap until the thumb moves, and push nothing till then", () => {
		const { s, pushes } = sticks();
		expect(s.down(1, "move", 100, 100, 0)).toBe(true);
		s.move(1, 102, 101);
		expect(pushes).toEqual([]);
		expect(s.up(1)?.flying).toBe(false);
	});

	it("fly from where the thumb landed, and stay a stick's back at the middle", () => {
		const { s, pushes, rings } = sticks();
		s.down(1, "move", 100, 100, 0);
		s.move(1, 100, 100 - STICK_REACH);
		expect(pushes.at(-1)).toEqual(["move", 0, -1]);
		s.move(1, 100, 100);
		expect(pushes.at(-1)).toEqual(["move", 0, 0]);
		expect(s.up(1)?.flying).toBe(true);
		expect(rings.at(-1)).toEqual(["move", false]);
	});

	it("take one thumb each, and both at once", () => {
		const { s } = sticks();
		expect(s.down(1, "move", 100, 100, 0)).toBe(true);
		expect(s.down(2, "move", 120, 100, 0)).toBe(false);
		expect(s.joined("look", 10)).toBeNull();
		expect(s.down(3, "look", 600, 100, 10)).toBe(true);
		expect(s.size).toBe(2);
	});

	it("give a thumb up to a pinch when a second finger lands off the other stick", () => {
		for (const stick of [null, "move"] as const) {
			const { s, rings } = sticks();
			s.down(1, "move", 100, 100, 0);
			expect(s.joined(stick, 5000)?.id, `${stick}`).toBe(1);
			expect(s.size).toBe(0);
			expect(rings.at(-1)).toEqual(["move", false]);
		}
	});

	it("give up one that has flown only while it has just landed", () => {
		const flown = () => {
			const { s } = sticks();
			s.down(1, "move", 100, 100, 0);
			s.move(1, 100, 60);
			return s;
		};
		expect(flown().joined(null, PINCH_WITHIN - 1)?.id).toBe(1);
		expect(flown().joined(null, PINCH_WITHIN + 1)).toBeNull();
	});

	it("are no tap once Up or Down is pressed beside them", () => {
		const { s } = sticks();
		s.down(1, "move", 100, 100, 0);
		s.fly();
		expect(s.up(1)?.flying).toBe(true);
	});

	it("let go of all at once", () => {
		const { s, pushes } = sticks();
		s.down(1, "move", 100, 100, 0);
		s.down(2, "look", 600, 100, 0);
		s.clear();
		expect(s.size).toBe(0);
		expect(pushes).toEqual([
			["move", 0, 0],
			["look", 0, 0],
		]);
	});
});

describe("the rails as theme.css draws them", () => {
	const css = read("../src/app/theme.css");
	const rule = (selector: string) => {
		const at = css.indexOf(`\n${selector} {`);
		expect(at, selector).toBeGreaterThan(-1);
		return css.slice(at, css.indexOf("}", at));
	};

	it("are the width the zones are measured from", () => {
		expect(rule(".vp-rail")).toContain("width: 52px");
		expect(rule(".vp-rail--left")).toContain("left: 6px");
		expect(rule(".vp-rail--right")).toContain("right: 6px");
	});

	it("take no touch on their tiles while asleep, and let none through", () => {
		expect(rule(".vp-rail")).toContain("pointer-events: auto");
		expect(rule(".vp-rail--asleep > *")).toContain("pointer-events: none");
	});

	it("keep Safari's press off a thumb held in a zone, through the touch's own default", () => {
		const controller = read("../src/extensions/placeEditor/app/viewport/controller.ts");
		const at = controller.indexOf("private attachSticks(");
		const body = controller.slice(at, controller.indexOf("private attachGizmo("));
		expect(body).toContain('addEventListener("touchstart", hold, { passive: false })');
		expect(body).toContain('"touchmove"');
	});
});

describe("Up and Down put elsewhere", () => {
	it("start clear, and anywhere they may go is off the rails and the row", () => {
		for (const [w, h] of SIZES) {
			const area = riseArea(w, h);
			const kept = railsKept(w, h);
			const start = riseBox(w, h);
			expect(start.x).toBe(riseLeft(w, h));
			expect(isClear(start, area, kept)).toBe(true);
			expect(isClear(area, area, kept)).toBe(true);
		}
	});
});
