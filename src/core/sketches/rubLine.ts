/**
 * What a rubber leaves of a sketch's line: it is cut where the spot was on it,
 * across all of its width, and each part stays as it lay. Where the line is on
 * the page is the caller's to say, so nothing here knows of a camera.
 */

import { finePoints, POINT, thinned } from "./line.js";
import { keptLine, type SketchLine } from "./sketch.js";

/** Where a point of a line is on the page, and how many of its studs a pixel there is. */
export type OnPage = (
	x: number,
	y: number,
	z: number,
) => readonly [x: number, y: number, studs: number];

/** Studs a pixel there, less than which a place is at the camera. */
export const NEAREST = 1e-5;

/** What is shorter than a line and a half is wide goes too, or than this, in pixels. */
const SCRAP = { wide: 1.5, most: 24 };

/** How far `x`, `y` is from the way through `places`, x and y of each in turn. */
export function offWay(places: readonly number[], x: number, y: number): number {
	let least = Number.POSITIVE_INFINITY;
	for (let i = 0; i < places.length; i += 2) {
		const j = Math.max(0, i - 2);
		const [ax, ay] = [places[j], places[j + 1]];
		const [dx, dy] = [places[i] - ax, places[i + 1] - ay];
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
		least = Math.min(least, Math.hypot(x - ax - dx * t, y - ay - dy * t));
	}
	return least;
}

/** What is left of `line` once a spot `r` pixels round went through `places`: itself where it was not on it. */
export function rubbedLine(
	line: SketchLine,
	places: readonly number[],
	r: number,
	page: OnPage,
): readonly SketchLine[] {
	const { points: from, wide } = line;
	const [, , px] = page(from[0], from[1], from[2]);
	// So fine that a cut is where the spot was, whatever its points are apart.
	const q = finePoints(from, wide, Math.max(px * Math.max(1.5, r / 4), wide * 0.02));
	const n = q.length / POINT;
	const gone = new Uint8Array(n);
	const at = new Float64Array(n * 2);
	let any = false;
	for (let i = 0; i < n; i++) {
		const o = i * POINT;
		const [x, y, studs] = page(q[o], q[o + 1], q[o + 2]);
		at[i * 2] = x;
		at[i * 2 + 1] = y;
		// At the camera or behind it nothing is under the hand.
		if (studs < NEAREST || offWay(places, x, y) > r + wide / 2 / studs) continue;
		gone[i] = 1;
		any = true;
	}
	if (!any) return [line];
	const least = Math.min(SCRAP.most, Math.max(4, (SCRAP.wide * wide) / px));
	const out: SketchLine[] = [];
	for (let i = 0; i < n; i++) {
		if (gone[i]) continue;
		const start = i;
		let long = 0;
		while (i < n - 1 && !gone[i + 1]) {
			long += Math.hypot(at[i * 2 + 2] - at[i * 2], at[i * 2 + 3] - at[i * 2 + 1]);
			i++;
		}
		if (long < least) continue;
		const part = thinned(q.slice(start * POINT, (i + 1) * POINT), px * 0.15);
		out.push(keptLine({ ...line, points: part }));
	}
	return out;
}
