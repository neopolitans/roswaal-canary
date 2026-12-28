/**
 * Where a line for the air goes among what is there. It is drawn on a sheet
 * before the camera; an end that meets something goes to that, and the way
 * between is straight. What stands out before that way it goes round, as a
 * string pulled taut would, from one touch to the next; and along a wall the
 * whole of it stands clear, by as much as its pieces reach back.
 */

import type { PathShape, PathStyle, Vec } from "../../../../core/flow/recipe.js";
import { shapePieces } from "../../../../core/flow/shape.js";
import { narrower, offOf } from "../../../../core/sketches/stood.js";
import {
	add,
	between,
	cross,
	dot,
	length,
	onPlane,
	scaled,
	sub,
	unit,
	type V3,
} from "./strokes.js";

/** What is behind a place of the line, from the eye. */
export interface Seen {
	p: V3;
	n: V3;
}
export interface Aired<T> {
	points: T[];
	/** It goes along a wall that faces the way `n`: how far that stands out before it. */
	wall?: { n: Vec; out: number };
}

/** Places along a line that what is behind it is looked for at, but for the first. */
const PLACES = 24;
/** Faces are one wall within this of their mean, and seen no more edge on than that. */
const WALL = { one: 0.9, seen: 0.15 };
/** Further before the wall than this, studs, a line is not on it. */
const BEFORE = 1.5;
/** The furthest a line is stood off a wall, studs. */
const OFF_MOST = 8;
/** How many times as far off as where it began a line may end on something. */
const FAR = [0.4, 2.2] as const;

/** `points` in as many even steps: each place, and how far along each point is, 0 to 1. */
function evenly(points: readonly { p: V3 }[]): { places: Vec[]; at: number[]; whole: number } {
	const far = [0];
	for (let i = 1; i < points.length; i++)
		far.push(far[i - 1] + length(sub(points[i].p, points[i - 1].p)));
	const whole = far[far.length - 1];
	const places: Vec[] = [];
	for (let j = 0, i = 1; j <= PLACES; j++) {
		const to = (whole * j) / PLACES;
		while (i < points.length - 1 && far[i] < to) i++;
		const [a, b] = [points[i - 1].p, points[i].p];
		places.push(add(a, sub(b, a), (to - far[i - 1]) / (far[i] - far[i - 1] || 1)));
	}
	return { places, at: far.map((v) => v / (whole || 1)), whole };
}

export interface Airs {
	eye: V3;
	back: V3;
	/** What is behind a place, `share` of the way along; null for nothing. */
	seen: (place: Vec, share: number) => Seen | null;
	/** How far off what it goes round it is, studs. */
	clear: number;
	closed: boolean;
	/** It has too few points to go round anything: it is given one at each touch. */
	bends?: boolean;
}

export function aired<T extends { p: Vec }>(points: readonly T[], airs: Airs): Aired<T> {
	const { eye, back, closed } = airs;
	const as = { points: [...points] };
	if (points.length < 2) return as;
	const { places, at, whole } = evenly(points);
	if (!(whole > 0.1)) return as;
	const met = places.map((place, j) => airs.seen(place, j / PLACES));
	const seen = met.filter((one) => one !== null);
	if (seen.length === 0) return as;
	const sum = seen.reduce<Vec>((all, { n }) => add(all, n), [0, 0, 0]);
	const n = unit(sum);
	const isWall = length(sum) / seen.length > WALL.one && dot(n, back) > WALL.seen;
	if (closed) {
		if (seen.length < PLACES / 2 || !isWall) return as;
		// Round as it was drawn, on the wall itself.
		const c = scaled(
			seen.reduce<Vec>((all, { p }) => add(all, p), [0, 0, 0]),
			1 / seen.length,
		);
		const on = points.map(({ p }) => onPlane(eye, sub(p, eye), c, n));
		if (!on.every((p) => p !== null)) return as;
		const out = Math.max(0, ...seen.map(({ p }) => dot(sub(p, c), n)));
		return { points: points.map((q, i) => ({ ...q, p: on[i] as Vec })), wall: { n, out } };
	}

	const deep = (p: V3) => -dot(sub(p, eye), back);
	const to = straight(places, met, { eye, back, whole });
	const string = taut(places, met, to, deep, isWall ? 0 : airs.clear);
	const pull = string.length > 2;
	/** One over how far off the string is, less what the straight way there is: the more the nearer. */
	const nearer = (share: number) => {
		const j = share * PLACES;
		let i = 1;
		while (i < string.length - 1 && string[i].j < j) i++;
		const [a, b] = [string[i - 1], string[i]];
		const k = Math.min(PLACES - 1, Math.floor(j));
		const way = (1 - (j - k)) / to(places[k]) + (j - k) / to(places[k + 1]);
		return a.near + ((b.near - a.near) * (j - a.j)) / (b.j - a.j) - way;
	};
	const lies = (p: V3, share: number): Vec => {
		const far = 1 / (1 / to(p) + (pull ? Math.max(0, nearer(share)) : 0));
		return add(eye, sub(p, eye), far / Math.max(1e-6, deep(p)));
	};
	let way = points.map((q, i) => ({ q, share: at[i] }));
	if (airs.bends && pull) {
		for (const { j } of string.slice(1, -1)) {
			const share = j / PLACES;
			if (way.some((one) => Math.abs(one.share - share) < 0.4 / PLACES)) continue;
			const after = way.findIndex((one) => one.share > share);
			way.splice(after, 0, { q: { ...way[after - 1].q, p: places[j] }, share });
		}
		way = way.sort((a, b) => a.share - b.share);
	}
	const laid = way.map(({ q, share }) => ({ ...q, p: lies(q.p, share) }));
	if (!isWall) return { points: laid };
	// Along a wall, and not only from one thing to another.
	let by = 0;
	let out = 0;
	for (let j = 1; j < PLACES; j++) {
		const one = met[j];
		if (!one) continue;
		const before = dot(sub(one.p, lies(places[j], j / PLACES)), n);
		if (before <= -BEFORE) continue;
		by++;
		out = Math.max(out, before);
	}
	return by >= PLACES / 2 ? { points: laid, wall: { n, out } } : { points: laid };
}

/** How far off a place of the line is, by way of what its ends met: from one to the other, or as much nearer or further all along. */
function straight(
	places: readonly Vec[],
	met: readonly (Seen | null)[],
	{ eye, back, whole }: { eye: V3; back: V3; whole: number },
): (p: V3) => number {
	const x = unit(cross(Math.abs(back[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], back));
	const y = cross(back, x);
	const deep = (p: V3) => -dot(sub(p, eye), back);
	/** Where on the page it is, as the camera has it. */
	const page = (p: V3): [number, number] => {
		const v = sub(p, eye);
		return [dot(v, x) / deep(p), dot(v, y) / deep(p)];
	};
	const [first, last] = [places[0], places[places.length - 1]];
	const [a, b] = [page(first), page(last)];
	const ab = [b[0] - a[0], b[1] - a[1]];
	const long = ab[0] ** 2 + ab[1] ** 2;
	const [from, end] = [deep(first), deep(last)];
	const depthOf = (one: Seen | null) => (one ? deep(one.p) : null);
	const start = depthOf(met[0]);
	let stop = depthOf(met[met.length - 1]);
	// What is far behind, or right in front of the camera, is not what it is hung on.
	const off = start !== null && stop !== null ? offOf(stop) / offOf(start) : 1;
	if (off < FAR[0] || off > FAR[1]) stop = null;
	if (
		start !== null &&
		stop !== null &&
		long > 1e-5 * narrower() ** 2 &&
		Math.abs(stop - start) < 4 + 4 * whole
	) {
		const [one, two] = [1 / start - 1 / from, 1 / stop - 1 / end];
		return (p) => {
			const f = page(p);
			const s = between(((f[0] - a[0]) * ab[0] + (f[1] - a[1]) * ab[1]) / long, 0, 1);
			return 1 / (1 / deep(p) + one + (two - one) * s);
		};
	}
	let times = start !== null ? start / from : stop !== null ? stop / end : 1;
	if (start === null && stop === null)
		met.forEach((one, i) => {
			if (one) times = Math.min(times, deep(one.p) / deep(places[i]));
		});
	return (p) => deep(p) * times;
}

/** The places where a string pulled taut from end to end touches, each with one over how far off it is there. */
function taut(
	places: readonly Vec[],
	met: readonly (Seen | null)[],
	to: (p: V3) => number,
	deep: (p: V3) => number,
	clear: number,
): { j: number; near: number }[] {
	const string: { j: number; near: number }[] = [];
	places.forEach((place, j) => {
		const one = j > 0 && j < places.length - 1 ? met[j] : null;
		const way = 1 / to(place);
		const near = one ? Math.max(way, 1 / Math.max(0.05, deep(add(one.p, one.n, clear)))) : way;
		while (string.length > 1) {
			const [a, b] = string.slice(-2);
			if ((b.near - a.near) * (j - a.j) > (near - a.near) * (b.j - a.j) + 1e-9 * narrower() ** 2)
				break;
			string.pop();
		}
		string.push({ j, near });
	});
	return string;
}

/** `f`, which goes along `wall`, clear of it by as much as its pieces reach back. */
export function standOff(own: PathShape, { n, out }: NonNullable<Aired<never>["wall"]>): PathShape {
	const f = { ...own, face: n };
	const at = f.pts.reduce((sum, { p }) => sum + dot(p, n), 0) / f.pts.length;
	let low = at;
	for (const { p, x, y, z, s } of shapePieces(f)) {
		const half =
			Math.abs(dot(x, n)) * s[0] + Math.abs(dot(y, n)) * s[1] + Math.abs(dot(z, n)) * s[2];
		low = Math.min(low, dot(p, n) - half / 2);
	}
	const by = Math.min(OFF_MOST, out + at - low + 0.02);
	return { ...f, pts: f.pts.map((q) => ({ ...q, p: add(q.p, n, by) })) };
}

/** Whether its pieces hang down, so that the sheet it is drawn on is upright. */
export const hangsDown = (s: PathStyle): boolean =>
	!!s.sag || [s, ...(s.also ?? [])].some(({ tips }) => tips?.upright);

/** How far off what it goes round the middle of a line of `s` is. */
export function clearOf(s: PathStyle): number {
	const tip = s.tips?.list[0]?.size;
	return Math.max(s.w0, s.w1, tip ? Math.min(tip[0], tip[2]) : 0) / 2;
}
