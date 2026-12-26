/**
 * A ring from above, as a drawing to edit: its outline, the outline's points,
 * a box to stretch and turn it by, and what a drag of each does. Places are
 * in pixels from the drawing's corner. Nothing here knows of a page.
 */

import { RAD } from "../../../../core/flow/along.js";
import { outlineAt, outlinePoints } from "../../../../core/flow/outline.js";
import { movePicked, ownOutline } from "../../../../core/flow/picked.js";
import type { FlowShape, OutlinePoint, RingsShape } from "../../../../core/flow/recipe.js";
import { drawnRing, type Parts, pickedOf, withOutline } from "./picking.js";
import { add, between, scaled } from "./strokes.js";

/** What of it is dragged: a point, a side or a corner of its box, its turn, how far in a star goes, or how round a square's corners are. */
export type OutlineGrip =
	| { k: "dot"; i: number }
	| { k: "wide" | "deep" | "both" | "turn" | "inner" | "corner" };
type Place = readonly [x: number, y: number];
export type PlacedGrip = OutlineGrip & { at: Place; sharp?: boolean };

export interface OutlineView {
	size: number;
	/** Pixels a stud is. */
	zoom: number;
	middle: Place;
	line: readonly Place[];
	/** Round the line. */
	box: readonly [left: number, top: number, right: number, bottom: number];
	grips: readonly PlacedGrip[];
}

const STEPS = 160;
/** How far off the line its box is, and the handle that turns it off that. */
const OFF = 9;
const STEM = 18;
/** The drawing's middle is a little low, for that handle. */
const LOW = 10;
const LEAST = 0.05;
const MOST = 1000;

/** The most points an outline has. */
export const DOTS_MOST = 40;

/** The ring `i` of `f` in a square `size` wide. `zoom`: as it was when a hand took hold of something, so that it does not change under it. */
export function outlineView(f: RingsShape, i: number, size: number, zoom?: number): OutlineView {
	const { rx, rz, o } = f.rings[i];
	const points = outlinePoints(o);
	const dots = ownOutline(o).pts ?? [];
	const [c, s] = [Math.cos((o?.rot ?? 0) * RAD), Math.sin((o?.rot ?? 0) * RAD)];
	const on = ({ x, z }: OutlinePoint): Place => [(x * c + z * s) * rx, (z * c - x * s) * rz];
	const far = Math.max(
		Math.max(rx, rz) * 1.5,
		...dots.map((q) => 1.32 * Math.max(...on(q).map(Math.abs))),
	);
	const per = zoom ?? size / 2 / far;
	const middle: Place = [size / 2, size / 2 + LOW];
	const at = (q: OutlinePoint): Place => {
		const [x, y] = on(q);
		return [middle[0] + x * per, middle[1] + y * per];
	};
	const spot = [0, 0];
	const line = Array.from({ length: STEPS + 1 }, (_, k) => {
		outlineAt(points, k / STEPS, spot);
		return at({ x: spot[0], z: spot[1] });
	});
	const [xs, ys] = [line.map(([x]) => x), line.map(([, y]) => y)];
	const [left, right] = [Math.min(...xs) - OFF, Math.max(...xs) + OFF];
	const [top, bottom] = [Math.min(...ys) - OFF, Math.max(...ys) + OFF];
	const grips: PlacedGrip[] = [
		{ k: "wide", at: [left, middle[1]] },
		{ k: "wide", at: [right, middle[1]] },
		{ k: "deep", at: [middle[0], top] },
		{ k: "deep", at: [middle[0], bottom] },
		{ k: "both", at: [left, top] },
		{ k: "both", at: [right, top] },
		{ k: "both", at: [left, bottom] },
		{ k: "both", at: [right, bottom] },
		{ k: "turn", at: [middle[0], top - STEM] },
		...dots.map((q, j) => ({ k: "dot" as const, i: j, at: at(q), sharp: !!q.sharp })),
	];
	if (o?.kind === "star" || o?.kind === "flower") grips.push({ k: "inner", at: at(points[1]) });
	if (o?.kind === "square") {
		const k = 1 - (o.corner ?? 0) * 0.5 - 0.04;
		grips.push({ k: "corner", at: at({ x: k, z: k }) });
	}
	return { size, zoom: per, middle, line, box: [left, top, right, bottom], grips };
}

/** What a press is on: the nearest grip, or how far round the line it is, 0 to 1; null for neither. */
export function outlinePress(
	{ grips, line }: OutlineView,
	x: number,
	y: number,
	finger: boolean,
): { grip: PlacedGrip } | { round: number } | null {
	let grip: PlacedGrip | null = null;
	let near = finger ? 26 : 16;
	for (const one of grips) {
		// Its points come before the box round it, and what is one of a kind before those.
		const first = one.k === "inner" || one.k === "corner" ? 5 : one.k === "dot" ? 3 : 0;
		const far = Math.hypot(one.at[0] - x, one.at[1] - y) - first;
		if (far >= near) continue;
		near = far;
		grip = one;
	}
	if (grip) return { grip };
	let round = -1;
	near = finger ? 20 : 11;
	line.forEach(([u, v], i) => {
		const far = Math.hypot(u - x, v - y);
		if (far >= near) return;
		near = far;
		round = i;
	});
	return round < 0 ? null : { round: (round % STEPS) / STEPS };
}

/** The points inside a box drawn from one place to another. */
export function dotsInside({ grips }: OutlineView, [a, b]: Place, [c, d]: Place): number[] {
	return grips.flatMap((one) => {
		if (one.k !== "dot") return [];
		const [x, y] = one.at;
		const across = x >= Math.min(a, c) && x <= Math.max(a, c);
		return across && y >= Math.min(b, d) && y <= Math.max(b, d) ? [one.i] : [];
	});
}

const DOT_STEP = 0.25;
const TURN_STEP = 15;

/**
 * `was` with `grip` of its ring, pressed at `from`, dragged to `to`. `at`:
 * what is picked, whose points all move with one of them; `reach`: and those
 * near them, in studs.
 */
export function outlineDragged(
	was: RingsShape,
	at: Parts,
	view: OutlineView,
	grip: PlacedGrip,
	from: Place,
	to: Place,
	{ reach = 0, snap = false }: { reach?: number; snap?: boolean } = {},
): FlowShape {
	const [ring] = at.parts;
	const { rx, rz, o } = was.rings[ring];
	const { zoom, middle } = view;
	// Where the grip itself goes: the press may have been beside it.
	const [dx, dy] = [
		to[0] + grip.at[0] - from[0] - middle[0],
		to[1] + grip.at[1] - from[1] - middle[1],
	];
	const [ox, oy] = [grip.at[0] - middle[0], grip.at[1] - middle[1]];
	const all = (change: (o: NonNullable<RingsShape["rings"][number]["o"]>) => object) =>
		withOutline(was, [ring], (one) => ({ ...one, ...change(one) }));
	switch (grip.k) {
		case "dot": {
			const picked = pickedOf(was, at);
			if (!picked) return was;
			const step = (v: number) => (snap ? Math.round(v / DOT_STEP) * DOT_STEP : v);
			const [x, y] = [step(dx / zoom) - ox / zoom, step(dy / zoom) - oy / zoom];
			// The ring may be drawn wider than it says, by a curve.
			const { axes, wide } = drawnRing(was, ring);
			const own = Math.max(...view.line.map(([u]) => u - middle[0])) / zoom;
			const k = own > 0 ? wide / own : 1;
			return movePicked(was, picked, add(scaled(axes[0], x * k), axes[2], y * k), reach);
		}
		case "inner":
		case "corner": {
			const turn = (o?.rot ?? 0) * RAD;
			const [u, v] = [dx / zoom / rx, dy / zoom / rz];
			const x = u * Math.cos(turn) - v * Math.sin(turn);
			const z = u * Math.sin(turn) + v * Math.cos(turn);
			if (grip.k === "inner") return all(() => ({ inner: between(Math.hypot(x, z), 0.08, 1.4) }));
			return all(() => ({ corner: between((1 - Math.max(x, z) - 0.02) * 2, 0, 0.95) }));
		}
		case "turn": {
			const by = Math.atan2(dx * oy - dy * ox, dx * ox + dy * oy) / RAD;
			const rot = (o?.rot ?? 0) + by;
			return all(() => ({ rot: snap ? Math.round(rot / TURN_STEP) * TURN_STEP : rot }));
		}
		default: {
			const times = (now: number, then: number) =>
				between(Math.abs(now) / Math.max(8, Math.abs(then)), 0.05, 8);
			const [w, d] = [times(dx, ox), times(dy, oy)];
			const both = (w + d) / 2;
			const across = grip.k === "wide" ? w : grip.k === "both" ? both : 1;
			const deep = grip.k === "deep" ? d : grip.k === "both" ? both : 1;
			return {
				...was,
				rings: was.rings.map((one, i) =>
					i === ring
						? {
								...one,
								rx: between(rx * across, LEAST, MOST),
								rz: between(rz * deep, LEAST, MOST),
							}
						: one,
				),
			};
		}
	}
}
