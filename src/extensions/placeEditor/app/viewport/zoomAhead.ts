/**
 * A pinch, or a wheel turned: a zoom along the middle of the view. As a drag
 * that zooms does (`zoomOn.ts`) it slows down before what stands there and
 * stops, so that it does not end inside a wall.
 *
 * Another pinch begun there goes on through. A wheel has no such end: turned
 * on it holds a few notches, and then it goes through, by whole strides, as
 * walls are crossed with it all the time. What stands close behind a wall is
 * of the same wall. Back is free, whatever is behind the camera; and a pinch
 * drawn back is where it was.
 */

import { MIN_DIST, zoomThrough } from "./tools.js";
import { STOPS, THERE } from "./zoomOn.js";

/** How much a wheel is turned at a wall before it goes through, as the logarithm of a zoom: three notches. */
const HOLDS = 0.36;
/** Through a wall it goes at least so many times as far as it stops before it, for a zoom of e. */
const STRIDE = { hand: 2, wheel: 4 };

export class ZoomAhead {
	private through: boolean | null = null;
	/** How far off what is looked at would be with nothing in its way, for a pinch to come back by. */
	private free: number;
	/** How much further ahead the camera would be. */
	private owed = 0;
	private held = 0;

	/** `dist`: how far off what is looked at is. */
	constructor(
		dist: number,
		private readonly by: "hand" | "wheel",
		private readonly least = MIN_DIST,
	) {
		this.free = dist;
	}

	/**
	 * How far ahead the camera goes for `factor` times as far off. `dist`: how
	 * far off what is looked at is now; `far`: what stands ahead, null for
	 * nothing; and `stops`, how near that it stops.
	 */
	goes(factor: number, dist: number, far: number | null, stops = STOPS): number {
		if (!(factor > 0) || !Number.isFinite(factor)) return 0;
		const hand = this.by === "hand";
		const was = hand ? this.free : dist;
		const next = zoomThrough(was, factor, this.least);
		const want = was - next.dist + next.advance;
		this.free = next.dist;
		const isThere = far !== null && far <= stops * THERE;
		this.through ??= isThere;
		if (want <= 0) {
			this.held = 0;
			// Out of it again: the next wall is one to stop at.
			if (!isThere) this.through = false;
			const paid = Math.min(this.owed, -want);
			this.owed -= paid;
			return want + paid;
		}
		if (this.through) {
			if (isThere) return Math.max(want, -Math.log(factor) * stops * STRIDE[this.by]);
			this.through = false;
		}
		if (far === null) return want;
		const room = Math.max(0, far - stops);
		const goes = room > 0 ? room * (1 - Math.exp(-want / room)) : 0;
		if (hand) this.owed += want - goes;
		else if (isThere) {
			this.held -= Math.log(factor);
			if (this.held >= HOLDS - 1e-9) this.through = true;
		}
		return goes;
	}
}
