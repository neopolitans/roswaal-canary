/**
 * Whether the browser holds the view at 30 frames a second: Safari does in
 * Low Power Mode on a Mac or an iPad, and Chrome in its Energy Saver, by
 * calling requestAnimationFrame every 33.3 ms however little a frame costs.
 * An M2 MacBook sat at 30 Hz until Low Power Mode was turned off (Dec 2026).
 *
 * Read from the display's frames as offered (every requestAnimationFrame,
 * drawn or not, so Steady's halving and a frame-rate setting are not it) and
 * from what each frame cost with the GPU's part in it. Frames held at 30 Hz
 * while they cost well under 33.3 ms are held by something else: the
 * browser, or a 30 Hz display. It is the browser's only where this display
 * has been seen faster. Pure, so it is tested without a page.
 */

/** The gap between frames at 30 Hz, in ms. */
export const CAP_MS = 1000 / 30;
/** How far a gap may be from CAP_MS and still be the cap's: Safari's clock counts whole milliseconds. */
export const CAP_SLACK = 4;
/** The span of the latest gaps looked at, in ms. */
export const CAP_WINDOW = 2000;
/** A window this full, in ms of gaps, and with this many, says anything. */
const FULL_SPAN = CAP_WINDOW * 0.75;
const FEWEST_GAPS = 20;
/** Of a window's gaps, the share at the cap's pace that holds; under LOST_SHARE, it is let go. */
const HOLD_SHARE = 0.85;
const LOST_SHARE = 0.5;
/** Frames costing less than this (their 75th percentile), in ms, are not what holds them at 30 Hz. */
export const CAP_WORK = 22;
/** Frames' costs in a window, fewest, that say they are cheap. */
const FEWEST_WORK = 10;
/** A gap this long or longer is a pause (the view still, the page hidden), not a pace. */
const PAUSE = 100;
/** A steady pace faster than this, in ms a frame (40 Hz and up): the display is faster than 30 Hz. */
export const FAST_DISPLAY = 25;

/** What the hint says, wherever the view's frame rate shows. */
export const BROWSER_CAP_HINT = "Capped at 30 Hz by the browser: Low Power Mode may be on.";

/** A window of gaps: the share at the cap's pace, the share at a display's faster than 30 Hz, the median. */
export function paceOf(gaps: readonly number[]): { atCap: number; fast: number; median: number } {
	const n = gaps.length;
	if (n === 0) return { atCap: 0, fast: 0, median: Number.NaN };
	const sorted = [...gaps].sort((a, b) => a - b);
	return {
		atCap: gaps.filter((g) => Math.abs(g - CAP_MS) <= CAP_SLACK).length / n,
		fast: gaps.filter((g) => g < FAST_DISPLAY).length / n,
		median: sorted[Math.floor(n / 2)],
	};
}

/**
 * Gaps between requestAnimationFrame calls with nothing drawn (a benchmark's
 * look before and after it runs): whether they are the browser's 30 Hz cap,
 * given the fastest pace this display has been seen at.
 */
export function cappedGaps(gaps: readonly number[], fastest: number | null): boolean {
	if (gaps.length < FEWEST_GAPS) return false;
	return paceOf(gaps).atCap >= HOLD_SHARE && fastest !== null && fastest < FAST_DISPLAY;
}

/**
 * The view's frames, watched for the 30 Hz hold. `held`: frames sit at
 * 30 Hz while they cost well under it, whatever holds them, so their gaps
 * say nothing of their cost (Automatic reads their cost instead). `capped`:
 * held, on a display seen faster, so the browser holds them.
 */
export class BrowserCapWatch {
	private gaps: { at: number; ms: number }[] = [];
	private work: { at: number; ms: number }[] = [];
	private last = Number.NaN;
	held = false;
	/** The fastest steady pace this display has been seen at, in ms a frame; null, none seen. */
	fastest: number | null;

	/** `fastest`: the pace kept from an earlier visit on this device, if any. */
	constructor(fastest: number | null = null) {
		this.fastest = fastest !== null && Number.isFinite(fastest) && fastest > 0 ? fastest : null;
	}

	/** Held, on a display seen faster than 30 Hz: the browser's cap. */
	get capped(): boolean {
		return this.held && this.fastest !== null && this.fastest < FAST_DISPLAY;
	}

	/**
	 * The display offered a frame at `now` (a requestAnimationFrame call,
	 * drawn in or not). `idle`: nothing was drawn in it or is on the GPU, so
	 * its cost, 0, is known; otherwise `worked` says what its frame cost.
	 */
	offered(now: number, idle = false): void {
		const gap = now - this.last;
		this.last = now;
		// Two calls in one display frame (a look and a frame drawn): one gap.
		if (gap === 0) return;
		if (!(gap > 0) || gap >= PAUSE) {
			// A pause starts the window again; what was decided stands until frames say otherwise.
			this.gaps = [];
			this.work = [];
			if (idle) this.work.push({ at: now, ms: 0 });
			return;
		}
		this.gaps.push({ at: now, ms: gap });
		if (idle) this.work.push({ at: now, ms: 0 });
		this.decide(now);
	}

	/** What the frame drawn at `at` cost, in ms, with the GPU's part: WebGPU's queue done, or the GPU's timers. */
	worked(at: number, ms: number): void {
		if (!Number.isFinite(ms) || ms < 0) return;
		this.work.push({ at, ms });
		if (this.work.length > 600) this.work.shift();
	}

	/** The page hidden, or the frames not the display's (Unlimited): nothing held, the window empty. */
	reset(): void {
		this.gaps = [];
		this.work = [];
		this.last = Number.NaN;
		this.held = false;
	}

	private decide(now: number): void {
		const from = now - CAP_WINDOW;
		while (this.gaps.length > 0 && this.gaps[0].at < from) this.gaps.shift();
		while (this.work.length > 0 && this.work[0].at < from) this.work.shift();
		const gaps = this.gaps.map((g) => g.ms);
		const span = gaps.reduce((a, b) => a + b, 0);
		if (gaps.length < FEWEST_GAPS || span < FULL_SPAN) return;
		const pace = paceOf(gaps);
		// Steadily faster than 30 Hz: the display's pace, kept as evidence, and nothing held.
		if (pace.fast >= HOLD_SHARE) {
			if (this.fastest === null || pace.median < this.fastest) this.fastest = pace.median;
			this.held = false;
			return;
		}
		const costs = this.work.map((w) => w.ms).sort((a, b) => a - b);
		const known = costs.length >= FEWEST_WORK;
		const slow = known && costs[Math.floor(costs.length * 0.75)] >= CAP_WORK;
		if (this.held) {
			if (pace.atCap < LOST_SHARE || slow) this.held = false;
		} else if (pace.atCap >= HOLD_SHARE && known && !slow) this.held = true;
	}
}
