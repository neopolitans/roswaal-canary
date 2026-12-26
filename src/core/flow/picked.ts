/**
 * What is picked within a shape -- rings, points of one ring's outline, or
 * points of a line -- moved, turned and scaled as a whole shape is, about a
 * pivot of the world, by the same handles.
 *
 * Each answers a new shape, always worked out from the one it was given: how
 * that was when the handle was taken hold of. With a reach, what is near what
 * was picked follows, less the further off it is, so that a bend stays smooth.
 */

import { clamp, RAD, valueAt } from "./along.js";
import { outlineAt, outlineFront, outlinePoints } from "./outline.js";
import { pathPointFrames } from "./paths.js";
import type { FlowShape, Frame, Outline, PathShape, Ring, RingsShape, Vec } from "./recipe.js";
import { ringNet } from "./rings.js";
import { into, outOf, shapeAxes, turned } from "./transform.js";

/** What is picked, each by where it is in its list in the recipe. */
export type Picked =
	| { of: "rings"; at: readonly number[] }
	| { of: "points"; at: readonly number[] }
	| { of: "outline"; ring: number; at: readonly number[] };

type V = readonly number[];
type Axes = [Vec, Vec, Vec];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const more = (a: V, b: V, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V): Vec => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const mean = (list: readonly V[]): Vec =>
	[0, 1, 2].map((q) => list.reduce((sum, p) => sum + p[q], 0) / Math.max(1, list.length)) as Vec;
/** A way of the world as it is seen in a shape's own space, and the other way about. */
const inward = (f: FlowShape, v: V): Vec => shapeAxes(f).map((axis) => dot(axis, v)) as Vec;
const outward = (f: FlowShape, v: V): Vec => {
	const [x, y, z] = shapeAxes(f);
	return more(more(more([0, 0, 0], x, v[0]), y, v[1]), z, v[2]);
};
/** Degrees `a`, or as many whole turns more or less as bring it nearest `to`. */
const nearest = (a: number, to: number) => a - Math.round((a - to) / 360) * 360;

/** How much of a change each of `count` things has: all of it where it is picked, and less by how far it is from one that is. */
function shares(
	count: number,
	at: readonly number[],
	reach: number,
	apart: (a: number, b: number) => number,
): number[] {
	return Array.from({ length: count }, (_, i) => {
		if (at.includes(i)) return 1;
		if (reach <= 0) return 0;
		const d = Math.min(...at.map((j) => apart(i, j)));
		return d >= reach ? 0 : (1 + Math.cos((Math.PI * d) / reach)) / 2;
	});
}

/** How far apart two of a run of places are along it, or the shorter way round where it is `closed`. */
function alongRun(places: readonly V[], closed: boolean): (a: number, b: number) => number {
	const far = [0];
	const n = places.length;
	for (let i = 1; i <= n; i++) {
		const step = sub(places[i % n], places[i - 1]);
		far.push(far[i - 1] + Math.hypot(step[0], step[1], step[2]));
	}
	return (a, b) => {
		const d = Math.abs(far[a] - far[b]);
		return closed ? Math.min(d, far[n] - d) : d;
	};
}

// ---------------------------------------------------------------------------
// Rings
// ---------------------------------------------------------------------------

/** How a ring lies in its shape's own space: its three axes, the turn of the whole stack at its height in degrees, and how much wider it is there. */
interface Pose {
	axes: Axes;
	stack: number;
	wide: number;
}

/** The axes of a level ring turned by `turn` degrees about its middle and then tilted. */
function axesFor(turn: number, tilt: readonly [number, number]): Axes {
	const c = Math.cos(turn * RAD);
	const s = Math.sin(turn * RAD);
	const l = Math.hypot(tilt[0], tilt[1]);
	const about = l ? [tilt[0] / l, 0, tilt[1] / l] : [1, 0, 0];
	const level: V[] = [
		[c, 0, -s],
		[0, 1, 0],
		[s, 0, c],
	];
	return level.map((v) => turned(v, about, l * RAD)) as Axes;
}

/** Each ring's pose as it is drawn, in the recipe's order. */
function posesOf(f: RingsShape): Pose[] {
	const { s, rings } = f;
	const { tilts } = ringNet(f);
	const order = rings.map((_, i) => i).sort((a, b) => rings[b].y - rings[a].y);
	const top = rings[order[0]].y;
	const tall = top - rings[order[order.length - 1]].y || 1;
	return rings.map((ring, i) => {
		const h = clamp((top - ring.y) / tall, 0, 1);
		const stack = s.curves?.twist ? valueAt(s.curves.twist, h, 0.5) : s.turn * h * h;
		return {
			axes: axesFor(stack + (ring.turn ?? 0), tilts?.[order.indexOf(i)] ?? [0, 0]),
			stack,
			wide: s.curves?.width ? Math.max(0, valueAt(s.curves.width, h, 0.5)) : 1,
		};
	});
}

/** Rings as they were asked to be, none past the one over it or under it: only those that were moved give way. */
function inOrder(was: readonly Ring[], now: readonly Ring[], part: readonly number[]): Ring[] {
	const order = was.map((_, i) => i).sort((a, b) => was[b].y - was[a].y);
	const next = now.map((ring) => ({ ...ring }));
	/** The least two may be apart: as they were, where that was next to nothing. */
	const least = (a: number, b: number) => Math.min(0.05, was[a].y - was[b].y);
	for (let k = 1; k < order.length; k++) {
		const [over, under] = [order[k - 1], order[k]];
		if (next[over].y - next[under].y >= least(over, under)) continue;
		if (part[under] > 0) next[under].y = next[over].y - least(over, under);
	}
	for (let k = order.length - 2; k >= 0; k--) {
		const [over, under] = [order[k], order[k + 1]];
		if (next[over].y - next[under].y >= least(over, under)) continue;
		if (part[over] > 0) next[over].y = next[under].y + least(over, under);
	}
	return next;
}

const middleOf = ({ x, y, z }: Ring): Vec => [x, y, z];
const ringShares = (f: RingsShape, at: readonly number[], reach: number) =>
	shares(f.rings.length, at, reach, (a, b) => {
		const d = sub(middleOf(f.rings[a]), middleOf(f.rings[b]));
		return Math.hypot(d[0], d[1], d[2]);
	});

/** A ring's turn and tilt for its axes to be `axes`, in degrees; `stack` of the turn is the whole stack's. */
function poseFrom(axes: Axes, stack: number, was: Ring): Pick<Ring, "turn" | "tilt"> {
	const up = axes[1];
	const l = Math.hypot(up[0], up[2]);
	const by = Math.min(80, Math.atan2(l, up[1]) / RAD);
	const about = l < 1e-9 ? [1, 0, 0] : [up[2] / l, 0, -up[0] / l];
	const x = turned(axes[0], about, -by * RAD);
	const turn = nearest(Math.atan2(-x[2], x[0]) / RAD - stack, was.turn ?? 0);
	return {
		turn: Math.abs(turn) < 1e-7 ? undefined : turn,
		tilt: by < 1e-7 ? undefined : [about[0] * by, about[2] * by],
	};
}

// ---------------------------------------------------------------------------
// A ring's outline
// ---------------------------------------------------------------------------

/** `o` with points of its own to move about, the same shape. A ready-made one whose front is between two points has one put there. */
export function ownOutline(o: Outline | undefined): Outline {
	if (o?.kind === "own") return o;
	const points = outlinePoints(o);
	const n = points.length;
	const halves = Math.round(outlineFront(points) * n * 2);
	const rot = o?.rot ? { rot: o.rot } : {};
	if (halves % 2 === 0)
		return { kind: "own", pts: points.map((q) => ({ ...q })), front: (halves / 2) % n, ...rot };
	const spot = [0, 0];
	return {
		kind: "own",
		pts: points.flatMap((q, i) => {
			outlineAt(points, (i + 0.5) / n, spot);
			const straight = q.sharp && points[(i + 1) % n].sharp;
			return [{ ...q }, { x: spot[0], z: spot[1], ...(straight ? { sharp: true } : {}) }];
		}),
		front: halves % (n * 2),
		...rot,
	};
}

/** Takes a place of an outline to its ring's plane, in studs along that's X and Z, and back. */
function plane(f: RingsShape, ring: number, pose: Pose) {
	const { rx, rz, o } = f.rings[ring];
	const c = Math.cos((o?.rot ?? 0) * RAD);
	const s = Math.sin((o?.rot ?? 0) * RAD);
	const w = rx * pose.wide || 1e-6;
	const d = rz * pose.wide || 1e-6;
	return {
		on: (x: number, z: number): [number, number] => [(x * c + z * s) * w, (z * c - x * s) * d],
		back: (a: number, b: number): [number, number] => [
			(a / w) * c - (b / d) * s,
			(b / d) * c + (a / w) * s,
		],
	};
}

/** Where places in a ring's plane are in the world. */
function inWorld(f: RingsShape, ring: number, pose: Pose, places: readonly [number, number][]) {
	return places.map(([a, b]) =>
		outOf(f, more(more(middleOf(f.rings[ring]), pose.axes[0], a), pose.axes[2], b)),
	);
}

/** The points of a ring's outline where they are drawn, in the world: a ready-made one's are those it would have of its own. */
export function outlineSpots(f: RingsShape, ring: number): Vec[] {
	const pose = posesOf(f)[ring];
	const { on } = plane(f, ring, pose);
	const { pts = [] } = ownOutline(f.rings[ring].o);
	return inWorld(
		f,
		ring,
		pose,
		pts.map(({ x, z }) => on(x, z)),
	);
}

/** A ring's line as it is drawn, `n` places round it in the world, the first not again at the end. */
export function ringLine(f: RingsShape, ring: number, n = 96): Vec[] {
	const pose = posesOf(f)[ring];
	const { on } = plane(f, ring, pose);
	const points = outlinePoints(f.rings[ring].o);
	const spot = [0, 0];
	const places = Array.from({ length: n }, (_, k) => {
		outlineAt(points, k / n, spot);
		return on(spot[0], spot[1]);
	});
	return inWorld(f, ring, pose, places);
}

type OutlinePicked = Extract<Picked, { of: "outline" }>;

/** `f` with the outline of a ring its own, each of its points put where `to` says, in studs in the ring's plane. */
function reshaped(
	f: RingsShape,
	{ ring, at }: OutlinePicked,
	reach: number,
	to: (a: number, b: number, share: number, pose: Pose) => [number, number],
): RingsShape {
	const o = ownOutline(f.rings[ring].o);
	const pose = posesOf(f)[ring];
	const { on, back } = plane(f, ring, pose);
	const was = o.pts ?? [];
	const places = was.map(({ x, z }) => on(x, z));
	const run = alongRun(
		places.map(([a, b]) => [a, 0, b]),
		true,
	);
	const part = shares(places.length, at, reach, run);
	const pts = was.map((q, i) => {
		if (part[i] === 0) return q;
		const [x, z] = back(...to(places[i][0], places[i][1], part[i], pose));
		return { ...q, x, z };
	});
	const rings = f.rings.map((one, i) => (i === ring ? { ...one, o: { ...o, pts } } : one));
	return { ...f, rings };
}

// ---------------------------------------------------------------------------
// Points of a line
// ---------------------------------------------------------------------------

/** Any shape drawn along a line, or from one. */
type Lined = Extract<FlowShape, { pts: unknown }>;
const isLined = (f: FlowShape): f is Lined => "pts" in f;
const closedLine = (f: Lined) => "closed" in f && !!f.closed && f.pts.length > 2;
const placesOf = (f: Lined): Vec[] => f.pts.map((q) => q.p);
const pointShares = (f: Lined, at: readonly number[], reach: number) =>
	shares(f.pts.length, at, reach, alongRun(placesOf(f), closedLine(f)));
const withPlaces = <F extends Lined>(f: F, to: (p: Vec, i: number) => Vec): F => ({
	...f,
	pts: f.pts.map((q, i) => ({ ...q, p: to(q.p, i) })),
});

/**
 * The points of `next` rolled and leant so that each faces as it did in `was`,
 * turned about `axis` by its share of `degrees`. A line carries its facing
 * along it, so that without this what was not picked would turn too.
 */
function facingKept(
	was: PathShape,
	next: PathShape,
	axis: V,
	degrees: number,
	part: readonly number[],
): PathShape {
	const before = pathPointFrames(was);
	const after = pathPointFrames(next);
	if (before.length === 0 || after.length === 0) return next;
	const pts = next.pts.map((q, i) => {
		const [a, b] = [before[i], after[i]];
		const by = degrees * part[i] * RAD;
		const out = turned(a.out, axis, by);
		// About the line, from how it faces now to how it should.
		const roll = Math.atan2(dot(cross(b.out, out), b.along), dot(b.out, out)) / RAD;
		const point = { ...q };
		if (Math.abs(roll) > 0.25)
			point.roll = clamp(nearest((q.roll ?? 0) + roll, q.roll ?? 0), -3600, 3600);
		if (part[i] === 0) return point;
		// The way its pieces go, tipped from the line, turned as well: what the line did not turn of it, they lean.
		const tip = a.tip * RAD;
		const along = more(more([0, 0, 0], a.along, Math.cos(tip)), a.out, -Math.sin(tip));
		const goes = turned(along, axis, by);
		const up = turned(b.out, b.along, roll * RAD);
		const now = Math.atan2(-dot(goes, up), dot(goes, b.along)) / RAD;
		if (Math.abs(now - b.tip) > 0.25) point.lean = clamp((q.lean ?? 0) + now - b.tip, -80, 80);
		return point;
	});
	return { ...next, pts };
}

// ---------------------------------------------------------------------------
// The handles
// ---------------------------------------------------------------------------

/** How many there are in `f` of what `picked` picks from. */
function countOf(f: FlowShape, picked: Picked): number {
	if (picked.of === "points") return isLined(f) ? f.pts.length : 0;
	if (f.type !== "rings") return 0;
	if (picked.of === "rings") return f.rings.length;
	const ring = f.rings[picked.ring];
	return ring ? (ownOutline(ring.o).pts?.length ?? 0) : 0;
}

/** `picked` with only what `f` has of it, or null where that is nothing. */
function had(f: FlowShape, picked: Picked): Picked | null {
	const count = countOf(f, picked);
	const at = [...new Set(picked.at)].filter((i) => Number.isInteger(i) && i >= 0 && i < count);
	return at.length ? { ...picked, at } : null;
}

/**
 * Where the handles of what is picked stand, in the world, and how they are
 * turned. A ring's, and its outline's points', are across the ring, out of
 * its plane and across it the other way, as it is tilted; one point of a
 * line's are across, out of and along what is drawn there. Several rings, or
 * several points of a line, have the shape's own. Null for nothing picked.
 */
export function frameOf(f: FlowShape, picked: Picked): Frame | null {
	const have = had(f, picked);
	if (!have) return null;
	const own = shapeAxes(f);
	const world = (axes: readonly V[]) => axes.map((v) => unit(outward(f, v))) as Axes;
	const alone = have.at.length === 1;
	if (have.of === "points") {
		if (!isLined(f)) return null;
		const places = placesOf(f);
		const o = outOf(f, mean(have.at.map((i) => places[i])));
		const one = alone && f.type === "path" ? pathPointFrames(f)[have.at[0]] : undefined;
		return { o, r: one ? world([one.across, one.out, one.along]) : own };
	}
	if (f.type !== "rings") return null;
	if (have.of === "outline") {
		const spots = outlineSpots(f, have.ring);
		return { o: mean(have.at.map((i) => spots[i])), r: world(posesOf(f)[have.ring].axes) };
	}
	const o = outOf(f, mean(have.at.map((i) => middleOf(f.rings[i]))));
	return { o, r: alone ? world(posesOf(f)[have.at[0]].axes) : own };
}

/** What is picked moved by `by`, in the world; what is within `reach` studs of it along the shape follows. */
/** `f` with each of its points moved by its share of `by`, which is of the world. */
export function movePoints<F extends FlowShape>(f: F, part: readonly number[], by: V): F {
	if (!isLined(f)) return f;
	const d = inward(f, by);
	return withPlaces(f, (p, i) => (part[i] ? more(p, d, part[i]) : p));
}

export function movePicked(f: FlowShape, picked: Picked, by: V, reach = 0): FlowShape {
	const have = had(f, picked);
	if (!have) return f;
	const d = inward(f, by);
	if (isLined(f)) {
		const part = pointShares(f, have.at, reach);
		return withPlaces(f, (p, i) => (part[i] ? more(p, d, part[i]) : p));
	}
	if (f.type !== "rings") return f;
	if (have.of === "outline")
		return reshaped(f, have, reach, (a, b, k, { axes }) => [
			a + dot(d, axes[0]) * k,
			b + dot(d, axes[2]) * k,
		]);
	const part = ringShares(f, have.at, reach);
	const next = f.rings.map((ring, i) => {
		const [x, y, z] = more(middleOf(ring), d, part[i]);
		return part[i] ? { ...ring, x, y, z } : ring;
	});
	return { ...f, rings: inOrder(f.rings, next, part) };
}

/** Rings turned about the way `k` through `pivot`, each by its share of `degrees`: round it, about themselves, and out of level. */
function turnRings(f: RingsShape, k: V, degrees: number, pivot: V, part: readonly number[]) {
	const poses = posesOf(f);
	const next = f.rings.map((ring, i) => {
		if (!part[i]) return ring;
		const by = degrees * part[i] * RAD;
		const [x, y, z] = more(pivot, turned(sub(middleOf(ring), pivot), k, by));
		return { ...ring, x, y, z };
	});
	const moved = inOrder(f.rings, next, part);
	// How much of a ring's turn is the whole stack's goes by how high it has come to be.
	const now = posesOf({ ...f, rings: moved });
	const rings = moved.map((ring, i) => {
		if (!part[i]) return ring;
		const own = axesFor(poses[i].stack + (ring.turn ?? 0), ring.tilt ?? [0, 0]);
		const axes = own.map((v) => turned(v, k, degrees * part[i] * RAD)) as Axes;
		return { ...ring, ...poseFrom(axes, now[i].stack, ring) };
	});
	return { ...f, rings };
}

/**
 * What is picked turned by `degrees` about the way `axis` through `about`,
 * both of the world, right-handed. Rings turn about themselves and tilt as
 * well as go round; points of a line roll and lean with it. Points of an
 * outline stay in its plane: only what of the turn is about that counts.
 */
export function turnPicked(
	f: FlowShape,
	picked: Picked,
	axis: V,
	degrees: number,
	about: V,
	reach = 0,
): FlowShape {
	const have = had(f, picked);
	if (!have) return f;
	const k = unit(inward(f, axis));
	const pivot = into(f, about);
	if (isLined(f)) {
		const part = pointShares(f, have.at, reach);
		const next = withPlaces(f, (p, i) =>
			part[i] ? more(pivot, turned(sub(p, pivot), k, degrees * part[i] * RAD)) : p,
		);
		return f.type === "path" && next.type === "path" ? facingKept(f, next, k, degrees, part) : next;
	}
	if (f.type !== "rings") return f;
	if (have.of !== "outline") return turnRings(f, k, degrees, pivot, ringShares(f, have.at, reach));
	const off = sub(pivot, middleOf(f.rings[have.ring]));
	return reshaped(f, have, reach, (a, b, share, { axes }) => {
		const pa = dot(off, axes[0]);
		const pb = dot(off, axes[2]);
		// Seen from over it X turns towards minus Z.
		const by = degrees * share * dot(k, axes[1]) * RAD;
		const c = Math.cos(by);
		const s = Math.sin(by);
		return [pa + (a - pa) * c + (b - pb) * s, pb + (b - pb) * c - (a - pa) * s];
	});
}

/** What `v` times comes to for something with a share of it: with none it is as it was. */
const some = (v: number, share: number) => Math.max(1e-3, Math.abs(v)) ** share;

/**
 * What is picked scaled by `by` along the axes of its `frameOf`, about
 * `about`. A ring is made wider and deeper, and several go further apart or
 * nearer. A point of a line is made wider across and thicker out; with
 * `places`, several go apart as well, along the shape's own axes.
 */
export function scalePicked(
	f: FlowShape,
	picked: Picked,
	by: V,
	about: V,
	{ reach = 0, places = false }: { reach?: number; places?: boolean } = {},
): FlowShape {
	const have = had(f, picked);
	const frame = frameOf(f, picked);
	if (!have || !frame) return f;
	const pivot = into(f, about);
	const axes = frame.r.map((v) => inward(f, v));
	const apart = (p: V, share: number): Vec =>
		axes.reduce<Vec>(
			(sum, axis, i) => more(sum, axis, dot(sub(p, pivot), axis) * some(by[i], share)),
			pivot,
		);
	if (isLined(f)) {
		const part = pointShares(f, have.at, reach);
		const next = places ? withPlaces(f, (p, i) => (part[i] ? apart(p, part[i]) : p)) : f;
		if (next.type !== "path") return next;
		const pts = next.pts.map((q, i) => {
			if (!part[i]) return q;
			const w = clamp((q.w ?? 1) * some(by[0], part[i]), 0.01, 10);
			return { ...q, w, thick: clamp((q.thick ?? 1) * some(by[1], part[i]), 0.05, 20) };
		});
		return { ...next, pts };
	}
	if (f.type !== "rings") return f;
	if (have.of === "outline") {
		const off = sub(pivot, middleOf(f.rings[have.ring]));
		return reshaped(f, have, reach, (a, b, share, pose) => {
			const pa = dot(off, pose.axes[0]);
			const pb = dot(off, pose.axes[2]);
			return [pa + (a - pa) * some(by[0], share), pb + (b - pb) * some(by[2], share)];
		});
	}
	const part = ringShares(f, have.at, reach);
	const next = f.rings.map((ring, i) => {
		if (!part[i]) return ring;
		const [x, y, z] = apart(middleOf(ring), part[i]);
		const rx = ring.rx * some(by[0], part[i]);
		return { ...ring, x, y, z, rx, rz: ring.rz * some(by[2], part[i]) };
	});
	return { ...f, rings: inOrder(f.rings, next, part) };
}
