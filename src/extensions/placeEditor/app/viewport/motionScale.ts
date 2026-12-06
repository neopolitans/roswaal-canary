/**
 * Lower resolution while moving: the place drawn at fewer pixels while the
 * camera turns or zooms fast, and at the render scale's again once it
 * slows. Where a frame's cost is in its pixels (an A12X iPad Pro's: its
 * profiles' resolution rows were 12.9, 6.7 and 5.7 ms at 100%, 50% and
 * 25% of the pixels), half the pixels is about half the GPU's time, and
 * so less heat, on exactly the frames where the eye cannot see the detail
 * lost: a picture sweeping across the screen is already smeared by the
 * display holding each frame.
 *
 * Fast is read from the camera itself, frame to frame, so a drag, a pinch,
 * a stick, a key or a flight to a part all count the same.
 */

/**
 * The share of the render scale's pixels across drawn while moving fast:
 * 0.7, so 49% of the pixels. The A12X's 50% row took 6.7 ms of 12.9; at 25%
 * it was still 5.7, its fixed costs taking over, so going lower gives up
 * much more detail for little more time.
 */
export const MOTION_SCALE = 0.7;

/**
 * How fast the view turns, in radians a second, to go down to MOTION_SCALE
 * and to stay there. 1.5 is a quarter turn in about a second: at a 70
 * degree field of view the middle of the picture moves about 1100 points a
 * second across a 12.9-inch iPad, nine points a frame at 120 Hz, which the
 * display's hold smears far wider than the detail lost, under half a pixel. An
 * orbit drag of 190 points a second gets there (0.008 radians a point); a
 * slow, careful one stays sharp. 0.75, half of it, to stay down: a drag
 * wavering about one speed does not go up and down with it.
 */
export const MOTION_TURN_ENTER = 1.5;
export const MOTION_TURN_LEAVE = 0.75;

/**
 * How fast the distance to the point looked at changes, as a share of it a
 * second: a pinch or a fly forward. 0.8 is the edge of the picture moving
 * outward about 550 points a second on that iPad, which hides the detail as
 * a turn does; a pinch doubling the distance in under a second gets there.
 * 0.4 to stay down, as for turning.
 */
export const MOTION_ZOOM_ENTER = 0.8;
export const MOTION_ZOOM_LEAVE = 0.4;

/**
 * Frames in a row past the enter speeds before it goes down: two, so a
 * camera set somewhere in one frame (a pose, a click to a part) is not
 * taken for a fast move.
 */
export const MOTION_ENTER_FRAMES = 2;

/**
 * How long below the leave speeds, or at rest, before it goes back up, in
 * ms: a finger that pauses for a frame or two in a long drag (the pointer
 * and the display out of step) keeps the smaller size, and the change back
 * lands once the view has slowed, rather than flickering at the threshold.
 * 50, three frames at 60 Hz: at 180 the author still saw the change back
 * on the A12X (7 Dec 2026), and drags now move once a frame (resample.ts),
 * so a pause of a frame or two is rarer.
 */
export const MOTION_HOLD_MS = 50;

/** A gap between frames longer than this, in ms, is a start from rest: no speed is read across it. */
const MOTION_GAP_MS = 250;

/** The camera as the speeds are read from it: where it is and the point it looks at. */
export interface MotionPose {
	eye: readonly number[];
	at: readonly number[];
}

/**
 * How fast the view changes between two poses `ms` apart. `turn`: the
 * larger of the view's own turn and the eye's move across it, over the
 * distance looked at (an orbit, a look and a pan read alike, as the
 * picture moves alike), in radians a second. `zoom`: the eye's move along
 * the view over that distance, a share a second.
 */
export function cameraRates(
	a: MotionPose,
	b: MotionPose,
	ms: number,
): { turn: number; zoom: number } {
	const fa = [0, 1, 2].map((i) => a.at[i] - a.eye[i]);
	const fb = [0, 1, 2].map((i) => b.at[i] - b.eye[i]);
	const la = Math.hypot(fa[0], fa[1], fa[2]);
	const lb = Math.hypot(fb[0], fb[1], fb[2]);
	const s = Math.max(ms, 1) / 1000;
	if (la < 1e-6 || lb < 1e-6) return { turn: 0, zoom: 0 };
	const cos = (fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2]) / (la * lb);
	const angle = Math.acos(Math.min(1, Math.max(-1, cos)));
	const move = [0, 1, 2].map((i) => b.eye[i] - a.eye[i]);
	const ahead = (move[0] * fb[0] + move[1] * fb[1] + move[2] * fb[2]) / lb;
	const moved = Math.hypot(move[0], move[1], move[2]);
	const across = Math.sqrt(Math.max(0, moved * moved - ahead * ahead));
	const dist = (la + lb) / 2;
	return { turn: Math.max(angle, across / dist) / s, zoom: Math.abs(ahead) / dist / s };
}

/**
 * Whether the view is drawn smaller now, from each frame's camera: down
 * after MOTION_ENTER_FRAMES frames past an enter speed, up after
 * MOTION_HOLD_MS below both leave speeds (or with no frame at all: `due`).
 */
export class MotionDrop {
	/** Drawn at MOTION_SCALE now. */
	low = false;
	private last: { eye: number[]; at: number[]; t: number } | null = null;
	private fast = 0;
	/** When the camera last went at a leave speed or more. */
	private movingAt = Number.NEGATIVE_INFINITY;

	/** A frame's camera, at `now` ms. True where `low` changed. */
	frame(now: number, pose: MotionPose): boolean {
		const was = this.low;
		const prev = this.last;
		this.last = { eye: [...pose.eye], at: [...pose.at], t: now };
		if (prev && now - prev.t <= MOTION_GAP_MS) {
			const r = cameraRates(prev, pose, now - prev.t);
			const enter = r.turn >= MOTION_TURN_ENTER || r.zoom >= MOTION_ZOOM_ENTER;
			const stay = r.turn >= MOTION_TURN_LEAVE || r.zoom >= MOTION_ZOOM_LEAVE;
			this.fast = enter ? this.fast + 1 : 0;
			if (!this.low && this.fast >= MOTION_ENTER_FRAMES) this.low = true;
			if (this.low && stay) this.movingAt = now;
		} else this.fast = 0;
		this.due(now);
		return this.low !== was;
	}

	/** Up again where the hold has run out by `now`. True where it went up. */
	due(now: number): boolean {
		if (!this.low || now - this.movingAt < MOTION_HOLD_MS) return false;
		this.low = false;
		return true;
	}

	/** At the render scale again, and nothing remembered. */
	reset(): void {
		this.low = false;
		this.last = null;
		this.fast = 0;
		this.movingAt = Number.NEGATIVE_INFINITY;
	}
}
