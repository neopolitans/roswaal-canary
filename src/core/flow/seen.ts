/**
 * The camera a sculpture was made from: where its eye was and what it looked
 * at, in the shape's own space, so that both go along however it is moved,
 * turned, sized or copied. It is in its recipe, for a sculpture has nothing
 * else that stays with it: a Model's name and its row are anyone's to change.
 * Nothing is made from it, and a recipe without one is whole.
 */

import type { DrawnFrom } from "../sketches/sketch.js";
import type { FlowShape, Seen, Vec } from "./recipe.js";
import { into, outOf, shapeAxes } from "./transform.js";

/** What most views see from top to bottom, in degrees: said only where it was another. */
const USUAL = 70;
const RAD = Math.PI / 180;

/** The way from what a camera turned so looks at to it. */
export function backOf({ yaw, pitch }: Pick<DrawnFrom, "yaw" | "pitch">): Vec {
	const [y, p] = [yaw * RAD, pitch * RAD];
	return [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)];
}

/** `f`, made from `view`; as it is, where it has one already. */
export function seenBy<F extends FlowShape>(f: F, view: DrawnFrom | null | undefined): F {
	if (!view || f.seen) return f;
	const back = backOf(view);
	const at = view.eye.map((v, i) => v - back[i] * view.dist) as Vec;
	const fov = Math.round(view.fov * 10) / 10;
	const seen = [...into(f, view.eye), ...into(f, at), ...(fov === USUAL ? [] : [fov])] as Seen;
	return { ...f, seen };
}

/** The camera `f` was made from, as it stands to it now; null for one made before that was kept. */
export function viewOf(f: FlowShape): DrawnFrom | null {
	if (!f.seen) return null;
	const [x, y, z, a, b, c, fov = USUAL] = f.seen;
	const [eye, at] = [outOf(f, [x, y, z]), outOf(f, [a, b, c])];
	const off = eye.map((v, i) => v - at[i]);
	const dist = Math.hypot(...off);
	if (!(dist > 0)) return null;
	return {
		eye,
		yaw: Math.atan2(off[0], off[2]) / RAD,
		pitch: Math.asin(Math.min(1, Math.max(-1, off[1] / dist))) / RAD,
		dist,
		fov,
	};
}

/** The way a shape's front faces, along the ground: where its pieces do, or a stack of rings has its first point. Null for one that lies flat, or has none. */
export function frontOf(f: FlowShape): number | null {
	const axes = shapeAxes(f);
	let own: readonly number[] | null = null;
	if (f.type === "path") {
		const all = f.pts.map(({ n }) => n ?? f.face);
		own = [0, 1, 2].map((i) => all.reduce((sum, n) => sum + n[i], 0) / all.length);
	} else if (f.type === "rings" || f.type === "blocks") own = [0, 0, 1];
	if (!own) return null;
	const [x, y, z] = [0, 1, 2].map((i) =>
		axes.reduce((sum, axis, k) => sum + axis[i] * (own as readonly number[])[k], 0),
	);
	const flat = Math.hypot(x, z);
	return flat > 0.35 * Math.hypot(x, y, z) && flat > 1e-3 ? Math.atan2(x, z) / RAD : null;
}
