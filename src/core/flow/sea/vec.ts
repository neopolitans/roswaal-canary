/** Points and ways as three numbers, for what is worked out a few hundred times and not for every piece. */

import { clamp, RAD } from "../along.js";
import type { Vec } from "../recipe.js";

export type V = Vec;
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => add(a, b, -1);
export const mix = (a: V, b: V, k: number): V => [
	a[0] + (b[0] - a[0]) * k,
	a[1] + (b[1] - a[1]) * k,
	a[2] + (b[2] - a[2]) * k,
];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const size = (a: V): number => Math.sqrt(dot(a, a));
export const unit = (a: V): V => {
	const l = size(a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
/** Degrees between two ways. */
export const between = (a: V, b: V): number => Math.acos(clamp(dot(unit(a), unit(b)), -1, 1)) / RAD;
/** `a` turned towards `b`, square to it, by `by` degrees. */
export const turned = (a: V, b: V, by: number): V =>
	add(
		[a[0] * Math.cos(by * RAD), a[1] * Math.cos(by * RAD), a[2] * Math.cos(by * RAD)],
		b,
		Math.sin(by * RAD),
	);
/** 0 to 1, level at both. */
export const soft = (t: number): number => {
	const x = clamp(t, 0, 1);
	return x * x * (3 - 2 * x);
};
