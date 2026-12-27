/**
 * The most pieces one shape is made of, and a shape that would be more made
 * with fewer: nothing drawn is ever refused for how much of it there is. What
 * is shown of such a shape is what is made of it.
 *
 * It is a limit on one shape alone, for what a Model can be read back from.
 * How many shapes there are is nobody's business.
 */

import { PieceWriter } from "./pieces.js";
import {
	DETAIL,
	type FlowShape,
	FOAM_RANGES,
	hasDetail,
	type PathShape,
	RINGS_RANGES,
	readRecipe,
	SEA_RANGES,
	WAVE_STYLE,
} from "./recipe.js";
import { writeShape } from "./shape.js";

export const SHAPE_MOST = 4000;

/** How often it is tried with fewer. Each time takes at least a seventh off. */
const TRIES = 40;
const LEAST = 1.15;

const own = new PieceWriter(16, 0);
/** How many pieces `f` is, with none of them kept. */
export function countPieces(f: FlowShape): number {
	own.clear();
	writeShape(f, own);
	return own.wanted;
}

/** `v` a share fewer, and one fewer at least, but no fewer than `least`. */
const fewer = (v: number, by: number, least: number): number =>
	Math.max(least, Math.min(v - 1, Math.floor(v / by)));

/** `f` with fewer strands, then longer pieces, then fewer points: the first of them that it has. */
function fewerOnPath(f: PathShape, by: number): PathShape {
	const { s } = f;
	if (s.locks > 1) return { ...f, s: { ...s, locks: fewer(s.locks, by, 1) } };
	if ((s.strands ?? 1) > 1) return { ...f, s: { ...s, strands: fewer(s.strands ?? 1, by, 1) } };
	if (s.shape !== "bead" && s.overlap > 0.3) return { ...f, s: { ...s, overlap: 0.3 } };
	if (s.shape !== "bead" && s.piece < 8) return { ...f, s: { ...s, piece: s.piece * by } };
	// Its end goes, and the rest is as it was.
	const { closed: _, ...open } = f;
	return { ...open, pts: f.pts.slice(0, fewer(f.pts.length, by, 2)) };
}

function coarser(f: FlowShape, by: number): FlowShape {
	const each = Math.sqrt(by);
	switch (f.type) {
		case "path":
			return fewerOnPath(f, by);
		case "rings": {
			const { sides, rows } = f.s;
			const [least] = RINGS_RANGES.sides;
			return {
				...f,
				s: { ...f.s, sides: fewer(sides, each, least), rows: fewer(rows, each, 1) },
			};
		}
		case "wave": {
			const { piece, rows, claws, drops, lines, detail = DETAIL } = f.s;
			// The same wave cut less finely, and only then one with less foam.
			if (hasDetail(f) && detail > 0)
				return { ...f, s: { ...f.s, detail: Math.max(0, detail - 0.1 * Math.max(1, by - 1)) } };
			const least = Math.min(rows, WAVE_STYLE.rows);
			return {
				...f,
				s: {
					...f.s,
					piece: piece * each,
					rows: fewer(rows, each, least),
					claws: fewer(claws, by, 0),
					drops: fewer(drops, by, 0),
					lines: fewer(lines, by, 0),
				},
			};
		}
		case "fall": {
			const { rows, strands, splash, ripples } = f.s;
			return {
				...f,
				s: {
					...f.s,
					rows: fewer(rows, each, 3),
					strands: fewer(strands, each, 1),
					splash: fewer(splash, by, 0),
					ripples: fewer(ripples, by, 0),
				},
			};
		}
		case "ripples":
			return { ...f, s: { ...f.s, piece: f.s.piece * by, rings: fewer(f.s.rings, each, 1) } };
		case "swell":
			return { ...f, s: { ...f.s, piece: f.s.piece * each } };
		case "foam":
			return f.s.much > FOAM_RANGES.much[0]
				? { ...f, s: { ...f.s, much: f.s.much / by } }
				: { ...f, s: { ...f.s, size: f.s.size * by } };
		case "sea":
			return (f.s.detail ?? DETAIL) > 0
				? { ...f, s: { ...f.s, detail: Math.max(0, (f.s.detail ?? DETAIL) - 0.1) } }
				: f.s.much > SEA_RANGES.much[0]
					? { ...f, s: { ...f.s, much: f.s.much / by } }
					: { ...f, s: { ...f.s, size: f.s.size * by } };
		// There are never so many of them.
		case "blocks":
			return f;
	}
}

/** `f` with no more strands than come to about `most` pieces: so many of them that they are not to be counted, in each frame of a drag. */
function thinned(f: FlowShape, most: number): FlowShape {
	if (f.type !== "path") return f;
	const { s, pts } = f;
	let { locks } = s;
	let strands = s.strands ?? 1;
	if (locks * strands < 2) return f;
	let long = 0;
	for (let i = 1; i < pts.length; i++)
		long += Math.hypot(...pts[i].p.map((v, q) => v - pts[i - 1].p[q]));
	const bead = s.shape === "bead";
	const about = () => {
		const step = bead ? Math.min(s.w0, s.w1) : s.piece * (1 - s.overlap);
		const each = Math.min(bead ? 4000 : 260, long / Math.max(0.03, step));
		if (strands < 2) return locks * each;
		const wound = 1.2 * Math.abs(s.wind ?? 2) * long;
		return locks * (strands + 1) * Math.max(each, Math.min(2000, wound));
	};
	while (about() > most && (locks > 1 || strands > 1)) {
		if (locks > 1) locks--;
		else strands--;
	}
	const same = locks === s.locks && strands === (s.strands ?? 1);
	return same ? f : { ...f, s: { ...s, locks, strands } };
}

const known = new WeakMap<FlowShape, FlowShape>();

/** `f`, or where that is more than `most` pieces, as near to it as that many go. */
export function withinMost(f: FlowShape, most = SHAPE_MOST): FlowShape {
	const had = most === SHAPE_MOST && known.get(f);
	if (had) return had;
	let now = thinned(f, most * 3);
	for (let i = 0; i < TRIES; i++) {
		const n = countPieces(now);
		if (n <= most) break;
		const next = coarser(now, Math.max(LEAST, n / most));
		// Rounded as it is when it is made, or that would come out as other pieces.
		now = readRecipe(next).shape ?? next;
	}
	if (most === SHAPE_MOST) known.set(f, now);
	return now;
}
