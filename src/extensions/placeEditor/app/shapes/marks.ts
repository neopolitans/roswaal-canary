/**
 * What is drawn over the view while a sculpture is edited: the line through
 * its points or its rings, a mark at each, the reach, and a line drawn round
 * several. A canvas over the view's own, there only while it has something on
 * it; drawn again with each frame, as the camera moves under it.
 *
 * It remembers where on the screen each mark was drawn, for a press to find.
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";
import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import type { ViewShot } from "../viewport/marquee.js";
import { edgePlace, type Grip, sameGrip } from "./grips.js";
import { DARK, Overlay, type SheetSeen, type Tell } from "./overlay.js";
import {
	drawnRing,
	isDabs,
	isLined,
	type Low,
	linesOf,
	lineThrough,
	lowsOf,
	type Parts,
	seenPlaces,
	shownPoints,
	type Target,
} from "./picking.js";
import { unit, type V3 } from "./strokes.js";

/** What of a sculpture is marked. */
export interface Marked {
	shape: FlowShape | null;
	at: Parts;
	target: Target | null;
	/** What is within it follows, in studs; 0 for none. */
	reach: number;
	/** Each point of a line is marked, and not only those that matter. */
	every: boolean;
	hot: Grip | null;
	/** One of the marks is being dragged: the others stand back. */
	held: boolean;
	/** The line drawn round some of them, in CSS pixels from the canvas's corner. */
	round: readonly (readonly [number, number])[] | null;
	back: V3;
	/** The shape picked in another tool, and the one under the pointer: their lines, and no marks. */
	lines: { picked?: FlowShape; over?: FlowShape };
	/** What an undo or a redo was of, whether it is gone now, and how much is left of its moment, 1 to 0. */
	flash: { shapes: readonly FlowShape[]; gone: boolean; left: number } | null;
	/** The grid, round the hand. */
	grid: SheetSeen | null;
	/** How full the ring round a pen kept still is, 0 to 1; `wide`: round a finger. */
	still: { x: number; y: number; full: number; wide: boolean } | null;
	/** The rubber: where it is from the canvas's corner, and half of how far across. And the shapes that go once it is lifted. */
	rub: { x: number; y: number; r: number } | null;
	lit: readonly FlowShape[];
	/** The points a clean shape is changed by, and which of them is held. */
	spots: { at: readonly V3[]; held: number } | null;
	/** What a press on a place does, said there. */
	tells: readonly Tell[];
	/** The sketched line that a tap follows: see followSketch.ts. */
	followed: { line: readonly V3[]; details: readonly (readonly V3[])[] } | null;
}

const EDGE = "#0b0d11";
/** Words a mark's place on the screen takes, and the most there are: 256 points, or 64 rings and an outline's 64. */
const PLACE = 2;
/** Points of a line nearer on the screen than this, in pixels, are not all marked. */
const APART = 15;
const MOST = 640;
/** A line that hangs has no mark to pull it by where it is no longer than so many pixels from what holds it to what holds it. */
const LEAST_SPAN = 60;
/** The plus beyond an end: how far off that, how large, how much of the line says which way it leaves, and how far it keeps from the edge, all in pixels. */
const MORE = { off: 44, size: 8, back: 24, edge: 22 };

export class Marks extends Overlay {
	/** Where each grip was drawn, and which it is. */
	private readonly places = new Float64Array(MOST * PLACE);
	private readonly grips: Grip[] = [];
	private count = 0;
	/** The line through the points, where it was drawn. */
	private line: { x: Float64Array; y: Float64Array; n: number } = {
		x: new Float64Array(0),
		y: new Float64Array(0),
		n: 0,
	};

	/** Draws them over `view`, the canvas the place is drawn on, or takes them away. */
	draw(view: HTMLElement | null, shot: ViewShot | null, what: Marked | null): void {
		this.count = 0;
		this.line.n = 0;
		const { picked, over } = what?.lines ?? {};
		if (!view || !shot || !what) return this.clear();
		const { shape, round, flash, still, spots, rub, lit, grid, tells, followed } = what;
		if (
			!(
				grid ||
				shape ||
				round ||
				flash ||
				still ||
				spots ||
				picked ||
				over ||
				rub ||
				lit.length ||
				followed ||
				tells.length
			)
		)
			return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (grid) this.drawSheet(pen, shot, grid);
		if (over && over !== picked) this.drawLines(pen, [over], 0.6, 2.4);
		if (picked) this.drawLines(pen, [picked], 1, 2.6);
		if (shape && what.target) this.drawShape(pen, shape, what.target, what);
		if (round) this.drawRound(pen, round);
		if (flash) this.drawGlow(pen, { ...flash, lines: flash.shapes.flatMap(linesOf) });
		if (spots) this.drawSpots(pen, spots);
		if (followed) this.drawFollowed(pen, followed);
		for (const tell of tells) this.drawTell(pen, tell);
		if (still) this.drawStill(pen, still);
		if (lit.length > 0) this.drawGlow(pen, { lines: lit.flatMap(linesOf), gone: true, left: 1 });
		if (rub) this.drawRubber(pen, rub);
	}

	private drawSpots(
		pen: CanvasRenderingContext2D,
		{ at, held }: NonNullable<Marked["spots"]>,
	): void {
		const own = gizmoCss(shownGizmos().first);
		at.forEach((p, i) => {
			if (!this.put(p)) return;
			pen.beginPath();
			pen.arc(this.spot[0], this.spot[1], i === held ? 10 : 8, 0, Math.PI * 2);
			pen.fillStyle = i === held ? "#fff" : own;
			pen.fill();
			pen.lineWidth = 2.6;
			pen.strokeStyle = EDGE;
			pen.stroke();
		});
	}

	/** Nothing to draw: gone from the view, and nothing there to press. */
	none(): void {
		this.count = 0;
		this.line.n = 0;
		this.clear();
	}

	/** The mark within `reach` of a point of the view, and how far off it is. */
	at(x: number, y: number, reach: number): { grip: Grip; far: number } | null {
		let best: { grip: Grip; far: number } | null = null;
		for (let i = 0; i < this.count; i++) {
			const far = Math.hypot(this.places[i * PLACE] - x, this.places[i * PLACE + 1] - y);
			// The last drawn is the one seen, where two are as near.
			if (far < reach && (!best || far <= best.far)) best = { grip: this.grips[i], far };
		}
		return best;
	}

	/** How far the line through the points is from a point of the view, in pixels. */
	lineOff(x: number, y: number): number {
		const { line } = this;
		let near = Number.POSITIVE_INFINITY;
		for (let i = 0; i < line.n; i++) {
			const far = Math.hypot(line.x[i] - x, line.y[i] - y);
			if (far < near) near = far;
		}
		return near;
	}

	/** The place of `lineThrough` within `reach` of a point of the view, its two ends left out; -1 for none. */
	lineAt(x: number, y: number, reach: number): number {
		const { line } = this;
		let best = -1;
		let near = reach;
		for (let i = 1; i < line.n - 1; i++) {
			const far = Math.hypot(line.x[i] - x, line.y[i] - y);
			if (far < near) {
				near = far;
				best = i;
			}
		}
		return best;
	}

	private stroke(pen: CanvasRenderingContext2D, colour: string, wide: number): void {
		pen.lineWidth = wide + 3;
		pen.strokeStyle = DARK;
		pen.stroke();
		pen.lineWidth = wide;
		pen.strokeStyle = colour;
		pen.stroke();
	}

	private run(
		pen: CanvasRenderingContext2D,
		places: readonly V3[],
		colour: string,
		wide: number,
		closed: boolean,
		keep = false,
	): void {
		const { spot, line } = this;
		if (keep && line.x.length < places.length) {
			line.x = new Float64Array(places.length * 2);
			line.y = new Float64Array(places.length * 2);
		}
		pen.beginPath();
		let on = false;
		for (let i = 0; i < places.length; i++) {
			const seen = this.put(places[i]);
			if (keep) {
				line.x[i] = seen ? spot[0] : Number.NaN;
				line.y[i] = seen ? spot[1] : Number.NaN;
			}
			if (seen && on) pen.lineTo(spot[0], spot[1]);
			else if (seen) pen.moveTo(spot[0], spot[1]);
			on = seen;
		}
		if (keep) line.n = places.length;
		if (closed) pen.closePath();
		this.stroke(pen, colour, wide);
	}

	/** A mark at `p` that a press finds as `grip`: round, or square where it is a corner or a ring's middle. */
	private mark(
		pen: CanvasRenderingContext2D,
		p: V3,
		grip: Grip,
		{ colour, size, square, on, hot }: MarkLook,
	): void {
		if (!this.put(p) || this.count >= MOST) return;
		const [x, y] = this.spot;
		this.places[this.count * PLACE] = x;
		this.places[this.count * PLACE + 1] = y;
		this.grips[this.count++] = grip;
		const r = size + (hot ? 2.5 : 0);
		pen.beginPath();
		if (square) pen.rect(x - r, y - r, r * 2, r * 2);
		else pen.arc(x, y, r, 0, 7);
		pen.fillStyle = on || hot ? "#fff" : colour;
		pen.fill();
		pen.lineWidth = on ? 3.5 : 2.4;
		pen.strokeStyle = on ? colour : EDGE;
		pen.stroke();
	}

	private drawShape(
		pen: CanvasRenderingContext2D,
		f: FlowShape,
		target: Target,
		{ at, reach, every, hot, held, back }: Marked,
	): void {
		const palette = shownGizmos();
		const own = gizmoCss(palette.first);
		const wide = gizmoCss(palette.selection);
		const is = (grip: Grip) => hot !== null && hot.kind === grip.kind && sameGrip(hot, grip);
		if (isLined(f)) {
			// Of patches there is no line, to see or to take hold of.
			this.run(pen, isDabs(f) ? [] : lineThrough(f), own, 2.2, false, true);
			const last = f.pts.length - 1;
			let [lx, ly] = [Number.NaN, Number.NaN];
			const places = seenPlaces(f);
			for (const i of shownPoints(f, every, at.parts)) {
				const p = places[i];
				const grip: Grip = { kind: "mark", mark: { k: "point", i } };
				const on = at.parts.includes(i);
				// Too near the last one to be told from it, or pressed: there from nearer.
				if (!this.put(p)) continue;
				const [x, y] = this.spot;
				if (!on && i > 0 && i < last && Math.hypot(x - lx, y - ly) < APART) continue;
				[lx, ly] = [x, y];
				const q = f.pts[i];
				this.mark(pen, p, grip, {
					colour: own,
					size: on ? 9 : 7.5,
					square: "sharp" in q && !!q.sharp,
					on,
					hot: is(grip),
				});
			}
			if (f.type === "path" && !f.closed && !f.dabs && !held)
				for (const before of [true, false])
					this.drawMore(pen, f, before, is({ kind: "more", before }));
			for (const low of lowsOf(f)) {
				if (this.pixelsOf(low) < LEAST_SPAN) continue;
				const grip: Grip = { kind: "sag", at: low.at };
				this.drawPull(pen, low.p, wide);
				this.mark(pen, low.p, grip, {
					colour: wide,
					size: 7.5,
					square: false,
					on: false,
					hot: is(grip),
				});
			}
		}
		if (f.type === "rings")
			f.rings.forEach((ring, i) => {
				const on = at.parts.includes(i);
				const drawn = drawnRing(f, i);
				this.run(pen, drawn.line, on ? "#fff" : own, on ? 3 : 2, true);
				const middle: Grip = { kind: "mark", mark: { k: "ring", i } };
				this.mark(pen, drawn.middle, middle, {
					colour: own,
					size: on ? 8 : 6.5,
					square: true,
					on,
					hot: is(middle),
				});
				// The ring's own points, once it is picked alone; its two edges then stand a little off it.
				const alone = on && at.parts.length === 1;
				if (alone)
					drawn.spots.forEach((p, j) => {
						const grip: Grip = { kind: "mark", mark: { k: "dot", i, j } };
						const picked = at.dots.includes(j);
						this.mark(pen, p, grip, {
							colour: own,
							size: picked ? 7.5 : 5,
							square: ring.o?.pts ? !!ring.o.pts[j]?.sharp : ring.o?.kind === "square",
							on: picked,
							hot: is(grip),
						});
					});
				if (at.dots.length > 0) return;
				for (const axis of [0, 2] as const) {
					const grip: Grip = { kind: "edge", ring: i, axis };
					const off = alone ? this.pixels(drawn.middle, 24) : 0;
					if (alone)
						this.run(
							pen,
							[edgePlace(f, i, axis, back, 0), edgePlace(f, i, axis, back, off)],
							wide,
							2,
							false,
						);
					this.mark(pen, edgePlace(f, i, axis, back, off), grip, {
						colour: wide,
						size: alone ? 8 : 5.5,
						square: false,
						on: false,
						hot: is(grip),
					});
				}
			});
		if (reach > 0 && target.level !== "shape" && !(held && hot?.kind === "mark"))
			this.drawReach(pen, target.at, reach, is({ kind: "reach" }));
	}

	/** Beyond an end of the line a plus, on a stalk from it: no point, and pressed or dragged from the line goes on there. */
	private drawMore(
		pen: CanvasRenderingContext2D,
		f: Extract<FlowShape, { type: "path" }>,
		before: boolean,
		hot: boolean,
	): void {
		const line = lineThrough(f);
		const last = line.length - 1;
		if (last < 1 || this.count >= MOST || !this.put(line[before ? 0 : last])) return;
		const [x, y] = this.spot;
		// The way it leaves by, as it is seen: from far enough back in it to be one.
		let [dx, dy] = [before ? -1 : 1, 0];
		for (let i = 1; i <= last; i++) {
			if (!this.put(line[before ? i : last - i])) continue;
			const [u, v] = [x - this.spot[0], y - this.spot[1]];
			const far = Math.hypot(u, v);
			if (far < MORE.back && i < last) continue;
			if (far > 1) [dx, dy] = [u / far, v / far];
			break;
		}
		const { width, height, left = 0, top = 0 } = this.shot as ViewShot;
		const inside = (v: number, low: number, high: number) =>
			Math.max(low + MORE.edge, Math.min(high - MORE.edge, v));
		const at = [
			inside(x + dx * MORE.off, left, left + width),
			inside(y + dy * MORE.off, top, top + height),
		];
		this.places[this.count * PLACE] = at[0];
		this.places[this.count * PLACE + 1] = at[1];
		this.grips[this.count++] = { kind: "more", before };
		const r = MORE.size + (hot ? 2 : 0);
		pen.beginPath();
		pen.setLineDash([4, 4]);
		pen.moveTo(x + dx * 12, y + dy * 12);
		pen.lineTo(at[0] - dx * (r + 5), at[1] - dy * (r + 5));
		this.stroke(pen, "#fff", 1.6);
		pen.setLineDash([]);
		pen.beginPath();
		pen.moveTo(at[0] - r, at[1]);
		pen.lineTo(at[0] + r, at[1]);
		pen.moveTo(at[0], at[1] - r);
		pen.lineTo(at[0], at[1] + r);
		this.stroke(pen, hot ? gizmoCss(shownGizmos().first) : "#fff", hot ? 5 : 4);
		if (hot) this.drawSaid(pen, "Go on from here", at[0] + r + 14, at[1]);
	}

	/** How long the stretch a line hangs over is on the screen. */
	private pixelsOf({ p, deep }: Low): number {
		return deep / (this.pixels(p, 1) || 1);
	}
	/** Two small arrows over and under a mark: it is pulled up or down. */
	private drawPull(pen: CanvasRenderingContext2D, p: V3, colour: string): void {
		if (!this.put(p)) return;
		const [x, y] = this.spot;
		pen.beginPath();
		for (const way of [-1, 1]) {
			pen.moveTo(x - 5, y + way * 13);
			pen.lineTo(x, y + way * 18);
			pen.lineTo(x + 5, y + way * 13);
		}
		this.stroke(pen, colour, 2.2);
	}

	/** How many studs `n` pixels are where `p` is. */
	private pixels(p: V3, n: number): number {
		const { eye, forward, tan, height } = this.shot as ViewShot;
		const deep =
			(p[0] - eye[0]) * forward[0] + (p[1] - eye[1]) * forward[1] + (p[2] - eye[2]) * forward[2];
		return (Math.max(0, deep) * 2 * tan * n) / height;
	}

	private drawReach(pen: CanvasRenderingContext2D, p: V3, reach: number, hot: boolean): void {
		if (!this.put(p)) return;
		const [x, y] = this.spot;
		const r = reach / (this.pixels(p, 1) || 1);
		pen.beginPath();
		pen.arc(x, y, r, 0, 7);
		pen.setLineDash([6, 6]);
		pen.lineWidth = hot ? 2.6 : 1.8;
		pen.strokeStyle = "rgb(207 230 255 / 0.75)";
		pen.stroke();
		pen.setLineDash([]);
		// Down and to the right, where no arrow of a level shape goes.
		const { right, up } = this.shot as ViewShot;
		const way = unit([right[0] - up[0], right[1] - up[1], right[2] - up[2]]);
		const at: V3 = [p[0] + way[0] * reach, p[1] + way[1] * reach, p[2] + way[2] * reach];
		this.mark(
			pen,
			at,
			{ kind: "reach" },
			{
				colour: "rgb(207 230 255)",
				size: 7,
				square: false,
				on: false,
				hot,
			},
		);
	}

	/** The lines of `shapes`, with no marks: a press finds those of the shape edited alone. */
	private drawLines(
		pen: CanvasRenderingContext2D,
		shapes: readonly FlowShape[],
		alpha: number,
		wide: number,
	): void {
		pen.globalAlpha = alpha;
		const colour = gizmoCss(shownGizmos().selection);
		for (const f of shapes) for (const line of linesOf(f)) this.run(pen, line, colour, wide, false);
		pen.globalAlpha = 1;
	}

	private drawRound(
		pen: CanvasRenderingContext2D,
		round: readonly (readonly [number, number])[],
	): void {
		pen.beginPath();
		round.forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
		pen.closePath();
		pen.fillStyle = "rgb(106 169 224 / 0.14)";
		pen.fill();
		pen.lineWidth = 2;
		pen.setLineDash([7, 5]);
		pen.strokeStyle = "rgb(207 230 255)";
		pen.stroke();
		pen.setLineDash([]);
	}
}

interface MarkLook {
	colour: string;
	size: number;
	square: boolean;
	on: boolean;
	hot: boolean;
}
