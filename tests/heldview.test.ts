/** A view moved with Space or a pen's button held: `heldView.ts`, and where a zoom in 3D goes. */

import { beforeEach, describe, expect, it } from "vitest";
import { SpaceTap } from "../src/app/actions/open.js";
import {
	AIR_SLOP,
	AIR_WAIT,
	AltKept,
	type HeldEvent,
	type HeldHost,
	HeldPointer,
	heldMove,
	heldZoom,
	viewMoves,
} from "../src/app/heldView.js";
import { dragMode, MIN_DIST } from "../src/extensions/placeEditor/app/viewport/tools.js";
import { STOPS, ZoomOn } from "../src/extensions/placeEditor/app/viewport/zoomOn.js";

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
	timeStamp: 0,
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

describe("a press the view hands over", () => {
	const CTRL = { ctrlKey: true };

	it("does nothing until it is a drag, then zooms towards where it was pressed", () => {
		expect(held.down(at(50, 50, CTRL))).toBe(false);
		held.take(at(50, 50, CTRL));
		for (let i = 0; i < 20; i++) held.move(at(50 + (i % 2) * 3, 50 - (i % 3), CTRL));
		expect(did()).toEqual([]);
		held.move(at(50, 40, CTRL));
		held.move(at(50, 30, CTRL));
		expect(did()).toEqual(["zoom in 50,50 begins", "zoom in 50,50"]);
		// Ctrl let go of in the middle of it: the drag goes on as one with Space.
		held.move(at(60, 30));
		held.move(at(60, 20, { shiftKey: true }));
		expect(held.up({ pointerId: 1 })).toEqual({ pressed: false });
		expect(did()).toEqual(["turn 10,0", "move 0,-10"]);
	});

	it("opens no menu where it stays, and the next press is the view's again", () => {
		held.take(at(50, 50, CTRL));
		expect(held.up({ pointerId: 1 })).toEqual({ pressed: false });
		expect(held.down(at(50, 50))).toBe(false);
		expect(held.move(at(80, 50))).toBe(false);
		expect(did()).toEqual([]);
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
	type Cam = typeof cam;
	/** The camera after each of `factors`, one drag. */
	const zoomed = (on: ZoomOn, factors: readonly number[], from: Cam = cam): Cam =>
		factors.reduce((now, factor) => {
			const { target, dist } = on.by(factor, now);
			return { ...now, eye: target.map((v, a) => v + now.back[a] * dist), dist };
		}, from);
	const times = (n: number, factor: number) => Array.from({ length: n }, () => factor);
	const off = ({ eye }: Cam) => Math.hypot(...eye.map((v, a) => v - aside[a]));
	/** Which way it is from the camera, as the picture has it. */
	const seen = (eye: readonly number[]) =>
		[0, 1].map((a) => (aside[a] - eye[a]) / (eye[2] - aside[2]));

	it("keeps it where it is in the picture, nearer and further", () => {
		for (const thing of [true, false])
			for (const factor of [0.5, 0.9, 1.7]) {
				const { eye } = zoomed(new ZoomOn(cam.eye, aside, thing), [factor, factor]);
				seen(eye).forEach((v, a) => expect(v).toBeCloseTo(seen(cam.eye)[a]));
			}
	});

	it("is undone by the same drag back, from however near", () => {
		for (const thing of [true, false]) {
			const back = zoomed(new ZoomOn(cam.eye, aside, thing), [0.5, 0.6, 2, 1 / 0.6]);
			back.eye.forEach((v, a) => expect(v).toBeCloseTo(cam.eye[a]));
			expect(back.dist).toBeCloseTo(cam.dist);
		}
		const near = new ZoomOn(cam.eye, aside, true);
		const back = zoomed(near, [...times(30, 0.8), ...times(30, 1 / 0.8)]);
		back.eye.forEach((v, a) => expect(v).toBeCloseTo(cam.eye[a]));
	});

	it("slows down as a thing comes near, and stops before it however far the drag goes", () => {
		const on = new ZoomOn(cam.eye, aside, true);
		let now = cam;
		let step = Number.POSITIVE_INFINITY;
		for (let i = 0; i < 200; i++) {
			const next = zoomed(on, [0.9], now);
			const went = off(now) - off(next);
			expect(went).toBeLessThan(step + 1e-9);
			expect(off(next)).toBeGreaterThan(STOPS - 1e-6);
			[now, step] = [next, went];
		}
		expect(off(now)).toBeLessThan(STOPS * 1.1);
	});

	it("goes on through it with another drag", () => {
		const near = zoomed(new ZoomOn(cam.eye, aside, true), times(60, 0.9));
		const past = zoomed(new ZoomOn(near.eye, aside, true), times(20, 0.9), near);
		expect(past.eye[2]).toBeLessThan(aside[2]);
	});

	it("goes on for ever with nothing there", () => {
		const on = new ZoomOn(cam.eye, aside, false);
		let now = cam;
		for (let i = 0; i < 40; i++) {
			const next = zoomed(on, [0.8], now);
			expect(Math.hypot(...next.eye.map((v, a) => v - now.eye[a]))).toBeGreaterThan(0.3);
			now = next;
		}
		expect(now.eye[2]).toBeLessThan(aside[2]);
		expect(now.dist).toBe(MIN_DIST);
	});
});

describe("Shift and Space let go of", () => {
	const SHIFT = { shiftKey: true };
	/** The keys go down with the pen or the mouse over the view, and `meanwhile` comes before they are let go. */
	const opens = (meanwhile: (tap: SpaceTap) => void): boolean => {
		const tap = new SpaceTap(viewMoves);
		held.space = true;
		tap.begin();
		meanwhile(tap);
		held.space = false;
		held.leave();
		return tap.end();
	};

	it("open the search, with nothing done meanwhile", () => {
		expect(opens(() => {})).toBe(true);
	});

	it("open it with a pen held over the view that is not quite still, which stays where it is", () => {
		const still = opens(() => {
			for (const [x, y] of [
				[100, 100],
				[102, 101],
				[99, 103],
				[101, 98],
			])
				expect(held.move(at(x, y, { ...HOVER, ...SHIFT }))).toBe(true);
		});
		expect(did()).toEqual([]);
		expect(still).toBe(true);
	});

	it("open it where they are let go of soon, however far the pen in the air went", () => {
		const quick = opens(() => {
			for (const [x, t] of [
				[100, 0],
				[130, 80],
				[190, AIR_WAIT - 1],
			])
				expect(held.move(at(x, 100, { ...HOVER, ...SHIFT, timeStamp: t }))).toBe(true);
		});
		expect(did()).toEqual([]);
		expect(quick).toBe(true);
	});

	it("move the view after that by what the pen goes from there, with no jump", () => {
		opens(() => {
			held.move(at(100, 100, { ...HOVER, ...SHIFT }));
			held.move(at(190, 100, { ...HOVER, ...SHIFT, timeStamp: AIR_WAIT - 1 }));
			held.move(at(195, 100, { ...HOVER, ...SHIFT, timeStamp: AIR_WAIT }));
		});
		expect(did()).toEqual(["move 5,0"]);
	});

	it("do not once a pen in the air has moved the view, from where it was going by then", () => {
		const moved = opens(() => {
			const later = { ...HOVER, ...SHIFT, timeStamp: AIR_WAIT };
			held.move(at(100, 100, { ...HOVER, ...SHIFT }));
			held.move(at(100 + AIR_SLOP, 100, later));
			held.move(at(130, 100, later));
			// Back where it began: it was a move all the same.
			held.move(at(100, 100, later));
		});
		expect(did()).toEqual([`move ${AIR_SLOP},0`, `move ${30 - AIR_SLOP},0`, "move -30,0"]);
		expect(moved).toBe(false);
	});

	it.each(["pen", "mouse"])("do not after a drag with a %s, however short", (pointerType) => {
		const moved = opens(() => {
			held.down(at(50, 50, { pointerType, ...SHIFT }));
			held.move(at(51, 50, { pointerType, ...SHIFT }));
			held.up({ pointerId: 1 });
		});
		expect(did()).toEqual(["move 1,0"]);
		expect(moved).toBe(false);
	});

	it("do not after a turn or a zoom that took over from them", () => {
		const turned = opens(() => {
			held.down(at(50, 50, { pointerType: "mouse", ...SHIFT }));
			held.move(at(60, 50, { pointerType: "mouse" }));
			held.up({ pointerId: 1 });
		});
		const zoomed = opens(() => {
			held.move(at(50, 50, { ...HOVER, ...SHIFT }));
			held.move(at(50, 80, { ...HOVER, ...SHIFT, ctrlKey: true }));
		});
		expect(did()).toEqual(["turn 10,0", "zoom out 50,50 begins"]);
		expect([turned, zoomed]).toEqual([false, false]);
	});

	it("do not after another key, a press or a scroll, which spoil it", () => {
		expect(opens((tap) => tap.spoil())).toBe(false);
	});

	it("leave Space alone in the air as it was: it turns the view at once", () => {
		held.space = true;
		held.move(at(10, 10, HOVER));
		held.move(at(11, 10, HOVER));
		expect(did()).toEqual(["turn 1,0"]);
	});

	describe("where a tap of Space is for the menu at the hand", () => {
		const pen = (x: number, ms: number, more: Partial<HeldEvent> = {}) =>
			held.move(at(x, 0, { ...HOVER, timeStamp: ms, ...more }));
		beforeEach(() => {
			held = new HeldPointer({ ...host("own"), taps: true });
			held.space = true;
		});
		it("wait for a pen in the air that shakes, and it stays the menu's", () => {
			const before = viewMoves();
			for (let ms = 0; ms < 900; ms += 20) pen(ms < 200 ? ms / 20 : 10 + (ms % 3), ms);
			expect(did()).toEqual([]);
			expect(viewMoves()).toBe(before);
		});
		it("turn it once it is meant, soon or late, with no jump", () => {
			pen(0, 0);
			pen(20, 40);
			pen(30, 60);
			pen(35, 80);
			expect(did()).toEqual(["turn 10,0", "turn 5,0"]);
			held.leave();
			pen(0, 1000);
			pen(15, 1300);
			pen(23, 1320);
			pen(25, 1340);
			expect(did()).toEqual(["turn 8,0", "turn 2,0"]);
		});
		it("zoom at once with Ctrl, which is no tap of Space", () => {
			pen(0, 0, { ctrlKey: true });
			pen(1, 20, { ctrlKey: true });
			expect(did()).toHaveLength(1);
		});
	});
});

describe("Alt, which by itself opens the browser's menu", () => {
	it("is the page's over a view, through its own press and what it was held for", () => {
		const alt = new AltKept();
		alt.pointer(true, false, false);
		expect([alt.key(true), alt.key(true), alt.key(false)]).toEqual([true, true, true]);
		// Held before the pointer came there, it is once something is done with it.
		alt.pointer(false, false, false);
		expect(alt.key(true)).toBe(false);
		alt.pointer(true, true, true);
		// Let go somewhere else, too.
		alt.pointer(false, true, false);
		expect(alt.key(false)).toBe(true);
	});
	it("is the browser's anywhere else", () => {
		const alt = new AltKept();
		alt.pointer(true, false, true);
		alt.pointer(false, false, false);
		expect([alt.key(true), alt.key(false)]).toEqual([false, false]);
	});
});
