/**
 * A canvas over the view's own for what is drawn on it by hand: there only
 * while it has something on it, and drawn again with each frame, as the camera
 * moves under it. What is on it is `marks.ts`'s, and `../sketches/marks.ts`'s.
 */

import { gizmoCss, shownGizmos } from "../../gizmoColours.js";
import type { ViewShot } from "../viewport/marquee.js";
import { add, cross, dot, sub, unit, type V3 } from "./strokes.js";

export const DARK = "rgb(11 13 17 / 0.72)";
/** The light where something went, and where something came. */
const GONE = "#ffb3a7";
const CAME = "#a9d8ff";
/** How far round the pen's tip, or a finger, the ring that shows it is kept still goes, in pixels. */
const STILL = { pen: 18, finger: 38 };

/** The flat that is drawn on, round the hand: see `drawSheet`. */
export interface SheetSeen {
	/** Where the hand is, on the page and on the flat. */
	x: number;
	y: number;
	at: V3 | null;
	/** The flat, by a place on it and its two ways; `skin`: what is seen, which is none. */
	plane: { o: V3; x: V3; y: V3; skin?: boolean };
	/** How much of it shows, 0 to 1. */
	light: number;
	/** What a line there begins and ends on; `n`: the way out of it. */
	touched: readonly {
		p: V3;
		built: "corner" | "middle" | "side" | "edge" | "on" | null;
		n?: V3 | null;
	}[];
	/** How far apart its lines are where a snap has a say, studs. */
	cell?: number;
	/** How far off it is, studs, to be written beside the hand; and that a line begun there is on nothing. */
	far?: number | null;
	air?: boolean;
}
/** What a press on a place does, said by that place: a line goes on from an end, or ends at its last point. */
export interface Tell {
	p: V3;
	is: "end" | "check";
	/** The hand is on it. */
	hot: boolean;
	said: string;
}
/** How large they are, in pixels: an end as it comes near, one that the hand is on, and the check. */
const TELLS = { near: 5, end: 10, check: 13 };

/** How far round the hand the ring on what a line begins on goes, in pixels. */
const ON = 11;
/** How far round the hand its flat is drawn, how far apart its lines are at least, both in pixels, and the studs that may be. */
const ROUND = 170;
const CELL = 26;
const STEPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
const MULTIPLES = [1, 2, 5, 10, 20, 50, 100, 200, 500];
/** Where the words beside the hand are from it, in pixels. */
const BESIDE = [16, 26] as const;

/** So many studs, as short as says something. */
export const studsSaid = (far: number): string => {
	const said = far < 10 ? Math.round(far * 10) / 10 : Math.round(far);
	return `${said.toLocaleString("en-GB")} ${said === 1 ? "stud" : "studs"}`;
};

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
	protected trace(pen: CanvasRenderingContext2D, places: readonly V3[], anew = true): void {
		if (anew) pen.beginPath();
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

	/** What the next press does where it stands: its words are there once the hand is. */
	protected drawTell(pen: CanvasRenderingContext2D, { p, is, hot, said }: Tell): void {
		if (!this.put(p)) return;
		const [x, y] = this.spot;
		const own = gizmoCss(shownGizmos().first);
		const r = is === "check" ? TELLS.check + (hot ? 3 : 0) : hot ? TELLS.end : TELLS.near;
		if (hot) {
			pen.beginPath();
			pen.arc(x, y, r + 6, 0, Math.PI * 2);
			pen.fillStyle = "rgb(255 255 255 / 0.28)";
			pen.fill();
		}
		pen.beginPath();
		pen.arc(x, y, r, 0, Math.PI * 2);
		pen.fillStyle = hot && is === "end" ? "#fff" : own;
		pen.fill();
		pen.lineWidth = hot ? 3 : 2;
		pen.strokeStyle = hot && is === "end" ? own : "#0b0d11";
		pen.stroke();
		if (is === "check") {
			pen.beginPath();
			pen.moveTo(x - r * 0.46, y + r * 0.04);
			pen.lineTo(x - r * 0.1, y + r * 0.4);
			pen.lineTo(x + r * 0.5, y - r * 0.36);
			pen.lineWidth = 3;
			pen.strokeStyle = "#0b0d11";
			pen.stroke();
		}
		if (hot) this.drawSaid(pen, said, x + r + 12, y);
	}
	/** Words from `x` on, their middle at `y`, to be read on any ground. */
	protected drawSaid(pen: CanvasRenderingContext2D, said: string, x: number, y: number): void {
		pen.font = "600 13px system-ui, sans-serif";
		const wide = pen.measureText(said)?.width ?? 0;
		// On its other side where there is no room.
		const most = (this.shot?.width ?? 0) + (this.shot?.left ?? 0);
		const at = x + wide + 14 > most ? x - wide - 64 : x;
		pen.beginPath();
		pen.roundRect?.(at - 8, y - 13, wide + 16, 26, 6);
		pen.fillStyle = "rgb(17 22 30 / 0.92)";
		pen.fill();
		pen.fillStyle = "#fff";
		pen.textBaseline = "middle";
		pen.fillText(said, at, y + 0.5);
		pen.textBaseline = "alphabetic";
	}

	/** A sketched line that a tap follows, and more thinly what of the sketch is used with it. */
	protected drawFollowed(
		pen: CanvasRenderingContext2D,
		{ line, details }: { line: readonly V3[]; details: readonly (readonly V3[])[] },
	): void {
		const own = gizmoCss(shownGizmos().first);
		pen.strokeStyle = own;
		for (const [at, wide, alpha] of [
			...details.map((one) => [one, 2, 0.75] as const),
			[line, 16, 0.24],
			[line, 3, 1],
		] as const) {
			this.trace(pen, at);
			pen.globalAlpha = alpha;
			pen.lineWidth = wide;
			pen.stroke();
		}
		pen.globalAlpha = 1;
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

	/** A ring that lies on what is under the hand, with a dot in it: a line begins there. */
	private drawOn(pen: CanvasRenderingContext2D, shot: ViewShot, p: V3, n: V3): void {
		const across = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
		const x = unit(cross(across, n));
		const y = cross(n, x);
		const r = (dot(sub(p, shot.eye), shot.forward) * shot.tan * 2 * ON) / shot.height;
		const ring = Array.from({ length: 25 }, (_, i) => {
			const a = (i / 12) * Math.PI;
			return add(add(p, x, Math.cos(a) * r), y, Math.sin(a) * r);
		});
		this.trace(pen, ring);
		for (const [wide, dye] of [
			[5, DARK],
			[2.2, "#fff"],
		] as const) {
			pen.lineWidth = wide;
			pen.strokeStyle = dye;
			pen.stroke();
		}
		this.put(p);
		pen.beginPath();
		pen.arc(this.spot[0], this.spot[1], 2.6, 0, Math.PI * 2);
		pen.fillStyle = "#2f8fe0";
		pen.fill();
	}

	/** The flat has no edge: only what is round the hand of it is drawn. */
	protected drawSheet(
		pen: CanvasRenderingContext2D,
		shot: ViewShot,
		{ x, y, at, plane, light, touched, cell, far: off, air }: SheetSeen,
	): void {
		const { o, x: right, y: up } = plane;
		const deep = at ? dot(sub(at, shot.eye), shot.forward) : 0;
		if (at && deep > 0 && !plane.skin) {
			const studs = (deep * shot.tan * 2) / shot.height;
			const steps = cell ? MULTIPLES.map((one) => one * cell) : STEPS;
			const step = steps.find((one) => one / studs >= CELL) ?? steps[steps.length - 1];
			const d = sub(at, o);
			const [u, v] = [dot(d, right), dot(d, up)];
			const far = ROUND * studs;
			// Seen aslant it is no denser than this many lines each way.
			const many = Math.min(14, Math.ceil(far / step));
			/** Less and less of it, the further from the hand. */
			const fading = (dye: string, most: number) => {
				const fade = pen.createRadialGradient(x, y, 8, x, y, ROUND);
				for (const [to, alpha] of [
					[0, 1],
					[0.5, 0.56],
					[1, 0],
				] as const)
					fade.addColorStop(to, `rgb(${dye} / ${alpha * most * light})`);
				return fade;
			};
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
			// Light on a dark edge, to be seen on wood and on snow.
			pen.lineWidth = 2.6;
			pen.strokeStyle = fading("12 24 38", 0.34);
			pen.stroke();
			pen.lineWidth = 1.1;
			pen.strokeStyle = fading("112 186 244", 0.95);
			pen.stroke();
		}
		for (const { p, built, n } of touched) {
			if (!this.put(p)) continue;
			if (built === "on" && n) {
				this.drawOn(pen, shot, p, n);
				continue;
			}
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
		if (!off) return;
		pen.font = "600 12px system-ui, sans-serif";
		pen.lineWidth = 3.5;
		pen.strokeStyle = DARK;
		pen.fillStyle = "#fff";
		const said = air ? `In the air, ${studsSaid(off)} off` : studsSaid(off);
		pen.strokeText(said, x + BESIDE[0], y + BESIDE[1]);
		pen.fillText(said, x + BESIDE[0], y + BESIDE[1]);
	}
}
