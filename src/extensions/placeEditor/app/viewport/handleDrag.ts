/**
 * The tools' handles as the pointer meets them: where each stands (the same
 * shapes `drawHandles` draws), which one a press is on, and what dragging it
 * does. Move slides what is picked along an axis, Rotate turns it about one,
 * Scale resizes one part along one, and Edit Pivot's arrows slide the pivot.
 *
 * Each follows the pointer's ray: along an axis, the point on it nearest the
 * ray; round a ring, the angle where the ray meets the ring's plane. Snapped,
 * the distance or angle from where the press began goes in whole steps, so a
 * part 4 studs from another stays a multiple of 4 from it.
 */

import { IDENTITY, type Rigid } from "./drag.js";
import { screenPoint, type ViewShot } from "./marquee.js";

type V = readonly number[];

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V, b: V, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V) => {
	const n = Math.hypot(a[0], a[1], a[2]) || 1;
	return [a[0] / n, a[1] / n, a[2] / n];
};

/** The smallest and largest a part's side may be, in studs, as Roblox keeps them. */
export const MIN_SIZE = 0.001;
export const MAX_SIZE = 2048;

/** How near a handle a press takes it, in CSS pixels: a finger's 44 across, a mouse's less. */
export const TOUCH_REACH = 22;
export const MOUSE_REACH = 9;

/**
 * How near a handle a press takes it at Settings' Gizmo size `size`: the
 * reach grows and shrinks with the handles, but a finger's is never under
 * TOUCH_REACH, 44 CSS pixels across.
 */
export function handleReach(finger: boolean, size = 1): number {
	return finger ? Math.max(TOUCH_REACH, TOUCH_REACH * size) : MOUSE_REACH * size;
}

/** Where the handles stand: their middle, their unit axes, and how far the box reaches along each. */
export interface HandleFrame {
	centre: number[];
	axes: number[][];
	half: number[];
	/** Studs to one handle unit: the camera's distance times 0.016, so they keep their size on screen. */
	k: number;
}

/** One arrow, out along `axis` (0 X, 1 Y, 2 Z) on the side `sign`: its shaft, and its cone or ball. */
export interface Arrow {
	axis: number;
	sign: 1 | -1;
	/** The shaft's ends. */
	from: number[];
	to: number[];
	/** The cone's far end, or the ball's middle. */
	end: number[];
}

export interface Ring {
	axis: number;
	radius: number;
}

export interface HandleShapes {
	arrows: Arrow[];
	rings: Ring[];
	/** Cones (Move, Edit Pivot) or balls (Scale) at the arrows' ends. */
	tips: "cone" | "ball";
}

/**
 * The handles round `frame`: arrows with cones or balls, rings, or none.
 * `ringRadius` is set for rings at a pivot, which has no box to clear.
 */
export function handleShapes(
	frame: HandleFrame,
	what: { arrows: "cone" | "ball" | null; rings: boolean; ringRadius?: number },
): HandleShapes {
	const { centre: c, axes, half, k } = frame;
	// Out at the box's faces, but never further than this on screen: a
	// 2048-stud baseplate keeps its handles in view.
	const out = (a: number) => Math.min(half[a], k * 12);
	const at = (dir: V, d: number) => add(c, dir, d);
	const arrows: Arrow[] = [];
	const rings: Ring[] = [];
	axes.forEach((axis, a) => {
		if (what.rings) {
			const radius =
				what.ringRadius ??
				Math.min(Math.max(Math.hypot(half[0], half[1], half[2]) * 1.05, k * 6), k * 16);
			rings.push({ axis: a, radius });
		}
		if (!what.arrows) return;
		for (const sign of [1, -1] as const) {
			const dir = axis.map((v) => v * sign);
			arrows.push({
				axis: a,
				sign,
				from: at(dir, out(a) + k * 0.8),
				to: at(dir, out(a) + k * 6.5),
				end: at(dir, out(a) + (what.arrows === "cone" ? k * 9 : k * 7.3)),
			});
		}
	});
	return { arrows, rings, tips: what.arrows ?? "cone" };
}

/** Which handle: an arrow by its axis and side, or a ring by its axis. */
export type HandleHit =
	| { kind: "arrow"; axis: number; sign: 1 | -1 }
	| { kind: "ring"; axis: number };

/** How far `p` is from the segment `a` to `b`, all on screen. */
export function toSegment(p: V, a: V, b: V): number {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const l2 = dx * dx + dy * dy;
	const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/** Two unit vectors square to unit `n` and to each other, `u × v = n`: a ring's plane. */
export function ringPlane(n: V): [number[], number[]] {
	const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
	return [u, cross(n, u)];
}

/**
 * The handle at `x`, `y` on the view (CSS pixels), within `reach` of it,
 * the nearest where several are; null for none.
 */
export function handleAt(
	shot: ViewShot,
	frame: HandleFrame,
	shapes: HandleShapes,
	x: number,
	y: number,
	reach: number,
): HandleHit | null {
	const p = [x, y];
	let best: HandleHit | null = null;
	let near = reach;
	for (const arrow of shapes.arrows) {
		const a = screenPoint(shot, arrow.from);
		const b = screenPoint(shot, arrow.end);
		if (!a || !b) continue;
		const d = toSegment(p, a, b);
		if (d <= near) {
			near = d;
			best = { kind: "arrow", axis: arrow.axis, sign: arrow.sign };
		}
	}
	for (const ring of shapes.rings) {
		const [u, v] = ringPlane(frame.axes[ring.axis]);
		let last: number[] | null = null;
		for (let i = 0; i <= 48; i++) {
			const t = (i / 48) * Math.PI * 2;
			const q = add(add(frame.centre, u, ring.radius * Math.cos(t)), v, ring.radius * Math.sin(t));
			const s = screenPoint(shot, q);
			if (s && last) {
				const d = toSegment(p, last, s);
				if (d < near) {
					near = d;
					best = { kind: "ring", axis: ring.axis };
				}
			}
			last = s;
		}
	}
	return best;
}

/**
 * How far along the line through `origin` along unit `axis` the point
 * nearest the ray from `eye` along `dir` lies; null where the line runs
 * almost straight at the camera, and the nearest point would leap.
 */
export function alongAxis(eye: V, dir: V, origin: V, axis: V): number | null {
	const d = unit(dir);
	const b = dot(axis, d);
	const denom = 1 - b * b;
	if (denom < 0.0025) return null;
	const w = sub(origin, eye);
	return (b * dot(d, w) - dot(axis, w)) / denom;
}

/** `value` in whole `step`s, as it is with no step. */
export function snapStep(value: number, step: number): number {
	return step > 0 ? Math.round(value / step) * step + 0 : value;
}

/** A slide by `d` along unit `axis`. */
export function slide(axis: V, d: number): Rigid {
	return { r: IDENTITY, t: axis.map((v) => v * d) };
}

/**
 * The angle round unit `axis` through `centre` where the ray from `eye`
 * along `dir` meets the ring's plane, from `ringPlane`'s first axis
 * towards its second; null where the ray runs along the plane or away.
 */
export function ringAngle(eye: V, dir: V, centre: V, axis: V): number | null {
	const d = unit(dir);
	const across = dot(d, axis);
	if (Math.abs(across) < 0.02) return null;
	const t = dot(sub(centre, eye), axis) / across;
	if (!(t > 0)) return null;
	const q = sub(add(eye, d, t), centre);
	const [u, v] = ringPlane(axis);
	return Math.atan2(dot(q, v), dot(q, u));
}

/**
 * How square a ring faces the camera at `eye`: 1 or -1 face on, 0 edge on.
 * Under `EDGE_ON`, the ray meets the ring's plane far off and leaps with the
 * pointer, so the drag reads the angle on screen instead (`screenAngle`).
 */
export function ringFacing(eye: V, centre: V, axis: V): number {
	return dot(unit(sub(eye, centre)), axis);
}
export const EDGE_ON = 0.3;

/**
 * The angle of `x`, `y` round the ring's middle on screen, `cx`, `cy` (CSS
 * pixels, down the page), turned as the ring turns: anticlockwise on screen
 * is a right-handed turn where the ring's axis faces the camera (`facing`
 * above 0), and the other way where it faces away.
 */
export function screenAngle(x: number, y: number, cx: number, cy: number, facing: number): number {
	return (facing < 0 ? -1 : 1) * Math.atan2(cy - y, x - cx);
}

/** `now` taken as near `before` as whole turns allow: an angle that keeps counting past half a turn. */
export function unwrapAngle(before: number, now: number): number {
	const turn = 2 * Math.PI;
	return before + ((((now - before + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/** `angle` (radians) in whole steps of `degrees`, as it is with no step. */
export function snapAngle(angle: number, degrees: number): number {
	return degrees > 0 ? snapStep(angle, (degrees * Math.PI) / 180) : angle;
}

/** Entries within a hair of -1, 0 or 1 made exactly so: a quarter turn's matrix, clean. */
function clean(m: number[]): number[] {
	return m.map((v) => {
		const r = Math.round(v);
		return Math.abs(v - r) < 1e-12 && Math.abs(r) <= 1 ? r + 0 : v;
	});
}

/** A turn by `angle` about unit `axis`, right-handed, as Rodrigues gives it. Row-major. */
export function turnMatrix(axis: V, angle: number): number[] {
	const [x, y, z] = unit(axis);
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const k = 1 - c;
	return clean([
		c + x * x * k,
		x * y * k - z * s,
		x * z * k + y * s,
		y * x * k + z * s,
		c + y * y * k,
		y * z * k - x * s,
		z * x * k - y * s,
		z * y * k + x * s,
		c + z * z * k,
	]);
}

/** A turn by `angle` about the line through `pivot` along `axis`. */
export function turnAbout(pivot: V, axis: V, angle: number): Rigid {
	const r = turnMatrix(axis, angle);
	const turned = [0, 1, 2].map(
		(i) => r[i * 3] * pivot[0] + r[i * 3 + 1] * pivot[1] + r[i * 3 + 2] * pivot[2],
	);
	return { r, t: sub(pivot, turned) };
}

/**
 * A side of `size` studs dragged out by `pulled` (its handle's way, outward):
 * in whole `step`s, both sides at once when `both`, kept between `least` and
 * `most` (a part's MIN_SIZE and MAX_SIZE), and at a size the steps reach
 * from where it was when one stops it. Answers the new size and how far the
 * side's middle moves along the handle's way: half the growth, or none when
 * both sides moved.
 */
export function resized(
	size: number,
	pulled: number,
	step: number,
	both: boolean,
	least = MIN_SIZE,
	most = MAX_SIZE,
): { size: number; shift: number } {
	const each = both ? 2 : 1;
	let next = size + snapStep(pulled, step) * each;
	const stride = step > 0 ? step * each : 0;
	if (next < least)
		next = stride > 0 ? size - Math.max(0, Math.floor((size - least) / stride)) * stride : least;
	if (next > most)
		next = stride > 0 ? size + Math.max(0, Math.floor((most - size) / stride)) * stride : most;
	return { size: next, shift: both ? 0 : (next - size) / 2 };
}

/**
 * A model, or several things, scaled whole by a handle, as Studio's Scale
 * does a model: the box's `extent` along the handle dragged out by `pulled`,
 * in whole `step`s, both sides with `both`, so everything grows by one
 * factor. `smallest` and `largest` are the least and most side of any part
 * in it, which keep every part between MIN_SIZE and MAX_SIZE. Answers the
 * factor; it grows about the far side, or the middle with `both`.
 */
export function groupScale(
	extent: number,
	pulled: number,
	step: number,
	both: boolean,
	smallest: number,
	largest: number,
): number {
	const least = smallest > 0 ? (extent * MIN_SIZE) / smallest : 0;
	const most = largest > 0 ? (extent * MAX_SIZE) / largest : Number.POSITIVE_INFINITY;
	return resized(extent, pulled, step, both, Math.max(least, 1e-9), most).size / extent;
}

/** Everything grown by `factor` about `about`: the map a model's scale draws by. */
export function grownAbout(about: V, factor: number): Rigid {
	return {
		r: [factor, 0, 0, 0, factor, 0, 0, 0, factor],
		t: about.map((v) => v * (1 - factor)),
	};
}

/** `p` taken out from `about` by `factor`. */
export function awayFrom(about: V, p: V, factor: number): number[] {
	return p.map((v, i) => about[i] + (v - about[i]) * factor);
}

/** `a b`, row-major 3x3s. */
export function times3(a: V, b: V): number[] {
	const out: number[] = [];
	for (let i = 0; i < 3; i++)
		for (let j = 0; j < 3; j++)
			out.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]);
	return out;
}

/**
 * A pivot's own rotation (an offset in a part's axes, or a Model's in the
 * world's) turned by `angle` about the world's unit `axis`. `frame` is the
 * part's unit axes, or none for a Model: the world axis read in the part's.
 */
export function pivotTurned(
	rotation: V,
	axis: V,
	angle: number,
	frame?: readonly (readonly number[])[],
): number[] {
	const local = frame ? frame.map((a) => dot(a, axis)) : axis;
	return times3(turnMatrix(local, angle), rotation);
}

/**
 * The resize as a map of the world, for the rows: stretched by `ratio`
 * along unit `axis` about `centre`, then moved `shift` along `axis` times
 * `sign`. Not rigid; `rowMoved` writes a row by it all the same, as a
 * part's edges along other axes are square to this one.
 */
export function stretch(centre: V, axis: V, ratio: number, shift: number, sign: number): Rigid {
	const g = ratio - 1;
	const r = [0, 1, 2].flatMap((i) =>
		[0, 1, 2].map((j) => (i === j ? 1 : 0) + g * axis[i] * axis[j]),
	);
	const along = dot(axis, centre);
	return { r, t: axis.map((v) => -g * v * along + v * sign * shift) };
}

/** `v` to four places where it is within a hair of them: float32's noise off a size or a position. */
export function tidy(v: number): number {
	const r = Math.round(v * 1e4) / 1e4;
	return Math.abs(v - r) < 2e-5 ? r + 0 : v;
}
