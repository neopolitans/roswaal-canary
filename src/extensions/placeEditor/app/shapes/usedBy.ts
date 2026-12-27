/**
 * The sketched lines that each shape was made along, by their points: they are
 * used while it is there. It goes from a shape to what that is changed into.
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";

export type Points = ReadonlySet<Float64Array>;
const uses = new WeakMap<FlowShape, Points>();

export const usesOf = (f: FlowShape): Points | undefined => uses.get(f);
export const setUses = (f: FlowShape, points: Points): void => void uses.set(f, points);
/** `next` is what `was` was changed into. */
export function carryUses(was: FlowShape | undefined, next: FlowShape): void {
	const points = was && uses.get(was);
	if (points) uses.set(next, points);
}
/** All that `shapes` were made along. */
export const usesOfAll = (shapes: readonly FlowShape[]): Set<Float64Array> =>
	new Set(shapes.flatMap((f) => [...(uses.get(f) ?? [])]));
