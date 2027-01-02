/** Which end of the view's ball a finger means: one is smaller than a fingertip. */

/** An end as it is drawn, in pixels of the page. */
export interface DrawnEnd {
	id: string;
	x: number;
	y: number;
}

/** A fingertip, and so far where no other end is near. */
const TIP = 22;
const ALONE = 34;
/** Another is near that is not so many times as far off. */
const CLEAR = 1.6;
/** Ends this close to each other lie over one another, and the one in front is meant. */
const OVER = 6;

/** The end a finger at `x`, `y` takes, or null for none. `ends`: from the back to the front. */
export function endUnder(x: number, y: number, ends: readonly DrawnEnd[]): string | null {
	const all = ends.map((end, i) => ({ ...end, i, far: Math.hypot(end.x - x, end.y - y) }));
	const least = Math.min(...all.map(({ far }) => far));
	const nearest = all.filter(({ far }) => far - least < OVER).sort((a, b) => b.i - a.i)[0];
	if (!nearest || least > ALONE) return null;
	if (least <= TIP) return nearest.id;
	const beside = all.some(
		(one) =>
			one.i !== nearest.i &&
			Math.hypot(one.x - nearest.x, one.y - nearest.y) >= OVER &&
			one.far < least * CLEAR,
	);
	return beside ? null : nearest.id;
}

/** How far a finger goes before it turns the view, and takes no end any more. */
export const FINGER_SLOP = 8;
