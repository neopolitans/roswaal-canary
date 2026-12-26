/**
 * A path drawn tight round something: "tie a rope round this". What stands at
 * one height is cut there, and the line lies against what stands out furthest
 * and passes over what is hollow, as a rope would.
 */

import { Line } from "./along.js";
import type { FlowPiece } from "./pieces.js";
import type { PathPoint, Vec } from "./recipe.js";

/** What of a piece is asked: where it is, its axes, its size, and which of the four it is. */
export type Standing = Pick<FlowPiece, "p" | "x" | "y" | "z" | "s" | "g">;
export type Flat = [x: number, z: number];

/** Sides a round piece is taken as having. */
const SIDES = 24;
const ROUND = Array.from({ length: SIDES }, (_, i): Flat => {
	const a = (i / SIDES) * 2 * Math.PI;
	return [Math.cos(a), Math.sin(a)];
});
/** The ends of each piece, up and along. */
const BLOCK_END: Flat[] = [
	[-1, -1],
	[-1, 1],
	[1, 1],
	[1, -1],
];
const WEDGE_END = BLOCK_END.slice(0, 3);

/** The corners of what the level `y` cuts from a piece, added to `out`. */
export function cutAt(q: Standing, y: number, out: Flat[]): void {
	if (q.g === 3) {
		const h = (q.s[0] / 2) ** 2 - (y - q.p[1]) ** 2;
		if (h > 0)
			for (const [c, s] of ROUND) out.push([q.p[0] + c * Math.sqrt(h), q.p[2] + s * Math.sqrt(h)]);
		return;
	}
	const at = (x: number, [v, z]: Flat): Vec =>
		[0, 1, 2].map(
			(i) => q.p[i] + (q.x[i] * x * q.s[0] + q.y[i] * v * q.s[1] + q.z[i] * z * q.s[2]) / 2,
		) as Vec;
	const edge = (a: Vec, b: Vec) => {
		if ((a[1] - y) * (b[1] - y) > 0) return;
		const level = Math.abs(b[1] - a[1]) < 1e-9;
		const k = level ? 0 : (y - a[1]) / (b[1] - a[1]);
		out.push([a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k]);
		if (level) out.push([b[0], b[2]]);
	};
	const end = q.g === 2 ? ROUND : q.g === 1 ? WEDGE_END : BLOCK_END;
	end.forEach((e, i) => {
		const next = end[(i + 1) % end.length];
		edge(at(-1, e), at(1, e));
		edge(at(-1, e), at(-1, next));
		edge(at(1, e), at(1, next));
	});
}

/** The least shape with no hollows that holds every point, its corners in order. */
export function hullOf(points: Flat[]): Flat[] {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (list: Flat[]) => {
		const out: Flat[] = [];
		for (const p of list) {
			while (out.length > 1) {
				const a = out[out.length - 2];
				const b = out[out.length - 1];
				if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break;
				out.pop();
			}
			out.push(p);
		}
		out.pop();
		return out;
	};
	return [...half(sorted), ...half(sorted.reverse())];
}

/**
 * The points of a closed path round what of `pieces` stands at height `y`,
 * `gap` off it: `n` of them, evenly apart. None where nothing stands there.
 */
export function loopRound(pieces: Iterable<Standing>, y: number, gap: number, n = 16): PathPoint[] {
	const found: Flat[] = [];
	for (const q of pieces) cutAt(q, y, found);
	const hull = hullOf(found);
	if (hull.length < 3) return [];
	const line = new Line();
	const corners = hull.map((p, i) => {
		const a = hull[(i + hull.length - 1) % hull.length];
		const b = hull[(i + 1) % hull.length];
		// The way each side faces, out of it, and how far it turns from one to the next.
		const from = Math.atan2(a[0] - p[0], p[1] - a[1]);
		let by = Math.atan2(p[0] - b[0], b[1] - p[1]) - from;
		while (by < 0) by += 2 * Math.PI;
		return { p, from, by, steps: Math.max(1, Math.ceil(by / 0.2)) };
	});
	/** Points evenly along the hull moved out by `g`, its corners rounded. */
	const lie = (g: number): Float64Array => {
		const count = corners.reduce((sum, { steps }) => sum + steps + 1, 0);
		const points = line.room(count, true);
		let at = 0;
		const put = (x: number, z: number) => {
			points[at++] = x;
			points[at++] = y;
			points[at++] = z;
		};
		for (const { p, from, by, steps } of corners)
			for (let k = 0; k <= steps; k++) {
				const a = from + (by * k) / steps;
				put(p[0] + Math.cos(a) * g, p[1] + Math.sin(a) * g);
			}
		put(points[0], points[2]);
		line.measure();
		const out = new Float64Array(n * 3);
		for (let i = 0; i < n; i++) line.at(i / n, out, i * 3);
		return out;
	};
	const clear = (x: number, z: number): number => {
		let most = Number.NEGATIVE_INFINITY;
		hull.forEach((a, i) => {
			const b = hull[(i + 1) % hull.length];
			const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
			most = Math.max(most, ((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / l);
		});
		return most;
	};
	// A smooth line through a few points cuts inside a corner: out until all of it is clear.
	const smooth = new Line();
	const spot = new Float64Array(3);
	let g = gap;
	let points = lie(g);
	for (let k = 0; k < 12; k++) {
		smooth.smooth(points, n, () => false, true);
		let least = Number.POSITIVE_INFINITY;
		for (let i = 0; i < n * 8; i++) {
			smooth.at(i / (n * 8), spot, 0);
			least = Math.min(least, clear(spot[0], spot[2]));
		}
		if (least >= gap - 0.005) break;
		g += gap - least;
		points = lie(g);
	}
	return Array.from({ length: n }, (_, i) => ({
		p: [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]] as Vec,
	}));
}
