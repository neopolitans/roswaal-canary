/**
 * A wire that passes under a node which is not one of its ends.
 *
 * Wires are drawn under the nodes, so one crossing a node used to come out of
 * its far side level with whatever pin was there, and read as wired to it.
 * Cutting a gap round the node was not enough: in the Collections example a
 * wire re-emerged from Sequence exactly at the height of its Then 1 pin, and
 * a line that stops at one side of a node and starts again at the other still
 * reads as joined to the pin it starts beside.
 *
 * So the hidden stretch is drawn over the node instead, faint and dashed in
 * the wire's own colour: the eye follows the wire across, and a dashed line
 * that fades out before the node's edge plainly does not start at a pin.
 * Round the node's edges, where pins hang, the wire is left out altogether.
 *
 * In core, beside `pinLayout.ts`, because the canvas and the documentation's
 * drawn graphs both draw it, and `src/core` cannot import from `src/app`.
 */

import type { Rect } from "./nodeBox.js";
import { NODE } from "./nodeMetrics.js";
import { execOuter, type PinGeometry } from "./pinLayout.js";

interface Point {
	x: number;
	y: number;
}

/**
 * How far round a node a wire that passes under it is cut back. Sideways,
 * past the whole of an execution pin's triangle and a few pixels more, so the
 * solid wire never touches an arrowhead; above and below, where no pin
 * hangs, a few pixels.
 */
export function underpassOf(g: PinGeometry): { x: number; y: number } {
	return { x: execOuter(g) + 4, y: 6 };
}

export const UNDERPASS = underpassOf(NODE);

/**
 * How far inside a node's edges the faint stretch starts. Sideways, clear of
 * a data pin's dot (balanced on the edge, five pixels in) with air to spare,
 * so the dashes begin in the body rather than at a pin; above and below, just
 * enough that the dashes do not run into the border and seem to join it.
 */
export const UNDERPASS_INSET = { x: 12, y: 4 };

/**
 * How the faint stretch over a node is drawn. Dashed, so it is not a wire a
 * pin could have; faint, so the node's own text stays readable through it. In
 * world units, so it scales with the wire it continues.
 */
export const UNDERPASS_STROKE = { dash: "6 5", opacity: 0.45 };

/** The box a route's points are in, grown by `pad` on every side. */
export function routeBox(route: readonly Point[], pad = 0): Rect {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const p of route) {
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}
	return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

/**
 * How far in from a node's top and bottom no pin reaches, less two pixels of
 * air: above the header's flow arrows (centred on the header, `pinSlot` tall)
 * and below the last row's pins (a footer under them). A wire that stays in
 * these bands while over a node is at no pin's height, so the card alone
 * hides it, and it is not cut: it runs into the node's corner and on behind
 * it. Cut, it lost the 30 pixels the sides need either side of the node, and
 * was too near the edge for the faint stretch, so it vanished well short of
 * the node with nothing over it (the author, 10 Dec 2026).
 */
export const EDGE_BAND = {
	top: NODE.headerHeight / 2 - NODE.pinSlot / 2 - 2,
	bottom: NODE.footer + NODE.rowHeight / 2 - NODE.pinSlot / 2 - 2,
};

/** The part of the segment from `p` to `q` inside `r`, as [t0, t1] along it; null where it misses (Liang-Barsky). */
function segmentInRect(p: Point, q: Point, r: Rect): [number, number] | null {
	const dx = q.x - p.x;
	const dy = q.y - p.y;
	let t0 = 0;
	let t1 = 1;
	const edges: [number, number][] = [
		[-dx, p.x - r.x],
		[dx, r.x + r.w - p.x],
		[-dy, p.y - r.y],
		[dy, r.y + r.h - p.y],
	];
	for (const [toward, room] of edges) {
		if (toward === 0) {
			if (room < 0) return null;
			continue;
		}
		const t = room / toward;
		if (toward < 0) t0 = Math.max(t0, t);
		else t1 = Math.min(t1, t);
		if (t0 > t1) return null;
	}
	return [t0, t1];
}

/** Whether the segment from `p` to `q` enters `r`. */
export function segmentHitsRect(p: Point, q: Point, r: Rect): boolean {
	return segmentInRect(p, q, r) !== null;
}

/** Whether a route, wherever it is over `box`, keeps to its top or bottom band (`EDGE_BAND`). */
function onlyAlongEdge(route: readonly Point[], box: Rect): boolean {
	let top = Number.POSITIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (let i = 1; i < route.length; i++) {
		const p = route[i - 1];
		const q = route[i];
		const inside = segmentInRect(p, q, box);
		if (!inside) continue;
		for (const t of inside) {
			const y = p.y + (q.y - p.y) * t;
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
	}
	if (top > bottom) return false;
	// A knot or a capsule is all pins; a header alone has its arrows level with its middle.
	if (box.h < NODE.headerHeight) return false;
	const rows = box.h >= NODE.headerHeight + NODE.rowHeight;
	return bottom <= box.y + EDGE_BAND.top || (rows && top >= box.y + box.h - EDGE_BAND.bottom);
}

/** One node a wire passes under. */
export interface Underpass extends Rect {
	/** Its index in the boxes asked about. */
	node: number;
	/**
	 * Where the faint stretch shows: the node's box drawn in by
	 * `UNDERPASS_INSET`. Null for a node too small to leave any, a reroute
	 * knot, where the gap alone says it.
	 */
	inner: Rect | null;
}

/**
 * The boxes, of `boxes`, a wire along `route` passes under. Each is the node
 * grown by `pass` (the gap the solid wire is cut back to, by `UNDERPASS`), with
 * its index in `boxes` and the part of it the faint stretch is drawn over.
 * `skip` holds the indices of the wire's own two nodes, which it is meant to
 * touch.
 *
 * Only a wire that crosses the node itself is cut. One that merely runs past
 * within the gap was cut too at first, and on the landing page's graph that
 * took the end off the wire into Print, which curls past Concatenate's edge
 * on its way in, arrowhead and all (6 Dec 2026).
 */
export function underpasses(
	route: readonly Point[],
	boxes: readonly Rect[],
	skip: ReadonlySet<number>,
	pass: { x: number; y: number } = UNDERPASS,
): Underpass[] {
	if (route.length < 2) return [];
	const hull = routeBox(route);
	const out: Underpass[] = [];
	boxes.forEach((box, index) => {
		if (skip.has(index)) return;
		const grown = {
			x: box.x - pass.x,
			y: box.y - pass.y,
			w: box.w + pass.x * 2,
			h: box.h + pass.y * 2,
		};
		// Most wires are nowhere near most nodes: the route's own box first.
		if (
			hull.x > grown.x + grown.w ||
			hull.x + hull.w < grown.x ||
			hull.y > grown.y + grown.h ||
			hull.y + hull.h < grown.y
		) {
			return;
		}
		// Along the top or bottom, at no pin's height: the card hides it, uncut.
		if (onlyAlongEdge(route, box)) return;
		for (let i = 1; i < route.length; i++) {
			if (segmentHitsRect(route[i - 1], route[i], box)) {
				const w = box.w - UNDERPASS_INSET.x * 2;
				const h = box.h - UNDERPASS_INSET.y * 2;
				const inner =
					w > 0 && h > 0
						? { x: box.x + UNDERPASS_INSET.x, y: box.y + UNDERPASS_INSET.y, w, h }
						: null;
				out.push({ node: index, ...grown, inner });
				return;
			}
		}
	});
	return out;
}
