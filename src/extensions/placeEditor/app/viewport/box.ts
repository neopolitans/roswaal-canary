/**
 * The box round several parts, square to a given orientation: what a model's
 * selection box and handles are drawn round.
 */

import { SCENE_STRIDE } from "../../core/scene.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * The smallest box holding every part in `rows`, each a scene row, square to
 * `turn` -- a row-major 3x3 whose columns are the box's axes, as a pivot's
 * rotation is -- or to the world. A scene row back: each axis times the box's
 * size along it, then its centre. Empty for no parts.
 */
export function boxAround(
	rows: readonly ArrayLike<number>[],
	turn?: readonly number[],
): Float32Array {
	const r = turn ?? IDENTITY;
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	// Nothing made for a corner: the picked model's box is worked out again on
	// every frame of a drag, eight corners a part.
	for (const w of rows)
		for (let c = 0; c < 8; c++) {
			const s0 = c & 1 ? 0.5 : -0.5;
			const s1 = c & 2 ? 0.5 : -0.5;
			const s2 = c & 4 ? 0.5 : -0.5;
			const v0 = w[9] + w[0] * s0 + w[3] * s1 + w[6] * s2;
			const v1 = w[10] + w[1] * s0 + w[4] * s1 + w[7] * s2;
			const v2 = w[11] + w[2] * s0 + w[5] * s1 + w[8] * s2;
			for (let j = 0; j < 3; j++) {
				const along = v0 * r[j] + v1 * r[3 + j] + v2 * r[6 + j];
				lo[j] = Math.min(lo[j], along);
				hi[j] = Math.max(hi[j], along);
			}
		}
	if (lo[0] === Infinity) return new Float32Array();
	const mid = [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2);
	const column = (j: number) => [r[j], r[3 + j], r[6 + j]].map((v) => v * (hi[j] - lo[j]));
	const centre = [0, 1, 2].map(
		(a) => r[a * 3] * mid[0] + r[a * 3 + 1] * mid[1] + r[a * 3 + 2] * mid[2],
	);
	const out = new Float32Array(SCENE_STRIDE);
	out.set([...column(0), ...column(1), ...column(2), ...centre]);
	return out;
}

/**
 * The box Outline Mode draws round one picked thing. "axis", Axis-Aligned
 * Bounds Box: a part's own box (`own`, its row), else the box round its
 * parts square to its pivot (a Model's), else to the world (a Folder has no
 * frame), as before 1.1.0-rc.27. "world", World Aligned Bounds Box: the box
 * round its parts square to the world, a single turned part's too.
 */
export function outlineBox(
	mode: "axis" | "world",
	parts: readonly ArrayLike<number>[],
	own?: Float32Array,
	pivot?: readonly number[],
): Float32Array {
	if (mode === "world") return boxAround(parts);
	return own ?? boxAround(parts, pivot);
}
