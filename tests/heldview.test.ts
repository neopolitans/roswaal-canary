/** A view moved with Space or a pen's button held: `heldView.ts`, and where a zoom in 3D goes. */

import { beforeEach, describe, expect, it } from "vitest";
import {
	type HeldEvent,
	type HeldHost,
	HeldPointer,
	heldMove,
	heldZoom,
} from "../src/app/heldView.js";
import {
	dragMode,
	MIN_DIST,
	zoomTowards,
} from "../src/extensions/placeEditor/app/viewport/tools.js";

const NO_KEYS = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
let log: string[] = [];
let mine = true;
const host = (button: HeldHost["button"]): HeldHost => ({
	on: () => mine,
	button,
	turn: (dx, dy, button) => log.push(`${button ? "button turns" : "turn"} ${dx},${dy}`),
	move: (dx, dy) => log.push(`move ${dx},${dy}`),
	zoom: (factor, x, y, begins) =>
		log.push(`zoom ${factor < 1 ? "in" : "out"} ${x},${y}${begins ? " begins" : ""}`),
});
let held: HeldPointer;
const did = () => log.splice(0);
const at = (x: number, y: number, more: Partial<HeldEvent> = {}): HeldEvent => ({
	...NO_KEYS,
	pointerId: 1,
	pointerType: "pen",
	clientX: x,
	clientY: y,
	button: 0,
	buttons: 1,
	...more,
});
const HOVER = { button: -1, buttons: 0 };
const BARREL = { button: 2, buttons: 2 };

beforeEach(() => {
	log = [];
	mine = true;
	held = new HeldPointer(host("held"));
});

describe("what the keys make of a drag", () => {
	it("turns, moves with Shift, and zooms with Ctrl, Cmd or Alt, Shift or not", () => {
		expect(heldMove(NO_KEYS)).toBe("turn");
		expect(heldMove({ ...NO_KEYS, shiftKey: true })).toBe("move");
		for (const key of ["ctrlKey", "metaKey", "altKey"] as const) {
			expect(heldMove({ ...NO_KEYS, [key]: true })).toBe("zoom");
			expect(heldMove({ ...NO_KEYS, shiftKey: true, [key]: true })).toBe("zoom");
		}
	});

	it("zooms nearer up and to the right, and back to where it was", () => {
		expect(heldZoom(0, -10)).toBeLessThan(1);
		expect(heldZoom(10, 0)).toBeLessThan(1);
		expect(heldZoom(0, 10)).toBeGreaterThan(1);
		expect(heldZoom(7, -20) * heldZoom(-7, 20)).toBeCloseTo(1);
	});

	it("is what the right button and a pen's do in the 3D view, but that they look round", () => {
		const right = (pointerType: string, keys = {}) =>
			dragMode({ button: 2, pointerType, ...NO_KEYS, ...keys }, "select");
		expect([right("mouse"), right("pen")]).toEqual(["look", "look"]);
		for (const type of ["mouse", "pen"]) {
			expect(right(type, { shiftKey: true })).toBe("pan");
			expect(right(type, { ctrlKey: true })).toBe("zoom");
			expect(right(type, { altKey: true })).toBe("zoom");
		}
	});
});

describe("a pointer with Space held", () => {
	it("leaves every press alone without it, a finger's with it, and all while the view is another's", () => {
		expect(held.down(at(0, 0))).toBe(false);
		held.space = true;
		expect(held.down(at(0, 0, { pointerType: "touch" }))).toBe(false);
		mine = false;
		expect(held.down(at(0, 0))).toBe(false);
		expect(held.move(at(5, 0, HOVER))).toBe(false);
	});

	it("changes what it does as the keys change, each from where the pointer is", () => {
		held.space = true;
		expect(held.down(at(10, 10, { pointerType: "mouse" }))).toBe(true);
		const go = (x: number, y: number, keys = {}) =>
			held.move(at(x, y, { pointerType: "mouse", ...keys }));
		go(20, 10);
		go(20, 0, { ctrlKey: true });
		go(20, 30, { ctrlKey: true });
		go(25, 30, { shiftKey: true });
		// Space let go of in the middle of it: the drag goes on.
		held.space = false;
		go(26, 30);
		expect(held.up({ pointerId: 1 })).toEqual({ pressed: false });
		expect(did()).toEqual([
			"turn 10,0",
			"zoom in 20,10 begins",
			"zoom out 20,10",
			"move 5,0",
			"turn 1,0",
		]);
		expect(go(40, 30)).toBe(false);
	});

	it("zooms towards where the pen came down, with the key down already", () => {
		held.space = true;
		held.down(at(50, 60, { ctrlKey: true }));
		held.move(at(50, 40, { ctrlKey: true }));
		held.move(at(50, 30, { ctrlKey: true }));
		expect(did()).toEqual(["zoom in 50,60 begins", "zoom in 50,60"]);
	});

	it("moves the view with a pen held over it, and goes on from where it lands", () => {
		held.space = true;
		expect(held.move(at(0, 0, HOVER))).toBe(true);
		held.move(at(8, 0, HOVER));
		expect(held.down(at(30, 0))).toBe(true);
		held.move(at(31, 0));
		held.up({ pointerId: 1 });
		held.space = false;
		expect(held.move(at(60, 0, HOVER))).toBe(false);
		expect(did()).toEqual(["turn 8,0", "turn 1,0"]);
	});
});

describe("a pen's button", () => {
	it("is held as Space is, and is a press for the menu where it stays", () => {
		expect(held.down(at(0, 0, BARREL))).toBe(true);
		held.move(at(2, 1, BARREL));
		expect(held.up({ pointerId: 1 })).toEqual({ pressed: true });
		expect(did()).toEqual([]);
		held.down(at(0, 0, BARREL));
		held.move(at(9, 0, BARREL));
		held.move(at(9, -9, { ...BARREL, ctrlKey: true }));
		expect(held.up({ pointerId: 1 })).toEqual({ pressed: false });
		expect(did()).toEqual(["button turns 9,0", "zoom in 9,0 begins"]);
	});

	it("is a view's own where that has a use for it, but over the view", () => {
		held = new HeldPointer(host("own"));
		expect(held.down(at(0, 0, BARREL))).toBe(false);
		held.up({ pointerId: 1 });
		held.move(at(0, 0, BARREL));
		held.move(at(4, 0, BARREL));
		expect(did()).toEqual(["button turns 4,0"]);
		// Down again for the view's own, it is not taken for one held over it.
		held.down(at(0, 0, BARREL));
		expect(held.move(at(9, 0, BARREL))).toBe(false);
		held.up({ pointerId: 1 });
		expect(held.move(at(9, 0, BARREL))).toBe(true);
	});

	it("is no mouse's", () => {
		expect(held.down(at(0, 0, { ...BARREL, pointerType: "mouse" }))).toBe(false);
	});
});

describe("a zoom towards a place", () => {
	const cam = { eye: [0, 0, 100], back: [0, 0, 1], dist: 100 };
	const aside = [30, 20, 40];
	const eyeOf = ({ target, dist }: { target: number[]; dist: number }) =>
		target.map((v, a) => v + cam.back[a] * dist);
	/** Which way it is from the camera, as the picture has it. */
	const seen = (eye: readonly number[]) =>
		[0, 1].map((a) => (aside[a] - eye[a]) / (eye[2] - aside[2]));

	it("keeps it where it is in the picture, nearer and further", () => {
		for (const factor of [0.5, 0.9, 1.7]) {
			const eye = eyeOf(zoomTowards(cam, aside, factor));
			seen(eye).forEach((v, a) => expect(v).toBeCloseTo(seen(cam.eye)[a]));
		}
	});

	it("is undone by the same drag back", () => {
		const near = zoomTowards(cam, aside, 0.5);
		const back = zoomTowards({ ...cam, eye: eyeOf(near), dist: near.dist }, near.to, 2);
		eyeOf(back).forEach((v, a) => expect(v).toBeCloseTo(cam.eye[a]));
		expect(back.dist).toBeCloseTo(cam.dist);
	});

	it("goes on past it where it is reached, and never stops", () => {
		let now = { ...cam };
		let to = [...aside];
		for (let i = 0; i < 40; i++) {
			const next = zoomTowards(now, to, 0.8);
			const eye = eyeOf(next);
			expect(Math.hypot(...eye.map((v, a) => v - now.eye[a]))).toBeGreaterThan(0.3);
			now = { ...cam, eye, dist: next.dist };
			to = next.to;
		}
		expect(now.eye[2]).toBeLessThan(aside[2]);
		expect(now.dist).toBe(MIN_DIST);
	});
});
