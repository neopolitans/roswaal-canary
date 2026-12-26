/** Claws of foam, and drops thrown off them: what a wave ends in, and what a fall throws up. */

import { facet, ink, THICK, triangle } from "./cut.js";
import { BLOCK, type PieceWriter } from "./pieces.js";

/** Where a claw is rooted, at 0; the way it goes at 3, across it at 6, and square to both at 9. The rest is worked with. */
export const at = new Float64Array(24);
const claw = new Float64Array(24);
const drop = new Float64Array(15);

/** Makes the way at `o` of `at` one long. */
export function unitAt(o: number): void {
	const l = Math.sqrt(at[o] ** 2 + at[o + 1] ** 2 + at[o + 2] ** 2) || 1;
	for (let q = 0; q < 3; q++) at[o + q] /= l;
}

/** Sets the way square to the first two. */
export function facingAt(): void {
	at[9] = at[4] * at[8] - at[5] * at[7];
	at[10] = at[5] * at[6] - at[3] * at[8];
	at[11] = at[3] * at[7] - at[4] * at[6];
}

/** Turns the way a claw goes by `angle` to one side, in the sheet it leaves. */
export function swing(angle: number): void {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	for (let q = 0; q < 3; q++) {
		const [a, b] = [at[3 + q], at[6 + q]];
		at[3 + q] = a * c + b * s;
		at[6 + q] = b * c - a * s;
	}
}

/** The places a claw is drawn through: four of three words, and which way it goes at each. */
const bones = new Float64Array(12);

/**
 * One claw from `at`: `len` long and `wide` at its root, first `lift` off the
 * way it goes on and then hooking over by `hook`, and to one side. A `branch`
 * of so much of a turn to the side leaves it at its first joint, shorter and
 * straighter. A small one is a single tooth.
 */
export function oneClaw(
	out: PieceWriter,
	len: number,
	wide: number,
	lift: number,
	hook: number,
	side: 1 | -1,
	small: boolean,
	branch = 0,
): void {
	const h = wide / 2;
	/** The next place: `far` on from the last, `angle` over; and its two edges into `claw`. */
	const step = (from: number, angle: number, far: number, to: number, w0: number, w1: number) => {
		const c = Math.cos(angle) * far;
		const d = Math.sin(angle) * far;
		for (let q = 0; q < 3; q++) {
			const m = (from < 0 ? at[q] : bones[from * 3 + q]) + at[3 + q] * c + at[9 + q] * d;
			claw[to * 6 + q] = m + at[6 + q] * w0;
			claw[to * 6 + 3 + q] = m + at[6 + q] * w1;
			bones[to * 3 + q] = m;
		}
	};
	step(-1, lift, 0, 0, -h, h);
	if (small) {
		step(0, lift + hook * 0.5, len, 1, side * h * 0.9, side * h * 0.9);
		triangle(out, claw, 0, 3, 6, BLOCK);
		return;
	}
	// One side of it runs straight and the other comes to that, so it bends to one side as well as over.
	const edges = (w: number) => (side > 0 ? [h - 2 * h * w, h] : [-h, -h + 2 * h * w]);
	const [a0, a1] = edges(0.74);
	step(0, lift + hook * 0.12, len * 0.36, 1, a0, a1);
	facet(out, claw, 0, 3, 9, 6, BLOCK);
	// Thinner to its point as well as narrower.
	const thick = ink[THICK];
	ink[THICK] = thick * 0.75;
	const [b0, b1] = edges(0.44);
	step(1, lift + hook * 0.5, len * 0.34, 2, b0, b1);
	facet(out, claw, 6, 9, 15, 12, BLOCK);
	ink[THICK] = thick * 0.45;
	step(2, lift + hook, len * 0.42, 3, side * h * 1.2, side * h * 1.2);
	triangle(out, claw, 12, 15, 18, BLOCK);
	if (!branch) return;
	// Out of the side of the first length, where that is still thick.
	const reach = len * 0.46;
	const over = lift + hook * 0.45;
	for (let q = 0; q < 3; q++) {
		const way = at[3 + q] * Math.cos(over) + at[9 + q] * Math.sin(over);
		claw[q] = claw[6 + q] * 0.65 + claw[q] * 0.35;
		claw[3 + q] = claw[9 + q] * 1.1 - claw[3 + q] * 0.1;
		claw[6 + q] =
			bones[3 + q] + way * reach * Math.cos(branch) + at[6 + q] * reach * Math.sin(branch);
	}
	triangle(out, claw, 0, 3, 6, BLOCK);
}

const HALF = Math.SQRT1_2;
const THIRD = 1 / Math.sqrt(3);
const SIXTH = 1 / Math.sqrt(6);
const ON_A_CORNER = [HALF, 0, -HALF, SIXTH, 2 * SIXTH, SIXTH, THIRD, -THIRD, THIRD];

/** A drop `size` across, stood on a corner, `far` from `at` and `angle` off the way it goes. */
export function oneDrop(out: PieceWriter, size: number, far: number, angle: number): void {
	const c = Math.cos(angle) * far;
	const d = Math.sin(angle) * far;
	for (let q = 0; q < 3; q++) {
		drop[q] = at[q] + at[3 + q] * c + at[9 + q] * d;
		drop[12 + q] = size;
	}
	drop.set(ON_A_CORNER, 3);
	out.add(drop, 0, ink, BLOCK);
}
