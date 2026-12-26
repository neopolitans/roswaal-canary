/**
 * Copies of a part or a Model along a line, in place of the pieces lines are
 * made of: roof tiles, lanterns on a string, planks of a fence, leaves.
 *
 * A tip is its own space: the middle of its box, its axes, and what it looks
 * like as plain pieces. This says which way it is held and how large, once
 * `paths.ts` has said where on the line it is.
 */

import { RAD } from "./along.js";
import { BALL, BLOCK, CYLINDER, type PieceWriter } from "./pieces.js";
import type { Grip, Tip, Tips, TipUp, Vec } from "./recipe.js";

type V = readonly number[];
const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Which of a tip's own axes goes out of the surface, and which then goes on along the line: as Roblox has them, its front is at -Z. */
const HELD: Readonly<Record<TipUp, readonly [up: Vec, front: Vec]>> = {
	y: [
		[0, 1, 0],
		[0, 0, -1],
	],
	"-y": [
		[0, -1, 0],
		[0, 0, -1],
	],
	x: [
		[1, 0, 0],
		[0, 1, 0],
	],
	"-x": [
		[-1, 0, 0],
		[0, 1, 0],
	],
	z: [
		[0, 0, 1],
		[0, 1, 0],
	],
	"-z": [
		[0, 0, -1],
		[0, 1, 0],
	],
};

/** A tip as it is held, turned `turn` degrees more than its style has it. */
export interface HeldTip {
	/** Each of its own axes, as so much across the line, out of the surface and along the line. */
	axes: [Vec, Vec, Vec];
	/** Its box, across, out and along. */
	box: Vec;
}
export function holdTip({ size }: Tip, { up = "y", turn = 0 }: Tips, more = 0): HeldTip {
	const [out, front] = HELD[up];
	const right = cross(front, out);
	const c = Math.cos((turn + more) * RAD);
	const s = Math.sin((turn + more) * RAD);
	const axes = [0, 1, 2].map((i): Vec => {
		const [across, along] = [right[i], front[i]];
		return [across * c + along * s, out[i], along * c - across * s];
	}) as [Vec, Vec, Vec];
	const box = [0, 1, 2].map((q) =>
		axes.reduce((sum, axis, i) => sum + Math.abs(axis[q]) * size[i], 0),
	) as Vec;
	return { axes, box };
}

/** The width a line of `tips` has where they are the size they were made: what `w0`, `w1` and `w2` are to start with. */
export const tipWidth = (tips: Tips): number => holdTip(tips.list[0], tips).box[0];

/** One copy: which tip it is of, where the middle of that is and the ways of its axes, and how many times as large along each. */
export interface TipCopy {
	tip: number;
	o: Vec;
	r: [Vec, Vec, Vec];
	scale: Vec;
	/** Times how light its colours are. */
	shade: number;
	/** Where along the line it is, 0 to 1. */
	at: number;
	/** From its foot to what the line lies on, for the parts of it that reach down there. */
	down?: Vec;
	/** Where its cord is tied to it, and what that goes up to: nothing, for one on a string with others. `arm`: the end of what holds it out from a wall. */
	hangs?: { head: Vec; top?: Grip; arm?: Vec };
	/** There is no room for it: nothing is made. */
	gone?: true;
}

/** The copy of a tip held so, with its foot, its middle or its head at `p`, `by` times as large and `long` times as long again along the line. */
export function copyOf(
	{ axes, box }: HeldTip,
	at: Tips["at"],
	p: V,
	[across, out, along]: readonly [V, V, V],
	by: number,
	long: number,
): Pick<TipCopy, "o" | "r" | "scale"> {
	const up = at === "middle" ? 0 : ((at === "head" ? -1 : 1) * box[1] * by) / 2;
	return {
		o: [0, 1, 2].map((q) => p[q] + out[q] * up) as Vec,
		r: axes.map(
			(axis) =>
				[0, 1, 2].map((q) => across[q] * axis[0] + out[q] * axis[1] + along[q] * axis[2]) as Vec,
		) as [Vec, Vec, Vec],
		scale: axes.map((axis) => by * (1 + (long - 1) * Math.abs(axis[2]))) as Vec,
	};
}

const row = new Float64Array(15);
const ink = new Float64Array(3);
/** Makes the piece in `row` as much longer as `down` is, that way: a block along the axis nearest to it, a cylinder only along its own. */
function reach(down: Vec, g: number): void {
	if (g !== BLOCK && g !== CYLINDER) return;
	let best = 0;
	let most = 0;
	for (let i = 0; i < (g === CYLINDER ? 1 : 3); i++) {
		const by = Math.abs(dot(down, [row[3 + i * 3], row[4 + i * 3], row[5 + i * 3]]));
		if (by > most) [best, most] = [i, by];
	}
	row[12 + best] += most;
	const way = dot(down, [row[3 + best * 3], row[4 + best * 3], row[5 + best * 3]]) < 0 ? -1 : 1;
	for (let q = 0; q < 3; q++) row[q] += (row[3 + best * 3 + q] * way * most) / 2;
}
/** Writes what the copy looks like: a plain piece for each part of its tip. */
export function writeCopy(
	{ parts }: Tip,
	{ o, r, scale, shade, down }: TipCopy,
	out: PieceWriter,
): void {
	for (const { g = 0, p, r: own, s, c, down: deep } of parts) {
		for (let q = 0; q < 3; q++)
			row[q] =
				o[q] + r[0][q] * p[0] * scale[0] + r[1][q] * p[1] * scale[1] + r[2][q] * p[2] * scale[2];
		for (let i = 0; i < 3; i++) {
			const axis = own?.[i];
			for (let q = 0; q < 3; q++)
				row[3 + i * 3 + q] = axis
					? r[0][q] * axis[0] + r[1][q] * axis[1] + r[2][q] * axis[2]
					: r[i][q];
			// As much larger as that way of it is: a part that is turned in its tip is not slanted, only sized.
			const by = axis
				? Math.sqrt(axis.reduce((sum, v, q) => sum + (v * scale[q]) ** 2, 0) / dot(axis, axis))
				: scale[i];
			row[12 + i] = Math.max(0.05, s[i] * by);
		}
		// A ball is as wide every way, and a cylinder as thick as it is wide.
		if (g === BALL) row[12] = Math.min(row[12], row[13], row[14]);
		if (g >= 2) row[13] = Math.min(row[13], row[14]);
		if (g >= 2) row[14] = row[13];
		if (g === BALL) row[13] = row[14] = row[12];
		if (deep && down) reach(down, g);
		for (let q = 0; q < 3; q++)
			ink[q] = Math.min(1, (Number.parseInt(c.slice(1 + q * 2, 3 + q * 2), 16) / 255) * shade);
		out.add(row, 0, ink, g);
	}
}
