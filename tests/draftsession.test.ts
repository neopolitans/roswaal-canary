/** Lines drawn along a drafting tool, as Sketch keeps them: see `sketches/draft.ts`. */

import { describe, expect, it } from "vitest";
import { type At, foot, outOf } from "../src/core/sketches/drafting.js";
import { POINT } from "../src/core/sketches/line.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import {
	add,
	dot,
	length,
	sub,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import type { DrawnOn } from "../src/extensions/placeEditor/app/sketches/session.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

const places = ({ points }: SketchLine): V3[] =>
	Array.from({ length: points.length / POINT }, (_, i) => [
		points[i * POINT],
		points[i * POINT + 1],
		points[i * POINT + 2],
	]);
/** The tool that is out: where a place of it is in the world, and on the page. */
function lying({ session }: Sketching) {
	const seen = session.draft.seen()?.what;
	if (!seen) throw new Error("none is out");
	const { sheet, pose } = seen;
	const world = ([u, v]: At): V3 =>
		add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
	const page = (at: At) => session["pageOf"](world(at));
	return { seen, sheet, pose, world, page };
}
/** From one place of the page to another, by a hand that shakes. */
const shaky = (a: readonly number[], b: readonly number[], by = 5): [number, number][] =>
	Array.from({ length: 40 }, (_, i) => {
		const k = i / 39;
		const off = i > 0 && i < 39 ? Math.sin(i * 1.9) * by : 0;
		return [a[0] + (b[0] - a[0]) * k + off, a[1] + (b[1] - a[1]) * k - off];
	});

describe.each<DrawnOn>(["air", "note"])("along a tool, drawing on %s", (on) => {
	it("a line is true, on its sheet, and as long as it says; elsewhere it is the hand's own", async () => {
		const own = open(null, on);
		own.session.draftWith("arm");
		const { pose, sheet, page, world } = lying(own);
		await draw(own, shaky(page(outOf(pose, [1, 0])), page(outOf(pose, [9, 0]))));
		const [line] = linesOf(own);
		const all = places(line);
		const [a, b] = [world(outOf(pose, [1, 0])), world(outOf(pose, [9, 0]))];
		expect(length(sub(all[0], a))).toBeLessThan(sheet.size * 0.05);
		expect(length(sub(all[all.length - 1], b))).toBeLessThan(sheet.size * 0.05);
		for (const p of all) {
			expect(Math.abs(dot(sub(p, sheet.o), sheet.n))).toBeLessThan(0.05);
			expect(Math.abs(dot(sub(p, a), sheet.y))).toBeLessThan(sheet.size * 0.02);
		}
		// Far from every edge: it shakes.
		await draw(own, shaky(page(outOf(pose, [3, 4])), page(outOf(pose, [9, 4]))));
		const loose = places(linesOf(own)[1]).map((p) => dot(sub(p, sheet.o), sheet.y));
		expect(Math.max(...loose) - Math.min(...loose)).toBeGreaterThan(sheet.size * 0.05);
	});
});

describe("the tool itself", () => {
	it("is moved and turned by its pieces, and that draws nothing", async () => {
		const own = open(null, "air");
		own.session.draftWith("ruler");
		const { pose, page } = lying(own);
		const [from, to] = [page(outOf(pose, [6, 0.75])), page(outOf(pose, [8, 3.75]))];
		await draw(own, [from, to]);
		expect(linesOf(own)).toHaveLength(0);
		const now = lying(own).pose;
		expect([now.x - pose.x, now.y - pose.y]).toEqual([2, 3]);
	});
	it("the compass draws a circle that ends where it began", async () => {
		const own = open(null, "air");
		own.session.draftWith("compass");
		const { pose, sheet, page, world } = lying(own);
		const first = Math.atan2(foot(pose)[1] - pose.y, foot(pose)[0] - pose.x);
		await draw(
			own,
			Array.from({ length: 90 }, (_, i): [number, number] => {
				const a = first + (i / 89) * Math.PI * 2.05;
				const r = pose.r * (1 + Math.sin(i) * 0.08);
				const [x, y] = page(
					i === 0 ? foot(pose) : [pose.x + Math.cos(a) * r, pose.y + Math.sin(a) * r],
				);
				return [x, y];
			}),
		);
		const all = places(linesOf(own)[0]);
		const middle = world([pose.x, pose.y]);
		for (const p of all)
			expect(Math.abs(length(sub(p, middle)) / sheet.size - pose.r)).toBeLessThan(0.03);
		expect(length(sub(all[0], all[all.length - 1]))).toBeLessThan(sheet.size * 0.1);
	});
	it("the compass's arm is set by number with no line drawn, and a line's Undo brings it back", async () => {
		const own = open(null, "air");
		own.session.draftWith("compass");
		own.session.draftArm({ at: 30 });
		own.session.draftArm({ open: 6 });
		own.session.draftTurned();
		expect(own.session.getState().draft?.arm).toEqual({ at: 30, open: 6 });
		expect(linesOf(own)).toHaveLength(0);
		const { pose, page } = lying(own);
		await draw(
			own,
			Array.from({ length: 30 }, (_, i): [number, number] => {
				const a = pose.a + (i / 29) * Math.PI * 0.5;
				const big = pose.r * pose.big;
				return page([pose.x + Math.cos(a) * big, pose.y + Math.sin(a) * big]);
			}),
		);
		expect(linesOf(own)).toHaveLength(1);
		const arm = () => own.session.getState().draft?.arm.at;
		expect(arm()).toBe(120);
		own.session.step("undo");
		expect([linesOf(own).length, arm()]).toEqual([0, 30]);
		own.session.step("redo");
		expect([linesOf(own).length, arm()]).toEqual([1, 120]);
		own.session.step("undo");
		own.session.step("undo");
		expect(arm()).not.toBe(30);
	});
	it("put away, nothing of it is left, and it was never in the sketch", async () => {
		const own = open(null, "note");
		own.session.draftWith("square");
		expect(own.session.getState().draft?.kind).toBe("square");
		own.session.draftAway();
		expect(own.session.getState().draft).toBeNull();
		expect(own.session.draft.seen()).toBeNull();
		expect(linesOf(own)).toHaveLength(0);
	});
});
