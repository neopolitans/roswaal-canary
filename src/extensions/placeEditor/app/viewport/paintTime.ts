/**
 * How long what a painted view keeps from one frame to the next is kept: a
 * SketchbookEffect's lines while the camera moves and its hand's steadying
 * (sketchbook.ts), and a PainterlyEffect's strokes (painterly.ts).
 *
 * Each was a share a frame, set by eye at 60 frames a second. At 8 a second
 * the same shares held a line for over a second, and each frame's stood far
 * from the last: ghosts of a rail beside the rail (24 Dec 2026). Here each
 * is that share for a 60th of a second, taken as many times as 60ths have
 * gone by: the same at 60, and about as long at any other rate.
 */

/** A frame at 60 a second, in ms: what every share here is told for. */
const FRAME = 1000 / 60;
/**
 * The least time a frame counts for: a 120th of a second. A line kept is
 * bytes, and what is kept over a step shorter than this moves by less than
 * a byte holds, so it would never quite go.
 */
const LEAST = 0.5;

/**
 * How many 60ths of a second lie between a frame at `now` and the one that
 * drew what is kept, at `was` (ms). None before it (null): all the time
 * there is, so nothing is kept. A clock that stood still, or went back, is
 * a test's or a frame drawn twice: one 60th, as each frame counted before.
 */
export function paintSteps(now: number, was: number | null): number {
	if (was === null) return Number.POSITIVE_INFINITY;
	const gone = (now - was) / FRAME;
	return gone > 0 ? Math.max(LEAST, gone) : 1;
}

/** What is left of a share kept each 60th of a second, after `steps` of them. */
export function paintKept(share: number, steps = 1): number {
	return share ** steps;
}

/** What is taken of what is new, of a share taken each 60th, after `steps` of them. */
export function paintTaken(share: number, steps = 1): number {
	return steps === 1 ? share : 1 - (1 - share) ** steps;
}

/**
 * How far a page's hand is steadied, from 0 to 1, from what it was: up over
 * three 60ths of a camera's move, and down over twenty at rest. A move's
 * first frame counts one 60th at most whatever went by before it: the time
 * since the last frame was the view at rest.
 */
export function paintMoving(was: number, moved: boolean, steps = 1): number {
	if (!moved) return Math.max(0, was - steps / 20);
	return Math.min(1, was + (was > 0 ? steps : Math.min(1, steps)) / 3);
}

/** A PainterlyEffect's strokes from frame to frame: what each takes of this frame's, as its scatter reads them. */
export interface PaintCarry {
	/** Of this frame's colour. */
	recolour: number;
	/** Of this frame's place, lie and size. */
	settle: number;
	/** How far a stroke comes in, and goes. */
	rises: number;
	falls: number;
	/** How far a new one has come in its first frame. */
	first: number;
}

/** The strokes' shares after `steps` 60ths: a stroke new since the last frame has been coming in since it. */
export function paintCarry(steps = 1): PaintCarry {
	const whole = (v: number) => Math.min(1, v);
	return {
		recolour: paintTaken(0.35, steps),
		settle: paintTaken(0.4, steps),
		rises: whole(0.25 * steps),
		falls: whole(0.2 * steps),
		first: whole(steps > 1 ? 0.15 + 0.25 * (steps - 1) : 0.15 * steps),
	};
}
