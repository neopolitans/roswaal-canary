/**
 * The view turned by a key: square to one side of the place, round to the
 * other, or a step. Pure, so it is tested without a page.
 *
 * Which side is which is Roblox's own, as a part's faces are: Front is −Z,
 * Right is +X. The ends of the ball are the same views (ViewBall.tsx).
 */

import type { TurnKey } from "../../../../app/actions/place.js";

/** As steep as the camera goes: straight down, it would not know which way is up. */
export const PITCH = Math.PI / 2 - 0.001;
export const clampPitch = (p: number) => Math.max(-PITCH, Math.min(PITCH, p));

export interface Heading {
	yaw: number;
	pitch: number;
}

/** Where the camera stands to look along an axis, by the end of the ball that is there: on that side, looking back. */
export const ALONG = {
	"-Z": { turn: "front", yaw: Math.PI, pitch: 0 },
	"+Z": { turn: "behind", yaw: 0, pitch: 0 },
	"+X": { turn: "right", yaw: Math.PI / 2, pitch: 0 },
	"-X": { turn: "left", yaw: -Math.PI / 2, pitch: 0 },
	// Their `yaw` is whichever way one faces: see `turned`.
	"+Y": { turn: "top", yaw: 0, pitch: PITCH },
	"-Y": { turn: "bottom", yaw: 0, pitch: -PITCH },
} as const satisfies Record<string, Heading & { turn: TurnKey }>;
export type BallEnd = keyof typeof ALONG;

const STEP = Math.PI / 12;
const QUARTER = Math.PI / 2;
/** Which way the camera goes round what it looks at: to its right, and up. */
const STEPS: Partial<Record<TurnKey, readonly [number, number]>> = {
	stepRight: [1, 0],
	stepLeft: [-1, 0],
	stepUp: [0, 1],
	stepDown: [0, -1],
};

/**
 * Where `turn` takes a camera that looks along `from`; null for one that does
 * not turn it. From above and below one goes on facing the way one did, square
 * to the nearest side: always the same way up, it spun the view half round as
 * it tipped (the author, 28 Dec 2026).
 */
export function turned(turn: TurnKey, from: Heading): Heading | null {
	const side = Object.values(ALONG).find((one) => one.turn === turn);
	if (side)
		return {
			yaw: side.pitch === 0 ? side.yaw : Math.round(from.yaw / QUARTER) * QUARTER,
			pitch: side.pitch,
		};
	if (turn === "round") return { yaw: from.yaw + Math.PI, pitch: from.pitch };
	const step = STEPS[turn];
	if (!step) return null;
	// From the top six steps are square to a side, and not a hair under it.
	const steep = Math.abs(from.pitch) > PITCH - 1e-6;
	const pitch = steep ? (Math.sign(from.pitch) * Math.PI) / 2 : from.pitch;
	const to = pitch + step[1] * STEP;
	return {
		yaw: from.yaw + step[0] * STEP,
		pitch: Math.abs(to) < 1e-9 ? 0 : clampPitch(to),
	};
}

/** How many times as far off a press of nearer or farther leaves the camera; null for the others. */
export const nearerBy = (turn: TurnKey): number | null =>
	turn === "nearer" ? 1 / 1.2 : turn === "farther" ? 1.2 : null;
