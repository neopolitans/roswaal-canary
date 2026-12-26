/**
 * What a ColorSequence and a NumberSequence may hold, as Roblox's Creator
 * Documentation has it: 2 to 20 keypoints, the first at time 0 and the last
 * at 1, none before the one it follows (two may share a time), and an
 * envelope never below 0. Read by the editors before a change is offered and
 * by `edit.ts` before one is written.
 *
 * A number is judged as the 32 bits the file keeps of it, so a time that
 * rounds to 1 is 1.
 */

import type { ColorKeypoint, NumberKeypoint } from "./dom.js";

/** The fewest and the most keypoints a sequence holds. */
export const LEAST_KEYS = 2;
export const MOST_KEYS = 20;

export type SequenceType = "NumberSequence" | "ColorSequence";

/** Numbers in a keypoint: time, value, envelope; or time, red, green, blue, envelope. */
export const KEY_WIDTH: Readonly<Record<SequenceType, number>> = {
	NumberSequence: 3,
	ColorSequence: 5,
};

/** Whether `keys` is rows of as many numbers as `type`'s keypoints have, whatever the numbers. */
export function isKeyRows(
	type: SequenceType,
	keys: unknown,
): keys is NumberKeypoint[] | ColorKeypoint[] {
	return (
		Array.isArray(keys) &&
		keys.every(
			(key) =>
				Array.isArray(key) &&
				key.length === KEY_WIDTH[type] &&
				key.every((n) => typeof n === "number"),
		)
	);
}

/** Why `keys` is not a sequence of `type`, in words that follow its name; undefined when it is one. */
export function sequenceProblem(type: SequenceType, keys: unknown): string | undefined {
	if (!isKeyRows(type, keys)) return "is a list of keypoints";
	if (keys.length < LEAST_KEYS || keys.length > MOST_KEYS)
		return `has ${LEAST_KEYS} to ${MOST_KEYS} keypoints`;
	const rows: readonly (readonly number[])[] = keys;
	if (!rows.every((key) => key.every((n) => Number.isFinite(Math.fround(n)))))
		return "has a number too large, or not a number";
	const times = rows.map((key) => Math.fround(key[0]));
	if (times[0] !== 0 || times[times.length - 1] !== 1) return "starts at time 0 and ends at 1";
	if (times.some((t, i) => i > 0 && t < times[i - 1])) return "has its keypoints in order of time";
	if (rows.some((key) => key[key.length - 1] < 0) && type === "NumberSequence")
		return "has no envelope below 0";
	return undefined;
}
