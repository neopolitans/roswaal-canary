/**
 * The places of a line that another is drawn to: where it begins and ends, its
 * corners, and the middle of one that is round. Handwriting is all corners,
 * and has none but its ends.
 */

import type { V3 } from "./ways.js";

const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** It is shut where its ends are no further apart than this share of its length. */
const SHUT = 0.025;
/** A corner is looked for over this share of the line to each side. */
const LOOK = 0.04;
/** It turns by so much at least there, as a cosine: 35 degrees. */
const TURNS = Math.cos((35 * Math.PI) / 180);
/** With more corners than this it is no shape. */
const MOST = 8;
/** How even a round line's distance from its middle is. */
const EVEN = 0.03;

export function lineMarks(all: readonly V3[]): V3[] {
	if (all.length < 2) return all.slice(0, 1);
	const run = [0];
	for (let i = 1; i < all.length; i++) run.push(run[i - 1] + far(all[i - 1], all[i]));
	const long = run[run.length - 1];
	const [first, last] = [all[0], all[all.length - 1]];
	if (!(long > 0)) return [first];
	const shut = far(first, last) < long * SHUT;
	if (shut && all.length > 8) {
		const middle = middleOf(all, run);
		const offs = all.map((p) => far(p, middle));
		const [least, most] = [Math.min(...offs), Math.max(...offs)];
		if (most - least < most * EVEN * 2) return [middle];
	}
	const corners = cornersOf(all, run, long * LOOK);
	return [first, ...(shut ? [] : [last]), ...(corners.length <= MOST ? corners : [])];
}

/** The middle of a line, each piece of it counted by its length. */
function middleOf(all: readonly V3[], run: readonly number[]): V3 {
	const sum = [0, 0, 0];
	for (let i = 1; i < all.length; i++)
		for (let w = 0; w < 3; w++) sum[w] += ((all[i][w] + all[i - 1][w]) / 2) * (run[i] - run[i - 1]);
	const long = run[run.length - 1];
	return [sum[0] / long, sum[1] / long, sum[2] / long];
}

function cornersOf(all: readonly V3[], run: readonly number[], look: number): V3[] {
	const found: { p: V3; at: number; turn: number }[] = [];
	const long = run[run.length - 1];
	let [a, b] = [0, 0];
	for (let i = 1; i < all.length - 1; i++) {
		if (run[i] < look || long - run[i] < look) continue;
		while (run[a + 1] <= run[i] - look) a++;
		b = Math.max(b, i);
		while (run[b] < run[i] + look) b++;
		const [u, v] = [all[a], all[b]];
		const [ax, ay, az] = [all[i][0] - u[0], all[i][1] - u[1], all[i][2] - u[2]];
		const [bx, by, bz] = [v[0] - all[i][0], v[1] - all[i][1], v[2] - all[i][2]];
		const size = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
		const turn = size > 0 ? (ax * bx + ay * by + az * bz) / size : 1;
		if (turn > TURNS) continue;
		const was = found.at(-1);
		// Of those within reach of each other, the one it turns most at.
		if (was && run[i] - was.at < look * 2) {
			if (turn < was.turn) found[found.length - 1] = { p: all[i], at: run[i], turn };
		} else found.push({ p: all[i], at: run[i], turn });
	}
	return found.map(({ p }) => p);
}
