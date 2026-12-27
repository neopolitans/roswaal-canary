/**
 * Nothing shows through what the flow geometry closes. Held to it twice, over
 * many shapes at random: every point of the surface the pieces stand for is
 * inside one of them, and a line of sight at the surface from any side meets a
 * piece there, not one behind it nor one standing out in front.
 */

import { describe, expect, it } from "vitest";
import { fallNet } from "../src/core/flow/falls.js";
import { pathStrands } from "../src/core/flow/paths.js";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import type {
	FallShape,
	PathShape,
	PathStyle,
	RingsShape,
	SwellShape,
	WaveShape,
} from "../src/core/flow/recipe.js";
import { ringNet } from "../src/core/flow/rings.js";
import { breakerNet } from "../src/core/flow/sea/breaker.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { swellNet } from "../src/core/flow/swell.js";
import { waveNet } from "../src/core/flow/waves.js";
import {
	add,
	cross,
	dot,
	halved,
	holds,
	length,
	mix,
	posed,
	random,
	someBreaker,
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWave,
	sub,
	tapered,
	through,
	tidy,
	unit,
	type V,
	varied,
	zigzag,
} from "./flowshapes.js";

type Closed = RingsShape | PathShape | WaveShape | FallShape | SwellShape;

/** Every facet of a net of `rows` by `cols`, `across` points to a row, those `gap` says of left out. */
function facets(
	points: Float64Array,
	rows: number,
	cols: number,
	across: number,
	gap: (j: number) => boolean = () => false,
): V[][] {
	const at = (i: number, j: number) => {
		const o = (i * across + j) * 3;
		return [points[o], points[o + 1], points[o + 2]];
	};
	const out: V[][] = [];
	for (let i = 0; i < rows; i++)
		for (let j = 0; j < cols; j++)
			if (!gap(j)) out.push(...halved(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)));
	return out;
}

/** The surface a shape's pieces stand for, as triangles: the cloth between its rings, the ribbon along its line, or its water. */
function surfaceOf(f: Closed): V[][] {
	if (f.type === "wave") {
		const { points, stations, across } = f.made === 2 ? breakerNet(f) : waveNet(f);
		return facets(points, stations - 1, across - 1, across);
	}
	if (f.type === "fall") {
		const { points, rows, strands } = fallNet(f);
		// From one strand to the next there may be a gap, and is meant to be.
		return facets(points, rows, strands * 3 - 1, strands * 3, (j) => j % 3 === 2);
	}
	if (f.type === "swell") {
		const { points, side } = swellNet(f);
		return facets(points, side - 1, side - 1, side);
	}
	if (f.type === "path")
		return pathStrands(f).flatMap(({ edges, bends, flat, length: long }) =>
			long.flatMap((l, i) => {
				const [a, b] = bends && !flat?.[i] ? [bends[i], bends[i + 1]] : [edges[i], edges[i + 1]];
				return l > 0 ? a.slice(1).flatMap((_, k) => halved(a[k], a[k + 1], b[k + 1], b[k])) : [];
			}),
		);
	const { points, n, rows } = ringNet(f);
	const at = (i: number, k: number) => {
		const o = (i * n + (k % n)) * 3;
		return [points[o], points[o + 1], points[o + 2]];
	};
	const out: V[][] = [];
	for (let i = 0; i < rows; i++)
		for (let k = 0; k < n; k++)
			out.push(...halved(at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), at(i, k)));
	return out;
}

const areaOf = ([a, b, c]: V[]) => length(cross(sub(b, a), sub(c, a))) / 2;

/** Where a ray meets a triangle, or 0. */
function meets([a, b, c]: V[], eye: V, way: V): number {
	const e = sub(b, a);
	const f = sub(c, a);
	const p = cross(way, f);
	const q = dot(e, p);
	if (Math.abs(q) < 1e-9) return 0;
	const s = sub(eye, a);
	const u = dot(s, p) / q;
	if (u < 0 || u > 1) return 0;
	const r = cross(s, e);
	const v = dot(way, r) / q;
	return v < 0 || u + v > 1 ? 0 : dot(f, r) / q;
}

interface Found {
	/** Points of the surface looked at, and those inside no piece. */
	points: number;
	bare: number;
	/** Rays, and those that met nothing until well past the surface, or a little past it. */
	rays: number;
	holes: number;
	pockets: number;
	pieces: number;
	wedges: number;
}

const nothing = (): Found => ({
	points: 0,
	bare: 0,
	rays: 0,
	holes: 0,
	pockets: 0,
	pieces: 0,
	wedges: 0,
});

/** How far past the surface is a hole, and how far a pocket. */
const HOLE = 1.2;
const POCKET = 0.22;

function look(f: Closed, seed: number, into: Found, points = 500, rays = 60): void {
	const surface = surfaceOf(f);
	const pieces = shapePieces(f);
	const reach = pieces.map((q) => length(q.s) / 2 + 0.01);
	let sum = 0;
	const sums = surface.map((t) => (sum += areaOf(t)));
	const r = random(seed + 1);
	into.pieces += pieces.length;
	into.wedges += pieces.filter((q) => q.g === 1).length;
	for (let k = 0; k < points; k++) {
		const pick = r() * sum;
		const t =
			surface[
				Math.max(
					0,
					sums.findIndex((s) => s >= pick),
				)
			];
		let u = r();
		let v = r();
		if (u + v > 1) {
			u = 1 - u;
			v = 1 - v;
		}
		const e = sub(t[1], t[0]);
		const g = sub(t[2], t[0]);
		const p = add(add(t[0], e, u), g, v);
		into.points++;
		if (!pieces.some((q, i) => length(sub(q.p, p)) <= reach[i] && holds(q, p, 0.003))) into.bare++;
		if (k >= rays) continue;
		const out = unit(cross(e, g));
		if (length(cross(e, g)) < 1e-6) continue;
		const side = r() < 0.5 ? 1 : -1;
		const way = unit(out.map((x) => -x * side + (r() * 2 - 1) * 0.55));
		const eye = add(p, way, -3);
		// Another part of the surface may be in front of this one: it is what should be met first.
		let first = 3;
		let facing = out;
		for (const w of surface) {
			const at = meets(w, eye, way);
			if (at > 0.02 && at < first - 1e-6) {
				first = at;
				facing = unit(cross(sub(w[1], w[0]), sub(w[2], w[0])));
			}
		}
		let met = Number.POSITIVE_INFINITY;
		pieces.forEach((q, i) => {
			if (length(sub(q.p, p)) > reach[i] + 3.5) return;
			const span = through(q, eye, way);
			if (span && span[1] > 0) met = Math.min(met, Math.max(span[0], 0));
		});
		const past = (met - first) * Math.max(0.3, Math.abs(dot(way, facing)));
		into.rays++;
		if (past > HOLE) into.holes++;
		else if (past > POCKET) into.pockets++;
	}
}

const closed = (found: Found) => {
	expect(found.points).toBeGreaterThan(1000);
	expect({ bare: found.bare, holes: found.holes, pockets: found.pockets }).toEqual({
		bare: 0,
		holes: 0,
		pockets: 0,
	});
};
const MANY = 120;

describe("cloth between rings shows nothing through it", () => {
	it.each(["plates", "fitted", "loose"] as const)("laid as %s", (skin) => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++) look(someRings(seed, { skin }), seed, found);
		closed(found);
	});
	it("nor with curves, their spreads included", () => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++)
			look(varied(someRings(seed, { skin: seed % 3 ? "plates" : "fitted" }), seed), seed, found);
		closed(found);
	});
	it("nor with rings turned and tilted out of level", () => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++)
			look(posed(someRings(seed, { skin: seed % 3 ? "plates" : "fitted" }), seed), seed, found);
		closed(found);
	});
	it("whose rings do not cut through each other, however far one is tilted", () => {
		const ring = (y: number, tilt?: [number, number]) => ({
			y,
			rx: 3,
			rz: 3,
			x: 0,
			z: 0,
			...(tilt ? { tilt } : {}),
		});
		const { s } = someRings(0, { turn: 0, fold: 0, rows: 12, sides: 10 });
		for (const tilt of [10, 25, 50, 80]) {
			const f = tidy({
				type: "rings",
				rings: [ring(6), ring(4.5, [tilt, tilt / 2]), ring(3), ring(0)],
				s,
			});
			const { points, n, rows } = ringNet(f);
			// Down every column of its cloth it only goes down.
			for (let k = 0; k < n; k++)
				for (let i = 0; i < rows; i++)
					expect(points[((i + 1) * n + k) * 3 + 1]).toBeLessThan(points[(i * n + k) * 3 + 1]);
			// The middle one is on row four; its height goes from side to side as far as it is let.
			const heights = Array.from({ length: n }, (_, k) => points[(4 * n + k) * 3 + 1]);
			const lean = Math.asin((Math.max(...heights) - Math.min(...heights)) / 6) * (180 / Math.PI);
			if (tilt === 10) expect(lean).toBeCloseTo(Math.hypot(10, 5), 0);
			else expect(lean).toBeGreaterThan(10);
		}
	});
	it("nor drawn to a point, or flat", () => {
		const found = nothing();
		const ring = (y: number, rx: number) => ({ y, rx, rz: rx, x: 0, z: 0 });
		const { s } = someRings(0, { tip: 0, thick: 0.3 });
		for (const rings of [
			[ring(8, 0), ring(4, 3), ring(0, 0)],
			[ring(0, 1), ring(0, 6)],
			[ring(0.4, 0), ring(0, 8)],
		])
			for (const turn of [0, 90, -180])
				look(tidy({ type: "rings", rings, s: { ...s, turn } }), 1, found);
		closed(found);
	});
	it("in few pieces: a flat side is one, not four", () => {
		const ring = (y: number) => ({
			y,
			rx: 3,
			rz: 3,
			x: 0,
			z: 0,
			o: { kind: "square" as const },
		});
		const { s } = someRings(0);
		const box = (skin: "plates" | "fitted") =>
			shapePieces(
				tidy({
					type: "rings",
					rings: [ring(8), ring(0)],
					s: { ...s, skin, sides: 4, rows: 4, turn: 0, fold: 0, tip: 0, thick: 0.3 },
				}),
			);
		for (const skin of ["plates", "fitted"] as const) {
			expect(box(skin)).toHaveLength(32);
			expect(box(skin).every((q) => q.g === 0)).toBe(true);
		}
	});
});

describe("water shows nothing through it", () => {
	it("in waves, however they lean, curl and die away", () => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++) look(someWave(seed), seed, found);
		closed(found);
	});
	it("in waves as they are made now, however finely they are cut", () => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++)
			look(someBreaker(seed, { detail: (seed % 11) / 10 }), seed, found, 60);
		// A piece may lie a hundredth of the wave's height beside its surface: a point there is in none, and nothing shows through.
		expect(found.rays).toBeGreaterThan(5000);
		expect(found.holes).toBe(0);
		// Few enough pieces, and four corners off a plane are parted here the one way and there the other.
		expect(found.pockets).toBeLessThan(5);
	});
	it("falling, but between strands that part", () => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++) look(someFall(seed), seed, found);
		closed(found);
	});
	it("in a swell, to its very edge", () => {
		const found = nothing();
		for (let seed = 0; seed < 40; seed++) look(someSwell(seed), seed, found);
		closed(found);
	});
});

describe("what is seen through", () => {
	/** Shapes in one skin, as clear ones are. */
	const clear: ((seed: number) => Closed)[] = [
		(seed) => someRings(seed, { transparency: 0.4 }),
		(seed) => somePath(seed, { transparency: 0.4, locks: 1 }),
		(seed) => someLoop(seed, { transparency: 0.4, locks: 1 }),
		(seed) => someFall(seed, { transparency: 0.4, splash: 0, ripples: 0 }),
		(seed) => someSwell(seed, { transparency: 0.4 }),
		(seed) => someWave(seed, { transparency: 0.4, claws: 0, lines: 0, drops: 0 }),
	];
	it("has one piece at each place, and none behind another", () => {
		for (const [kind, make] of clear.entries()) {
			let more = 0;
			let looked = 0;
			for (let seed = 0; seed < 30; seed++) {
				const f = make(seed);
				const pieces = shapePieces(f);
				expect(pieces.every((q) => !q.lining && Math.min(...q.s) < 0.16)).toBe(true);
				const r = random(seed);
				const surface = surfaceOf(f);
				for (let k = 0; k < 60; k++) {
					// Away from its edges, where two that meet on a fold share a corner.
					const [a, b, c] = surface[Math.floor(r() * surface.length)];
					const u = 0.2 + r() * 0.2;
					const v = 0.2 + r() * 0.2;
					if (areaOf([a, b, c]) < 0.4) continue;
					const p = add(add(a, sub(b, a), u), sub(c, a), v);
					looked++;
					if (pieces.filter((q) => holds(q, p, -1e-4)).length > 1) more++;
				}
			}
			expect(looked).toBeGreaterThan(300);
			// A surface may go through itself, on the inside of a tight bend; that is not a piece too many.
			// And the two sides of a wave's lip come together at its edge.
			expect([kind, more / looked < (kind === 5 ? 0.06 : 0.03)]).toEqual([kind, true]);
		}
	});
	it("is as whole as what is not", () => {
		const found = nothing();
		for (const make of clear)
			for (let seed = 0; seed < 25; seed++) look(make(seed), seed, found, 300, 40);
		closed(found);
	});
});

describe("a ribbon shows nothing through it", () => {
	const all = (make: (seed: number) => PathShape) => {
		const found = nothing();
		for (let seed = 0; seed < MANY; seed++) look(make(seed), seed, found, 300, 40);
		closed(found);
	};
	it("wandering, twisted, tipped and in locks", () => all((seed) => somePath(seed)));
	it("round corners as sharp as they come", () => all((seed) => zigzag(seed)));
	it("closed on itself, at the seam too", () => all((seed) => someLoop(seed)));
	it("with curves, their spreads included", () => {
		all((seed) => varied(seed % 2 ? somePath(seed) : zigzag(seed), seed));
		all((seed) => varied(someLoop(seed), seed));
	});
	it("with points rolled, leant, widened and thickened each their own way", () => {
		all((seed) => posed(seed % 2 ? somePath(seed) : zigzag(seed), seed));
		all((seed) => posed(someLoop(seed), seed));
	});
	it("thinning towards its ends, its pieces longer and shorter, and straying", () => {
		all((seed) => tapered(seed % 2 ? somePath(seed) : zigzag(seed), seed));
		all((seed) => tapered(varied(seed % 3 ? somePath(seed) : someLoop(seed), seed), seed));
	});
	it("bent across its width, more and less along it", () => {
		all((seed) => {
			const f = seed % 3 ? somePath(seed) : seed % 2 ? someLoop(seed) : zigzag(seed);
			const r = random(seed + 8);
			const bow = () => (r() - 0.35) * 0.6;
			return tidy({
				...f,
				pts: f.pts.map((q) => (r() < 0.6 ? { ...q, bow: bow() } : q)),
				s: { ...f.s, ...(seed % 4 ? {} : { bow: bow() }) },
			});
		});
	});
	it("of strands", () => all((seed) => somePath(seed, { strands: 2 + (seed % 3), locks: 1 })));
});

describe("round pieces", () => {
	const lines = (seed: number, style: Partial<PathStyle>) => {
		const f = [zigzag, someLoop, somePath][seed % 3](seed, { shape: "round", ...style });
		return seed % 4 ? f : varied(f, seed);
	};

	it.each([1, 2, 3, 4, 6])("meet round every bend, in a rope of %i", (strands) => {
		let looked = 0;
		let bare = 0;
		for (let seed = 0; seed < 90; seed++) {
			const f = lines(seed, { strands, locks: 1 });
			const pieces = shapePieces(f);
			const r = random(seed);
			for (const s of pathStrands(f)) {
				const n = s.width.length;
				for (let k = 0; k < 40; k++) {
					const i = Math.floor(r() * n);
					const j = i + 1 < n ? i + 1 : s.loop ? 0 : -1;
					if (j < 0 || !s.length[i] || !s.length[j]) continue;
					const way = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1];
					const out = (q: number) =>
						unit(
							sub(
								way,
								s.along[q].map((v) => v * dot(way, s.along[q])),
							),
						);
					// On the outside of the bend, as round as the thinner of the two.
					const at = unit(mix(out(i), out(j), r()));
					const p = add(s.joints[i + 1], at, (Math.min(s.width[i], s.width[j]) / 2) * 0.985);
					looked++;
					if (!pieces.some((q) => holds(q, p, 0.003))) bare++;
				}
			}
		}
		expect(looked).toBeGreaterThan(1500);
		expect(bare).toBe(0);
	});
	it("are laid so close that a rope of them has no way through, and is as wide as it says", () => {
		for (const strands of [2, 3, 4, 5, 6]) {
			const pts = Array.from({ length: 8 }, (_, i) => {
				const a = (i / 8) * 2 * Math.PI;
				return { p: [Math.sin(a) * 5, 5, Math.cos(a) * 5] as [number, number, number] };
			});
			const f = tidy({
				...someLoop(1, { shape: "round", strands, wind: 2, twist: 0, locks: 1 }),
				pts,
			});
			f.s.w0 = 1.2;
			f.s.w1 = 1.2;
			const pieces = shapePieces(f);
			const r = random(strands);
			for (let k = 0; k < 400; k++) {
				const a = r() * 2 * Math.PI;
				const c = [Math.sin(a) * 5, 5, Math.cos(a) * 5];
				const way = unit(
					cross([Math.cos(a), 0, -Math.sin(a)], [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]),
				);
				let met = 9;
				for (const q of pieces) {
					const span = through(q, add(c, way, -2), way);
					if (span && span[0] > 0) met = Math.min(met, span[0]);
				}
				// It is met between the outside of the rope and its middle.
				expect(met).toBeGreaterThan(2 - 0.6 - 0.12);
				expect(met).toBeLessThan(2);
			}
		}
	});
	it("touch, as beads, and fill the line", () => {
		for (let seed = 0; seed < 90; seed++) {
			const f = seed % 2 ? someLoop(seed, { shape: "bead" }) : somePath(seed, { shape: "bead" });
			const beads = shapePieces(tidy({ ...f, s: { ...f.s, locks: 1 } }));
			expect(beads.every((q) => q.g === 3)).toBe(true);
			if (f.closed) expect(beads.length % 2).toBe(0);
			beads.forEach((q, i) => {
				const next: FlowPiece | undefined = beads[i + 1] ?? (f.closed ? beads[0] : undefined);
				if (next) expect(length(sub(q.p, next.p))).toBeLessThan((q.s[0] + next.s[0]) / 2 + 1e-4);
			});
		}
	});
});

describe("a closed path", () => {
	it("has an even number of pieces, evenly apart, and none twice", () => {
		for (let seed = 0; seed < 60; seed++) {
			const f = someLoop(seed, { shape: seed % 2 ? "round" : "plate", locks: 1 });
			for (const q of f.pts) q.sharp = undefined;
			for (const s of pathStrands(f)) {
				expect(s.loop).toBe(true);
				expect(s.width.length % 2).toBe(0);
				expect(length(sub(s.joints[0], s.joints[s.width.length]))).toBeLessThan(1e-6);
				expect(Math.min(...s.length)).toBeGreaterThan(Math.max(...s.length) * 0.5);
			}
		}
	});
	it("meets itself: its width, its colour and its turning", () => {
		/** Degrees from one piece to the next about the line, the bend between them taken out; a square rope's to the nearest quarter. */
		const roll = (a: FlowPiece, b: FlowPiece, whole: number) => {
			const k = cross(a.y, b.y);
			const across = add(add(a.x, cross(k, a.x)), cross(k, cross(k, a.x)), 1 / (1 + dot(a.y, b.y)));
			const off = Math.atan2(dot(cross(across, b.x), b.y), dot(across, b.x)) * (180 / Math.PI);
			return off - Math.round(off / whole) * whole;
		};
		for (let seed = 0; seed < 40; seed++) {
			const f = someLoop(seed, { locks: 1, close: false, tip: 0, piece: 0.5, wavy: false });
			for (const q of f.pts) q.sharp = undefined;
			for (const shape of ["plate", "rope"] as const) {
				const pieces = shapePieces(tidy({ ...f, s: { ...f.s, shape } }));
				const n = pieces.length;
				const all = pieces.map((q, i) => {
					const next = pieces[(i + 1) % n];
					return {
						roll: roll(q, next, shape === "rope" ? 90 : 360),
						wide: Math.abs(q.s[0] - next.s[0]),
						dye: Math.abs(q.c[0] * (i % 2 ? 0.88 : 1) - next.c[0] * (i % 2 ? 1 : 0.88)),
					};
				});
				expect(Math.abs(all[n - 1].roll - all[1].roll)).toBeLessThan(0.5);
				for (const key of ["wide", "dye"] as const)
					expect(all[n - 1][key]).toBeLessThan(
						Math.max(...all.slice(0, -1).map((s) => s[key])) + 0.01,
					);
			}
		}
	});
});
