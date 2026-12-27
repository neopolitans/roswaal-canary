/**
 * Which of several undo histories was added to last. The place has one, a
 * sketch another and what is sculpted a third; while a hand is in one of the
 * last two, Undo takes back what was done last and Redo brings back what was
 * undone last, whichever of them it was.
 */

let clock = 0;
const steps = new WeakMap<object, number>();

/** Now, later than all before it. */
export const stepTime = (): number => ++clock;

/** `step` goes onto a stack, done or undone just now. */
export function stepped<T extends object>(step: T): T {
	steps.set(step, stepTime());
	return step;
}

/** `step` has the place that `was` had: the same one, written another way. */
export function insteadOf<T extends object>(was: object, step: T): T {
	steps.set(step, steps.get(was) ?? 0);
	return step;
}

/** When that was; before everything where there is none. */
export const steppedAt = (step: object | null | undefined): number =>
	step ? (steps.get(step) ?? 0) : -1;

/** How long what was asked waits for a second Undo, and how long after one the next needs no asking, in milliseconds. */
export const ASK_WAITS = 5000;
/** Undos that come quicker than this are one go at it: none of them answers what the first was told. */
export const ONE_GO = 350;

/**
 * Asks before Undo goes on from what was done on this visit to a mode into
 * what was there before it. The first stops and is told what would go; one
 * more does it, and so do those after it for as long as they keep coming.
 */
export class StepAsk {
	private readonly since = stepTime();
	private last = Number.NEGATIVE_INFINITY;
	private asked = false;
	private goes = false;

	/** Whether a step done `at` is of this visit. */
	here(at: number): boolean {
		return at >= this.since;
	}

	/** Undo is pressed for a step that is from `before` this visit, or not. Answers whether it is to wait. */
	waits(before: boolean, now = performance.now()): boolean {
		const quick = now - this.last < ONE_GO;
		const late = now - this.last > ASK_WAITS;
		this.last = now;
		if (late) this.asked = this.goes = false;
		if (!before || this.goes) return false;
		if (this.asked && !quick) {
			this.goes = true;
			return false;
		}
		this.asked = true;
		return true;
	}
}
