/**
 * How a line thins or swells towards its ends: how far in from each that
 * starts, and the way it goes there.
 *
 * What a piece's width comes to, in order: the width curve there, or `w1`
 * where there is none; times the taper, which goes from `w0` or `w2` of `w1`
 * at the very end to all of it where the taper is over; times what the
 * line's points have of their own, a pencil's pressure or a hand's; never
 * less than `LEAST_WIDTH`; and of that a strand's own part. A thickness goes
 * the same way, from `thick0` and `thick2`. A style with no taper goes from
 * `w0` to `w1` and on to `w2` in thirds, as lines first did.
 */

import { clamp } from "./along.js";
import type { PathStyle, Taper, TaperEnd } from "./recipe.js";
import { holdTip } from "./tips.js";

/** How short pieces get in a taper, of those along the middle: they thin with it, down to this. */
const SHORT = 0.5;
/** Steps a line's pace is worked out in. */
const PACES = 96;

/** How much of the middle there is `u` of the way in from an end, 0 to 1: `shape` 0 for fine, a half for round and 1 for blunt. */
export function taperAt(u: number, shape: number): number {
	if (u <= 0) return 0;
	if (u >= 1) return 1;
	// The end of an oval; drawn in for a fine one, squarer for a blunt one.
	const bow = shape <= 0.5 ? 2 : 2 * 2.6 ** (shape * 2 - 1);
	const root = shape <= 0.5 ? 0.75 * (2 / 0.75) ** (shape * 2) : bow;
	return (1 - (1 - u) ** bow) ** (1 / root);
}

/** Whether pieces are as high as they are thick, not as they are wide; and whether they stand on their line. */
const isFlat = (s: PathStyle): boolean =>
	(s.strands ?? 1) < 2 && (s.shape === "plate" || s.shape === "scale");
const stands = (s: PathStyle): boolean => (s.strands ?? 1) < 2 && s.shape === "fin";

/** How far over what it lies on a line runs, for its pieces to lie on that where it is `width` wide and `thick` thick. */
function restAt(s: PathStyle, width: number, thick: number): number {
	const { tips } = s;
	if (tips) {
		// Copies held by their middle are half their height over it, the first of them.
		if (tips.at !== "middle") return 0;
		const { box } = holdTip(tips.list[0], tips);
		return (box[1] * width) / box[0] / 2;
	}
	return stands(s) ? 0 : (isFlat(s) ? thick : width) / 2;
}
/** That along its middle. */
export const restOf = (s: PathStyle): number => restAt(s, s.w1, s.thick);

/** How much further than that where it is `width` wide and `thick` thick: down onto it, where that is less. */
export const restMore = (s: PathStyle, width: number, thick: number): number =>
	restAt(s, width, thick) - restOf(s);

/** How much of a line `length` studs long each of its tapers takes. Two that would run into each other meet instead. */
export function taperShares({ start, end = start }: Taper, length: number): [number, number] {
	const share = ({ long, studs }: TaperEnd) => clamp(studs ? long / length : long, 0, 1);
	const from = share(start);
	const to = share(end);
	const both = Math.max(1, from + to);
	return [from / both, to / both];
}

/** The two tapers of one line, or none. */
export class Tapers {
	/** How much of the line each takes. */
	private from = 0;
	private to = 0;
	private shape0 = 0;
	private shape2 = 0;

	constructor(private readonly s: PathStyle) {}

	/** For a line `length` studs long. */
	over(length: number): void {
		const { taper } = this.s;
		if (!taper) return;
		[this.from, this.to] = taperShares(taper, length);
		this.shape0 = taper.start.shape;
		this.shape2 = (taper.end ?? taper.start).shape;
	}

	/** What is times the middle `at` along, 0 to 1: `start` of it at one end and `end` at the other. */
	times(at: number, start: number, end: number): number {
		if (at < this.from) return start + (1 - start) * taperAt(at / this.from, this.shape0);
		if (1 - at < this.to) return end + (1 - end) * taperAt((1 - at) / this.to, this.shape2);
		return 1;
	}
}

/**
 * Where along a line its pieces end where they are not all as long: shorter
 * in a taper, as they are narrower, and where its points say so.
 */
export class Pace {
	/** How many pieces' worth there is up to each step, of as many as there would be all alike; the last is 1. */
	private readonly far = new Float64Array(PACES + 1);
	/** How many times as many pieces there are as there would be all alike. */
	more = 1;

	/** `long`, how long a piece is at a place along the line, of its usual length. */
	set(long: (at: number) => number): void {
		const { far } = this;
		far[0] = 0;
		for (let i = 1; i <= PACES; i++)
			far[i] = far[i - 1] + 1 / PACES / Math.max(SHORT / 4, long((i - 0.5) / PACES));
		this.more = far[PACES];
		for (let i = 1; i <= PACES; i++) far[i] /= this.more;
	}

	/** How many of all the pieces come before `at`. */
	before(at: number): number {
		const x = clamp(at, 0, 1) * PACES;
		const i = Math.min(PACES - 1, Math.floor(x));
		return this.far[i] + (this.far[i + 1] - this.far[i]) * (x - i);
	}

	/** Puts `count` + 1 even `steps` where so many of the pieces come before each. */
	spread(steps: Float64Array, count: number): void {
		const { far } = this;
		let j = 0;
		for (let i = 0; i <= count; i++) {
			while (j < PACES - 1 && far[j + 1] < steps[i]) j++;
			steps[i] = clamp((j + (steps[i] - far[j]) / (far[j + 1] - far[j])) / PACES, 0, 1);
		}
	}
}

/** How long a piece is where a taper leaves `part` of the middle's width, of its usual length. */
export const shortened = (part: number): number => clamp(part, SHORT, 1);
