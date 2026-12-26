/**
 * When a pen that is still down has come to rest, which is what asks for the
 * clean shape of what it drew.
 *
 * A pen held still trembles, and a careful line is slow. So a rest is a while
 * in which the pen stays in a small circle and goes nowhere on the whole,
 * much more slowly than just before. The shorter the time asked for, the
 * smaller the circle: a hand slows down at every corner, and only a true stop
 * may count.
 */

import { within } from "./plane.js";

/** The times to keep still for that there are to choose from, in seconds. */
export const REST_TIMES = [
	0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5,
] as const;
/** The one to start with. */
export const REST_TIME = 0.4;

/** The one of `REST_TIMES` nearest `seconds`. */
export const restTime = (seconds: number): number =>
	REST_TIMES.reduce<number>(
		(a, b) => (Math.abs(b - seconds) < Math.abs(a - seconds) ? b : a),
		REST_TIMES[0],
	);

/** The most places kept: the oldest go first. */
const KEPT = 4000;
/** How long after a rest a pen that goes on had not yet seen the shape, in milliseconds. */
const UNSEEN = 220;

/** One stroke's pen, watched for its rest: places in points of the screen, times in milliseconds. */
export class Rest {
	private readonly size: number;
	/** How long nothing is shown of a rest that has begun. */
	private readonly shy: number;
	private readonly held: [x: number, y: number, at: number][] = [];
	private began: [number, number] | null = null;
	/** Since when it has been in the circle it is in, that circle's middle, and how many places are in it. */
	private from = 0;
	private mid: [number, number] | null = null;
	private count = 0;
	/** The furthest it has been from where it began. */
	private reach = 0;
	/** The fastest it went lately, and when that was. */
	private quick = 0;
	private quickAt = -1e9;
	private fired: [x: number, y: number, at: number] | null = null;

	/** `wait`: how long it is to keep still. `least`: how far a line has to go before it may rest. */
	constructor(
		private readonly wait = REST_TIME * 1000,
		private readonly least = 20,
	) {
		this.size = within(2.2 + (wait - 100) * 0.011, 2.2, 5.5);
		// Hands slow at every corner for a tenth of a second or two: no ring is begun for that.
		this.shy = Math.min(300, wait * 0.55);
	}

	/** How fast it went on the whole between two times, points a second: the slope of its places over time. */
	private pace(since: number, until: number): number {
		const { held } = this;
		let n = 0;
		let t = 0;
		let x = 0;
		let y = 0;
		let tt = 0;
		let tx = 0;
		let ty = 0;
		for (let i = held.length - 1; i >= 0 && held[i][2] >= since; i--) {
			const [px, py, at] = held[i];
			if (at > until) continue;
			const own = at - since;
			n++;
			t += own;
			x += px;
			y += py;
			tt += own * own;
			tx += own * px;
			ty += own * py;
		}
		const d = n * tt - t * t;
		return n < 3 || d < 1e-6 ? 0 : (Math.hypot(n * tx - t * x, n * ty - t * y) / d) * 1000;
	}

	/** Every place the pen says it is at. */
	move(x: number, y: number, at: number): void {
		const { held } = this;
		const was = held[held.length - 1];
		if (was && this.began) {
			at = Math.max(at, was[2]);
			this.reach = Math.max(this.reach, Math.hypot(x - this.began[0], y - this.began[1]));
		} else this.began = [x, y];
		held.push([x, y, at]);
		if (held.length > KEPT) held.splice(0, KEPT / 2);
		if (this.mid && Math.hypot(x - this.mid[0], y - this.mid[1]) <= this.size) {
			this.count++;
			this.mid[0] += (x - this.mid[0]) / Math.min(this.count, 40);
			this.mid[1] += (y - this.mid[1]) / Math.min(this.count, 40);
			return;
		}
		// Out of the circle: a new one, round here.
		this.from = at;
		this.mid = [x, y];
		this.count = 1;
		const pace = this.pace(at - 200, at);
		if (pace > this.quick || at - this.quickAt > 900) {
			this.quick = pace;
			this.quickAt = at;
		}
	}

	/** How much of the wait is over, 0 to 1. At 1 it rests: asked each frame. */
	at(now: number): number {
		const { held, wait, from } = this;
		if (!held.length || this.reach < this.least) return 0;
		const was = held[held.length - 1];
		// A pen that says nothing is where it was.
		if (now - was[2] > 30) held.push([was[0], was[1], now]);
		const still = now - from;
		if (still < Math.min(60, wait * 0.5)) return 0;
		// The last of it, half a second at most, against how fast it went before the circle.
		const quick = wait < 150 && now - this.quickAt < 900 ? this.quick : 0;
		const before = Math.max(this.pace(from - 900, from - 20) || this.pace(held[0][2], from), quick);
		const pace = this.pace(now - Math.min(still * 0.8, 500), now);
		if (still > Math.min(wait * 0.5, 200) && pace > Math.min(before * 0.3, 6 + before * 0.07)) {
			this.from = now - Math.min(wait * 0.4, 120);
			return 0;
		}
		if (still >= wait && !this.fired) {
			const [x, y] = held[held.length - 1];
			this.fired = [x, y, now];
		}
		return within(still / wait, 0, 1);
	}

	/**
	 * After it has rested, with every place it says: whether the hand went
	 * straight on, so that it was a stop at a corner and no rest. Whoever goes
	 * on at once has not yet seen the shape, for that takes a hand a fifth of a
	 * second.
	 */
	goesOn(x: number, y: number, at: number): boolean {
		const { fired } = this;
		if (!fired || at - fired[2] > UNSEEN || Math.hypot(x - fired[0], y - fired[1]) < 6)
			return false;
		this.fired = null;
		this.mid = null;
		this.move(x, y, at);
		return true;
	}

	/** How full to draw the ring that shows it, 0 to 1: of a long wait only after a little rest, so that it does not blink at every pause. */
	ring(now: number): number {
		return within((this.at(now) * this.wait - this.shy) / (this.wait - this.shy), 0, 1);
	}
}
