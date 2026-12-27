/**
 * The geometry of paths and rings (src/core/flow) against the script it is a
 * port of, piece by piece; the reader of recipes; and shapes moved, turned,
 * sized and mirrored.
 */

import { describe, expect, it } from "vitest";
import { pathStrands } from "../src/core/flow/paths.js";
import { BLOCK, type FlowPiece, PIECE_STRIDE, PieceWriter } from "../src/core/flow/pieces.js";
import {
	type FlowShape,
	PATH_PIECES,
	PATH_STYLE,
	type PathShape,
	RECIPE_VERSION,
	RINGS_STYLE,
	type RingsShape,
	readRecipe,
	shapeName,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { ringNet } from "../src/core/flow/rings.js";
import { shapeFoot, shapePieces, writeShape } from "../src/core/flow/shape.js";
import { loopRound } from "../src/core/flow/tie.js";
import {
	flipShape,
	into,
	moveShape,
	outOf,
	sizeShape,
	spinShape,
} from "../src/core/flow/transform.js";
import {
	concept,
	cross,
	dot,
	length,
	someLoop,
	somePath,
	someRings,
	sub,
	tidy,
	varied,
	zigzag,
} from "./flowshapes.js";

const Flow = concept("flow-core.js");
const First = concept("flow-core-first.js");
type Theirs = Omit<FlowPiece, "lining"> & { under?: number };

/** The furthest any number of two lists of pieces is apart; it throws where they are not the same pieces. */
function apart(mine: readonly FlowPiece[], theirs: readonly Theirs[], what: string): number {
	if (mine.length !== theirs.length)
		throw new Error(`${what}: ${mine.length} pieces, not ${theirs.length}`);
	let most = 0;
	mine.forEach((q, i) => {
		const is = theirs[i];
		if (q.g !== is.g || q.lining !== !!is.under)
			throw new Error(`${what}: piece ${i} is another kind`);
		for (const key of ["p", "x", "y", "z", "s", "c"] as const)
			for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(q[key][k] - is[key][k]));
	});
	return most;
}

const SOME = 60;
const each = function* (make: (seed: number) => FlowShape, n = SOME) {
	for (let seed = 0; seed < n; seed++) yield [seed, make(seed)] as const;
};

describe("the geometry, against the script it came from", () => {
	const same = (make: (seed: number) => FlowShape) => {
		let most = 0;
		for (const [seed, f] of each(make))
			most = Math.max(most, apart(shapePieces(f), Flow.pieces(f), `seed ${seed}`));
		// Pieces are kept in 32 bits a number, a place's own precision.
		expect(most).toBeLessThan(1e-5);
	};

	it.each(["plates", "fitted", "loose"] as const)("makes the same %s from rings", (skin) => {
		same((seed) => someRings(seed, { skin }));
	});
	it.each(PATH_PIECES)("makes the same path of %s pieces", (shape) => {
		same((seed) => somePath(seed, { shape }));
		same((seed) => someLoop(seed, { shape }));
	});
	it("makes the same round sharp corners, of strands, and with curves and colours", () => {
		same((seed) => zigzag(seed));
		same((seed) =>
			somePath(seed, { strands: 2 + (seed % 5), wind: (seed % 7) - 3, shape: "round" }),
		);
		same((seed) => someLoop(seed, { strands: 1 + (seed % 6), shape: PATH_PIECES[seed % 6] }));
		same((seed) => varied(somePath(seed), seed));
		same((seed) => varied(someLoop(seed, { shape: PATH_PIECES[seed % 6] }), seed));
		same((seed) => varied(someRings(seed), seed));
	});
	it("makes the same blocks", () => {
		const f = tidy({
			type: "blocks",
			blocks: [
				{ p: [0, 17.8, 0.1], s: [0.8, 1.2, 0.8], c: "#ece7db" },
				{ p: [0, 19.3, 0.35], s: [1.75, 2.2, 1.9], c: "#33475a", a: 12 },
			],
		} satisfies FlowShape);
		expect(apart(shapePieces(f), Flow.pieces(f), "blocks")).toBeLessThan(1e-5);
	});
	it("leaves a smooth shape with open gaps as it was at first, before curves, loops and strands", () => {
		// Without corners: pieces did not end on those then.
		const smooth = <F extends FlowShape>(f: F): F => {
			for (const one of f.type === "path" ? f.pts : f.type === "rings" ? f.rings : [])
				one.sharp = undefined;
			// What a point had of its own went by even steps along the line then, not by where it is.
			for (const one of f.type === "path" ? f.pts : []) {
				one.w = undefined;
				one.t = undefined;
			}
			return f;
		};
		let most = 0;
		for (const [seed, f] of each((s) => smooth(someRings(s, { skin: "loose", close: false }))))
			most = Math.max(most, apart(shapePieces(f), First.pieces(f), `rings ${seed}`));
		for (const shape of ["plate", "rope", "scale"] as const)
			for (const [seed, f] of each((s) => smooth(somePath(s, { shape, close: false }))))
				most = Math.max(most, apart(shapePieces(f), First.pieces(f), `path ${seed}`));
		expect(most).toBeLessThan(1e-5);
	});
	it("ends a piece on every corner of a line, and a row on every crease", () => {
		for (const make of [zigzag, someLoop]) {
			for (let seed = 0; seed < SOME; seed++) {
				const f = make(seed, { locks: 1 });
				const [{ joints }] = pathStrands(f);
				for (const q of f.pts.filter((one) => one.sharp))
					expect(Math.min(...joints.map((p) => length(sub(p, q.p))))).toBeLessThan(1e-6);
			}
		}
		for (let seed = 0; seed < SOME; seed++) {
			const f = someRings(seed);
			const { points, n, rows } = ringNet(f);
			const levels = Array.from({ length: rows + 1 }, (_, i) => points[i * n * 3 + 1]);
			for (const { y } of f.rings.filter((ring) => ring.sharp))
				expect(Math.min(...levels.map((v) => Math.abs(v - y)))).toBeLessThan(1e-6);
		}
	});
	it("takes two colours and the same two as stops alike, and flat curves as the numbers they hold", () => {
		for (const [seed, f] of each(someRings, 20)) {
			const colours = [
				{ t: 0, c: f.type === "rings" ? f.s.c1 : "" },
				{ t: 1, c: f.type === "rings" ? f.s.c2 : "" },
			];
			const s = (f as RingsShape).s;
			const flat = (v: number) => [
				{ t: 0, v },
				{ t: 1, v },
			];
			const again = tidy({
				...f,
				s: { ...s, colours, curves: { width: flat(1), tip: flat(s.tip), thick: flat(s.thick) } },
			} as FlowShape);
			expect(apart(shapePieces(again), Flow.pieces(f), `seed ${seed}`)).toBeLessThan(1e-5);
		}
	});
});

describe("pieces", () => {
	const shapes = [
		...Array.from({ length: 30 }, (_, i) => varied(someRings(i), i)),
		...Array.from({ length: 60 }, (_, i) => varied(someLoop(i, { shape: PATH_PIECES[i % 6] }), i)),
		...Array.from({ length: 60 }, (_, i) => varied(zigzag(i, { shape: PATH_PIECES[i % 6] }), i)),
	];

	it("are all whole: finite, with a size, square and right-handed", () => {
		for (const f of shapes)
			for (const q of shapePieces(f)) {
				const numbers = [...q.p, ...q.x, ...q.y, ...q.z, ...q.s, ...q.c];
				if (!numbers.every(Number.isFinite)) throw new Error("a number is not one");
				if (!q.s.every((v) => v > 0)) throw new Error(`a size of ${q.s}`);
				if (Math.abs(dot(q.x, cross(q.y, q.z)) - 1) > 1e-5) throw new Error("not square");
				if (q.g > 1 && Math.abs(q.s[1] - q.s[2]) > 1e-6) throw new Error("not round");
			}
	});
	it("go in the same room each time, and no further than they are let", () => {
		const out = new PieceWriter(8);
		const f = someRings(3);
		writeShape(f, out);
		const { data, count } = out;
		const was = data.slice(0, count * PIECE_STRIDE);
		out.clear();
		writeShape(f, out);
		expect(out.data === data).toBe(true);
		expect(out.data.slice(0, count * PIECE_STRIDE)).toEqual(was);
		const few = new PieceWriter(8, 10);
		writeShape(f, few);
		expect([few.count, few.wanted]).toEqual([10, count]);
	});
	it("are where the shape is, as it is turned", () => {
		const f = somePath(4);
		const placed = moveShape(spinShape(f, [1, 2, 0.5], 40, [1, 0, 2]), [5, -3, 100]);
		const [still, moved] = [shapePieces(f), shapePieces(placed)];
		moved.forEach((q, i) => {
			expect(length(sub(q.p, outOf(placed, still[i].p)))).toBeLessThan(1e-4);
			expect(length(sub(into(placed, q.p), still[i].p))).toBeLessThan(1e-4);
			expect(q.s).toEqual(still[i].s);
		});
	});
});

describe("a shape changed", () => {
	it("turns about a point and leaves that where it is", () => {
		const about = [3, 2, 1];
		const f = spinShape(somePath(1), [0, 1, 0], 90, about);
		expect(length(sub(outOf(f, into(f, about)), about))).toBeLessThan(1e-9);
		expect(length(sub(outOf(f, [0, 0, 0]), [2, 0, 4]))).toBeLessThan(1e-9);
		const back = spinShape(f, [0, 1, 0], -90, about);
		expect(length(sub(outOf(back, [4, 5, 6]), [4, 5, 6]))).toBeLessThan(1e-9);
	});
	it("sized the same every way is the same pieces, larger", () => {
		for (const f of [
			// One line each: locks part at even steps of studs, more of them in a longer one.
			somePath(2, { locks: 1 }),
			varied(somePath(5, { locks: 1 }), 5),
			someLoop(3, { shape: "round", strands: 3 }),
			varied(someRings(6, { skin: "loose" }), 6),
		]) {
			const about = [1, 2, 3];
			// Open, as how thick what fills a gap is does not go by size.
			const open = { ...f, s: { ...f.s, close: false } } as typeof f;
			const was = shapePieces(open);
			const now = shapePieces(sizeShape(open, [2, 2, 2], about));
			expect(now.length).toBe(was.length);
			// Alternate plates stand out by the same hair whatever their size.
			now.forEach((q, i) => {
				for (let k = 0; k < 3; k++) {
					// A plate has a hair more than it needs, whatever its size.
					expect(Math.abs(q.s[k] - was[i].s[k] * 2)).toBeLessThan(0.05);
					expect(Math.abs(q.p[k] - (about[k] + (was[i].p[k] - about[k]) * 2))).toBeLessThan(0.05);
				}
			});
		}
	});
	it("mirrored is the mirror of its pieces", () => {
		const about = [2, 0, 0];
		const f = somePath(8, { twist: 120, wavy: false, locks: 1 });
		const was = shapePieces(f);
		shapePieces(flipShape(f, about)).forEach((q, i) => {
			expect(Math.abs(q.p[0] - (4 - was[i].p[0]))).toBeLessThan(1e-3);
			expect(Math.abs(q.p[1] - was[i].p[1])).toBeLessThan(1e-3);
		});
		const twice = flipShape(flipShape(someRings(4), about), about);
		expect(apart(shapePieces(tidy(twice)), shapePieces(someRings(4)), "twice")).toBeLessThan(1e-3);
	});
	it("has its foot as low as its pieces go", () => {
		const foot = shapeFoot(someRings(2, { tip: 0 }));
		expect(foot[1]).toBeLessThan(0.01);
		expect(foot[1]).toBeGreaterThan(-1);
	});
});

describe("a recipe", () => {
	const whole = [
		varied(someRings(1), 1),
		varied(somePath(2), 2),
		someLoop(3, { shape: "round", strands: 3, wind: 1.5 }),
		tidy(spinShape(moveShape(someRings(5), [1.23456, 2, 3]), [1, 1, 0], 33, [0, 0, 0])),
	];

	it("is the same written and read again, to the last number", () => {
		for (const f of whole) {
			const text = writeRecipe(f);
			expect(JSON.parse(text).v).toBe(RECIPE_VERSION);
			expect(readRecipe(text).shape).toEqual(f);
			expect(writeRecipe(readRecipe(text).shape as FlowShape)).toBe(text);
		}
	});
	it("takes what is left out from a shape as it starts, and drops what it does not know", () => {
		const named = (brush: unknown) => {
			const { shape } = readRecipe({
				type: "path",
				pts: [{ p: [0, 0, 0] }, { p: [1, 0, 0] }],
				brush,
			});
			return shape?.type === "path" ? [shape.brush, shapeName(shape)] : null;
		};
		expect(named(" Lantern\u202e String\u0000 ")).toEqual(["Lantern String", "Lantern String"]);
		expect(named("x".repeat(200))?.[0]).toHaveLength(80);
		for (const none of [undefined, "", 7, {}]) expect(named(none)).toEqual([undefined, "Path"]);
		const path = readRecipe({
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [1, 2, 3.00049] }],
			odd: 1,
		});
		expect(path.shape).toEqual({
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [1, 2, 3] }],
			face: [0, 0, 1],
			s: PATH_STYLE,
		} satisfies PathShape);
		const ring = { y: 1, rx: 2, rz: 2 };
		const rings = readRecipe({
			type: "rings",
			rings: [ring, { ...ring, y: 0 }],
			s: { rows: 9999 },
		});
		expect((rings.shape as RingsShape).s).toEqual({ ...RINGS_STYLE, rows: 128 });
	});
	it.each([
		["nothing", null, /missing/],
		["not JSON", "{", /not whole/],
		["a newer one", { v: 2, type: "path" }, /newer/],
		["another shape", { type: "cube" }, /not one Roswaal knows/],
		["one point", { type: "path", pts: [{ p: [0, 0, 0] }] }, /2 to 256/],
		[
			"a place that is not one",
			{ type: "path", pts: [{ p: [0, null, 0] }, { p: [0, 1, 0] }] },
			/not a number/,
		],
		[
			"a turning that is not one",
			{
				...whole[0],
				r: [
					[1, 0, 0],
					[1, 0, 0],
					[0, 0, 1],
				],
			},
			/not a turning/,
		],
		["a colour by name", { ...whole[0], s: { c1: "red" } }, /not a colour/],
		[
			"colours that stop short",
			{
				...whole[0],
				s: {
					colours: [
						{ t: 0, c: "#000000" },
						{ t: 0.9, c: "#000000" },
					],
				},
			},
			/0 to 1/,
		],
		[
			"a curve out of order",
			{
				...whole[0],
				s: {
					curves: {
						tip: [
							{ t: 0, v: 1 },
							{ t: 0.6, v: 1 },
							{ t: 0.5, v: 1 },
							{ t: 1, v: 1 },
						],
					},
				},
			},
			/in order/,
		],
		[
			"a curve of too many",
			{
				...whole[0],
				s: { curves: { tip: Array.from({ length: 21 }, (_, i) => ({ t: i / 20, v: 1 })) } },
			},
			/2 to 20/,
		],
	])("is refused, and says why, for %s", (_, value, why) => {
		const { shape, problem } = readRecipe(value);
		expect(shape).toBeUndefined();
		expect(problem).toMatch(why);
	});
	it("never makes a shape the geometry cannot, whatever is in it", () => {
		const edge = [Number.NaN, 1e300, -1e300, 0, -1, "1", null, [], {}, true];
		let made = 0;
		for (const f of whole)
			for (const key of Object.keys(f.s))
				for (const v of edge) {
					const { shape } = readRecipe({ ...f, s: { ...f.s, [key]: v } });
					if (!shape || ["sides", "rows", "piece", "wind"].includes(key)) continue;
					made++;
					for (const q of shapePieces(shape))
						if (![...q.p, ...q.s, ...q.x].every(Number.isFinite)) throw new Error(`${key} ${v}`);
				}
		expect(made).toBeGreaterThan(100);
	});
});

describe("a line tied round something", () => {
	const post = (x: number, z: number, s: number): FlowPiece => ({
		p: [x, 5, z],
		x: [1, 0, 0],
		y: [0, 1, 0],
		z: [0, 0, 1],
		s: [s, 10, s],
		c: [1, 1, 1],
		g: BLOCK,
		lining: false,
	});

	it("lies its gap off what stands out, and not in what is hollow", () => {
		for (const n of [6, 10, 24]) {
			const points = loopRound([post(0, 0, 4), post(4, 1, 1)], 3, 0.5, n);
			expect(points).toHaveLength(n);
			const f = tidy({ type: "path", closed: true, pts: points, face: [0, 1, 0], s: PATH_STYLE });
			expect(f.closed).toBe(true);
			for (const { p } of points) {
				expect(p[1]).toBe(3);
				const off = (x: number, z: number, s: number) =>
					Math.hypot(
						Math.max(Math.abs(p[0] - x) - s / 2, 0),
						Math.max(Math.abs(p[2] - z) - s / 2, 0),
					);
				expect(Math.min(off(0, 0, 4), off(4, 1, 1))).toBeGreaterThan(0.49);
			}
		}
		expect(loopRound([post(0, 0, 4)], 20, 0.5)).toEqual([]);
	});
	it("is the script's", () => {
		const pieces = shapePieces(someRings(12));
		const mine = loopRound(pieces, 3, 0.4, 12);
		const theirs: { p: number[] }[] = Flow.loopRound(pieces, 3, 0.4, 12);
		expect(mine).toHaveLength(12);
		mine.forEach(({ p }, i) => expect(length(sub(p, theirs[i].p))).toBeLessThan(1e-4));
	});
});
