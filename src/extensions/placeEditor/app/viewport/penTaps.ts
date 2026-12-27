/**
 * What a pen has only just picked is not dragged by it. A hand that turns the
 * view goes over it in short strokes, one after another, and a very short one
 * is a tap: it picks the part under it, and the stroke after that would take
 * the part along (27 Dec 2026). So what a tap picked is held by the next press
 * only where that comes a moment later, after one has seen it picked.
 */

/** So long after the tap, in milliseconds. */
export const SEEN = 400;

export class PenTaps {
	private at = Number.NEGATIVE_INFINITY;
	private before: readonly number[] = [];

	/** The pen tapped the view at `at`, with `picked` picked until then. */
	tapped(at: number, picked: readonly number[]): void {
		// Of several in a row, what was there before the first.
		if (at - this.at >= SEEN) this.before = picked;
		this.at = at;
	}

	/** Whether a press at `at` takes hold of what is `picked`: not where a tap right before it picked that. */
	holds(at: number, picked: readonly number[]): boolean {
		if (at - this.at >= SEEN) return true;
		const { before } = this;
		return picked.length === before.length && picked.every((one, i) => one === before[i]);
	}
}
