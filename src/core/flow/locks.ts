/** Strands that part: how far each leaves the line it began on, and rises over what it lies on. */

import { chance } from "./along.js";
import type { PathStyle } from "./recipe.js";

/** A chance for the line of seed `seed`: the same each time for `i` and `k`. */
export const luckOf = (seed: number, i: number, k: number): number => chance(i, k + seed * 7.13);

/** Where lock `k` is among `locks`, and its chance, a half at most either way; and how much of the line it goes along. */
export const lockLuck = (seed: number, k: number, { locks, abreast, strays }: PathStyle) => ({
	u: k / (Math.round(locks) - 1) - 0.5,
	j: luckOf(seed, k, 1) - 0.5,
	short: 1 - (strays?.ends ?? (abreast ? 0 : 0.34)) * luckOf(seed, k, 2),
});

/** How far a lock has parted `at` along, 0 to 1, of what `spread` says. */
const parted = (at: number): number => 0.22 + 1.5 * at ** 1.7;

/** How far to the right of the line lock `k` is there. `u`, its place among them, and `j`, its chance, are a half at most either way. */
export function lockSide(
	{ spread, curl, abreast }: PathStyle,
	k: number,
	u: number,
	j: number,
	at: number,
): number {
	if (abreast) return spread * u;
	const curled = Math.sin(at * 7 + k) * curl * at ** 3 * 2.2 * 0.5 * (u < 0 ? -1 : 1);
	return spread * (u * parted(at) + 0.25 * j * at) + curled;
}

/**
 * How far out of it. Lying on something they go up from it and never down
 * into it, no further than their own height twice over, and down onto it again
 * as they end: `own` is how far along itself a lock is.
 */
export function lockOut(
	{ spread, abreast, lie = "free" }: PathStyle,
	j: number,
	at: number,
	own: number,
	high: number,
): number {
	if (abreast) return 0;
	const out = spread * 0.55 * j * parted(at);
	return lie === "free" ? out : Math.min(Math.abs(out), high * 2) * (1 - own ** 4);
}

/** The furthest from the line any lock is there. */
export const lockReach = ({ spread, curl, abreast }: PathStyle, at: number): number =>
	Math.max(
		0.1,
		abreast ? spread / 2 : spread * (0.5 * parted(at) + 0.125 * at) + curl * at ** 3 * 1.1,
	);
