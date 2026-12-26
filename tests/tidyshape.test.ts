/**
 * A line drawn by hand made the clean shape it was meant as
 * (`src/core/flow/tidy`): found from wobbling hands, traced, followed, made
 * even and changed by its points; and the rest of the pen that asks for it.
 */

import { describe, expect, it } from "vitest";
import { tidyShape } from "../src/core/flow/tidy/find.js";
import type { Spot } from "../src/core/flow/tidy/plane.js";
import { REST_TIMES, Rest, restTime } from "../src/core/flow/tidy/rest.js";
import {
	type CleanShape,
	cleanName,
	cleanPoints,
	followed,
	isClosed,
	leaned,
	perfected,
	pulled,
	traceClean,
} from "../src/core/flow/tidy/shapes.js";

/** The same chances each time. */
function chances(seed: number) {
	let at = seed;
	const next = () => {
		at = (at * 16807) % 2147483647;
		return at / 2147483647;
	};
	return {
		between: (a: number, b: number) => a + (b - a) * next(),
		tremble: () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(6.2832 * next()),
	};
}
type Chances = ReturnType<typeof chances>;

const TURN = Math.PI * 2;
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ring = (n: number, high = 1): Spot[] =>
	Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TURN), Math.sin((i / n) * TURN) * high]);

/** What a person means, about 1 across: its outline, whether it is closed, and what that may be called. */
const MEANT: Record<string, { p: Spot[]; loop: boolean; as: string[] }> = {
	circle: { p: ring(90, 0.97), loop: true, as: ["Circle"] },
	ellipse: { p: ring(90, 0.6), loop: true, as: ["Ellipse"] },
	triangle: { p: ring(3), loop: true, as: ["Triangle"] },
	square: { p: ring(4), loop: true, as: ["Square", "Rectangle"] },
	rectangle: {
		p: [
			[-1, -0.5],
			[1, -0.5],
			[1, 0.5],
			[-1, 0.5],
		],
		loop: true,
		as: ["Rectangle"],
	},
	line: {
		p: [
			[-1, 0],
			[1, 0],
		],
		loop: false,
		as: ["Line"],
	},
	arc: {
		p: ring(90).slice(0, 50),
		loop: false,
		as: ["Arc"],
	},
};

/** It drawn by a hand: turned some way, waves in it, its ends not quite met, and a knot where the pen rested. */
function drawn(name: string, { between, tremble }: Chances): Spot[] {
	const { p, loop } = MEANT[name];
	const run = loop ? [...p, p[0]] : p;
	const each = run.slice(1).map((q, i) => far(q, run[i]));
	const long = each.reduce((a, b) => a + b);
	const [turn, size, waves, high, start] = [
		between(0, TURN),
		between(60, 200),
		Math.round(between(4, 9)),
		between(0.01, 0.045),
		between(0, TURN),
	];
	const shut = loop ? between(0.94, 1.03) : 1;
	const out: Spot[] = [];
	for (let i = 0; i <= 110; i++) {
		let d = ((i / 110) * shut * long) % (long + 1e-9);
		let k = 0;
		while (k < each.length - 1 && d > each[k]) d -= each[k++];
		const t = Math.min(1, d / each[k]);
		const off = 1 + Math.sin((i / 110) * waves * TURN + start) * high;
		const x = (run[k][0] + (run[k + 1][0] - run[k][0]) * t) * off;
		const y = (run[k][1] + (run[k + 1][1] - run[k][1]) * t) * off;
		out.push([
			400 + (x * Math.cos(turn) - y * Math.sin(turn)) * size + tremble() * 0.5,
			300 + (x * Math.sin(turn) + y * Math.cos(turn)) * size + tremble() * 0.5,
		]);
	}
	const [x, y] = out[out.length - 1];
	for (let i = 0; i < 12; i++) out.push([x + tremble() * 0.6, y + tremble() * 0.6]);
	return out;
}

const found = (points: Spot[]) => tidyShape(points).best?.shape as CleanShape;

describe("the shape a hand meant", () => {
	it.each(Object.keys(MEANT))("is a %s for nine hands in ten", (name) => {
		const by = chances(name.length * 97 + 5);
		let right = 0;
		for (let i = 0; i < 60; i++) {
			const { best } = tidyShape(drawn(name, by));
			if (best && MEANT[name].as.includes(best.name)) right++;
		}
		expect(right).toBeGreaterThanOrEqual(54);
	});

	it("is nothing for a dot, and offers what else it may be", () => {
		const by = chances(3);
		expect(tidyShape([[0, 0]]).best).toBeNull();
		expect(tidyShape(Array.from({ length: 40 }, (): Spot => [by.tremble(), by.tremble()]))).toEqual(
			{ best: null, also: [] },
		);
		const { best, also } = tidyShape(drawn("circle", by));
		expect(best?.name).toBe("Circle");
		expect(also.map((one) => one.name)).toContain("Ellipse");
		expect(also.every((one) => one.name !== "Circle")).toBe(true);
	});

	it("is the same however large it is drawn, for a page as much larger", () => {
		const points = drawn("rectangle", chances(8));
		const far = points.map(([x, y]): Spot => [x / 50, y / 50]);
		const near = tidyShape(points).best?.shape;
		const small = tidyShape(far, { px: 1 / 50 }).best?.shape;
		if (near?.kind !== "polygon" || small?.kind !== "polygon") throw new Error("no rectangle");
		small.p.forEach(([x, y], i) => {
			expect(x * 50).toBeCloseTo(near.p[i][0], 6);
			expect(y * 50).toBeCloseTo(near.p[i][1], 6);
		});
	});

	it("runs a nearly level line level, and leaves any other", () => {
		const line = (x: number, y: number): CleanShape => ({
			kind: "line",
			p: [
				[0, 0],
				[x, y],
			],
		});
		expect(cleanPoints(leaned(line(100, 5)))[1][1]).toBeCloseTo(0, 9);
		expect(cleanPoints(leaned(line(5, -100)))[1][0]).toBeCloseTo(0, 9);
		expect(leaned(line(100, 12))).toEqual(line(100, 12));
	});
});

describe("a clean shape", () => {
	it("is traced from where the hand began, the way it went", () => {
		for (const name of Object.keys(MEANT)) {
			const points = drawn(name, chances(12));
			const shape = found(points);
			const run = traceClean(shape, 8);
			expect(run[0].u).toBe(0);
			expect(run[run.length - 1].u).toBeCloseTo(1, 9);
			if (isClosed(shape)) expect(far(run[0].p, run[run.length - 1].p)).toBeLessThan(1e-6);
			// A quarter of the way along both, they are at the same side of it.
			const quarter = run.find((q) => q.u >= 0.25)?.p as Spot;
			expect(far(quarter, points[28])).toBeLessThan(60);
			for (let i = 1; i < run.length; i++) expect(run[i].u).toBeGreaterThan(run[i - 1].u);
		}
	});

	it("marks its corners, with places close by on both sides", () => {
		const run = traceClean(found(drawn("triangle", chances(4))), 10);
		const corners = run.flatMap((q, i) => (q.corner ? [i] : []));
		expect(corners).toHaveLength(4);
		for (const i of corners.slice(1, 3)) {
			expect(far(run[i].p, run[i - 1].p)).toBeLessThan(5);
			expect(far(run[i].p, run[i + 1].p)).toBeLessThan(5);
		}
	});

	it("follows the pen: a line runs to it, a closed one is sized and turned about its middle", () => {
		const line: CleanShape = {
			kind: "line",
			p: [
				[0, 0],
				[10, 0],
			],
		};
		expect(cleanPoints(followed(line, [10, 1], [30, 21]))).toEqual([
			[0, 0],
			[30, 20],
		]);
		const circle: CleanShape = {
			kind: "ellipse",
			c: [5, 5],
			rx: 2,
			ry: 2,
			rot: 0,
			from: 0,
			turn: 1,
		};
		const larger = followed(circle, [7, 5], [5, 11]);
		expect(larger).toMatchObject({ c: [5, 5], rx: 6, ry: 6 });
		expect((larger as { rot: number }).rot).toBeCloseTo(Math.PI / 2, 9);
		expect(followed(circle, [5, 5], [9, 9])).toBe(circle);
	});

	it("is made even", () => {
		const even = (name: string, seed: number) => perfected(found(drawn(name, chances(seed))));
		expect(cleanName(even("ellipse", 3))).toBe("Circle");
		expect(cleanName(even("rectangle", 3))).toBe("Square");
		const three = cleanPoints(even("triangle", 5));
		expect(far(three[0], three[1])).toBeCloseTo(far(three[1], three[2]), 6);
		const [a, b] = cleanPoints(even("line", 7));
		const steps = Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 12);
		expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-9);
	});

	it("is changed by its points: a rectangle stays one, an arc goes through three", () => {
		const box = found(drawn("rectangle", chances(6)));
		const was = cleanPoints(box);
		const now = pulled(box, 2, [was[2][0] + 30, was[2][1] + 12]);
		expect(cleanName(now)).toMatch(/Rectangle|Square/);
		expect(far(cleanPoints(now)[0], was[0])).toBeLessThan(1e-9);
		const arc = found(drawn("arc", chances(6)));
		const mid = cleanPoints(arc)[1];
		const to: Spot = [mid[0] + 8, mid[1] - 5];
		const bent = cleanPoints(pulled(arc, 1, to));
		expect(far(bent[0], cleanPoints(arc)[0])).toBeLessThan(1e-6);
		expect(far(bent[2], cleanPoints(arc)[2])).toBeLessThan(1e-6);
	});
});

describe("a pen's rest", () => {
	/** A pen that goes `long` points in `ms`, then trembles where it is for `still`: when it was at rest, if it was. */
	const rested = (wait: number, still: number, { long = 200, ms = 500, tremble = 0.5 } = {}) => {
		const by = chances(41);
		const rest = new Rest(wait);
		for (let t = 0; t <= ms + still; t += 8) {
			const x = Math.min(1, t / ms) * long;
			rest.move(x + by.tremble() * tremble, by.tremble() * tremble, t);
			if (rest.at(t) >= 1) return t - ms;
		}
		return null;
	};

	it("comes about when it was asked for, whatever the time", () => {
		for (const seconds of REST_TIMES) {
			const at = rested(seconds * 1000, seconds * 1000 + 500);
			expect(at, `${seconds} s`).not.toBeNull();
			expect(at).toBeGreaterThan(seconds * 1000 - 80);
			expect(at).toBeLessThan(seconds * 1000 + 400);
		}
	});

	it("does not come for a slow line, a short stop or a dot", () => {
		expect(rested(400, 0, { long: 90, ms: 7500 })).toBeNull();
		expect(rested(400, 200)).toBeNull();
		expect(rested(400, 5000, { long: 4 })).toBeNull();
	});

	it("is taken back by a hand that goes straight on, and not by one that saw it", () => {
		const at = (more: number) => {
			const rest = new Rest(400);
			let t = 0;
			for (; t <= 300; t += 10) rest.move(t, 0, t);
			while (rest.at(t) < 1) t += 10;
			return { rest, on: rest.goesOn(300, 20, t + more), t: t + more };
		};
		const { rest, on, t } = at(60);
		expect(on).toBe(true);
		expect(rest.at(t + 10)).toBe(0);
		expect(at(400).on).toBe(false);
	});

	it("shows its ring only once a little of it is over", () => {
		const rest = new Rest(1000);
		for (let t = 0; t <= 300; t += 10) rest.move(t, 0, t);
		expect(rest.ring(500)).toBe(0);
		expect(rest.at(500)).toBeGreaterThan(0);
		expect(rest.ring(1000)).toBeGreaterThan(0.4);
	});

	it("has its times in steps from a tenth of a second to five", () => {
		expect(REST_TIMES[0]).toBe(0.1);
		expect(REST_TIMES[REST_TIMES.length - 1]).toBe(5);
		expect([0, 0.44, 1.3, 99].map(restTime)).toEqual([0.1, 0.4, 1.25, 5]);
	});
});
