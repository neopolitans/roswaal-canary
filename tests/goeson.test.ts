/** A line that goes on from another, drawn from elsewhere: where it begins and ends, the flat it lies on, and that letters are left alone. */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { POINT } from "../src/core/sketches/line.js";
import type { PlaceView } from "../src/core/sketches/planes.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { wholeThings } from "../src/core/sketches/things.js";
import { apart, dot, sub, unit } from "../src/core/sketches/ways.js";
import { block, ends, placeView } from "./airhand.js";
import { PageHand } from "./cleanhand.js";
import { SAID } from "./handwriting.js";

type Spot = readonly [number, number];
const HER = block([0, 60, 0], [40, 120, 40]);
/** From straight above her, from the front, a little to the side of that, and from halfway up. */
const ABOVE = placeView([0, 480, 1], [0, 0, 0], [HER]);
const FRONT = placeView([0, 90, 380], [0, 60, 0], [HER]);
const ASIDE = placeView([200, 110, 300], [0, 60, 0], [HER]);
const HIGH = placeView([0, 330, 330], [0, 60, 0], [HER]);

/** Points between these, a hand's few pixels apart, from `ms` on. */
const through = (spots: readonly Spot[], ms: number) => {
	const out: [number, number, number][] = [];
	for (let i = 1; i < spots.length; i++) {
		const [[a, b], [c, d]] = [spots[i - 1], spots[i]];
		const n = Math.max(2, Math.round(Math.hypot(c - a, d - b) / 6));
		for (let k = i === 1 ? 0 : 1; k <= n; k++)
			out.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n, 0]);
	}
	return out.map(([x, y], i) => [x, y, ms + i * 24] as const);
};
/** A great ring round her, open towards the front, its two ends running on. */
const ring = (): Spot[] => [
	...Array.from({ length: 40 }, (_, i): Spot => {
		const a = Math.PI * (0.65 + (i / 39) * 1.7);
		return [500 + Math.cos(a) * 170, 400 + Math.sin(a) * 170];
	}),
	[590, 600],
];
const drawn = (note = true) => {
	const hand = new PageHand(ABOVE);
	const { line } = hand.draw(through(ring(), 1000), { note });
	return { hand, line };
};
const pageOf = (view: PlaceView, p: Vec): Spot => {
	const [x, y] = view.page(p);
	return [x, y];
};
/** How near the first of `line` is to `p`. */
const begins = (line: SketchLine, p: Vec) => apart(ends(line)[0], p);
/** How squarely one looks at the flat of `line` where it begins. */
const faces = (line: SketchLine, view: PlaceView) =>
	Math.abs(dot(line.lies?.out ?? [0, 0, 0], unit(sub(view.eye, ends(line)[0]))));
const off = ([x, y]: Spot, by: Spot): Spot => [x + by[0], y + by[1]];

describe("a line begun on one drawn from elsewhere", () => {
	const VIEWS = [
		["the front", FRONT],
		["the side", ASIDE],
		["halfway up", HIGH],
	] as const;
	it.each(
		VIEWS.flatMap(([from, view]) =>
			[true, false].flatMap((ring) => [
				[from, ring, true, view] as const,
				[from, ring, false, view] as const,
			]),
		),
	)(
		"from %s is joined to it at both ends, and faces that view (a note: %s, and a note again: %s)",
		(_, isNote, note, view) => {
			const { hand, line } = drawn(isNote);
			hand.from(view);
			let ms = 20_000;
			for (const end of ends(line)) {
				const at = pageOf(view, end);
				const from = off(at, [6, -5]);
				const { line: down } = hand.draw(through([from, off(at, [3, 90])], ms), { note });
				ms += 2500;
				expect(begins(down, end)).toBeLessThan(0.01);
				expect(faces(down, view)).toBeGreaterThan(0.5);
				expect(down.lies?.group).toBe(line.lies?.group);
				expect(!!down.note).toBe(isNote);
				// It is where the hand ended.
				const [x, y] = pageOf(view, ends(down)[1]);
				// In 3D it is turned a little, to run as its flat does.
				expect(Math.hypot(x - at[0] - 3, y - at[1] - 90)).toBeLessThan(note ? 3 : 9);
			}
			expect(wholeThings(hand.lines)).toHaveLength(1);
			expect(hand.lines[0]).toBe(line);
		},
	);

	it("goes on from anywhere along it, curved or straight, and square to the world where the view nearly is", () => {
		for (const note of [true, false]) {
			const { hand, line } = drawn();
			hand.from(FRONT);
			const k = 20 * POINT;
			const p: Vec = [line.points[k], line.points[k + 1], line.points[k + 2]];
			const at = pageOf(FRONT, p);
			const way = [off(at, [0, 4]), off(at, [40, -40]), off(at, [120, -50]), off(at, [160, 20])];
			const { line: arc } = hand.draw(through(way, 20_000), { note });
			expect(begins(arc, p)).toBeLessThan(4);
			expect(arc.lies?.out.map(Math.abs)).toEqual([0, 0, 1]);
		}
	});

	it("ends on another end too, where the depth allows it, though both are not as far off", () => {
		for (const note of [true, false]) {
			const { hand, line } = drawn();
			hand.from(ASIDE);
			const [a, b] = ends(line);
			const [p, q] = [pageOf(ASIDE, a), pageOf(ASIDE, b)];
			const middle: Spot = [(p[0] + q[0]) / 2, Math.max(p[1], q[1]) + 60];
			const { line: arc } = hand.draw(through([p, middle, off(q, [5, 4])], 20_000), { note });
			expect(begins(arc, a)).toBeLessThan(0.01);
			expect(apart(ends(arc)[1], b)).toBeLessThan(0.05);
		}
	});

	it("goes on from what was gone on with, at the depth of that and not of what was drawn between", () => {
		const { hand, line } = drawn();
		hand.from(ASIDE);
		const [a, b] = ends(line);
		const down = [a, b].map((end, i) => {
			const at = pageOf(ASIDE, end);
			return hand.draw(through([at, off(at, [0, 130])], 20_000 + i * 2000), { note: true }).line;
		});
		const foot = ends(down[0])[1];
		const at = pageOf(ASIDE, foot);
		const { line: on } = hand.draw(through([at, off(at, [40, 60])], 25_000), { note: true });
		expect(begins(on, foot)).toBeLessThan(1);
	});

	it("is by itself a little off, or where lines are not to join", () => {
		const { hand, line } = drawn();
		hand.from(FRONT);
		const [, end] = ends(line);
		const at = pageOf(FRONT, end);
		const alone = hand.draw(through([off(at, [30, 30]), off(at, [30, 120])], 20_000), {
			note: true,
		});
		expect(alone.line.lies?.group).not.toBe(line.lies?.group);
		hand.planes.newNote();
		hand.planes.joins = false;
		const not = hand.draw(through([at, off(at, [0, 90])], 90_000), { note: true });
		expect(not.line.lies?.group).not.toBe(line.lies?.group);
	});

	it("is said before it is drawn: the place, and the flat it will lie on", () => {
		const { hand, line } = drawn();
		hand.planes.look(FRONT, hand.lines);
		const [, end] = ends(line);
		const [x, y] = pageOf(FRONT, end);
		const from = hand.planes.noteFrom(x + 9, y + 9, 17, 20_000);
		expect(from && apart(from.touch.p, end)).toBeLessThan(0.01);
		expect(from && Math.abs(dot(from.plane.n, FRONT.back))).toBeGreaterThan(0.9);
		expect(hand.planes.guess(x + 9, y + 9, 17, 20_000).start?.line).toBe(line);
		expect(hand.planes.noteFrom(x + 40, y, 17, 20_000)).toBeNull();
		// From where it was drawn itself its ends are told too, and nothing else of it.
		hand.planes.look(ABOVE, hand.lines);
		const [u, v] = pageOf(ABOVE, end);
		const again = hand.planes.noteFrom(u + 9, v + 9, 17, 90_000);
		expect(again && apart(again.touch.p, end)).toBeLessThan(0.01);
		expect(hand.planes.noteFrom(u + 40, v, 17, 90_000)).toBeNull();
		// As near as the hand is set to: farther, or from nothing.
		const wide = hand.planes.noteFrom(u + 40, v, 64, 90_000);
		expect(wide && apart(wide.touch.p, end)).toBeLessThan(0.01);
		expect(hand.planes.noteFrom(u, v, 0, 90_000)).toBeNull();
		const [a, b] = ring()[20];
		expect(hand.planes.noteFrom(a, b, 17, 90_000)).toBeNull();
	});

	it("catches the end of a long note from where that was drawn, a little beside it", () => {
		for (const by of [0, 6, 12]) {
			const { hand, line } = drawn();
			const [, end] = ends(line);
			const at = pageOf(ABOVE, end);
			const spots = [off(at, [by, 0]), off(at, [by + 200, 60])];
			const { line: on } = hand.draw(through(spots, 90_000), { note: true });
			expect(begins(on, end)).toBeLessThan(0.02);
		}
	});

	it("leaves a letter beside the end of a long note where it is written", () => {
		const { hand, line } = drawn();
		const [x, y] = pageOf(ABOVE, ends(line)[1]);
		const { line: letter } = hand.draw(
			through(
				[
					[x + 10, y],
					[x + 30, y + 40],
				],
				90_000,
			),
			{
				note: true,
			},
		);
		const [u, v] = pageOf(ABOVE, ends(letter)[0]);
		expect(Math.hypot(u - x - 10, v - y)).toBeLessThan(0.5);
	});

	it("is a kilometre off where that line is, and as wide on the page as any", () => {
		const far = placeView([0, 90, 1500], [0, 60, 0], [HER]);
		const { hand, line } = drawn();
		hand.from({ ...far, dist: 40 });
		const [, end] = ends(line);
		const at = pageOf(far, end);
		const { line: down } = hand.draw(through([at, off(at, [0, 200])], 20_000), { note: true });
		expect(begins(down, end)).toBeLessThan(0.02);
		const [, foot] = ends(down);
		expect(pageOf(far, foot)[1] - at[1]).toBeCloseTo(200, 0);
	});
});

describe("handwriting", () => {
	const said = (since: number, [dx, dy]: Spot, by: number) => {
		const from = SAID.slice(3);
		const began = from[0].at[0][2];
		return from.map(({ at }) =>
			at.map(
				([x, y, ms]) =>
					[
						500 + (x - 1713) * 0.75 * by + dx,
						560 + ((y - 720) * 0.75 - 240) * by + dy,
						since + ms - began,
					] as const,
			),
		);
	};
	const written = (view: PlaceView, before: readonly SketchLine[], since: number, at: Spot) => {
		const hand = new PageHand(view);
		hand.lines = [...before];
		for (const one of said(since, at, 0.4)) hand.draw(one, { note: true });
		return hand.lines.slice(before.length);
	};
	const near = (a: readonly SketchLine[], b: readonly SketchLine[]) =>
		a.map((line, i) => {
			const [p, q] = [ends(line)[0], ends(b[i])[0]].map((p) => pageOf(FRONT, p));
			return Math.hypot(p[0] - q[0], p[1] - q[1]);
		});

	it("is as it was written among other notes from there, and over a ring drawn from above", () => {
		const alone = written(FRONT, [], 5000, [0, -120]);
		const again = written(FRONT, alone, 200_000, [3, -112]);
		const same = written(FRONT, [], 200_000, [3, -112]);
		expect(Math.max(...near(again, same))).toBeLessThan(0.05);
		const { line } = drawn();
		const over = written(FRONT, [line], 200_000, [3, -112]);
		// Its first stroke may go on from a line; none of the rest is pulled to one.
		expect(Math.max(...near(over, same).slice(1))).toBeLessThan(0.05);
	});

	it("goes on after the page was moved a little, and no letter catches on the ones before", () => {
		const moved = placeView([4, 92, 372], [2, 62, 0], [HER]);
		const before = written(FRONT, [], 5000, [0, -120]);
		const on = written(moved, before, 60_000, [6, -110]);
		const alone = written(moved, [], 60_000, [6, -110]);
		const pages = [on, alone].map((lines) => lines.map((line) => pageOf(moved, ends(line)[0])));
		pages[0].forEach(([x, y], i) => {
			expect(Math.hypot(x - pages[1][i][0], y - pages[1][i][1])).toBeLessThan(0.05);
		});
	});
});
