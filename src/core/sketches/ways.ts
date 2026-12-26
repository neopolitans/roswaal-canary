/** Places and ways in the world, for the lines of a sketch. */

import type { Vec } from "../flow/recipe.js";

export type V3 = readonly number[];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: V3, b: V3): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): Vec => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
export const scaled = (a: V3, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a: V3, b: V3): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const long = (a: V3): number => Math.sqrt(dot(a, a));
export const unit = (a: V3): Vec => scaled(a, 1 / (long(a) || 1));
export const apart = (a: V3, b: V3): number => long(sub(a, b));
export const between = (v: number, least: number, most: number): number =>
	Math.min(most, Math.max(least, v));
/** `v` turned by `angle` about `n`, 1 long. */
export function turned(v: V3, n: V3, angle: number): Vec {
	const c = Math.cos(angle);
	return add(add(scaled(v, c), cross(n, v), Math.sin(angle)), n, dot(n, v) * (1 - c));
}
