/**
 * A line of a sketch that goes past the camera, looked for under the hand: the
 * author's page stood still for good on 28 December 2026, with a line of chalk
 * beside them in a street.
 */
import { describe, expect, it } from "vitest";
import { JOINT } from "../src/core/sketches/line.js";
import { type OnPage, rubbedLine } from "../src/core/sketches/rubLine.js";
import { keptLine, lineJoints, type SketchLine } from "../src/core/sketches/sketch.js";
import { LineRub, meets } from "../src/extensions/placeEditor/app/sketches/rubbing.js";

/** From the middle of the world towards -Z, 1000 by 1000 pixels, as `onPageOf` of the session has it. */
let asked = 0;
const page: OnPage = (x, y, z) => {
	asked++;
	const by = 500 / Math.max(1e-6, -z);
	return [500 + x * by, 500 - y * by, (Math.max(1e-3, -z) * 2) / 1000];
};
const line = (places: readonly (readonly number[])[], wide = 0.05): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#ffffff",
		strong: 1,
		wide,
		points: new Float64Array(places.flatMap(([x, y, z]) => [x, y, z, 0.6, 0])),
	} as SketchLine);
const touches = (l: SketchLine, x: number, y: number, r = 2) => {
	asked = 0;
	return new LineRub(page, false).touches(l, [x, y], r);
};

describe("A line past the camera", () => {
	const past = line([
		[-1, -1, -20],
		[1, -1, -5],
		[1, -1, 15],
	]);
	it("is looked for in no time, wherever the hand is", () => {
		for (let x = 0; x <= 1000; x += 50)
			for (let y = 0; y <= 1000; y += 50) {
				touches(past, x, y);
				expect(asked).toBeLessThan(5000);
			}
	});
	it("is found where it is seen, up to where it leaves the page, and nowhere else", () => {
		// Between each two of its joints that are in front, where the page ends the last.
		const joints = lineJoints(past);
		let some = 0;
		for (let i = JOINT; i < joints.length && joints[i + 2] < -0.05; i += JOINT) {
			const [p, q] = [i - JOINT, i].map((o) => page(joints[o], joints[o + 1], joints[o + 2]));
			const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
			expect(touches(past, x, y)).toBe(true);
			expect(touches(past, x, 1000 - y)).toBe(false);
			some++;
		}
		expect(some).toBeGreaterThan(3);
		expect(touches(past, 500, 500)).toBe(false);
	});
	it("is not there at all once it is behind", () => {
		const behind = line([
			[-1, 0, 5],
			[1, 0, 9],
		]);
		for (const at of [0, 250, 500, 750, 1000]) expect(touches(behind, at, 500)).toBe(false);
	});
	it("is not rubbed out behind the camera", () => {
		const straight = line([
			[0, 0, -8],
			[0.5, 0, 2],
		]);
		const [x, y] = page(0, 0, -7.9);
		const left = rubbedLine(straight, [x, y], 6, page);
		expect(left.length).toBeGreaterThan(0);
		const last = left[left.length - 1].points;
		expect(last[last.length - 3]).toBeCloseTo(2, 1);
	});
});

describe("A piece of a line and a spot", () => {
	it("meet as they do by small steps", () => {
		let seed = 5;
		const rnd = () => {
			seed = (seed * 48271) % 2147483647;
			return seed / 2147483647;
		};
		for (let n = 0; n < 4000; n++) {
			const [a, b] = [0, 1].map(() => [rnd() * 400, rnd() * 400, rnd() * 9] as const);
			const spot = [rnd() * 400, rnd() * 400, rnd() * 400, rnd() * 400].slice(0, n % 2 ? 2 : 4);
			let least = Number.POSITIVE_INFINITY;
			for (let k = 0; k <= 800; k++) {
				const [x, y, half] = a.map((v, i) => v + ((b[i] - v) * k) / 800);
				const [dx, dy] = spot.length > 2 ? [spot[2] - spot[0], spot[3] - spot[1]] : [0, 0];
				const t = Math.min(
					1,
					Math.max(0, ((x - spot[0]) * dx + (y - spot[1]) * dy) / (dx * dx + dy * dy || 1)),
				);
				least = Math.min(least, Math.hypot(x - spot[0] - dx * t, y - spot[1] - dy * t) - half - 5);
			}
			// Within half a spot's step it may go either way.
			if (least < 0 && least > -1.5) continue;
			if (least >= 0 && least < 0.5) continue;
			expect(meets(spot, a, b, 5)).toBe(least < 0);
		}
	});
});
