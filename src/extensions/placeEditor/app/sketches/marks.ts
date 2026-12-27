/** What is drawn over the view while it is sketched in: the flat a line in the air lies on and what it begins and ends on, the ring under a pen, the one that fills while it is kept still, and the light of an undo. */

import { Overlay, type SheetSeen } from "../shapes/overlay.js";
import type { V3 } from "../shapes/strokes.js";
import type { ViewShot } from "../viewport/marquee.js";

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
	still: { x: number; y: number; full: number; wide: boolean } | null;
	flash: { lines: readonly (readonly V3[])[]; gone: boolean; left: number } | null;
}

/** The least the ring under a pen is across, for it to be seen. */
const LEAST = 3;

export class SketchMarks extends Overlay {
	draw(view: HTMLElement | null, shot: ViewShot | null, what: SketchMarked): void {
		const { guide, hover, still, flash, rub, lit } = what;
		if (!view || !shot || !(guide || hover || still || flash || rub || lit.length))
			return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (guide) this.drawSheet(pen, shot, guide);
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
}
