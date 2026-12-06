/**
 * A refill's lighting cells easing in over the set they replace (CellBlend):
 * the old set's share runs from 1 to 0 over CELL_BLEND seconds, eased, and
 * faster once another refill waits on it; at rest it is 0 and nothing runs.
 */

import { describe, expect, it } from "vitest";

import {
	CELL_BLEND,
	CELL_BLEND_HURRY,
	CellBlend,
} from "../src/extensions/placeEditor/app/viewport/view.js";

/** The shares a blend gives at 60 Hz until it ends, `wait` asked on the frames it says. */
function shares(blend: CellBlend, wait: (frame: number) => boolean = () => false): number[] {
	const out: number[] = [];
	let now = 1000;
	blend.start("near", [1, 2, 3], now);
	for (let frame = 0; frame < 1000 && blend.kind !== null; frame++) {
		if (wait(frame)) blend.wait();
		out.push(blend.step(now));
		now += 1000 / 60;
	}
	return out;
}

describe("the lighting cells' blend", () => {
	it("is nothing at rest", () => {
		const blend = new CellBlend();
		expect(blend.kind).toBeNull();
		expect(blend.at).toBeNull();
		expect(blend.step(5000)).toBe(0);
		// Asked to hurry with none under way: still none.
		blend.wait();
		expect(blend.kind).toBeNull();
	});

	it("shows the old set whole on the swap's frame, then eases it out over CELL_BLEND", () => {
		const blend = new CellBlend();
		const s = shares(blend);
		expect(s[0]).toBe(1);
		expect(s.at(-1)).toBe(0);
		expect(blend.kind).toBeNull();
		// About CELL_BLEND seconds of 60 Hz frames, the last ending it.
		expect(s.length).toBeGreaterThanOrEqual(Math.floor(CELL_BLEND * 60));
		expect(s.length).toBeLessThanOrEqual(Math.ceil(CELL_BLEND * 60) + 1);
		// Never back up, and halfway through about half.
		for (let i = 1; i < s.length; i++) expect(s[i]).toBeLessThanOrEqual(s[i - 1]);
		const mid = s[Math.round((CELL_BLEND * 60) / 2)];
		expect(mid).toBeGreaterThan(0.4);
		expect(mid).toBeLessThan(0.6);
		// Eased: the first and last steps smaller than a linear ramp's.
		const linear = 1 / (CELL_BLEND * 60);
		expect(1 - s[1]).toBeLessThan(linear);
		expect(s.at(-2) ?? 0).toBeLessThan(linear);
	});

	it("keeps the old set's corner while it runs", () => {
		const blend = new CellBlend();
		blend.start("coarse", [-736, -256, 64], 0);
		expect(blend.kind).toBe("coarse");
		expect(blend.at).toEqual([-736, -256, 64]);
		blend.step(100);
		expect(blend.at).toEqual([-736, -256, 64]);
		blend.end();
		expect(blend.kind).toBeNull();
		expect(blend.step(200)).toBe(0);
	});

	it("runs out faster once another refill waits on it, from where it was", () => {
		const blend = new CellBlend();
		const plain = shares(new CellBlend());
		// Waited on from a quarter of the way in.
		const from = Math.round(CELL_BLEND * 60 * 0.25);
		const s = shares(blend, (frame) => frame >= from);
		expect(s.slice(0, from)).toEqual(plain.slice(0, from));
		// No jump where it hurries: the step no more than a hurried frame's.
		expect(s[from - 1] - s[from]).toBeLessThan((1.5 / (CELL_BLEND_HURRY * 60)) * 1.5);
		// The rest in about CELL_BLEND_HURRY's share of the time.
		const rest = s.length - from;
		expect(rest).toBeLessThanOrEqual(Math.ceil(CELL_BLEND_HURRY * 60 * 0.85) + 1);
		expect(s.length).toBeLessThan(plain.length);
	});

	it("hurries only on the frames it is waited on", () => {
		const eased = (t: number) => 1 - t * t * (3 - 2 * t);
		const blend = new CellBlend();
		blend.start("near", [0, 0, 0], 0);
		blend.wait();
		// 50 ms waited on: a 50 ms share of CELL_BLEND_HURRY.
		const first = 0.05 / CELL_BLEND_HURRY;
		expect(blend.step(50)).toBeCloseTo(eased(first), 6);
		// The next 50 ms not: at CELL_BLEND's pace again.
		expect(blend.step(100)).toBeCloseTo(eased(first + 0.05 / CELL_BLEND), 6);
		expect(blend.kind).toBe("near");
	});

	it("starts again from nothing when a new one starts", () => {
		const blend = new CellBlend();
		blend.start("near", [0, 0, 0], 0);
		blend.step(200);
		blend.start("coarse", [8, 8, 8], 200);
		expect(blend.kind).toBe("coarse");
		expect(blend.step(200)).toBe(1);
	});
});
