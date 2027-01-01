/** How a drafting tool lies, and where what is drawn then goes: one rule each, whatever is there (May, 30 Dec 2026: "I'd like it to be deterministic"). */

import { describe, expect, it } from "vitest";
import {
	type At,
	bigOf,
	DRAFT_KINDS,
	grips,
	outOf,
	POSES,
	pieceAt,
	runFrom,
	runSaid,
	runTo,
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
	it("says plain numbers, and every piece of it is where it is drawn", () => {
		for (const kind of DRAFT_KINDS) {
			const now = { ...POSES[kind], x: 3, y: 1, big: 2 };
			for (const { hold, at } of grips(kind, now))
				expect(pieceAt(kind, now, outOf(now, at), 0.5), `${kind} ${hold}`).toBe(hold);
		}
		expect(bigOf(1.3, 5, true) * 5).toBe(6);
	});
	it("tells a line's true length", () => {
		const t = { ...POSES.ruler, x: 0, y: 0, big: 2.5 };
		const run = runFrom("ruler", t, [2.5, 0], 0.4, true);
		if (!run) throw new Error("no line");
		expect(runSaid("ruler", runTo("ruler", run, [12.5, 0], true), 4)).toBe("40 studs · 0°");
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
	it("Overlay is right in front of the camera, as large, over the land as before the sky", () => {
		const lay = (own: Sketching) => {
			own.session.draftLies("overlay");
			own.session.draftWith("ruler");
			const { sheet, place } = { ...lying(own), place: own.session.draft.place as V3 };
			own.session.draftAway();
			return { sheet, far: length(sub(place, see.eye)) };
		};
		const land = lay(here());
		const sky = lay(open(null, "air", undefined, undefined, { met: () => null }));
		const near = lay(
			open(null, "air", undefined, undefined, {
				met: () => add(see.eye, see.ray(500, 400) as V3, 900),
			}),
		);
		for (const one of [sky, near]) {
			expect(one.far).toBeCloseTo(land.far, 6);
			expect(one.sheet.n).toEqual(land.sheet.n);
		}
		// Plain studs.
		expect([land, sky, near].map(({ sheet }) => sheet.size)).toEqual([1, 1, 1]);
	});
	it("Facing is as far off as what one looks at, as it was", () => {
		const own = open(null, "air", undefined, undefined, {
			met: () => add(see.eye, see.ray(500, 400) as V3, 900),
		});
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		expect(lying(own).sheet.size).toBeGreaterThan(5);
		own.session.draftAway();
	});
	it("each way to lie is kept as it is turned, about where the tool is", () => {
		const own = here();
		own.session.draftLies("facing");
		own.session.draftWith("ruler");
		const { place } = own.session.draft;
		// All but Overlay, which is where the camera is.
		for (const lies of LIES.filter((one) => one !== "overlay")) {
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
	it("Draw From says where a line lands, however the tool lies and whatever is drawn on", async () => {
		for (const on of ["air", "note", "surface"] as const)
			for (const turned of [0, 40])
				for (const from of ["overlay", "surface"] as const) {
					const own = here(on);
					own.session.draftSet({ from });
					own.session.draftLies("facing");
					own.session.draftWith("ruler");
					if (turned) own.session.draftTurn(1, turned);
					if (turned) own.session.draftTurned();
					const { pose, page } = lying(own);
					const [a, b] = [page(outOf(pose, [1, 0])), page(outOf(pose, [9, 0]))];
					await draw(own, [a, b]);
					const all = placesOf(own, 0);
					expect(all.length, `${on} ${turned} ${from}`).toBeGreaterThan(1);
					const deep = all.map((p) => -dot(sub(p, see.eye), see.back));
					for (const [i, p] of all.entries()) {
						if (from === "overlay") expect(Math.abs(deep[i] - 25)).toBeLessThan(0.05);
						else expect(Math.min(Math.abs(p[1]), Math.abs(p[2] + 10))).toBeLessThan(0.25);
						// As it is seen it is the ruler's edge.
						const [x, y] = own.session["pageOf"](p);
						const off = Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0]));
						expect(off / Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThan(3);
					}
					own.session.draftSet({ from: "tool" });
					own.session.draftLies("facing");
				}
	});
	it("a compass draws round as it is seen, and the tool stays where it is", async () => {
		const own = here("note");
		own.session.draftSet({ from: "overlay" });
		own.session.draftWith("compass");
		const { pose, page } = lying(own);
		const was = own.session.draft.place;
		const at = (deg: number) =>
			page(
				outOf(pose, [
					pose.r * Math.cos((deg * Math.PI) / 180),
					pose.r * Math.sin((deg * Math.PI) / 180),
				]),
			);
		await draw(own, [0, 20, 40, 60, 80, 100].map(at));
		const all = placesOf(own, 0);
		expect(all.length).toBeGreaterThan(8);
		for (const p of all) expect(Math.abs(-dot(sub(p, see.eye), see.back) - 25)).toBeLessThan(0.05);
		expect(own.session.draft.place).toEqual(was);
		own.session.draftSet({ from: "tool" });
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
		const sheet = step.sheets.compass;
		if (!sheet) throw new Error("no sheet");
		const nearer = { ...sheet, o: add(sheet.o, sheet.n, 6) };
		own.session.draft.goTo({ ...step, sheets: { ...step.sheets, compass: nearer } });
		const { page, pose } = lying(own);
		const from = page([pose.x, pose.y]);
		const to = own.session["pageOf"](end);
		// The needle a little beside where the end is seen, by a hand that has it by the middle of its handles.
		const there = own.session.draft["under"](to[0] + 4, to[1] - 3, false);
		if (!there) throw new Error("not over the sheet");
		await draw(own, [from, page(there.at)]);
		expect(length(sub(own.session.draft.place as V3, end))).toBeLessThan(0.05);
		own.session.draftLies("facing");
	});
	it("goes nearer and further off along the way one looks, as large in studs as it was", () => {
		const own = here();
		own.session.draftWith("ruler");
		const { pose, page, sheet } = lying(own);
		const was = own.session.draft.place as V3;
		const seen = page([pose.x, pose.y]);
		own.session.draftPush(5);
		const far = own.session.draft.place as V3;
		expect(length(sub(far, see.eye))).toBeGreaterThan(length(sub(was, see.eye)) * 1.2);
		// Seen at the same place.
		const at = lying(own).page([lying(own).pose.x, lying(own).pose.y]);
		expect(Math.hypot(at[0] - seen[0], at[1] - seen[1])).toBeLessThan(0.01);
		expect(lying(own).sheet.size).toBe(sheet.size);
		own.session.step("undo");
		expect(length(sub(own.session.draft.place as V3, was))).toBeLessThan(1e-6);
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
