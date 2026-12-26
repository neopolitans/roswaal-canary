/**
 * The ring of tools, worked out apart from the page: eight parts of a circle
 * with the same room between any two all the way along, as large as its words
 * need, and which part lies the way a hand went.
 */

export const PARTS = 8;
/** Between two parts, in pixels, near the middle as at the rim. */
export const RING_GAP = 8;
/** The round button in the middle. */
export const MIDDLE = 44;
/** How far a hand goes before it has gone towards a part. */
export const FLICK = 26;

const STEP = (2 * Math.PI) / PARTS;
/** The middle of part `i`: the first is straight up, and they go round with a clock. */
export const wayTo = (i: number): number => -Math.PI / 2 + i * STEP;

/** A part's outline about (`c`, `c`): between two circles, its sides half the gap from the line between it and the next. */
export function partPath(c: number, r0: number, r1: number, i: number): string {
	const at = (r: number, side: 1 | -1) => {
		const a = wayTo(i) + side * (STEP / 2 - Math.asin(RING_GAP / 2 / r));
		return `${(c + Math.cos(a) * r).toFixed(2)} ${(c + Math.sin(a) * r).toFixed(2)}`;
	};
	return `M${at(r0, -1)}L${at(r1, -1)}A${r1} ${r1} 0 0 1 ${at(r1, 1)}L${at(r0, 1)}A${r0} ${r0} 0 0 0 ${at(r0, -1)}Z`;
}

export interface RingSize {
	/** Its glyphs alone: with its words it would not fit. */
	bare: boolean;
	/** Its inner and outer edge, and the middle of a part, from the ring's middle. */
	r0: number;
	r1: number;
	mid: number;
}

/** How large it is for its widest word and its tallest part, glyph and word, in a view with `room` across. */
export function ringSize(
	{ width, height }: { width: number; height: number },
	room: number,
): RingSize {
	const thick = Math.max(width, height) + 14;
	// At its middle a part is as wide as the widest word, with some room, and the gap.
	const mid = Math.max(
		MIDDLE / 2 + RING_GAP + 6 + thick / 2,
		(width + 14 + RING_GAP) / (2 * Math.sin(STEP / 2)),
	);
	if (2 * (mid + thick / 2) > room) return { bare: true, r0: 44, r1: 96, mid: 70 };
	return { bare: false, r0: mid - thick / 2, r1: mid + thick / 2, mid };
}

/** Where its middle goes for a hand at `at`: there, and all of it in the view above `foot`. */
export const ringAt = (
	at: { x: number; y: number },
	r: number,
	view: { width: number; height: number },
	foot = 6,
): { x: number; y: number } => ({
	x: Math.max(r + 6, Math.min(view.width - r - 6, at.x)),
	y: Math.max(r + 6, Math.min(view.height - r - foot, at.y)),
});

/** Which part lies the way the hand went; -1 while it has hardly moved. */
export const partTowards = (dx: number, dy: number): number =>
	Math.hypot(dx, dy) < FLICK
		? -1
		: ((Math.round((Math.atan2(dy, dx) + Math.PI / 2) / STEP) % PARTS) + PARTS) % PARTS;
