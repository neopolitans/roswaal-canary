/**
 * A shape moved, turned, sized and mirrored about a point of the world. Each
 * answers a new shape and leaves the one it was given, so that a drag is
 * always worked out from how the shape was when it was taken hold of.
 *
 * A shape has a space of its own: moving and turning change where that is,
 * sizing and mirroring what is in it.
 */

import { RAD } from "./along.js";
import {
	type CurveStop,
	type FlowShape,
	type Grip,
	type Hang,
	type Hung,
	type Outline,
	type Parted,
	type PathShape,
	type PathStyle,
	type Placed,
	type RingsShape,
	readRecipe,
	type Seen,
	type Taper,
	type TaperEnd,
	type Vec,
	type WaterShape,
} from "./recipe.js";

type V = readonly number[];
const HERE: Vec = [0, 0, 0];
const UPRIGHT: [Vec, Vec, Vec] = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): Vec => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
/** `v` turned about the unit `k` by `angle`, right-handed. */
export function turned(v: V, k: V, angle: number): Vec {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const d = dot(k, v) * (1 - c);
	return [
		v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
		v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
		v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d,
	];
}

/** A shape's own axes in the world, one long each. */
export const shapeAxes = (f: Placed): [Vec, Vec, Vec] =>
	(f.r?.map(unit) as [Vec, Vec, Vec] | undefined) ?? UPRIGHT;

/** A point of a shape's own space in the world, and one of the world in a shape's own. */
export function outOf(f: Placed, p: V): Vec {
	const [x, y, z] = shapeAxes(f);
	const o = f.o ?? HERE;
	return [0, 1, 2].map((i) => o[i] + x[i] * p[0] + y[i] * p[1] + z[i] * p[2]) as Vec;
}
export function into(f: Placed, p: V): Vec {
	const o = f.o ?? HERE;
	const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
	return shapeAxes(f).map((axis) => dot(d, axis)) as Vec;
}

/** Every number of a shape rounded as its recipe has it: what a preview is drawn from. */
export const tidyShape = <F extends FlowShape>(f: F): F =>
	(readRecipe(f).shape as F | undefined) ?? f;

/** `f` moved by `by`. */
export const moveShape = <F extends FlowShape>(f: F, by: V): F => ({
	...f,
	o: [0, 1, 2].map((i) => (f.o ?? HERE)[i] + by[i]) as Vec,
});

/** `f` turned by `degrees` about the way `axis` through `about`, right-handed. */
export function spinShape<F extends FlowShape>(f: F, axis: V, degrees: number, about: V): F {
	const k = unit(axis);
	const o = f.o ?? HERE;
	const d = turned(
		[0, 1, 2].map((i) => o[i] - about[i]),
		k,
		degrees * RAD,
	);
	return {
		...f,
		o: d.map((v, i) => v + about[i]) as Vec,
		r: shapeAxes(f).map((v) => turned(v, k, degrees * RAD)) as [Vec, Vec, Vec],
	};
}

const timed = (stops: CurveStop[] | undefined, by: number): CurveStop[] | undefined =>
	stops?.map((q) => ({ ...q, v: q.v * by, ...(q.e ? { e: q.e * Math.abs(by) } : {}) }));

/** `curves` with each of `keys` it has times `by`. */
function scaled<C extends object>(curves: C | undefined, keys: readonly (keyof C)[], by: number) {
	if (!curves) return {};
	const next = { ...curves };
	for (const key of keys) {
		const stops = timed(next[key] as CurveStop[] | undefined, by);
		if (stops) next[key] = stops as C[keyof C];
	}
	return { curves: next };
}

/** Strands with how far across, out and along they are, and how they are turned, each times one of `by`, on a line `long` times as long. */
const partedAs = (
	{ of, long: was, strands }: Parted,
	by: readonly number[],
	long: number,
): Parted => ({
	of,
	long: was * long,
	strands: strands.map((all) => all.map((v, i) => (i % 5 ? v * by[(i % 5) - 1] || 0 : v))),
});

/** What holds a line up, each place of it where `at` has it and each way where `way` has it, `u` times as large. */
function hungAs(hung: Hung, at: (p: V) => Vec, way: (n: V) => Vec, u = 1): Hung {
	const grip = <G extends Grip>(one: G): G => ({
		...one,
		p: at(one.p),
		n: way(one.n),
		...(one.round
			? {
					round: {
						...one.round,
						o: at(one.round.o),
						a: way(one.round.a),
						n: way(one.round.n),
						s: one.round.s.map((v) => v * u) as [number, number],
					},
				}
			: {}),
	});
	const { tops, start, end, ties } = hung;
	return {
		...hung,
		...(tops
			? {
					tops: tops.map(({ p, n, under }) => ({
						p: at(p),
						...(n ? { n: way(n) } : {}),
						...(under ? { under: under * u } : {}),
					})),
				}
			: {}),
		...(start ? { start: grip(start) } : {}),
		...(end ? { end: grip(end) } : {}),
		...(ties ? { ties: ties.map((one) => ({ ...grip(one), e: at(one.e) })) } : {}),
	};
}
/** How it hangs, `u` times as large. How far it looks is as it was. */
export const hangSized = (hang: Hang, u: number, thick = u): Hang => ({
	...hang,
	long: hang.long * u,
	high: hang.high * u,
	thick: hang.thick * thick,
	size: hang.size * u,
});

/** Tapers `by` times as long, where they are in studs. */
function taperSized({ start, end }: Taper, by: number): Taper {
	const sized = (one: TaperEnd): TaperEnd => (one.studs ? { ...one, long: one.long * by } : one);
	return { start: sized(start), ...(end ? { end: sized(end) } : {}) };
}

/** `s` every way `u` times as large. */
function styleSized(s: PathStyle, u: number): PathStyle {
	return {
		...s,
		...scaled(s.curves, ["width", "thick"], u),
		piece: s.piece * u,
		w0: s.w0 * u,
		w1: s.w1 * u,
		w2: s.w2 * u,
		thick: s.thick * u,
		...(s.thick0 ? { thick0: s.thick0 * u } : {}),
		...(s.thick2 ? { thick2: s.thick2 * u } : {}),
		...(s.taper ? { taper: taperSized(s.taper, u) } : {}),
		spread: s.spread * u,
		curl: s.curl * u,
		...((s.strands ?? 1) > 1 || s.coil ? { wind: (s.wind ?? 2) / u } : {}),
		...(s.shift ? { shift: [s.shift[0] * u, s.shift[1] * u] } : {}),
		...(s.tips?.rise ? { tips: { ...s.tips, rise: s.tips.rise * u } } : {}),
		...(s.hang ? { hang: hangSized(s.hang, u) } : {}),
		...(s.also ? { also: s.also.map((one) => styleSized(one, u)) } : {}),
	};
}

/** `s` as it is in a mirror. */
function styleFlipped(s: PathStyle): PathStyle {
	return {
		...s,
		...scaled(s.curves, ["twist"], -1),
		twist: -s.twist || 0,
		...(s.tips?.turn ? { tips: { ...s.tips, turn: -s.tips.turn } } : {}),
		...((s.strands ?? 1) > 1 || s.coil ? { wind: -(s.wind ?? 2) } : {}),
		...(s.shift ? { shift: [-s.shift[0] || 0, s.shift[1]] } : {}),
		...(s.also ? { also: s.also.map(styleFlipped) } : {}),
	};
}

/**
 * `f` sized by `by` along its own three axes about `about`. Its pieces keep
 * their size, more or fewer of them, unless it is sized the same every way:
 * then they are too, and it looks as it did. To the last piece it is as it was
 * only with its `grain` times as much too, which is the caller's to say.
 */
export function sizeShape<F extends FlowShape>(f: F, by: V, about: V): F {
	const c = into(f, about);
	return seenWith(f, sized(f, by, about), (p) => p.map((v, i) => c[i] + (v - c[i]) * by[i]));
}
/** `next`, which is `f` with each place of its own space where `at` has it, with the camera it was made from there too. */
function seenWith<F extends FlowShape>(f: F, next: F, at: (p: V) => V): F {
	if (!f.seen) return next;
	const [eye, to] = [f.seen.slice(0, 3), f.seen.slice(3, 6)].map((p) =>
		into(next, outOf(f, at(p as number[]))),
	);
	return { ...next, seen: [...eye, ...to, ...f.seen.slice(6)] as Seen };
}
function sized<F extends FlowShape>(f: F, by: V, about: V): F {
	const c = into(f, about);
	const at = (p: V): Vec => [0, 1, 2].map((i) => c[i] + (p[i] - c[i]) * by[i]) as Vec;
	const same = Math.abs(by[0] - by[1]) + Math.abs(by[1] - by[2]) < 1e-6;
	const u = by[0];
	const piv = f.piv ? { piv: at(f.piv) } : {};
	const shape: FlowShape = f;
	if (shape.type === "path") {
		const { s } = shape;
		const next: PathShape = {
			...shape,
			...piv,
			...(shape.parted && same ? { parted: partedAs(shape.parted, [u, u, u, 1], u) } : {}),
			...(shape.hung
				? {
						hung: hungAs(
							shape.hung,
							at,
							(n) => unit(n.map((v, i) => v / (by[i] || 1))),
							same ? u : 1,
						),
					}
				: {}),
			pts: shape.pts.map((q) => ({
				...q,
				p: at(q.p),
			})),
			s: same ? styleSized(s, u) : s,
		};
		return next as F;
	}
	if (shape.type === "rings") {
		const { s } = shape;
		const next: RingsShape = {
			...shape,
			...piv,
			rings: shape.rings.map((ring) => {
				const [x, y, z] = at([ring.x, ring.y, ring.z]);
				// A ring turned about has its own ways across, and is sized by how far each of those is.
				const c = Math.cos((ring.turn ?? 0) * RAD);
				const d = Math.sin((ring.turn ?? 0) * RAD);
				return {
					...ring,
					x,
					y,
					z,
					rx: ring.rx * Math.hypot(c * by[0], d * by[2]),
					rz: ring.rz * Math.hypot(d * by[0], c * by[2]),
				};
			}),
			s: same ? { ...s, ...scaled(s.curves, ["thick"], u), thick: s.thick * u } : s,
		};
		return next as F;
	}
	if (shape.type !== "blocks") return { ...sizeWater(shape, by, at, same), ...piv } as F;
	return {
		...shape,
		...piv,
		blocks: shape.blocks.map((b) => ({
			...b,
			p: at(b.p),
			s: b.s.map((v, i) => v * by[i]) as Vec,
		})),
	} as F;
}

/** Each of `keys` of a style times `by`. */
const times = <S extends object>(s: S, keys: readonly (keyof S)[], by: number): S => {
	const next = { ...s };
	for (const key of keys) next[key] = ((next[key] as number) * by) as S[keyof S];
	return next;
};

/** Water sized `by` along its own axes, its points going where `at` says. What is high or falls goes by the height, and all the rest only where it is `same` every way. */
function sizeWater(shape: WaterShape, by: V, at: (p: V) => Vec, same: boolean): WaterShape {
	const u = by[0];
	if (shape.type === "swell") {
		const s = times(shape.s, ["high"], by[1]);
		return {
			...shape,
			// It lies about its own origin, so that is what moves.
			o: outOf(shape, at([0, 0, 0])),
			rx: shape.rx * by[0],
			rz: shape.rz * by[2],
			s: same ? times(s, ["long", "piece", "thick"], u) : s,
		};
	}
	const pts = shape.pts.map((q) => ({ ...q, p: at(q.p) }));
	if (shape.type === "sea")
		return { ...shape, pts, s: same ? times(shape.s, ["size", "thick"], u) : shape.s };
	if (shape.type === "foam")
		return { ...shape, pts, s: same ? times(shape.s, ["size", "thick"], u) : shape.s };
	if (shape.type === "ripples")
		return {
			...shape,
			pts,
			s: same ? times(shape.s, ["first", "gap", "width", "piece", "thick"], u) : shape.s,
		};
	if (shape.type === "wave") {
		const s = { ...times(shape.s, ["high"], by[1]), ...scaled(shape.s.curves, ["high"], by[1]) };
		if (!same) return { ...shape, pts, s };
		return {
			...shape,
			pts,
			s: {
				...times(s, ["base", "lip", "piece", "thick", "claw"], u),
				...(s.apart ? { apart: s.apart * u } : {}),
				...scaled(s.curves, ["base", "lip"], u),
			},
		};
	}
	const { way } = shape;
	const l = Math.hypot(way[0], way[2]) || 1;
	const out = Math.hypot((way[0] / l) * by[0], (way[2] / l) * by[2]);
	const across = Math.hypot((way[2] / l) * by[0], (way[0] / l) * by[2]);
	// It lands as much further out as it is made longer that way, whatever its height.
	const s = {
		...times(shape.s, ["drop"], by[1]),
		speed: (shape.s.speed * out * out) / Math.max(1e-6, by[1]),
		width: shape.s.width * across,
	};
	if (!same) return { ...shape, pts, s };
	return {
		...shape,
		pts,
		s: { ...times(s, ["run", "thick", "leap"], u), ...scaled(s.curves, ["thick"], u) },
	};
}

/** An outline seen in a mirror: one of its own has its points the other way round, its front the same one. */
function mirrored(o: Outline): Outline {
	const next: Outline = { ...o };
	if (o.rot) next.rot = -o.rot;
	if (o.kind === "own" && o.pts) {
		const n = o.pts.length;
		next.pts = o.pts.map((q) => ({ ...q, x: -q.x || 0 })).reverse();
		if (o.front !== undefined) next.front = n - 1 - o.front;
	}
	return next;
}

/** `f` mirrored along its own X, about `about`. */
export function flipShape<F extends FlowShape>(f: F, about: V): F {
	const c = into(f, about)[0];
	return seenWith(f, flipped(f, about), ([x, y, z]) => [2 * c - x, y, z]);
}
function flipped<F extends FlowShape>(f: F, about: V): F {
	const c = into(f, about)[0];
	const m = (x: number) => 2 * c - x;
	const piv = f.piv ? { piv: [m(f.piv[0]), f.piv[1], f.piv[2]] as Vec } : {};
	const shape: FlowShape = f;
	if (shape.type === "path") {
		const { s, face } = shape;
		return {
			...shape,
			...piv,
			pts: shape.pts.map((q) => ({
				...q,
				p: [m(q.p[0]), q.p[1], q.p[2]],
				...(q.n ? { n: [-q.n[0] || 0, q.n[1], q.n[2]] } : {}),
				...(q.roll ? { roll: -q.roll } : {}),
			})),
			...(shape.parted ? { parted: partedAs(shape.parted, [-1, 1, 1, -1], 1) } : {}),
			...(shape.hung
				? {
						hung: hungAs(
							shape.hung,
							(p) => [m(p[0]), p[1], p[2]],
							(n) => [-n[0] || 0, n[1], n[2]],
						),
					}
				: {}),
			face: [-face[0] || 0, face[1], face[2]],
			s: styleFlipped(s),
		} as F;
	}
	if (shape.type === "rings") {
		const { s } = shape;
		return {
			...shape,
			...piv,
			rings: shape.rings.map((ring) => ({
				...ring,
				x: m(ring.x),
				...(ring.turn ? { turn: -ring.turn } : {}),
				...(ring.tilt ? { tilt: [ring.tilt[0], -ring.tilt[1] || 0] as [number, number] } : {}),
				...(ring.o ? { o: mirrored(ring.o) } : {}),
			})),
			s: { ...s, ...scaled(s.curves, ["twist"], -1), turn: -s.turn || 0 },
		} as F;
	}
	if (shape.type !== "blocks") return { ...flipWater(shape, m), ...piv } as F;
	return {
		...shape,
		...piv,
		blocks: shape.blocks.map((b) => ({ ...b, p: [m(b.p[0]), b.p[1], b.p[2]] })),
	} as F;
}

/** Water mirrored along its own X, by `m`: a wave then breaks to its other side. */
function flipWater(shape: WaterShape, m: (x: number) => number): WaterShape {
	if (shape.type === "swell")
		return {
			...shape,
			o: outOf(shape, [m(0), 0, 0]),
			...(shape.edge ? { edge: mirrored(shape.edge) } : {}),
			s: { ...shape.s, way: -shape.s.way || 0 },
		};
	const pts = shape.pts.map((q) => ({ ...q, p: [m(q.p[0]), q.p[1], q.p[2]] as Vec }));
	if (shape.type === "ripples") return { ...shape, pts };
	if (shape.type === "sea")
		return { ...shape, pts, s: { ...shape.s, side: shape.s.side === "left" ? "right" : "left" } };
	if (shape.type === "foam")
		return { ...shape, pts, s: { ...shape.s, side: shape.s.side === "left" ? "right" : "left" } };
	if (shape.type === "fall")
		return { ...shape, pts, way: [-shape.way[0] || 0, shape.way[1], shape.way[2]] };
	return { ...shape, pts, s: { ...shape.s, breaks: shape.s.breaks === "left" ? "right" : "left" } };
}

/** What a shape is drawn from, in its own space: its points, its rings' middles or its blocks'. */
function drawnFrom(f: FlowShape): V[] {
	if (f.type === "rings") return f.rings.map((ring) => [ring.x, ring.y, ring.z]);
	if (f.type === "blocks") return f.blocks.map((b) => b.p);
	if (f.type === "swell") return [[0, 0, 0]];
	const pts = f.pts.map((q) => q.p);
	// And where water lands.
	return f.type === "fall" ? [...pts, [pts[0][0], pts[0][1] - f.s.drop, pts[0][2]]] : pts;
}

/** The middle of what a shape is drawn from, in its own space. */
export function shapeMiddle(f: FlowShape): Vec {
	const at = drawnFrom(f);
	return [0, 1, 2].map((i) => {
		let low = Number.POSITIVE_INFINITY;
		let high = Number.NEGATIVE_INFINITY;
		for (const p of at) {
			low = Math.min(low, p[i]);
			high = Math.max(high, p[i]);
		}
		return (low + high) / 2;
	}) as Vec;
}

/** What a shape turns and is sized about, in the world: where its pivot was put, else its middle. */
export const shapePivot = (f: FlowShape): Vec => outOf(f, f.piv ?? shapeMiddle(f));
