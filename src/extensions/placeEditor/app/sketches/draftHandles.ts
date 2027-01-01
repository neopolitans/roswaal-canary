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
	knob,
	LENGTHS,
	outOf,
	type Pose,
	ROUND,
	RULER,
	squareSides,
	stepOf,
	whole,
} from "../../../../core/sketches/drafting.js";
import type { Dragged, Grip } from "../shapes/grips.js";
import { partPlaces, type Target } from "../shapes/picking.js";
import { add, cross, dot, length, scaled, sub, unit, type V3 } from "../shapes/strokes.js";
import type { DraftSheet } from "./draft.js";

export type DraftMode = "move" | "turn" | "size";
export const DRAFT_MODES: readonly DraftMode[] = ["move", "turn", "size"];

/** Where they stand, in the tool's own measure: beside its edges, so that no arrow lies where a line is drawn. */
function standsAt(kind: DraftKind, pose: Pose): At {
	switch (kind) {
		case "arm":
			return knob(kind, pose)?.at ?? [0, 0];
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
/** What of it stays where it is as all of it is made larger: a protractor lies with its centre on something, and is sized round that (May, 1 Jan 2027). Else its handles. */
const sizedRound = (kind: DraftKind, pose: Pose): At =>
	outOf(pose, kind === "protractor" ? [0, 0] : standsAt(kind, pose));
/** What a pull along its own ways makes longer; where it is nothing of its own, all of it is larger. */
const LONGER: Readonly<Record<DraftKind, readonly ("long" | "high" | "r" | null)[]>> = {
	arm: ["long", "high"],
	ruler: ["long"],
	square: [null, null],
	protractor: [null, null],
	compass: ["r"],
};

/** The middle of all that is seen of it, on its sheet. */
export function middleOf(kind: DraftKind, pose: Pose): At {
	const [w, h] = squareSides(pose);
	if (kind === "ruler") return outOf(pose, [pose.long / 2, RULER.wide / 2]);
	return outOf(pose, kind === "square" ? [w / 3, h / 3] : [0, 0]);
}

export const placeOn = ({ o, x, y, size }: DraftSheet, [u, v]: At): V3 =>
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
		at: placeOn(sheet, outOf(pose, standsAt(kind, pose))),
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

/** Its corner turned about its handles by `a`, and `by` times as far from them. */
function about(
	kind: DraftKind,
	pose: Pose,
	a: number,
	by: number,
	middle: At = outOf(pose, standsAt(kind, pose)),
): { x: number; y: number } {
	const [u, v] = [(pose.x - middle[0]) * by, (pose.y - middle[1]) * by];
	const [c, s] = [Math.cos(a), Math.sin(a)];
	return { x: middle[0] + u * c - v * s, y: middle[1] + u * s + v * c };
}
/**
 * How it lies once its own ways are `ways`, about its handles. By the ring
 * that lies in its sheet it is its own degrees that change; else the sheet
 * leans, and it lies there as it did.
 */
export function draftTurned(
	kind: DraftKind,
	{ pose, sheet }: { pose: Pose; sheet: DraftSheet },
	{ target, grip }: { target: Target; grip: Grip },
	ways: readonly V3[],
	/** What of it stays where it is, on its sheet; as a rule its handles. */
	stays?: At,
): { pose: Pose; sheet: DraftSheet } {
	const { x, y, n } = sheet;
	const at = stays ? placeOn(sheet, stays) : target.at;
	if (grip.kind === "ring" && grip.axis === 2) {
		const a = Math.atan2(dot(ways[0], y), dot(ways[0], x));
		return { pose: { ...pose, ...about(kind, pose, a - pose.a, 1, stays), a: whole(a) }, sheet };
	}
	const turned = (d: V3): V3 =>
		target.own.reduce<V3>((sum, axis, i) => add(sum, ways[i], dot(d, axis)), [0, 0, 0]);
	const o = add(at, turned(sub(sheet.o, at)));
	// Square to each other to the last digit: a turn is made from the last one, and what is off in it would be twice as much in the next.
	const out = unit(turned(n));
	const right = turned(x);
	const along = unit(add(right, out, -dot(right, out)));
	const up = unit(cross(out, along));
	return {
		pose,
		sheet: { ...sheet, x: along, y: dot(up, turned(y)) < 0 ? scaled(up, -1) : up, n: out, o },
	};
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
		const gone = draftTurned(kind, was, { target, grip }, ways);
		const isOwn = grip.kind === "ring" && grip.axis === 2;
		return { ...gone, said: isOwn ? holdSaid("turn", gone.pose, size) : to.said };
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
	const next = { ...pose, ...about(kind, pose, 0, big / pose.big, sizedRound(kind, pose)), big };
	return { pose: next, sheet, said: holdSaid("big", next, size) };
}
