/**
 * Strands that part: how far each leaves the line it began on, and how they
 * lie on what is under them where that falls away to either side.
 *
 * What is beside the line is had as an arc, for something round, and how much
 * higher or lower than that arc it is as far out as the furthest strand goes,
 * for all else. `drape.ts` feels for the three and keeps them on the points.
 */

import type { PathStyle, Vec } from "./recipe.js";

/** How far a lock has parted `at` along, 0 to 1, of what `spread` says. */
const parted = (at: number): number => 0.22 + 1.5 * at ** 1.7;

/** How far to the right of the line lock `k` is there. `u`, its place among them, and `j`, its chance, are a half at most either way. */
export function lockSide(
	{ spread, curl }: PathStyle,
	k: number,
	u: number,
	j: number,
	at: number,
): number {
	const curled = Math.sin(at * 7 + k) * curl * at ** 3 * 2.2 * 0.5 * (u < 0 ? -1 : 1);
	return spread * (u * parted(at) + 0.25 * j * at) + curled;
}

/**
 * How far out of it. Lying on something they go up from it and never down
 * into it, no further than their own height twice over, and down onto it again
 * as they end: `own` is how far along itself a lock is.
 */
export function lockOut(
	{ spread, lie = "free" }: PathStyle,
	j: number,
	at: number,
	own: number,
	high: number,
): number {
	const out = spread * 0.55 * j * parted(at);
	return lie === "free" ? out : Math.min(Math.abs(out), high * 2) * (1 - own ** 4);
}

/** The furthest from the line any lock is there. */
export const lockReach = ({ spread, curl }: PathStyle, at: number): number =>
	Math.max(0.1, spread * (0.5 * parted(at) + 0.125 * at) + curl * at ** 3 * 1.1);

/**
 * A place `side` along an arc that bends down by `turn` radians a stud: how
 * far across that is, how far up, and how much it is turned there.
 */
export function onArc(turn: number, side: number): Vec {
	const a = turn * side;
	if (Math.abs(a) < 1e-4) return [side, (-turn * side * side) / 2, a];
	return [Math.sin(a) / turn, (Math.cos(a) - 1) / turn, a];
}
