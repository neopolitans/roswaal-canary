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

/** When that was; before everything where there is none. */
export const steppedAt = (step: object | null | undefined): number =>
	step ? (steps.get(step) ?? 0) : -1;
