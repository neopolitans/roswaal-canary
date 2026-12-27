/**
 * A patch of sea in facets, with waves going across it, its edge an outline.
 * A square net is drawn out to the outline ring by ring, so that its facets
 * are all of a size and its edge is the outline's own.
 */

import { chance, clamp, colourAt, hex, RAD } from "./along.js";
import { facet, ink, roomy, skinThick, THICK } from "./cut.js";
import { layOutline, outlineSteps } from "./outline.js";
import { BLOCK, type PieceWriter } from "./pieces.js";
import { finer, type SwellShape } from "./recipe.js";

/** `side` rows of as many points, and how high each stands: 0 in a trough and 1 on a crest. */
export interface SwellNet {
	points: Float64Array<ArrayBuffer>;
	rise: Float64Array<ArrayBuffer>;
	side: number;
}
const net: SwellNet = { points: new Float64Array(0), rise: new Float64Array(0), side: 0 };
let edge = new Float64Array(0);

/** How far round ring `ring` of a square net the point `a` across and `b` down is, in points, from the middle of its front. */
function roundAt(a: number, b: number, ring: number): number {
	if (b === ring) return a;
	if (a === ring) return ring * 2 - b;
	return b === -ring ? ring * 4 - a : ring * 6 + b;
}

/** The net of a patch of swell, good until the next is asked for. */
export function swellNet(f: SwellShape): SwellNet {
	const { s } = f;
	const steps = outlineSteps(f.edge);
	let n = clamp(Math.round(Math.max(f.rx, f.rz) / Math.max(0.2, s.piece / finer(s))), 1, 40);
	// As many points round its edge as keep the outline's corners.
	for (let k = 0; k < steps && (n * 8) % steps; k++) n++;
	const side = n * 2 + 1;
	const round = n * 8;
	edge = roomy(edge, round * 2);
	layOutline(f.edge, round, edge, 0);
	net.side = side;
	net.points = roomy(net.points, side * side * 3);
	net.rise = roomy(net.rise, side * side);
	const { points, rise } = net;
	const waves = [
		{ way: s.way, long: s.long, high: 1 },
		{ way: s.way + 38, long: s.long * 0.57, high: 0.34 * s.vary },
		{ way: s.way - 61, long: s.long * 0.36, high: 0.2 * s.vary },
	].map(({ way, long, high }, i) => ({
		x: (Math.sin(way * RAD) * 2 * Math.PI) / long,
		z: (Math.cos(way * RAD) * 2 * Math.PI) / long,
		high,
		from: chance(i, 91) * 2 * Math.PI,
	}));
	const all = waves.reduce((sum, w) => sum + w.high, 0);
	const peaked = 1 + s.sharp * 1.6;
	for (let i = 0; i < side; i++)
		for (let j = 0; j < side; j++) {
			const ring = Math.max(Math.abs(j - n), Math.abs(i - n));
			const t = ring === 0 ? 0 : ((roundAt(j - n, i - n, ring) / (ring * 8) + 1) % 1) * round;
			const e = Math.floor(t + 1e-9);
			const m = Math.max(0, t - e);
			const k = (e % round) * 2;
			const l = ((e + 1) % round) * 2;
			const x = (edge[k] + (edge[l] - edge[k]) * m) * (ring / n) * f.rx;
			const z = (edge[k + 1] + (edge[l + 1] - edge[k + 1]) * m) * (ring / n) * f.rz;
			let y = 0;
			for (const w of waves)
				y += w.high * ((1 + Math.cos(x * w.x + z * w.z + w.from)) / 2) ** peaked;
			const p = i * side + j;
			rise[p] = y / all;
			points[p * 3] = x;
			points[p * 3 + 1] = rise[p] * s.high;
			points[p * 3 + 2] = z;
		}
	return net;
}

const hue = new Float64Array(3);
const row = new Float64Array(1);

/** The pieces of a patch of swell, added to `out` in its own space. */
export function swellPieces(f: SwellShape, out: PieceWriter): void {
	const { s } = f;
	const { side, points, rise } = swellNet(f);
	const colour = colourAt(s);
	const foam = hex(s.foam);
	ink[THICK] = skinThick(s, s.thick);
	for (let i = 0; i + 1 < side; i++)
		for (let j = 0; j + 1 < side; j++) {
			const a = i * side + j;
			const up = (rise[a] + rise[a + 1] + rise[a + side] + rise[a + side + 1]) / 4;
			row[0] = clamp(up * 1.25, 0, 1);
			colour(row, 0, hue);
			const foamy = s.foamAt < 1 && row[0] > s.foamAt + (chance(a, 92) - 0.5) * 0.2 * s.vary;
			const light = 1 - 0.06 * chance(a, 93);
			for (let q = 0; q < 3; q++) ink[q] = (foamy ? foam[q] : hue[q]) * light;
			out.cell = i * (side - 1) + j;
			facet(out, points, a * 3, (a + 1) * 3, (a + side + 1) * 3, (a + side) * 3, BLOCK);
		}
	out.cell = -1;
}
