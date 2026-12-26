/**
 * A canvas over the view's own for what is drawn on it by hand: there only
 * while it has something on it, and drawn again with each frame, as the camera
 * moves under it. What is on it is `marks.ts`'s, and `../sketches/marks.ts`'s.
 */

import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import type { ViewShot } from "../viewport/marquee.js";
import type { V3 } from "./strokes.js";

export const DARK = "rgb(11 13 17 / 0.72)";
/** The light where something went, and where something came. */
const GONE = "#ffb3a7";
const CAME = "#a9d8ff";
/** How far round the pen's tip, or a finger, the ring that shows it is kept still goes, in pixels. */
const STILL = { pen: 18, finger: 38 };

export class Overlay {
	private canvas: HTMLCanvasElement | null = null;
	private pen: CanvasRenderingContext2D | null = null;
	private blank = true;
	protected shot: ViewShot | null = null;
	/** Where `put` put the last place. */
	protected readonly spot = new Float64Array(2);

	remove(): void {
		this.canvas?.remove();
		this.canvas = null;
		this.pen = null;
	}

	protected clear(): void {
		if (this.blank || !this.canvas || !this.pen) return;
		this.blank = true;
		this.pen.setTransform(1, 0, 0, 1, 0, 0);
		this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height);
	}

	/** The pen to draw with over `view` as `shot` says it is seen, in CSS pixels, nothing drawn yet. */
	protected over(view: HTMLElement, shot: ViewShot): CanvasRenderingContext2D | null {
		const holder = view.parentElement;
		if (!holder) return null;
		if (!this.canvas || this.canvas.parentElement !== holder) {
			this.remove();
			const canvas = document.createElement("canvas");
			canvas.className = "shapes-marks";
			canvas.setAttribute("aria-hidden", "true");
			holder.append(canvas);
			this.canvas = canvas;
			this.pen = canvas.getContext("2d");
		}
		const { canvas, pen } = this;
		if (!pen) return null;
		const ratio = Math.min(2, devicePixelRatio || 1);
		const [w, h] = [Math.round(view.clientWidth * ratio), Math.round(view.clientHeight * ratio)];
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
			canvas.style.left = `${view.offsetLeft}px`;
			canvas.style.top = `${view.offsetTop}px`;
			canvas.style.width = `${view.clientWidth}px`;
			canvas.style.height = `${view.clientHeight}px`;
		}
		pen.setTransform(1, 0, 0, 1, 0, 0);
		if (!this.blank) pen.clearRect(0, 0, w, h);
		pen.setTransform(ratio, 0, 0, ratio, 0, 0);
		pen.lineJoin = "round";
		pen.lineCap = "round";
		this.shot = shot;
		this.blank = false;
		return pen;
	}

	/** Where `p` is on the screen, into `spot`; false behind the camera. As `screenPoint`, with nothing made. */
	protected put(p: V3): boolean {
		const shot = this.shot as ViewShot;
		const { eye, forward: f, right: r, up: u, tan, width, height } = shot;
		const x = p[0] - eye[0];
		const y = p[1] - eye[1];
		const z = p[2] - eye[2];
		const deep = x * f[0] + y * f[1] + z * f[2];
		if (deep <= 0) return false;
		const k = height / 2 / tan / deep;
		this.spot[0] = width / 2 + (x * r[0] + y * r[1] + z * r[2]) * k + (shot.left ?? 0);
		this.spot[1] = height / 2 - (x * u[0] + y * u[1] + z * u[2]) * k + (shot.top ?? 0);
		return true;
	}

	/** The way through `places`, for a stroke. */
	protected trace(pen: CanvasRenderingContext2D, places: readonly V3[]): void {
		pen.beginPath();
		let on = false;
		for (const p of places) {
			const seen = this.put(p);
			if (seen && on) pen.lineTo(this.spot[0], this.spot[1]);
			else if (seen) pen.moveTo(this.spot[0], this.spot[1]);
			on = seen;
		}
	}

	/** The ring that fills while the pen is kept still, dark under it on any ground; `wide`: round a finger. */
	protected drawStill(
		pen: CanvasRenderingContext2D,
		{ x, y, full, wide }: { x: number; y: number; full: number; wide: boolean },
	): void {
		const r = wide ? STILL.finger : STILL.pen;
		pen.beginPath();
		pen.arc(x, y, r, 0, Math.PI * 2);
		pen.lineWidth = 7;
		pen.strokeStyle = DARK;
		pen.stroke();
		pen.beginPath();
		pen.arc(x, y, r, -Math.PI / 2, (full * 2 - 0.5) * Math.PI);
		pen.lineWidth = 4;
		pen.strokeStyle = gizmoCss(shownGizmos().selection);
		pen.stroke();
	}

	/** The rubber: light in the middle of a dark ring, to be seen on any ground. */
	protected drawRubber(
		pen: CanvasRenderingContext2D,
		{ x, y, r }: { x: number; y: number; r: number },
	): void {
		pen.beginPath();
		pen.arc(x, y, r, 0, Math.PI * 2);
		pen.fillStyle = "rgb(255 255 255 / 0.12)";
		pen.fill();
		for (const [wide, dye] of [
			[4, DARK],
			[1.6, "#fff"],
		] as const) {
			pen.lineWidth = wide;
			pen.strokeStyle = dye;
			pen.stroke();
		}
	}

	/** Where what an undo was of is, or with `gone` was: a soft light along it that goes out as `left` goes from 1 to 0. */
	protected drawGlow(
		pen: CanvasRenderingContext2D,
		{ lines, left, gone }: { lines: readonly (readonly V3[])[]; left: number; gone: boolean },
	): void {
		const colour = gone ? GONE : CAME;
		for (const line of lines) {
			this.trace(pen, line);
			for (const [wide, dye, alpha] of [
				[20, colour, 0.22],
				[9, colour, 0.9],
				[3, "#fff", 0.9],
			] as const) {
				pen.globalAlpha = alpha * left;
				pen.lineWidth = wide;
				pen.strokeStyle = dye;
				pen.stroke();
			}
		}
		pen.globalAlpha = 1;
	}
}
