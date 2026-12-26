/**
 * Outlines: the closed shapes a ring can have, about 1 across from the middle
 * to the edge. Each is a few points joined by a smooth line, or a straight one
 * between two sharp ones. They are laid out by even steps from their front, so
 * that points of one ring lead to points of the next and cloth between a star
 * and a square does not twist.
 */

import { clamp, RAD } from "./along.js";
import type { Outline, OutlinePoint } from "./recipe.js";

const TAU = 2 * Math.PI;

const circle = (n: number, f: (angle: number, i: number) => OutlinePoint): OutlinePoint[] =>
	Array.from({ length: n }, (_, i) => f((i / n) * TAU, i));

const point = (x: number, z: number, sharp = false): OutlinePoint =>
	sharp ? { x, z, sharp } : { x, z };

const CORNERS = [
	[1, 1],
	[1, -1],
	[-1, -1],
	[-1, 1],
] as const;

function square(corner: number): OutlinePoint[] {
	const r = clamp(corner, 0, 0.95);
	if (r < 0.02) return CORNERS.map(([x, z]) => point(x, z, true));
	return CORNERS.flatMap(([x, z]) => {
		const s = x * z > 0;
		return [
			point(s ? x * (1 - r) : x, s ? z : z * (1 - r)),
			point(x * (1 - r * 0.29), z * (1 - r * 0.29)),
			point(s ? x : x * (1 - r), s ? z * (1 - r) : z),
		];
	});
}

/** A ring of points, every second one as far in as `inner`. */
const inAndOut = (points: number, inner: number, sharp: (i: number) => boolean) =>
	circle(Math.round(points) * 2, (a, i) => {
		const r = i % 2 ? inner : 1;
		return point(Math.sin(a) * r, Math.cos(a) * r, sharp(i));
	});

/** The points of an outline, a ready-made one's or its own. */
export function outlinePoints(o: Outline | undefined): readonly OutlinePoint[] {
	switch (o?.kind) {
		case "own":
			return o.pts ?? outlinePoints(undefined);
		case "square":
			return square(o.corner ?? 0);
		case "polygon":
			return circle(Math.round(o.points ?? 6), (a) => point(Math.sin(a), Math.cos(a), true));
		case "star":
			return inAndOut(o.points ?? 5, o.inner ?? 0.45, () => true);
		case "flower":
			return inAndOut(o.points ?? 6, o.inner ?? 0.7, (i) => i % 2 === 1);
		case "leaf":
			return [
				point(0, 1.25, true),
				point(0.62, 0.45),
				point(0.7, -0.25),
				point(0, -1.05, true),
				point(-0.7, -0.25),
				point(-0.62, 0.45),
			];
		case "heart":
			return [
				point(0, 0.55, true),
				point(0.5, 1),
				point(1, 0.55),
				point(0.8, -0.15),
				point(0, -1.05, true),
				point(-0.8, -0.15),
				point(-1, 0.55),
				point(-0.5, 1),
			];
		default:
			return circle(8, (a) => point(Math.sin(a), Math.cos(a)));
	}
}

/** `u` from 0 to 1 round an outline, its points at even steps, into `out` as X and Z. */
export function outlineAt(
	points: readonly OutlinePoint[],
	u: number,
	out: Float64Array | number[],
	at = 0,
): void {
	const n = points.length;
	const x = (((u % 1) + 1) % 1) * n;
	const i = Math.floor(x) % n;
	const k = x - Math.floor(x);
	const b = points[i];
	const c = points[(i + 1) % n];
	if (b.sharp && c.sharp) {
		out[at] = b.x + (c.x - b.x) * k;
		out[at + 1] = b.z + (c.z - b.z) * k;
		return;
	}
	const a = b.sharp ? b : points[(i - 1 + n) % n];
	const d = c.sharp ? c : points[(i + 2) % n];
	const k2 = k * k;
	const k3 = k2 * k;
	const wa = 0.5 * (-k + 2 * k2 - k3);
	const wb = 0.5 * (2 - 5 * k2 + 3 * k3);
	const wc = 0.5 * (k + 4 * k2 - 3 * k3);
	const wd = 0.5 * (-k2 + k3);
	out[at] = a.x * wa + b.x * wb + c.x * wc + d.x * wd;
	out[at + 1] = a.z * wa + b.z * wb + c.z * wc + d.z * wd;
}

const spot = [0, 0];

/**
 * How far round an outline its front is, at a point or half way between two.
 * One drawn by hand keeps which of its points that is, so that moving points
 * never slides the cloth round.
 */
export function outlineFront(points: readonly OutlinePoint[], front?: number): number {
	if (front !== undefined) return front / points.length;
	const m = points.length * 2;
	let best = 0;
	let least = 9;
	for (let i = 0; i < m; i++) {
		outlineAt(points, i / m, spot);
		const off = Math.abs(Math.atan2(spot[0], spot[1]));
		if (off < least - 1e-6) {
			least = off;
			best = i;
		}
	}
	return best / m;
}

export const isRound = (o: Outline | undefined): boolean => !o || o.kind === "round";

/** How many points round a ring keeps an outline's corners: its own, or twice them where its front is between two. */
export function outlineSteps(o: Outline | undefined): number {
	if (isRound(o)) return 1;
	const points = outlinePoints(o);
	return Math.round(outlineFront(points, o?.front) * points.length * 2) % 2
		? points.length * 2
		: points.length;
}

/** An outline at `n` even steps round from its front, X and Z of each into `out` from `at`. */
export function layOutline(o: Outline | undefined, n: number, out: Float64Array, at: number): void {
	if (isRound(o)) {
		for (let k = 0; k < n; k++) {
			out[at + k * 2] = Math.sin((k / n) * TAU);
			out[at + k * 2 + 1] = Math.cos((k / n) * TAU);
		}
		return;
	}
	const points = outlinePoints(o);
	const front = outlineFront(points, o?.front);
	const r = (o?.rot ?? 0) * RAD;
	const c = Math.cos(r);
	const s = Math.sin(r);
	for (let k = 0; k < n; k++) {
		outlineAt(points, k / n + front, out, at + k * 2);
		const x = out[at + k * 2];
		const z = out[at + k * 2 + 1];
		out[at + k * 2] = x * c + z * s;
		out[at + k * 2 + 1] = z * c - x * s;
	}
}
