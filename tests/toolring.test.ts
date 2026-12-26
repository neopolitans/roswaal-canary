/** The ring of tools: the room between its parts, its size, and which part lies the way a hand went. */

import { describe, expect, it } from "vitest";
import {
	PARTS,
	partPath,
	partTowards,
	RING_GAP,
	ringAt,
	ringSize,
	wayTo,
} from "../src/extensions/placeEditor/app/shapes/ringPlace.js";

/** The four corners of a part, from its outline: inner, outer, outer, inner. */
function corners(path: string): [number, number][] {
	const n = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	// M x y L x y A r r 0 0 1 x y L x y A r r 0 0 0 x y
	return [
		[n[0], n[1]],
		[n[2], n[3]],
		[n[9], n[10]],
		[n[11], n[12]],
	];
}
const apart = ([ax, ay]: [number, number], [bx, by]: [number, number]) =>
	Math.hypot(ax - bx, ay - by);

describe("the ring of tools", () => {
	it.each([
		["short words", { width: 40, height: 44 }],
		["long words", { width: 96, height: 44 }],
		["large text", { width: 96, height: 92 }],
	])("has the same gap between any two parts, inside as outside: %s", (_, said) => {
		const { r0, r1, mid } = ringSize(said, 2000);
		for (let i = 0; i < PARTS; i++) {
			const mine = corners(partPath(300, r0, r1, i));
			const next = corners(partPath(300, r0, r1, (i + 1) % PARTS));
			expect(apart(mine[3], next[0])).toBeCloseTo(RING_GAP, 1);
			expect(apart(mine[2], next[1])).toBeCloseTo(RING_GAP, 1);
		}
		// The widest word is inside its part at its middle.
		expect(2 * mid * Math.sin(Math.PI / PARTS) - RING_GAP).toBeGreaterThan(said.width);
		expect(r1 - r0).toBeGreaterThan(said.height);
	});

	it("has its glyphs alone where its words would not fit", () => {
		expect(ringSize({ width: 96, height: 44 }, 2000).bare).toBe(false);
		const small = ringSize({ width: 96, height: 44 }, 370);
		expect(small.bare).toBe(true);
		expect(2 * small.r1).toBeLessThan(370);
	});

	it("knows the part a hand goes towards, once it goes", () => {
		expect(partTowards(4, -9)).toBe(-1);
		for (let i = 0; i < PARTS; i++)
			expect(partTowards(Math.cos(wayTo(i)) * 60, Math.sin(wayTo(i)) * 60)).toBe(i);
		expect(partTowards(-20, -60)).toBe(0);
	});

	it("is wholly in the view, wherever the hand is", () => {
		const view = { width: 390, height: 844 };
		expect(ringAt({ x: 2, y: 840 }, 97, view)).toEqual({ x: 103, y: 741 });
		expect(ringAt({ x: 200, y: 400 }, 97, view)).toEqual({ x: 200, y: 400 });
	});
});
