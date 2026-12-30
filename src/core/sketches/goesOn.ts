/**
 * One line along several edges, with no stop: where the hand turns off one and
 * another is there, the line goes over to that at the place they meet. As with
 * a pencil on a desk full of rulers (May, 30 Dec 2026: "select the direction
 * they're going in one continuous movement uninterrupted").
 */

import { type At, angleOn, type Edge, into, outOf, type Pose } from "./drafting.js";

/** A place `s` along an edge, or round it, on the sheet. */
export const placeOf = (edge: Edge, t: Pose, s: number): At =>
	"round" in edge
		? outOf(t, [Math.cos(s) * edge.round, Math.sin(s) * edge.round])
		: outOf(t, [edge.o[0] + edge.d[0] * s, edge.o[1] + edge.d[1] * s]);

/**
 * How far a place is off an edge, on the sheet, and how far along it is
 * nearest; `side`: off the way it goes, which one past its end is not.
 */
export function offEdge(edge: Edge, t: Pose, at: At): { s: number; off: number; side: number } {
	const [x, y] = into(t, at);
	if ("round" in edge) {
		const s = angleOn(edge, x, y);
		const off = Math.hypot(x - Math.cos(s) * edge.round, y - Math.sin(s) * edge.round);
		return { s, off: off * t.big, side: Math.abs(Math.hypot(x, y) - edge.round) * t.big };
	}
	const { o, d, lo, hi } = edge;
	const s = Math.max(lo, Math.min(hi, (x - o[0]) * d[0] + (y - o[1]) * d[1]));
	return {
		s,
		off: Math.hypot(x - o[0] - d[0] * s, y - o[1] - d[1] * s) * t.big,
		side: Math.abs((x - o[0]) * d[1] - (y - o[1]) * d[0]) * t.big,
	};
}

const LOOKS = 120;
const GOLD = (Math.sqrt(5) - 1) / 2;
/**
 * Where an edge is met by another: how far along each, nearest to `near` of the
 * other. `on`: a place of the other from `lo` to `hi`, on this one's sheet; null
 * where it is not seen. `within`: so near, on the sheet, they meet.
 */
export function meeting(
	edge: Edge,
	t: Pose,
	other: { lo: number; hi: number; on: (s: number) => At | null },
	near: number,
	within: number,
): { s: number; other: number } | null {
	const { lo, hi, on } = other;
	const off = (s: number): number => {
		const at = on(s);
		return at ? offEdge(edge, t, at).off : Number.POSITIVE_INFINITY;
	};
	const step = (hi - lo) / LOOKS;
	const seen = Array.from({ length: LOOKS + 1 }, (_, i) => off(lo + step * i));
	let best: number | null = null;
	for (let i = 0; i <= LOOKS; i++) {
		const [was, now, next] = [seen[i - 1], seen[i], seen[i + 1]];
		if (now > (was ?? now) || now > (next ?? now)) continue;
		let [a, b] = [Math.max(lo, lo + step * (i - 1)), Math.min(hi, lo + step * (i + 1))];
		for (let k = 0; k < 48; k++) {
			const [p, q] = [b - (b - a) * GOLD, a + (b - a) * GOLD];
			if (off(p) < off(q)) b = q;
			else a = p;
		}
		// An end is an end, and not nearly one.
		const s = [lo, hi, (a + b) / 2].reduce((one, two) =>
			off(two) < off(one) - 1e-7 && Math.abs(two - one) > 1e-6 ? two : one,
		);
		const own = Math.abs(s - (a + b) / 2) < step * 1.5 ? s : (a + b) / 2;
		if (off(own) > within) continue;
		if (best === null || Math.abs(own - near) < Math.abs(best - near)) best = own;
	}
	const at = best === null ? null : on(best);
	return best === null || !at ? null : { s: offEdge(edge, t, at).s, other: best };
}
