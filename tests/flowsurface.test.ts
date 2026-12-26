/**
 * Things on a shape (src/core/flow/surface.ts): a spot is on the pieces that
 * are drawn, stays the same spot when the shape is changed, and what stands
 * there is moved with it as a rigid thing.
 */

import { describe, expect, it } from "vitest";
import {
	type FlowShape,
	type PathShape,
	type RingsShape,
	readAddress,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import {
	addressOf,
	carrier,
	carry,
	drawnOn,
	type Frame,
	layOn,
	type SurfaceAddress,
	surfaceAt,
	surfaceOf,
} from "../src/core/flow/surface.js";
import { flipShape, moveShape, sizeShape, spinShape } from "../src/core/flow/transform.js";
import {
	add,
	cross,
	dot,
	holds,
	length,
	random,
	someLoop,
	somePath,
	someRings,
	sub,
	tidy,
	varied,
} from "./flowshapes.js";

const blocks = tidy({
	type: "blocks",
	blocks: [
		{ p: [0, 3, 0], s: [2, 4, 3], c: "#336699", a: 20 },
		{ p: [5, 3, 0], s: [2, 1, 1], c: "#ffffff" },
	],
} satisfies FlowShape);

const SHAPES: [string, FlowShape][] = [
	["rings", someRings(3)],
	["rings, fitted, with curves", varied(someRings(6, { skin: "fitted" }), 6)],
	["rings, tipped far out", someRings(11, { tip: 25, overlap: 0.4 })],
	["a path of plates", somePath(4, { locks: 1 })],
	["a path of plates in locks", somePath(5, { locks: 4 })],
	["a loop of plates", someLoop(6)],
	["a rope of strands", someLoop(3, { shape: "round", strands: 3, locks: 1 })],
	["beads", somePath(2, { shape: "bead", locks: 1 })],
	["fins", somePath(3, { shape: "fin", locks: 1 })],
	["a square rope", somePath(8, { shape: "rope", locks: 1 })],
	["scales", someLoop(9, { shape: "scale", locks: 1 })],
	["blocks", blocks],
].map(([name, f]) => [
	name as string,
	tidy(moveShape(spinShape(f as FlowShape, [1, 2, 0.3], 35, [0, 0, 0]), [40, 3, -20])),
]);

/** Spots all over a shape. */
function spots(f: FlowShape, n: number, seed = 1): SurfaceAddress[] {
	const r = random(seed);
	const surface = surfaceOf(f);
	const pieces = shapePieces(f);
	const out: SurfaceAddress[] = [];
	for (let k = 0; out.length < n && k < n * 20; k++) {
		const q = pieces[Math.floor(r() * pieces.length)];
		const found = surface.find(add(q.p, [r() - 0.5, r() - 0.5, r() - 0.5], 2) as Vec);
		if (found) out.push(found.address);
	}
	expect(out.length).toBe(n);
	return out;
}

/** A thing standing on each spot, off it a little and leaning. */
function things(f: FlowShape, n: number, seed = 1): Frame[] {
	const r = random(seed + 5);
	const surface = surfaceOf(f);
	return spots(f, n, seed).map((address) => {
		const spot = surface.at(address) as Frame;
		const lean = spinShape(
			{ ...blocks, o: spot.o, r: spot.r },
			[r() - 0.5, r() - 0.5, r() - 0.5],
			r() * 60,
			spot.o,
		);
		return { o: add(spot.o, spot.r[1], r() * 1.2) as Vec, r: lean.r as Frame["r"] };
	});
}

const apart = (a: Frame, b: Frame) =>
	Math.max(length(sub(a.o, b.o)), ...a.r.map((axis, i) => length(sub(axis, b.r[i]))));
const square = ({ r: [x, y, z] }: Frame) =>
	Math.max(Math.abs(length(x) - 1), Math.abs(length(y) - 1), length(sub(cross(y, z), x)));

describe.each(SHAPES)("a spot on %s", (_, f) => {
	const at = spots(f, 60);

	it("is on the pieces that are drawn, and stands out of them", () => {
		const surface = surfaceOf(f);
		const pieces = shapePieces(f);
		let clear = 0;
		for (const address of at) {
			const spot = surface.at(address);
			if (!spot) throw new Error("no spot");
			expect(spot.lost).toBeUndefined();
			expect(square(spot)).toBeLessThan(1e-5);
			// On the outside of a piece: in one a hair further in, and out of that one a hair further out.
			const under = pieces.filter((q) => holds(q, add(spot.o, spot.r[1], -0.004), 1e-3));
			expect(under.length).toBeGreaterThan(0);
			const over = add(spot.o, spot.r[1], 0.01);
			if (under.some((q) => !holds(q, over, 0))) clear++;
		}
		expect(clear).toBe(at.length);
	});
	it("is found again from where it is", () => {
		const surface = surfaceOf(f);
		for (const address of at) {
			const spot = surface.at(address) as Frame;
			const found = surface.find(spot.o, spot.r[1]);
			if (!found) throw new Error("not found");
			expect(found.far).toBeLessThan(1.2);
			// Whatever spot it was taken to be nearest to, the thing is put back where it was.
			const [put] = carry(f, f, [spot]);
			expect(apart(put, spot)).toBeLessThan(1e-6);
		}
	});
	it("keeps what stands on it where it was, when nothing was changed", () => {
		const all = things(f, 40);
		carry(f, f, all).forEach((put, i) => {
			expect(put.loose).toBeUndefined();
			expect(put.lost).toBeUndefined();
			expect(apart(put, all[i])).toBeLessThan(1e-4);
		});
	});
	it("goes with the whole shape moved and turned", () => {
		const all = things(f, 40);
		const go = <F extends FlowShape>(one: F) =>
			moveShape(spinShape(one, [0.3, 1, -0.5], 77, [1, 2, 3]), [10, -5, 60]);
		const put = carry(f, go(f), all);
		all.forEach((thing, i) => {
			const as = go({ ...blocks, o: thing.o, r: thing.r });
			expect(apart(put[i], { o: as.o as Vec, r: as.r as Frame["r"] })).toBeLessThan(1e-4);
		});
	});
	it("is an address that goes through JSON", () => {
		const surface = surfaceOf(f);
		for (const address of at) {
			const read = readAddress(JSON.parse(JSON.stringify(address)));
			expect(read?.on).toBe(f.type);
			const [a, b] = [surface.at(address), surface.at(read as SurfaceAddress)];
			expect(length(sub((a as Frame).o, (b as Frame).o))).toBeLessThan(1e-3);
		}
		expect(readAddress({ on: "cube" })).toBeNull();
	});
});

describe("what stands on a skirt", () => {
	const ring = (y: number, rx: number) => ({ y, rx, rz: rx, x: 0, z: 0 });
	const skirt = (
		over: Partial<RingsShape["s"]> = {},
		rings = [ring(10, 2), ring(5, 3), ring(0, 5)],
	) =>
		tidy({
			type: "rings",
			rings,
			s: {
				...someRings(1).s,
				sides: 12,
				rows: 10,
				fold: 0,
				turn: 0,
				tip: 0,
				thick: 0.3,
				overlap: 0.1,
				skin: "plates",
				...over,
			},
		} satisfies FlowShape);
	const f = skirt();
	/** Things round it, a quarter of the way round from its front, at some heights. */
	const front = [8, 6, 2].map((y) => {
		const found = addressOf(f, [6, y, 0]);
		return (surfaceAt(f, found?.address as SurfaceAddress) as Frame) ?? null;
	});
	const round = ({ o }: Frame) => Math.atan2(o[0], o[2]) * (180 / Math.PI);
	const far = ({ o }: Frame) => Math.hypot(o[0], o[2]);

	it("goes out as it is widened, and stays at its height and its side", () => {
		const wide = skirt({}, [ring(10, 4), ring(5, 6), ring(0, 10)]);
		carry(f, wide, front).forEach((put, i) => {
			expect(far(put) / far(front[i])).toBeGreaterThan(1.85);
			expect(far(put) / far(front[i])).toBeLessThan(2.05);
			expect(put.o[1]).toBeCloseTo(front[i].o[1], 1);
			expect(Math.abs(round(put) - 90)).toBeLessThan(2);
		});
	});
	it("goes in and out with folds", () => {
		const folded = skirt({ fold: 0.3 });
		const pieces = shapePieces(folded);
		for (const put of carry(f, folded, front))
			expect(pieces.some((q) => holds(q, add(put.o, put.r[1], -0.01), 0.01))).toBe(true);
	});
	it("goes round as it is turned, more the lower it is", () => {
		const turned = carry(f, skirt({ turn: 90 }), front);
		turned.forEach((put, i) => {
			const h = (10 - front[i].o[1]) / 10;
			expect(Math.abs(round(put) - (90 + 90 * h * h))).toBeLessThan(4);
		});
	});
	it("stays where it is when a ring is put in, or its folds are counted anew", () => {
		const more = skirt({}, [ring(10, 2), ring(7.5, 2.4), ring(5, 3), ring(0, 5)]);
		carry(f, more, front).forEach((put, i) => {
			expect(length(sub(put.o, front[i].o))).toBeLessThan(0.35);
			expect(put.lost).toBeUndefined();
		});
		for (const put of carry(f, skirt({ sides: 20, rows: 17 }), front).entries())
			expect(length(sub(put[1].o, front[put[0]].o))).toBeLessThan(0.3);
	});
	it("is at the hem, and said to be lost, where its part of it is cut off", () => {
		const short = skirt({}, [ring(10, 2), ring(5, 3)]);
		const put = carry(f, short, front);
		expect(put.map((one) => !!one.lost)).toEqual([false, false, true]);
		expect(put[2].o[1]).toBeCloseTo(5, 1);
		expect(length(sub(put[0].o, front[0].o))).toBeLessThan(0.6);
	});
	it("comes back to where it was when the change is taken back", () => {
		const other = skirt({ fold: 0.2, turn: 60, sides: 9 }, [ring(12, 3), ring(4, 6), ring(0, 7)]);
		const held = carrier(f, front);
		held(other);
		held(f).forEach((put, i) => expect(apart(put, front[i])).toBeLessThan(1e-6));
		// Even where it is taken hold of anew in between, within a hair.
		carry(other, f, carry(f, other, front)).forEach((put, i) => {
			expect(length(sub(put.o, front[i].o))).toBeLessThan(0.02);
		});
	});
	it("does not take what is far off, but for going with the whole", () => {
		const lamp: Frame = {
			o: [30, 5, 0],
			r: [
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, 1],
			],
		};
		expect(addressOf(f, lamp.o)).toBeNull();
		expect(carry(f, skirt({ turn: 90 }), [lamp])).toEqual([{ ...lamp, loose: true }]);
		const [put] = carry(f, moveShape(f, [1, 2, 3]), [lamp]);
		expect(put.o).toEqual([31, 7, 3]);
	});
});

describe("what stands on a path", () => {
	const f = somePath(4, { locks: 1, twist: 0, tip: 0, wavy: false });

	it("stays by the points it is between when others are moved", () => {
		const all = things(f, 60);
		const last = f.pts.length - 1;
		const far = {
			...f,
			pts: f.pts.map((q, i) => (i === last ? { ...q, p: add(q.p, [3, 4, 0]) as Vec } : q)),
		};
		const surface = surfaceOf(f);
		const kept = carry(f, far as PathShape, all).filter((_, i) => {
			const address = surface.find(all[i].o)?.address;
			return address && address.v < last - 2;
		});
		expect(kept.length).toBeGreaterThan(10);
		const moved = carry(f, far as PathShape, all);
		all.forEach((thing, i) => {
			const v = surface.find(thing.o)?.address.v ?? last;
			// A plate or so either way, as they are counted anew along the longer line.
			if (v < last - 2) expect(length(sub(moved[i].o, thing.o))).toBeLessThan(1.1);
		});
	});
	it("stays on its spot when the line is drawn the other way", () => {
		const flat = somePath(4, { locks: 1, twist: 0, tip: 0, wavy: false, w0: 1, w1: 1, w2: 1 });
		flat.pts = flat.pts.map(({ p }) => ({ p: [p[0], p[1], 0] as Vec }));
		flat.face = [0, 0, 1];
		const back = { ...flat, pts: [...flat.pts].reverse() };
		const all = things(tidy(flat), 60);
		carry(tidy(flat), tidy(back), all).forEach((put, i) => {
			expect(length(sub(put.o, all[i].o))).toBeLessThan(0.35);
		});
	});
	it("is lost, at the end there is, where the line is cut short or its lock is gone", () => {
		const cut = { ...f, pts: f.pts.slice(0, -2) };
		const put = carry(f, cut, things(f, 80));
		expect(put.some((one) => one.lost)).toBe(true);
		expect(put.some((one) => !one.lost)).toBe(true);
		const locks = somePath(5, { locks: 4 });
		const on = {
			on: "path",
			part: [3, 0],
			v: 1,
			of: locks.pts.length,
			h: 0.3,
			u: 0.5,
			side: 1,
		} as const;
		expect(surfaceAt(locks, { ...on, part: [3, 0] })?.lost).toBeUndefined();
		expect(
			surfaceAt(tidy({ ...locks, s: { ...locks.s, locks: 2 } }), { ...on, part: [3, 0] })?.lost,
		).toBe(true);
		expect(surfaceAt(someRings(1), { ...on, part: [3, 0] })).toBeNull();
	});
	it("grows out with it, and is not mirrored itself", () => {
		const wide = sizeShape(f, [2, 2, 2], [0, 0, 0]);
		for (const put of carry(f, wide, things(f, 20))) expect(square(put)).toBeLessThan(1e-5);
		for (const put of carry(f, flipShape(f, [0, 0, 0]), things(f, 20)))
			expect(square(put)).toBeLessThan(1e-5);
	});
});

describe("a ribbon drawn on a skirt", () => {
	const skirt = tidy({
		...someRings(12, { skin: "fitted", sides: 9, fold: 0.05, turn: 30 }),
		rings: [
			{ y: 10, rx: 2, rz: 2, x: 0, z: 0 },
			{ y: 5, rx: 3, rz: 2.6, x: 0.3, z: 0 },
			{ y: 0, rx: 5, rz: 5, x: 0, z: 0 },
		],
		id: "skirt",
	});
	const at = Array.from({ length: 7 }, (_, i) => {
		const address: SurfaceAddress = {
			on: "rings",
			v: 0.4 + i * 0.12,
			of: skirt.rings.length,
			h: 0.5,
			u: i * 0.06,
			side: 1,
		};
		return surfaceAt(skirt, address) as Frame;
	});
	const path = tidy({
		...somePath(1, {
			locks: 1,
			tip: 0,
			twist: 0,
			wavy: false,
			thick: 0.15,
			piece: 0.8,
			close: true,
			w0: 0.5,
			w1: 0.5,
			w2: 0.5,
		}),
		pts: at.map(({ o, r }) => ({ p: add(o, r[1], 0.12) as Vec })),
	});
	const on = drawnOn(path, skirt, "skirt");

	it("keeps its points on it, facing as the cloth does", () => {
		expect(on.on?.shape).toBe("skirt");
		on.pts.forEach((q, i) => {
			expect(length(sub(q.p, path.pts[i].p))).toBeLessThan(2e-3);
			expect(dot(q.n as Vec, at[i].r[1])).toBeGreaterThan(0.8);
		});
		expect(readRecipe(JSON.stringify(on)).problem).toBeUndefined();
		expect(tidy(on).on).toEqual(on.on);
		expect(tidy(skirt).id).toBe("skirt");
	});
	it("is laid anew where the skirt goes", () => {
		const other = tidy({
			...skirt,
			rings: skirt.rings.map((ring) => ({ ...ring, rx: ring.rx * 1.6, rz: ring.rz * 1.6 })),
		});
		const { path: now, lost } = layOn(tidy(on), other);
		expect(lost).toBe(0);
		const surface = surfaceOf(other);
		for (const { p } of now.pts) expect(surface.find(p)?.far).toBeLessThan(0.3);
		expect(layOn(now, skirt).path.pts.map((q) => q.p.map((v) => Math.round(v * 100)))).toEqual(
			on.pts.map((q) => q.p.map((v) => Math.round(v * 100))),
		);
		// Its plates lie on the cloth, not through it.
		const plates = shapePieces({ ...now, on: undefined });
		const up = plates
			.filter((q) => q.g === 0 && !q.lining)
			.map((q) => {
				const found = surface.find(q.p, undefined, 3);
				const spot = found && surface.at(found.address);
				return spot ? Math.abs(dot(q.z, spot.r[1])) : 0;
			});
		expect(up.filter((v) => v > 0.8).length / up.length).toBeGreaterThan(0.8);
	});
	it("is left as it is where it lies on nothing", () => {
		expect(layOn(path, skirt)).toEqual({ path, lost: 0 });
	});
});
