/** Claws of foam, and drops thrown off them: what a wave ends in, and what a fall throws up. */

import { facet, ink, triangle } from "./cut.js";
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

/** One claw from `at`: `len` long and `wide` at its root, first `lift` off the way it goes on and then hooking over by `hook`, to one side. */
export function oneClaw(
	out: PieceWriter,
	len: number,
	wide: number,
	lift: number,
	hook: number,
	side: 1 | -1,
	small: boolean,
): void {
	const h = wide / 2;
	let from = 0;
	const step = (angle: number, far: number, to: number, w0: number, w1: number) => {
		const c = Math.cos(angle) * far;
		const d = Math.sin(angle) * far;
		for (let q = 0; q < 3; q++) {
			const m = at[from + q] + at[3 + q] * c + at[9 + q] * d;
			claw[to + q] = m + at[6 + q] * w0;
			claw[to + 3 + q] = m + at[6 + q] * w1;
			at[12 + q] = m;
		}
		from = 12;
	};
	step(lift, 0, 0, -h, h);
	if (small) {
		step(lift + hook * 0.5, len, 6, side * h * 0.9, side * h * 0.9);
		triangle(out, claw, 0, 3, 6, BLOCK);
		return;
	}
	// One side of it runs straight and the other comes to that, so it bends to one side as well as over.
	const edges = (w: number) => (side > 0 ? [h - 2 * h * w, h] : [-h, -h + 2 * h * w]);
	const [a0, a1] = edges(0.66);
	step(lift + hook * 0.15, len * 0.4, 6, a0, a1);
	facet(out, claw, 0, 3, 9, 6, BLOCK);
	const [b0, b1] = edges(0.36);
	step(lift + hook * 0.55, len * 0.36, 12, b0, b1);
	facet(out, claw, 6, 9, 15, 12, BLOCK);
	step(lift + hook * 1.05, len * 0.38, 18, side * h * 1.15, side * h * 1.15);
	triangle(out, claw, 12, 15, 18, BLOCK);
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
