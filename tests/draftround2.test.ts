/** What a hand asked of the drafting tools: where a line begins, what one takes hold of, and Undo (May, 30 Dec 2026). */

import { describe, expect, it } from "vitest";
import {
	type At,
	DEGREE,
	dragged,
	edges,
	grips,
	insideOf,
	into,
	keysOf,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	remarked,
	roomOf,
	runFrom,
	runSaid,
	runTo,
	sizeBy,
} from "../src/core/sketches/drafting.js";
import { POINT } from "../src/core/sketches/line.js";
import { lineMarks } from "../src/core/sketches/lineMarks.js";
import { add, length, sub, type V3 } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { waysRead } from "../src/extensions/placeEditor/app/sketches/draftWays.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

const flat = (kind: keyof typeof POSES, more: Partial<Pose> = {}): Pose => ({
	...POSES[kind],
	...{ x: 0, y: 0, a: 0 },
	...more,
});

describe("a line along a tool", () => {
	it("goes the way the hand goes where it begins in the corner of the arm", () => {
		const t = flat("arm");
		for (const [to, long] of [
			[[0.1, 6], "6 studs · 90°"],
			[[6, 0.1], "6 studs · 0°"],
		] as const) {
			let run = runFrom("arm", t, [0.05, 0.05], 0.4, true);
			if (!run) throw new Error("no line");
			for (let i = 1; i <= 20; i++)
				run = runTo("arm", run, [(to[0] * i) / 20, (to[1] * i) / 20], true);
			expect(runSaid("arm", run, 1)).toBe(long);
		}
	});
	it("begins and ends on what is drawn there, however the steps fall", () => {
		const t = flat("ruler");
		const marks: At[] = [
			[1.23, 0.01],
			[7.91, 0],
		];
		const run = runFrom("ruler", t, [1.4, -0.1], 0.4, true, marks);
		expect(run?.from).toBeCloseTo(1.23, 6);
		if (!run) return;
		expect(runTo("ruler", run, [7.7, 0], true, marks, 0.4).to).toBeCloseTo(7.91, 6);
		// Where none is near, it is so many halves long.
		expect(runTo("ruler", run, [5.3, 0], true, marks, 0.4).to).toBeCloseTo(1.23 + 4, 6);
		expect(runTo("ruler", run, [5.3, 0], false, marks, 0.4).to).toBeCloseTo(5.3, 6);
	});
	it("can be drawn inside the right angle too, and nothing holds it there", () => {
		for (const slim of [false, true]) {
			const t = flat("square", { slim });
			const [o, u, v] = insideOf(t);
			const middle: At = [(o[0] + u[0] + v[0]) / 3, (o[1] + u[1] + v[1]) / 3];
			expect(pieceAt("square", t, middle, 0.2)).toBeNull();
			expect(edges("square", t)).toHaveLength(6);
			const run = runFrom("square", t, [o[0] + 1, o[1] + 0.05], 0.2, true);
			expect(run && runTo("square", run, [u[0], o[1]], false).to).toBeCloseTo(u[0] - o[0], 6);
		}
	});
});

describe("a tool in the hand", () => {
	it("has a grip to move it by near its corner and not on it, and one past each end", () => {
		for (const kind of ["arm", "ruler", "square", "protractor", "compass"] as const) {
			const t = flat(kind);
			const all = grips(kind, t);
			expect(
				all.filter(({ hold }) => hold === "move"),
				kind,
			).toHaveLength(1);
			for (const { hold, at } of all)
				expect(pieceAt(kind, t, outOf(t, at), 0.35), `${kind} ${hold}`).toBe(hold);
			for (const [i, { at }] of all.entries())
				for (const other of all.slice(i + 1))
					expect(Math.hypot(at[0] - other.at[0], at[1] - other.at[1])).toBeGreaterThan(0.6);
		}
	});
	it("is made longer and shorter by its end", () => {
		const t = flat("ruler", { a: 30 * DEGREE });
		const end = grips("ruler", t).find(({ hold }) => hold === "long");
		if (!end) throw new Error("no end");
		const from = outOf(t, end.at);
		const pull = (by: number) => dragged(t, "long", from, outOf(t, [end.at[0] + by, 0]), true).long;
		expect(pull(6.2)).toBe(20);
		expect(pull(-50)).toBe(4);
		expect(pull(500)).toBe(80);
	});
	it("is laid with its corner, or its edge, on what is drawn", () => {
		const to = (kind: "arm" | "ruler" | "compass", marks: At[]) => ({ kind, marks, reach: 0.4 });
		const corner = dragged(flat("arm"), "move", [0, 0], [3.1, 2.2], false, to("arm", [[3.3, 2.1]]));
		expect([corner.x, corner.y]).toEqual([expect.closeTo(3.3, 9), expect.closeTo(2.1, 9)]);
		const edge = dragged(flat("ruler"), "move", [0, 0], [0, 2], false, to("ruler", [[6, 2.15]]));
		expect([edge.x, edge.y]).toEqual([0, expect.closeTo(2.15, 9)]);
		const needle = dragged(flat("compass"), "move", [0, 0], [5, 5], false, {
			...to("compass", [[5.2, 5.2]]),
		});
		expect([needle.x, needle.y]).toEqual([expect.closeTo(5.2, 9), expect.closeTo(5.2, 9)]);
		// It is opened to one, and turned to one.
		expect(
			dragged(flat("compass"), "open", [4, 0], [0.1, 6.1], true, to("compass", [[0, 6.21]])).r,
		).toBeCloseTo(6.21, 9);
		const mark: At = [Math.cos(0.5) * 8, Math.sin(0.5) * 8];
		const turned = (a: number, by: number) =>
			dragged(
				...([flat("ruler"), "turn", [5, 0]] as const),
				...([[Math.cos(a) * 5, Math.sin(a) * 5], by, to("ruler", [mark])] as const),
			);
		expect(into(turned(0.52, 0), mark)[1]).toBeCloseTo(0, 6);
		// Never by a leap; and by steps it is steps alone, whatever is drawn there.
		const close: At = [Math.cos(0.5) * 1.2, Math.sin(0.5) * 1.2];
		const near = dragged(flat("ruler"), "turn", [5, 0], [5, 1.5], 0, to("ruler", [close]));
		expect(near.a).toBeCloseTo((17 * Math.PI) / 180, 9);
		for (let a = 0; a < 1; a += 0.01)
			expect((turned(a, 15).a * 12) / Math.PI).toBeCloseTo(Math.round((a * 12) / Math.PI), 9);
		expect(keysOf("ruler", flat("ruler"))).toHaveLength(4);
	});
	it("has finer numbers and is as long as it was in studs", () => {
		expect([sizeBy(40, -1), sizeBy(40, 1), sizeBy(1, -1), sizeBy(10, 1)]).toEqual([
			25, 50, 0.5, 20,
		]);
		const t = remarked(flat("ruler", { x: 2, y: 4 }), 40, -1);
		expect([t.x, t.y, t.big, t.long]).toEqual([2, 4, 25 / 40, 22.5]);
	});
});

describe("the marks of a line", () => {
	const path = (corners: V3[], many = 20): V3[] =>
		corners.flatMap((a, i) => {
			const b = corners[i + 1];
			if (!b) return [a];
			return Array.from({ length: many }, (_, k): V3 => {
				const s = k / many;
				return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
			});
		});
	it("are its ends and its corners", () => {
		const l: V3[] = [
			[0, 0, 0],
			[5, 0, 0],
			[5, 3, 0],
		];
		expect(lineMarks(path(l))).toEqual([l[0], l[2], l[1]]);
		expect(lineMarks(path(l.slice(0, 2)))).toEqual([l[0], l[1]]);
	});
	it("are the middle of one that is round, and only the ends of handwriting", () => {
		const round = Array.from({ length: 73 }, (_, i): V3 => {
			const a = (i / 72) * Math.PI * 2;
			return [7 + Math.cos(a) * 3, 2 + Math.sin(a) * 3, 1];
		});
		const [middle, ...more] = lineMarks(round);
		expect(more).toHaveLength(0);
		expect(length(sub(middle, [7, 2, 1]))).toBeLessThan(0.02);
		const written = path(Array.from({ length: 24 }, (_, i): V3 => [i, i % 2, 0]));
		expect(lineMarks(written)).toHaveLength(2);
	});
});

const placesOf = (own: Sketching, i: number): V3[] => {
	const { points } = linesOf(own)[i];
	return Array.from(
		{ length: points.length / POINT },
		(_, k): V3 => [points[k * POINT], points[k * POINT + 1], points[k * POINT + 2]],
	);
};
function lying({ session }: Sketching) {
	const what = session.draft.seen()?.what;
	if (!what) throw new Error("none is out");
	const { sheet, pose } = what;
	const world = ([u, v]: At): V3 =>
		add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
	return { sheet, pose, world, page: (at: At) => session["pageOf"](world(at)) };
}

describe("on the sheet", () => {
	it("a line of the hand's own begins where the last one ended", async () => {
		const own = open(null, "note");
		own.session.draftWith("arm");
		const { pose, sheet, page } = lying(own);
		await draw(own, [page(outOf(pose, [1, 0])), page(outOf(pose, [9, 0]))]);
		const end = placesOf(own, 0).at(-1) as V3;
		// The tool is out of the way.
		own.session.draft.away("arm");
		own.session.draftWith("compass");
		const [x, y] = page(outOf(pose, [9, 0]));
		own.session["hover"]({ x: x + 6, y: y - 5, pen: true });
		expect(own.session.draft.seen()?.what.start).not.toBeNull();
		await draw(own, [
			[x + 6, y - 5],
			[x + 60, y - 80],
			[x + 90, y - 150],
		]);
		expect(length(sub(placesOf(own, 1)[0], end))).toBeLessThan(sheet.size * 0.12);
	});
	it("Undo brings a tool back among the lines, and a line after it, and Redo again", async () => {
		const own = open(null, "air");
		own.session.draftWith("ruler");
		const { pose, page } = lying(own);
		await draw(own, [page(outOf(pose, [2, 0])), page(outOf(pose, [9, 0]))]);
		expect(linesOf(own)).toHaveLength(1);
		await draw(own, [page(outOf(pose, [6, 0.75])), page(outOf(pose, [8, 3.75]))]);
		const moved = lying(own).pose;
		expect(moved.x).not.toBe(pose.x);
		own.session.step("undo");
		expect(lying(own).pose).toEqual(pose);
		expect(linesOf(own)).toHaveLength(1);
		own.session.step("redo");
		expect(lying(own).pose).toEqual(moved);
		own.session.step("undo");
		own.session.step("undo");
		expect(linesOf(own)).toHaveLength(0);
		// Asked not to, it leaves the tools alone.
		own.session.draftSet({ undoes: false });
		await draw(own, [page(outOf(pose, [6, 0.75])), page(outOf(pose, [8, 3.75]))]);
		const there = lying(own).pose;
		own.session.step("undo");
		expect(lying(own).pose).toEqual(there);
		own.session.draftSet({ undoes: true });
	});
	it("several are out at once, and the one that is touched is in hand", async () => {
		const own = open(null, "air");
		own.session.draftWith("arm");
		const arm = lying(own);
		own.session.draftWith("compass");
		expect(own.session.getState().draft?.out).toEqual(["arm", "compass"]);
		expect(own.session.draft.seen()?.beside.map(({ kind }) => kind)).toEqual(["arm"]);
		const at = grips("arm", arm.pose).find(({ hold }) => hold === "long");
		if (!at) throw new Error("no end");
		const from = arm.page(outOf(arm.pose, at.at));
		await draw(own, [from, [from[0] + 40, from[1]]]);
		expect(own.session.getState().draft?.kind).toBe("arm");
		own.session.draftWith("arm");
		expect(own.session.getState().draft?.out).toEqual(["compass"]);
		// All are put away at once, and are there again by the same button.
		own.session.draftWith("ruler");
		own.session.draftAll();
		expect(own.session.getState().draft).toBeNull();
		own.session.draftAll();
		expect(own.session.getState().draft?.out).toEqual(["compass", "ruler"]);
		// One at a time, where that is asked.
		own.session.draftSet({ single: true });
		own.session.draftWith("protractor");
		expect(own.session.getState().draft?.out).toEqual(["protractor"]);
		own.session.draftSet({ single: false });
		own.session.draftAway();
	});
	it("the right angle is the other one at a second press, and is away at the third", () => {
		const own = open(null, "air");
		own.session.draftWith("square");
		expect(own.session.draft.isSecond("square")).toBe(false);
		own.session.draftWith("square");
		expect(own.session.draft.isSecond("square")).toBe(true);
		own.session.draftWith("square");
		expect(own.session.getState().draft).toBeNull();
	});
	it("each is put where none lies yet", () => {
		const own = open(null, "air");
		for (const kind of ["arm", "ruler", "square", "protractor", "compass"] as const)
			own.session.draftWith(kind);
		const seen = own.session.draft.seen();
		if (!seen) throw new Error("none");
		const { what } = seen;
		const page = ([u, v]: At) => {
			const { o, x, y, size } = what.sheet;
			return own.session["pageOf"](add(add(o, x, u * size), y, v * size));
		};
		const tools = [what, ...seen.beside];
		expect(tools).toHaveLength(5);
		// And all of each is in the view, but of the first, which is as it always is.
		for (const { kind, pose } of tools.filter(({ kind }) => kind !== "arm"))
			for (const [x0, y0, x1, y1] of roomOf(kind, pose)) {
				const [a, b] = [page([x0, y0]), page([x1, y1])];
				expect(Math.min(a[0], b[0]), kind).toBeGreaterThan(0);
				expect(Math.max(a[0], b[0]), kind).toBeLessThan(1000);
				expect(Math.min(a[1], b[1]), kind).toBeGreaterThan(0);
				expect(Math.max(a[1], b[1]), kind).toBeLessThan(800);
			}
		// In so narrow a view the last has no room of its own; the others have.
		const four = tools.filter(({ kind }) => kind !== "compass");
		for (const [i, one] of four.entries())
			for (const other of four.slice(i + 1))
				for (const a of roomOf(one.kind, one.pose))
					for (const b of roomOf(other.kind, other.pose))
						expect(
							a[0] >= b[2] - 1e-9 ||
								b[0] >= a[2] - 1e-9 ||
								a[1] >= b[3] - 1e-9 ||
								b[1] >= a[3] - 1e-9,
						).toBe(true);
		own.session.draftAway();
	});
	it("what was kept of how they behave is read, and what is no such thing is as at first", () => {
		expect(waysRead(null).turn).toBe(15);
		// Kept before there were other angles, and before Overlay: Facing was nobody's choice then.
		expect(waysRead('{"turn":false}').turn).toBe(0);
		expect(waysRead('{"turn":true,"lies":"facing"}')).toMatchObject({ turn: 15, lies: "overlay" });
		expect(waysRead('{"lies":"facing","since":2}').lies).toBe("facing");
		expect(waysRead('{"lies":"level"}').lies).toBe("level");
		expect(waysRead('{"turn":false,"glass":"full","move":"yes"}')).toMatchObject({
			...{ turn: 0, glass: "full", move: false },
		});
		expect(waysRead("not json").glass).toBe("soft");
	});
});
