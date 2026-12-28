/** What is drawn over the view while it is sketched in: the flat a line in the air lies on and what it begins and ends on, the ring under a pen, the one that fills while it is kept still, and the light of an undo. */

import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import { DARK, Overlay, type SheetSeen } from "../shapes/overlay.js";
import type { V3 } from "../shapes/strokes.js";
import type { ViewShot } from "../viewport/marquee.js";
import type { EditSeen } from "./lineEdit.js";

export interface SketchMarked {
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
	flash: { lines: readonly (readonly V3[])[]; gone: boolean; left: number } | null;
}

/** The least the ring under a pen is across, for it to be seen. */
const LEAST = 3;

export class SketchMarks extends Overlay {
	draw(view: HTMLElement | null, shot: ViewShot | null, what: SketchMarked): void {
		const { guide, hover, still, flash, rub, lit, edit } = what;
		if (!view || !shot || !(guide || hover || still || flash || rub || lit.length || edit))
			return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (guide) this.drawSheet(pen, shot, guide);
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
			pen.lineWidth = 2.6;
			pen.strokeStyle = "rgb(255 255 255 / 0.6)";
			pen.stroke();
			pen.lineWidth = 1.2;
			pen.strokeStyle = "#14181d";
			pen.stroke();
		}
		if (still) this.drawStill(pen, still);
		if (lit.length > 0) this.drawGlow(pen, { lines: lit, gone: true, left: 1 });
		if (rub) this.drawRubber(pen, rub);
	}

	/** Light round the line, which keeps its own colour to be seen by, and its points over it. */
	private drawEdit(
		pen: CanvasRenderingContext2D,
		shot: ViewShot,
		{ line, keys, over, flat }: EditSeen,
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
