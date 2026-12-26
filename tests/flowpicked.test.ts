/**
 * Rings, points of an outline and points of a line picked within a shape
 * (src/core/flow/picked.ts), moved, turned and scaled by handles in the world.
 */

import { describe, expect, it } from "vitest";
import { pathPointFrames } from "../src/core/flow/paths.js";
import {
	frameOf,
	movePicked,
	outlineSpots,
	ownOutline,
	ringLine,
	scalePicked,
	turnPicked,
} from "../src/core/flow/picked.js";
import {
	OUTLINE_KINDS,
	type PathShape,
	type RingsShape,
	type Vec,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { carry, surfaceOf } from "../src/core/flow/surface.js";
import { flipShape, moveShape, spinShape, tidyShape } from "../src/core/flow/transform.js";
import { add, dot, length, posed, somePath, someRings, sub, tidy, type V } from "./flowshapes.js";

const near = (a: V, b: V, by = 1e-6) => expect(length(sub(a, b))).toBeLessThan(by);
const ring = (y: number, rx: number, rz = rx) => ({ y, rx, rz, x: 0, z: 0 });
/** Out in the world and turned, as most shapes are. */
const placed = <F extends RingsShape | PathShape>(f: F): F =>
	moveShape(spinShape(f, [0.2, 1, 0.4], 50, [0, 0, 0]), [20, 4, -7]);

const skirt: RingsShape = placed<RingsShape>(
	tidy({
		type: "rings",
		rings: [ring(12, 2, 1.5), ring(8, 3), ring(4, 4, 3), ring(0, 6)],
		s: { ...someRings(0).s, turn: 40, fold: 0, rows: 12, sides: 10, curves: undefined },
	} satisfies RingsShape),
);
const line = placed(somePath(4, { locks: 1, twist: 60, wavy: false }));
const asRings = (f: unknown) => f as RingsShape;
const asPath = (f: unknown) => f as PathShape;

describe("handles", () => {
	it("stand at what is picked, turned as it is", () => {
		const one = frameOf(skirt, { of: "rings", at: [2] });
		near(one?.o as V, add(skirt.o as V, (skirt.r as Vec[])[1], 4));
		near(one?.r[1] as V, (skirt.r as Vec[])[1]);
		const two = frameOf(skirt, { of: "rings", at: [0, 2] });
		near(two?.o as V, add(skirt.o as V, (skirt.r as Vec[])[1], 8));
		two?.r.forEach((v, i) => near(v, (skirt.r as Vec[])[i]));
		const point = frameOf(line, { of: "points", at: [1] });
		const [across, out, along] = point?.r as Vec[];
		expect(Math.abs(dot(across, out)) + Math.abs(dot(out, along))).toBeLessThan(1e-6);
	});
	it("are none for nothing, or for what is not there", () => {
		expect(frameOf(skirt, { of: "rings", at: [] })).toBeNull();
		expect(frameOf(skirt, { of: "rings", at: [9] })).toBeNull();
		expect(frameOf(skirt, { of: "points", at: [0] })).toBeNull();
		expect(frameOf(line, { of: "rings", at: [0] })).toBeNull();
		expect(movePicked(line, { of: "rings", at: [0] }, [1, 2, 3])).toBe(line);
	});
	it("show a ring's line and its outline's points where they are drawn", () => {
		const f = posed(skirt, 3, 12);
		const surface = surfaceOf(f);
		for (const i of [0, 1, 2, 3]) {
			for (const p of [...ringLine(f, i, 24), ...outlineSpots(f, i)]) {
				const found = surface.find(p);
				// On its cloth, or between two rows of that.
				expect(found?.far ?? 9).toBeLessThan(0.9);
			}
		}
	});
});

describe("an outline given points of its own", () => {
	it("is the same shape", () => {
		for (const kind of OUTLINE_KINDS.filter((k) => k !== "own")) {
			const o = { kind, rot: 20 };
			const f = tidy({ ...skirt, rings: skirt.rings.map((one) => ({ ...one, o })) });
			const g = { ...f, rings: f.rings.map((one) => ({ ...one, o: ownOutline(one.o) })) };
			const [was, is] = [ringLine(f, 2, 60), ringLine(g, 2, 960)];
			// A front put between two points of a curve moves that a hair.
			const off = was.map((p) => Math.min(...is.map((q) => length(sub(p, q)))));
			expect([kind, Math.max(...off) < 0.12]).toEqual([kind, true]);
		}
	});
});

describe("rings picked", () => {
	it("move every way, in the world, and the rest stay", () => {
		const by = [1.5, 0.4, -0.7];
		const now = asRings(movePicked(skirt, { of: "rings", at: [1] }, by));
		const [was, is] = [skirt, now].map((f) => frameOf(f, { of: "rings", at: [1] })?.o as V);
		near(sub(is, was), by);
		expect([0, 2, 3].map((i) => now.rings[i])).toEqual([0, 2, 3].map((i) => skirt.rings[i]));
	});
	it("are held between the ones over and under them", () => {
		const up = (skirt.r as Vec[])[1];
		const now = asRings(
			movePicked(
				skirt,
				{ of: "rings", at: [1] },
				up.map((v) => v * 30),
			),
		);
		expect(now.rings[1].y).toBeLessThan(12);
		expect(now.rings[1].y).toBeGreaterThan(11.9);
		const two = asRings(
			movePicked(
				skirt,
				{ of: "rings", at: [1, 2] },
				up.map((v) => v * -30),
			),
		);
		expect(two.rings.map((one) => one.y)).toEqual([12, 0.1, 0.05, 0]);
	});
	it("tilt and turn as a rigid thing would", () => {
		const picked = { of: "rings", at: [2] } as const;
		const at = frameOf(skirt, picked);
		if (!at) throw new Error("no handles");
		for (const [axis, degrees] of [
			[at.r[0], 14],
			[at.r[2], -17],
			[at.r[1], 200],
			[add(at.r[0], at.r[1], 0.7), 15],
		] as const) {
			const now = asRings(turnPicked(skirt, picked, axis, degrees, at.o));
			const is = frameOf(now, picked);
			const as = spinShape({ ...skirt, o: at.o, r: at.r }, axis, degrees, at.o);
			near(is?.o as V, at.o);
			is?.r.forEach((v, i) => near(v, (as.r as Vec[])[i], 1e-5));
			// And its line goes with it.
			const back = turnPicked(now, picked, axis, -degrees, at.o);
			ringLine(asRings(back), 2, 12).forEach((p, i) => near(p, ringLine(skirt, 2, 12)[i], 1e-5));
		}
	});
	it("turned together go round what they are turned about", () => {
		const f = turnPicked(
			skirt,
			{ of: "rings", at: [2, 3] },
			(skirt.r as Vec[])[2],
			20,
			outMiddle(1),
		);
		const [a, b] = [frameOf(f, { of: "rings", at: [2] }), frameOf(f, { of: "rings", at: [3] })];
		expect(length(sub(a?.o as V, outMiddle(1)))).toBeCloseTo(4, 5);
		expect(length(sub(b?.o as V, outMiddle(1)))).toBeCloseTo(8, 5);
		expect(dot(b?.r[1] as V, (skirt.r as Vec[])[1])).toBeCloseTo(Math.cos((20 * Math.PI) / 180), 4);
	});
	it("scale each way on its own, and what is near follows with a reach", () => {
		const picked = { of: "rings", at: [1] } as const;
		const at = frameOf(skirt, picked);
		const wide = asRings(scalePicked(skirt, picked, [2, 1, 1], at?.o as V));
		expect(wide.rings[1]).toMatchObject({ rx: 6, rz: 3, y: 8 });
		const soft = asRings(scalePicked(skirt, picked, [2, 1, 2], at?.o as V, { reach: 6 }));
		const grown = soft.rings.map((one, i) => one.rx / skirt.rings[i].rx);
		expect(grown[1]).toBeCloseTo(2, 6);
		expect(grown[2]).toBeGreaterThan(1.1);
		expect(grown[2]).toBeLessThan(2);
		expect(grown[3]).toBe(1);
	});
	const outMiddle = (i: number) => frameOf(skirt, { of: "rings", at: [i] })?.o as Vec;
});

describe("points of an outline picked", () => {
	const star = tidy({
		...skirt,
		rings: skirt.rings.map((one, i) =>
			i === 2
				? {
						...one,
						turn: 25,
						tilt: [8, -5] as [number, number],
						o: { kind: "star" as const, points: 5, rot: 10 },
					}
				: one,
		),
	});
	const picked = { of: "outline", ring: 2, at: [0, 1] } as const;

	it("move in its plane, by what of the way is along that", () => {
		const at = frameOf(star, picked);
		if (!at) throw new Error("no handles");
		const by = add(add([0, 0, 0], at.r[0], 0.6), at.r[2], -0.3);
		const now = asRings(movePicked(star, picked, add(by, at.r[1], 5)));
		const [was, is] = [outlineSpots(star, 2), outlineSpots(now, 2)];
		is.forEach((p, i) => near(p, i < 2 ? add(was[i], by) : was[i], 1e-6));
		expect(now.rings[2].o?.kind).toBe("own");
	});
	it("turn and scale about their middle", () => {
		const at = frameOf(star, picked);
		if (!at) throw new Error("no handles");
		const was = outlineSpots(star, 2);
		const turned = outlineSpots(asRings(turnPicked(star, picked, at.r[1], 30, at.o)), 2);
		const as = spinShape({ ...star, o: was[0] }, at.r[1], 30, at.o);
		near(turned[0], as.o as V, 1e-6);
		const scaled = outlineSpots(asRings(scalePicked(star, picked, [2, 1, 2], at.o)), 2);
		near(
			sub(scaled[0], at.o),
			sub(was[0], at.o).map((v) => v * 2),
			1e-6,
		);
		near(scaled[4], was[4]);
	});
});

describe("points of a line picked", () => {
	const frames = (f: PathShape) => pathPointFrames(f);
	const picked = { of: "points", at: [1] } as const;
	const at = frameOf(line, picked);
	if (!at) throw new Error("no handles");

	it("move, and with a reach those near follow", () => {
		const now = asPath(movePicked(line, picked, [0, 2, 0], 6));
		near(frameOf(now, picked)?.o as V, add(at.o, [0, 2, 0]));
		const went = now.pts.map((q, i) => length(sub(q.p, line.pts[i].p)));
		expect(went[1]).toBeCloseTo(2, 6);
		expect(went[0]).toBeGreaterThan(0);
		expect(went[0]).toBeLessThan(2);
		expect(went[line.pts.length - 1]).toBe(0);
	});
	it("roll about the line and lean across it, that one alone", () => {
		const rolled = asPath(turnPicked(line, picked, at.r[2], 40, at.o));
		expect((rolled.pts[1].roll ?? 0) - (line.pts[1].roll ?? 0)).toBeCloseTo(40, 0);
		expect(rolled.pts[1].lean ?? 0).toBeCloseTo(line.pts[1].lean ?? 0, 0);
		const leant = asPath(turnPicked(line, picked, at.r[0], 15, at.o));
		expect(Math.abs((leant.pts[1].lean ?? 0) - (line.pts[1].lean ?? 0))).toBeCloseTo(15, 0);
		expect(leant.pts[1].roll ?? 0).toBeCloseTo(line.pts[1].roll ?? 0, 0);
		for (const f of [rolled, leant])
			expect(f.pts.filter((_, i) => i !== 1)).toEqual(line.pts.filter((_, i) => i !== 1));
		// The pieces there turned the way they were turned.
		const is = frameOf(rolled, picked);
		const as = spinShape({ ...line, o: at.o, r: at.r }, at.r[2], 40, at.o);
		is?.r.forEach((v, i) => near(v, (as.r as Vec[])[i], 0.02));
	});
	it("turned several at once take their facing with them, and leave the others theirs", () => {
		const last = line.pts.length - 1;
		const some = { of: "points", at: [last - 1, last] } as const;
		const about = frameOf(line, { of: "points", at: [last - 1] })?.o as V;
		const axis = [0.3, 1, 0.2];
		const now = asPath(turnPicked(line, some, axis, 60, about));
		const [was, is] = [frames(line), frames(now)];
		near(is[0].out, was[0].out, 0.03);
		const turned: PathShape = spinShape<PathShape>(
			{ ...line, o: [0, 0, 0], r: undefined },
			inLine(axis),
			60,
			[0, 0, 0],
		);
		const [x, y, z] = turned.r as Vec[];
		const out = was[last].out;
		const as = [0, 1, 2].map((q) => x[q] * out[0] + y[q] * out[1] + z[q] * out[2]);
		near(is[last].out, as, 0.15);
	});
	it("scale the width across and the thickness out, and go apart where asked", () => {
		const now = asPath(scalePicked(line, picked, [2, 3, 1], at.o));
		expect(now.pts[1].w).toBeCloseTo((line.pts[1].w ?? 1) * 2, 6);
		expect(now.pts[1].thick).toBeCloseTo((line.pts[1].thick ?? 1) * 3, 6);
		near(now.pts[1].p, line.pts[1].p);
		const two = { of: "points", at: [0, 1] } as const;
		const middle = frameOf(line, two)?.o as V;
		const apart = asPath(scalePicked(line, two, [2, 2, 2], middle, { places: true }));
		expect(length(sub(apart.pts[0].p, apart.pts[1].p))).toBeCloseTo(
			2 * length(sub(line.pts[0].p, line.pts[1].p)),
			6,
		);
	});
	const inLine = (v: V) => (line.r as Vec[]).map((axis) => dot(axis, v));
});

describe("what was turned and tilted", () => {
	it("reads the same again, and what stands on it goes with it", () => {
		for (const f of [posed(skirt, 5), posed(line, 6)]) {
			expect(tidyShape(f)).toEqual(f);
			const surface = surfaceOf(f);
			const things = shapePieces(f)
				.filter((_, i) => i % 9 === 0)
				.flatMap((q) => {
					const found = surface.find(q.p);
					return found ? [surface.at(found.address) ?? []].flat() : [];
				});
			expect(things.length).toBeGreaterThan(3);
			carry(f, f, things).forEach((put, i) => near(put.o, things[i].o, 1e-4));
		}
	});
	it("is mirrored by a flip", () => {
		const f = tidy({ ...skirt, o: undefined, r: undefined, rings: posed(skirt, 5).rings });
		const g = flipShape(f, [0, 0, 0]);
		for (const i of [0, 1, 2, 3]) {
			const [a, b] = [f, g].map((one) => frameOf(one, { of: "rings", at: [i] })?.r[1] as V);
			near(b, [-a[0], a[1], a[2]], 1e-6);
		}
	});
});
