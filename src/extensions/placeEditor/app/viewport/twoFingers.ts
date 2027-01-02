/**
 * Whether two fingers pinch, or only slide together.
 *
 * They are never quite as far apart from one moment to the next, and every
 * pixel of that zoomed: a view that was only moved bobbed nearer and further
 * (May, on an iPad, 2 Jan 2027). So sliding is all it is until the fingers
 * have parted or closed by more than a hand that slides does, and from there a
 * pinch zooms by what it goes on to do: nothing leaps to make up for it. The
 * view is moved by their middle all the while.
 */

/** They part by this many pixels before it can be a pinch: fingertips side by side wander by several as they roll, */
const SLOP = 16;
/** and by this share of how far they have gone together as well. */
const SHARE = 0.5;
/** Held still for so long, in milliseconds, what comes next is judged by itself. */
const REST = 200;
/** A pinch is over, with both still down, once they have slid this far, in pixels, and parted by less than this share of it. */
const SLID = { far: 40, share: 0.15 };
/** Less than this in a step is a finger held still. */
const STILL = 0.5;

export class TwoFingers {
	private start = 0;
	private x = 0;
	private y = 0;
	private moved = Number.NEGATIVE_INFINITY;
	private zooms = false;
	/** Since it was last asked whether a pinch has become a slide. */
	private slid = 0;
	private parted = 0;

	/** Another finger is down, or up: judged afresh. */
	reset(): void {
		this.moved = Number.NEGATIVE_INFINITY;
	}

	/**
	 * The fingers went from `was` apart to `now`, in pixels, and their middle by
	 * `dx`, `dy`, at `time`. How many times as far off that puts the view, and
	 * whether a pinch begins with it: 1 while they only slide.
	 */
	step(
		was: number,
		now: number,
		dx: number,
		dy: number,
		time: number,
	): { factor: number; begins: boolean } {
		if (time - this.moved > REST) this.judge(was);
		const along = Math.hypot(dx, dy);
		if (along + Math.abs(now - was) > STILL) this.moved = time;
		if (!(was > 0 && now > 0)) return { factor: 1, begins: false };
		this.x += dx;
		this.y += dy;
		let begins = false;
		if (!this.zooms) {
			const together = Math.hypot(this.x, this.y);
			begins = Math.abs(now - this.start) > SLOP + together * SHARE;
			if (!begins) return { factor: 1, begins };
			this.judge(now);
			this.zooms = true;
		}
		this.slid += along;
		this.parted += now - was;
		const over = this.slid > SLID.far;
		if (over && Math.abs(this.parted) < this.slid * SLID.share) {
			this.judge(now);
			return { factor: 1, begins: false };
		}
		if (over) this.slid = this.parted = 0;
		return { factor: was / now, begins };
	}

	private judge(apart: number): void {
		this.start = apart;
		this.x = this.y = this.slid = this.parted = 0;
		this.zooms = false;
	}
}
