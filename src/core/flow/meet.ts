/** Where a line of sight goes into a piece, for what stands on a shape and what is drawn over one. */

import { FORM, PIECE_STRIDE, type PieceWriter } from "./pieces.js";
import type { Vec } from "./recipe.js";

/** The way the surface last met faces. */
export const faced = new Float64Array(3);

/** How far down from `top`, against `up`, piece `k` is first met, and which way it faces there, in `faced`. Infinite where it is not; less than nought where `top` is inside it. */
export function enters(out: PieceWriter, k: number, top: Vec, up: Vec): number {
	const d = out.data;
	const at = k * PIECE_STRIDE;
	const form = out.kinds[k] & FORM;
	const w = [top[0] - d[at + 9], top[1] - d[at + 10], top[2] - d[at + 11]];
	let enter = Number.NEGATIVE_INFINITY;
	let leave = Number.POSITIVE_INFINITY;
	let axis = -1;
	let way = 1;
	const O = [0, 0, 0];
	const V = [0, 0, 0];
	for (let a = 0; a < 3; a++) {
		const x = d[at + a * 3];
		const y = d[at + a * 3 + 1];
		const z = d[at + a * 3 + 2];
		O[a] = w[0] * x + w[1] * y + w[2] * z;
		V[a] = -(up[0] * x + up[1] * y + up[2] * z);
	}
	const facing = (x: number, y: number, z: number) => {
		const l = Math.sqrt(x * x + y * y + z * z) || 1;
		for (let q = 0; q < 3; q++)
			faced[q] = (d[at + q] * x + d[at + 3 + q] * y + d[at + 6 + q] * z) / l;
	};
	if (form === 3) {
		const b = O[0] * V[0] + O[1] * V[1] + O[2] * V[2];
		const r = d[at + 12] / 2;
		const h = b * b - (O[0] ** 2 + O[1] ** 2 + O[2] ** 2 - r * r);
		if (h < 0) return Number.POSITIVE_INFINITY;
		const t = -b - Math.sqrt(h);
		if (t < 0) return -b + Math.sqrt(h) < 0 ? Number.POSITIVE_INFINITY : -1;
		facing(O[0] + V[0] * t, O[1] + V[1] * t, O[2] + V[2] * t);
		return t;
	}
	for (let a = 0; a < (form === 2 ? 1 : 3); a++) {
		const h = d[at + 12 + a] / 2;
		if (Math.abs(V[a]) < 1e-9) {
			if (Math.abs(O[a]) > h) return Number.POSITIVE_INFINITY;
			continue;
		}
		const s = V[a] > 0 ? -1 : 1;
		const t0 = (s * h - O[a]) / V[a];
		const t1 = (-s * h - O[a]) / V[a];
		if (t0 > enter) {
			enter = t0;
			axis = a;
			way = s;
		}
		leave = Math.min(leave, t1);
	}
	let slope = false;
	if (form === 1) {
		// Solid where its height, as a share, is no more than how far along it is.
		const [h, l] = [d[at + 13], d[at + 14]];
		const e = O[1] / h - O[2] / l;
		const g = V[1] / h - V[2] / l;
		if (Math.abs(g) < 1e-9) {
			if (e > 0) return Number.POSITIVE_INFINITY;
		} else if (g < 0) {
			if (-e / g > enter) {
				enter = -e / g;
				slope = true;
			}
		} else leave = Math.min(leave, -e / g);
	} else if (form === 2) {
		const k2 = V[1] ** 2 + V[2] ** 2;
		const m = O[1] * V[1] + O[2] * V[2];
		const c = O[1] ** 2 + O[2] ** 2 - (d[at + 13] / 2) ** 2;
		if (k2 < 1e-12) {
			if (c > 0) return Number.POSITIVE_INFINITY;
		} else {
			const h = m * m - k2 * c;
			if (h < 0) return Number.POSITIVE_INFINITY;
			const t0 = (-m - Math.sqrt(h)) / k2;
			leave = Math.min(leave, (-m + Math.sqrt(h)) / k2);
			if (t0 > enter) {
				enter = t0;
				if (enter > leave || leave < 0) return Number.POSITIVE_INFINITY;
				if (enter < 0) return -1;
				facing(0, O[1] + V[1] * t0, O[2] + V[2] * t0);
				return t0;
			}
		}
	}
	if (enter > leave || leave < 0) return Number.POSITIVE_INFINITY;
	if (enter < 0) return -1;
	if (slope) facing(0, 1 / d[at + 13], -1 / d[at + 14]);
	else facing(axis === 0 ? way : 0, axis === 1 ? way : 0, axis === 2 ? way : 0);
	return enter;
}
