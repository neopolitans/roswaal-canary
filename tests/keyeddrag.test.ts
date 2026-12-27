/** Build's camera under a pen and a mouse: Ctrl and a drag zooms, and a click with it still adds. */

import { describe, expect, it } from "vitest";
import { KeyedDrag } from "../src/extensions/placeEditor/app/viewport/keyedDrag.js";
import {
	clickAdds,
	dragMode,
	type Tool,
} from "../src/extensions/placeEditor/app/viewport/tools.js";

type Keys = { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean };
const CTRL = { ctrlKey: true };
const SLOP = 6;
const press = (pointerType: string, keys: Keys = {}, button = 0) => ({
	button,
	pointerType,
	shiftKey: false,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	...keys,
});

/** A pointer pressed at 100, 100, and moved to each place with the keys held there. */
function drag(
	pointerType: string,
	keys: Keys,
	{ button = 0, tool = "select" as Tool | null, box = false } = {},
) {
	const down = press(pointerType, keys, button);
	let at = { x: 100, y: 100 };
	const keyed = KeyedDrag.of(down, dragMode(down, tool, box), at);
	return {
		keyed,
		to: (x: number, y: number, held: Keys = {}) => {
			const now = { x, y };
			keyed?.goes(press(pointerType, held, button), at, now, SLOP);
			at = now;
			return keyed?.mode;
		},
	};
}

describe("Ctrl and a drag in Build", () => {
	it("zooms with a mouse and a pen, whatever the tool, and on a Mac with Cmd", () => {
		for (const hand of ["mouse", "pen"])
			for (const tool of ["select", "move", null] as const)
				for (const key of ["ctrlKey", "metaKey"])
					for (const more of [{}, { shiftKey: true }, { altKey: true }])
						for (const box of [false, true])
							expect(dragMode(press(hand, { [key]: true, ...more }), tool, box)).toBe("zoom");
	});

	it("leaves a finger, and Shift with a mouse's box, as they were", () => {
		expect(dragMode(press("touch", CTRL), "select")).toBe("orbit");
		expect(dragMode(press("touch", CTRL), "select", true)).toBe("box");
		expect(dragMode(press("mouse", { shiftKey: true }), "select")).toBe("box");
		expect(clickAdds(press("mouse", { shiftKey: true }))).toBe(true);
	});

	it("turns with Alt and moves with Shift under a pen, Box or not", () => {
		for (const box of [false, true]) {
			expect(dragMode(press("pen", { altKey: true }), "select", box)).toBe("orbit");
			expect(dragMode(press("pen", { shiftKey: true }), "select", box)).toBe("pan");
		}
	});

	it("is still a click while the pen only trembles, however long", () => {
		const { keyed, to } = drag("pen", CTRL);
		for (let i = 0; i < 40; i++)
			expect(to(100 + (i % 2) * 4, 100 - (i % 3) * 2, CTRL)).toBe("none");
		expect(keyed?.waits).toBe(true);
		expect(to(100, 92, CTRL)).toBe("zoom");
		expect(keyed?.waits).toBe(false);
	});

	it("zooms towards where it was pressed", () => {
		const { keyed, to } = drag("mouse", CTRL);
		to(103, 100, CTRL);
		to(100, 80, CTRL);
		expect(keyed?.at).toEqual({ x: 100, y: 100 });
		to(100, 60, CTRL);
		expect(keyed?.at).toEqual({ x: 100, y: 100 });
	});

	it("does what the keys say as they change, from where the pointer is", () => {
		for (const hand of ["mouse", "pen"]) {
			const { keyed, to } = drag(hand, CTRL);
			expect(to(100, 80, CTRL)).toBe("zoom");
			expect(to(100, 60)).toBe("orbit");
			expect(to(100, 50, { shiftKey: true })).toBe("pan");
			expect(to(120, 50, CTRL)).toBe("zoom");
			expect(keyed?.at).toEqual({ x: 100, y: 50 });
			expect(keyed?.begun).toBe(false);
		}
	});

	it("comes in half-way through a pen's turn, and through a mouse's with Alt", () => {
		expect(drag("pen", {}).to(120, 100, CTRL)).toBe("zoom");
		expect(drag("mouse", { altKey: true }).to(120, 100, { altKey: true, ...CTRL })).toBe("zoom");
	});

	it("changes no box half-way, and nothing of a finger's", () => {
		expect(drag("mouse", {}).keyed).toBeNull();
		expect(drag("mouse", { shiftKey: true }).keyed).toBeNull();
		expect(drag("pen", {}, { box: true }).keyed).toBeNull();
		expect(drag("touch", {}).keyed).toBeNull();
	});

	it("looks, moves and zooms at once with the right button, as before", () => {
		const { keyed, to } = drag("mouse", CTRL, { button: 2 });
		expect(keyed?.mode).toBe("zoom");
		expect(to(101, 100)).toBe("look");
		expect(to(102, 100, { shiftKey: true })).toBe("pan");
		expect(to(103, 100, { altKey: true })).toBe("zoom");
	});
});
