/**
 * What is under a hand that is never quite steady. One ray says what is right
 * under the pen's tip; between thin posts that is a gap as often as not, and
 * what is seen through it may be a mountain. So a few are asked round it, and
 * what is taken is what the line is on already, where any of them is that.
 *
 * Where a line begins it is felt for further round: a brush is not put through
 * a gap it is too wide for, so between a railing's bars it begins on the
 * railing, though the tip points at the stairs behind it. And what was just
 * drawn there says which of the two is meant. Not every brush is held out of a
 * gap: see `Gaps`.
 *
 * Parts in no tree (rowTree.ts) are gone through once for all of the rays:
 * those by which none of them passes are not asked again.
 */

import { offOf, shareOf } from "../../../../core/sketches/stood.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { treeOf } from "../viewport/rowTree.js";
import type { Hit, LineHost } from "./drawing.js";
import { add, between, dot, length, scaled, sub, unit, type V3 } from "./strokes.js";

/** How far round the tip is felt, in pixels, and in how many places. */
export const ROUND = { pen: 6, finger: 11 };
export const SPOTS = 12;
/** The places round a tip at `x`, `y`: most of them as far off as `r`, and some half as far. */
export const spotsRound = (x: number, y: number, r: number): [number, number][] =>
	Array.from({ length: SPOTS }, (_, i) => {
		const a = (i / SPOTS) * Math.PI * 2;
		const far = i % 3 === 0 ? r / 2 : r;
		return [x + Math.cos(a) * far, y + Math.sin(a) * far];
	});

const NONE = { data: new Float32Array(0), count: 0 };

/**
 * The rows of `scene` that a ray from `eye` along one of `dirs`, which are
 * close together, may meet; and all of a list with a tree, which has no need.
 */
export function rowsAlong(scene: PlaceScene, eye: V3, dirs: readonly V3[]): PlaceScene {
	const mid = unit(dirs.reduce((sum, d) => [sum[0] + d[0], sum[1] + d[1], sum[2] + d[2]]));
	const wide = Math.max(...dirs.map((d) => length(sub(unit(d), mid))));
	const taken = (from: PlaceScene["kinds"]) => {
		const out = {} as PlaceScene["kinds"];
		for (const kind of SCENE_KINDS) {
			const { data, count } = from[kind];
			if (treeOf(data)) {
				out[kind] = from[kind];
				continue;
			}
			const found: number[] = [];
			for (let i = 0; i < count; i++) {
				const at = i * SCENE_STRIDE;
				const [x, y, z] = [data[at + 9] - eye[0], data[at + 10] - eye[1], data[at + 11] - eye[2]];
				let half = 0;
				for (let a = at; a < at + 9; a += 3)
					half += Math.sqrt(data[a] ** 2 + data[a + 1] ** 2 + data[a + 2] ** 2);
				const along = x * mid[0] + y * mid[1] + z * mid[2];
				const reach = half * 0.5005 + 0.001 + (Math.abs(along) + half) * wide * 1.01;
				// Its own way off, and not what is left of two large numbers: the eye may be very far.
				const [u, v, w] = [x - along * mid[0], y - along * mid[1], z - along * mid[2]];
				if (u * u + v * v + w * w <= reach * reach) found.push(at);
			}
			if (found.length === 0) {
				out[kind] = NONE;
				continue;
			}
			// As words, so that a colour that reads as no number is not changed on the way.
			const words = new Uint32Array(found.length * SCENE_STRIDE);
			const own = new Uint32Array(data.buffer, data.byteOffset, data.length);
			found.forEach((at, i) => words.set(own.subarray(at, at + SCENE_STRIDE), i * SCENE_STRIDE));
			out[kind] = { data: new Float32Array(words.buffer), count: found.length };
		}
		return out;
	};
	return { ...scene, kinds: taken(scene.kinds), translucent: taken(scene.translucent) };
}

/** So many rays, one after another, are close enough together for the parts to be gone through again for them. */
const TOGETHER = 14;
/** What each of `dirs` meets by `hit`, which is given the rows it may be one of. */
export function hitsAlong<T>(
	scenes: readonly (PlaceScene | null | undefined)[],
	eye: V3,
	dirs: readonly V3[],
	hit: (rows: (PlaceScene | null | undefined)[], dir: V3) => T,
): T[] {
	const fewer = (from: typeof scenes, by: readonly V3[]) =>
		from.map((of) => of && rowsAlong(of, eye, by));
	const near = fewer(scenes, dirs);
	if (dirs.length <= TOGETHER) return dirs.map((dir) => hit(near, dir));
	const out: T[] = [];
	for (let i = 0; i < dirs.length; i += TOGETHER) {
		const some = dirs.slice(i, i + TOGETHER);
		const rows = fewer(near, some);
		for (const dir of some) out.push(hit(rows, dir));
	}
	return out;
}

/** Faces seen more edge on than this say nothing of how far off they are a little beside where they were met. */
const EDGE_ON = 0.25;

/** One met beside the tip, as far off as its face is under the tip itself: `dir` is the way there. */
export function under(hit: Hit, from: V3, dir: V3): Hit {
	const n = unit(hit.normal);
	const down = dot(n, dir);
	if (Math.abs(dot(n, unit(dir))) < EDGE_ON) return hit;
	const p = scaled(from, hit.t);
	const t = dot(p, n) / down;
	// Not where that is further along the face than what is felt round.
	return { ...hit, t: between(t, shareOf(hit.t, 0.95), shareOf(hit.t, 1.05)) };
}

/** Something this much further off than another is behind it: in studs, and as a share of how far off that is. */
export const STEP = { studs: 2, share: 0.03 };
export const stepAt = (far: number): number => Math.max(STEP.studs, offOf(far) * STEP.share);

/** What a line begins on: what is right under the tip, but for where that is behind something the tip is beside. `all`: what is felt round it, as `under` gives it. */
export function beginsOn(met: Hit | null, all: readonly Hit[], deep: (t: number) => number) {
	if (all.length === 0) return met;
	const first = all.reduce((a, b) => (b.t < a.t ? b : a));
	const own = met ? deep(met.t) : Number.POSITIVE_INFINITY;
	return own > deep(first.t) + stepAt(deep(first.t)) ? first : met;
}

/** Round where a line begins: so many ways, a place every so many pixels, as far as that. */
const WAYS = 8;
const APART = 4;
/** And so many where that is only looked up. */
const SEEN = 2;
const FAR = 56;
/** One side of a gap may be this much further off than the other, a railing being seen aslant: a share of how far off that is. */
const ASLANT = 0.08;
/** A gap this wide is one for any brush, in pixels. */
const GAP = { pen: 64, finger: 80 };
/** Nor is a brush put through one that it only just fits, so many times as wide as it is. */
const ROOM = 1.5;
/** With something nearer on one side alone a line is on that so close to it, in pixels: beside the last line on it, and else no more than such a share of how wide the brush is. */
const BESIDE = { most: 24, share: 0.3 };

/**
 * What a gap is to a brush. "hold": it is on what the gap is in, for lines
 * that lie on things, and cloth that is thrown over a rail. "hollows": so too,
 * but what is over it is a ceiling, and the hollows between beams are places to
 * hang from, for all that hangs. "none": loose things are put exactly there,
 * foam on the water between two rocks.
 */
export type Gaps = "hold" | "hollows" | "none";
/** A face that looks down this much is one that things hang from. */
const CEILING = -0.3;
/** The side of a beam has the ceiling no further over it than this, studs. */
const BEAM = 3;
/** Whether `met` along `dir`, seen through a gap, is a place to go to all the same. */
export function isPlace(host: LineHost, gaps: Gaps, eye: V3, dir: V3, met: Hit | null): boolean {
	if (gaps !== "hollows" || !met) return gaps === "none";
	const n = unit(met.normal);
	if (n[1] < CEILING) return true;
	if (n[1] > -CEILING) return false;
	const over = host.ground(add(add(eye, dir, met.t), n, 0.1), [0, 1, 0]);
	return !!over && over.t < BEAM && unit(over.normal)[1] < CEILING;
}

/** Where a line may begin, and with what: `wide` in studs. */
export interface Tip {
	x: number;
	y: number;
	finger: boolean;
	wide: number;
	gaps: Gaps;
}
/** What is round it. */
export interface Felt {
	/** Close by, as `under` gives it. */
	near: readonly Hit[];
	/** Further and further off, each way; the one half of them opposite the other. */
	ways: readonly (readonly (Hit | null)[])[];
	/** How far off, along the view, what is met at `t` is. */
	deep: (t: number) => number;
	/** How many pixels wide the brush is, so far off. */
	broad: (deep: number) => number;
	any: number;
	/** Whether what the tip itself meets is a place to go to, whatever is before it: see `Gaps`. */
	place: (met: Hit | null) => boolean;
	/** How far off the last line is where it is nearest, if that is close by. */
	last: number | null;
}

/** Felt for at once, and what it says of what the tip itself meets left to `startsOn`: Terrain may answer later. */
export function feltRound(host: LineHost, { x, y, finger, wide, gaps }: Tip): Felt | null {
	if (!host.feel) return null;
	const { eye, back } = host.look();
	const dir = host.ray(x, y);
	const spots: [number, number][] = [];
	const steps = FAR / APART;
	for (let way = 0; way < WAYS && gaps !== "none"; way++) {
		const a = (way / WAYS) * Math.PI * 2;
		for (let i = 1; i <= steps; i++)
			spots.push([x + Math.cos(a) * i * APART, y + Math.sin(a) * i * APART]);
	}
	spots.push(...spotsRound(x, y, finger ? ROUND.finger : ROUND.pen));
	const dirs = spots.map(([u, v]) => host.ray(u, v));
	const hits = host.feel(eye, dirs).map((hit, i) => hit && under(hit, dirs[i], dir));
	const flat = (ray: V3) => scaled(ray, -1 / dot(ray, back));
	const pixel = length(sub(flat(host.ray(x + 1, y)), flat(dir)));
	const broad = (deep: number) => wide / (pixel * deep);
	const last = host.last?.(x, y) ?? null;
	const far = last && -dot(sub(last.p, eye), back);
	return {
		near: hits.slice(-SPOTS).filter((hit) => hit !== null),
		ways: Array.from({ length: WAYS }, (_, way) => hits.slice(way * steps, (way + 1) * steps)),
		deep: (t) => t * -dot(dir, back),
		broad,
		any: finger ? GAP.finger : GAP.pen,
		place: (met) => isPlace(host, gaps, eye, dir, met),
		last: last && far !== null && far > 0 && last.off < FAR + broad(far) / 2 ? far : null,
	};
}

interface Side {
	off: number;
	far: number;
}
/** The narrowest gap that `sides` are of, each way round, by the nearer of its two; null for none that `fits`, which is given how wide it is and how far off. */
function gapIn<S extends Side>(
	sides: readonly (S | null)[],
	fits: (across: number, far: number) => boolean,
): S | null {
	let best: { side: S; across: number } | null = null;
	for (let way = 0; way < WAYS / 2; way++) {
		const [a, b] = [sides[way], sides[way + WAYS / 2]];
		if (!a || !b) continue;
		const far = Math.min(a.far, b.far);
		if (Math.abs(a.far - b.far) > Math.max(stepAt(far) * 2, offOf(far) * ASLANT)) continue;
		const across = a.off + b.off;
		if (!fits(across, far) || (best && across >= best.across)) continue;
		best = { side: a.off <= b.off ? a : b, across };
	}
	return best?.side ?? null;
}

/**
 * What the gap is in that one sees through at `x`, `y`, a place of it on the
 * page and how far off that is; null where there is none. For a line that is
 * thin. `far`: how far off what is seen at a place is, along the view.
 */
export function seenThrough(
	far: (x: number, y: number) => number,
	x: number,
	y: number,
	finger: boolean,
): { x: number; y: number; far: number } | null {
	const own = far(x, y);
	const any = finger ? GAP.finger : GAP.pen;
	const sides = Array.from({ length: WAYS }, (_, way) => {
		const a = (way / WAYS) * Math.PI * 2;
		for (let off = SEEN; off <= FAR; off += SEEN) {
			const at = { x: x + Math.cos(a) * off, y: y + Math.sin(a) * off };
			const there = far(at.x, at.y);
			if (there + stepAt(there) < own) return { ...at, off, far: there };
		}
		return null;
	});
	return gapIn(sides, (across) => across <= any);
}

/** What a line begins on, `met` being what is right under the tip. */
export function startsOn(felt: Felt | null, met: Hit | null): Hit | null {
	if (!felt) return met;
	const { near, ways, deep, broad, any, place, last } = felt;
	const own = met ? deep(met.t) : Number.POSITIVE_INFINITY;
	// The line before it is on that already, here: it is what is meant.
	if (last !== null && Math.abs(own - last) <= stepAt(last)) return met;
	const first = beginsOn(met, near, deep);
	if (place(met)) return first;
	const sides = ways.map((way) => {
		const i = way.findIndex((hit) => hit && deep(hit.t) + stepAt(deep(hit.t)) < own);
		const hit = way[i];
		return hit ? { hit, off: (i + 1) * APART, far: deep(hit.t) } : null;
	});
	const isLast = (far: number) => last !== null && Math.abs(far - last) <= stepAt(last) * 2;
	const gap = gapIn(
		sides,
		(across, far) => across <= Math.max(any, broad(far) * ROOM) || isLast(far),
	);
	if (gap) return first && first !== met && first.t < gap.hit.t ? first : gap.hit;
	if (first !== met) return first;
	const beside = sides.filter(
		(one) =>
			one &&
			one.off <= BESIDE.most &&
			(isLast(one.far) || one.off <= broad(one.far) * BESIDE.share),
	);
	return beside.reduce((a, b) => (a && b && b.off < a.off ? b : a), beside[0])?.hit ?? met;
}

/** Whether there is an edge with a drop behind it from `a` to `b` of the page, as far as `far`, which is by the pixel, can tell: a floor that goes away is none. */
export function isStepped(
	far: (x: number, y: number) => number,
	a: readonly [number, number],
	b: readonly [number, number],
): boolean {
	let [p, q, from, to] = [a, b, far(...a), far(...b)];
	while (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1) {
		const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
		const one = far(...mid);
		if (Math.abs(to - one) > Math.abs(one - from)) [p, from] = [mid, one];
		else [q, to] = [mid, one];
	}
	return Math.abs(to - from) > stepAt(Math.min(to, from));
}

/** Two places of the page closer than this are one, in pixels: the steepest slope is no step then. */
const ONE = 0.2;
/**
 * Whether what is seen from `a` to `b`, `far` along the view at each, is
 * parted by an edge with a drop behind it: halved again and again towards
 * where it is steepest. `ask`: how far off what is there is; null for nothing.
 * `drop`: how much counts as one, studs; else what a step is so far off.
 */
export function isParted(
	ask: (x: number, y: number) => { far: number; n: V3; p: V3 } | null,
	a: readonly [number, number],
	b: readonly [number, number],
	drop?: number,
): boolean {
	let [from, to] = [ask(...a), ask(...b)];
	let [p, q] = [a, b];
	for (let i = 0; i < 12; i++) {
		if (!from || !to) return true;
		if (Math.abs(to.far - from.far) <= (drop ?? stepAt(Math.min(to.far, from.far)))) return false;
		if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= ONE) break;
		const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
		const one = ask(...mid);
		if (one && Math.abs(to.far - one.far) > Math.abs(one.far - from.far)) [p, from] = [mid, one];
		else [q, to] = [mid, one];
	}
	if (!from || !to) return true;
	// A floor seen from low over it: both are on one flat.
	const step = sub(to.p, from.p);
	return ![from.n, to.n].some((n) => Math.abs(dot(step, unit(n))) < length(step) * 0.05);
}
