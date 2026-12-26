/**
 * Shapes for the flow tests: many at random but always the same for a seed,
 * and what their pieces are held to.
 */

import { readFileSync } from "node:fs";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import {
	type ColourStop,
	type CurveStop,
	type FlowShape,
	OUTLINE_KINDS,
	type Outline,
	type PathPoint,
	type PathShape,
	type PathStyle,
	type RingsShape,
	type RingsStyle,
	readRecipe,
} from "../src/core/flow/recipe.js";

export type V = readonly number[];
export const sub = (a: V, b: V): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V, b: V, k = 1): number[] => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): number[] => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V): number => Math.sqrt(dot(a, a));
export const unit = (a: V): number[] => {
	const l = length(a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: V, b: V, t: number): number[] => a.map((v, i) => v + (b[i] - v) * t);

/** Numbers from 0 to 1, the same ones for a seed. */
export function random(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The shape as its recipe has it: every test starts from one a reader has been over. */
export function tidy<F extends FlowShape>(f: F): F {
	const { shape, problem } = readRecipe(f);
	if (!shape) throw new Error(problem);
	return shape as F;
}

function outline(r: () => number): Outline {
	const kind = OUTLINE_KINDS[Math.floor(r() * OUTLINE_KINDS.length)];
	const o: Outline = { kind, rot: r() < 0.5 ? 0 : r() * 90 - 45 };
	if (kind === "square") o.corner = r() < 0.5 ? 0 : r() * 0.9;
	if (kind === "polygon") o.points = 3 + Math.floor(r() * 8);
	if (kind === "star" || kind === "flower") {
		o.points = 3 + Math.floor(r() * 6);
		o.inner = kind === "star" ? 0.35 + r() * 0.5 : 0.5 + r() * 0.4;
	}
	if (kind === "own") {
		const n = 4 + Math.floor(r() * 12);
		o.pts = Array.from({ length: n }, (_, i) => {
			const a = ((i + (r() - 0.5) * 0.5) / n) * 2 * Math.PI;
			const q = 0.6 + r() * 0.7;
			return { x: Math.sin(a) * q, z: Math.cos(a) * q, sharp: r() < 0.3 };
		});
		if (r() < 0.4) o.front = Math.floor(r() * n);
	}
	return o;
}

/** A stack of rings: offset, creased, folded, turned up to half way round, of any outline. */
export function someRings(seed: number, style: Partial<RingsStyle> = {}): RingsShape {
	const r = random(seed);
	const n = 2 + Math.floor(r() * 5);
	const tall = 4 + r() * 14;
	const shaped = r() < 0.75;
	return tidy({
		type: "rings",
		rings: Array.from({ length: n }, (_, i) => {
			const rx = 0.7 + r() * ((i / n) * 6 + 1.5);
			return {
				y: tall * (1 - i / (n - 1)),
				rx,
				rz: rx * (0.7 + r() * 0.5),
				x: r() < 0.5 ? 0 : (r() - 0.5) * 4,
				z: r() < 0.5 ? 0 : (r() - 0.5) * 4,
				sharp: r() < 0.2 && i > 0 && i < n - 1,
				...(shaped && r() < 0.6 ? { o: outline(r) } : {}),
			};
		}),
		s: {
			sides: 3 + Math.floor(r() * 14),
			rows: 3 + Math.floor(r() * 16),
			fold: r() < 0.3 ? 0 : r() * 0.35,
			turn: r() < 0.3 ? 0 : (r() * 2 - 1) * 180,
			overlap: r() * 0.45,
			tip: r() < 0.3 ? 0 : r() * 30 - 8,
			thick: 0.12 + r() * 0.6,
			skin: "plates",
			close: true,
			c1: "#ece7db",
			c2: "#2f6f88",
			...style,
		},
	});
}

function pathStyle(r: () => number, style: Partial<PathStyle>): PathStyle {
	return {
		piece: 0.4 + r() * 2,
		overlap: r() * 0.5,
		w0: 0.3 + r() * 2,
		w1: 0.4 + r() * 3,
		w2: 0.2 + r() * 2,
		twist: r() < 0.5 ? 0 : (r() * 2 - 1) * 400,
		wavy: r() < 0.3,
		tip: r() < 0.3 ? 0 : r() * 25 - 5,
		thick: 0.1 + r() * 0.5,
		locks: r() < 0.7 ? 1 : 2 + Math.floor(r() * 8),
		spread: r() * 5,
		curl: r(),
		shape: "plate",
		close: true,
		c1: "#e9e4d8",
		c2: "#4f8ea3",
		...style,
	};
}

const shapeOf = (
	r: () => number,
	pts: PathPoint[],
	style: Partial<PathStyle>,
	closed = false,
): PathShape =>
	tidy({
		type: "path",
		pts,
		...(closed ? { closed } : {}),
		face: r() < 0.5 ? [0, 0, 1] : [0, 1, 0],
		s: pathStyle(r, style),
	});

/** A line that wanders, some of its points sharp, pressed and leaned on. */
export function somePath(seed: number, style: Partial<PathStyle> = {}): PathShape {
	const r = random(seed + 7777);
	const n = 3 + Math.floor(r() * 7);
	const wild = 0.4 + r() * 1.6;
	let p = [0, 8, 0];
	let way = [r() - 0.5, r() - 0.5, r() - 0.5];
	const pts = Array.from({ length: n }, (_, i): PathPoint => {
		const point: PathPoint = {
			p: [p[0], p[1], p[2]],
			sharp: r() < 0.35 && i > 0 && i < n - 1,
			...(r() < 0.3 ? { w: 0.5 + r(), t: r() * 0.6 } : {}),
		};
		way = unit(way.map((v) => v + (r() - 0.5) * wild));
		p = add(p, way, 1.5 + r() * 5);
		return point;
	});
	return shapeOf(r, pts, style);
}

/** A line of corners nearly all sharp, up to turning straight back. */
export function zigzag(seed: number, style: Partial<PathStyle> = {}): PathShape {
	const r = random(seed + 555);
	const n = 4 + Math.floor(r() * 5);
	let p = [0, 5, 0];
	let a = r() * 6;
	const pts = Array.from({ length: n }, (_, i): PathPoint => {
		const point: PathPoint = { p: [p[0], p[1], p[2]], sharp: i > 0 && i < n - 1 && r() < 0.8 };
		a += (r() < 0.5 ? -1 : 1) * (1 + r() * 2.1);
		const s = 0.8 + r() * 4;
		p = add(p, [Math.sin(a) * s, Math.cos(a) * s, r() < 0.3 ? (r() - 0.5) * 3 : 0]);
		return point;
	});
	return shapeOf(r, pts, style);
}

/** A closed line round about, some of its points sharp. */
export function someLoop(seed: number, style: Partial<PathStyle> = {}): PathShape {
	const r = random(seed + 99);
	const n = 3 + Math.floor(r() * 8);
	const size = 2 + r() * 7;
	const pts = Array.from({ length: n }, (_, i): PathPoint => {
		const a = (i / n) * 2 * Math.PI;
		const q = size * (0.6 + r() * 0.7);
		return { p: [Math.sin(a) * q, 5 + (r() - 0.5) * 2, Math.cos(a) * q], sharp: r() < 0.2 };
	});
	return shapeOf(r, pts, style, true);
}

/** The same shape with its rings turned and tilted each its own way, or its points rolled, leant, widened and thickened. */
export function posed<F extends PathShape | RingsShape>(f: F, seed: number, most = 35): F {
	const r = random(seed + 63);
	const either = (v: number) => (r() * 2 - 1) * v;
	if (f.type === "rings")
		return tidy({
			...f,
			rings: f.rings.map((ring) => ({
				...ring,
				...(r() < 0.6 ? { turn: either(60) } : {}),
				...(r() < 0.7 ? { tilt: [either(most), either(most)] as [number, number] } : {}),
			})),
		});
	return tidy({
		...f,
		pts: f.pts.map((q) => ({
			...q,
			...(r() < 0.5 ? { roll: either(90) } : {}),
			...(r() < 0.5 ? { lean: either(25) } : {}),
			...(r() < 0.5 ? { w: 0.4 + r() * 1.6 } : {}),
			...(r() < 0.5 ? { thick: 0.4 + r() * 1.6 } : {}),
		})),
	});
}

/** The same shape with curves and colours of many stops, their spreads too. */
export function varied<F extends PathShape | RingsShape>(f: F, seed: number): F {
	const r = random(seed + 31);
	const times = (): number[] => {
		const t = [0, 1];
		const n = 2 + Math.floor(r() * 5);
		while (t.length < n) t.push(r());
		return t.sort((a, b) => a - b);
	};
	const stops = (low: number, high: number, e: number): CurveStop[] =>
		times().map((t) => ({ t, v: low + r() * (high - low), ...(r() < 0.6 ? { e: r() * e } : {}) }));
	const path = f.type === "path";
	const curves: Record<string, CurveStop[]> = {};
	if (r() < 0.7) curves.width = path ? stops(0.3, 3, 0.8) : stops(0.5, 1.6, 0.25);
	if (r() < 0.6) curves.twist = path ? stops(-300, 300, 40) : stops(-120, 120, 15);
	if (r() < 0.6) curves.tip = stops(-5, 20, 8);
	if (r() < 0.6) curves.thick = stops(0.12, 0.7, 0.15);
	if (!path && r() < 0.6) curves.fold = stops(0, 0.4, 0.1);
	const colours: ColourStop[] = times().map((t) => ({
		t,
		c: `#${Math.floor(r() * 0xffffff)
			.toString(16)
			.padStart(6, "0")}`,
	}));
	return tidy({ ...f, s: { ...f.s, curves, colours } } as F);
}

/** The same path with tapers of any length and shape, pieces of several lengths, and chance. */
export function tapered(f: PathShape, seed: number): PathShape {
	const r = random(seed + 404);
	const end = () =>
		r() < 0.5
			? { long: r() * 0.7, shape: r() }
			: { long: r() * 12, studs: true as const, shape: r() };
	return tidy({
		...f,
		seed: Math.floor(r() * 50),
		pts: f.pts.map((q) => ({ ...q, ...(r() < 0.3 ? { piece: 0.4 + r() * 2 } : {}) })),
		s: {
			...f.s,
			w0: r() * r() * 2,
			w2: r() * r() * 2,
			thick0: 0.05 + r() * 0.4,
			thick2: 0.05 + r() * 0.4,
			taper: { start: end(), ...(r() < 0.6 ? { end: end() } : {}) },
			strays: r() < 0.4 ? {} : { size: r() * 0.5, turn: r() * 60, place: r() * 0.6, colour: r() },
		},
	});
}

/** Whether `p` is inside a piece, with `near` allowed for rounding. */
export function holds(q: FlowPiece, p: V, near: number): boolean {
	const w = sub(p, q.p);
	if (q.g === 3) return length(w) <= q.s[0] / 2 + near;
	const x = dot(w, q.x);
	const y = dot(w, q.y);
	const z = dot(w, q.z);
	if (Math.abs(x) > q.s[0] / 2 + near) return false;
	if (q.g === 2) return Math.hypot(y, z) <= q.s[1] / 2 + near;
	return (
		Math.abs(y) <= q.s[1] / 2 + near &&
		Math.abs(z) <= q.s[2] / 2 + near &&
		(q.g === 0 || y / q.s[1] - z / q.s[2] <= near * (1 / q.s[1] + 1 / q.s[2]))
	);
}

/** Where a ray from `eye` goes into a piece and comes out of it, or null. */
export function through(q: FlowPiece, eye: V, way: V): [number, number] | null {
	const o = sub(eye, q.p);
	if (q.g === 3) {
		const b = dot(o, way);
		const h = b * b - (dot(o, o) - (q.s[0] / 2) ** 2);
		return h < 0 ? null : [-b - Math.sqrt(h), -b + Math.sqrt(h)];
	}
	const O = [dot(o, q.x), dot(o, q.y), dot(o, q.z)];
	const D = [dot(way, q.x), dot(way, q.y), dot(way, q.z)];
	let near = Number.NEGATIVE_INFINITY;
	let far = Number.POSITIVE_INFINITY;
	const cut = (from: number, by: number, most: number): boolean => {
		if (Math.abs(by) < 1e-9) return from <= most;
		const t = (most - from) / by;
		if (by < 0) near = Math.max(near, t);
		else far = Math.min(far, t);
		return true;
	};
	for (let i = 0; i < (q.g === 2 ? 1 : 3); i++)
		if (!cut(O[i], D[i], q.s[i] / 2) || !cut(-O[i], -D[i], q.s[i] / 2)) return null;
	if (q.g === 1 && !cut(O[1] / q.s[1] - O[2] / q.s[2], D[1] / q.s[1] - D[2] / q.s[2], 0))
		return null;
	if (q.g === 2) {
		const k = D[1] ** 2 + D[2] ** 2;
		const m = O[1] * D[1] + O[2] * D[2];
		const c = O[1] ** 2 + O[2] ** 2 - (q.s[1] / 2) ** 2;
		if (k < 1e-12) return c > 0 ? null : [near, far];
		const h = m * m - k * c;
		if (h < 0) return null;
		near = Math.max(near, (-m - Math.sqrt(h)) / k);
		far = Math.min(far, (-m + Math.sqrt(h)) / k);
	}
	return near <= far ? [near, far] : null;
}

/** Four corners in order as the two triangles pieces are cut to. */
export const halved = (a: V, b: V, c: V, d: V): V[][] =>
	length(sub(c, a)) <= length(sub(d, b)) + 1e-7
		? [
				[a, b, c],
				[a, c, d],
			]
		: [
				[a, b, d],
				[b, c, d],
			];

/** The concept's own script, run as a page would: what this geometry is a port of. */
// biome-ignore lint/suspicious/noExplicitAny: a plain script, with no types of its own.
export function concept(name: string): any {
	const root: Record<string, unknown> = {};
	const source = readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
	new Function("self", source)(root);
	return root.Flow;
}
