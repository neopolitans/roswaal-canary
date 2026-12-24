/**
 * When the view may draw its next frame: a frame-rate cap that keeps its
 * average, and Steady, VSync that drops to half the display's rate while
 * frames cannot keep up with it.
 *
 * A display shows a new frame only at its refresh, so a frame that takes a
 * little longer than one refresh waits for the next: some frames show after
 * one refresh, some after two, and the motion stutters though the average is
 * good. Half the rate, every frame after two, is smooth, as consoles lock to
 * 30 when they cannot hold 60.
 */

/** How early in its slot a frame may still be drawn, in ms: the display's timestamps jitter. */
const EARLY = 1;

/**
 * A cap of `rate` frames a second that keeps the average: each frame's turn
 * comes one `1000 / rate` after the last one's turn, not after it was drawn,
 * so on a 60 Hz display 24 alternates two and three refreshes (24 a second)
 * where waiting a whole step after each frame drew every third (20).
 */
export class FrameCap {
	private due = Number.NEGATIVE_INFINITY;

	/** Whether a frame may be drawn at `now`, counted as drawn if so. */
	allows(now: number, rate: number): boolean {
		const step = 1000 / rate;
		// Nothing drawn for a while: the schedule starts again from now.
		if (now - this.due > step) this.due = now;
		if (now < this.due - EARLY) return false;
		// A frame a little early starts the schedule again from itself: a
		// display a hair faster than the rate (60.05 Hz) came in earlier each
		// time until one was refused, an uneven frame every few seconds at a
		// 30 or 60 cap (frame pacing review item 7). A late one keeps the
		// schedule, so a rate between the display's steps keeps its average.
		this.due = Math.min(this.due + step, now + step);
		return true;
	}
}

/** The frames a second a painted view at rest is drawn at: water and cloud then move as a hand-painted film's do. */
export const PAINT_REST_RATE = 12;

/**
 * Whether a painted view at rest waits at `now` for its next frame, the last
 * drawn at `last`: a frame a twelfth of a second after it, or as near as the
 * display comes.
 */
export function paintRests(now: number, last: number): boolean {
	const gone = now - last;
	return gone >= 0 && gone < 1000 / PAINT_REST_RATE - 4;
}

/** The display's refresh, from the gaps between frames drawn one after another. */
export class RefreshMeter {
	private gaps: number[] = [];
	private last = 0;

	/**
	 * A frame drawn at `now`; the gap to the one before. `measure` false: a
	 * frame drawn on purpose late (a still one, halved), not the refresh's.
	 */
	drawn(now: number, measure = true): number {
		const gap = now - this.last;
		this.last = now;
		if (measure && gap > 0 && gap < 200) {
			this.gaps.push(gap);
			if (this.gaps.length > 120) this.gaps.shift();
		}
		return gap;
	}

	/** The refresh, in ms: the shortest gaps frames are drawn at. 60 Hz until seen. */
	period(): number {
		if (this.gaps.length < 10) return 1000 / 60;
		const sorted = [...this.gaps].sort((a, b) => a - b);
		return sorted[Math.floor(sorted.length * 0.1)];
	}
}

/** Frames looked at, in a row, to decide that frames do not keep up. */
const WINDOW = 30;
/** Of WINDOW, how many missing a refresh halve the rate. */
const MISSES_TO_HALVE = 8;
/** Frame work, as a share of the next faster rate's time, under which that rate is tried again. */
const ROOM = 0.7;
/** Frame work, as a share of the rate's own time, over which the next slower rate is taken. */
const FULL = 0.95;
/** The slowest Steady goes: every third refresh (20 Hz at 60). */
const MOST_DIVISOR = 3;
/** Frames of work timed while halved before full rate is tried again on them. */
const WORK_SAMPLES = 60;
/** Without the GPU's times: the first wait before full rate is tried again, in ms, doubling each time it fails. */
const RETRY_MS = 5000;
const RETRY_MOST_MS = 60_000;

/**
 * Steady: VSync at every refresh, every second or every third, whichever
 * the frames keep up with, and why it would change. A step slower once a
 * quarter of frames miss their turn, or, with the GPU's times, once its
 * typical frame does not fit the rate (frames of 17 to 21 ms on a 60 Hz
 * display missed too few turns to step, and stuttered); a step faster once
 * the GPU's frames fit the faster rate with room.
 */
export class SteadyVsync {
	/** Recent gaps between frames drawn one after the other, for the display's refresh. */
	private gaps: number[] = [];
	/**
	 * Recent gaps between the display's frames as offered (see offered): its
	 * refresh, whatever was drawn. Measured from frames drawn, a view drawn
	 * every second refresh read its refresh as twice it.
	 */
	private ticks: number[] = [];
	private lastTick = Number.NEGATIVE_INFINITY;
	/** The display's frames offered since one was drawn, for every second or third. */
	private since = 0;
	/** The last frames' gaps since the rate last changed: missed a refresh or not. */
	private recent: boolean[] = [];
	private work: number[] = [];
	private last = 0;
	private halvedAt = Number.NEGATIVE_INFINITY;
	private retry = RETRY_MS;
	private readonly cap = new FrameCap();
	/** Every how many refreshes a frame is drawn: 1, 2 or 3. */
	divisor = 1;

	/** Whether it draws less often than every refresh. */
	get halved(): boolean {
		return this.divisor > 1;
	}

	/** The display's refresh, in ms: the shortest gaps it offers frames at. 60 Hz until seen. */
	refresh(): number {
		const seen = this.ticks.length >= 10 ? this.ticks : this.gaps;
		if (seen.length < 10) return 1000 / 60;
		const sorted = [...seen].sort((a, b) => a - b);
		return sorted[Math.floor(sorted.length * 0.1)];
	}

	/**
	 * Whether a frame may be drawn at `now` (a refresh): every one at full
	 * rate, every second or third one at a slower. Counted as drawn if so.
	 */
	/** The display offered a frame at `now` (each of its callbacks, drawn or not): its refresh. */
	offered(now: number): void {
		const tick = now - this.lastTick;
		this.lastTick = now;
		this.since++;
		if (tick > 0 && tick < 100) {
			this.ticks.push(tick);
			if (this.ticks.length > 120) this.ticks.shift();
		}
	}

	allows(now: number): boolean {
		if (this.divisor === 1) {
			this.since = 0;
			return true;
		}
		// The display's frames counted where it says each (offered): exactly
		// every second or third. Timed, a rate a little over the turn's (to
		// take a refresh that came early) drifted ahead, and every so often a
		// frame came a refresh early.
		if (this.lastTick === now) {
			if (this.since < this.divisor) return false;
			this.since = 0;
			return true;
		}
		// The rate's turn, less a little, so every second (third) refresh is it.
		return this.cap.allows(now, 1000 / (this.refresh() * this.divisor) + 0.5);
	}

	/**
	 * A frame was drawn at `now`. Gaps longer than four refreshes are the view
	 * going still and moving again, and say nothing about keeping up.
	 * `workTimed`: whether the GPU's time for frames will be told (WebGPU).
	 */
	drawn(now: number, workTimed: boolean): void {
		const gap = now - this.last;
		this.last = now;
		const refresh = this.refresh();
		const turn = refresh * this.divisor;
		if (gap <= 0 || gap > turn * 4) return;
		if (this.divisor === 1) {
			this.gaps.push(gap);
			if (this.gaps.length > 120) this.gaps.shift();
		}
		// Missed its turn: drawn a refresh or more after it.
		this.recent.push(gap > turn + refresh * 0.5);
		if (this.recent.length > WINDOW) this.recent.shift();
		if (this.divisor < MOST_DIVISOR && this.recent.filter(Boolean).length >= MISSES_TO_HALVE) {
			this.slower(now);
			return;
		}
		// A full window kept up at full rate: a later step starts its retries short again.
		if (this.divisor === 1 && this.recent.length === WINDOW && !this.recent.some(Boolean))
			this.retry = RETRY_MS;
		// Slower, without the GPU's times: a step faster after a wait, which
		// doubles each time it steps slower again soon after.
		if (this.divisor > 1 && !workTimed && now - this.halvedAt > this.retry) this.faster();
	}

	/**
	 * The GPU's time for a frame, from its start to the queue saying it is
	 * done (WebGPU): a step slower where the typical frame does not fit this
	 * rate's turn, a step faster where it fits the faster rate's with room.
	 */
	worked(ms: number, now = 0): void {
		this.work.push(ms);
		if (this.work.length < WORK_SAMPLES) return;
		const sorted = [...this.work].sort((a, b) => a - b);
		const typical = sorted[Math.floor(sorted.length * 0.75)];
		this.work = [];
		const refresh = this.refresh();
		if (this.divisor < MOST_DIVISOR && typical > refresh * this.divisor * FULL) this.slower(now);
		else if (this.divisor > 1 && typical < refresh * (this.divisor - 1) * ROOM) this.faster();
	}

	private slower(now: number): void {
		// Slower again soon after a retry: wait longer before the next.
		if (now - this.halvedAt < this.retry + 3000)
			this.retry = Math.min(RETRY_MOST_MS, this.retry * 2);
		this.divisor = Math.min(MOST_DIVISOR, this.divisor + 1);
		this.halvedAt = now;
		this.recent = [];
		this.work = [];
	}

	private faster(): void {
		this.divisor = Math.max(1, this.divisor - 1);
		this.recent = [];
		this.work = [];
	}
}

/** Frames sent to the GPU and not yet finished that a display-paced frame may draw over: see GpuQueue. */
export const MOST_QUEUED = 2;
/** How long a frame that never says it finished holds the next back, in ms (a lost device). */
const QUEUE_PATIENCE = 250;

/**
 * Frames sent to the GPU and not yet finished, so the display's frames go no
 * faster than the GPU draws them. Without it, a frame was sent at every
 * refresh whether or not the GPU had finished the last: at 19.6 ms of GPU work
 * against a 16.7 ms refresh, an iPad Pro's queue grew until Safari held the
 * page back, then drained, and the view stuttered at every frame rate above
 * what the GPU could keep (1 Dec 2026). Two at most: the GPU always has the
 * next to start, and a frame waits behind one at most.
 */
export class GpuQueue {
	private owner: object | null = null;
	private count = 0;
	private sentAt = Number.NEGATIVE_INFINITY;

	/** Whether `owner`'s GPU is MOST_QUEUED frames behind at `now`: this refresh is let go. */
	behind(owner: object, now: number): boolean {
		if (owner !== this.owner || this.count < MOST_QUEUED) return false;
		return now - this.sentAt < QUEUE_PATIENCE;
	}

	/** A frame of `owner`'s sent at `now`, `done` once the GPU has finished it. */
	sent(owner: object, now: number, done: Promise<unknown>): void {
		if (owner !== this.owner) {
			this.owner = owner;
			this.count = 0;
		}
		this.count++;
		this.sentAt = now;
		const finish = () => {
			if (this.owner === owner) this.count = Math.max(0, this.count - 1);
		};
		done.then(finish, finish);
	}

	/** Frames of `owner`'s still with the GPU. */
	waiting(owner: object): number {
		return owner === this.owner ? this.count : 0;
	}
}
