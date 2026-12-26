/** Places in a plane, for what is drawn on one: the few sums `tidy` is made of. */

export type Spot = [number, number];

export const TURN = 2 * Math.PI;
export const RAD = Math.PI / 180;

export const plus = (a: Spot, b: Spot): Spot => [a[0] + b[0], a[1] + b[1]];
export const minus = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1]];
export const times = (a: Spot, k: number): Spot => [a[0] * k, a[1] * k];
export const along = (a: Spot, b: Spot): number => a[0] * b[0] + a[1] * b[1];
export const across = (a: Spot, b: Spot): number => a[0] * b[1] - a[1] * b[0];
export const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mix = (a: Spot, b: Spot, t: number): Spot => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
];
export const within = (x: number, least: number, most: number): number =>
	Math.min(most, Math.max(least, x));
export const last = <T>(all: readonly T[]): T => all[all.length - 1];
/** The place at the angle `a`, `r` from `c`. */
export const round = (c: Spot, r: number, a: number): Spot => [
	c[0] + Math.cos(a) * r,
	c[1] + Math.sin(a) * r,
];
/** `p` turned by `a` about `c`, and `k` times as far from it. */
export function spun(p: Spot, c: Spot, a: number, k = 1): Spot {
	const d = minus(p, c);
	const cos = Math.cos(a) * k;
	const sin = Math.sin(a) * k;
	return [c[0] + d[0] * cos - d[1] * sin, c[1] + d[0] * sin + d[1] * cos];
}
/** The way from `a` to `b`, an angle. */
export const way = (a: Spot, b: Spot): number => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** From one angle to another, the short way round. */
export function turned(a: number, b: number): number {
	let d = (b - a) % TURN;
	if (d > Math.PI) d -= TURN;
	if (d < -Math.PI) d += TURN;
	return d;
}
/** How wide the corner at `b` is, in degrees: 180 for none. */
export const corner = (a: Spot, b: Spot, c: Spot): number =>
	Math.abs(turned(way(b, a), way(b, c))) / RAD;
export const middle = (all: readonly Spot[]): Spot =>
	times(
		all.reduce((a, b) => plus(a, b)),
		1 / all.length,
	);
/** How long each side of a closed run of corners is. */
export const sides = (p: readonly Spot[]): number[] =>
	p.map((a, i) => far(a, p[(i + 1) % p.length]));

/** How far along a run of places each of them is. */
export function lengths(p: readonly Spot[]): number[] {
	const out = [0];
	for (let i = 1; i < p.length; i++) out.push(out[i - 1] + far(p[i], p[i - 1]));
	return out;
}
/** `n` even steps along `p`, `n + 1` places. Round a `loop` the last, its start again, is left out. */
export function even(p: readonly Spot[], n: number, loop = false): Spot[] {
	const run = loop ? [...p, p[0]] : p;
	const at = lengths(run);
	const long = last(at);
	const out: Spot[] = [];
	let j = 1;
	for (let i = 0; i < (loop ? n : n + 1); i++) {
		const d = (long * i) / n;
		while (j < run.length - 1 && at[j] < d) j++;
		const t = (d - at[j - 1]) / (at[j] - at[j - 1] || 1);
		out.push(mix(run[j - 1], run[j] ?? run[j - 1], within(t, 0, 1)));
	}
	return out;
}
/** How far `p` is from the nearest of a run of straight pieces. */
export function offRun(p: Spot, run: readonly Spot[]): number {
	let least = 1e18;
	for (let i = 1; i < run.length; i++) {
		const a = run[i - 1];
		const d = minus(run[i], a);
		const t = within(along(minus(p, a), d) / (along(d, d) || 1), 0, 1);
		const x = p[0] - a[0] - d[0] * t;
		const y = p[1] - a[1] - d[1] * t;
		least = Math.min(least, x * x + y * y);
	}
	return Math.sqrt(least);
}
