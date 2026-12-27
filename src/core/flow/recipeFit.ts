/**
 * A shape with no more digits, and no more points, than its pieces can tell
 * apart: what is kept in the place of one a hand drew. Whatever is left out is
 * left out by trying it: the pieces are made both ways, and must be the same
 * ones, no corner of them further off than `SAME`.
 */

import { PIECE_COLOUR, PIECE_MIDDLE, PIECE_SIZE, PIECE_STRIDE, PieceWriter } from "./pieces.js";
import type { FlowShape, Outline, PathPoint, PathShape, RingsShape } from "./recipe.js";
import { writeShape } from "./shape.js";

/** Studs, and how much of a colour's 255. */
const SAME = 0.01;
const SAME_COLOUR = 1;

const piecesOf = (f: FlowShape): PieceWriter => {
	const out = new PieceWriter(256);
	writeShape({ ...f, o: undefined, r: undefined }, out);
	return out;
};

/** Whether two makings of a shape cannot be told apart. */
export function samePieces(a: PieceWriter, b: PieceWriter): boolean {
	if (a.count !== b.count) return false;
	const [p, q] = [a.data, b.data];
	for (let k = 0; k < a.count; k++) {
		if (a.kinds[k] !== b.kinds[k]) return false;
		const at = k * PIECE_STRIDE;
		for (let i = 0; i < 3; i++) {
			// As far as its furthest corner may be off this way.
			let off = Math.abs(p[at + PIECE_MIDDLE + i] - q[at + PIECE_MIDDLE + i]);
			for (let axis = 0; axis < 3; axis++) {
				const w = at + axis * 3 + i;
				const s = at + PIECE_SIZE + axis;
				off += Math.abs(p[w] * p[s] - q[w] * q[s]) / 2;
			}
			if (off > SAME) return false;
			const c = at + PIECE_COLOUR + i;
			if (Math.abs(Math.round(p[c] * 255) - Math.round(q[c] * 255)) > SAME_COLOUR) return false;
		}
	}
	return true;
}

/** `v` to the nearest `step`, and a thousandth still a thousandth. */
const to = (v: number, step: number): number => {
	const per = Math.round(1 / step);
	return Math.round(v * per) / per || 0;
};
const all = <V extends number[]>(v: V, step: number): V => v.map((x) => to(x, step)) as V;

/** One kind of a shape's numbers rounded to `step`. Which, and by which steps, the coarsest first, is `TRIES`. */
type Rounding = (f: FlowShape, step: number) => FlowShape;
const onPath = (f: FlowShape, change: (q: PathPoint) => PathPoint): FlowShape =>
	f.type === "path" ? { ...f, pts: f.pts.map(change) } : f;

const places: Rounding = (f, step) => {
	if (f.type === "rings")
		return {
			...f,
			rings: f.rings.map((g) => ({
				...g,
				y: to(g.y, step),
				x: to(g.x, step),
				z: to(g.z, step),
				rx: to(g.rx, step),
				rz: to(g.rz, step),
			})),
		} satisfies RingsShape;
	if ("pts" in f)
		return { ...f, pts: f.pts.map((q) => ({ ...q, p: all(q.p, step) })) } as FlowShape;
	return f;
};
const facings: Rounding = (f, step) =>
	onPath(f, (q) => {
		if (!q.n) return q;
		const n = all(q.n, step);
		return n.some((v) => v !== 0) ? { ...q, n } : q;
	});
/** What a point has of its own, how much coarser than a share each may be, and what of it is as good as none. */
const POINT = [
	["w", 1, 1],
	["t", 1, 0],
	["thick", 1, 1],
	["piece", 1, 1],
	["hue", 1, null],
	["roll", 20, 0],
	["lean", 20, 0],
] as const;
const amounts: Rounding = (f, step) =>
	onPath(f, (q) => {
		const next = { ...q };
		for (const [key, by, none] of POINT) {
			const v = q[key];
			if (v === undefined) continue;
			next[key] = to(v, step * by);
			if (next[key] === none) delete next[key];
		}
		return next;
	});
const roundOutline = (o: Outline, step: number): Outline =>
	o.pts ? { ...o, pts: o.pts.map((q) => ({ ...q, x: to(q.x, step), z: to(q.z, step) })) } : o;
const outlines: Rounding = (f, step) => {
	if (f.type === "swell" && f.edge) return { ...f, edge: roundOutline(f.edge, step) };
	if (f.type !== "rings") return f;
	return {
		...f,
		rings: f.rings.map((g) => (g.o ? { ...g, o: roundOutline(g.o, step) } : g)),
	};
};

const TRIES: readonly (readonly [Rounding, readonly number[]])[] = [
	[places, [0.01, 0.005, 0.002]],
	[facings, [0.01, 0.002, 0.0005, 0.0001]],
	[amounts, [0.01, 0.005, 0.002]],
	[outlines, [0.005, 0.002, 0.001, 0.0005]],
];

/** How far from where a line would go without a point that may be, studs, for it to be worth trying. */
const NEAR = 0.004;

/** Which points of a line a pen left that it would run as it does without: no two next to each other. */
function spare({ pts, closed, dabs }: PathShape): Set<number> {
	const out = new Set<number>();
	if (closed || dabs) return out;
	for (let i = 2; i < pts.length - 2; i++) {
		// One set by hand is somebody's to take hold of again.
		if (!pts[i].pen || pts[i].sharp || pts[i].put || out.has(i - 1)) continue;
		const [a, b, c, d] = [pts[i - 2].p, pts[i - 1].p, pts[i + 1].p, pts[i + 2].p];
		const off = Math.hypot(
			...[0, 1, 2].map((k) => (9 * (b[k] + c[k]) - a[k] - d[k]) / 16 - pts[i].p[k]),
		);
		if (off < NEAR) out.add(i);
	}
	return out;
}

/** `f` with all that makes no difference to its pieces left out. Its pieces are made a few times over to find that. */
export function fitted<F extends FlowShape>(f: F): F {
	const pieces = piecesOf(f);
	const fits = (next: FlowShape) => samePieces(pieces, piecesOf(next));
	let best: FlowShape = f;
	for (const [round, steps] of TRIES) {
		// Rounded already, when it was made before: not a little further each time it is made again.
		const now = JSON.stringify(best);
		if (steps.some((step) => JSON.stringify(round(best, step)) === now)) continue;
		for (const step of steps) {
			const next = round(best, step);
			if (!fits(next)) continue;
			best = next;
			break;
		}
	}
	// What lies on another shape, or has strands laid by hand, has something for each of its points.
	while (best.type === "path" && !best.on && !best.parted) {
		const line: PathShape = best;
		const without = spare(line);
		if (without.size === 0) break;
		const next = { ...line, pts: line.pts.filter((_, i) => !without.has(i)) };
		if (!fits(next)) break;
		best = next;
	}
	return best as F;
}
