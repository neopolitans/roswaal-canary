/**
 * A drafting tool by the handles of everything else (`shapes/grips.ts`): moved
 * and turned any way in the place, and made larger. What is within its sheet
 * goes into how it lies there, so that its degrees stay true; all else turns
 * or moves the sheet. It had three round grips of its own, and nobody who knew
 * the rest of Roswaal knew those (May, 30 Dec 2026).
 */

import { PATH_STYLE, type PathShape, type Vec } from "../../../../core/flow/recipe.js";
import {
	type At,
	bigOf,
	type DraftKind,
	holdSaid,
	LENGTHS,
	outOf,
	type Pose,
	ROUND,
	RULER,
	stepOf,
	whole,
} from "../../../../core/sketches/drafting.js";
import type { Dragged, Grip } from "../shapes/grips.js";
import { partPlaces, type Target } from "../shapes/picking.js";
import { add, dot, length, scaled, sub, unit, type V3 } from "../shapes/strokes.js";
import type { DraftSheet } from "./draft.js";

export type DraftMode = "move" | "turn" | "size";
export const DRAFT_MODES: readonly DraftMode[] = ["move", "turn", "size"];

/** Where they stand, in the tool's own measure: beside its edges, so that no arrow lies where a line is drawn. */
function standsAt(kind: DraftKind): At {
	switch (kind) {
		case "arm":
			return [-1.75, -1.75];
		case "ruler":
			return [-1.5, RULER.wide / 2];
		case "square":
			return [-1.4, -1.4];
		case "protractor":
			return [-ROUND.r - 1.3, -1.3];
		default:
			return [0, 0];
	}
}
/** What a pull along its own ways makes longer; where it is nothing of its own, all of it is larger. */
const LONGER: Readonly<Record<DraftKind, readonly ("long" | "high" | "r" | null)[]>> = {
	arm: ["long", "high"],
	ruler: ["long"],
	square: [null, null],
	protractor: [null, null],
	compass: ["r"],
};

const placeOn = ({ o, x, y, size }: DraftSheet, [u, v]: At): V3 =>
	add(add(o, x, u * size), y, v * size);

export function draftTarget(kind: DraftKind, pose: Pose, sheet: DraftSheet): Target {
	const [c, s] = [Math.cos(pose.a), Math.sin(pose.a)];
	const axes: V3[] = [
		add(scaled(sheet.x, c), sheet.y, s),
		add(scaled(sheet.x, -s), sheet.y, c),
		sheet.n,
	];
	const all = [true, true, true];
	return {
		...{ level: "shape", picked: null, flat: false },
		at: placeOn(sheet, outOf(pose, standsAt(kind))),
		...{ axes, own: axes, moves: all, turns: all },
		sizes: [0, 1, 2].map((i) => i < LONGER[kind].length),
	};
}
/** A thing for the handles to move, which says where all else goes: its middle, and one along each way. */
export function draftProbe({ at, own }: Target): PathShape {
	const pts = [
		[0, 0, 0],
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	].map((p) => ({ p: p as Vec }));
	const [x, y, z] = own as readonly Vec[];
	const o: Vec = [at[0], at[1], at[2]];
	return { type: "path", pts, face: [0, 1, 0], s: PATH_STYLE, o, r: [x, y, z], piv: [0, 0, 0] };
}

/** How it lies once a handle has gone `to`, from how it lay when that was taken. `snap`: its marks and its lengths stay plain numbers. */
export function draftGone(
	kind: DraftKind,
	was: { pose: Pose; sheet: DraftSheet },
	{ target, grip, mode }: { target: Target; grip: Grip; mode: DraftMode },
	to: Dragged,
	snap: boolean,
): { pose: Pose; sheet: DraftSheet; said: string } | null {
	if (!to.shape) return null;
	const [o, ...ends] = partPlaces(to.shape);
	const ways = ends.map((p) => sub(p, o));
	const { pose, sheet } = was;
	const { x, y, n, size } = sheet;
	const middle = outOf(pose, standsAt(kind));
	/** Its corner turned about the handles by `a`, and `by` times as far from them. */
	const about = (a: number, by: number): { x: number; y: number } => {
		const [u, v] = [(pose.x - middle[0]) * by, (pose.y - middle[1]) * by];
		const [c, s] = [Math.cos(a), Math.sin(a)];
		return { x: middle[0] + u * c - v * s, y: middle[1] + u * s + v * c };
	};
	if (mode === "move") {
		const by = sub(o, target.at);
		const out = dot(by, n);
		return {
			pose: { ...pose, x: pose.x + dot(by, x) / size, y: pose.y + dot(by, y) / size },
			sheet: Math.abs(out) > 1e-9 ? { ...sheet, o: add(sheet.o, n, out) } : sheet,
			said: to.said,
		};
	}
	if (mode === "turn") {
		if (grip.kind === "ring" && grip.axis === 2) {
			const a = Math.atan2(dot(ways[0], y), dot(ways[0], x));
			const turned = { ...pose, ...about(a - pose.a, 1), a: whole(a) };
			return { pose: turned, sheet, said: holdSaid("turn", turned, size) };
		}
		const turned = (d: V3): V3 =>
			target.own.reduce<V3>((sum, axis, i) => add(sum, ways[i], dot(d, axis)), [0, 0, 0]);
		const o2 = add(target.at, turned(sub(sheet.o, target.at)));
		const next = { x: unit(turned(x)), y: unit(turned(y)), n: unit(turned(n)) };
		return { pose, sheet: { ...sheet, ...next, o: o2 }, said: to.said };
	}
	const axis = grip.kind === "arrow" ? grip.axis : -1;
	const longer = axis < 0 ? null : LONGER[kind][axis];
	const times = length(ways[Math.max(0, axis)]);
	if (longer) {
		const [least, most, by] =
			longer === "r" ? [0.5, 60, snap] : [LENGTHS.least, LENGTHS.most, true];
		const long = Math.max(least, Math.min(most, stepOf(pose[longer] * times, by)));
		const next = { ...pose, [longer]: long };
		return { pose: next, sheet, said: holdSaid(longer === "r" ? "open" : longer, next, size) };
	}
	const big = bigOf(pose.big * times, size, snap);
	const next = { ...pose, ...about(0, big / pose.big), big };
	return { pose: next, sheet, said: holdSaid("big", next, size) };
}
