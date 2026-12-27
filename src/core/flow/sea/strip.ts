/**
 * Long thin things with two edges, cut only where they bend or widen: a blade
 * of water, a ribbon, a line of foam over a surface. Two pieces share their
 * edge, so there is no step where one ends and the next begins.
 */

import { four, type Skin, three } from "./skin.js";
import { add, cross, dot, size, sub, unit, type V } from "./vec.js";

/** How far `p` is off the line from `a` to `b`. */
function offLine(p: V, a: V, b: V): number {
	const way = unit(sub(b, a));
	const to = sub(p, a);
	return size(sub(to, add([0, 0, 0], way, dot(to, way))));
}

/** What is between `left` and `right`, as many pieces as keep within `off` of both. Where the two meet it is a point. */
export function strip(k: Skin, left: readonly V[], right: readonly V[], off: number): void {
	const n = left.length - 1;
	const fits = (j: number, e: number) => {
		for (let i = j + 1; i < e; i++)
			if (offLine(left[i], left[j], left[e]) > off || offLine(right[i], right[j], right[e]) > off)
				return false;
		return true;
	};
	const meets = (i: number) => size(sub(left[i], right[i])) < 1e-3;
	for (let j = 0; j < n; ) {
		let e = j + 1;
		while (e < n && fits(j, e + 1)) e++;
		if (meets(j) && meets(e)) {
			j = e;
			continue;
		}
		if (meets(j)) three(k, left[j], right[e], left[e]);
		else if (meets(e)) three(k, left[j], right[j], left[e]);
		else four(k, left[j], right[j], right[e], left[e]);
		j = e;
	}
}

/** The two edges of a line through `pts`, `wide(t)` across and lying against `up(i)`. */
export function edges(
	pts: readonly V[],
	wide: (t: number) => number,
	up: (i: number) => V,
): [V[], V[]] {
	const n = pts.length - 1;
	const left: V[] = [];
	const right: V[] = [];
	pts.forEach((p, i) => {
		const way = unit(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
		const side = unit(cross(way, up(i)));
		const w = Math.max(0, wide(i / n)) / 2;
		left.push(add(p, side, -w));
		right.push(add(p, side, w));
	});
	return [left, right];
}

/** Points in rows, those of one row beside those of the next: each four of them a piece, in the colour `dye` sets before it, or left out where that says no. */
export function net(
	k: Skin,
	rows: readonly (readonly V[])[],
	dye: (row: number, at: number) => boolean,
): void {
	for (let i = 0; i + 1 < rows.length; i++)
		for (let j = 0; j + 1 < rows[i].length; j++)
			if (dye(i, j)) four(k, rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
}
