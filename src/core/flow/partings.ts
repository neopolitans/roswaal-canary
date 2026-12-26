/**
 * Strands that part, each laid on what is under it by itself.
 *
 * To either side of the line the ground is walked: over what stands out of
 * it, round its edges and down on to what is not far below, as hair combed
 * across it would go. Each strand is as far along that walk as it has parted
 * there. Once the line is done each is then laid as a line of its own, so
 * that it climbs and comes down in arcs its pieces can follow.
 *
 * A strand is kept as places seen from the line it parts from, so that it
 * goes along when that is moved: how far along the line each is, how far
 * across, out of and along it, and how much it is turned about it.
 */

import { clamp, RAD } from "./along.js";
import type { DrawnPoint, Ground } from "./drape.js";
import { lockLuck, lockOut, lockReach, lockSide } from "./locks.js";
import { type LineFrame, type LockPlace, lineFrames, lockLines } from "./paths.js";
import type { Parted, PathPoint, PathShape, PathStyle, Vec } from "./recipe.js";
import { restOf } from "./taper.js";

type V = readonly number[];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const more = (a: V, b: V, k: number): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const back = (a: V): Vec => [-a[0], -a[1], -a[2]];
const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
function unit(a: V): Vec | null {
	const l = Math.sqrt(dot(a, a));
	return l < 1e-6 ? null : [a[0] / l, a[1] / l, a[2] / l];
}
/** `a` with nothing of the unit `b` in it, one long. */
const square = (a: V, b: V): Vec | null => unit(more(a, b, -dot(a, b)));

/** A place on a walk, and the way the ground faces there, or as it last did for one in the air. */
interface Pace {
	p: Vec;
	n: Vec;
}

/** How quickly a walk takes on the way the ground faces: a bump much smaller than this many studs does not turn it. */
const TURNS = 1.1;

/**
 * Walks `reach` from under `at` the way `way`, `each` at a time, in the plane
 * that has the line square to it. What is under it is looked for from `lift`
 * over it, so that it steps over what is no higher.
 */
export function walk(
	ground: Ground,
	{ o, out, along }: Pick<LineFrame, "o" | "out" | "along">,
	way: Vec,
	reach: number,
	each: number,
	lift: number,
): Pace[] {
	const start = ground(more(o, out, lift), back(out), lift * 2 + each);
	let n = out;
	let p = start ? start.p : o;
	let to = way;
	const paces: Pace[] = [{ p, n }];
	const steps = Math.max(1, Math.ceil(reach / each));
	/** Goes to `next`, turned `much` of the way to how it faces there. */
	const go = (next: Vec, faces: Vec, much: number) => {
		const flat = square(faces, along);
		const was = n;
		n = (flat && dot(flat, n) > -0.6 && unit(more(n, more(flat, n, -1), much))) || n;
		// On the way it was going, round by as much as the ground turned.
		to = square(more(to, was, -dot(to, n)), n) ?? to;
		p = next;
		paces.push({ p, n });
	};
	const soft = clamp(each / TURNS, 0.1, 1);
	for (let k = 0; k < steps; k++) {
		const wall = ground(more(p, n, lift), to, each);
		if (wall && dot(wall.n, to) < -0.6) {
			// Up against something higher: on up it.
			const ahead = n;
			go(wall.p, wall.n, 1);
			to = square(ahead, n) ?? to;
			continue;
		}
		const from = more(more(p, to, each), n, lift);
		const down = back(n);
		const hit = ground(from, down, lift + each * 1.6);
		if (hit) {
			go(hit.p, hit.n, soft);
			continue;
		}
		// Off an edge: on to what is not far below, else round it, but not on in under it.
		const low = ground(from, down, lift + Math.max(each * 1.6, reach * 0.6));
		if (low && dot(low.n, n) > 0.5) {
			go(low.p, low.n, soft);
			continue;
		}
		const side =
			dot(n, out) > 0.3
				? ground(more(more(p, to, each), n, -each * 0.8), back(to), each * 1.3)
				: null;
		if (side && dot(side.n, to) > 0.3) {
			const ahead = down;
			go(side.p, side.n, 1);
			to = square(ahead, n) ?? to;
			continue;
		}
		p = more(p, to, each);
		paces.push({ p, n });
	}
	return paces;
}

/**
 * How the ground under a line faces, seen as broadly as its strands part at
 * their furthest: not as it does right under it, which may be the crease
 * between a wall and what lies against it.
 */
function broadly(ground: Ground, frames: readonly LineFrame[], reach: number): Vec[] {
	const found = frames.map(({ o, out, across }) => {
		let sum: Vec = [0, 0, 0];
		for (let k = -3; k <= 3; k++) {
			const hit = ground(
				more(more(o, across, (k * reach) / 3), out, reach),
				back(out),
				reach * 2.5,
			);
			if (hit) sum = more(sum, hit.n, 1);
		}
		return sum;
	});
	return frames.map(({ at, along, out, length }) => {
		// Those near it along the line have a say too.
		let sum: Vec = [0, 0, 0];
		frames.forEach((other, j) => {
			const near = 1 - (Math.abs(other.at - at) * length) / reach;
			if (near > 0) sum = more(sum, found[j], near);
		});
		return square(sum, along) ?? out;
	});
}

/** Each place the mean of those `near` it, fewer at the ends, so that one that found something else does not throw it about. */
function evened(places: Pace[], near: number): void {
	const was = places.map(({ p, n }) => ({ p, n }));
	was.forEach((_, i) => {
		const r = Math.min(near, i, was.length - 1 - i);
		let p: Vec = [0, 0, 0];
		let n: Vec = [0, 0, 0];
		for (let j = i - r; j <= i + r; j++) {
			p = more(p, was[j].p, 1 / (r * 2 + 1));
			n = more(n, was[j].n, 1);
		}
		places[i].p = p;
		places[i].n = unit(n) ?? was[i].n;
	});
}

/** Where on a walk `far` along it is. */
function onWalk(paces: readonly Pace[], far: number, each: number): Pace {
	const x = clamp(far / each, 0, paces.length - 1);
	const i = Math.min(paces.length - 2, Math.floor(x));
	const [a, b] = [paces[i], paces[i + 1]];
	const t = x - i;
	const n = more(more([0, 0, 0], a.n, 1 - t), b.n, t);
	return { p: more(more([0, 0, 0], a.p, 1 - t), b.p, t), n: unit(n) ?? a.n };
}

const hundredth = (v: number) => Math.round(v * 100) / 100 || 0;

/** A strand's places as the line has them. */
function seen(points: readonly { p: Vec; n: Vec }[], frames: readonly LineFrame[]): number[] {
	return points.flatMap(({ p, n }, i) => {
		const { at, o, across, out, along } = frames[i];
		const d = more(p, o, -1);
		const turned = Math.atan2(dot(n, across), dot(n, out)) / RAD;
		return [Math.round(at * 1e4) / 1e4, dot(d, across), dot(d, out), dot(d, along), turned].map(
			(v, q) => (q ? hundredth(v) : v),
		);
	});
}

/**
 * What is left of `f` from the share `a` of it to `b`, as the line `part`,
 * with its strands where they were: they part from where the whole line began,
 * and would do so anew. One that ended before there is none of it; of one
 * alone, that is the line.
 */
export function partedAs(f: PathShape, part: PathShape, a: number, b: number): PathShape {
	const [whole] = lineFrames(f, [0]);
	if (!whole) return part;
	const long = (b - a) * whole.length;
	const each = 1 / clamp(Math.ceil(whole.length / 0.4), 12, 400);
	const strands = lockLines(f, Math.round(1 / each)).flatMap((places) => {
		const own = places.filter(({ at }) => at > a - each / 2 && at < b + each / 2);
		if (own.length < 3) return [];
		const step = Math.ceil(own.length / STRAND_POINTS);
		return [own.filter((_, i) => i % step === 0 || i === own.length - 1)];
	});
	if (strands.length === 0) return part;
	const s = { ...part.s, locks: strands.length };
	if (strands.length === 1) {
		const [only] = strands;
		const pts = only
			.filter((_, i) => i % 4 === 0 || i === only.length - 1)
			.map(({ p, n }): PathPoint => ({ p, n }));
		return { ...part, pts, s };
	}
	const seenFrom = (places: readonly LockPlace[]) =>
		seen(
			places,
			lineFrames(
				part,
				places.map(({ at }) => clamp((at - a) / (b - a), 0, 1)),
			),
		);
	const parted = { of: part.pts.length, long, strands: strands.map(seenFrom) };
	return { ...part, s, parted };
}

/** Lays a line of one strand on `ground`: what `drape` does. */
type LayLine = (points: DrawnPoint[], style: PathStyle) => PathPoint[];

/**
 * Where each strand of `f` lies on `ground`; none for one that closes, or
 * has but one. With `lay` each is laid as a line by itself; without, for a
 * line still being drawn, it is only where the walk has it.
 */
export function partStrands(f: PathShape, ground: Ground, lay?: LayLine): Parted | undefined {
	const { s } = f;
	const locks = Math.round(s.locks);
	if (locks < 2 || f.closed || f.pts.length < 2 || (s.lie ?? "free") === "free") return undefined;
	const [whole] = lineFrames(f, [0]);
	if (!whole) return undefined;
	const rest = restOf(s) + (s.lie === "over" ? (s.off ?? 1) : 0);
	const each = clamp(s.spread / 7, 0.2, 0.6);
	const count = lay
		? clamp(Math.ceil(whole.length / 0.35), 8, 160)
		: clamp(Math.ceil(whole.length / 0.9), 6, 40);
	const frames = lineFrames(
		f,
		Array.from({ length: count + 1 }, (_, i) => i / count),
	);
	const reaches = frames.map(({ at }) => lockReach(s, at));
	const lift = clamp(s.spread * 0.45, 0.4, 1.6) + rest;
	const walks = broadly(ground, frames, clamp(lockReach(s, 1), 0.8, 5)).map((out, i) => {
		const { o, along } = frames[i];
		const right = cross(along, out);
		return [back(right), right].map((way) =>
			walk(ground, { o, out, along }, way, reaches[i], each, lift),
		);
	});
	const near = Math.max(1, Math.round((0.7 * count) / whole.length));
	const high = Math.max(0.05, restOf(s) * 2);
	const strands = Array.from({ length: locks }, (_, k) => {
		const { u, j, short } = lockLuck(f.seed ?? 0, k, s);
		const last = Math.max(1, Math.round(count * short));
		const places = frames.slice(0, last + 1).map((frame, i) => {
			const side = lockSide(s, k, u, j, frame.at);
			return { frame, ...onWalk(walks[i][side < 0 ? 0 : 1], Math.abs(side), each) };
		});
		evened(places, near);
		const outAt = (own: number) => lockOut(s, j, own * short, own, high);
		if (!lay)
			return seen(
				places.map(({ p, n }, i) => ({ p: more(p, n, rest + outAt(i / last)), n })),
				places.map(({ frame }) => frame),
			);
		const laid = lay(
			places.map(({ p, n, frame }) => ({ p, n, w: frame.w, thick: frame.thick })),
			{ ...s, locks: 1 },
		);
		// How far along itself each of its points is, and so along the line.
		const far = [0];
		for (let i = 1; i < laid.length; i++)
			far.push(
				far[i - 1] +
					Math.sqrt(dot(more(laid[i].p, laid[i - 1].p, -1), more(laid[i].p, laid[i - 1].p, -1))),
			);
		const long = far[far.length - 1] || 1;
		// No more of them than a recipe keeps.
		const kept = laid
			.map((q, i) => ({ q, own: far[i] / long }))
			.filter(
				(_, i, all) =>
					all.length <= STRAND_POINTS ||
					i % Math.ceil(all.length / STRAND_POINTS) === 0 ||
					i === all.length - 1,
			);
		return seen(
			kept.map(({ q, own }) => {
				const n = q.n ?? ([0, 1, 0] as Vec);
				return { p: more(q.p, n, outAt(own)), n };
			}),
			lineFrames(
				f,
				kept.map(({ own }) => own * short),
			),
		);
	});
	return { of: f.pts.length, long: Math.round(whole.length * 1000) / 1000, strands };
}
const STRAND_POINTS = 60;
