/** Two fingers on the 3D view: sliding together moves it and no more, and a pinch zooms. */

import { describe, expect, it } from "vitest";

import { TwoFingers } from "../src/extensions/placeEditor/app/viewport/twoFingers.js";

/** A hand: each step says how far apart the fingers are and how far their middle went, 60 times a second. */
const hand = (from = 200) => {
	const fingers = new TwoFingers();
	let [time, apart, off] = [0, from, 1];
	const factors: number[] = [];
	let begun = 0;
	const go = (steps: number, each: (i: number) => { apart: number; dx?: number; dy?: number }) => {
		for (let i = 1; i <= steps; i++) {
			const to = each(i);
			time += 1000 / 60;
			const { factor, begins } = fingers.step(apart, to.apart, to.dx ?? 0, to.dy ?? 0, time);
			apart = to.apart;
			off *= factor;
			factors.push(factor);
			if (begins) begun++;
		}
	};
	return {
		go,
		rest: (ms: number) => {
			time += ms;
		},
		fingers,
		off: () => off,
		begun: () => begun,
		factors,
	};
};
/** As a hand that slides wavers: nearer and further by up to `by` pixels. */
const wavers = (i: number, by: number) => by * Math.sin(i * 0.7) + by * 0.4 * Math.sin(i * 1.9);

describe("two fingers that slide together", () => {
	it("move the view and never zoom it, though they waver", () => {
		const one = hand();
		one.go(90, (i) => ({ apart: 200 + wavers(i, 6), dx: 5, dy: 1 }));
		one.go(90, (i) => ({ apart: 200 + wavers(i, 6), dx: -5, dy: -1 }));
		expect([one.off(), one.begun()]).toEqual([1, 0]);
	});

	it("move it alone with the fingertips side by side, where a few pixels are a large share", () => {
		// The middle of what a fingertip covers wanders as it rolls, and leaps as one lands flatter.
		for (const leap of [0, 6, 9]) {
			const one = hand(60);
			const flat = (i: number) => (i % 30 > 14 ? leap : 0);
			one.go(90, (i) => ({ apart: 60 + wavers(i, 4) + flat(i), dx: 4 }));
			one.go(90, (i) => ({ apart: 60 + wavers(i, 4) + flat(i), dx: -3, dy: 3 }));
			one.rest(250);
			one.go(60, (i) => ({ apart: 60 + wavers(i, 4) + flat(i), dy: -2 }));
			expect([leap, one.off()]).toEqual([leap, 1]);
		}
	});

	it("may drift apart a little on a long way", () => {
		const one = hand();
		one.go(120, (i) => ({ apart: 200 + i * 0.5 + wavers(i, 4), dx: 6 }));
		expect(one.off()).toBe(1);
	});
});

describe("two fingers that pinch", () => {
	it("zoom once it is meant, from there on, and nothing leaps", () => {
		const one = hand();
		one.go(40, (i) => ({ apart: 200 + i * 5 }));
		expect(one.begun()).toBe(1);
		// All of it but the first few pixels: 200 to 400 is half as far off.
		expect(one.off()).toBeGreaterThan(0.5);
		expect(one.off()).toBeLessThan(0.55);
		expect(Math.min(...one.factors)).toBeGreaterThan(0.97);
	});

	it("zoom with one finger held still, and while the hand moves a little", () => {
		const one = hand();
		one.go(40, (i) => ({ apart: 200 - i * 3, dx: 1.5 }));
		expect(one.off()).toBeGreaterThan(2);
	});

	it("zoom after a slide and a rest as soon as one that only pinches does", () => {
		const one = hand();
		one.go(60, () => ({ apart: 200, dx: 8 }));
		one.rest(250);
		one.go(4, (i) => ({ apart: 200 + i * 5 }));
		expect(one.begun()).toBe(1);
	});

	it("only slide again once they do, without being lifted", () => {
		const one = hand();
		one.go(20, (i) => ({ apart: 200 + i * 5 }));
		one.go(12, () => ({ apart: 300, dx: 8 }));
		const at = one.off();
		one.go(60, (i) => ({ apart: 300 + wavers(i, 6), dx: 8 }));
		expect(one.off()).toBe(at);
	});
});
