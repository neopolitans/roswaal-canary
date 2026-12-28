/**
 * Papers: where a new one stands, which of them is under the hand, and where
 * the camera stands to look square at one. A paper's right is always level,
 * so the camera never has to be tilted for it.
 */

import type { Vec } from "../../../../core/flow/recipe.js";
import {
	newLayer,
	outOf,
	type Paper,
	pageId,
	type Sketch,
	type SketchPage,
} from "../../../../core/sketches/sketch.js";
import { offOf } from "../../../../core/sketches/stood.js";
import {
	add,
	between,
	cross,
	dot,
	onPlane,
	scaled,
	sub,
	unit,
	type V3,
} from "../shapes/strokes.js";
import type { DeepSpot } from "../viewport/deepShot.js";
import type { ViewShot } from "../viewport/marquee.js";

/** Where a new paper stands. */
export type PaperWay = "facing" | "front" | "side" | "top";
export const PAPER_WAYS: readonly (readonly [PaperWay, string])[] = [
	["facing", "Facing you"],
	["front", "Front"],
	["side", "Side"],
	["top", "Top"],
];

/** How much of the view one that faces you takes up. */
export const FACING = 0.8;
/** The size of one that stands by itself, studs, and how solid it is. */
const OWN: readonly [number, number] = [18, 13];
const SOLID = 0.86;
/** One on a wall is seen through a little, to draw from what is there. */
const ON_WALL = 0.5;
/** How far off the wall it is, studs. */
const CLEAR = 0.06;

const rounded = (v: V3): Vec => v.map((x) => Math.round(x * 1000) / 1000) as Vec;

/** A page with a paper on it, called `name` or that and a number. */
export function paperPage(sketch: Sketch, name: string, paper: Paper): SketchPage {
	const taken = new Set(sketch.pages.map((page) => page.name));
	let own = name;
	for (let i = 2; taken.has(own); i++) own = `${name} ${i}`;
	return { id: pageId(), name: own, hidden: false, paper, layers: [newLayer()] };
}

/** One `far` studs into the view: facing you as large as fits, or square to the world through there. */
export function paperAt(way: PaperWay, shot: ViewShot, far: number): Paper {
	const { eye, forward, right, up, tan, width, height } = shot;
	const middle = add(eye, forward, far);
	if (way === "facing") {
		const high = 2 * far * tan * FACING;
		return {
			at: rounded(middle),
			right: [...right] as Vec,
			up: [...up] as Vec,
			size: [(high * width) / height, high],
			solid: SOLID,
		};
	}
	const [x, y, z] = middle;
	const at = rounded([x, way === "top" ? y : Math.max(y, OWN[1] / 2), z]);
	const ways: Record<typeof way, [Vec, Vec]> = {
		front: [
			[1, 0, 0],
			[0, 1, 0],
		],
		side: [
			[0, 0, -1],
			[0, 1, 0],
		],
		top: [
			[1, 0, 0],
			[0, 0, -1],
		],
	};
	const [across, over] = ways[way];
	return { at, right: across, up: over, size: OWN, solid: SOLID };
}

/** One on the face at `spot`, `far` studs from the camera, which looks along `forward`. */
export function paperOn({ p, n }: DeepSpot, far: number, forward: V3): Paper {
	let up: Vec;
	if (Math.abs(n[1]) > 0.95) {
		// A floor: up is away from whoever looks, along the nearer of the world's ways.
		const [x, , z] = forward;
		const level: Vec =
			Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0, 0] : [0, 0, Math.sign(z) || -1];
		up = level;
	} else up = [0, 1, 0];
	const right = unit(cross(up, n));
	const wide = between(offOf(far) * 0.5, 3, 30);
	return {
		at: rounded(add(p, n, CLEAR)),
		right,
		up: unit(cross(n, right)),
		size: [wide, wide * 0.72],
		solid: ON_WALL,
	};
}

/** Where a ray meets a paper: on it, in its own studs, how far along the ray, and whether that is within its edge. */
export function meets(
	paper: Paper,
	eye: V3,
	dir: V3,
): { x: number; y: number; t: number; within: boolean } | null {
	const n = outOf(paper);
	const p = onPlane(eye, dir, paper.at, n);
	// Seen on its edge there is nothing to draw on.
	if (!p || Math.abs(dot(unit(dir), n)) < 0.02) return null;
	const d = sub(p, paper.at);
	const [x, y] = [dot(d, paper.right), dot(d, paper.up)];
	const within = Math.abs(x) <= paper.size[0] / 2 && Math.abs(y) <= paper.size[1] / 2;
	return { x, y, t: dot(sub(p, eye), dir) / dot(dir, dir), within };
}

/** The paper a hand comes down on: the one drawn on where it is under it, else the nearest. */
export function paperUnder(sketch: Sketch, own: number, eye: V3, dir: V3): SketchPage | null {
	let best: { page: SketchPage; t: number } | null = null;
	for (const page of sketch.pages) {
		if (!page.paper || page.hidden) continue;
		const at = meets(page.paper, eye, dir);
		if (!at?.within) continue;
		if (page.id === own) return page;
		if (!best || at.t < best.t) best = { page, t: at.t };
	}
	return best?.page ?? null;
}

/** Where the camera looks at a paper from, square to it and all of it in `room` of the view, 0 to 1 each way. */
export function squareTo(
	paper: Paper,
	{ tan, wide: open = tan, width, height }: ViewShot,
	room: readonly [number, number],
): { target: Vec; yaw: number; pitch: number; dist: number } {
	const { at, right, size } = paper;
	const n = outOf(paper);
	const high = size[1] / room[1];
	const wide = ((size[0] / room[0]) * height) / width;
	return {
		target: [...at],
		yaw: Math.atan2(-right[2], right[0]),
		pitch: Math.asin(between(n[1], -1, 1)),
		dist: Math.max(high, wide) / 2 / open,
	};
}

/** The four corners, for the overlay to draw one that is only looked at. */
export const cornersOf = ({ at, right, up, size }: Paper): Vec[] =>
	(
		[
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		] as const
	).map(([x, y]) => add(add(at, scaled(right, (x * size[0]) / 2)), up, (y * size[1]) / 2));
