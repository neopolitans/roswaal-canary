/**
 * Which notes and drawings of a sketch are somebody's: those drawn on a Model
 * or by it, to go with it into a file of its own. Whole ones, always: a word
 * is not cut where its last letter is further off.
 *
 * One is a Model's if it touches the box round it, or if its middle is as near
 * as a tenth of the box's longest side. By its middle, so that in a street of
 * small houses a note on one is not its neighbour's as well.
 */

import { JOINT } from "./line.js";
import {
	lineJoints,
	onPaper,
	type Paper,
	type Sketch,
	type SketchLayer,
	type SketchLine,
} from "./sketch.js";
import { thingsIn } from "./toStudio.js";
import type { V3 } from "./ways.js";

export interface Box {
	centre: readonly number[];
	size: readonly number[];
}

/** How far off its middle may be: a share of the longest side, and the least, in studs. */
const SHARE = 0.1;
const LEAST = 2;
/** What lies on a face of the box is a hair off it. */
const TOUCHES = 0.1;
/** A thing no larger than this many times as wide as its line is a dot: most are a press by accident. */
const DOT = 1.5;

/** How far `p` is from `box`, 0 in it. */
const away = (p: V3, { centre, size }: Box): number =>
	Math.hypot(...[0, 1, 2].map((k) => Math.max(0, Math.abs(p[k] - centre[k]) - size[k] / 2)));

/** The places of `lines` in the world, and half of the widest. */
function placesOf(lines: readonly SketchLine[], paper: Paper | null) {
	const places: V3[] = [];
	let wide = 0;
	for (const line of lines) {
		const joints = lineJoints(line);
		for (let i = 0; i < joints.length; i += JOINT) {
			const p = [joints[i], joints[i + 1], joints[i + 2]];
			places.push(paper ? onPaper(paper, p[0], p[1]) : p);
			wide = Math.max(wide, joints[i + 3] * 2);
		}
	}
	const ends = [Math.min, Math.max].map((of) =>
		[0, 1, 2].map((k) => places.reduce((v, p) => of(v, p[k]), places[0]?.[k] ?? 0)),
	);
	return {
		places,
		middle: ends[0].map((v, k) => (v + ends[1][k]) / 2),
		long: Math.hypot(...ends[0].map((v, k) => ends[1][k] - v)),
		wide,
	};
}

/** What there is of a sketch by something: its notes, its drawings, and dots, which are neither. */
export interface NearCount {
	notes: number;
	drawings: number;
	dots: number;
}

/**
 * What of `sketch` is shown and is each of `boxes`' own, a sketch for each, or
 * null for none; and how much that is. By several, one is the nearest's.
 */
export function sketchNear(
	sketch: Sketch,
	boxes: readonly (Box | null)[],
): { own: (Sketch | null)[]; count: NearCount } {
	const count: NearCount = { notes: 0, drawings: 0, dots: 0 };
	const whose = (lines: readonly SketchLine[], paper: Paper | null): number => {
		const { places, middle } = placesOf(lines, paper);
		let [best, at] = [Infinity, -1];
		boxes.forEach((box, i) => {
			if (!box) return;
			const near = Math.min(...places.map((p) => away(p, box)));
			const off = away(middle, box);
			const reach = Math.max(LEAST, Math.max(...box.size) * SHARE);
			if ((near <= TOUCHES || off <= reach) && near < best) [best, at] = [near, i];
		});
		return at;
	};
	const tell = (lines: readonly SketchLine[], paper: Paper | null) => {
		const { long, wide } = placesOf(lines, paper);
		if (long <= wide * DOT) count.dots++;
		else if (lines[0].note) count.notes++;
		else count.drawings++;
	};
	const own = boxes.map((): Sketch["pages"][number][] => []);
	for (const page of sketch.pages) {
		if (page.hidden) continue;
		const { paper } = page;
		const shown = page.layers.filter(({ hidden, lines }) => !hidden && lines.length > 0);
		if (paper) {
			// A paper is one thing, with all that is on it.
			const at =
				shown.length > 0
					? whose(
							shown.flatMap(({ lines }) => lines),
							paper,
						)
					: -1;
			if (at < 0) continue;
			own[at].push({ ...page, layers: shown });
			for (const { lines } of shown) for (const thing of thingsIn(lines)) tell(thing, paper);
			continue;
		}
		const parts = boxes.map((): SketchLayer[] => []);
		for (const layer of shown) {
			const lines = boxes.map((): SketchLine[] => []);
			for (const thing of thingsIn(layer.lines)) {
				const at = whose(thing, null);
				if (at < 0) continue;
				lines[at].push(...thing);
				tell(thing, null);
			}
			lines.forEach((some, i) => {
				if (some.length > 0) parts[i].push({ ...layer, lines: some });
			});
		}
		parts.forEach((layers, i) => {
			if (layers.length > 0) own[i].push({ ...page, layers });
		});
	}
	return { own: own.map((pages) => (pages.length > 0 ? { pages } : null)), count };
}

const SAME = 2e-3;
/** Whether two lines are the same one, but for the last digits. */
function isSame(a: SketchLine, b: SketchLine): boolean {
	return (
		a.kind === b.kind &&
		a.colour === b.colour &&
		a.points.length === b.points.length &&
		Math.abs(a.wide - b.wide) < 1e-6 &&
		a.points.every((v, i) => Math.abs(v - b.points[i]) < SAME)
	);
}

/** `found` without the lines that `there` has already, and the pages that leaves empty; null where that is all of it. */
export function sketchBeside(found: Sketch, there: Sketch): Sketch | null {
	const has = new Map<string, SketchLine[]>();
	// By what is quick to tell apart; a place on the edge of a step is looked for on both sides of it.
	const key = ({ colour, points }: SketchLine) => `${colour} ${points.length}`;
	const papers = new Set<string>();
	const sheet = (paper: Paper | null) =>
		paper ? [...paper.at, ...paper.right, ...paper.up].map((v) => Math.round(v * 50)).join() : "";
	for (const { layers, paper } of there.pages) {
		papers.add(sheet(paper));
		for (const { lines } of layers)
			for (const line of lines) has.set(key(line), [...(has.get(key(line)) ?? []), line]);
	}
	const pages = found.pages.flatMap((page) => {
		// Its lines are in its own space: with another paper of the same lines they are another's.
		if (page.paper && !papers.has(sheet(page.paper))) return [page];
		const layers = page.layers.flatMap((layer) => {
			const lines = layer.lines.filter(
				(line) => !has.get(key(line))?.some((one) => isSame(one, line)),
			);
			return lines.length > 0 ? [{ ...layer, lines }] : [];
		});
		return layers.length > 0 ? [{ ...page, layers }] : [];
	});
	return pages.length > 0 ? { pages } : null;
}
