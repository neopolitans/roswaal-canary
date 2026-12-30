/**
 * How far off what a drag takes along is. It was as far as the point the
 * camera turns round, wherever that had got to: once one had zoomed in, that
 * is a stud or two away, and a drag that began on a mountain crept.
 */

/** Longer than this between two moves of a hand, and it is another drag, in milliseconds. */
export const DRAG_GAP = 220;
/** At most so many times as far as the point turned round, or so many studs, whichever is more: a hand that slips over the rim of a roof is not to be a mile away. */
const MOST = { times: 8, studs: 240 };
/** Of what is met, a little less, so that the thing stays by the hand. */
const SHARE = 0.8;

/** `dist`: to the point turned round. `met`: to what is under the hand; null for the sky. */
export function dragReach(dist: number, met: number | null): number {
	if (met === null || !Number.isFinite(met)) return dist;
	return Math.max(dist, Math.min(met * SHARE, Math.max(dist * MOST.times, MOST.studs)));
}
