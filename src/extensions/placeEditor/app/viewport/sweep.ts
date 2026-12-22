/**
 * How far a Rotate ring has turned, shown while it is dragged: a wedge from
 * the ring's middle out to the ring, from the angle the drag began at to the
 * angle it shows now (the snapped one), the way it turned. Past a full turn
 * the turns lie over each other, a whole disc for each full turn and the
 * wedge of what is left on top, so each turn more reads denser; at most
 * SWEEP_MOST_LAYERS are laid, so it never goes solid.
 *
 * A ring read on screen near edge on (`screenAngle`) turns by the angle read
 * there; its wedge still lies in the ring's plane, from the point on the ring
 * nearest the press (`ringAngleNear`), so it is drawn where the ring is.
 *
 * Drawn over the view as an SVG overlay, as the pivot's mark is: the handles
 * draw in front of everything, so an overlay sits as they do, the same in
 * WebGPU and WebGL2, and costs a few dozen points a move.
 */

import { ringPlane } from "./handleDrag.js";

type V = readonly number[];

/** Each layer's opacity. */
export const SWEEP_ALPHA = 0.24;
/** The most layers laid over each other: about 0.67 opaque where all are. */
export const SWEEP_MOST_LAYERS = 4;
/** Segments to a full turn. */
const SEGMENTS = 64;

/** One layer: `span` radians from `from`, signed the way it turned. */
export interface SweepLayer {
	from: number;
	span: number;
}

/** The layers for a turn of `angle` radians from `from`: whole turns first, then what is left. */
export function sweepLayers(
	from: number,
	angle: number,
	most = SWEEP_MOST_LAYERS,
): { turns: number; layers: SweepLayer[] } {
	const turn = 2 * Math.PI;
	const size = Math.abs(angle);
	if (!(size > 1e-9)) return { turns: 0, layers: [] };
	const sign = angle < 0 ? -1 : 1;
	// A hair under a whole turn's multiple counts as that turn: snapped steps land on it.
	const turns = Math.floor(size / turn + 1e-9);
	const left = Math.max(0, size - turns * turn);
	const layers: SweepLayer[] = [];
	for (let k = 0; k < turns; k++) layers.push({ from, span: sign * turn });
	if (left > 1e-9) layers.push({ from, span: sign * left });
	// The densest it goes: the earliest whole turns dropped past `most`.
	return { turns, layers: layers.slice(Math.max(0, layers.length - most)) };
}

/** How opaque `layers` laid over each other are where all of them lie. */
export function sweepDensity(layers: number, alpha = SWEEP_ALPHA): number {
	return 1 - (1 - alpha) ** layers;
}

/**
 * A layer's outline in the world: the ring's middle, then points round the
 * ring of `radius` about unit `axis` through `centre`, from `layer.from` by
 * `layer.span`, in `ringPlane`'s angles (where `ringAngle` reads them).
 */
export function wedgePoints(centre: V, axis: V, radius: number, layer: SweepLayer): number[][] {
	const [u, v] = ringPlane(axis);
	const steps = Math.max(2, Math.ceil((SEGMENTS * Math.abs(layer.span)) / (2 * Math.PI)));
	const out = [[...centre]];
	for (let i = 0; i <= steps; i++) {
		const t = layer.from + (layer.span * i) / steps;
		const c = Math.cos(t) * radius;
		const s = Math.sin(t) * radius;
		out.push([0, 1, 2].map((a) => centre[a] + u[a] * c + v[a] * s));
	}
	return out;
}

/**
 * The angle round the ring (in `ringPlane`'s angles) of the point on it that
 * falls nearest `x`, `y` on screen, `project` putting a world point there:
 * where the wedge of a ring read on screen near edge on starts, as its own
 * angle there is not read from the ring's plane. Null where none is on screen.
 */
export function ringAngleNear(
	project: (p: number[]) => readonly number[] | null,
	centre: V,
	axis: V,
	radius: number,
	x: number,
	y: number,
): number | null {
	const [u, v] = ringPlane(axis);
	let best: number | null = null;
	let near = Number.POSITIVE_INFINITY;
	for (let i = 0; i < SEGMENTS; i++) {
		const t = (i / SEGMENTS) * 2 * Math.PI;
		const at = project(
			[0, 1, 2].map((a) => centre[a] + (u[a] * Math.cos(t) + v[a] * Math.sin(t)) * radius),
		);
		if (!at) continue;
		const d = Math.hypot(at[0] - x, at[1] - y);
		if (d < near) {
			near = d;
			best = t;
		}
	}
	return best;
}
