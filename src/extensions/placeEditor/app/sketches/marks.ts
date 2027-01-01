/** What is drawn over the view while it is sketched in: the flat a line in the air lies on and what it begins and ends on, the ring under a pen, the one that fills while it is kept still, and the light of an undo. */

import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import type { GripLine } from "../shapes/grips.js";
import { DARK, Overlay, type SheetSeen } from "../shapes/overlay.js";
import { add, cross, dot, sub, unit, type V3 } from "../shapes/strokes.js";
import type { ViewShot } from "../viewport/marquee.js";
import type { DraftSeen } from "./draft.js";
import { drawDraft } from "./draftMarks.js";
import type { EditSeen } from "./lineEdit.js";

export interface SketchMarked {
	/** The drafting tools that lie in the place, the one in hand last. */
	drafts?: readonly DraftSeen[];
	/** Round the hand, where it is on the page and on the flat, and how much of that shows, 0 to 1. */
	guide: SheetSeen | null;
	/** Under a pen or a mouse with nothing pressed: where, and how large what it draws is, in pixels; and a little of it in its colour, the way the hand goes. */
	hover: {
		x: number;
		y: number;
		wide: number;
		dye?: string;
		way?: readonly [number, number];
	} | null;
	/** The rubber, and the lines that go once it is lifted. */
	rub: { x: number; y: number; r: number } | null;
	lit: readonly (readonly V3[])[];
	/** The line picked in Edit with its points, the one under the pointer, and the flat a point is dragged on. */
	edit: EditSeen | null;
	still: { x: number; y: number; full: number; wide: boolean } | null;
	/** A line whose tip comes after the hand: where each is, and half of how wide the line is there, in pixels; `round`: as the tip's ring lies on its paper. */
	trail: {
		hand: { x: number; y: number; half: number };
		tip: { x: number; y: number; half: number; round: readonly V3[] | null };
	} | null;
	flash: { lines: readonly (readonly V3[])[]; gone: boolean; left: number } | null;
}

/** The least the ring under a pen is across, for it to be seen. */
const LEAST = 3;
/** The hand and the tip are seen to be two once there is this much between their rings, in pixels: fainter till then, so that they do not blink. */
const TWO = 8;

/** A cone's point, and places round its foot. */
function conePlaces(foot: V3, tip: V3, r: number): V3[] {
	const d = unit(sub(tip, foot));
	const u = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));
	const v = cross(d, u);
	const round = Array.from({ length: 24 }, (_, i) => {
		const t = (i / 24) * Math.PI * 2;
		return add(add(foot, u, r * Math.cos(t)), v, r * Math.sin(t));
	});
	return [tip, ...round];
}
/** Those of `all` that the others lie within, in turn. */
export function around(all: readonly (readonly [number, number])[]): (readonly [number, number])[] {
	const sorted = [...all].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const side = (list: typeof sorted) => {
		const out: (readonly [number, number])[] = [];
		for (const p of list) {
			while (out.length > 1) {
				const [a, b] = out.slice(-2);
				if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
				out.pop();
			}
			out.push(p);
		}
		return out.slice(0, -1);
	};
	return [...side(sorted), ...side([...sorted].reverse())];
}

export class SketchMarks extends Overlay {
	/**
	 * The handles are in the view, which is under this: what is drawn here is
	 * taken away before them, to their own outline and no wider, so that they
	 * are seen to lie on it. A wider gap looked cut out of the glass (May, 31
	 * Dec 2026).
	 */
	private leaveFree(
		pen: CanvasRenderingContext2D,
		shot: ViewShot,
		lines: readonly GripLine[],
	): void {
		if (lines.length === 0) return;
		const pixels = shot.height / (2 * shot.tan);
		pen.save();
		pen.globalCompositeOperation = "destination-out";
		pen.lineJoin = "round";
		for (const { at, wide, cone } of lines) {
			const deep = dot(sub(at[0], shot.eye), shot.forward);
			if (!(deep > 1e-3)) continue;
			pen.beginPath();
			if (cone) {
				this.outline(pen, conePlaces(at[0], at[1], wide / 2));
				pen.fill();
				continue;
			}
			// A ball is a line of no length with round ends.
			pen.lineCap = at.length === 2 && at[0] === at[1] ? "round" : "butt";
			pen.lineWidth = (wide * pixels) / deep;
			let on = false;
			for (const p of at) {
				if (!this.put(p)) on = false;
				else if (on) pen.lineTo(this.spot[0] + 0.01, this.spot[1]);
				else {
					pen.moveTo(this.spot[0], this.spot[1]);
					on = true;
				}
			}
			pen.stroke();
		}
		pen.restore();
	}
	/** The path round all of these as they are seen. */
	private outline(pen: CanvasRenderingContext2D, places: readonly V3[]): void {
		const seen: [number, number][] = [];
		for (const p of places) {
			if (!this.put(p)) return;
			seen.push([this.spot[0], this.spot[1]]);
		}
		for (const [i, [x, y]] of around(seen).entries()) i ? pen.lineTo(x, y) : pen.moveTo(x, y);
		pen.closePath();
	}
	draw(view: HTMLElement | null, shot: ViewShot | null, what: SketchMarked): void {
		const { guide, hover, still, flash, rub, lit, edit, trail, drafts = [] } = what;
		const some =
			drafts.length || guide || hover || still || flash || rub || lit.length || edit || trail;
		if (!view || !shot || !some) return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (guide) this.drawSheet(pen, shot, guide);
		for (const draft of drafts) {
			const { o, x, y, size } = draft.sheet;
			const seen = (p: V3) => (this.put(p) ? ([this.spot[0], this.spot[1]] as const) : null);
			drawDraft(
				pen,
				draft,
				([u, v]) => seen(add(add(o, x, u * size), y, v * size)),
				([u, v]) => dot(sub(add(add(o, x, u * size), y, v * size), shot.eye), shot.forward),
				draft.said && seen(draft.said.at),
				draft.start && seen(draft.start),
				() => this.leaveFree(pen, shot, draft.free),
			);
		}
		if (edit) this.drawEdit(pen, shot, edit);
		if (flash) this.drawGlow(pen, flash);
		if (hover?.dye) {
			const [dx, dy] = hover.way ?? [0, 0];
			const long = Math.max(12, hover.wide * 1.6);
			pen.globalAlpha = 0.45;
			pen.beginPath();
			pen.moveTo(hover.x, hover.y);
			pen.lineTo(hover.x + dx * long, hover.y + dy * long + 0.01);
			pen.lineCap = "round";
			pen.lineWidth = Math.max(1, hover.wide);
			pen.strokeStyle = hover.dye;
			pen.stroke();
			pen.globalAlpha = 1;
		}
		if (hover) {
			pen.beginPath();
			pen.arc(hover.x, hover.y, Math.max(LEAST, hover.wide / 2), 0, Math.PI * 2);
			this.strokeRing(pen);
		}
		if (trail) this.drawTrail(pen, trail);
		if (still) this.drawStill(pen, still);
		if (lit.length > 0) this.drawGlow(pen, { lines: lit, gone: true, left: 1 });
		if (rub) this.drawRubber(pen, rub);
	}

	/** Light and dark, one round the other: seen on whatever is under it. */
	private strokeRing(pen: CanvasRenderingContext2D): void {
		pen.lineWidth = 2.6;
		pen.strokeStyle = "rgb(255 255 255 / 0.6)";
		pen.stroke();
		pen.lineWidth = 1.2;
		pen.strokeStyle = "#14181d";
		pen.stroke();
	}

	/** Two rings as wide as the line is at each, and a thread from the edge of one to the edge of the other. */
	private drawTrail(
		pen: CanvasRenderingContext2D,
		{ hand, tip }: NonNullable<SketchMarked["trail"]>,
	): void {
		const [r, own] = [Math.max(LEAST, hand.half), Math.max(LEAST, tip.half)];
		const [dx, dy] = [hand.x - tip.x, hand.y - tip.y];
		const far = Math.hypot(dx, dy);
		const between = far - r - own;
		if (between <= 0) return;
		pen.globalAlpha = Math.min(1, between / TWO);
		pen.beginPath();
		pen.moveTo(tip.x + (dx / far) * own, tip.y + (dy / far) * own);
		pen.lineTo(hand.x - (dx / far) * r, hand.y - (dy / far) * r);
		pen.moveTo(hand.x + r, hand.y);
		pen.arc(hand.x, hand.y, r, 0, Math.PI * 2);
		// Too small to be seen as it lies, it is a ring like the hand's.
		if (tip.round && tip.half > LEAST) this.trace(pen, tip.round, false);
		else {
			pen.moveTo(tip.x + own, tip.y);
			pen.arc(tip.x, tip.y, own, 0, Math.PI * 2);
		}
		this.strokeRing(pen);
		pen.globalAlpha = 1;
	}

	/** Light round the line, which keeps its own colour to be seen by, and its points over it. */
	private drawEdit(
		pen: CanvasRenderingContext2D,
		shot: ViewShot,
		{ line, more, keys, over, round, flat }: EditSeen,
	): void {
		const own = gizmoCss(shownGizmos().first);
		if (flat) {
			const { at, on } = flat;
			const [x, y] = this.put(at) ? this.spot : [0, 0];
			const touched = on ? [{ p: on, built: null }] : [];
			this.drawSheet(pen, shot, { x, y, at, plane: flat, light: 0.45, touched });
		}
		for (const [places, alpha] of [
			[over ?? [], 0.7],
			...more.map((one) => [one, 1] as const),
			[line, 1],
		] as const) {
			if (places.length === 0) continue;
			this.trace(pen, places);
			for (const [wide, dye, share] of [
				[13, own, 0.3],
				[3.4, DARK, 0.5],
				[1.5, own, 1],
			] as const) {
				pen.globalAlpha = alpha * share;
				pen.lineWidth = wide;
				pen.strokeStyle = dye;
				pen.stroke();
			}
		}
		if (round && round.length > 1) {
			pen.beginPath();
			for (const [x, y] of round) pen.lineTo(x, y);
			pen.globalAlpha = 0.12;
			pen.fillStyle = own;
			pen.fill();
			pen.globalAlpha = 1;
			pen.setLineDash([6, 5]);
			for (const [wide, dye] of [
				[3.4, DARK],
				[1.5, own],
			] as const) {
				pen.lineWidth = wide;
				pen.strokeStyle = dye;
				pen.stroke();
			}
			pen.setLineDash([]);
		}
		pen.globalAlpha = 1;
		for (const { p, on, hot } of keys) {
			if (!this.put(p)) continue;
			pen.beginPath();
			pen.arc(this.spot[0], this.spot[1], (on ? 7.5 : 6) + (hot ? 2 : 0), 0, Math.PI * 2);
			pen.fillStyle = on || hot ? "#fff" : own;
			pen.fill();
			pen.lineWidth = on ? 3 : 2.2;
			pen.strokeStyle = on ? own : "#0b0d11";
			pen.stroke();
		}
	}
}
