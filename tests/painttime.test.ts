/**
 * What a painted view keeps from frame to frame, by the time between them
 * (paintTime.ts): at 60 frames a second the shares it always kept, and at
 * any other rate about as long.
 */

import { describe, expect, it } from "vitest";
import {
	paintCarry,
	paintKept,
	paintMoving,
	paintSteps,
	paintTaken,
} from "../src/extensions/placeEditor/app/viewport/paintTime.js";
import {
	SKETCHBOOK_TRAIL,
	sketchbookTrail,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";

const FRAME = 1000 / 60;

describe("what a painted view keeps from frame to frame", () => {
	it("is what it always was at 60 frames a second", () => {
		expect(paintKept(SKETCHBOOK_TRAIL)).toBe(0.8);
		expect(paintKept(SKETCHBOOK_TRAIL, 1)).toBe(0.8);
		const { recolour, settle, rises, falls, first } = paintCarry();
		expect([recolour, settle, rises, falls, first]).toEqual([0.35, 0.4, 0.25, 0.2, 0.15]);
		// Up over three frames, down over twenty.
		const up = [1, 2, 3, 4].reduce<number[]>(
			(was) => [...was, paintMoving(was.at(-1) ?? 0, true)],
			[],
		);
		expect(up.map((v) => +v.toFixed(3))).toEqual([0.333, 0.667, 1, 1]);
		expect(paintMoving(1, false)).toBeCloseTo(0.95, 10);
	});

	it("counts the 60ths between two frames", () => {
		expect(paintSteps(1000 + FRAME, 1000)).toBeCloseTo(1, 6);
		expect(paintSteps(1000 + 1000 / 8.5, 1000)).toBeCloseTo(60 / 8.5, 6);
		// Nothing before it: nothing kept.
		expect(paintSteps(1000, null)).toBe(Number.POSITIVE_INFINITY);
		expect(paintKept(SKETCHBOOK_TRAIL, paintSteps(1000, null))).toBe(0);
		// A clock that stands still or goes back is a frame drawn twice: one 60th, and never a line kept whole.
		expect(paintSteps(1000, 1000)).toBe(1);
		expect(paintSteps(900, 1000)).toBe(1);
		// Faster than 120 a second counts as 120.
		expect(paintSteps(1001, 1000)).toBe(0.5);
	});

	it("holds a line about as long at any rate", () => {
		// A line that is no more, a sixth of a second on: a tenth of it left at 60 frames a second.
		const left = (rate: number, ms = 1000 / 6) => {
			let line = 1;
			const frames = Math.round((ms / 1000) * rate);
			for (let k = 1; k <= frames; k++)
				line *= paintKept(SKETCHBOOK_TRAIL, paintSteps((k * 1000) / rate, ((k - 1) * 1000) / rate));
			return line;
		};
		expect(left(60)).toBeCloseTo(0.107, 3);
		for (const rate of [12, 24, 30, 120]) expect(left(rate)).toBeCloseTo(left(60), 6);
		// At 8.5 a second a frame keeps a fifth of a line, where it kept four fifths.
		expect(paintKept(SKETCHBOOK_TRAIL, 60 / 8.5)).toBeCloseTo(0.207, 3);
	});

	it("keeps no line over a pause, as with the tab hidden", () => {
		const steps = paintSteps(61_000, 1000);
		expect(paintKept(SKETCHBOOK_TRAIL, steps)).toBeLessThan(1e-9);
		expect(Object.values(paintCarry(steps))).toEqual([1, 1, 1, 1, 1]);
		expect(Object.values(paintCarry(Number.POSITIVE_INFINITY))).toEqual([1, 1, 1, 1, 1]);
	});

	it("steadies the hand as a move begins, whatever rest came before it", () => {
		// The time since the last frame was the view at rest.
		expect(paintMoving(0, true, 600)).toBeCloseTo(1 / 3, 10);
		expect(paintMoving(0, true, Number.POSITIVE_INFINITY)).toBeCloseTo(1 / 3, 10);
		// Moving still: by the time gone by.
		expect(paintMoving(1 / 3, true, 7)).toBe(1);
		// Let go of over a third of a second at any rate, and at once after a pause.
		let [at, frames] = [1, 0];
		while (at > 0) {
			at = paintMoving(at, false, 60 / 8.5);
			frames++;
		}
		expect(frames).toBe(3);
		expect(paintMoving(1, false, Number.POSITIVE_INFINITY)).toBe(0);
	});

	it("brings strokes in and lets them go by the time gone by", () => {
		// Two frames at 30 a second come as far as four at 60.
		const come = (steps: number, frames: number) => {
			const c = paintCarry(steps);
			return Math.min(1, c.first + c.rises * (frames - 1));
		};
		expect(come(2, 1)).toBeCloseTo(come(1, 2), 10);
		expect(come(2, 2)).toBeCloseTo(come(1, 4), 10);
		const slow = paintCarry(2);
		expect(1 - slow.recolour).toBeCloseTo(0.65 ** 2, 10);
		expect(1 - slow.settle).toBeCloseTo(0.6 ** 2, 10);
		expect(paintTaken(0.35, 0.5)).toBeLessThan(0.35);
	});

	it("tells the page no trail where none is kept", () => {
		const block = new Float32Array(164);
		sketchbookTrail(block, { viewProjection: new Float32Array(16).fill(2), weight: 0 });
		expect(block[132]).toBe(0);
	});
});
