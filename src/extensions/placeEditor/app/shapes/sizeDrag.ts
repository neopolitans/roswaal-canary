/**
 * A size dragged sideways, on its number or on the brush's chip. It goes on
 * from where it was, never to where the press is, and a press that hardly
 * moves is no drag: it is for what the thing pressed does.
 */

import { shareOf, sizeAt } from "./sizes.js";
import { between } from "./strokes.js";

/** How far a press goes before it is a drag, in pixels. */
const SLOP = 5;
/** How far above or below what was pressed the hand is before it is finer, and how much finer. */
const AWAY = 48;
const FINE = 0.2;

export class SizeDrag {
	moved = false;
	fine = false;
	/** Kept apart from the value, which is rounded: slow moves add up. */
	private share: number;
	private last: number;

	/**
	 * `long`: how many pixels the whole range is; `y`: the middle of what was
	 * pressed. One that stands gives how far up as `x`, and how far across as `y`.
	 */
	constructor(
		value: number,
		private readonly range: readonly [number, number],
		private readonly long: number,
		private readonly from: { readonly x: number; readonly y: number },
	) {
		this.share = shareOf(value, range);
		this.last = from.x;
	}

	/** The value now, or null while it is no drag. */
	move(x: number, y: number, finer: boolean): number | null {
		if (!this.moved && Math.abs(x - this.from.x) < SLOP) return null;
		this.moved = true;
		this.fine = finer || Math.abs(y - this.from.y) > AWAY;
		const by = ((x - this.last) / this.long) * (this.fine ? FINE : 1);
		this.share = between(this.share + by, 0, 1);
		this.last = x;
		return sizeAt(this.share, this.range);
	}
}

/** What was typed as a size, within its range; null for no number. */
export function sizeTyped(text: string, [least, most]: readonly [number, number]): number | null {
	const v = Number.parseFloat(text.replace(",", "."));
	return Number.isFinite(v) && v > 0 ? between(Math.round(v * 100) / 100, least, most) : null;
}
