/** Lines that thin and swell towards their ends: what they come to, and that they end well. */

import { describe, expect, it } from "vitest";
import { pathStrands } from "../src/core/flow/paths.js";
import {
	PATH_PIECES,
	PATH_STYLE,
	type PathShape,
	type PathStyle,
	readRecipe,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { restOf, taperAt } from "../src/core/flow/taper.js";
import { sizeShape } from "../src/core/flow/transform.js";
import { someLoop, somePath, tapered, tidy } from "./flowshapes.js";

/** A straight line 24 studs long. */
const line = (s: Partial<PathStyle>, own: (i: number) => object = () => ({})): PathShape =>
	tidy({
		type: "path",
		pts: Array.from({ length: 7 }, (_, i) => ({ p: [i * 4, 0, 0], ...own(i) })) as never,
		face: [0, 1, 0],
		s: { ...PATH_STYLE, piece: 1, overlap: 0, w0: 0.2, w1: 2, w2: 0.2, ...s },
	});
const ends = (long: number, shape: number, studs = false) => ({
	start: { long, shape, ...(studs ? { studs: true as const } : {}) },
});

describe("a taper", () => {
	it("goes from nothing to all of it, never back, fuller the blunter it is", () => {
		for (const shape of [0, 0.25, 0.5, 0.75, 1]) {
			expect(taperAt(0, shape)).toBe(0);
			expect(taperAt(1, shape)).toBe(1);
			for (let u = 0.02; u < 1; u += 0.02) {
				expect(taperAt(u, shape)).toBeGreaterThan(taperAt(u - 0.02, shape));
				if (shape) expect(taperAt(u, shape)).toBeGreaterThan(taperAt(u, shape - 0.25));
			}
		}
	});
	it("leaves the middle its width, and is as long as it says, in shares or in studs", () => {
		for (const [taper, long] of [
			[ends(0.25, 0.5), 6],
			[ends(3, 0.5, true), 3],
		] as const) {
			const [{ joints, width }] = pathStrands(line({ taper }));
			width.forEach((w, i) => {
				const at = (joints[i][0] + joints[i + 1][0]) / 2;
				const inside = at > long + 1e-6 && at < 24 - long - 1e-6;
				if (inside) expect(w).toBeCloseTo(2, 6);
				else expect(w).toBeLessThan(2);
			});
		}
	});
	it("is times the curve, and a point's own width times that", () => {
		const taper = ends(0.25, 0.5);
		const width = [
			{ t: 0, v: 1 },
			{ t: 1, v: 4 },
		];
		const plain = pathStrands(line({ taper }))[0].width;
		const curved = pathStrands(line({ taper, curves: { width } }))[0];
		const pressed = pathStrands(line({ taper }, () => ({ w: 1.5 })))[0].width;
		curved.width.forEach((w, i) => {
			const at = (curved.joints[i][0] + curved.joints[i + 1][0]) / 48;
			expect(w).toBeCloseTo((plain[i] / 2) * (1 + 3 * at), 5);
			expect(pressed[i]).toBeCloseTo(plain[i] * 1.5, 5);
		});
	});
	it("thins the thickness too, or that alone", () => {
		const s = { taper: ends(0.3, 0.5), thick: 0.6, thick0: 0.1, thick2: 0.1 };
		const { thick, width } = pathStrands(line({ ...s, w0: 2, w2: 2 }))[0];
		expect(Math.min(...width)).toBeCloseTo(2, 6);
		expect(thick[0]).toBeLessThan(0.35);
		expect(thick[Math.floor(thick.length / 2)]).toBeCloseTo(0.6, 6);
	});
	it("where the two would meet, they do, and a loop has none", () => {
		const { width } = pathStrands(line({ taper: ends(0.9, 0.5) }))[0];
		expect(Math.max(...width)).toBeGreaterThan(1.95);
		for (let seed = 0; seed < 10; seed++) {
			const f = someLoop(seed, { taper: ends(0.3, 0.5), w1: 1.5, locks: 1 });
			for (const w of pathStrands(f)[0].width) expect(w).toBeCloseTo(1.5, 6);
		}
	});
	it("does not crowd its end with pieces, nor end in a splinter", () => {
		for (const shape of [0, 0.25, 0.5, 0.75, 1])
			for (const long of [0.1, 0.3, 0.5])
				for (const w0 of [0.01, 0.4]) {
					const [{ length, width }] = pathStrands(line({ taper: ends(long, shape), w0 }));
					const usual = Math.max(...length);
					expect(Math.min(...length)).toBeGreaterThan(usual * 0.4);
					expect(length.length).toBeLessThan(24 * 1.6);
					// No piece is much longer than the tenth of one it would take to be a hair.
					length.forEach((l, i) => {
						expect(l / width[i]).toBeLessThan(9);
					});
				}
	});
	it("has beads that thin, none a dot", () => {
		const { width } = pathStrands(line({ taper: ends(0.4, 0.2), shape: "bead", w0: 0.01 }))[0];
		expect(Math.min(...width)).toBeGreaterThan(0.5);
		expect(width[0]).toBeLessThan(width[3]);
		expect(width[width.length - 1]).toBeLessThan(width[width.length - 4]);
	});
	it("rounds off a round line's ends, unless they are blunt", () => {
		const balls = (shape: number) =>
			shapePieces(line({ taper: ends(0.3, shape), shape: "round" })).filter((q) => q.g === 3);
		expect(balls(0.5)).toHaveLength(2);
		expect(balls(1)).toHaveLength(0);
	});
	it("is sized with its line", () => {
		const f = line({ taper: ends(3, 0.5, true), thick0: 0.1 });
		const big = sizeShape(f, [2, 2, 2], [0, 0, 0]);
		expect(big.s.taper?.start.long).toBe(6);
		const [a, b] = [shapePieces(f), shapePieces(big)];
		expect(b).toHaveLength(a.length);
		a.forEach((q, i) => {
			for (let k = 0; k < 3; k++) expect(b[i].s[k]).toBeCloseTo(q.s[k] * 2, 1);
		});
	});
});

describe("a line that lies on something", () => {
	/** How far over the ground the underside of each piece is, that being at 0 and the line as high over it as `restOf` says. */
	const under = (s: Partial<PathStyle>, own: (i: number) => object = () => ({})) => {
		const f = line({ tip: 0, ...s }, own);
		const up = restOf(f.s);
		f.pts = f.pts.map((q) => ({ ...q, p: [q.p[0], up, 0] }));
		return shapePieces(tidy(f)).map((q) => {
			if (q.g === 3) return q.p[1] - q.s[0] / 2;
			const [x, y, z] = [q.x, q.y, q.z].map((axis, i) => (Math.abs(axis[1]) * q.s[i]) / 2);
			return q.g === 2
				? q.p[1] - (Math.sqrt(1 - q.x[1] ** 2) * q.s[1]) / 2 - x
				: q.p[1] - x - y - z;
		});
	};
	it.each(["plate", "scale", "rope", "round", "bead"] as const)(
		"has its %s pieces down on it to its very ends, pressed or not",
		(shape) => {
			const s = { shape, taper: ends(0.4, 0.4), thick: 0.6, thick0: 0.1, thick2: 0.1 };
			const press = (i: number) => ({ w: 1 + Math.sin(i) * 0.4, thick: 1 + Math.cos(i) * 0.4 });
			const off = Math.max(...under({ ...s, lie: "on" }, press).map(Math.abs));
			// Half the step from one piece to the next, and the hair every second one is off by.
			expect(off).toBeLessThan(shape === "plate" || shape === "scale" ? 0.09 : 0.21);
			expect(Math.max(...under(s, press))).toBeGreaterThan(0.18);
		},
	);
	it("is where it was where it is in the air", () => {
		const s = { taper: ends(0.4, 0.4), thick0: 0.1 };
		expect(shapePieces(line({ ...s, lie: "free" }))).toEqual(shapePieces(line(s)));
	});
});

describe("chance", () => {
	it("is the same for a seed, and other for another", () => {
		const f = (seed: number) =>
			({
				...line({ strays: { size: 0.3, turn: 20, place: 0.2, colour: 0.4 } }),
				seed,
			}) as PathShape;
		expect(shapePieces(f(3))).toEqual(shapePieces(f(3)));
		expect(shapePieces(f(3))).not.toEqual(shapePieces(f(4)));
	});
	it("strays no further than it is let", () => {
		const strays = { size: 0.3, turn: 20, place: 0.2 };
		const sizes = new Set<number>();
		for (const q of shapePieces(line({ w0: 2, w2: 2, strays, close: false, tip: 0 }))) {
			sizes.add(q.s[0]);
			expect(Math.abs(q.s[0] - 2)).toBeLessThanOrEqual(0.6001);
			expect(Math.abs(q.x[0])).toBeLessThanOrEqual(Math.sin((20 * Math.PI) / 180) + 1e-6);
			expect(Math.abs(q.p[2])).toBeLessThanOrEqual(2.6 * 0.2 + 1e-6);
		}
		expect(sizes.size).toBeGreaterThan(10);
	});
});

describe("the pieces a line's points ask for", () => {
	it("are longer and shorter where they say", () => {
		const f = line({ w0: 2, w2: 2 }, (i) => (i > 3 ? { piece: 0.5 } : {}));
		const { length } = pathStrands(f)[0];
		expect(length[1]).toBeCloseTo(1, 1);
		expect(length[length.length - 2]).toBeCloseTo(0.5, 1);
	});
	it("have the colours their points say, or go from strand to strand", () => {
		const by = { c1: "#000000", c2: "#ffffff" };
		const light = (f: PathShape) => shapePieces(f).map((q) => q.c[0]);
		const mid = light(line({ ...by, shape: "bead" }, () => ({ hue: 0.5 })));
		for (const c of mid) expect(c).toBeCloseTo(0.5, 5);
		const f = line({ ...by, shape: "round", strands: 3, across: true });
		expect(new Set(light(f).map((c) => c.toFixed(2)))).toEqual(new Set(["0.00", "0.47", "0.88"]));
	});
});

describe("a recipe with tapers", () => {
	it("is the same written and read again", () => {
		for (let seed = 0; seed < 40; seed++) {
			const f = tapered(somePath(seed), seed);
			expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
		}
	});
	it("has its end as its start where it says nothing of it", () => {
		const f = line({ taper: ends(0.2, 0.3), w0: 0.7, w2: 9, thick0: 0.1, thick2: 4 });
		expect(f.s.w2).toBe(0.7);
		expect(f.s.thick2).toBe(0.1);
	});
	it("makes whole pieces of every kind", () => {
		for (let seed = 0; seed < 60; seed++) {
			const f = tapered(somePath(seed, { shape: PATH_PIECES[seed % 6] }), seed);
			for (const q of shapePieces(f)) {
				expect([...q.p, ...q.x, ...q.y, ...q.z, ...q.c].every(Number.isFinite)).toBe(true);
				expect(Math.min(...q.s)).toBeGreaterThan(0.003);
			}
		}
	});
});
