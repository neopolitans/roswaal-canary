/**
 * Which lines of a sketch are details of another: the triangles, the rings or
 * the slips drawn under a string, which are a sketch of what is to hang on it
 * and no lines of their own to follow.
 *
 * A line is a detail of the one before it that it hangs from, straight or by
 * another detail: it was drawn after that in one go (they share a `group`), it
 * touches it, and it is much smaller. Nothing is ever lost by a wrong guess: a
 * detail only fades with its line, and is there to be followed by itself.
 */

import { POINT } from "./line.js";
import type { SketchLine } from "./sketch.js";

/** How large a detail is at the most, of its line: corner to corner of the box round each. */
const SMALL = 0.4;
/** Drawn soon after: it is of one of the last lines of its group, or by one of the last details of those. */
const LATELY = { lines: 24, parts: 60 };
/** How near it comes to what it hangs from: so many times as wide as the two are, and of its own size. */
const NEAR = { wide: 2.5, own: 0.12 };

interface Box {
	low: [number, number, number];
	high: [number, number, number];
	size: number;
}
const boxes = new WeakMap<Float64Array, Box>();
/** The box round a line's points, and how long that is from corner to corner. */
export function boxOf({ points }: Pick<SketchLine, "points">): Box {
	let box = boxes.get(points);
	if (!box) {
		const low: Box["low"] = [Infinity, Infinity, Infinity];
		const high: Box["high"] = [-Infinity, -Infinity, -Infinity];
		for (let i = 0; i < points.length; i += POINT)
			for (let k = 0; k < 3; k++) {
				low[k] = Math.min(low[k], points[i + k]);
				high[k] = Math.max(high[k], points[i + k]);
			}
		box = { low, high, size: Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) };
		boxes.set(points, box);
	}
	return box;
}

/** How near `a` comes to `b`, its points to the stretches between those of `b`; Infinity where that is further than `most`. */
function apart(a: SketchLine, b: SketchLine, most: number): number {
	const [p, q] = [boxOf(a), boxOf(b)];
	for (let k = 0; k < 3; k++)
		if (p.low[k] > q.high[k] + most || q.low[k] > p.high[k] + most) return Infinity;
	const [u, v] = [a.points, b.points];
	let least = most * most;
	let near = false;
	for (let i = 0; i < u.length; i += POINT)
		for (let j = 0; j < v.length; j += POINT) {
			const n = j + POINT < v.length ? j + POINT : j;
			let along = 0;
			let long = 0;
			for (let k = 0; k < 3; k++) {
				const d = v[n + k] - v[j + k];
				along += (u[i + k] - v[j + k]) * d;
				long += d * d;
			}
			const t = long > 0 ? Math.min(1, Math.max(0, along / long)) : 0;
			let off = 0;
			for (let k = 0; k < 3; k++) off += (u[i + k] - v[j + k] - (v[n + k] - v[j + k]) * t) ** 2;
			if (off <= least) [least, near] = [off, true];
		}
	return near ? Math.sqrt(least) : Infinity;
}

const isIn = (line: SketchLine): boolean => !line.note && line.points.length >= POINT;

const found = new WeakMap<readonly SketchLine[], ReadonlyMap<SketchLine, SketchLine>>();
/** For each detail among `lines`, in the order they were drawn, the line it is of. Worked out once for a list. */
export function mainsIn(lines: readonly SketchLine[]): ReadonlyMap<SketchLine, SketchLine> {
	const had = found.get(lines);
	if (had) return had;
	const main = new Map<SketchLine, SketchLine>();
	/** The lines of the group so far that are no details, and what is of each. */
	let whole: { line: SketchLine; parts: SketchLine[] }[] = [];
	let group: number | undefined;
	for (const line of lines) {
		if (line.lies?.group !== group) whole = [];
		group = line.lies?.group;
		if (group === undefined || !isIn(line)) continue;
		const { size } = boxOf(line);
		const off = (other: SketchLine) =>
			apart(line, other, Math.max((line.wide + other.wide) * NEAR.wide, size * NEAR.own));
		let of: (typeof whole)[number] | undefined;
		// Of the line itself that it is nearest to; else of what already hangs there, as a ring from its cord.
		for (const by of [
			(one: (typeof whole)[number]) => off(one.line),
			({ parts }: (typeof whole)[number]) =>
				Math.min(Infinity, ...parts.slice(-LATELY.parts).map(off)),
		]) {
			let least = Infinity;
			for (const one of whole.slice(-LATELY.lines)) {
				if (size > boxOf(one.line).size * SMALL) continue;
				const far = by(one);
				if (far < least) [least, of] = [far, one];
			}
			if (of) break;
		}
		if (of) {
			of.parts.push(line);
			main.set(line, of.line);
		} else whole.push({ line, parts: [] });
	}
	found.set(lines, main);
	return main;
}

/** Two that begin nearer each other than this, of the line's length, are one thing: a flag drawn in two strokes. */
const ONE = 0.045;
/** How many things hang from `line`: of its `details` those that touch it, each place of it counted once. */
export function hangingFrom(line: SketchLine, details: readonly SketchLine[]): number {
	const { points } = line;
	const far: number[] = [0];
	for (let i = POINT; i < points.length; i += POINT)
		far.push(
			far[far.length - 1] +
				Math.hypot(...[0, 1, 2].map((k) => points[i + k] - points[i + k - POINT])),
		);
	const long = far[far.length - 1];
	const at: number[] = [];
	for (const one of details) {
		if (boxOf(one).size < line.wide * 3) continue;
		const most = Math.max((one.wide + line.wide) * NEAR.wide, boxOf(one).size * NEAR.own);
		if (apart(one, line, most) === Infinity) continue;
		// Where it is, by its middle: one drawn as a zigzag touches at both its ends.
		const { low, high } = boxOf(one);
		const mid = [0, 1, 2].map((k) => (low[k] + high[k]) / 2);
		let least = Infinity;
		let best = 0;
		// Between its points too: a straight line has few.
		for (let i = 0; i + POINT < points.length; i += POINT) {
			const run = [0, 1, 2].map((k) => points[i + POINT + k] - points[i + k]);
			const off = [0, 1, 2].map((k) => mid[k] - points[i + k]);
			const whole = run[0] ** 2 + run[1] ** 2 + run[2] ** 2;
			const t =
				whole > 0
					? Math.min(1, Math.max(0, (off[0] * run[0] + off[1] * run[1] + off[2] * run[2]) / whole))
					: 0;
			const d = Math.hypot(...off.map((v, k) => v - run[k] * t));
			if (d < least) [least, best] = [d, far[i / POINT] + Math.sqrt(whole) * t];
		}
		at.push(best);
	}
	at.sort((a, b) => a - b);
	return at.filter((d, i) => i === 0 || d - at[i - 1] > long * ONE).length;
}
