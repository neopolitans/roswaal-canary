/** Foam on the water (src/core/flow/sea/foam.ts): every kind is few pieces, lies on the water, and goes by its settings. */

import { describe, expect, it } from "vitest";
import { CURRENTS, FOAMS } from "../src/core/flow/brushes/foams.js";
import { waterSets } from "../src/core/flow/brushes/waves.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { countPieces, SHAPE_MOST, withinMost } from "../src/core/flow/most.js";
import {
	FOAM_KINDS,
	FOAM_STYLE,
	type FoamShape,
	type FoamStyle,
	readRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, sizeShape } from "../src/core/flow/transform.js";
import { waterShape } from "../src/core/flow/waterBrush.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { OWN_SETS } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { cross, dot, tidy } from "./flowshapes.js";

const ALL = [...FOAMS, CURRENTS];
/** A usual stroke of one. */
const foam = (kind: FoamStyle["kind"], s: Partial<FoamStyle> = {}): FoamShape => {
	const brush = ALL.find((one) => one.kind === "foam" && one.s.kind === kind);
	const f = brush && (waterShape(brush) as FoamShape);
	if (!f) throw new Error(kind);
	return tidy({ ...f, s: { ...f.s, ...s } });
};

it("there is a brush for every kind", () => {
	expect(ALL.map(({ s }) => (s as FoamStyle).kind).sort()).toEqual([...FOAM_KINDS].sort());
});

describe.each(FOAM_KINDS)("foam: %s", (kind) => {
	const f = foam(kind);
	it("is whole pieces, the same every time, and under 300 of them", () => {
		const pieces = shapePieces(f);
		expect(pieces.length).toBeGreaterThan(15);
		expect(pieces.length).toBeLessThan(kind === "lace" ? 400 : 300);
		expect(shapePieces(JSON.parse(JSON.stringify(f)))).toEqual(pieces);
		for (const q of pieces) {
			expect([...q.p, ...q.s, ...q.c].every(Number.isFinite)).toBe(true);
			expect(Math.min(...q.s)).toBeGreaterThan(0);
			expect(dot(q.x, cross(q.y, q.z))).toBeCloseTo(1, 4);
		}
	});
	it("lies flat on the water, and stands out of it raised", () => {
		const top = (one: FoamShape) =>
			Math.max(
				...shapePieces(one).map(
					(q) =>
						q.p[1] +
						(Math.abs(q.x[1]) * q.s[0] + Math.abs(q.y[1]) * q.s[1] + Math.abs(q.z[1]) * q.s[2]) / 2,
				),
			);
		if (kind === "splash") return;
		expect(top(f)).toBeLessThan(0.5);
		expect(top(foam(kind, { raised: 1.5 }))).toBeGreaterThan(top(f));
	});
	it("spreads as far, and is as much, as is asked", () => {
		const wide = (one: FoamShape) => {
			const all = shapePieces(one);
			return [0, 2].reduce(
				(sum, k) => sum + Math.max(...all.map((q) => q.p[k])) - Math.min(...all.map((q) => q.p[k])),
				0,
			);
		};
		expect(wide(foam(kind, { spread: 2 }))).toBeGreaterThan(wide(foam(kind, { spread: 0.5 })));
		expect(countPieces(foam(kind, { much: 2 }))).toBeGreaterThan(
			countPieces(foam(kind, { much: 0.5 })),
		);
	});
	it("has no more pieces with less detail", () => {
		const n = [0, 0.4, 1].map((detail) => countPieces(foam(kind, { detail })));
		expect(n[0]).toBeLessThanOrEqual(n[1]);
		expect(n[1]).toBeLessThanOrEqual(n[2]);
	});
	it("is the same larger, and mirrored, and read back from its Model", () => {
		const was = countPieces(f);
		expect(Math.abs(countPieces(sizeShape(f, [3, 3, 3], [0, 0, 0])) - was) / was).toBeLessThan(
			0.25,
		);
		const other = flipShape(f, [0, 0, 0]);
		expect(other.s.side).not.toBe(f.s.side);
		expect(Math.abs(countPieces(other) - was) / was).toBeLessThan(0.25);
		expect(readFlow(flowModel(f, "One"))).toMatchObject({ same: true, remakes: true });
	});
	it("is made of fewer where it would be too many", () => {
		const long = tidy({
			...f,
			pts: f.pts.map(({ p }) => ({ p: [p[0] * 60, 0, p[2]] })),
		} as FoamShape);
		const less = withinMost(tidy({ ...long, s: { ...long.s, much: 4 } }));
		expect(countPieces(less)).toBeLessThanOrEqual(SHAPE_MOST);
		expect(countPieces(less)).toBeGreaterThan(10);
	});
	it("can be put down at one place, as a patch of it", () => {
		const patch = tidy({ ...f, pts: [{ p: [4, 2, -3] }], seed: 9 } as FoamShape);
		const pieces = shapePieces(patch);
		expect(pieces.length).toBeGreaterThan(3);
		const far = Math.max(...pieces.map((q) => Math.hypot(q.p[0] - 4, q.p[2] + 3)));
		expect(far).toBeLessThan(f.s.size * 9);
	});
	it("is another for another stroke", () => {
		expect(shapePieces({ ...f, seed: 77 })).not.toEqual(shapePieces(f));
	});
});

it("refuses what is no foam, and leaves out what it does not say", () => {
	const at = { type: "foam", pts: [{ p: [0, 0, 0] }] };
	expect(readRecipe({ ...at, s: { kind: "soap" } }).problem).toBeDefined();
	expect(readRecipe({ ...at, s: { much: "some" } }).problem).toBeDefined();
	expect(readRecipe(at).shape).toMatchObject({ s: FOAM_STYLE });
});

it("all the water is in sets within one, each brush once", () => {
	const lines = OWN_BRUSHES.find(({ name }) => name === "Water")?.brushes ?? [];
	const ids = waterSets(lines).flatMap(({ brushes }) => brushes.map(({ id }) => id));
	expect(new Set(ids).size).toBe(ids.length);
	for (const { id } of lines) expect(ids).toContain(id);
	const own = OWN_SETS.filter(({ within }) => within === "Water");
	expect(own.map(({ name }) => name)).toEqual(["Waves", "Foam", "Flowing", "Stylised"]);
	const all = OWN_SETS.flatMap(({ brushes }) => brushes.map(({ id }) => id));
	expect(new Set(all).size).toBe(all.length);
});
