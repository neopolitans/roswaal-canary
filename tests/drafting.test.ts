/** The drafting tools' own geometry: see `core/sketches/drafting.ts`. */

import { describe, expect, it } from "vitest";
import {
	type At,
	DEGREE,
	DRAFT_KINDS,
	type DraftKind,
	dragged,
	edgeAt,
	foot,
	hinge,
	holdSaid,
	into,
	knob,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	runFrom,
	runPlaces,
	runSaid,
	runTo,
	sizeFor,
	squareSides,
} from "../src/core/sketches/drafting.js";

const at = (kind: DraftKind, more: Partial<Pose> = {}): Pose => ({
	...POSES[kind],
	x: 0,
	y: 0,
	a: 0,
	...more,
});
const close = (a: At, b: At, by = 1e-9) => {
	expect(a[0]).toBeCloseTo(b[0], -Math.log10(by) - 1);
	expect(a[1]).toBeCloseTo(b[1], -Math.log10(by) - 1);
};
/** A line drawn from one place to another by a hand that shakes. */
function drawn(kind: DraftKind, t: Pose, from: At, to: At, snap = true) {
	let run = runFrom(kind, t, from, 0.5, snap);
	if (!run) throw new Error("not on it");
	for (let i = 1; i <= 20; i++) {
		const k = i / 20;
		const shake = i < 20 ? Math.sin(i * 2.1) * 0.3 : 0;
		const p: At = [
			from[0] + (to[0] - from[0]) * k + shake,
			from[1] + (to[1] - from[1]) * k - shake,
		];
		run = runTo(kind, run, p, snap);
	}
	return { run, places: runPlaces(run) };
}

describe("a line along a tool", () => {
	it("is true though the hand shakes, at any turn, and of a length in halves", () => {
		for (const a of [0, 15, 90, 217]) {
			const t = at("ruler", { x: 3, y: -2, a: a * DEGREE });
			const { places, run } = drawn("ruler", t, outOf(t, [1.1, -0.2]), outOf(t, [9.4, 0.3]));
			for (const p of places) expect(Math.abs(into(t, p)[1])).toBeLessThan(1e-9);
			close(places[0], outOf(t, [1, 0]));
			close(places[places.length - 1], outOf(t, [9.5, 0]));
			expect(runSaid("ruler", run, 1)).toBe(`8.5 studs · ${a % 180}°`);
		}
	});
	it("goes no further than the edge, and back again as the hand goes back", () => {
		const t = at("arm");
		expect(drawn("arm", t, [1, 0.1], [40, 0]).run.to).toBe(14);
		const there = drawn("arm", t, [1, 0.1], [9, 0]).run;
		expect(runTo("arm", there, [4.1, 0], true).to).toBe(4);
	});
	it("is at a right angle to one along the other side", () => {
		for (const kind of ["arm", "square"] as const) {
			const t = at(kind, { a: 30 * DEGREE });
			const [p, q] = [
				drawn(kind, t, outOf(t, [2, 0]), outOf(t, [6, 0])).places,
				drawn(kind, t, outOf(t, [0, 2]), outOf(t, [0, 6])).places,
			];
			const way = (l: At[]) => [l[8][0] - l[0][0], l[8][1] - l[0][1]];
			const [a, b] = [way(p), way(q)];
			expect(a[0] * b[0] + a[1] * b[1]).toBeCloseTo(0, 9);
		}
	});
	it("runs along the long side of a right angle, at its own angles", () => {
		const t = at("square", { slim: true });
		const [a, b] = squareSides(t);
		expect(Math.atan2(b, a) / DEGREE).toBeCloseTo(30, 9);
		const near = edgeAt("square", t, [a / 2, b / 2], 0.3);
		expect(near && "d" in near.edge && Math.abs(near.edge.d[1])).toBeCloseTo(0.5, 9);
	});
	it("is the hand's own anywhere else", () => {
		for (const kind of DRAFT_KINDS) expect(runFrom(kind, at(kind), [30, 30], 0.5, true)).toBeNull();
	});
});

describe("round a middle", () => {
	it("the compass draws a true circle, one whole turn at the most, either way round", () => {
		const t = at("compass", { r: 3 });
		for (const way of [1, -1]) {
			let run = runFrom("compass", t, foot(t), 0.5, true);
			if (!run) throw new Error("not its pencil");
			for (let d = 10; d <= 800; d += 10)
				run = runTo(
					"compass",
					run,
					[Math.cos(d * DEGREE * way) * 3.4, Math.sin(d * DEGREE * way) * 2.8],
					true,
				);
			expect(run.to / DEGREE).toBeCloseTo(360 * way, 6);
			const places = runPlaces(run);
			for (const [x, y] of places) expect(Math.hypot(x, y)).toBeCloseTo(3, 9);
			close(places[0], places[places.length - 1]);
			expect(runSaid("compass", run, 2)).toBe("6 studs round · 360°");
		}
	});
	it("the protractor's hand is set by fifteens, or by single degrees, and a line runs along it", () => {
		const t = at("protractor");
		const pull = (d: number, snap: boolean) =>
			dragged(t, "ray", [0, 0], [Math.cos(d * DEGREE) * 7, Math.sin(d * DEGREE) * 7], snap);
		expect(pull(41, true).ray / DEGREE).toBeCloseTo(45, 9);
		expect(pull(41, false).ray / DEGREE).toBeCloseTo(41, 9);
		// Under its base it stays at the end it is nearer to.
		expect(pull(200, true).ray).toBeCloseTo(Math.PI, 9);
		const set = pull(45, true);
		const { run } = drawn("protractor", set, [1.1, 1.1], [3.6, 3.6]);
		expect(runSaid("protractor", run, 1)).toMatch(/· 45°$/);
	});
});

describe("a tool in the hand", () => {
	it("has a piece to move it by, and one to turn it by, and leaves its edges to the pencil", () => {
		for (const kind of ["arm", "ruler", "square", "protractor"] as const) {
			const t = at(kind);
			const round = knob(kind, t);
			if (!round) throw new Error("no round end");
			expect(pieceAt(kind, t, round.at, 0.3), kind).toBe("turn");
			expect(pieceAt(kind, t, [3, 0.02], 0.3), kind).toBeNull();
		}
		expect(pieceAt("ruler", at("ruler"), [5, 0.75], 0.3)).toBe("move");
		const t = at("compass");
		expect(pieceAt("compass", t, hinge(t), 0.3)).toBe("move");
		expect(pieceAt("compass", t, [0, 0], 0.3)).toBe("move");
		expect(pieceAt("compass", t, foot(t), 0.3)).toBe("draw");
	});
	it("keeps its angle as it slides, and its place as it turns", () => {
		const t = at("arm", { a: 30 * DEGREE });
		const slid = dragged(t, "move", [0, 0], [2.3, 1.1], true);
		expect([slid.x, slid.y, slid.a]).toEqual([2.5, 1, t.a]);
		const turned = dragged(t, "turn", [-2, 0], [0, -2], true);
		expect([turned.x, turned.y]).toEqual([0, 0]);
		expect(turned.a / DEGREE).toBeCloseTo(120, 9);
		expect(holdSaid("turn", turned, 1)).toBe("120°");
	});
	it("a curve sweeps as many degrees at a time as it is told to, from where it was begun", () => {
		const t = at("compass", { r: 3, a: 20 * DEGREE });
		const swept = (hand: number, curve?: number) => {
			let run = runFrom("compass", t, foot(t), 0.5, true, [], curve);
			for (let a = 0; run && a <= hand; a += 2) {
				const way = t.a + a * DEGREE;
				run = runTo("compass", run, [Math.cos(way) * 3, Math.sin(way) * 3], true, [], 0, curve);
			}
			return run && Math.round(((run.to - run.from) / DEGREE) * 100) / 100;
		};
		// As it was: by 15. Then by 7.5, by 50, by 120, and freely.
		expect([swept(52), swept(52, 7.5), swept(52, 50), swept(52, 120), swept(52, 0)]).toEqual([
			45, 52.5, 50, 0, 52,
		]);
		expect(
			runSaid("compass", { ...runFrom("compass", t, foot(t), 0.5, true)!, to: 7.5 * DEGREE }, 1),
		).toBe("3 studs round · 7.5°");
	});

	it("the compass's arm is laid by those steps too, and on a mark where there is one", () => {
		const t = at("compass", { r: 4, a: 0 });
		const laid = (curve: number | undefined, marks: At[] = []) =>
			dragged(t, "open", [4, 0], [3, 2.5], true, { kind: "compass", marks, reach: 0.3, curve }).a /
			DEGREE;
		expect(laid(10)).toBeCloseTo(40, 6);
		expect(laid(undefined)).toBeCloseTo(Math.atan2(2.5, 3) / DEGREE, 6);
		expect(laid(10, [[3.1, 2.5]])).toBeCloseTo(Math.atan2(2.5, 3.1) / DEGREE, 6);
	});

	it("the compass's pencil goes where the hand does, by halves", () => {
		const t = at("compass");
		const pencil = foot(t);
		const from: At = [pencil[0] + 1, pencil[1]];
		const open = dragged(t, "open", from, [1, 6.1], true);
		expect(open.r).toBe(6);
		close(foot(open), [0, 6]);
		expect(holdSaid("open", open, 0.5)).toBe("3 studs");
		const free = dragged(t, "open", from, [4.2, 3], false);
		close(foot(free), [3.2, 3]);
	});
	it("is about as large as half the view, however far off it lies, and in round studs", () => {
		for (const high of [2, 11, 60, 400, 9000]) {
			const size = sizeFor(high);
			expect((14 * size) / high).toBeGreaterThan(0.4);
			expect((14 * size) / high).toBeLessThan(1.1);
			expect(
				[1, 2, 2.5, 4, 5].some(
					(one) => Math.abs(Number(size.toExponential(9).split("e")[0]) - one) < 1e-6,
				),
			).toBe(true);
		}
	});
});
