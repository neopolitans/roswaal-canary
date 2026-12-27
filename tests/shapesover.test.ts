/** Cloth drawn down across a rail is thrown over it (`core/flow/over.ts`). */

import { describe, expect, it } from "vitest";
import { type Brush, styleOf } from "../src/core/flow/brush.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { readBrushes, writeBrushes } from "../src/core/flow/brushFile.js";
import { groundOf } from "../src/core/flow/drape.js";
import { thrownOver } from "../src/core/flow/over.js";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { tidy } from "./flowshapes.js";

const all = OWN_BRUSHES.flatMap(({ brushes }) => brushes);
const CLOTHS = all.filter((one) => one.folds);
const cloth = (name: string): Brush => {
	const found = all.find((one) => one.name === name);
	if (!found) throw new Error(`no ${name}`);
	return found;
};

const block = (p: Vec, s: Vec) => ({
	p,
	x: [1, 0, 0] as Vec,
	y: [0, 1, 0] as Vec,
	z: [0, 0, 1] as Vec,
	s,
	c: [0, 0, 0] as Vec,
	g: 0 as const,
	lining: false,
});
/** A deck with a railing at its edge, which its front stands out before; and a post with a knob on it. */
const RAIL = 10;
const railing = [
	block([0, RAIL - 0.2, 0], [40, 0.4, 0.5]),
	block([0, RAIL - 1.6, 0], [40, 0.3, 0.3]),
	...[-9, -6, -3, 3, 6, 9].map((x) => block([x, RAIL - 1.5, 0], [0.4, 2.6, 0.4])),
	block([12, RAIL - 1, 0], [0.8, 3.4, 0.8]),
	block([0, RAIL - 3.4, 4], [40, 0.8, 9.2]),
];
const ground = groundOf(railing);

function drawn(brush: Brush, from: Vec, to: Vec, face: Vec = [0, 0, -1]): PathShape {
	const f = styleOf(brush, {
		points: Array.from({ length: 25 }, (_, i) => ({
			p: from.map((v, q) => v + ((to[q] - v) * i) / 24) as Vec,
			press: 0.3 + i / 60,
			tilt: 0,
			ms: i * 16,
		})),
		reach: 20,
		face,
		seed: 3,
	});
	if (!f) throw new Error("nothing drawn");
	return tidy(f) as PathShape;
}
/** How far the furthest place of `piece` is inside anything of the railing. */
function deepIn({ p, x, y, z, s }: FlowPiece): number {
	let most = 0;
	const at = [-0.5, -0.25, 0, 0.25, 0.5];
	for (const a of at)
		for (const b of at)
			for (const c of at) {
				const q = p.map((v, i) => v + x[i] * a * s[0] + y[i] * b * s[1] + z[i] * c * s[2]);
				for (const one of railing)
					most = Math.max(
						most,
						Math.min(...q.map((v, i) => one.s[i] / 2 - Math.abs(v - one.p[i]))),
					);
			}
	return most;
}
const before = (z = -0.6) =>
	[
		[1, RAIL + 0.4, z],
		[1.6, RAIL - 7, z],
	] as [Vec, Vec];

describe("cloth drawn down across a rail", () => {
	it("goes over its top, and hangs before it and behind it, with every brush of cloth", () => {
		expect(CLOTHS.map(({ name }) => name)).toEqual(
			expect.arrayContaining(["Quilt", "Torn Cloth", "Patched Cloth", "Banner", "Silk"]),
		);
		for (const brush of CLOTHS) {
			const f = drawn(brush, ...before());
			const over = thrownOver(f, ground);
			if (!over) throw new Error(`${brush.name} is not thrown over it`);
			const pieces = shapePieces(tidy(over));
			const [front, behind] = [
				pieces.filter(({ p }) => p[2] < -0.3),
				pieces.filter(({ p }) => p[2] > 0.3),
			];
			expect(front.length, brush.name).toBeGreaterThan(1);
			expect(behind.length, brush.name).toBeGreaterThan(0);
			expect(pieces.some(({ p }) => p[1] > RAIL && Math.abs(p[2]) < 0.6)).toBe(true);
			// As low in front as it was drawn, and not so low behind, nor in the deck.
			expect(Math.min(...over.pts.map(({ p }) => p[1]))).toBeCloseTo(RAIL - 7, 1);
			expect(Math.min(...behind.map(({ p }) => p[1])), brush.name).toBeGreaterThan(RAIL - 3);
		}
	});

	it("is in nothing that is there, and hangs clear of what stands out under the rail", () => {
		for (const brush of CLOTHS) {
			const over = thrownOver(drawn(brush, ...before()), ground) as PathShape;
			const deep = shapePieces(tidy(over)).map(deepIn);
			expect(Math.max(0, ...deep), brush.name).toBeLessThan(0.1);
			const low = over.pts.filter(({ p }) => p[1] < RAIL - 3);
			for (const { p } of low) expect(p[2], brush.name).toBeLessThan(-0.6);
		}
	});

	it("hangs straight down from where it went over, however slanting it was drawn", () => {
		const over = thrownOver(drawn(cloth("Quilt"), ...before()), ground) as PathShape;
		const xs = over.pts.map(({ p }) => p[0]);
		expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.01);
	});

	it("is torn off short in front alone, and as wide all the way", () => {
		const over = thrownOver(drawn(cloth("Torn Cloth"), ...before()), ground) as PathShape;
		const ends = (over.parted?.strands ?? []).map((one) => one[one.length - 5]);
		expect(new Set(ends.map((v) => Math.round(v * 100))).size).toBeGreaterThan(3);
		const top = over.pts.findIndex(({ p }) => p[1] > RAIL) / over.pts.length;
		expect(Math.min(...ends)).toBeGreaterThan(top);
		expect(new Set(over.pts.map(({ w }) => w)).size).toBe(1);
	});

	it("goes over the rail and not the knob of a post, from below too, and from the other side", () => {
		const [from, to] = before();
		const on = (x: number): [Vec, Vec] => [
			[x, from[1], from[2]],
			[x, to[1], to[2]],
		];
		const knob = thrownOver(drawn(cloth("Quilt"), ...on(12)), ground) as PathShape;
		expect(Math.max(...knob.pts.map(({ p }) => p[1]))).toBeLessThan(RAIL + 0.5);
		const up = thrownOver(drawn(cloth("Quilt"), to, from), ground) as PathShape;
		expect(up.pts.at(-1)?.p[1]).toBeCloseTo(RAIL - 7, 1);
		const short: [Vec, Vec] = [
			[0, RAIL + 0.3, 0.7],
			[0, RAIL - 2.2, 0.7],
		];
		const inside = thrownOver(drawn(cloth("Quilt"), ...short, [0, 0, 1]), ground) as PathShape;
		expect(inside.pts.at(-1)?.p[2]).toBeGreaterThan(0.3);
	});

	it("stays as it was drawn where there is no rail, on a wall, along the rail, or under it", () => {
		const quilt = cloth("Quilt");
		const wall = groundOf([block([0, 5, 4], [40, 30, 8])]);
		expect(thrownOver(drawn(quilt, ...before()), groundOf([]))).toBeNull();
		expect(thrownOver(drawn(quilt, ...before()), wall)).toBeNull();
		expect(thrownOver(drawn(quilt, [-6, RAIL, -0.6], [6, RAIL, -0.6]), ground)).toBeNull();
		expect(thrownOver(drawn(quilt, [1, RAIL - 4, -0.8], [1, RAIL - 12, -0.8]), ground)).toBeNull();
	});
});

it("is said in a brush's file, and read back", () => {
	const quilt = cloth("Quilt");
	const [read] = readBrushes(writeBrushes({ name: "Mine", brushes: [quilt] })).set?.brushes ?? [];
	expect(read).toMatchObject({ folds: true });
});
