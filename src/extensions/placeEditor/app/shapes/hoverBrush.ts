/**
 * The next stroke, under a pen or a mouse that is over the view with nothing
 * pressed: a short length of the brush from where it would begin, the way the
 * hand goes, on what it would lie on. Which way it faces, its first colours,
 * how it hangs and how the pen's lean lifts it can be seen before it is drawn.
 *
 * Its pieces are made once for a brush, its size and how far the pen leans,
 * along X from the origin, and after that only put where the hand is.
 */

import { hangPath } from "../../../../core/flow/above.js";
import { sizedStyle, styleOf } from "../../../../core/flow/brush.js";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { dabAt } from "../../../../core/flow/dabs.js";
import { hangsEach } from "../../../../core/flow/hang.js";
import { withinMost } from "../../../../core/flow/most.js";
import { PIECE_MIDDLE, PIECE_STRIDE, PieceWriter } from "../../../../core/flow/pieces.js";
import {
	type FlowShape,
	type PathShape,
	readRecipe,
	type Vec,
} from "../../../../core/flow/recipe.js";
import { FOAM_PLACED } from "../../../../core/flow/sea/foam.js";
import { SEA_PLACED } from "../../../../core/flow/sea/seas.js";
import { writeShape } from "../../../../core/flow/shape.js";
import { isForAir } from "./drawing.js";
import { cross, dot, length, lieOff, scaled, sub, unit, type V3, widest } from "./strokes.js";
import { waterSized } from "./water.js";

/** The most pieces it is of. */
export const HOVER_MOST = 96;
/** How clear they are: a stroke that is there is not. */
export const HOVER_CLEAR = 0.5;
/** Steps of how far the pen leans that it is made anew for. */
const LEANS = 4;
/** The way the hand goes is that of its last moves, each so much of it; none shorter than this, of how far off that is. */
const TURNS = 0.35;
const LEAST = 0.004;

const UP: Vec = [0, 1, 0];
const SEED = 7;

export interface HoverSpot {
	/** On what is there, and the way out of it. */
	p: V3;
	n: V3;
	/** From there to the camera, studs. */
	far: number;
}

/** What is shown of a brush: a shape along X from the origin; `up`: it keeps upright, and is not laid on what is there. */
export function hoverShape(
	brush: AnyBrush,
	{ width, thick }: { width: number; thick: number },
	leant = 0,
): { shape: FlowShape; up: boolean } | null {
	if (brush.kind) return waterBit(brush, width, thick);
	const s = sizedStyle(brush.s, width, thick);
	const wide = widest(s);
	const air = isForAir(brush);
	const hangs = !!s.hang;
	const up = air || hangs;
	// A copy of what it lays, or a few of its pieces.
	const copy = s.tips ? Math.max(...s.tips.list.map(({ size }) => Math.max(...size))) : 0;
	const high = up ? 0 : lieOff(s);
	const n: Vec = air ? [0, 0, 1] : hangs ? [0, -1, 0] : UP;
	const held = {
		...brush,
		s: hangs && s.hang?.by && s.hang.by !== "each" ? unhung(brush.s) : brush.s,
	};
	for (let long = Math.max(1, wide * 1.6, copy * 1.4, s.piece * 3), i = 0; i < 4; i++, long /= 2) {
		if (brush.dabs) {
			const own = {
				type: "path",
				pts: [{ p: [0, high, 0], n }],
				face: n,
				s,
				seed: SEED,
			} as PathShape;
			return { shape: withinMost(dabAt(own, 0), HOVER_MOST), up: false };
		}
		const points = Array.from({ length: 6 }, (_, k) => ({
			p: [(k / 5) * long, high, 0] as Vec,
			...(air ? {} : { n }),
			press: 0.5,
			tilt: leant,
		}));
		// As a hand near it would draw it: its points no further apart than a short line has.
		const line = styleOf(
			held,
			{ points, reach: Math.min(30, long * 4), face: n, seed: SEED },
			{ width, thick },
		);
		if (!line) continue;
		const f = hangsEach(line) ? hangPath(line, ceiling) : line;
		const shape = withinMost(f, HOVER_MOST);
		// Thinned it would look another brush: rather less of it.
		if (shape === f || i === 3) return { shape, up };
	}
	return null;
}
const unhung = ({ hang: _, ...s }: PathShape["s"]): PathShape["s"] => s;
/** What its copies hang from: right over the line. */
const ceiling = (from: Vec, way: Vec, far: number) => {
	const t = way[1] > 1e-6 ? (0.02 - from[1]) / way[1] : -1;
	return t >= 0 && t <= far
		? { p: from.map((v, a) => v + way[a] * t) as Vec, n: [0, -1, 0] as Vec }
		: null;
};

/** The first of a wave, a fall no longer than it is wide, two rings, a little foam or of the sea, or a swell or two. */
function waterBit(brush: Extract<AnyBrush, { kind: string }>, width: number, thick: number) {
	const s = waterSized(brush.kind, brush.s, width, thick) as unknown as Record<string, number>;
	const at = (x: number) => ({ p: [x, 0, 0] });
	const own =
		brush.kind === "wave"
			? {
					type: "wave",
					pts: [0, 0.6, 1.2].map((k) => at(k * s.high)),
					s: { ...s, detail: 0, drops: 0, claws: 0, sets: 0 },
				}
			: brush.kind === "fall"
				? {
						type: "fall",
						pts: [at(0)],
						way: [1, 0, 0],
						s: { ...s, drop: Math.min(s.drop, s.width), splash: 0, ripples: 0 },
					}
				: brush.kind === "ripples"
					? { type: "ripples", pts: [at(0)], s: { ...s, rings: Math.min(2, s.rings) } }
					: brush.kind === "foam"
						? {
								type: "foam",
								// What lies where it is pressed is one of it; the rest a short line.
								pts:
									FOAM_PLACED[brush.s.kind] === "at"
										? [at(0)]
										: [0, 2, 4, 6].map((k) => at(k * s.size)),
								seed: SEED,
								s: { ...s, detail: 0 },
							}
						: brush.kind === "sea"
							? {
									type: "sea",
									pts: SEA_PLACED[brush.s.kind]
										? [at(0)]
										: [0, 0.6, 1.2, 1.8].map((k) => at(k * s.size)),
									seed: SEED,
									s: { ...s, detail: 0 },
								}
							: { type: "swell", rx: s.long, rz: s.long / 2, s };
	const { shape } = readRecipe(own);
	return shape ? { shape: withinMost(shape, HOVER_MOST), up: true } : null;
}

export class HoverBrush {
	/** Its pieces where the hand is: those to be drawn. */
	readonly pieces = new PieceWriter(HOVER_MOST, HOVER_MOST);
	private readonly made = new PieceWriter(HOVER_MOST, HOVER_MOST);
	private up = false;
	private of: { brush: AnyBrush; width: number; thick: number; leant: number } | null = null;
	/** How many times it was made. */
	times = 0;
	private last: V3 | null = null;
	private way: V3 = [1, 0, 0];

	/** The brush to show, made only where that is another than it was. */
	take(brush: AnyBrush, { width, thick }: { width: number; thick: number }, lean = 0): void {
		const leant = Math.round(lean * LEANS) / LEANS;
		const { of } = this;
		if (of && of.brush === brush && of.width === width && of.thick === thick && of.leant === leant)
			return;
		this.of = { brush, width, thick, leant };
		this.times++;
		this.made.clear();
		try {
			const shown = hoverShape(brush, { width, thick }, leant);
			this.up = shown?.up ?? false;
			if (shown) writeShape(shown.shape, this.made);
		} catch {
			// One that cannot be worked out is not shown.
			this.made.clear();
		}
	}

	/** The hand is over the view again, or for the first time: it goes to the `right` until it has gone somewhere. */
	begin(right: V3): void {
		this.last = null;
		this.way = right;
	}

	/** Its pieces put at `spot`, the way the hand has come there. */
	put({ p, n, far }: HoverSpot): void {
		const { last, made, pieces } = this;
		const step = last && sub(p, last);
		const went = step ? length(step) : 0;
		if (!last || went > far * LEAST) {
			// From one thing to another behind it is no way a hand goes.
			if (step && went < far * 0.3) {
				const to = scaled(step, TURNS / went);
				const now = this.way.map((v, a) => v * (1 - TURNS) + to[a]) as unknown as V3;
				if (length(now) > 1e-3) this.way = unit(now);
			}
			this.last = [p[0], p[1], p[2]];
		}
		const [x, y, z] = framed(this.way, this.up ? UP : unit(n));
		pieces.clear();
		pieces.count = pieces.wanted = made.count;
		pieces.data.set(made.data.subarray(0, made.count * PIECE_STRIDE));
		pieces.kinds.set(made.kinds.subarray(0, made.count));
		const d = pieces.data;
		for (let i = 0; i < made.count; i++) {
			const o = i * PIECE_STRIDE;
			for (let k = 0; k <= PIECE_MIDDLE; k += 3) {
				const [a, b, c] = [d[o + k], d[o + k + 1], d[o + k + 2]];
				for (let q = 0; q < 3; q++)
					d[o + k + q] = x[q] * a + y[q] * b + z[q] * c + (k === PIECE_MIDDLE ? p[q] : 0);
			}
		}
	}
}

/** The way `way` goes on a flat that faces `up`, that, and the third. */
export function framed(way: V3, up: V3): [Vec, Vec, Vec] {
	const y: Vec = [up[0], up[1], up[2]];
	const flat = sub(way, scaled(y, dot(way, y)));
	const x =
		length(flat) > 1e-3 ? unit(flat) : unit(cross(y, Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
	return [x, y, cross(x, y)];
}
