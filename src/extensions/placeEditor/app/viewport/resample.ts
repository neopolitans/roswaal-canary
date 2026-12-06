/**
 * Camera drags moved once a frame, to where each pointer was at the frame's
 * sample time, rather than once for each pointermove.
 *
 * The A12X iPad Pro samples touch at 120 Hz and draws at 60 (up to 90), so
 * some frames received one pointermove and others two or three: a finger
 * moving evenly turned the camera in uneven steps, most plainly on long, fast
 * orbits and pinches. Mouse moves at other rates do the same. Each pointer's
 * samples are kept with their times (the coalesced ones too), and each frame
 * reads every pointer at one time, between the two samples on either side of
 * it, so the steps follow the frames' clock instead of the events'.
 *
 * Nothing is lost or added: a pointer's steps add up to its newest sample
 * less where it was pressed, as the pointermoves' did, and `flush` moves every
 * pointer to its newest sample at once, for a release or a change of gesture.
 */

export interface Point {
	x: number;
	y: number;
}

/** One pointer's move this frame: where the camera last took it, and where it is taken now. */
export interface Step {
	id: number;
	from: Point;
	to: Point;
}

interface Sample {
	t: number;
	x: number;
	y: number;
}

/**
 * The most the sample time trails the frame by, beyond the freshest
 * pointer's own delay, in ms: one input interval at 120 Hz is 8.3 ms. Trailing
 * by one interval is what lets every frame land between two samples when it
 * received one, two or three; less, and the frames that received fewest fall
 * past the newest sample and are guessed. Android resamples 5 ms before the
 * frame for the same reason (InputTransport's RESAMPLE_LATENCY).
 */
export const MOST_ADDED_MS = 8;
/**
 * How far past its newest sample a pointer is guessed, in ms: half the gap to
 * the sample before it, and no more than this, as Android's
 * RESAMPLE_MAX_PREDICTION. At 120 Hz that is 4 ms.
 */
export const MOST_AHEAD_MS = 8;
/** Samples closer than this give no velocity to guess by, and further apart no fair one (Android's 2 and 20 ms). */
const LEAST_GAP_MS = 2;
const MOST_GAP_MS = 20;
/** The frames whose delays the sample time is chosen from: half a second at 60 Hz. */
const LAG_FRAMES = 30;
/**
 * How far the delay moves towards the one measured in a frame: a fifth of the
 * way, and no less than half a millisecond, so a change of it is spread over
 * frames rather than taken as one uneven step, yet a wrong start is soon left.
 */
const LAG_SHARE = 0.2;
const LAG_SLEW_MS = 0.5;
/** A pointer's samples kept at most, should frames stop while it moves (the tab hidden). */
const MOST_SAMPLES = 256;

class Track {
	samples: Sample[];
	/** Where the camera has been taken to for this pointer. */
	applied: Point;
	/**
	 * Samples have come since the last frame. Not the press: the first frame
	 * after it waits on the hold's own start, a frame or two, and read as the
	 * pointer's delay it held the camera that far behind.
	 */
	fresh = false;

	constructor(t: number, x: number, y: number) {
		this.samples = [{ t, x, y }];
		this.applied = { x, y };
	}

	add(t: number, x: number, y: number): void {
		const last = this.samples[this.samples.length - 1];
		// A sample no later than the newest replaces it there: two at one time
		// give no velocity, and one out of order would step the camera back.
		if (t <= last.t) {
			last.x = x;
			last.y = y;
		} else this.samples.push({ t, x, y });
		if (this.samples.length > MOST_SAMPLES) this.samples.shift();
		this.fresh = true;
	}

	newest(): Sample {
		return this.samples[this.samples.length - 1];
	}

	/** Where the pointer was at `t`: between the samples either side, or a little past the newest. */
	at(t: number): Point {
		const s = this.samples;
		const n = s.length;
		const newest = s[n - 1];
		if (t >= newest.t) {
			let i = n - 2;
			while (i >= 0 && newest.t - s[i].t < LEAST_GAP_MS) i--;
			if (i < 0 || newest.t - s[i].t > MOST_GAP_MS || t === newest.t)
				return { x: newest.x, y: newest.y };
			const gap = newest.t - s[i].t;
			const f = Math.min(t - newest.t, gap / 2, MOST_AHEAD_MS) / gap;
			return { x: newest.x + (newest.x - s[i].x) * f, y: newest.y + (newest.y - s[i].y) * f };
		}
		if (t <= s[0].t) return { x: s[0].x, y: s[0].y };
		let i = n - 2;
		while (s[i].t > t) i--;
		const a = s[i];
		const b = s[i + 1];
		const f = (t - a.t) / (b.t - a.t);
		return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
	}

	/** Drops what no later time can need: the sample times only go forward. */
	trim(t: number): void {
		let i = 0;
		while (i + 2 < this.samples.length && this.samples[i + 1].t <= t) i++;
		// One more before, for a guess's velocity.
		if (i > 0) this.samples.splice(0, i - 1);
	}
}

/**
 * The camera-drag pointers' samples, read once a frame.
 *
 * The sample time is the frame's time less a delay measured, not assumed:
 * each frame that brought samples notes how long before the frame its newest
 * was taken, and the delay is the longest of the last `LAG_FRAMES` such, held
 * to `MOST_ADDED_MS` more than the shortest. Measured, the clocks need not
 * agree (Safari's touch timestamps and frame times have not been checked on
 * the device); the frames that bring the fewest samples land on or just
 * before the newest, and the camera shows the pointer no more than one input
 * interval older than the newest sample, half that on average.
 */
export class DragResampler {
	private tracks = new Map<number, Track>();
	private kind = "";
	private lags: number[] = [];
	private lag: number | null = null;
	/** The last sample time read: never earlier again, or the camera would step back. */
	private lastAt = Number.NEGATIVE_INFINITY;

	get size(): number {
		return this.tracks.size;
	}

	/** A pointer pressed at `t`, of `kind` (its pointerType): its steps start here. */
	down(id: number, kind: string, t: number, x: number, y: number): void {
		// A mouse's delays say nothing of a finger's.
		if (kind !== this.kind) {
			this.kind = kind;
			this.lags = [];
			this.lag = null;
		}
		this.tracks.set(id, new Track(t, x, y));
	}

	/** A pointer's samples since the last, oldest first. */
	move(id: number, samples: readonly Sample[]): void {
		const track = this.tracks.get(id);
		if (!track) return;
		for (const s of samples) track.add(s.t, s.x, s.y);
	}

	/** A pointer let go or cancelled: `flush` first, or its last steps are lost. */
	up(id: number): void {
		this.tracks.delete(id);
	}

	/** The time the frame at `now` reads the pointers at. */
	private sampleTime(now: number): number {
		for (const track of this.tracks.values()) {
			if (!track.fresh) continue;
			track.fresh = false;
			this.lags.push(now - track.newest().t);
			if (this.lags.length > LAG_FRAMES) this.lags.shift();
		}
		if (this.lags.length > 0) {
			const want = Math.min(Math.max(...this.lags), Math.min(...this.lags) + MOST_ADDED_MS);
			if (this.lag === null) this.lag = want;
			else {
				const most = Math.max(LAG_SLEW_MS, Math.abs(want - this.lag) * LAG_SHARE);
				this.lag += Math.max(-most, Math.min(most, want - this.lag));
			}
		}
		this.lastAt = Math.max(this.lastAt, now - (this.lag ?? 0));
		return this.lastAt;
	}

	/**
	 * Each pointer taken to where it was at this frame's sample time: every
	 * pointer's step, or null when none moved.
	 */
	frame(now: number): Step[] | null {
		if (this.tracks.size === 0) return null;
		const t = this.sampleTime(now);
		return this.take((track) => {
			const to = track.at(t);
			track.trim(t);
			return to;
		});
	}

	/** Each pointer taken to its newest sample at once: what remains, for a release or a change of gesture. */
	flush(): Step[] | null {
		return this.take((track) => {
			const { x, y } = track.newest();
			return { x, y };
		});
	}

	/**
	 * Each pointer taken to its newest sample with nothing measured, for a
	 * frame in which no camera drag is in hand (a part held, a box drawn):
	 * those frames come seldom, and their delays would hold a later drag back.
	 */
	skip(): void {
		for (const track of this.tracks.values()) {
			const { x, y } = track.newest();
			track.applied = { x, y };
			track.fresh = false;
			track.trim(track.newest().t);
		}
	}

	/** Whether a later frame would still move a pointer with no new samples: the camera has not caught up. */
	behind(): boolean {
		for (const track of this.tracks.values()) {
			const end = track.at(Number.POSITIVE_INFINITY);
			if (end.x !== track.applied.x || end.y !== track.applied.y) return true;
		}
		return false;
	}

	private take(where: (track: Track) => Point): Step[] | null {
		const steps: Step[] = [];
		let moved = false;
		for (const [id, track] of this.tracks) {
			const from = track.applied;
			const to = where(track);
			if (to.x !== from.x || to.y !== from.y) moved = true;
			track.applied = to;
			steps.push({ id, from, to });
		}
		return moved ? steps : null;
	}
}
