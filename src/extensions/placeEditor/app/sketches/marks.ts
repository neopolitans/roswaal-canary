/** What is drawn over the view while it is sketched in: the flat a line in the air lies on and what it begins and ends on, the ring under a pen, the one that fills while it is kept still, and the light of an undo. */

import type { Plane, Touch } from "../../../../core/sketches/planes.js";
import { DARK, Overlay } from "../shapes/overlay.js";
import { add, dot, sub, type V3 } from "../shapes/strokes.js";
import type { ViewShot } from "../viewport/marquee.js";

export interface SketchMarked {
	/** Round the hand, where it is on the page and on the flat, and how much of that shows, 0 to 1. */
	guide: {
		x: number;
		y: number;
		at: V3 | null;
		plane: Pick<Plane, "o" | "x" | "y" | "skin">;
		light: number;
		touched: readonly Pick<Touch, "p" | "built">[];
	} | null;
	/** Under a pen or a mouse with nothing pressed: where, and how large what it draws is, in pixels. */
	hover: { x: number; y: number; wide: number } | null;
	/** The rubber, and the lines that go once it is lifted. */
	rub: { x: number; y: number; r: number } | null;
	lit: readonly (readonly V3[])[];
	still: { x: number; y: number; full: number; wide: boolean } | null;
	flash: { lines: readonly (readonly V3[])[]; gone: boolean; left: number } | null;
}

/** How far round the hand its flat is drawn, how far apart its lines are at least, both in pixels, and the studs that may be. */
const ROUND = 170;
const CELL = 26;
const STEPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
/** The least the ring under a pen is across, for it to be seen. */
const LEAST = 3;

export class SketchMarks extends Overlay {
	draw(view: HTMLElement | null, shot: ViewShot | null, what: SketchMarked): void {
		const { guide, hover, still, flash, rub, lit } = what;
		if (!view || !shot || !(guide || hover || still || flash || rub || lit.length))
			return this.clear();
		const pen = this.over(view, shot);
		if (!pen) return;
		if (guide) this.drawGuide(pen, shot, guide);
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
		if (lit.length > 0) this.drawGlow(pen, { lines: lit, gone: true, left: 1 });
		if (rub) this.drawRubber(pen, rub);
	}

	/** The flat has no edge: only what is round the hand of it is drawn. */
	private drawGuide(
		pen: CanvasRenderingContext2D,
		shot: ViewShot,
		{ x, y, at, plane, light, touched }: NonNullable<SketchMarked["guide"]>,
	): void {
		const { o, x: right, y: up } = plane;
		const deep = at ? dot(sub(at, shot.eye), shot.forward) : 0;
		if (at && deep > 0 && !plane.skin) {
			const studs = (deep * shot.tan * 2) / shot.height;
			const step = STEPS.find((one) => one / studs >= CELL) ?? STEPS[STEPS.length - 1];
			const d = sub(at, o);
			const [u, v] = [dot(d, right), dot(d, up)];
			const far = ROUND * studs;
			// Seen aslant it is no denser than this many lines each way.
			const many = Math.min(14, Math.ceil(far / step));
			const fade = pen.createRadialGradient(x, y, 8, x, y, ROUND);
			for (const [to, alpha] of [
				[0, 0.8],
				[0.5, 0.45],
				[1, 0],
			] as const)
				fade.addColorStop(to, `rgb(40 120 190 / ${alpha * light})`);
			pen.strokeStyle = fade;
			pen.lineWidth = 1.1;
			const line = (a: V3, b: V3) => {
				if (!this.put(a)) return;
				const [fromX, fromY] = this.spot;
				if (!this.put(b)) return;
				pen.moveTo(fromX, fromY);
				pen.lineTo(this.spot[0], this.spot[1]);
			};
			const place = (s: number, t: number) => add(add(o, right, s), up, t);
			pen.beginPath();
			for (let i = -many; i <= many; i++) {
				const [s, t] = [(Math.round(u / step) + i) * step, (Math.round(v / step) + i) * step];
				line(place(s, v - far), place(s, v + far));
				line(place(u - far, t), place(u + far, t));
			}
			pen.stroke();
		}
		for (const { p, built } of touched) {
			if (!this.put(p)) continue;
			pen.beginPath();
			pen.arc(this.spot[0], this.spot[1], built === "edge" ? 4 : built ? 6 : 7, 0, Math.PI * 2);
			if (built) {
				pen.fillStyle = built === "edge" ? "#cfe5f9" : "#2f8fe0";
				pen.fill();
			} else {
				pen.lineWidth = 4;
				pen.strokeStyle = DARK;
				pen.stroke();
			}
			pen.lineWidth = 2;
			pen.strokeStyle = built ? "#fff" : "#ffb454";
			pen.stroke();
		}
	}
}
