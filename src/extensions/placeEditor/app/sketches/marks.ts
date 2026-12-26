/** What is drawn over the view while it is sketched in: the ring under a pen, the one that fills while it is kept still, and the light of an undo. */

import { Overlay } from "../shapes/overlay.js";
import type { V3 } from "../shapes/strokes.js";
import type { ViewShot } from "../viewport/marquee.js";

export interface SketchMarked {
	/** Under a pen or a mouse with nothing pressed: where, and how large what it draws is, in pixels. */
	hover: { x: number; y: number; wide: number } | null;
	still: { x: number; y: number; full: number; wide: boolean } | null;
	flash: { lines: readonly (readonly V3[])[]; gone: boolean; left: number } | null;
}

/** The least the ring under a pen is across, for it to be seen. */
const LEAST = 3;

export class SketchMarks extends Overlay {
	draw(view: HTMLElement | null, shot: ViewShot | null, what: SketchMarked): void {
		const { hover, still, flash } = what;
		if (!view || !shot || !(hover || still || flash)) return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (flash) this.drawGlow(pen, flash);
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
	}
}
