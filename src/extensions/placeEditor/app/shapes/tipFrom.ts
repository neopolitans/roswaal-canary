/**
 * A part, or a Model with all that is in it, as what a brush lays along a
 * line: its parts as plain pieces, in the space of its pivot's axes, from the
 * middle of its box. What is none of the plain forms, as a MeshPart, is its
 * box.
 */

import { NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import type { FlowPiece } from "../../../../core/flow/pieces.js";
import {
	FLOW_COUNTS,
	type PathStyle,
	readStyle,
	type Tip,
	type TipPart,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { tipWidth } from "../../../../core/flow/tips.js";
import { dot, type V3 } from "./strokes.js";

/** One part as it stands in the world, its colour "#rrggbb"; `box` where it is something else than its form. */
export interface TipPiece extends Pick<FlowPiece, "p" | "x" | "y" | "z" | "s" | "g"> {
	c: string;
	box?: true;
	/** The part's own row. */
	row: number;
}
export interface TipThing {
	name: string;
	pieces: readonly TipPiece[];
	axes: readonly V3[];
}

/** It with each part where the place says it is, and of its own size: one with a mesh in it is seen at another. */
export const asPlaced = (
	thing: TipThing,
	frames: readonly { position: number[]; rotation: number[]; size: number[] }[],
): TipThing => ({
	...thing,
	pieces: thing.pieces.map((one, i) => {
		const { position, rotation: r, size } = frames[i];
		const axis = (k: number): Vec => [r[k], r[3 + k], r[6 + k]];
		return { ...one, p: position as Vec, x: axis(0), y: axis(1), z: axis(2), s: size as Vec };
	}),
});

/** What a recipe calls the parts in `model`: the same for the same ones. */
export function nameOfReal(model: string): string {
	let [a, b] = [0x811c9dc5, 0x1b873593];
	for (let i = 0; i < model.length; i++) {
		a = Math.imul(a ^ model.charCodeAt(i), 0x01000193);
		b = Math.imul(b ^ model.charCodeAt(i), 0x85ebca6b) + a;
	}
	return `parts-${[a, b].map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("")}`;
}
/** The most letters of a model a brush keeps: past it, it lays plain parts. */
export const REAL_MOST = 1_500_000;

/** It as a tip, or why it cannot be one. */
export function tipFrom({ name, pieces, axes }: TipThing): Tip | string {
	const most = FLOW_COUNTS.tipParts[1];
	if (pieces.length === 0) return `${name} has no parts that are seen`;
	if (pieces.length > most) return `${name} has ${pieces.length} parts. ${most} is the most`;
	const own = (v: V3): Vec => axes.map((axis) => dot(axis, v)) as Vec;
	const low = [1e9, 1e9, 1e9];
	const high = [-1e9, -1e9, -1e9];
	const placed = pieces.map((one) => {
		const p = own(one.p);
		const r = [one.x, one.y, one.z].map(own) as [Vec, Vec, Vec];
		for (let q = 0; q < 3; q++) {
			const half = r.reduce((sum, axis, i) => sum + Math.abs(axis[q]) * one.s[i], 0) / 2;
			low[q] = Math.min(low[q], p[q] - half);
			high[q] = Math.max(high[q], p[q] + half);
		}
		return { one, p, r };
	});
	const middle = low.map((v, q) => (v + high[q]) / 2);
	return {
		name,
		size: low.map((v, q) => high[q] - v) as Vec,
		parts: placed.map(
			({ one, p, r }): TipPart => ({
				...(one.g ? { g: one.g } : {}),
				p: p.map((v, q) => v - middle[q]) as Vec,
				r,
				s: one.s,
				c: one.c,
				...(one.box ? { box: true as const } : {}),
			}),
		),
	};
}

/** The style of a line that lays those along itself, whole and one after another; or why there is none. */
export function styleOfTips(things: readonly TipThing[], real?: string): PathStyle | string {
	const list: Tip[] = [];
	for (const thing of things) {
		const tip = tipFrom(thing);
		if (typeof tip === "string") return tip;
		list.push(tip);
	}
	const most = FLOW_COUNTS.tips[1];
	if (list.length > most) return `${most} is the most a brush can lay in turn`;
	const wide = tipWidth({ list });
	const { style, problem } = readStyle({
		...NEW_BRUSH.s,
		w0: wide,
		w1: wide,
		w2: wide,
		tip: 0,
		twist: 0,
		lie: "on",
		tips: { list, ...(real ? { real } : {}) },
	});
	return style ?? problem;
}
