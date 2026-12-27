/**
 * How far a handle has gone, shown by the pointer while it is dragged
 * (dragReadout.ts): signed along the axis whose handle it is, in the
 * snapped amount the drag makes, above a finger and beside a mouse, and
 * gone once it is let go.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	FINGER_CLEARANCE,
	MOUSE_OFFSET,
	readoutSpot,
	readoutWords,
	signed,
} from "../src/extensions/placeEditor/app/viewport/dragReadout.js";

describe("the readout's words", () => {
	it("signs each amount, with a true minus, and none at nought", () => {
		expect(signed(12)).toBe("+12");
		expect(signed(-4.5)).toBe("\u22124.5");
		expect(signed(0.125)).toBe("+0.125");
		expect(signed(1 / 3)).toBe("+0.333");
		expect(signed(-0.0001)).toBe("0");
		expect(signed(0)).toBe("0");
	});

	it("reads studs along an axis, degrees round one, and a model's factor", () => {
		expect(readoutWords({ kind: "move", axis: 0, studs: 12 })).toEqual({
			amount: "+12",
			axis: 0,
			label: "Moved +12 studs along X",
		});
		expect(readoutWords({ kind: "move", axis: 1, studs: -4.5 }).amount).toBe("\u22124.5");
		expect(readoutWords({ kind: "move", axis: 1, studs: 1 }).label).toBe("Moved +1 stud along Y");
		expect(readoutWords({ kind: "turn", axis: 2, radians: Math.PI / 4 })).toEqual({
			amount: "+45°",
			axis: 2,
			label: "Turned +45° round Z",
		});
		expect(readoutWords({ kind: "turn", axis: 1, radians: -Math.PI / 12 }).amount).toBe(
			"\u221215°",
		);
		expect(readoutWords({ kind: "size", axis: 0, studs: 2 })).toMatchObject({
			amount: "+2",
			axis: 0,
			label: "Resized +2 studs along X",
		});
		expect(readoutWords({ kind: "factor", factor: 1.5 })).toEqual({
			amount: "×1.50",
			axis: null,
			label: "Scaled ×1.50",
		});
	});
});

describe("where the readout stands", () => {
	const size = { width: 80, height: 28 };
	const area = { width: 1000, height: 700 };

	it("stands clear above a finger, centred on it, so the finger does not hide it", () => {
		const spot = readoutSpot(500, 400, size, area, true);
		expect(spot.left).toBe(500 - 40);
		expect(spot.top).toBe(400 - FINGER_CLEARANCE - 28);
		// No room above: below it, as clear.
		expect(readoutSpot(500, 30, size, area, true).top).toBe(30 + FINGER_CLEARANCE);
	});

	it("stands below and right of a mouse's pointer, and turns back at the edges", () => {
		expect(readoutSpot(500, 400, size, area, false)).toEqual({
			left: 500 + MOUSE_OFFSET.x,
			top: 400 + MOUSE_OFFSET.y,
		});
		const corner = readoutSpot(990, 690, size, area, false);
		expect(corner.left).toBe(990 - MOUSE_OFFSET.x - 80);
		expect(corner.top).toBe(690 - MOUSE_OFFSET.y - 28);
	});

	it("stays inside the view", () => {
		const spot = readoutSpot(5, 400, size, area, true);
		expect(spot.left).toBeGreaterThanOrEqual(0);
		expect(spot.left + size.width).toBeLessThanOrEqual(area.width);
	});
});

/** A small stand-in for the page's elements: what drawReadout sets on them. */
class FakeElement {
	className = "";
	textContent = "";
	children: FakeElement[] = [];
	parentElement: FakeElement | null = null;
	attrs = new Map<string, string>();
	style: Record<string, string> = {};
	offsetWidth = 80;
	offsetHeight = 28;
	offsetLeft = 0;
	offsetTop = 0;
	classList = {
		toggle: (name: string, on: boolean) => {
			const names = new Set(this.className.split(" ").filter(Boolean));
			if (on) names.add(name);
			else names.delete(name);
			this.className = [...names].join(" ");
		},
	};
	setAttribute(name: string, value: string) {
		this.attrs.set(name, value);
	}
	append(...kids: FakeElement[]) {
		for (const kid of kids) {
			kid.parentElement = this;
			this.children.push(kid);
		}
	}
	remove() {
		const parent = this.parentElement;
		if (parent) parent.children = parent.children.filter((kid) => kid !== this);
		this.parentElement = null;
	}
	getBoundingClientRect() {
		return { left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 };
	}
}

interface Inside {
	canvas: FakeElement;
	drag: unknown;
	dragFinger: boolean;
	state: { snap: Record<string, unknown> };
	handleReading(): number | null;
	showDrag(): void;
	drawSweep(): void;
	dragTo(x: number, y: number): void;
	cancelDrag(): boolean;
	readoutNow(): unknown;
}

/** A controller with a canvas in a holder, and a handle's drag under way on axis `axis`'s `sign` arrow. */
function dragging(use: string, hit: Record<string, unknown>, extra: Record<string, unknown> = {}) {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	// The page's body, which the readout goes on.
	const holder = new FakeElement();
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
		createElement: () => new FakeElement(),
		body: holder,
	});
	const c = new ViewportController(() => undefined);
	const inside = c as unknown as Inside;
	const canvas = new FakeElement();
	inside.canvas = canvas;
	inside.showDrag = () => undefined;
	inside.drawSweep = () => undefined;
	const drag = {
		items: [1],
		base: { words: new Map() },
		at: { x: 0, y: 0 },
		handle: {
			use,
			hit,
			frame: {
				centre: [0, 0, 0],
				axes: [
					[1, 0, 0],
					[0, 1, 0],
					[0, 0, 1],
				],
				half: [2, 1, 1],
				k: 1,
			},
			dir: [1, 0, 0],
			from: 0,
			last: 0,
			size: 4,
			sized: 4,
			both: false,
			...extra,
		},
	};
	inside.drag = drag;
	return { c, inside, holder, drag };
}

describe("the readout as a handle is dragged", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("shows the snapped slide, signed along the axis, by the pointer", () => {
		const { inside, holder } = dragging("move", { kind: "arrow", axis: 0, sign: -1 });
		inside.state.snap = { ...inside.state.snap, move: 4, moveOn: true };
		// 9.3 studs out along the arrow on the -X side: 8 in whole steps, so -8 along X.
		inside.handleReading = () => 9.3;
		inside.dragTo(300, 200);
		expect(inside.readoutNow()).toEqual({ kind: "move", axis: 0, studs: -8 });
		const readout = holder.children.find((kid) => kid.className.includes("vp-readout"));
		expect(readout?.children.map((kid) => kid.textContent)).toEqual(["\u22128", "X", ""]);
		expect(readout?.children[1].className).toBe("vp-readout-axis vp-readout-x");
		expect(readout?.attrs.get("aria-label")).toBe("Moved \u22128 studs along X");
		// A mouse's: below and right of the pointer.
		expect(readout?.style).toEqual({
			left: `${300 + MOUSE_OFFSET.x}px`,
			top: `${200 + MOUSE_OFFSET.y}px`,
		});
	});

	it("stands above a finger", () => {
		const { inside, holder } = dragging("move", { kind: "arrow", axis: 1, sign: 1 });
		inside.dragFinger = true;
		inside.handleReading = () => 2.5;
		inside.state.snap = { ...inside.state.snap, moveOn: false };
		inside.dragTo(500, 400);
		const readout = holder.children.find((kid) => kid.className.includes("vp-readout"));
		expect(readout?.className).toContain("vp-readout--touch");
		expect(readout?.children[0].textContent).toBe("+2.5");
		expect(readout?.style.top).toBe(`${400 - FINGER_CLEARANCE - 28}px`);
	});

	it("reads a ring's snapped turn, a part's change of size and a model's factor", () => {
		const turn = dragging("rotate", { kind: "ring", axis: 2 });
		turn.inside.state.snap = { ...turn.inside.state.snap, rotate: 15, rotateOn: true };
		turn.inside.handleReading = () => 0.5;
		turn.inside.dragTo(10, 10);
		// 28.6° in whole steps of 15: 30.
		const turned = turn.inside.readoutNow() as { radians: number };
		expect((turned.radians * 180) / Math.PI).toBeCloseTo(30, 9);

		const size = dragging("scale", { kind: "arrow", axis: 0, sign: 1 });
		size.inside.state.snap = { ...size.inside.state.snap, move: 1, moveOn: true };
		size.inside.handleReading = () => 2.2;
		size.inside.dragTo(10, 10);
		expect(size.inside.readoutNow()).toEqual({ kind: "size", axis: 0, studs: 2 });

		const model = dragging(
			"scale",
			{ kind: "arrow", axis: 0, sign: 1 },
			{ group: true, extent: { along: 4, smallest: 1, largest: 4 } },
		);
		model.inside.state.snap = { ...model.inside.state.snap, move: 1, moveOn: true };
		model.inside.handleReading = () => 2;
		model.inside.dragTo(10, 10);
		expect(model.inside.readoutNow()).toEqual({ kind: "factor", factor: 1.5 });
		const readout = model.holder.children.find((kid) => kid.className.includes("vp-readout"));
		expect(readout?.children.map((kid) => kid.textContent)).toEqual(["×1.50", "", ""]);
	});

	it("goes when the drag is let go or put back", () => {
		const { inside, holder } = dragging("move", { kind: "arrow", axis: 0, sign: 1 });
		inside.handleReading = () => 3;
		inside.dragTo(300, 200);
		expect(holder.children.some((kid) => kid.className.includes("vp-readout"))).toBe(true);
		(inside as unknown as { undoDrag(): void }).undoDrag = () => undefined;
		inside.cancelDrag();
		expect(holder.children.some((kid) => kid.className.includes("vp-readout"))).toBe(false);
	});
});
