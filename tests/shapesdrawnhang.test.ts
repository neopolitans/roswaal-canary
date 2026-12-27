/** Lines that hang, drawn hanging: they are as they were drawn, and a straight one hangs by its brush (`made` 2 of a path). */

import { describe, expect, it } from "vitest";
import { type Stroke, styleOf } from "../src/core/flow/brush.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { lineFrames } from "../src/core/flow/paths.js";
import {
	isMadeOld,
	madeAs,
	madeNew,
	type PathShape,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { packRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces } from "../src/core/flow/shape.js";
import {
	canUpdate,
	hangsBy,
	lineThrough,
	lowsOf,
} from "../src/extensions/placeEditor/app/shapes/picking.js";
import { tidy } from "./flowshapes.js";

const brush = (name: string) => {
	const found = OWN_BRUSHES.flatMap(({ brushes }) => brushes).find((one) => one.name === name);
	if (!found) throw new Error(`no ${name}`);
	return found;
};
const HANGING = OWN_BRUSHES.flatMap(({ brushes }) => brushes).filter(({ s }) => s.sag);

/** A stroke from one end to the other, `dip` of how far that is under the straight way, and `up` higher at its end. */
const stroke = (dip: number, up = 0, long = 20): Stroke => ({
	points: Array.from({ length: 41 }, (_, i) => {
		const t = i / 40;
		return {
			p: [t * long, 10 + up * t - 4 * t * (1 - t) * dip * Math.hypot(long, up), 0] as Vec,
			press: 0.5,
			tilt: 0,
			ms: i * 16,
		};
	}),
	reach: 30,
	face: [0, 0, 1],
	seed: 1,
});
function drawn(name: string, of: Stroke): PathShape {
	const f = styleOf(brush(name), of);
	if (!f) throw new Error("nothing drawn");
	return tidy(f) as PathShape;
}
/** How low the middle of its line is under the way between its ends. */
function low(f: PathShape): number {
	const [a, m, b] = lineFrames(f, [0, 0.5, 1]).map(({ o }) => o);
	return (a[1] + b[1]) / 2 - m[1];
}

describe("a line of a brush that hangs", () => {
	it("is where it was drawn, if that hangs as far as its brush would or further", () => {
		for (const { name, s } of HANGING)
			for (const up of [0, 6]) {
				const f = drawn(name, stroke((s.sag ?? 0) + 0.08, up));
				expect(f.made, name).toBe(2);
				const own = { ...f, s: { ...f.s, sag: undefined } } as PathShape;
				const places = [0, 0.2, 0.5, 0.7, 1];
				const [is, was] = [lineFrames(f, places), lineFrames(own, places)];
				is.forEach(({ o }, i) => {
					expect(Math.hypot(...o.map((v, q) => v - was[i].o[q])), name).toBeLessThan(0.02);
				});
			}
	});

	it("hangs by its brush where it was drawn straight, from tapped points too, as before", () => {
		for (const { name } of HANGING) {
			const f = drawn(name, stroke(0));
			const { made: _, ...before } = f;
			const [is, was] = [shapePieces(f), shapePieces(before as PathShape)];
			expect(is.length, name).toBe(was.length);
			is.forEach((one, i) => {
				expect(Math.hypot(...one.p.map((v, q) => v - was[i].p[q])), name).toBeLessThan(0.02);
			});
		}
	});

	it("gets only what is missing between the two, and never jumps", () => {
		for (const name of ["Bunting", "Lantern String", "Hanging Cable"]) {
			const by = brush(name).s.sag ?? 0;
			let was = low(drawn(name, stroke(0)));
			for (let dip = 0; dip <= 0.3; dip += 0.01) {
				const now = low(drawn(name, stroke(dip)));
				expect(now, `${name} ${dip}`).toBeGreaterThan(Math.max(by, dip) * 20 - 0.25);
				expect(now, `${name} ${dip}`).toBeLessThan(Math.max(by, dip) * 20 + 0.35);
				expect(Math.abs(now - was), `${name} ${dip}`).toBeLessThan(0.45);
				was = now;
			}
		}
	});

	it("goes by each stretch between what holds it, and over a hump it hangs as ever", () => {
		const f = drawn("Bunting", stroke(0));
		const at = (x: number, y: number, sharp = false) => ({
			p: [x, y, 0] as Vec,
			...(sharp ? { sharp } : {}),
		});
		const two = tidy({
			...f,
			pts: [at(0, 10), at(10, 6), at(20, 10, true), at(30, 10), at(40, 10)],
		}) as PathShape;
		const lows = lowsOf(two);
		expect(lows).toHaveLength(2);
		// The first was drawn lower than its brush hangs; the second is straight.
		expect(lows[0].p[1]).toBeCloseTo(6, 1);
		expect(lows[1].p[1]).toBeCloseTo(10 - 0.09 * 20, 1);
		const hump = tidy({ ...f, pts: [at(0, 10), at(10, 13), at(20, 10)] }) as PathShape;
		expect(hangsBy(hump, 16)).toBeCloseTo(0.09, 3);
	});

	it("has the lines laid with it as far under it as they were", () => {
		const under = (f: PathShape) => {
			const ys = (thick: boolean) =>
				shapePieces(f)
					.filter(({ s }) => Math.min(...s) > 0.2 === thick && Math.max(...s) < 1.6)
					.map(({ p }) => p[1]);
			return Math.min(...ys(true)) - Math.min(...ys(false));
		};
		const straight = under(drawn("Hanging Cable", stroke(0)));
		expect(straight).toBeGreaterThan(0.8);
		expect(Math.abs(under(drawn("Hanging Cable", stroke(0.25))) - straight)).toBeLessThan(0.3);
	});

	it("is seen in the editor where its pieces are", () => {
		for (const dip of [0, 0.05, 0.2]) {
			const f = drawn("Bunting", stroke(dip));
			const line = lineThrough(f);
			const lowest = Math.min(...line.map((p) => p[1]));
			const frames = lineFrames(
				f,
				Array.from({ length: 41 }, (_, i) => i / 40),
			);
			expect(Math.min(...frames.map(({ o }) => o[1]))).toBeCloseTo(lowest, 1);
		}
	});
});

describe("a line made before", () => {
	const { made: _, ...old } = drawn("Bunting", stroke(0.2));

	it("hangs as it did till it is updated, and says it can be only where that shows", () => {
		const was = old as PathShape;
		expect(low(was)).toBeGreaterThan(5);
		expect(isMadeOld(was)).toBe(true);
		expect(canUpdate(was)).toBe(true);
		const now = madeNew(was);
		expect(low(now)).toBeLessThan(4.3);
		expect(canUpdate(now)).toBe(false);
		const { made: __, ...straight } = drawn("Bunting", stroke(0));
		expect(canUpdate(straight as PathShape)).toBe(false);
	});

	it("keeps its way through a change of its style, and one that begins to hang is made as now", () => {
		const was = old as PathShape;
		expect(madeAs(was, { ...was, s: { ...was.s, sag: 0.3 } }).made).toBeUndefined();
		const cord = drawn("Wire", stroke(0.2));
		expect(cord.made).toBeUndefined();
		expect(madeAs(cord, { ...cord, s: { ...cord.s, sag: 0.1 } }).made).toBe(2);
	});

	it("says which way in its recipe, and one with nothing to say is no longer for it", () => {
		const f = drawn("Bunting", stroke(0.2));
		expect(readRecipe(packRecipe({ v: 1, ...f }) ?? "").shape).toEqual(f);
		expect(madeNew(drawn("Silk", stroke(0.2))).made).toBeUndefined();
	});
});
