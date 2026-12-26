/** What a line can do beside being drawn: wind, wander, hang, lie several abreast, and have others laid along with it. */

import { describe, expect, it } from "vitest";
import { alsoOf, pathStrands, tipCopies } from "../src/core/flow/paths.js";
import {
	PATH_STYLE,
	type PathShape,
	type PathStyle,
	readRecipe,
	type Tips,
	type Vec,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, sizeShape, spinShape } from "../src/core/flow/transform.js";
import { length, sub, tidy, unit, type V } from "./flowshapes.js";

/** A straight line along X, 20 studs long, facing up. */
const line = (s: Partial<PathStyle>, more: Partial<PathShape> = {}): PathShape =>
	tidy({
		type: "path",
		pts: [0, 5, 10, 15, 20].map((x) => ({ p: [x, 0, 0] as Vec })),
		face: [0, 1, 0],
		s: { ...PATH_STYLE, shape: "round", piece: 0.5, w0: 0.4, w1: 0.4, w2: 0.4, tip: 0, ...s },
		...more,
	});
const joints = (f: PathShape): V[] => pathStrands(f).flatMap((s) => s.joints);
const post: Tips = {
	list: [
		{
			name: "Post",
			size: [0.4, 3, 0.4],
			parts: [{ p: [0, 0, 0], s: [0.4, 3, 0.4], c: "#808080" }],
		},
	],
	upright: true,
	gap: 6,
};

describe("one strand", () => {
	it("winds round its line, as far out and as often as it says", () => {
		const all = joints(line({ coil: 2, wind: 3 }));
		for (const [, y, z] of all) expect(Math.hypot(y, z)).toBeCloseTo(0.8, 1);
		// Six turns in twenty studs: up through the line twelve times.
		const crossed = all.filter(([, y], i) => i > 0 && y > 0 !== all[i - 1][1] > 0).length;
		expect(crossed).toBeGreaterThanOrEqual(11);
		expect(crossed).toBeLessThanOrEqual(13);
	});
	it("only to and fro where it is level", () => {
		const all = joints(line({ coil: 2, wind: 3, level: true }));
		for (const [, y] of all) expect(y).toBeCloseTo(0, 6);
		expect(Math.max(...all.map(([, , z]) => z))).toBeGreaterThan(0.7);
	});
	it("wanders to either side no further than it is let, and ends where it was drawn to", () => {
		const all = joints(line({ strays: { wander: 2 } }));
		const aside = all.map(([, , z]) => Math.abs(z));
		expect(Math.max(...aside)).toBeLessThanOrEqual(0.8 + 1e-6);
		expect(Math.max(...aside)).toBeGreaterThan(0.4);
		for (const end of [all[0], all[all.length - 1]]) expect(end[2]).toBeCloseTo(0, 6);
	});
});

describe("a line that hangs", () => {
	const deep = (f: PathShape, up: V = [0, 1, 0]) =>
		Math.min(...joints(f).map((p) => p[0] * up[0] + p[1] * up[1] + p[2] * up[2]));

	it("is as far down in the middle as it says, of how far apart its ends are", () => {
		const f = line({ sag: 0.2 });
		expect(deep(f)).toBeCloseTo(-4, 1);
		for (const p of [joints(f)[0], joints(f)[joints(f).length - 1]]) expect(p[1]).toBeCloseTo(0, 6);
	});
	it("hangs anew from each corner", () => {
		const f = line({ sag: 0.2 });
		f.pts[2].sharp = true;
		expect(deep(f)).toBeCloseTo(-2, 1);
		const middle = joints(f).reduce((a, b) => (Math.abs(b[0] - 10) < Math.abs(a[0] - 10) ? b : a));
		expect(middle[1]).toBeCloseTo(0, 1);
	});
	it("hangs down in the world, however its shape is turned", () => {
		const f = tidy(spinShape(line({ sag: 0.2 }), [1, 0, 0], 90, [0, 0, 0]));
		const low = shapePieces(f).map((q) => q.p[1]);
		expect(Math.min(...low)).toBeCloseTo(-4, 1);
	});
});

describe("strands abreast", () => {
	it("are as far apart all along, and all as long as the line", () => {
		const strands = pathStrands(line({ locks: 4, spread: 3, abreast: true }));
		expect(strands).toHaveLength(4);
		strands.forEach(({ joints: all, short: _ }: { joints: number[][]; short?: number }, k) => {
			for (const [, , z] of all) expect(Math.abs(z)).toBeCloseTo(Math.abs(-1.5 + k), 5);
			expect(all[all.length - 1][0]).toBeCloseTo(20, 5);
		});
	});
	it("stop short by chance where they are told to", () => {
		const strands = pathStrands(
			line({ locks: 8, spread: 3, abreast: true, strays: { ends: 0.5 } }),
		);
		const ends = strands.map((s) => s.joints[s.joints.length - 1][0]);
		expect(Math.min(...ends)).toBeLessThan(16);
		expect(Math.min(...ends)).toBeGreaterThanOrEqual(10 - 1e-6);
	});
});

describe("what is laid along with a line", () => {
	const rail = (up: number, more: Partial<PathStyle> = {}): PathStyle => ({
		...PATH_STYLE,
		shape: "rope",
		piece: 2,
		w0: 0.2,
		w1: 0.2,
		w2: 0.2,
		tip: 0,
		shift: [0, up],
		...more,
	});

	it("is made with it, its own pieces after the line's, each numbered apart", () => {
		const f = line({ tips: post, w0: 0.4, also: [rail(1), rail(2)] });
		const alone = shapePieces(line({ tips: post, w0: 0.4 }));
		const all = shapePieces(f);
		expect(all.slice(0, alone.length)).toEqual(alone);
		const rails = all.slice(alone.length);
		expect(new Set(rails.map((q) => q.p[1].toFixed(1)))).toEqual(new Set(["1.0", "2.0"]));
		expect(tipCopies(f)).toHaveLength(alone.length);
	});
	it("goes straight up from sloping ground where it is upright, as the posts it joins do", () => {
		const slope = (more: Partial<PathStyle>) =>
			line(
				{ tips: post, w0: 0.4, also: [rail(2, more)] },
				{ pts: [0, 5, 10].map((x) => ({ p: [x, x, 0] as Vec })), face: unit([-1, 1, 0]) as Vec },
			);
		const off = (f: PathShape) => joints(alsoOf(f)[0]).map((p) => length(sub(p, [p[0], p[0], 0])));
		for (const v of off(slope({ upright: true }))) expect(v).toBeCloseTo(2, 5);
		for (const v of off(slope({}))) expect(v).toBeGreaterThan(2.5);
	});
	it("lies on the ground as the line does, but is strung on it where it is held by its middle", () => {
		const s = { lie: "on", w1: 1, w0: 1, w2: 1 } as const;
		const bead: Tips = {
			list: [
				{
					name: "Bead",
					size: [2, 2, 2],
					parts: [{ g: 3, p: [0, 0, 0], s: [2, 2, 2], c: "#ffffff" }],
				},
			],
			at: "middle",
		};
		const f = line({
			...s,
			also: [
				{ ...PATH_STYLE, tip: 0, thick: 0.2 },
				{ ...PATH_STYLE, tip: 0, w0: 2, w1: 2, w2: 2, tips: bead },
			],
		});
		const [cloth, beads] = alsoOf(f);
		// The line is half its width over the ground: flat cloth goes down to it, and beads stay on the line.
		for (const p of joints(cloth)) expect(p[1]).toBeCloseTo(-0.4, 5);
		for (const { o } of tipCopies(beads)) expect(o[1]).toBeCloseTo(0, 5);
	});
	it("is sized, mirrored and kept with it", () => {
		const f = line({
			tips: post,
			w0: 0.4,
			coil: 0,
			also: [rail(1, { shift: [0.5, 1] }), { ...PATH_STYLE, coil: 2, wind: 3 }],
		});
		expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
		const big = tidy(sizeShape(f, [2, 2, 2], [0, 0, 0]));
		expect(big.s.also?.[0].shift).toEqual([1, 2]);
		expect(Math.abs(shapePieces(big).length - shapePieces(f).length)).toBeLessThan(3);
		const flat = tidy(flipShape(f, [10, 0, 0]));
		expect(flat.s.also?.[0].shift).toEqual([-0.5, 1]);
		expect(flat.s.also?.[1].wind).toBe(-3);
	});
	it("has nothing laid along with itself in turn, and no more than four", () => {
		const nested = { ...rail(1), also: [rail(2)] };
		expect(line({ also: [nested] }).s.also?.[0].also).toBeUndefined();
		const five = { ...line({}), s: { ...PATH_STYLE, also: Array(5).fill(rail(1)) } };
		expect(readRecipe(five).problem).toMatch(/1 to 4/);
	});
});

describe("steps", () => {
	/** Steps 1 long, with a tread on top and a block that reaches down. */
	const step: Tips = {
		list: [
			{
				name: "Step",
				size: [3, 0.6, 1],
				parts: [
					{ p: [0, 0.2, 0], s: [3, 0.2, 1], c: "#a0a0a0" },
					{ p: [0, -0.1, 0], s: [2.8, 0.4, 1], c: "#808080", down: true },
				],
			},
		],
		at: "middle",
		upright: true,
	};
	const stairs = (rise: number, pts: Vec[], more: Partial<PathStyle> = {}) =>
		line(
			{ w0: 3, w1: 3, w2: 3, tips: { ...step, ...(rise ? { rise } : {}) }, ...more },
			{ pts: pts.map((p) => ({ p })) },
		);
	const flat: Vec[] = [0, 5, 10].map((x) => [x, 0, 0]);
	const heights = (f: PathShape) => tipCopies(f).map(({ o }) => o[1]);

	it("each stand as far above the last, the first on the ground", () => {
		const up = heights(stairs(0.6, flat));
		expect(up[0]).toBeCloseTo(0, 1);
		for (let i = 1; i < up.length; i++) expect(up[i] - up[i - 1]).toBeCloseTo(0.6, 1);
	});
	it("lie flat without a rise", () => {
		for (const y of heights(stairs(0, flat))) expect(y).toBeCloseTo(0, 6);
	});
	it("have what reaches down closed to the ground, and no more pieces for it", () => {
		const pieces = shapePieces(stairs(0.6, flat));
		expect(pieces).toHaveLength(tipCopies(stairs(0.6, flat)).length * 2);
		for (const { p, s } of pieces.filter((_, i) => i % 2)) {
			expect(p[1] - s[1] / 2).toBeLessThan(-0.29);
			expect(p[1] - s[1] / 2).toBeGreaterThan(-0.35);
		}
	});
	it("climb from the lower end, whichever way the line was drawn", () => {
		const up = heights(
			stairs(0.6, [
				[0, 2, 0],
				[5, 1, 0],
				[10, 0, 0],
			]),
		);
		expect(up[0]).toBeGreaterThan(up[up.length - 1] + 5);
		// Half a step up the line itself, which is what it stands on.
		expect(up[up.length - 1]).toBeLessThan(0.15);
	});
	it("come out on a ledge, and before its wall", () => {
		const wall: Vec[] = [
			[0, 0, 0],
			[4, 0, 0],
			[8, 0, 0],
			[8.01, 1.5, 0],
			[8.02, 3, 0],
			[10, 3, 0],
		];
		const f = stairs(0.6, wall);
		for (const at of [2, 3, 4]) f.pts[at].sharp = true;
		const all = tipCopies(f);
		expect(Math.max(...all.map(({ o }) => o[1]))).toBeCloseTo(3, 1);
		expect(all[all.length - 1].o[1]).toBeCloseTo(3, 1);
		for (let i = 1; i < all.length; i++) expect(all[i].o[1] - all[i - 1].o[1]).toBeLessThan(0.9);
	});
	it("leave a slope as steep as they are as it is", () => {
		const slope: Vec[] = [
			[0, 0, 0],
			[5, 5, 0],
			[10, 10, 0],
		];
		const up = heights(stairs(0.6, slope));
		heights(stairs(0, slope)).forEach((y, i) => {
			expect(up[i]).toBeCloseTo(y, 1);
		});
	});
	it("take what is laid along with them up too, and are sized with it", () => {
		const f = stairs(0.6, flat, { also: [{ ...PATH_STYLE, shape: "rope", tip: 0 }] });
		const [beam] = alsoOf(f);
		const up = heights(f);
		expect(Math.max(...joints(beam).map((p) => p[1]))).toBeCloseTo(up[up.length - 1] + 0.3, 0);
		expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
		const big = tidy(sizeShape(f, [2, 2, 2], [0, 0, 0]));
		expect(big.s.tips?.rise).toBe(1.2);
		expect(tipCopies(big)).toHaveLength(up.length);
	});
	it("do not climb round a loop", () => {
		const f = stairs(0.6, [
			[0, 0, 0],
			[9, 0, 0],
			[9, 0, 9],
			[0, 0, 9],
		]);
		f.closed = true;
		for (const y of heights(f)) expect(y).toBeCloseTo(0, 6);
	});
});
