/**
 * Render scale Dynamic: the place drawn at fewer pixels while frames do not
 * fit the display, and at more once they fit with room, in a few steps.
 *
 * Steps, not a smooth scale: each change makes the frame's targets again,
 * itself a small hitch, so it moves at most twice a second, and only while
 * the view moves. A still view keeps its step; the upscaler's still frames
 * gather it up to the screen's own pixels, so stopping costs no detail.
 */

/** Each step's share of the screen's own pixels across, largest first. */
export const DYNAMIC_STEPS = [1, 0.875, 0.75, 0.625, 0.5] as const;
/**
 * The steps where the GPU shares 4 GB or less (lowMemory), one further: 0.4
 * of Native across, 16% of its pixels. A Chromebook's HD 400 is bound by its
 * pixels: at 50% of the page's (768x432 of a 1920x1080 screen at 125%) every
 * benchmark station ran about four times as fast as at Native, 12-47 ms,
 * where half of Native, Dynamic's floor, was still 39% of the pixels
 * (canary.357, Dec 2026). Elsewhere a lower step gave little: an A12X's 25%
 * row was 5.7 ms against 6.7 at 50%.
 */
export const LOW_MEMORY_STEPS = [1, 0.875, 0.75, 0.625, 0.5, 0.4] as const;

/** Moving frames looked at before a change is decided. */
const SAMPLES = 20;
/** The least time between two changes, in ms. */
const SETTLE_MS = 500;
/** Frames this soon after a change are still the last size's, or the change's own hitch: not counted. */
const STALE_MS = 80;
/** The frame taken as typical: the one three quarters of the way up, slow ones counted. */
const TYPICAL = 0.75;
/**
 * Without the GPU's times, further up: over once 3 frames in 20 are missed.
 * At three quarters, one missed in four still passed, which on a 60 Hz screen
 * is a steady 48 (a Windows laptop on Arm, 24 Dec 2026).
 */
const TYPICAL_UNTIMED = 0.85;
/** Over budget when the typical frame takes more than this share of it, by the GPU's own times. */
const OVER = 0.92;
/** Without the GPU's times, the time between frames: missed when over this share of the budget. */
const MISSED = 1.5;
/** Up a step when the typical frame at the bigger step would take less than this share. */
const UNDER = 0.8;
/** Without the GPU's times: how long without a missed frame before a step up is tried, in ms. */
const TRY_UP_MS = 3000;
/**
 * And the longest, once steps up have failed: each that had to be taken back
 * doubles the wait, or the picture went sharp and soft again every few seconds.
 */
const TRY_UP_MOST_MS = 60_000;
/** A step up taken back within this long failed, in ms. */
const FAILED_MS = 5000;

/**
 * What Dynamic's render scale and Dynamic optimization both read of moving
 * frames: a window of them, the typical one once it is full, whether that is
 * over budget, and when a frame was last missed. Each decides for itself what
 * to change.
 */
export class FrameWindow {
	/** When the last change was made, in ms. */
	changed = Number.NEGATIVE_INFINITY;
	/** When a frame was last missed, where the GPU's times are not to be had. */
	lastMiss = Number.NEGATIVE_INFINITY;
	private work: number[] = [];

	/**
	 * A moving frame, as `DynamicScale.frame` takes it. The typical frame once
	 * the window is full and the last change has settled, and the window
	 * started again; null until then.
	 */
	note(now: number, ms: number, budget: number, timed: boolean): number | null {
		if (!timed && ms > budget * MISSED) this.lastMiss = now;
		if (now - this.changed < STALE_MS) return null;
		this.work.push(ms);
		if (this.work.length < SAMPLES || now - this.changed < SETTLE_MS) return null;
		const sorted = [...this.work].sort((a, b) => a - b);
		this.work = [];
		return sorted[Math.floor(sorted.length * (timed ? TYPICAL : TYPICAL_UNTIMED))];
	}

	/** Whether a typical frame is over its budget. */
	over(typical: number, budget: number, timed: boolean): boolean {
		return typical > budget * (timed ? OVER : MISSED);
	}

	/** A change was made: the next waits for it to settle. */
	moved(now: number): void {
		this.changed = now;
		this.work = [];
	}

	/** Started again: the window and the last change. The last missed frame stands. */
	reset(): void {
		this.work = [];
		this.changed = Number.NEGATIVE_INFINITY;
	}
}

export class DynamicScale {
	/** The shares it steps through: DYNAMIC_STEPS, or LOW_MEMORY_STEPS where the controller says. */
	static steps: readonly number[] = DYNAMIC_STEPS;
	/** The step drawn now: 0 the screen's own pixels. */
	step = 0;
	private frames = new FrameWindow();
	/** How long without a missed frame before the next step up is tried. */
	private wait = TRY_UP_MS;
	private raised = Number.NEGATIVE_INFINITY;

	/** The share of the screen's own pixels across drawn now. */
	share(): number {
		return DynamicScale.steps[this.step] ?? DynamicScale.steps.at(-1) ?? 1;
	}

	/** Whether it is at its last step, or its first: where the quality level may take over. */
	atEnd(): boolean {
		return this.step === 0 || this.step >= DynamicScale.steps.length - 1;
	}

	/**
	 * A moving frame: the GPU's time for it where the browser says (WebGPU),
	 * otherwise the time since the frame before, and the budget a frame has.
	 * True when the step changed, for the view to be sized again.
	 */
	frame(now: number, ms: number, budget: number, timed: boolean): boolean {
		const frames = this.frames;
		const typical = frames.note(now, ms, budget, timed);
		if (typical === null) return false;
		const steps = DynamicScale.steps;
		if (frames.over(typical, budget, timed) && this.step < steps.length - 1) {
			this.step++;
			frames.moved(now);
			if (now - this.raised < FAILED_MS) this.wait = Math.min(this.wait * 2, TRY_UP_MOST_MS);
			this.raised = Number.NEGATIVE_INFINITY;
			return true;
		}
		if (this.step === 0) return false;
		// A step up costs as many more pixels as it adds: its share, squared.
		const ratio = (steps[this.step - 1] / steps[this.step]) ** 2;
		const fits = timed
			? typical * ratio < budget * UNDER
			: now - frames.lastMiss > this.wait && now - frames.changed > this.wait;
		if (!fits) return false;
		this.step--;
		frames.moved(now);
		if (!timed) this.raised = now;
		return true;
	}

	/** Back to the screen's own pixels: Dynamic turned off, or the view made again. */
	reset(): void {
		this.step = 0;
		this.wait = TRY_UP_MS;
		this.raised = Number.NEGATIVE_INFINITY;
		this.frames.reset();
	}
}

/**
 * Dynamic optimization's savings, in the order they are taken while frames do
 * not fit, whatever the level, the least visible first: light objects at half
 * the pixels (the Full-resolution light switch off), the sky's light at half,
 * bloom at half, bloom at a quarter, light objects at a quarter. Each only lowers a resolution, never
 * raises one Settings has set lower. On an iPad Mini at 150% and Native (25
 * Nov 2026), the lights and bloom at fewer pixels did most to hold 60 Hz.
 */
export const DYNAMIC_SAVINGS = [
	"fullResLamps",
	"skyHalf",
	"bloomHalf",
	"bloomQuarter",
	"lampsQuarter",
] as const;
export type DynamicSaving = (typeof DYNAMIC_SAVINGS)[number];

/** Each saving in words, for Inspect and a benchmark's report. */
export const SAVING_LABELS: Record<DynamicSaving, string> = {
	fullResLamps: "Light objects at half",
	skyHalf: "Sky light at half",
	bloomHalf: "Bloom at half",
	bloomQuarter: "Bloom at a quarter",
	lampsQuarter: "Light objects at a quarter",
};

/** What the savings taken come to: the least light objects' and bloom's resolutions they leave. */
export function savingsCome(off: readonly string[]): {
	lamps: "half" | "quarter" | null;
	bloom: "half" | "quarter" | null;
	sky: "half" | null;
} {
	return {
		lamps: off.includes("lampsQuarter") ? "quarter" : off.includes("fullResLamps") ? "half" : null,
		bloom: off.includes("bloomQuarter") ? "quarter" : off.includes("bloomHalf") ? "half" : null,
		sky: off.includes("skyHalf") ? "half" : null,
	};
}

/** Back on only when the typical frame takes less than this share of its budget. */
const SAVINGS_ROOM = 0.6;
/** And no sooner than this after the last change, in ms: a saving's effect is seen first. */
const SAVINGS_SETTLE_MS = 3000;

/**
 * Dynamic optimization: how many of DYNAMIC_SAVINGS are taken now.
 *
 * A saving that cannot change anything in the place -- light objects' with
 * none, bloom's with nothing glowing, the sky's with its shadows off -- is
 * stepped over rather than given a window of its own (`applies`): each costs
 * about half a second, and with all five to take first, a place where none
 * helped waited about 2.7 s for the render scale to go down (canary issue 7).
 */
export class DynamicSavings {
	taken = 0;
	private frames = new FrameWindow();
	/** Whether a saving can change anything here; every one, unless told. */
	private applies: (saving: DynamicSaving) => boolean = () => true;

	/** What can change anything in this place, asked afresh at each step. */
	setApplies(applies: (saving: DynamicSaving) => boolean): void {
		this.applies = applies;
	}

	/** The switches turned off now. */
	off(): readonly DynamicSaving[] {
		return DYNAMIC_SAVINGS.slice(0, this.taken);
	}

	/**
	 * Whether every saving that can help is taken: Dynamic's render scale may
	 * go down from here. Those left that change nothing here do not hold it.
	 */
	full(): boolean {
		return DYNAMIC_SAVINGS.slice(this.taken).every((saving) => !this.applies(saving));
	}

	/**
	 * A moving frame, as DynamicScale.frame; `mayGiveBack`: whether a saving
	 * may be given back now (not while the render scale is still lowered).
	 * True when what is taken changed.
	 */
	frame(now: number, ms: number, budget: number, timed: boolean, mayGiveBack = true): boolean {
		const frames = this.frames;
		const typical = frames.note(now, ms, budget, timed);
		if (typical === null) return false;
		if (frames.over(typical, budget, timed) && !this.full()) {
			// The next saving that helps, past any that would not.
			while (!this.applies(DYNAMIC_SAVINGS[this.taken])) this.taken++;
			this.taken++;
			frames.moved(now);
			return true;
		}
		if (this.taken === 0 || !mayGiveBack || now - frames.changed < SAVINGS_SETTLE_MS) return false;
		const room = timed
			? typical < budget * SAVINGS_ROOM
			: now - frames.lastMiss > SAVINGS_SETTLE_MS * 2;
		if (!room) return false;
		// The last saving that helped back, and any stepped over on the way to it.
		this.taken--;
		while (this.taken > 0 && !this.applies(DYNAMIC_SAVINGS[this.taken - 1])) this.taken--;
		frames.moved(now);
		return true;
	}

	reset(): void {
		this.taken = 0;
		this.frames.reset();
	}
}
