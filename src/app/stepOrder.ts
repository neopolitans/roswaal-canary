/**
 * One line of steps, kept in several histories: the place has one, a sketch
 * of it another and what is sculpted in it a third. While a hand is in one of
 * the last two, Undo takes back what was done last and Redo brings back what
 * was undone last, whichever of them it was. And as in any one history,
 * **new work leaves nothing to redo**, in any of them: what was undone before
 * a stroke belongs to a place there is no more (the author's redo brought a
 * drag back that was undone long before, 27 Dec 2026).
 */

let clock = 0;
const steps = new WeakMap<object, number>();

/** Now, later than all before it. */
export const stepTime = (): number => ++clock;

/** `step` goes onto a stack, done or undone just now, or as it was asked for `at`. */
export function stepped<T extends object>(step: T, at = stepTime()): T {
	steps.set(step, at);
	return step;
}

/** The histories of one place. */
export class StepLine {
	/** When something new was last done. */
	worked = 0;
	private readonly holders = new Set<(work: number) => void>();

	/** A history is on this line: `empty` lets go of all it would redo that was undone before `work`. */
	hold(empty: (work: number) => void): void {
		this.holders.add(empty);
	}
	/** Something new was done, or asked for `at`, in whichever of them: not a step back, nor one on again. */
	work(at = stepTime()): void {
		this.worked = Math.max(this.worked, at);
		for (const empty of [...this.holders]) empty(at);
	}
}
/** What of `redo` was undone after `work`. */
export const undoneSince = <T extends object>(redo: readonly T[], work: number): T[] =>
	redo.filter((step) => steppedAt(step) > work);

const lines = new Map<string, StepLine>();
/** That of a place, by the key its own history has (`placeKey`). */
export function lineOf(place: string): StepLine {
	let line = lines.get(place);
	if (!line) {
		line = new StepLine();
		lines.set(place, line);
	}
	return line;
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
