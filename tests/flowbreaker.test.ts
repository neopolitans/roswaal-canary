/**
 * Waves as they are made now (src/core/flow/sea/): one smooth surface that is
 * the same however finely it is cut, in as few pieces as show it, and those
 * from before left as they are until somebody asks.
 */

import { describe, expect, it } from "vitest";
import { OWN_WATER } from "../src/core/flow/brushes/waves.js";
import { countPieces, SHAPE_MOST, withinMost } from "../src/core/flow/most.js";
import { PieceWriter } from "../src/core/flow/pieces.js";
import {
	DETAIL,
	type FlowShape,
	hasDetail,
	isMadeOld,
	madeNew,
	readRecipe,
	type WaveShape,
} from "../src/core/flow/recipe.js";
import { packRecipe } from "../src/core/flow/recipePack.js";
import { breakerNet, CURLS_OVER, SPILLS } from "../src/core/flow/sea/breaker.js";
import { shapePieces, writeShape } from "../src/core/flow/shape.js";
import { usualWater } from "../src/core/flow/waterBrush.js";
import { waveNet } from "../src/core/flow/waves.js";
import { canUpdate } from "../src/extensions/placeEditor/app/shapes/picking.js";
import { cross, dot, length, someBreaker, someWave, sub, tidy, type V } from "./flowshapes.js";

const brush = (id: string) => {
	const one = OWN_WATER.brushes.find((some) => some.id === id);
	if (!one) throw new Error(id);
	return one;
};
const usual = (style: Partial<WaveShape["s"]> = {}, id = "wave"): WaveShape => {
	const f = usualWater(brush(id)) as WaveShape;
	return tidy({ ...f, s: { ...f.s, ...style } });
};
const KINDS = [
	["that rolls", 0],
	["that spills", SPILLS],
	["that curls over", CURLS_OVER],
] as const;
const FOAM = "#ff0000";
const isFoam = ({ c }: { c: readonly number[] }) => c[0] > 0.9 && c[1] < 0.01;
/** The smallest and the largest of a wave along each axis, by the corners of its net. */
const box = (f: WaveShape) => {
	const { points } = f.made === 2 ? breakerNet(f) : waveNet(f);
	return [0, 1, 2].map((k) => {
		const all = [...points].filter((_, i) => i % 3 === k);
		return [Math.min(...all), Math.max(...all)];
	});
};

describe.each(KINDS)("a wave %s", (_, curl) => {
	it("has more pieces the more detail, and is the same wave", () => {
		const details = [0, 0.2, 0.4, 0.6, 0.8, 1];
		const made = details.map((detail) => usual({ curl, detail, foam: FOAM }));
		const counts = made.map(countPieces);
		counts.slice(1).forEach((n, i) => {
			expect(n).toBeGreaterThan(counts[i]);
		});
		expect(counts[5]).toBeGreaterThan(counts[0] * 4);
		const high = made[0].s.high;
		const [few, many] = [made[1], made[5]].map(shapePieces);
		const [a, b] = [box(made[1]), box(made[5])];
		for (let k = 0; k < 3; k++)
			for (const end of [0, 1])
				expect(Math.abs(a[k][end] - b[k][end]), `${k} ${end}`).toBeLessThan(high * 0.05);
		// Its foam stays where it is: as much of it, about the same middle.
		const foam = (list: typeof few) => {
			const all = list.filter(isFoam).map((q) => ({
				// Of a wedge, the middle of its face.
				p: q.g === 1 ? q.p.map((v, k) => v + (q.z[k] * q.s[2] - q.y[k] * q.s[1]) / 6) : q.p,
				area: q.g === 1 ? (q.s[1] * q.s[2]) / 2 : q.g === 0 ? q.s[0] * q.s[1] : 0,
			}));
			const sum = all.reduce((n, { area }) => n + area, 0);
			const middle = [0, 1, 2].map((k) => all.reduce((n, q) => n + q.p[k] * q.area, 0) / sum);
			return { sum, middle };
		};
		if (curl === 0) return;
		const [c, d] = [foam(few), foam(many)];
		expect(c.sum / d.sum).toBeGreaterThan(0.75);
		expect(c.sum / d.sum).toBeLessThan(1.3);
		expect(length(sub(c.middle as V, d.middle as V))).toBeLessThan(high * 0.2);
	});

	it("has every corner of its net on one surface, whatever its detail", () => {
		const [few, many] = [0.1, 1].map((detail) => breakerNet(usual({ curl, detail })));
		const { high } = usual().s;
		// Each corner of the few is next to the net of the many.
		for (let i = 0; i < few.stations * few.across; i++) {
			const p = few.points.slice(i * 3, i * 3 + 3);
			let near = Number.POSITIVE_INFINITY;
			for (let j = 0; j < many.points.length; j += 3)
				near = Math.min(
					near,
					Math.hypot(p[0] - many.points[j], p[1] - many.points[j + 1], p[2] - many.points[j + 2]),
				);
			expect(near).toBeLessThan(high / 4);
		}
	});

	it("is thick inwards, on whichever side it breaks", () => {
		for (const breaks of ["left", "right"] as const) {
			const f = usual({ curl, breaks, claws: 0, drops: 0, thick: 0.1, foamAt: 1 });
			const out = new PieceWriter();
			writeShape(f, out);
			const { points, across } = breakerNet(f);
			const at = (i: number, j: number): V => [
				...points.slice((i * across + j) * 3, (i * across + j) * 3 + 3),
			];
			let looked = 0;
			let sum = 0;
			out.list().forEach((q, n) => {
				const cell = out.cells[n];
				const [i, j] = [Math.floor(cell / (across - 1)), cell % (across - 1)];
				// Up its back, where what is within it is on the one side.
				if (cell < 0 || j > 2 || q.s[1] * q.s[2] < 1) return;
				const [a, b, c] = [at(i, j), at(i + 1, j), at(i, j + 1)];
				let up = cross(sub(b, a), sub(c, a));
				if (length(up) < 0.1) return;
				const within = sub(at(i, across - 1), a);
				if (dot(up, within) > 0) up = sub([0, 0, 0], up);
				const by = dot(sub(q.p, a), up) / length(up);
				looked++;
				expect(by).toBeLessThan(1);
				sum += by;
			});
			expect(looked).toBeGreaterThan(10);
			expect(sum / looked).toBeLessThan(0);
		}
	});
});

describe("a wave of a brush", () => {
	it("starts at about 800 pieces, fewer than it took before for more", () => {
		for (const id of ["wave", "great-wave", "surf"]) {
			const n = countPieces(usual({}, id));
			expect(n, id).toBeGreaterThan(400);
			expect(n, id).toBeLessThan(1150);
		}
		expect(countPieces(usual())).toBeGreaterThan(650);
		expect(countPieces(usual())).toBeLessThan(900);
		expect(countPieces(usual({ detail: 0.75 }))).toBeGreaterThan(1300);
	});
	it("is mostly pieces that stand alone for their part of it, and not in pairs", () => {
		const f = usual({ claws: 0, drops: 0 });
		const { stations, across } = breakerNet(f);
		// Two triangles to a cell: with a wedge each that is two.
		expect(countPieces(f) / ((stations - 1) * (across - 1))).toBeLessThan(2.9);
	});
	it("is smooth: between two pieces side by side it turns no more than it says", () => {
		const f = usual({ claws: 0, drops: 0, detail: 0.7 });
		const { points, stations, across } = breakerNet(f);
		const at = (i: number, j: number): V => [
			...points.slice((i * across + j) * 3, (i * across + j) * 3 + 3),
		];
		let sharp = 0;
		let all = 0;
		for (let i = 0; i < stations; i++)
			for (let j = 1; j + 1 < across; j++) {
				const [a, b] = [sub(at(i, j), at(i, j - 1)), sub(at(i, j + 1), at(i, j))];
				if (length(a) < 0.05 || length(b) < 0.05) continue;
				all++;
				sharp += Number(dot(a, b) / length(a) / length(b) < Math.cos((40 * Math.PI) / 180));
			}
		// But for the edge of its lip, which is one.
		expect(sharp / all).toBeLessThan(1.5 / across);
	});
	it("is closed where it is cut off, and has fingers of foam only where it goes over", () => {
		const bare = { claws: 0, drops: 0 };
		const open = countPieces(usual({ ...bare, ends: 0 }));
		expect(open).toBeGreaterThan(100);
		expect(countPieces(usual({ curl: 0, drops: 0, claws: 20 }))).toBe(
			countPieces(usual({ curl: 0, ...bare })),
		);
		expect(countPieces(usual({ drops: 0, claws: 20 }))).toBeGreaterThan(
			countPieces(usual(bare)) + 60,
		);
	});
});

describe("waves from before", () => {
	const was = someWave(4);
	it("stay as they are until they are updated", () => {
		expect(was.made).toBeUndefined();
		expect(hasDetail(was)).toBe(false);
		expect(isMadeOld(was)).toBe(true);
		expect(canUpdate(was)).toBe(true);
		const now = madeNew(was);
		expect(now.made).toBe(2);
		expect(hasDetail(now)).toBe(true);
		expect(canUpdate(now)).toBe(false);
		expect({ ...now, made: undefined }).toEqual({ ...was, made: undefined });
		// Of about the size it was, and on the same side.
		const [a, b] = [box(was), box(now)];
		expect(b[1][1] / a[1][1]).toBeGreaterThan(0.7);
		expect(b[1][1] / a[1][1]).toBeLessThan(1.3);
	});
	it("nor is the detail said where it is what a recipe without it has", () => {
		const f = readRecipe({ ...someBreaker(2), s: { detail: DETAIL } }).shape as WaveShape;
		expect("detail" in f.s).toBe(false);
		const other = tidy({ ...f, s: { ...f.s, detail: 0.7 } });
		expect(other.s.detail).toBe(0.7);
		expect(readRecipe(packRecipe({ v: 1, ...other })).shape).toEqual(other);
	});
});

it("too many pieces for one shape are first the same wave with less detail", () => {
	const f = usual({ detail: 1, claws: 40 }, "great-wave");
	const less = withinMost(f as FlowShape) as WaveShape;
	expect(countPieces(f)).toBeGreaterThan(SHAPE_MOST);
	expect(countPieces(less)).toBeLessThanOrEqual(SHAPE_MOST);
	expect(less.s).toEqual({ ...f.s, detail: less.s.detail });
	expect(less.s.detail).toBeGreaterThan(0.5);
});
