/**
 * What a dragged Model is set down on. As in Studio it goes on what is under
 * the pointer; but a house is as large as its neighbours, and moved a little
 * in a street the pointer is on one of their roofs or walls as often as on the
 * ground: on film the houses put each other on as hats (28 Dec 2026).
 *
 * So a face is taken at once where nobody could mean another: it is about as
 * high as what the Model stands on now, or lower, or so much larger than the
 * Model that it is a floor, a table or a wall to it. On any other the pointer
 * has to hold still for a moment, which nobody does who only passes; and until
 * it does, the Model stays on what is behind. A single part goes on whatever
 * is under the pointer, as ever: parts are put on parts.
 */

import { type Box, reach, type Surface, surfaceAxes } from "./drag.js";

/** How much higher than what it stands on it goes by itself, in studs: a step, a kerb, a deck. */
const STEP = 2;
/** So many times as wide and as deep as the Model, a face is a floor, a table or a wall to it. */
const MUCH = 4;
/** How level a floor is. */
const LEVEL = 0.95;
/** How long the pointer holds still to mean it, in milliseconds, and how far it may go meanwhile, in CSS pixels. */
export const HOLDS = 400;
export const HOLDS_WITHIN = 6;

/** A face the pointer is on, and the edges of the part it is of. */
export type Face = Pick<Surface, "point" | "normal" | "axes"> & {
	cols: readonly (readonly number[])[];
};

/** Whether `face` has to be meant for a Model in `box`, as it is now, to go on it. */
export function hasToBeMeant({ cols, centre }: Box, face: Face): boolean {
	const bottom = centre[1] - reach(cols, [0, 1, 0]);
	if (face.normal[1] >= LEVEL && face.point[1] <= bottom + STEP) return false;
	const ways = surfaceAxes({ ...face, origin: [0, 0, 0], rest: true });
	return ways.some((way) => reach(face.cols, way) < MUCH * reach(cols, way));
}

/** What the pointer holds still on, for it to be meant. */
export class Meaning {
	/** What it was held still on, for as long as the pointer is on that. */
	private meant: number | null = null;
	private waits: { on: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null =
		null;

	isMeant(on: number): boolean {
		return this.meant === on;
	}
	/** The pointer is at `x`, `y`, on `on`, which has to be meant; null for nothing of the kind. `held`: it was held still there. */
	at(on: number | null, x: number, y: number, held: () => void): void {
		if (on !== this.meant) this.meant = null;
		const { waits } = this;
		if (waits && on === waits.on && Math.hypot(x - waits.x, y - waits.y) <= HOLDS_WITHIN) return;
		this.stop();
		if (on === null || on === this.meant) return;
		const timer = setTimeout(() => {
			this.waits = null;
			this.meant = on;
			held();
		}, HOLDS);
		this.waits = { on, x, y, timer };
	}
	stop(): void {
		if (this.waits) clearTimeout(this.waits.timer);
		this.waits = null;
	}
}
