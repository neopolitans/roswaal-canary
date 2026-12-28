/** A line of a sketch changed by a few of its points: `core/sketches/bend.ts`. */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import {
	type Bendable,
	bendable,
	bentLine,
	isCorner,
	placeAt,
	pulled,
	sharesOf,
	withKey,
	withoutKey,
} from "../src/core/sketches/bend.js";
import { JOINT, POINT } from "../src/core/sketches/line.js";
import { keptLine, lineJoints, type SketchLine } from "../src/core/sketches/sketch.js";
import { add, apart, between, dot, sub } from "../src/core/sketches/ways.js";

const lineOf = (places: readonly Vec[], wide = 0.1): SketchLine =>
	keptLine({
		kind: "pencil",
		colour: "#23282f",
		wide,
		strong: 1,
		points: new Float64Array(places.flatMap((p, i) => [...p, 0.4 + (i % 3) * 0.05, 0.1])),
	});
const arc = (from: number, to: number, r = 10, n = 60): Vec[] =>
	Array.from({ length: n + 1 }, (_, i) => {
		const a = from + ((to - from) * i) / n;
		return [Math.cos(a) * r, Math.sin(a) * r, 0];
	});
const RING = lineOf(arc(0, Math.PI * 1.7));
const STRAIGHT = lineOf([
	[0, 0, 0],
	[10, 0, 0],
]);
/** As a clean one is kept: with points all along its sides. */
const SQUARE = lineOf(
	(
		[
			[0, 0, 1, 0],
			[10, 0, 0, 1],
			[10, 10, -1, 0],
			[0, 10, 0, -1],
		] as const
	)
		.flatMap(([x, y, u, v]) =>
			Array.from({ length: 20 }, (_, i): Vec => [x + (u * i) / 2, y + (v * i) / 2, 0]),
		)
		.concat([[0, 0, 0]]),
);
const count = ({ q }: Bendable) => q.length / POINT;
const pull = (own: Bendable, k: number, by: Vec): Bendable => ({
	...own,
	q: pulled(own.q, sharesOf(own, k), by),
});
const places = (own: Bendable) => own.keys.map((i) => placeAt(own.q, i));
/** The furthest that any joint of `line` is from where `was` goes. */
const strays = (line: SketchLine, was: Bendable): number => {
	const joints = lineJoints(line);
	let most = 0;
	for (let i = 0; i < joints.length; i += JOINT) {
		const p: Vec = [joints[i], joints[i + 1], joints[i + 2]];
		let near = Number.POSITIVE_INFINITY;
		for (let j = 1; j < count(was); j++) {
			const [a, b] = [placeAt(was.q, j - 1), placeAt(was.q, j)];
			const way = sub(b, a);
			const t = between(dot(sub(p, a), way) / (dot(way, way) || 1), 0, 1);
			near = Math.min(near, apart(p, add(a, way, t)));
		}
		most = Math.max(most, near);
	}
	return most;
};

describe("the points a line is changed by", () => {
	it("are few, its ends and its corners among them, and all are places of the line", () => {
		const ring = bendable(RING);
		expect(ring.keys.length).toBeGreaterThan(3);
		expect(ring.keys.length).toBeLessThan(9);
		expect([ring.keys[0], ring.keys.at(-1)]).toEqual([0, count(ring) - 1]);
		expect(bendable(STRAIGHT).keys).toHaveLength(2);
		const square = bendable(SQUARE);
		expect(square.shut).toBe(true);
		expect(places(square).map((p) => p.map((v) => Math.round(v)))).toEqual([
			[0, 0, 0],
			[10, 0, 0],
			[10, 10, 0],
			[0, 10, 0],
			[0, 0, 0],
		]);
		expect(square.keys.map((i) => isCorner(square, i))).toEqual([true, true, true, true, true]);
		expect(ring.keys.some((i) => isCorner(ring, i))).toBe(false);
	});

	it("leave the line as it is until one is moved, its press with it", () => {
		for (const line of [RING, STRAIGHT, SQUARE]) {
			const own = bendable(line);
			expect(strays(bentLine(line, own), own)).toBeLessThan(line.wide * 0.6);
			const kept = bentLine(line, own).points;
			expect([kept[3], kept[4]]).toEqual([line.points[3], line.points[4]]);
		}
	});

	it("pull what is up to the next each side along, and nothing past those", () => {
		const own = bendable(RING);
		const now = pull(own, 2, [0, 0, 5]);
		const [a, , b] = own.keys.slice(1, 4);
		for (let i = 0; i < count(own); i++) {
			const z = placeAt(now.q, i)[2];
			if (i <= a || i >= b) expect(z).toBe(0);
			else expect(z).toBeGreaterThan(0);
		}
		expect(placeAt(now.q, own.keys[2])[2]).toBeCloseTo(5, 6);
		// No kink where it leaves the rest, nor where it is pulled.
		for (const i of own.keys.slice(1, 4)) expect(isCorner(now, i)).toBe(false);
	});

	it("are at a sharp turn, however little that is of a long line; and one put close beside a found one is instead of it", () => {
		const ring = arc(0, Math.PI * 1.7);
		const [x, y] = ring[ring.length - 1];
		const hook = bendable(
			lineOf(
				[...ring, [x - 1, y + 1.6, 0], [x + 1, y + 1.8, 0]].flatMap((p, i, all) => {
					const next = all[i + 1];
					return i < ring.length - 1 || !next
						? [p as Vec]
						: Array.from(
								{ length: 6 },
								(_, k): Vec => [
									p[0] + ((next[0] - p[0]) * k) / 6,
									p[1] + ((next[1] - p[1]) * k) / 6,
									0,
								],
							);
				}),
			),
		);
		const corners = hook.keys.filter((i) => isCorner(hook, i));
		expect(corners.length).toBeGreaterThanOrEqual(1);
		const own = bendable(RING);
		const [, a, b] = own.keys;
		const beside = Math.round(a + (b - a) * 0.2);
		const more = withKey(own, beside);
		expect(more.own.keys).toHaveLength(own.keys.length);
		expect(more.own.keys).not.toContain(a);
		// But one that a hand has put stays.
		expect(withKey(more.own, beside + 4).own.keys).toContain(beside);
		expect(withKey(own, Math.round((a + b) / 2)).own.keys).toHaveLength(own.keys.length + 1);
	});

	it("keep a straight line straight by its ends, and bow it by its middle", () => {
		const own = bendable(STRAIGHT);
		const end = pull(own, 1, [4, 6, 0]);
		for (let i = 0; i < count(end); i++) {
			const [x, y] = placeAt(end.q, i);
			expect(y).toBeCloseTo((x * 6) / 14, 6);
		}
		const { own: more, key } = withKey(own, Math.floor(count(own) / 2));
		const bow = pull(more, key, [0, 3, 0]);
		expect(isCorner(bow, more.keys[key])).toBe(false);
		expect(placeAt(bow.q, 0)).toEqual(placeAt(own.q, 0));
	});

	it("keep the sides of a square straight, and its first corner one", () => {
		const own = bendable(SQUARE);
		const now = pull(own, 0, [-3, -3, 0]);
		const [first, second, , fourth, last] = places(now);
		expect(first).toEqual(last);
		expect(first[0]).toBeCloseTo(-3, 6);
		const middle = placeAt(now.q, Math.round(now.keys[1] / 2));
		const t = (middle[0] - first[0]) / (second[0] - first[0]);
		expect(middle[1]).toBeCloseTo(first[1] + (second[1] - first[1]) * t, 2);
		expect(fourth[1]).toBeCloseTo(10, 6);
	});

	it("taken away, let the line go past where it was; an end stays", () => {
		const own = bendable(STRAIGHT);
		const { own: more, key } = withKey(own, Math.floor(count(own) / 2));
		const back = withoutKey(pull(more, key, [0, 3, 0]), key);
		expect(back?.keys).toEqual(own.keys);
		for (let i = 0; back && i < count(back); i++) expect(placeAt(back.q, i)[1]).toBeCloseTo(0, 6);
		expect(withoutKey(own, 0)).toBeNull();
		expect(withoutKey(own, 1)).toBeNull();
		// Of a ring it stays as round as what is each side of it says.
		const ring = bendable(RING);
		const less = withoutKey(ring, 2);
		const at = less && placeAt(less.q, ring.keys[2]);
		expect(at && apart(at, [0, 0, 0])).toBeGreaterThan(9);
		expect(at && apart(at, [0, 0, 0])).toBeLessThan(11);
	});

	it("are never so many places that a line may not have them", () => {
		const long = lineOf(arc(0, 200, 10, 7990), 0.001);
		const own = bendable(long);
		const now = bentLine(long, pull(own, 1, [0, 0, 1]));
		expect(now.points.length / POINT).toBeLessThanOrEqual(8000);
	});
});
