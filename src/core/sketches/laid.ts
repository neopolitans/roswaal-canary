/**
 * How a drafting tool lies in the place: one rule each, that says the same
 * from the same view whatever is drawn or built there. It was guessed by what
 * was in the middle of the view, and nobody could tell beforehand
 * (May, 30 Dec 2026: "I'd like it to be deterministic").
 */

import { cross, dot, long, scaled, unit, type V3 } from "./ways.js";

/**
 * Right before the camera, whatever is behind; square to the eye where what one
 * looks at is; flat as a table; upright as a wall; or against what is there.
 */
export type Lies = "overlay" | "facing" | "level" | "upright" | "surface";
export const LIES: readonly Lies[] = ["overlay", "facing", "level", "upright", "surface"];

/** Level and upright ones are turned about the world's up by so much, so that two laid one after another are square to each other. */
const BY = (15 * Math.PI) / 180;
const UP: V3 = [0, 1, 0];

/** A way over the ground, turned to the nearest 15 degrees; `else_` where it has none. */
function heading(way: V3, else_: V3): V3 {
	const own = Math.hypot(way[0], way[2]) > 0.05 ? way : else_;
	const a = Math.round(Math.atan2(own[0], own[2]) / BY) * BY;
	return [Math.sin(a), 0, Math.cos(a)];
}

/** The way out of its sheet, and up on it. `back`: from what is looked at to the eye. `up`: the view's own. `face`: out of what is there; null for nothing. */
export function facesOf(lies: Lies, back: V3, up: V3, face: V3 | null): { n: V3; up: V3 } {
	const ahead = heading(scaled(back, -1), up);
	if (lies === "level") return { n: UP, up: ahead };
	if (lies === "upright") return { n: scaled(ahead, -1), up: UP };
	if (lies === "surface" && face && long(face) > 0.5) {
		const n = unit(face);
		// On the flat, up is ahead; on all else it is up the slope.
		return { n, up: Math.abs(n[1]) > 0.96 ? ahead : UP };
	}
	return { n: back, up };
}

/** The way out of three places that lie on something, to the side `back` is on; null where they are in a line. */
export function outOfThree(a: V3, b: V3, c: V3, back: V3): V3 | null {
	const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
	if (!(long(n) > 1e-9)) return null;
	const out = unit(n);
	return dot(out, back) < 0 ? scaled(out, -1) : out;
}

/** `v` turned about `axis`, 1 long, by `a`. */
export function turnedAbout(v: V3, axis: V3, a: number): V3 {
	const [c, s] = [Math.cos(a), Math.sin(a)];
	const side = cross(axis, v);
	const k = dot(axis, v) * (1 - c);
	return [
		v[0] * c + side[0] * s + axis[0] * k,
		v[1] * c + side[1] * s + axis[1] * k,
		v[2] * c + side[2] * s + axis[2] * k,
	];
}
