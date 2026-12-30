/** How a drafting tool lies, and where what is drawn then goes: one rule each, whatever is there (May, 30 Dec 2026: "I'd like it to be deterministic"). */

import { describe, expect, it } from "vitest";
import {
	type At,
	dragged,
	edges,
	grips,
	outOf,
	POSES,
	rimOf,
	squareSides,
} from "../src/core/sketches/drafting.js";
import { facesOf, LIES, outOfThree, turnedAbout } from "../src/core/sketches/laid.js";
import { POINT } from "../src/core/sketches/line.js";
import {
	add,
	dot,
	length,
	sub,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { drafting } from "../src/extensions/placeEditor/app/sketches/draftNow.js";
import { draw, linesOf, open, type Sketching, see } from "./sketching.js";

const back: V3 = [0.3, 0.5, 0.81];
const up: V3 = [-0.17, 0.86, -0.47];

describe("a tool that is laid", () => {
	it("lies the same from the same view, whatever is there, but against a surface", () => {
		for (const lies of ["facing", "level", "upright"] as const)
			expect(facesOf(lies, back, up, [1, 0, 0])).toEqual(facesOf(lies, back, up, null));
		expect(facesOf("facing", back, up, null)).toEqual({ n: back, up });
		expect(facesOf("level", back, up, null).n).toEqual([0, 1, 0]);
		expect(facesOf("upright", back, up, null).n[1]).toBeCloseTo(0, 9);
		expect(facesOf("surface", back, up, [0, 0, 2]).n).toEqual([0, 0, 1]);
		// Before the sky there is no surface: it faces one.
		expect(facesOf("surface", back, up, null)).toEqual({ n: back, up });
	});
	it("is square to one laid from nearly the same side, level or upright", () => {
		const other: V3 = [0.33, 0.5, 0.8];
		for (const lies of ["level", "upright"] as const) {
			const [a, b] = [facesOf(lies, back, up, null), facesOf(lies, other, up, null)];
			for (const [u, v] of [
				[a.n, b.n],
				[a.up, b.up],
			])
				expect(dot(u as V3, v as V3)).toBeCloseTo(1, 9);
			// Up lies in its sheet.
			expect(dot(a.n as V3, a.up as V3)).toBeCloseTo(0, 9);
		}
		// Straight down there is no way ahead but the view's own up.
		expect(facesOf("level", [0, 1, 0], [0, 0, -1], null).up[2]).toBeCloseTo(-1, 9);
	});
	it("finds the way out of what three places lie on, to the side one is on", () => {
		const n = outOfThree([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
		expect(n?.[1]).toBeCloseTo(1, 9);
		expect(outOfThree([0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0])).toBeNull();
		const quarter = turnedAbout([1, 0, 0], [0, 1, 0], Math.PI / 2);
		expect(quarter[2]).toBeCloseTo(-1, 9);
	});
});

describe("its size", () => {
	it("is pulled by a grip, and all its edges go with it", () => {
		for (const kind of ["square", "protractor"] as const) {
			const t = { ...POSES[kind], x: 0, y: 0 };
			const grip = grips(kind, t).find(({ hold }) => hold === "big");
			if (!grip) throw new Error("no grip");
			const from = outOf(t, grip.at);
			const now = dragged(t, "big", from, [from[0] * 2, from[1] * 2], true, {
				...{ kind, marks: [], reach: 0.3 },
			});
			expect(now.big).toBeCloseTo(2, 1);
			const side = kind === "square" ? squareSides(now)[0] : rimOf(now).r;
			expect(side * 2).toBeCloseTo(Math.round(side * 2), 9);
			const [first] = edges(kind, now);
			expect("round" in first ? first.round : first.hi).toBeCloseTo(side, 9);
		}
	});
});

function lying({ session }: Sketching) {
	const what = session.draft.seen()?.what;
	if (!what) throw new Error("none is out");
	const { sheet, pose, kind } = what;
	const world = ([u, v]: At): V3 =>
		add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
	return { sheet, pose, kind, world, page: (at: At) => session["pageOf"](world(at)) };
}
const placesOf = (own: Sketching, i: number): V3[] => {
	const { points } = linesOf(own)[i];
	return Array.from(
		{ length: points.length / POINT },
		(_, k): V3 => [points[k * POINT], points[k * POINT + 1], points[k * POINT + 2]],
	);
};
/** The floor at 0 and the wall at z = -10 that the tests look at. */
const met = (x: number, y: number): V3 | null => {
	const d = see.ray(x, y);
	const floor = d[1] < 0 ? -see.eye[1] / d[1] : Number.POSITIVE_INFINITY;
	const wall = d[2] < 0 ? (-10 - see.eye[2]) / d[2] : Number.POSITIVE_INFINITY;
	const t = Math.min(floor, wall);
	return Number.isFinite(t) ? (see.eye.map((v, i) => v + d[i] * t) as unknown as V3) : null;
};
const here = (on: "air" | "note" | "surface" = "air") =>
	open(null, on, undefined, undefined, { met });

describe("in Sketch", () => {
	it("each way to lie is kept as it is turned, about where the tool is", () => {
		const own = here();
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		const { place } = own.session.draft;
		for (const lies of LIES) {
			own.session.draftLies(lies);
			expect(length(sub(own.session.draft.place as V3, place as V3)), lies).toBeLessThan(1e-6);
			expect(own.session.getState().draft?.ways.lies).toBe(lies);
		}
		own.session.draftLies("level");
		expect(Math.abs(lying(own).sheet.n[1])).toBeCloseTo(1, 9);
		own.session.step("undo");
		expect(Math.abs(lying(own).sheet.n[1])).toBeLessThan(0.99);
		own.session.draftLies("facing");
	});
	it("every line is on the sheet, wherever it begins", async () => {
		for (const on of ["air", "note"] as const) {
			const own = here(on);
			own.session.draftLies("facing");
			own.session.draftWith("arm");
			const { sheet } = lying(own);
			await draw(own, [
				[720, 120],
				[790, 160],
				[850, 130],
			]);
			for (const p of placesOf(own, 0))
				expect(Math.abs(dot(sub(p, sheet.o), sheet.n)), on).toBeLessThan(0.05);
		}
	});
	it("against a surface a line lands on it, seen along the tool", async () => {
		const own = here();
		own.session.draftLies("surface");
		own.session.draftWith("ruler");
		const { pose, page } = lying(own);
		const [a, b] = [page(outOf(pose, [1, 0])), page(outOf(pose, [9, 0]))];
		await draw(own, [a, b]);
		const all = placesOf(own, 0);
		expect(all.length).toBeGreaterThan(1);
		for (const p of all) {
			// On the floor or on the wall, and nowhere between the eye and them.
			expect(Math.min(Math.abs(p[1]), Math.abs(p[2] + 10))).toBeLessThan(0.25);
			const [x, y] = own.session["pageOf"](p);
			const off = Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0]));
			expect(off / Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThan(3);
		}
		own.session.draftLies("facing");
	});
	it("a tool is put on the end of a line that is not on its sheet: the sheet goes there", async () => {
		const own = here();
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		const first = lying(own);
		await draw(own, [first.page(outOf(first.pose, [1, 0])), first.page(outOf(first.pose, [8, 0]))]);
		const end = placesOf(own, 0).at(-1) as V3;
		// Another sheet, that the line is not on: nearer to the eye.
		own.session.draftAway();
		own.session.draftWith("compass");
		const step = own.session.draft.step();
		const { sheet } = step;
		if (!sheet) throw new Error("no sheet");
		own.session.draft.goTo({ ...step, sheet: { ...sheet, o: add(sheet.o, sheet.n, 6) } });
		const { page, pose } = lying(own);
		const from = page([pose.x, pose.y - 1.1]);
		const to = own.session["pageOf"](end);
		// The needle a little beside where the end is seen, by a hand that has it by its grip.
		const there = own.session.draft["under"](to[0] + 4, to[1] - 3, false);
		if (!there) throw new Error("not over the sheet");
		await draw(own, [from, page([there.at[0], there.at[1] - 1.1])]);
		expect(length(sub(own.session.draft.place as V3, end))).toBeLessThan(0.05);
		own.session.draftLies("facing");
	});
	it("is leant by its grip, by fifteens, and Undo puts it back", async () => {
		const own = here();
		own.session.draftWith("ruler");
		const { pose, page, sheet } = lying(own);
		const grip = grips("ruler", pose).find(({ hold }) => hold === "tilt");
		if (!grip) throw new Error("no grip");
		const from = page(outOf(pose, grip.at));
		await draw(own, [from, [from[0], from[1] + 74]]);
		const { sheet: now } = lying(own);
		expect((Math.acos(dot(now.n, sheet.n)) * 180) / Math.PI).toBeCloseTo(30, 5);
		expect(dot(now.x, sheet.x)).toBeCloseTo(1, 9);
		own.session.step("undo");
		expect(dot(lying(own).sheet.n, sheet.n)).toBeCloseTo(1, 9);
	});
	it("the Tool Plaza is told which are out, and can put them away", () => {
		const own = here();
		expect(drafting()?.out).toEqual([]);
		own.session.draftWith("compass");
		expect(drafting()?.out).toEqual(["compass"]);
		drafting()?.away();
		expect(own.session.getState().draft).toBeNull();
		own.session.end();
		expect(drafting()).toBeNull();
	});
});
