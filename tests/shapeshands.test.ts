/** Whose each pointer is while shapes are drawn: `shapes/hands.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import { viewMoves } from "../src/app/heldView.js";
import {
	type HandEvent,
	Hands,
	type HandsHost,
} from "../src/extensions/placeEditor/app/shapes/hands.js";
import type { SculptTool } from "../src/extensions/placeEditor/app/shapes/sculpture.js";

let now = 0;
let log: string[] = [];
let tool: SculptTool = "draw";
let looping = false;
let fingers = false;
let grip = false;
let menu = false;
let sticks: Set<number>;
let beside = false;
let hands: Hands;

const host: HandsHost = {
	tool: () => tool,
	looping: () => looping,
	fingersDraw: () => fingers,
	take: () => {
		if (grip) log.push("take");
		return grip;
	},
	drag: (_, first) => log.push(first ? "drag first" : "drag"),
	begin: () => {
		log.push("begin");
		return true;
	},
	draw: (samples) => log.push(`draw ${samples.length}`),
	release: (e, moved) => log.push(`release ${e.type} ${moved}`),
	drop: () => log.push("drop"),
	beside: (on) => {
		if (beside) log.push(on ? "beside" : "beside off");
		return beside;
	},
	tap: (x, y, more) => log.push(`tap ${x},${y}${more ? " more" : ""}`),
	fingers: (count) => log.push(`${count} fingers`),
	menu: (x, y) => {
		if (menu) log.push(`menu ${x},${y}`);
		return menu;
	},
	button: (x, y) => log.push(`button ${x},${y}`),
	hover: (at) => log.push(at ? `hover ${at.x},${at.y}` : "hover off"),
	penSeen: () => log.push("pen seen"),
	capture: () => undefined,
	turn: (dx, dy) => log.push(`turn ${dx},${dy}`),
	pan: (dx, dy) => log.push(`pan ${dx},${dy}`),
	zoom: (factor, x, y, begins) =>
		log.push(`zoom ${factor < 1 ? "in" : "out"} ${x},${y}${begins ? " begins" : ""}`),
	pose: () => () => log.push("camera back"),
	letGo: () => log.push("view lets go"),
	give: (id, _, at) => log.push(`give ${id} at ${at.x},${at.y}`),
	onStick: (id) => sticks.has(id),
};

const event = (
	type: string,
	id: number,
	kind: string,
	x: number,
	y: number,
	more = {},
): HandEvent => ({
	type,
	pointerId: id,
	pointerType: kind,
	clientX: x,
	clientY: y,
	button: type === "pointermove" ? -1 : 0,
	buttons: type === "pointerup" ? 0 : 1,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	altKey: false,
	pressure: 0.5,
	tiltX: 0,
	tiltY: 0,
	timeStamp: now,
	...more,
});
const down = (id: number, kind: string, x = 0, y = 0, more = {}) =>
	hands.down(event("pointerdown", id, kind, x, y, more));
const move = (id: number, kind: string, x: number, y: number, more = {}) =>
	hands.move(event("pointermove", id, kind, x, y, more));
const up = (id: number, kind: string, x = 0, y = 0, type = "pointerup") =>
	hands.up(event(type, id, kind, x, y));
/** What was done since the last look. */
const did = () => {
	const was = log;
	log = [];
	return was;
};

beforeEach(() => {
	now = 10_000;
	log = [];
	tool = "draw";
	looping = false;
	fingers = false;
	grip = false;
	menu = false;
	sticks = new Set();
	hands = new Hands(host, () => now);
});

describe("a mouse", () => {
	it("draws with its left button, and hears each sample the browser took", () => {
		expect(down(1, "mouse")).toBe(true);
		const some = [event("pointermove", 1, "mouse", 4, 0), event("pointermove", 1, "mouse", 9, 0)];
		expect(move(1, "mouse", 9, 0, { getCoalescedEvents: () => some })).toBe(true);
		up(1, "mouse", 9, 0);
		expect(did()).toEqual(["begin", "draw 2", "release pointerup true"]);
	});

	it("leaves its other buttons, and Alt, to the view", () => {
		expect(down(1, "mouse", 0, 0, { button: 2, buttons: 2 })).toBe(false);
		expect(move(1, "mouse", 40, 0, { buttons: 2 })).toBe(false);
		expect(up(1, "mouse", 40)).toBe(false);
		expect(down(1, "mouse", 0, 0, { button: 1, buttons: 4 })).toBe(false);
		up(1, "mouse");
		expect(down(1, "mouse", 0, 0, { altKey: true })).toBe(false);
		up(1, "mouse");
		expect(did()).toEqual([]);
	});

	it("turns the view with Space held, moves it with Shift, and draws nothing", () => {
		hands.holdSpace(true);
		did();
		expect(down(1, "mouse")).toBe(true);
		move(1, "mouse", 10, 0);
		move(1, "mouse", 14, 1, { shiftKey: true });
		up(1, "mouse", 14, 1);
		expect(did()).toEqual(["turn 10,0", "pan 4,1"]);
	});

	it("only picks with Shift, and never takes the view along, however a click slips", () => {
		const SHIFT = { shiftKey: true };
		const shiftClick = (kind: string, to: number) => {
			down(1, kind, 0, 0, SHIFT);
			move(1, kind, to, 0, SHIFT);
			hands.up(event("pointerup", 1, kind, to, 0, SHIFT));
			return did().filter((said) => /^(tap|pan|turn|zoom|begin|draw)/.test(said));
		};
		for (tool of ["draw", "edit"] as const) {
			expect(shiftClick("mouse", 5), tool).toEqual(["tap 5,0 more"]);
			expect(shiftClick("mouse", 60), tool).toEqual([]);
		}
		// A pen has no other button for the view: it moves it, once it has gone further than a slip.
		tool = "draw";
		expect(shiftClick("pen", 6)).toEqual(["tap 6,0 more"]);
		expect(shiftClick("pen", 60)).toEqual(["pan 60,0"]);
	});

	it("waits for a pen in the air that shakes with Space held, as that may be for the menu, and turns once it is meant", () => {
		const air = { button: -1, buttons: 0 };
		hands.holdSpace(true);
		did();
		const [begun, before] = [now, viewMoves()];
		for (; now < begun + 800; now += 20) move(1, "pen", now % 40 ? 3 : 0, 0, air);
		expect([did(), viewMoves()]).toEqual([["hover off"], before]);
		// From where it had wandered to, which was 3.
		move(1, "pen", 12, 0, air);
		move(1, "pen", 15, 0, air);
		expect(did()).toEqual(["turn 9,0", "turn 3,0"]);
	});

	it("goes from turning to moving to zooming as the keys change, and zooms where that began", () => {
		hands.holdSpace(true);
		did();
		down(1, "mouse");
		move(1, "mouse", 10, 0);
		move(1, "mouse", 14, 1, { shiftKey: true });
		move(1, "mouse", 14, -9, { ctrlKey: true });
		move(1, "mouse", 24, -9, { altKey: true });
		move(1, "mouse", 4, -9, { metaKey: true });
		move(1, "mouse", 5, -9);
		up(1, "mouse", 5, -9);
		expect(did()).toEqual([
			"turn 10,0",
			"pan 4,1",
			"zoom in 14,1 begins",
			"zoom in 14,1",
			"zoom out 14,1",
			"turn 1,0",
		]);
	});

	it("turns the view beside the handles", () => {
		tool = "edit";
		down(1, "mouse");
		move(1, "mouse", 10, 0);
		up(1, "mouse", 10);
		expect(did()).toEqual(["turn 10,0"]);
	});

	it("shows what is under it with nothing pressed, and the view hears it too", () => {
		expect(move(1, "mouse", 3, 4, { buttons: 0 })).toBe(false);
		expect(did()).toEqual(["hover 3,4"]);
	});

	it("picks at a tap, whatever the tool", () => {
		down(1, "mouse", 5, 5);
		move(1, "mouse", 6, 5);
		up(1, "mouse", 6, 5);
		expect(did()).toEqual(["begin", "draw 1", "release pointerup false", "tap 6,5"]);
		tool = "edit";
		down(1, "mouse", 5, 5);
		up(1, "mouse", 5, 5);
		expect(did()).toEqual(["tap 5,5"]);
	});

	it("moves a grip only once it means it", () => {
		tool = "edit";
		grip = true;
		down(1, "mouse");
		move(1, "mouse", 2, 0);
		expect(did()).toEqual(["take"]);
		move(1, "mouse", 4, 0);
		move(1, "mouse", 5, 0);
		up(1, "mouse", 5);
		expect(did()).toEqual(["drag first", "drag", "release pointerup true"]);
	});
});

describe("fingers, with no pen", () => {
	it("one draws", () => {
		expect(down(1, "touch")).toBe(true);
		move(1, "touch", 20, 0);
		up(1, "touch", 20);
		expect(did()).toEqual(["begin", "draw 1", "release pointerup true"]);
	});

	it("a second drops the line, and both are the view's", () => {
		down(1, "touch");
		move(1, "touch", 12, 3);
		now += 100;
		expect(down(2, "touch", 100, 0)).toBe(false);
		expect(did()).toEqual(["begin", "draw 1", "drop", "give 1 at 12,3"]);
		expect(move(1, "touch", 20, 3)).toBe(false);
		expect(move(2, "touch", 120, 0)).toBe(false);
		expect(up(2, "touch", 120)).toBe(false);
		expect(up(1, "touch", 20, 3)).toBe(false);
		expect(did()).toEqual([]);
	});

	it("a finger more changes nothing once a line is well under way", () => {
		down(1, "touch");
		move(1, "touch", 60, 0);
		now += 400;
		expect(down(2, "touch", 100, 0)).toBe(true);
		expect(move(2, "touch", 140, 0)).toBe(false);
		move(1, "touch", 80, 0);
		up(2, "touch", 140);
		up(1, "touch", 80);
		expect(did()).toEqual(["begin", "draw 1", "draw 1", "release pointerup true"]);
	});

	it("a touch taken away never was", () => {
		down(1, "touch");
		move(1, "touch", 60, 0);
		up(1, "touch", 60, 0, "pointercancel");
		expect(did()).toEqual(["begin", "draw 1", "drop"]);
	});

	it("draws while a thumb is on a stick, and leaves the stick alone", () => {
		tool = "edit";
		expect(down(1, "touch")).toBe(false);
		sticks.add(1);
		tool = "draw";
		expect(down(2, "touch", 200, 0)).toBe(true);
		move(2, "touch", 240, 0);
		expect(move(1, "touch", 30, 0)).toBe(false);
		up(2, "touch", 240);
		expect(did()).toEqual(["begin", "draw 1", "release pointerup true"]);
	});

	it("turns the view beside the handles, as the view does it", () => {
		tool = "edit";
		expect(down(1, "touch")).toBe(false);
		expect(move(1, "touch", 30, 0)).toBe(false);
		expect(up(1, "touch", 30)).toBe(false);
		expect(did()).toEqual([]);
	});

	it("taps to tie a loop, and a drag then is the view's", () => {
		looping = true;
		expect(down(1, "touch", 5, 5)).toBe(false);
		up(1, "touch", 5, 5);
		expect(did()).toEqual(["tap 5,5"]);
		down(1, "touch", 5, 5);
		move(1, "touch", 50, 5);
		up(1, "touch", 50, 5);
		expect(did()).toEqual([]);
	});
});

describe("several fingers", () => {
	const tap = (count: number, moves = 0) => {
		for (let i = 1; i <= count; i++) down(i, "touch", i * 60, 0);
		if (moves) move(1, "touch", 60 + moves, 0);
		now += 120;
		for (let i = 1; i <= count; i++) up(i, "touch", i * 60, 0);
	};

	it.each([2, 3])("%s that tap together are heard as that", (count) => {
		tap(count);
		expect(did().at(-1)).toBe(`${count} fingers`);
	});

	it("are not where they pinched, stayed, or were taken away", () => {
		tap(2, 80);
		down(1, "touch");
		down(2, "touch", 60, 0);
		now += 900;
		up(1, "touch");
		up(2, "touch", 60, 0);
		down(1, "touch");
		down(2, "touch", 60, 0);
		up(1, "touch", 0, 0, "pointercancel");
		up(2, "touch", 60, 0, "pointercancel");
		expect(did().filter((one) => one.endsWith("fingers"))).toEqual([]);
	});
});

describe("a pen", () => {
	const penLine = () => {
		down(9, "pen");
		move(9, "pen", 30, 0);
	};

	it("draws, and fingers after it are the view's", () => {
		penLine();
		up(9, "pen", 30);
		expect(did()).toEqual([
			"hover off",
			"view lets go",
			"pen seen",
			"begin",
			"draw 1",
			"release pointerup true",
		]);
		now += 1000;
		expect(down(1, "touch")).toBe(false);
		expect(move(1, "touch", 40, 0)).toBe(false);
		up(1, "touch", 40);
		expect(did()).toEqual([]);
	});

	it("fingers draw beside it where they are set to", () => {
		penLine();
		up(9, "pen", 30);
		now += 1000;
		did();
		fingers = true;
		expect(down(1, "touch")).toBe(true);
		expect(did()).toEqual(["begin"]);
	});

	it("a palm that lands while it draws, or just after, is nobody's", () => {
		penLine();
		did();
		expect(down(1, "touch", 200, 200)).toBe(true);
		expect(move(1, "touch", 230, 200)).toBe(false);
		move(9, "pen", 60, 0);
		up(9, "pen", 60);
		expect(did()).toEqual(["draw 1", "release pointerup true"]);
		now += 200;
		expect(down(2, "touch", 200, 200)).toBe(true);
		now += 400;
		expect(down(3, "touch", 200, 200)).toBe(false);
	});

	it("a palm down before it lets go, and the camera goes back", () => {
		hands.pen = true;
		down(1, "touch");
		move(1, "touch", 15, 0);
		now += 120;
		down(9, "pen");
		expect(did()).toEqual(["hover off", "camera back", "view lets go", "begin"]);
		// Nothing the palm does now is heard, and the line goes on.
		up(1, "touch", 15);
		move(9, "pen", 20, 0);
		expect(did()).toEqual(["draw 1"]);
	});

	it("a camera moved for longer stays where it was brought", () => {
		hands.pen = true;
		down(1, "touch");
		now += 900;
		down(9, "pen");
		expect(did()).toEqual(["hover off", "view lets go", "begin"]);
	});

	it("a finger's line goes as the pen lands", () => {
		down(1, "touch");
		move(1, "touch", 30, 0);
		did();
		down(9, "pen");
		expect(did()).toEqual(["hover off", "drop", "view lets go", "pen seen", "begin"]);
	});

	it("keeps its line though it is taken away", () => {
		penLine();
		did();
		up(9, "pen", 30, 0, "pointercancel");
		expect(did()).toEqual(["release pointercancel true"]);
		up(9, "pen", 30, 0, "lostpointercapture");
		expect(did()).toEqual([]);
	});

	it("held over the view, shows where it would draw", () => {
		expect(move(9, "pen", 7, 8, { buttons: 0 })).toBe(true);
		expect(did()).toEqual(["pen seen", "hover 7,8"]);
		hands.leave(event("pointerleave", 9, "pen", 7, 8));
		expect(did()).toEqual(["hover off"]);
	});

	it("turns the view from over it with its button held, and stops as that is let go", () => {
		move(9, "pen", 0, 0, { buttons: 0 });
		did();
		move(9, "pen", 1, 0, { buttons: 2 });
		move(9, "pen", 11, 0, { buttons: 2 });
		expect(did()).toEqual(["hover off", "turn 10,0"]);
		move(9, "pen", 12, 0, { buttons: 0 });
		expect(did()).toEqual(["hover 12,0"]);
	});

	it("touching with its button held turns the view, and draws nothing", () => {
		hands.pen = true;
		down(9, "pen", 0, 0, { button: 2, buttons: 2 });
		move(9, "pen", 20, 0, { buttons: 2 });
		up(9, "pen", 20);
		expect(did()).toEqual(["hover off", "view lets go", "turn 20,0"]);
	});

	it("a second pen is nobody's while one is down", () => {
		penLine();
		did();
		expect(down(8, "pen", 100, 100)).toBe(true);
		move(9, "pen", 60, 0);
		expect(did()).toEqual(["draw 1"]);
	});
});

it("lets go of a line, and the pointer that drew it does nothing more", () => {
	down(1, "mouse");
	move(1, "mouse", 30, 0);
	did();
	expect(hands.cancel()).toBe(true);
	move(1, "mouse", 60, 0);
	up(1, "mouse", 60);
	expect(did()).toEqual(["drop"]);
	expect(hands.cancel()).toBe(false);
});

describe("a mouse, a pen and a finger side by side", () => {
	const line = ["begin", "draw 1", "release pointerup true"];
	/** One stroke of each, and what came of it. */
	const strokes: Record<string, () => string[]> = {
		mouse: () => {
			expect(down(1, "mouse")).toBe(true);
			move(1, "mouse", 40, 0);
			up(1, "mouse", 40, 0);
			return line;
		},
		pen: () => {
			move(2, "pen", 0, 0, { buttons: 0 });
			expect(down(2, "pen")).toBe(true);
			move(2, "pen", 40, 0);
			up(2, "pen", 40, 0);
			return line;
		},
	};
	/** A finger beside a pen: the view's, however soon after. */
	const finger = (id = 3) => {
		down(id, "touch");
		move(id, "touch", 30, 0);
		const views = move(id, "touch", 60, 0) === false;
		up(id, "touch", 60, 0);
		return views;
	};
	const drawn = () => did().filter((one) => /^(begin|draw|release|drop)/.test(one));

	it.each([
		["mouse", "pen"],
		["pen", "mouse"],
		["mouse", "mouse"],
		["pen", "pen"],
	])("draws with the %s and at once with the %s", (a, b) => {
		const first = strokes[a]();
		expect(drawn()).toEqual(first);
		const second = strokes[b]();
		expect(drawn()).toEqual(second);
	});

	it.each(["mouse", "pen"])(
		"has a finger move the view at once after the %s, and it draw at once after that",
		(kind) => {
			strokes.pen();
			strokes[kind]();
			did();
			expect(finger()).toBe(true);
			expect(drawn()).toEqual([]);
			strokes[kind]();
			expect(drawn()).toEqual(line);
		},
	);

	it("draws with a finger after the mouse, where there is no pen", () => {
		strokes.mouse();
		did();
		down(3, "touch");
		move(3, "touch", 30, 0);
		up(3, "touch", 30, 0);
		expect(drawn()).toEqual(line);
	});

	it.each([
		["mouse", "pen"],
		["pen", "mouse"],
		["mouse", "touch"],
		["pen", "touch"],
	])("goes on with the %s though the %s lands, moves and lifts", (held, other) => {
		down(1, held);
		move(1, held, 20, 0);
		down(2, other, 90, 90);
		move(2, other, 190, 90);
		up(2, other, 190, 90);
		move(1, held, 40, 0);
		up(1, held, 40, 0);
		expect(drawn()).toEqual(["begin", "draw 1", "draw 1", "release pointerup true"]);
	});

	it.each(["mouse", "pen"])(
		"draws with the %s while a finger is on the view, which lets go",
		(kind) => {
			hands.pen = true;
			down(3, "touch");
			move(3, "touch", 60, 0);
			now += 900;
			did();
			strokes[kind]();
			const all = did();
			expect(all).toContain("view lets go");
			expect(all).not.toContain("camera back");
			expect(all.filter((one) => /^(begin|draw|release)/.test(one))).toEqual(line);
		},
	);

	it("leaves the mouse's right button the view's, a pen seen or not, over it or not", () => {
		const looks = () => {
			expect(down(1, "mouse", 0, 0, { button: 2, buttons: 2 })).toBe(false);
			expect(move(1, "mouse", 40, 0, { buttons: 2 })).toBe(false);
			up(1, "mouse", 40, 0);
			expect(drawn()).toEqual([]);
		};
		looks();
		strokes.pen();
		move(2, "pen", 80, 80, { buttons: 0 });
		did();
		looks();
	});

	it("shows what a mouse is over though a finger rests or a pen was used", () => {
		strokes.pen();
		down(3, "touch");
		did();
		move(1, "mouse", 5, 6, { buttons: 0 });
		expect(did()).toEqual(["hover 5,6"]);
	});

	it("has a palm that only rests move nothing", () => {
		strokes.pen();
		did();
		now += 40;
		down(3, "touch");
		expect(move(3, "touch", 12, 4)).toBe(true);
		up(3, "touch", 12, 4);
		expect(did()).toEqual([]);
	});
});

describe("the menu of what is there", () => {
	it("is what a finger held still asks for, and its line is dropped", () => {
		menu = true;
		down(1, "touch", 50, 60);
		now += 600;
		up(1, "touch", 51, 60);
		expect(did()).toEqual(["begin", "menu 51,60", "drop"]);
	});
	it("is not for a tap, a line, or a finger on nothing: those are drawn", () => {
		menu = true;
		down(1, "touch");
		now += 200;
		up(1, "touch");
		expect(did()).toEqual(["begin", "release pointerup false", "tap 0,0"]);
		down(1, "touch");
		move(1, "touch", 30, 0);
		now += 600;
		up(1, "touch", 30);
		expect(did()).toEqual(["begin", "draw 1", "release pointerup true"]);
		menu = false;
		down(1, "touch");
		now += 600;
		up(1, "touch");
		expect(did()).toEqual(["begin", "release pointerup false", "tap 0,0"]);
	});
	it("is not for a pen held still: it writes", () => {
		menu = true;
		down(1, "pen", 5, 5);
		now += 900;
		up(1, "pen", 5, 5);
		const last = did();
		expect(last).toContain("release pointerup false");
		expect(last.some((what) => what.startsWith("menu"))).toBe(false);
	});
});

describe("the button of a pen or a mouse, tapped", () => {
	const buttons = () => did().filter((what) => what.startsWith("button"));
	const held = { button: 2, buttons: 2 };

	it.each(["pen", "mouse"])("is what opens the ring, let go soon and where it was: %s", (kind) => {
		down(1, kind, 5, 5, held);
		move(1, kind, 7, 5, { buttons: 2 });
		now += 200;
		up(1, kind, 7, 5);
		expect(buttons()).toEqual(["button 7,5"]);
	});
	it.each(["pen", "mouse"])("turns the view when it is dragged, or held for long: %s", (kind) => {
		down(1, kind, 5, 5, held);
		move(1, kind, 60, 5, { buttons: 2 });
		up(1, kind, 60, 5);
		down(1, kind, 5, 5, held);
		now += 900;
		up(1, kind, 5, 5);
		expect(buttons()).toEqual([]);
	});
	it("does so with the pen held over the view as well", () => {
		move(9, "pen", 5, 5, { buttons: 0 });
		move(9, "pen", 5, 5, { buttons: 2 });
		now += 120;
		move(9, "pen", 7, 6, { buttons: 2 });
		move(9, "pen", 7, 6, { buttons: 0 });
		const log = did();
		expect(log).toContain("button 5,5");
		expect(log.some((what) => what.startsWith("turn"))).toBe(false);
	});
	it("is neither a pen that writes nor Space", () => {
		down(1, "pen", 5, 5);
		up(1, "pen", 5, 5);
		hands.holdSpace(true);
		down(1, "pen", 5, 5);
		up(1, "pen", 5, 5);
		expect(buttons()).toEqual([]);
	});
});
