/**
 * What a drag that moves the camera does as it goes on: the keys held are read
 * at every move, so another held is another thing done, from where the pointer
 * is. A mouse's middle and right buttons, and a pen or a mouse's left button where a press
 * of it moves the camera at all (`dragMode`).
 */

import { type DragMode, dragMode, type ViewPress } from "./tools.js";

interface At {
	x: number;
	y: number;
}

export class KeyedDrag {
	readonly button: number;
	mode: DragMode;
	/** Where what it does now began, which a zoom goes towards. */
	at: At;
	/** Whether one step of that has been taken. */
	begun = false;
	/** A click with Ctrl adds to what is picked: only a drag of it zooms, past `slop`. */
	waits: boolean;
	private readonly from: At;

	private constructor(press: ViewPress, mode: DragMode, at: At) {
		this.button = press.button;
		this.waits = press.button === 0 && mode === "zoom";
		this.mode = this.waits ? "none" : mode;
		this.from = at;
		this.at = at;
	}

	/** The drag that `press`, a `mode` one, is; null for one whose keys mean nothing once it is down. */
	static of(press: ViewPress, mode: DragMode, at: At): KeyedDrag | null {
		const { button, pointerType } = press;
		const camera = mode !== "box" && mode !== "none";
		const left = button === 0 && pointerType !== "touch" && camera;
		return left || button === 2 || button === 1 ? new KeyedDrag(press, mode, at) : null;
	}

	/** The pointer goes from `was` to `now`. Answers whether it does something else from there. */
	goes(press: ViewPress, was: At, now: At, slop: number): boolean {
		if (this.waits) {
			if (Math.hypot(now.x - this.from.x, now.y - this.from.y) <= slop) return false;
			this.waits = false;
		}
		const does = this.does(press);
		if (does === this.mode) return false;
		// The first thing it does began where it was pressed.
		if (this.mode !== "none") this.at = was;
		this.mode = does;
		this.begun = false;
		return true;
	}

	private does(press: ViewPress): DragMode {
		if (press.button !== 0) return dragMode(press, null);
		// No box and no picking half-way: with every key let go it turns, as with Space.
		return dragMode({ ...press, altKey: true }, null);
	}
}
