/** What is said where the hand is, and when there is a bar at each side. */

import { describe, expect, it, vi } from "vitest";
import {
	besideHand,
	besideThing,
	readingTime,
} from "../src/extensions/placeEditor/app/shapes/AtHand.jsx";
import { hasSides } from "../src/extensions/placeEditor/app/shapes/modeForm.js";
import { labelOf } from "../src/extensions/placeEditor/app/shapes/names.js";
import { deafWords, penDeaf } from "../src/extensions/placeEditor/app/shapes/pen.js";

const page = { width: 1200, height: 800 };
const size = { width: 200, height: 30 };

describe("words at the hand", () => {
	it("stand beside a pen's tip, on its other side at the right edge, and under it at the top", () => {
		const pen = (x: number, y: number) => besideHand({ x, y, touch: false }, size, page);
		const [left, top] = pen(500, 400);
		expect(left).toBeGreaterThan(500);
		expect(top + size.height).toBeLessThan(400);
		expect(pen(1150, 400)[0] + size.width).toBeLessThan(1150);
		expect(pen(500, 10)[1]).toBeGreaterThan(10);
	});

	it("are well over a finger, which hides what is under it, and never off the window", () => {
		const [left, top] = besideHand({ x: 600, y: 400, touch: true }, size, page);
		expect(left).toBe(500);
		expect(top + size.height).toBeLessThan(340);
		for (const x of [0, 600, 1200])
			for (const y of [0, 400, 800]) {
				const [l, t] = besideHand({ x, y, touch: true }, size, page);
				expect(l).toBeGreaterThanOrEqual(0);
				expect(t).toBeGreaterThanOrEqual(0);
				expect(l + size.width).toBeLessThanOrEqual(page.width);
				expect(t + size.height).toBeLessThanOrEqual(page.height);
			}
	});

	it("are there as long as they take to read", () => {
		expect(readingTime("Rub out")).toBe(1500);
		expect(readingTime("Not in the place yet. Done puts it there")).toBeGreaterThan(3000);
		expect(readingTime("x".repeat(400))).toBe(6500);
	});
});

describe("the label of a button", () => {
	const tile = (left: number, top: number) => ({ left, top, width: 44, height: 44 });

	it("is beside a bar at a side, and covers nothing of it", () => {
		const right = besideThing(tile(1144, 300), { left: 1138, width: 52 }, size, page);
		expect(right[0] + size.width).toBeLessThan(1138);
		expect(right[1] + size.height / 2).toBe(322);
		const [left] = besideThing(tile(14, 300), { left: 10, width: 48 }, size, page);
		expect(left).toBeGreaterThan(58);
	});

	it("is over any other, under one at the top, and always whole in the window", () => {
		expect(besideThing(tile(500, 740), null, size, page)).toEqual([422, 700]);
		expect(besideThing(tile(500, 10), null, size, page)[1]).toBeGreaterThan(54);
		for (const [x, y] of [
			[0, 0],
			[1170, 0],
			[0, 770],
			[1170, 770],
		])
			for (const bar of [null, { left: x, width: 52 }]) {
				const [l, t] = besideThing(tile(x, y), bar, size, page);
				expect(l).toBeGreaterThanOrEqual(0);
				expect(t).toBeGreaterThanOrEqual(0);
				expect(l + size.width).toBeLessThanOrEqual(page.width);
				expect(t + size.height).toBeLessThanOrEqual(page.height);
			}
	});

	it("says the name, its key once, and what it does", () => {
		const title = "Put the shape in the place, and go back to Build (Enter)";
		expect(labelOf({ name: "Done", title, keys: "Enter" })).toEqual({
			name: "Done · Enter",
			does: "Put the shape in the place, and go back to Build",
		});
		expect(labelOf({ name: null, title: "Undo (Ctrl+Z)", keys: null })).toEqual({
			name: "",
			does: "Undo (Ctrl+Z)",
		});
		expect(labelOf({ name: "Layers", title: "layers", keys: null }).does).toBe("");
	});
});

describe("a bar at each side", () => {
	const mouse = {
		finger: false,
		phone: false,
		rails: false,
		small: false,
		wide: false,
		tight: false,
	};
	it("is for a pen, on a computer too, and for a finger", () => {
		expect(hasSides("auto", mouse, false)).toBe(false);
		expect(hasSides("auto", mouse, true)).toBe(true);
		expect(hasSides("auto", { ...mouse, finger: true }, false)).toBe(true);
	});

	it("is not there by itself on a display so wide that they are a metre apart", () => {
		expect(hasSides("auto", { ...mouse, wide: true }, true)).toBe(false);
		expect(hasSides("sides", { ...mouse, wide: true }, false)).toBe(true);
	});

	it("is not there by itself where the view is too small for them, and can be set to be", () => {
		expect(hasSides("auto", { ...mouse, finger: true, tight: true }, false)).toBe(false);
		expect(hasSides("sides", { ...mouse, finger: true, tight: true }, false)).toBe(true);
	});

	it("is as it was set, but never on a phone", () => {
		expect(hasSides("sides", mouse, false)).toBe(true);
		expect(hasSides("row", { ...mouse, finger: true }, true)).toBe(false);
		expect(hasSides("sides", { ...mouse, finger: true, phone: true }, true)).toBe(false);
	});
});

describe("a pen whose pressure does not arrive", () => {
	it("is told of once in a browser, and the Pen page has it from then on", () => {
		const kept = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value),
		});
		penDeaf.yes = false;
		expect(deafWords()).toContain("pressure");
		expect(deafWords()).toBeNull();
		// Another day, in the same browser.
		penDeaf.yes = false;
		expect(deafWords()).toBeNull();
		expect(penDeaf.yes).toBe(true);
		vi.unstubAllGlobals();
	});
});
