/** Copies of a part or a Model along a line: roof tiles, lanterns, planks and leaves. */

import { describe, expect, it } from "vitest";
import { drape, groundOf } from "../src/core/flow/drape.js";
import { mayFollow } from "../src/core/flow/hang.js";
import { alsoOf, tipCopies } from "../src/core/flow/paths.js";
import {
	HANG_STYLE,
	PATH_STYLE,
	type PathPoint,
	type PathShape,
	type PathStyle,
	readRecipe,
	type Tip,
	type Tips,
	type Vec,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { addressOf, surfaceAt } from "../src/core/flow/surface.js";
import { tipWidth } from "../src/core/flow/tips.js";
import { sizeShape, spinShape } from "../src/core/flow/transform.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { add, cross, dot, length, somePath, sub, tidy, type V, varied } from "./flowshapes.js";

const plank: Tip = {
	name: "Plank",
	size: [0.8, 3, 0.2],
	parts: [
		{ p: [0, -0.25, 0], s: [0.8, 2.5, 0.2], c: "#a07a4f" },
		{ p: [0, 1.25, 0], s: [0.4, 0.5, 0.2], c: "#806040" },
	],
};
const lantern: Tip = {
	name: "Lantern",
	size: [1, 2, 1],
	parts: [
		{ p: [0, 0.75, 0], s: [0.2, 0.5, 0.2], c: "#3a2c20" },
		{ g: 3, p: [0, -0.25, 0], s: [1, 1, 1], c: "#f0632e" },
	],
};
const rail: Tip = {
	name: "Rail",
	size: [0.3, 0.4, 4],
	parts: [{ p: [0, 0, 0], s: [0.3, 0.4, 4], c: "#8f6a42" }],
};
const line = (
	points: V[],
	tips: Tips,
	s: Partial<PathStyle> = {},
	more: object = {},
): PathShape => {
	const w = tipWidth(tips);
	return tidy({
		type: "path",
		pts: points.map((p) => ({ p })) as PathPoint[],
		face: [0, 1, 0],
		s: { ...PATH_STYLE, w0: w, w1: w, w2: w, tip: 0, ...s, tips },
		...more,
	});
};
const straight: V[] = [0, 5, 10, 15, 20].map((x) => [x, 0, 0]);
const hanging: V[] = Array.from({ length: 9 }, (_, i) => [
	i * 2.5,
	-3 * Math.sin((i / 8) * Math.PI),
	0,
]);
const at = (r: readonly V[], v: V): number[] =>
	[0, 1, 2].map((q) => r[0][q] * v[0] + r[1][q] * v[1] + r[2][q] * v[2]);

describe("copies along a line", () => {
	it("are whole, evenly apart, and as many as come nearest to filling it", () => {
		const f = line(straight, { list: [plank], turn: 90, gap: 0.25 });
		const copies = tipCopies(f);
		expect(copies).toHaveLength(20);
		copies.forEach(({ o, scale }, i) => {
			expect(o[0]).toBeCloseTo(0.5 + i, 6);
			// Its foot on the line.
			expect(o[1]).toBeCloseTo(1.5, 6);
			for (const v of scale) expect(v).toBeCloseTo(1, 6);
		});
	});
	it("are each what the tip is, moved and turned as one", () => {
		for (let seed = 0; seed < 30; seed++) {
			const some = somePath(seed);
			const f = tidy({
				...some,
				seed,
				s: {
					...some.s,
					locks: 1 + (seed % 3),
					tips: { list: [plank, lantern], order: seed % 2 ? "chance" : "turn", turn: seed * 13 },
					strays: { size: 0.2, turn: 30, place: 0.4 },
				},
			} as PathShape);
			const copies = tipCopies(f);
			const pieces = shapePieces(f);
			expect(pieces).toHaveLength(copies.length * 2);
			copies.forEach(({ tip, o, r, scale }, i) => {
				const [x, y, z] = r;
				expect(length(sub(cross(x, y), z))).toBeLessThan(1e-6);
				[plank, lantern][tip].parts.forEach((part, k) => {
					const q = pieces[i * 2 + k];
					const p = add(
						o,
						at(
							r,
							part.p.map((v, a) => v * scale[a]),
						),
					);
					expect(length(sub(q.p, p))).toBeLessThan(1e-4);
					expect(q.s[0]).toBeCloseTo(Math.max(0.05, part.s[0] * scale[0]), 4);
				});
			});
		}
	});
	it("hang by their heads and keep upright, however the line slopes and the shape is turned", () => {
		const tips: Tips = { list: [lantern], gap: 1, at: "head", upright: true };
		const flat = line(hanging, tips);
		const turned = spinShape(flat, [0, 0, 1], 40, [0, 0, 0]);
		for (const f of [flat, turned]) {
			const up = f.r ? f.r.map((axis) => axis[1]) : [0, 1, 0];
			const line = shapePieces(
				tidy({ ...f, s: { ...PATH_STYLE, shape: "round", piece: 0.2, w0: 0.1, w1: 0.1, w2: 0.1 } }),
			);
			for (const { o, r } of tipCopies(f)) {
				expect(dot(r[1], up)).toBeCloseTo(1, 5);
				const head = add(o, r[1], 1);
				const placed = f.r ? at(f.r, head) : head;
				const world = f.o ? add(placed, f.o) : placed;
				expect(Math.min(...line.map((q) => length(sub(q.p, world))))).toBeLessThan(0.16);
			}
		}
		// Not told to, they hang square to the line.
		const loose = tipCopies(line(hanging, { ...tips, upright: undefined }));
		expect(loose[0].r[1][1]).toBeLessThan(0.95);
	});
	describe("that follow the line", () => {
		const string = (points: V[], follow: boolean, more: object = {}): PathShape =>
			tidy({
				type: "path",
				pts: points.map((p) => ({ p })) as PathPoint[],
				face: [0, 0, 1],
				s: {
					...PATH_STYLE,
					w0: 0.1,
					w1: 0.1,
					w2: 0.1,
					tip: 0,
					shape: "round",
					...(follow ? { follow: true } : {}),
					also: [
						{
							...PATH_STYLE,
							w0: 1,
							w1: 1,
							w2: 1,
							tip: 0,
							tips: { list: [lantern], gap: 0.5, at: "head", upright: true },
						},
					],
				},
				...more,
			});
		const hangingOn = (f: PathShape) => alsoOf(f).flatMap(tipCopies);
		const wave = Array.from({ length: 30 }, (_, i): V => [i, Math.sin(i / 4) * 4, 0]);
		const round = (way: 1 | -1) =>
			Array.from({ length: 24 }, (_, i): V => {
				const a = (way * i * Math.PI) / 12;
				return [Math.cos(a) * 6, Math.sin(a) * 6, 0];
			});

		it("hang straight down until they are told to, and then square to it, below it", () => {
			for (const { r } of hangingOn(string(wave, false))) expect(r[1][1]).toBeCloseTo(1, 5);
			for (const points of [wave, [...wave].reverse()]) {
				const copies = hangingOn(string(points, true));
				expect(copies.length).toBeGreaterThan(10);
				let least = 1;
				for (const { o, r } of copies) {
					// Upright still, as it leans: in the sheet the line was drawn on, on the side it hung.
					expect(r[1][2]).toBeCloseTo(0, 3);
					expect(r[1][1]).toBeGreaterThan(0.5);
					least = Math.min(least, r[1][1]);
					const [x] = add(o, r[1], 1);
					const slope = Math.cos(x / 4);
					const way = [1 / Math.hypot(1, slope), slope / Math.hypot(1, slope), 0];
					expect(Math.abs(dot(r[1], way))).toBeLessThan(0.12);
				}
				expect(least).toBeLessThan(0.8);
			}
		});
		it("keep to one side of it round a curl", () => {
			const curl = Array.from({ length: 41 }, (_, i): V => {
				const a = (i / 40) * Math.PI * 2 - Math.PI / 2;
				return [i * 0.1 + Math.cos(a) * 4, Math.sin(a) * 4, 0];
			});
			const copies = hangingOn(string(curl, true));
			// At the top of the curl what hung below the line at its foot is over it.
			expect(Math.min(...copies.map(({ r }) => r[1][1]))).toBeLessThan(-0.75);
			expect(copies[0].r[1][1]).toBeGreaterThan(0.6);
			copies.slice(1).forEach(({ r }, i) => {
				expect(dot(r[1], copies[i].r[1])).toBeGreaterThan(0.6);
			});
		});
		it("hang outwards from a loop, whichever way that was drawn", () => {
			for (const way of [1, -1] as const)
				for (const { o } of hangingOn(string(round(way), true, { closed: true })))
					expect(length(o)).toBeGreaterThan(6.5);
		});
		it("turn with the shape", () => {
			const f = string(wave, true);
			const turned = spinShape(f, [0, 0, 1], 25, [0, 0, 0]);
			const [a, b] = [hangingOn(f), hangingOn(turned)];
			expect(b.length).toBe(a.length);
			b.forEach(({ o }, i) => {
				expect(length(sub(o, a[i].o))).toBeLessThan(0.02);
			});
		});
		it("are not steps, nor what has cords of its own", () => {
			const s = (tips: Tips, more: Partial<PathStyle> = {}) => ({ ...PATH_STYLE, ...more, tips });
			const upright = { list: [lantern], upright: true as const };
			expect(mayFollow(s(upright))).toBe(true);
			expect(mayFollow(s({ list: [lantern] }))).toBe(false);
			expect(mayFollow(s({ ...upright, rise: 0.5 }))).toBe(false);
			expect(mayFollow(s(upright, { hang: HANG_STYLE }))).toBe(false);
			expect(mayFollow(string(wave, false).s)).toBe(true);
			for (const tips of [{ ...upright, rise: 0.5 }]) {
				const as = (follow?: true) => tipCopies(line(straight, tips, { follow }));
				expect(as(true)).toEqual(as());
			}
		});
		it("are kept in the recipe and in a place, and only where that was asked for", () => {
			const [on, off] = [string(wave, true), string(wave, false)];
			expect(on.s.follow).toBe(true);
			expect("follow" in off.s).toBe(false);
			const made = readFlow(flowModel(on, "One"));
			expect(made).toMatchObject({ same: true, remakes: true, shape: { s: { follow: true } } });
			expect((made as { unknown?: object }).unknown).toBeUndefined();
		});
	});
	it("end at each corner, so that a fence turns there", () => {
		const corners: V[] = [
			[-6, 0, -4],
			[6, 0, -4],
			[6, 0, 4],
			[-6, 0, 4],
		];
		const f = line(corners, { list: [plank], turn: 90 }, {}, { closed: true });
		f.pts = f.pts.map((q) => ({ ...q, sharp: true }));
		const copies = tipCopies(f);
		expect(copies.length).toBe(15 + 10 + 15 + 10);
		for (const { o } of copies) {
			const near = Math.min(6 - Math.abs(o[0]), 4 - Math.abs(o[2]));
			expect(Math.abs(near)).toBeLessThan(1e-6);
		}
	});
	it("made as long as their places meet end to end", () => {
		const bend: V[] = Array.from({ length: 12 }, (_, i) => [i * 2, 0, Math.sin(i * 0.5) * 3]);
		const pieces = shapePieces(line(bend, { list: [rail], fit: "stretch", at: "middle" }));
		expect(pieces.length).toBeGreaterThan(4);
		for (let i = 1; i < pieces.length; i++) {
			const [a, b] = [pieces[i - 1], pieces[i]];
			// Its front, at -Z, goes on along the line.
			const end = add(a.p, a.z, -a.s[2] / 2);
			expect(length(sub(end, add(b.p, b.z, b.s[2] / 2)))).toBeLessThan(1e-3);
			expect(a.s[0]).toBeCloseTo(0.3, 5);
		}
	});
	it("come in turn, or by chance as often as they are said to", () => {
		const tips = (order: Tips["order"]): Tips => ({
			list: [plank, { ...plank, often: 0.25 }],
			order,
			turn: 90,
		});
		const long: V[] = [
			[0, 0, 0],
			[900, 0, 0],
		];
		const turns = tipCopies(line(long, tips("turn"))).map((c) => c.tip);
		expect(turns.slice(0, 4)).toEqual([0, 1, 0, 1]);
		const chances = tipCopies(line(long, tips("chance"))).map((c) => c.tip);
		const share = chances.filter((k) => k === 1).length / chances.length;
		expect(share).toBeGreaterThan(0.15);
		expect(share).toBeLessThan(0.25);
		expect(tipCopies(line(long, tips("chance"))).map((c) => c.tip)).toEqual(chances);
	});
	it("are smaller where the line thins, and larger where a pen pressed", () => {
		const f = line(
			straight,
			{ list: [plank], turn: 90 },
			{ w0: 0.05, w2: 0.05, taper: { start: { long: 0.4, shape: 0.5 } } },
		);
		const sizes = tipCopies(f).map((c) => c.scale[0]);
		expect(sizes[0]).toBeLessThan(0.75);
		expect(Math.max(...sizes)).toBeCloseTo(1, 1);
		expect(sizes[sizes.length - 1]).toBeLessThan(0.75);
	});
	it("stand on what is under the line", () => {
		const hill = tidy({
			type: "path",
			pts: [{ p: [0, -7, -30] }, { p: [0, -7, 30] }],
			s: { ...PATH_STYLE, shape: "round", piece: 60, w0: 20, w1: 20, w2: 20 },
		} as PathShape);
		const on = groundOf(shapePieces(hill));
		const f = line(
			[],
			{ list: [plank], turn: 90, upright: true },
			{ lie: "on" },
			{
				pts: [{ p: [0, 0, 0] }, { p: [1, 0, 0] }],
			},
		);
		const pen = Array.from({ length: 60 }, (_, i) => {
			const hit = on([-7 + (i / 59) * 14, 30, 0], [0, -1, 0], 60);
			if (!hit) throw new Error("no hill there");
			return hit;
		});
		const laid = tidy({ ...f, pts: drape(pen, on, f.s) });
		const copies = tipCopies(laid);
		expect(copies.length).toBeGreaterThan(15);
		for (const { o, r } of copies) {
			const foot = add(o, r[1], -1.5) as Vec;
			const hit = on(add(foot, [0, 5, 0]) as Vec, [0, -1, 0], 10);
			expect(Math.abs((hit?.p[1] ?? 99) - foot[1])).toBeLessThan(0.25);
		}
	});
	it("are held by any of their six sides", () => {
		for (const [up, high] of [
			["y", 3],
			["-y", 3],
			["x", 0.8],
			["-x", 0.8],
			["z", 0.2],
			["-z", 0.2],
		] as const) {
			const f = line(straight, { list: [plank], up });
			for (const { o, r } of tipCopies(f)) {
				expect(o[1]).toBeCloseTo(high / 2, 6);
				const axis = r["xyz".indexOf(up[up.length - 1])];
				expect(axis[1]).toBeCloseTo(up.length > 1 ? -1 : 1, 6);
			}
		}
	});
	it("are as they were, larger, where the shape is sized", () => {
		const f = line(straight, { list: [plank], turn: 90, gap: 0.25 });
		const big = tidy(sizeShape(f, [2, 2, 2], [0, 0, 0]));
		const [a, b] = [tipCopies(f), tipCopies(big)];
		expect(b).toHaveLength(a.length);
		for (const { scale } of b) expect(scale[1]).toBeCloseTo(2, 5);
	});
	it("can have things put on them", () => {
		const f = line(straight, { list: [plank], turn: 90 });
		const found = addressOf(f, [10, 2.9, 0.1], [0, 0, 1]);
		expect(found).not.toBeNull();
		if (found) expect(surfaceAt(f, found.address)).not.toBeNull();
	});
});

describe("a fence made in a place", () => {
	it("is a Model of its parts, and is read back as it was made", () => {
		const f = line(hanging, { list: [plank, lantern], gap: 0.2, turn: 90, upright: true });
		const model = flowModel(f, "Fence");
		expect(model.children).toHaveLength(tipCopies(f).length * 2);
		const made = readFlow(model);
		if (!made || "problem" in made) throw new Error(made?.problem ?? "no recipe");
		expect(made.same).toBe(true);
		expect((made.shape as PathShape).s.tips).toEqual(f.s.tips);
	});
});

describe("tips in a recipe", () => {
	const f = line(straight, {
		list: [plank, { ...lantern, often: 0.5 }],
		order: "chance",
		fit: "stretch",
		gap: 0.3,
		up: "-x",
		turn: 45,
		at: "head",
		upright: true,
	});
	it("are the same written and read again", () => {
		expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
	});
	it("are refused in words where they are none, or too many", () => {
		const told = (tips: object) => readRecipe({ ...f, s: { ...f.s, tips } }).problem;
		expect(told({ list: [] })).toMatch(/Tips are 1 to 8/);
		expect(told({ list: Array(9).fill(plank) })).toMatch(/Tips are 1 to 8/);
		expect(told({ list: [{ ...plank, parts: Array(65).fill(plank.parts[0]) }] })).toMatch(
			/1 to 64/,
		);
		expect(told({ list: [plank], up: "w" })).toMatch(/not one Roswaal knows/);
		expect(told({ list: [{ ...plank, size: [1, "2", 3] }] })).toMatch(/not a number/);
	});
	it("make whole pieces on any line, and never without end", () => {
		for (let seed = 0; seed < 60; seed++) {
			const some = varied(somePath(seed), seed);
			const tips = { list: [plank, lantern, rail], gap: (seed % 7) / 5 - 0.6, turn: seed * 31 };
			const g = tidy({ ...some, s: { ...some.s, tips } } as PathShape);
			const pieces = shapePieces(g);
			expect(pieces.length).toBeGreaterThan(0);
			for (const q of pieces)
				expect([...q.p, ...q.x, ...q.y, ...q.z, ...q.s].every(Number.isFinite)).toBe(true);
		}
		const tiny = line(
			[
				[0, 0, 0],
				[90_000, 0, 0],
			],
			{ list: [plank], gap: -0.9 },
		);
		expect(tipCopies(tiny).length).toBeLessThanOrEqual(2000);
	});
});
