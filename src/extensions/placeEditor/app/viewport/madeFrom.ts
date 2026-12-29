/**
 * Focus on what was made here: a note, a drawing or a sculpture is gone to
 * where it was made from, so that it is seen as whoever made it saw it. A
 * second time, from there, it is Focus as for all else: brought near from
 * where one is. Nothing here moves a camera (`controller.focus`).
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";
import { frontOf, viewOf } from "../../../../core/flow/seen.js";
import { type DrawnFrom, onPaper, outOf, type Sketch } from "../../../../core/sketches/sketch.js";
import { begunFrom, boxOf, type SketchThing } from "../../../../core/sketches/things.js";
import { type RowOf, thingsByLayer } from "../sketches/rows.js";
import type { SketchPose } from "../sketches/session.js";
import { type Box, boxesTogether, fitDistance } from "./fitBox.js";
import { clampPitch } from "./turns.js";

const RAD = Math.PI / 180;

/** What Focus goes to: it is told to a second view, which knows no more of it. */
export interface MadeFrom {
	/** All of it, square to the world. */
	box: Box;
	/** The camera it was made from: how much that saw is left out where it was not kept. */
	view?: Omit<DrawnFrom, "fov"> & { fov?: number };
	/** Else the way it is looked at to be seen whole, in degrees; left out, as one looks now. */
	way?: { yaw: number; pitch: number };
	/** It is looked at from higher up where the ground is in the way. */
	over?: true;
	/** It is of the place, picked there: a second Focus is the place's own. */
	rows?: true;
}

/** The picture as it is now: half of what it sees up and down, a stud in, and its width by its height. */
export interface Lens {
	tan: number;
	aspect: number;
	/** Without perspective. */
	flat?: boolean;
}

const middleOf = ({ low, high }: Box) =>
	low.map((v, a) => (v + high[a]) / 2) as [number, number, number];
const backOf = ({ yaw, pitch }: { yaw: number; pitch: number }) => [
	Math.cos(pitch) * Math.sin(yaw),
	Math.sin(pitch),
	Math.cos(pitch) * Math.cos(yaw),
];

/** What is brought near whole has the panels at the sides, too: so many times as far off as it just fits. */
const AIR = 1.4;
/** How far up an old sculpture is looked at from, in degrees. */
const ABOVE = 14;
/** The higher ways an old sculpture is tried from, where the ground hides it from the first. */
const HIGHER = [30, 50, 75];

/**
 * The camera for `made`: where it was made from, as large in the picture as it
 * was then, whatever the view takes in now; or the whole of it from its way.
 * `hides`: something stands between a place and an eye.
 */
export function madePose(
	{ box, view, way, over }: MadeFrom,
	now: { yaw: number; pitch: number },
	{ tan, aspect, flat }: Lens,
	hides: (at: readonly number[], eye: readonly number[]) => boolean = () => false,
): SketchPose {
	const at = middleOf(box);
	if (view) {
		const [yaw, pitch] = [view.yaw * RAD, clampPitch(view.pitch * RAD)];
		const back = backOf({ yaw, pitch });
		const deep = view.eye.reduce((sum, v, a) => sum + (v - at[a]) * back[a], 0);
		// Behind that camera, or all round it: as far in as it turned about.
		const depth = deep > 0.1 ? deep : Math.max(0.5, view.dist);
		const target = view.eye.map((v, a) => v - depth * back[a]) as [number, number, number];
		const then = view.fov === undefined ? tan : Math.tan((view.fov * RAD) / 2);
		// What was drawn without perspective was as large as how far off the view turned about says.
		const of = flat && Math.abs(Math.log2(view.dist / depth)) < 1 ? view.dist : depth;
		let dist = (of * then) / tan;
		// A picture higher than it is wide may have lost its ends since.
		if (aspect < 1) {
			const right = [Math.cos(yaw), -Math.sin(yaw)];
			const wide = [box.low, box.high].flatMap((p) =>
				[box.low, box.high].map((q) =>
					Math.abs((p[0] - target[0]) * right[0] + (q[2] - target[2]) * right[1]),
				),
			);
			dist = Math.max(dist, (Math.max(...wide) / tan / aspect) * 1.05);
		}
		return { target, yaw, pitch, dist };
	}
	const yaw = way ? way.yaw * RAD : now.yaw;
	const seen = (pitch: number): SketchPose => ({
		target: at,
		yaw,
		pitch,
		dist: Math.max(1, fitDistance(box, { yaw, pitch }, tan, aspect) * AIR),
	});
	const lowest = over ? ABOVE * RAD : -Infinity;
	const first = seen(way ? clampPitch(way.pitch * RAD) : Math.max(lowest, now.pitch));
	if (!over) return first;
	const top = [at[0], box.high[1] + 0.2, at[2]];
	const poses = [first, ...HIGHER.map((v) => seen(v * RAD))];
	return (
		poses.find((pose) => {
			const back = backOf(pose);
			return !hides(
				top,
				pose.target.map((v, a) => v + pose.dist * back[a]),
			);
		}) ?? poses[poses.length - 1]
	);
}

/** The whole of `box` near, from where one looks now. */
export const nearPose = (box: Box, now: { yaw: number; pitch: number }, lens: Lens): SketchPose =>
	madePose({ box }, now, lens);

/** Whether a camera is there already: no hand puts it back that exactly. */
export function isAt(now: SketchPose, to: SketchPose): boolean {
	const off = Math.hypot(...now.target.map((v, a) => v - to.target[a]));
	const turn = Math.abs(Math.sin((now.yaw - to.yaw) / 2)) * 2 * Math.cos(to.pitch);
	return (
		off < to.dist * 0.01 &&
		turn + Math.abs(now.pitch - to.pitch) < 0.01 &&
		Math.abs(now.dist / to.dist - 1) < 0.01
	);
}

// -- what of a sketch is picked ----------------------------------------------------------------

function boxOfThing({ lines, page: { paper } }: SketchThing): Box {
	const { low, high } = boxOf(lines);
	if (!paper) return { low, high };
	const corners = [low, high].flatMap(([x]) =>
		[low, high].map(([, y]) => onPaper(paper, x, y) as number[]),
	);
	return corners.map((p) => ({ low: p, high: p })).reduce(boxesTogether);
}

/** Whether a thing is seen from its front, or has none, by a camera with `back` the way to it: what is written is not read from behind. */
function isFacing({ lines, page: { paper } }: SketchThing, back: readonly number[]): boolean {
	const by = (n: readonly number[]) => n.reduce((sum, v, a) => sum + v * back[a], 0);
	if (paper) return by(outOf(paper)) > 0.1;
	const [{ lies, note, points }] = lines;
	if (!lies || !note) return true;
	const to = lies.eye.map((v, a) => v - points[a]);
	const side = to.reduce((sum, v, a) => sum + v * lies.out[a], 0) < 0 ? -1 : 1;
	return by(lies.out) * side > 0.1;
}

/** `row` of the sketch as Focus goes to it: one thing where it was begun from; all on a layer together, from where the last was. */
export function madeOfRow(sketch: Sketch, row: RowOf): MadeFrom | null {
	const layers =
		row.kind === "layer" ? [row.layer] : row.kind === "page" ? row.page.layers : ([] as const);
	const all =
		row.kind === "thing"
			? [row.thing]
			: layers
					.flatMap(({ id }) => thingsByLayer(sketch).get(id) ?? [])
					.sort((a, b) => b.last - a.last);
	if (all.length === 0) return null;
	// Presses by accident, and what is hidden, count only where there is nothing else.
	const fine = all.filter(({ kind, hidden }) => kind !== "dot" && !hidden);
	const things = fine.length > 0 ? fine : all;
	const box = things.map(boxOfThing).reduce(boxesTogether);
	const [{ lines, page }] = things;
	const paper = page.paper;
	if (things.length === 1 || paper) {
		const view = begunFrom(lines);
		if (view) return { box, view };
		if (!paper) return { box };
		// Square to it: how that was seen first was not kept.
		const n = outOf(paper);
		const yaw = Math.atan2(-paper.right[2], paper.right[0]) / RAD;
		return { box, way: { yaw, pitch: Math.asin(Math.max(-1, Math.min(1, n[1]))) / RAD } };
	}
	let best: MadeFrom["way"];
	let most = -1;
	for (const one of things) {
		const view = begunFrom(one.lines);
		if (!view) continue;
		const { yaw, pitch } = view;
		const back = backOf({ yaw: yaw * RAD, pitch: pitch * RAD });
		const many = things.filter((other) => isFacing(other, back)).length;
		if (many > most) [best, most] = [{ yaw, pitch }, many];
		if (many === things.length) break;
	}
	return { box, ...(best ? { way: best } : {}) };
}

// -- and of sculptures -------------------------------------------------------------------------

/** A sculpture, the last picked of those in `box`: from where it was made, or for one made before that was kept from its front. */
export function madeOfShape(f: FlowShape, box: Box, several = false): MadeFrom {
	const view = viewOf(f);
	if (view && !several) return { box, view };
	if (view) return { box, way: { yaw: view.yaw, pitch: view.pitch } };
	const yaw = frontOf(f);
	return { box, over: true, ...(yaw === null ? {} : { way: { yaw, pitch: ABOVE } }) };
}
