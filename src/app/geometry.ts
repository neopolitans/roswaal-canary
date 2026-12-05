/**
 * Canvas geometry.
 *
 * Node size and pin positions are computed from the graph rather than measured
 * from the DOM, so a wire can be routed to a node that has not rendered yet and
 * layout never depends on when React commits.
 */

import { codeFaceOf, codeFacePinY } from "../core/codeFace.js";
import type { Registry } from "../core/nodes/index.js";
import { execReach, pinCentreY, pinRow } from "../core/pinLayout.js";
import type { GraphNode } from "../core/schema.js";
import { NODE } from "./layers.js";

export interface Vec {
	x: number;
	y: number;
}

/**
 * Node sizing moved to `src/core/nodeBox.ts` when the compiler needed it too:
 * asking which nodes a comment is drawn around is a question about rectangles,
 * and `src/core` cannot import from here. Re-exported so every drawing module
 * still reaches for it in the place it always did.
 */
export {
	compactLabel,
	compactWidth,
	headerHeight,
	isCompact,
	isOperator,
	isReroute,
	nodeBounds,
	nodeHeight,
	nodeWidth,
	operatorLayoutOf,
	type Rect,
	rectContains,
	resolvePins,
} from "../core/nodeBox.js";

import {
	compactWidth,
	headerHeight,
	isCompact,
	isOperator,
	isReroute,
	nodeBounds,
	nodeWidth,
	operatorLayoutOf,
	type Rect,
	resolvePins,
} from "../core/nodeBox.js";

/** World position of a pin's connection point. */
export function pinPosition(
	node: GraphNode,
	registry: Registry,
	pinId: string,
	side: "in" | "out",
	wide = false,
): Vec | null {
	const def = registry.get(node.def);
	if (!def) return null;
	const { inputs, outputs } = resolvePins(def, node.config, node.literals);
	const list = side === "in" ? inputs : outputs;
	const index = list.findIndex((p) => p.id === pinId);
	if (index === -1) return null;

	// Both pins of a knot sit at its centre, so a wire passes straight through
	// it rather than jogging around a box.
	if (isReroute(def)) {
		return {
			x: node.x + NODE.rerouteSize / 2,
			y: node.y + NODE.rerouteSize / 2,
		};
	}

	// A capsule has one pin, on the right, halfway down.
	if (isCompact(def, node)) {
		return {
			x: node.x + compactWidth(def, node),
			y: node.y + NODE.compactHeight / 2,
		};
	}

	// A pill's inputs run down its left; its one result sits on the right, level
	// with the middle of the pill rather than with a row.
	if (isOperator(def, node)) {
		const layout = operatorLayoutOf(def, node.config, node.literals);
		return side === "in"
			? { x: node.x, y: node.y + layout.rowsTop + index * NODE.rowHeight + NODE.rowHeight / 2 }
			: { x: node.x + layout.width, y: node.y + layout.height / 2 };
	}
	const reach = list[index].kind === "exec" ? execReach(NODE) : 0;
	const head = headerHeight(def, node.config);
	// On a code face the body's pins sit level with the code's first line.
	const face = pinRow(list, index) >= 0 ? codeFaceOf(def, node, inputs, outputs) : undefined;
	return {
		x: side === "in" ? node.x - reach : node.x + nodeWidth(def, node, wide) + reach,
		y: node.y + (face ? codeFacePinY(head, face) : pinCentreY(list, index, head, NODE.rowHeight)),
	};
}

/**
 * How a wire is drawn between two pins.
 *
 * A preference rather than a property of the graph: it changes nothing about
 * what the graph means or what it compiles to, and two people sharing a
 * repository should not have to agree about it. People have modified other
 * node editors to get the two rigid styles before now, which is the argument
 * for having them here rather than making somebody fork this to get them.
 */
export type WireStyle = "curved" | "rigid" | "angular";

/**
 * Where a wire is allowed to bend, before any style is applied.
 *
 * The route for `rigid`, and for the wires `angular` has no straight line to
 * take — see `diagonal`, which is the rest of `angular`: a diagonal, not a
 * chamfered right angle.
 *
 * There is deliberately no obstacle avoidance. A router that dodged nodes would
 * reroute every wire in the graph whenever one node moved, and a wire that
 * takes a different path each time you nudge something is harder to follow than
 * one that crosses a node.
 */
function manhattan(from: Vec, to: Vec): Vec[] {
	const stub = NODE.wireStub;

	// The ordinary case: output on the left of its input. One vertical run,
	// halfway between them, so two wires between the same pair of columns do
	// not sit on top of each other's corners.
	//
	// Any forward gap counts, however short. Asking for two stubs' worth of room
	// would send nodes set closer than that round the backwards detour below — a
	// loop out and around, for a wire whose input is plainly to the right. The
	// vertical run just sits closer to both pins.
	if (to.x > from.x) {
		if (from.y === to.y) return [from, to];
		const midX = (from.x + to.x) / 2;
		return [from, { x: midX, y: from.y }, { x: midX, y: to.y }, to];
	}

	// Backwards — a loop, or a node dragged to the left of its source. The wire
	// has to leave rightwards and enter leftwards regardless, so it goes out,
	// along a lane, and back.
	const outX = from.x + stub;
	const inX = to.x - stub;
	// Two pins at the same height would put the lane straight through both
	// nodes and the whole detour would collapse onto one invisible line.
	const midY =
		Math.abs(to.y - from.y) < NODE.rowHeight ? from.y + NODE.wireBackstep : (from.y + to.y) / 2;

	return [
		from,
		{ x: outX, y: from.y },
		{ x: outX, y: midY },
		{ x: inX, y: midY },
		{ x: inX, y: to.y },
		to,
	];
}

/**
 * The angular route: out of the pin, one straight run, into the pin.
 *
 * A short horizontal stub at each end so the wire leaves and arrives level with
 * its pin — which is what makes it read as attached rather than as a line that
 * happens to end there — and a single straight segment between them. **Not a
 * chamfered right angle**, which is what this style drew for its first eleven
 * releases and is a different shape entirely: the diagonal is the whole line
 * rather than a corner treatment.
 *
 * The stub shrinks on a short hop so the two never overlap and send the middle
 * run backwards. Level pins get one straight line, because a stub either side
 * of a horizontal run is the same horizontal run with two extra points in it.
 *
 * A wire that has to go *backwards* keeps the Manhattan lane: there is no
 * straight line from a pin to something behind it that does not cross its own
 * node, so it goes out, along and back, with its corners cut.
 */
function diagonal(from: Vec, to: Vec): Vec[] {
	if (from.y === to.y) return [from, to];

	const stub = Math.min(NODE.wireStub, Math.max(0, (to.x - from.x) / 2));
	if (stub <= 0) return manhattan(from, to);

	return [from, { x: from.x + stub, y: from.y }, { x: to.x - stub, y: to.y }, to];
}

/**
 * A polyline, with each corner optionally cut at 45 degrees.
 *
 * `chamfer` of zero gives square corners; anything else gives the slope between
 * two axis-aligned runs. The cut is clamped to half of the shorter adjoining
 * segment, so a corner between two short runs shrinks its own chamfer rather
 * than overshooting into the next one and drawing a wire that doubles back.
 */
function polyline(points: Vec[], chamfer: number): string {
	const round = (n: number) => Math.round(n * 100) / 100;
	let d = `M ${round(points[0].x)} ${round(points[0].y)}`;

	for (let i = 1; i < points.length - 1; i++) {
		const prev = points[i - 1];
		const corner = points[i];
		const next = points[i + 1];

		const inLength = Math.hypot(corner.x - prev.x, corner.y - prev.y);
		const outLength = Math.hypot(next.x - corner.x, next.y - corner.y);
		const cut = Math.min(chamfer, inLength / 2, outLength / 2);

		if (cut <= 0) {
			d += ` L ${round(corner.x)} ${round(corner.y)}`;
			continue;
		}

		const back = {
			x: corner.x - ((corner.x - prev.x) / inLength) * cut,
			y: corner.y - ((corner.y - prev.y) / inLength) * cut,
		};
		const forward = {
			x: corner.x + ((next.x - corner.x) / outLength) * cut,
			y: corner.y + ((next.y - corner.y) / outLength) * cut,
		};
		d += ` L ${round(back.x)} ${round(back.y)} L ${round(forward.x)} ${round(forward.y)}`;
	}

	const end = points[points.length - 1];
	return `${d} L ${round(end.x)} ${round(end.y)}`;
}

/**
 * The path between two pins, in the developer's chosen style.
 *
 * `curved` is the default, and is what every caller that does not care gets —
 * the static docs site among them, which has no preferences to read. The Docs
 * window passes the reader's own style, so its pictures match their canvas.
 */
export function wirePath(from: Vec, to: Vec, style: WireStyle = "curved"): string {
	if (style === "curved") {
		// Slack grows with distance so short hops stay tight and long ones still
		// leave the pin horizontally instead of cutting across the node.
		const slack = Math.max(NODE.wireSlack, Math.abs(to.x - from.x) * 0.4);
		return `M ${from.x} ${from.y} C ${from.x + slack} ${from.y}, ${to.x - slack} ${to.y}, ${to.x} ${to.y}`;
	}
	if (style === "angular") {
		const route = diagonal(from, to);
		// A diagonal route turns twice and both turns are already soft; a route
		// that fell back to the lane is a right angle and wants its corners cut.
		return polyline(route, route.length > 4 ? NODE.wireChamfer : 0);
	}
	return polyline(manhattan(from, to), 0);
}

/**
 * A box every wire between these ends is drawn inside: the ends, a curve's
 * control points (the curve never leaves their hull), and `pad` for the
 * routes that turn and for the stroke. `null` with no wires.
 *
 * The wires' layer is sized to it. Drawn in a one-pixel box that overflowed,
 * Safari painted only the parts of them it judged that box to reach, and a
 * wire across a comment stopped short of its node.
 */
export function wireBounds(ends: readonly { a: Vec; b: Vec }[], pad = 160): Rect | null {
	if (ends.length === 0) return null;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const { a, b } of ends) {
		const slack = Math.max(NODE.wireSlack, Math.abs(b.x - a.x) * 0.4);
		minX = Math.min(minX, a.x, b.x, b.x - slack);
		maxX = Math.max(maxX, a.x, b.x, a.x + slack);
		minY = Math.min(minY, a.y, b.y);
		maxY = Math.max(maxY, a.y, b.y);
	}
	return {
		x: Math.floor(minX - pad),
		y: Math.floor(minY - pad),
		w: Math.ceil(maxX - minX + pad * 2),
		h: Math.ceil(maxY - minY + pad * 2),
	};
}

/**
 * Points along a wire as `wirePath` draws it, near enough to ask what it
 * passes under: the curve sampled, or a rigid route's corners. A chamfer is
 * left out; it cuts a corner by a few pixels.
 */
export function wireRoute(from: Vec, to: Vec, style: WireStyle = "curved"): Vec[] {
	if (style === "angular") return diagonal(from, to);
	if (style === "rigid") return manhattan(from, to);
	const slack = Math.max(NODE.wireSlack, Math.abs(to.x - from.x) * 0.4);
	const c1 = { x: from.x + slack, y: from.y };
	const c2 = { x: to.x - slack, y: to.y };
	const steps = 24;
	const points: Vec[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const u = 1 - t;
		const a = u * u * u;
		const b = 3 * u * u * t;
		const c = 3 * u * t * t;
		const d = t * t * t;
		points.push({
			x: a * from.x + b * c1.x + c * c2.x + d * to.x,
			y: a * from.y + b * c1.y + c * c2.y + d * to.y,
		});
	}
	return points;
}

/** The box a route's points are in, grown by `pad` on every side. */
export function routeBox(route: readonly Vec[], pad = 0): Rect {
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

/** Whether the segment from `p` to `q` enters `r` (Liang-Barsky clipping). */
export function segmentHitsRect(p: Vec, q: Vec, r: Rect): boolean {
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
			if (room < 0) return false;
			continue;
		}
		const t = room / toward;
		if (toward < 0) t0 = Math.max(t0, t);
		else t1 = Math.min(t1, t);
		if (t0 > t1) return false;
	}
	return true;
}

/**
 * How far round a node a wire that passes under it is cut back: sideways,
 * past where an execution pin's triangle ends and a little more; above and
 * below, a few pixels. A wire that ran on up to the node's edge came out of
 * it level with whatever pin was there, and read as wired to it.
 */
export const UNDERPASS = { x: execReach(NODE) + 6, y: 6 };

/**
 * The boxes, of `boxes`, a wire along `route` passes under, each grown by
 * `UNDERPASS` and with its index in `boxes`: what its mask cuts out of it.
 * `skip` holds the indices of the wire's own two nodes, which it is meant to
 * touch.
 */
export function underpasses(
	route: readonly Vec[],
	boxes: readonly Rect[],
	skip: ReadonlySet<number>,
): (Rect & { node: number })[] {
	if (route.length < 2) return [];
	const hull = routeBox(route);
	const out: (Rect & { node: number })[] = [];
	boxes.forEach((box, index) => {
		if (skip.has(index)) return;
		const grown = {
			node: index,
			x: box.x - UNDERPASS.x,
			y: box.y - UNDERPASS.y,
			w: box.w + UNDERPASS.x * 2,
			h: box.h + UNDERPASS.y * 2,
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
		for (let i = 1; i < route.length; i++) {
			if (segmentHitsRect(route[i - 1], route[i], grown)) {
				out.push(grown);
				return;
			}
		}
	});
	return out;
}

/**
 * The part of `area` none of `covers` is over: for each cover that overlaps
 * what is left, the side of it that scores best is kept, the part to its
 * left, right, above or below. By area unless `score` says otherwise; a fit
 * scores by the zoom the graph would get. A cover over the whole of what is
 * left is passed over, so there is always somewhere to put the graph.
 *
 * The biggest covers go first, the docks down the sides before a small
 * window, so a window in a corner does not decide which way the graph goes.
 */
export function clearOf(
	area: Rect,
	covers: readonly Rect[],
	score: (r: Rect) => number = (r) => r.w * r.h,
): Rect {
	let free = area;
	const biggestFirst = [...covers].sort((p, q) => q.w * q.h - p.w * p.h);
	for (const cover of biggestFirst) {
		if (!rectsIntersect(free, cover)) continue;
		const right = free.x + free.w;
		const bottom = free.y + free.h;
		const sides: Rect[] = [
			{ x: free.x, y: free.y, w: cover.x - free.x, h: free.h },
			{ x: cover.x + cover.w, y: free.y, w: right - (cover.x + cover.w), h: free.h },
			{ x: free.x, y: free.y, w: free.w, h: cover.y - free.y },
			{ x: free.x, y: cover.y + cover.h, w: free.w, h: bottom - (cover.y + cover.h) },
		].filter((r) => r.w > 0 && r.h > 0);
		if (sides.length === 0) continue;
		free = sides.reduce((best, r) => (score(r) > score(best) ? r : best));
	}
	return free;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
	return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Normalises a drag between two points into a positive-extent rectangle. */
export function rectFromPoints(a: Vec, b: Vec): Rect {
	return {
		x: Math.min(a.x, b.x),
		y: Math.min(a.y, b.y),
		w: Math.abs(a.x - b.x),
		h: Math.abs(a.y - b.y),
	};
}

export interface View {
	x: number;
	y: number;
	zoom: number;
}

/**
 * The box a graph's drawing takes in the world: its nodes, the execution pins
 * hung off their sides, and its comments. Null for a graph with neither.
 */
export function graphExtent(
	nodes: readonly GraphNode[],
	comments: readonly Rect[],
	registry: Registry,
	wide = false,
): Rect | null {
	const reach = execReach(NODE);
	const boxes = [
		...nodes.map((node) => {
			const r = nodeBounds(node, registry, wide);
			return { x: r.x - reach, y: r.y, w: r.w + reach * 2, h: r.h };
		}),
		...comments.map(({ x, y, w, h }) => ({ x, y, w, h })),
	];
	if (boxes.length === 0) return null;
	const corners = boxes.flatMap((r) => [
		{ x: r.x, y: r.y },
		{ x: r.x + r.w, y: r.y + r.h },
	]);
	return routeBox(corners);
}

/**
 * The view that shows `extent` whole and centred in `free`, a box in the
 * canvas's own pixels: zoomed out as far as it takes, between `min` and
 * `max`, and never in past 100%.
 */
export function fitView(free: Rect, extent: Rect, zoom: { min: number; max: number }): View {
	const fits = Math.min(free.w / Math.max(1, extent.w), free.h / Math.max(1, extent.h), 1);
	const z = Math.min(zoom.max, Math.max(zoom.min, fits));
	return {
		x: free.x + (free.w - extent.w * z) / 2 - extent.x * z,
		y: free.y + (free.h - extent.h * z) / 2 - extent.y * z,
		zoom: z,
	};
}

/**
 * The view that puts `corner`, a graph's top-left in the world, at `free`'s
 * top-left at `zoom`: where a graph just made opens, its Script Start in
 * sight rather than under the Project card.
 */
export function startView(free: Rect, corner: Vec, zoom: number): View {
	return { x: free.x - corner.x * zoom, y: free.y - corner.y * zoom, zoom };
}

export function screenToWorld(view: View, sx: number, sy: number): Vec {
	return { x: (sx - view.x) / view.zoom, y: (sy - view.y) / view.zoom };
}

export function worldToScreen(view: View, wx: number, wy: number): Vec {
	return { x: wx * view.zoom + view.x, y: wy * view.zoom + view.y };
}
