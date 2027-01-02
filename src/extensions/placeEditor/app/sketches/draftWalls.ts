/**
 * What of a drafting tool's edges is inside a wall, or behind one. The tools
 * are drawn before all there is, so that they can always be taken hold of; and
 * a curve that went into a building looked as one before it does, until it was
 * drawn and the half of it was gone (May, 2 Jan 2027). Those stretches are
 * marked, and where an edge goes through a surface is a dot: there a line that
 * is to be seen begins, or ends.
 */

import type { At, Edge, Pose } from "../../../../core/sketches/drafting.js";
import { placeOf } from "../../../../core/sketches/goesOn.js";

export interface Walls {
	/** The stretches one does not see, as places of the sheet. */
	hidden: At[][];
	/** Where an edge goes into something, or comes out of it. */
	through: At[];
}

/** A place is looked for this many times more closely where an edge is lost to sight. */
const CLOSER = 7;

/**
 * `behind`: how far behind what is seen there a place of the sheet is, in
 * studs; less than nothing before it. `many`: into so many pieces the edge is
 * looked through. `near`: nearer to a surface than this it lies on it.
 */
export function wallsOf(
	edge: Edge,
	t: Pose,
	many: number,
	near: number,
	behind: (at: At) => number,
): Walls {
	const around = "round" in edge && edge.lo === undefined;
	const [lo, hi] = "round" in edge ? [edge.lo ?? 0, edge.hi ?? Math.PI * 2] : [edge.lo, edge.hi];
	const at = (s: number): At => placeOf(edge, t, s);
	const along = (i: number): number => lo + ((hi - lo) * i) / many;
	const lost = Array.from({ length: many + 1 }, (_, i) => behind(at(along(i))) > near);
	const walls: Walls = { hidden: [], through: [] };
	let part: At[] = lost[0] ? [at(lo)] : [];
	for (let i = 1; i <= many; i++) {
		if (lost[i] !== lost[i - 1]) {
			// The place between the two at which it is lost, or seen again.
			let [a, b] = [along(i - 1), along(i)];
			for (let n = 0; n < CLOSER; n++) {
				const middle = (a + b) / 2;
				if (behind(at(middle)) > near === lost[i - 1]) a = middle;
				else b = middle;
			}
			const [seen, gone] = lost[i] ? [a, b] : [b, a];
			part.push(at(seen));
			// Through a surface it is as far off as that is: past the side of something nearer it leaps.
			if (behind(at(gone)) < near * 3 + Math.abs(along(1) - along(0)) * t.big)
				walls.through.push(at(seen));
			if (!lost[i]) {
				walls.hidden.push(part);
				part = [];
			}
		}
		if (lost[i]) part.push(at(along(i)));
	}
	if (part.length > 1) {
		// All the way round, the last stretch goes on as the first.
		if (around && lost[0] && walls.hidden.length > 0) walls.hidden[0].unshift(...part);
		else walls.hidden.push(part);
	}
	return walls;
}
