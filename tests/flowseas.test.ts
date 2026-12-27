/** Water that stands up or runs (src/core/flow/sea/seas.ts), waves one behind another, and Detail of what had other numbers for it. */

import { describe, expect, it } from "vitest";
import { SEAS } from "../src/core/flow/brushes/seas.js";
import { OWN_WATER } from "../src/core/flow/brushes/waves.js";
import { countPieces, SHAPE_MOST, withinMost } from "../src/core/flow/most.js";
import {
	DETAIL,
	type FlowShape,
	readRecipe,
	SEA_KINDS,
	type SeaKind,
	type SeaShape,
	type SeaStyle,
	type WaveShape,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, sizeShape } from "../src/core/flow/transform.js";
import { usualWater } from "../src/core/flow/waterBrush.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { cross, dot, someFall, someSwell, someWake, tidy } from "./flowshapes.js";

const sea = (kind: SeaKind, s: Partial<SeaStyle> = {}): SeaShape => {
	const brush = SEAS.find(
		(one) => one.kind === "sea" && one.s.kind === (kind === "scales" ? "paper" : kind),
	);
	const f = brush && (usualWater(brush) as SeaShape);
	if (!f) throw new Error(kind);
	return tidy({ ...f, s: { ...f.s, kind, ...s } });
};
const wave = (id: string): WaveShape => {
	const brush = OWN_WATER.brushes.find((one) => one.id === id);
	if (!brush) throw new Error(id);
	return tidy(usualWater(brush) as WaveShape);
};
/** The smallest and the largest of the middles of its pieces along each axis. */
const box = (f: FlowShape) => {
	const all = shapePieces(f);
	return [0, 1, 2].map((k) => [
		Math.min(...all.map((q) => q.p[k])),
		Math.max(...all.map((q) => q.p[k])),
	]);
};

describe.each(SEA_KINDS)("water of the sea: %s", (kind) => {
	const f = sea(kind);
	it("is whole pieces, the same every time, and no more than a patch may be", () => {
		const pieces = shapePieces(f);
		expect(pieces.length).toBeGreaterThan(30);
		expect(pieces.length).toBeLessThan(1100);
		expect(shapePieces(JSON.parse(JSON.stringify(f)))).toEqual(pieces);
		for (const q of pieces) {
			expect([...q.p, ...q.s, ...q.c].every(Number.isFinite)).toBe(true);
			expect(Math.min(...q.s)).toBeGreaterThan(0);
			expect(dot(q.x, cross(q.y, q.z))).toBeCloseTo(1, 4);
		}
	});
	it("is as large with any detail, of more pieces the more there is", () => {
		const [few, usual, many] = [0, DETAIL, 1].map((detail) => sea(kind, { detail }));
		const n = [few, usual, many].map(countPieces);
		expect(n[0]).toBeLessThanOrEqual(n[1]);
		expect(n[1]).toBeLessThanOrEqual(n[2]);
		const [a, b] = [box(few), box(many)];
		for (let k = 0; k < 3; k++)
			for (const end of [0, 1])
				expect(Math.abs(a[k][end] - b[k][end])).toBeLessThan(
					f.s.size * (kind === "chop" ? 1.6 : 0.3),
				);
	});
	it("is the same larger, and mirrored, and read back from its Model", () => {
		const was = countPieces(f);
		expect(Math.abs(countPieces(sizeShape(f, [2, 2, 2], [0, 0, 0])) - was) / was).toBeLessThan(0.3);
		const other = flipShape(f, [0, 0, 0]);
		expect(other.s.side).not.toBe(f.s.side);
		expect(Math.abs(countPieces(other) - was) / was).toBeLessThan(0.3);
		expect(readFlow(flowModel(f, "One"))).toMatchObject({ same: true, remakes: true });
	});
	it("is made of fewer where it would be too many", () => {
		const long = f.pts.map(({ p }) => ({ p: [p[0] * 30, 0, p[2]] }));
		const less = withinMost(
			tidy({ ...f, pts: long, s: { ...f.s, much: 4, detail: 1 } } as SeaShape),
		);
		expect(countPieces(less)).toBeLessThanOrEqual(SHAPE_MOST);
		expect(countPieces(less)).toBeGreaterThan(10);
	});
});

describe("waves one behind another", () => {
	it("follow the first, so far apart, on the side it does not break to", () => {
		const f = wave("wave-sets");
		const { sets: _, apart = 0, ...s } = f.s;
		const alone = tidy({ ...f, s });
		expect(countPieces(f)).toBeGreaterThan(countPieces(alone) + 200);
		const [one, all] = [box(alone), box(f)];
		expect(all[2][1]).toBeCloseTo(one[2][1], 1);
		expect(one[2][0] - all[2][0]).toBeGreaterThan(apart * 2.5);
		// The first is as it is alone, piece for piece.
		expect(shapePieces(f).slice(0, countPieces(alone))).toEqual(shapePieces(alone));
	});
});

describe("Detail of what had its own numbers for that", () => {
	const all: [string, FlowShape][] = [
		["a fall", someFall(2)],
		["a wake", someWake()],
		["a swell", someSwell(4)],
	];
	it.each(all)(
		"leaves %s as it was where it says nothing, and cuts it otherwise where it does",
		(_, f) => {
			const of = (detail: number) =>
				readRecipe({ ...f, s: { ...("s" in f ? f.s : {}), detail } }).shape as FlowShape;
			expect(of(DETAIL)).toEqual(f);
			expect(countPieces(of(0.9))).toBeGreaterThan(countPieces(f));
			expect(countPieces(of(0))).toBeLessThan(countPieces(f));
			const [a, b] = [box(of(0.1)), box(of(1))];
			for (let k = 0; k < 3; k++)
				for (const end of [0, 1]) expect(Math.abs(a[k][end] - b[k][end])).toBeLessThan(3);
		},
	);
});
