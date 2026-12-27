/**
 * The place editor's tools, by the bar's order and Studio's keys, and what
 * each leaves the pointer to do. Select can be put down, as in Studio: with
 * no tool the view only moves the camera.
 */

import { VIEW } from "../../../../app/actions/place.js";

import { heldMove } from "../../../../app/heldView.js";

export type Tool = "select" | "move" | "rotate" | "scale";
/** Each with its name. */
export const TOOLS = (["select", "move", "rotate", "scale"] as const).map(
	(id) => [id, VIEW[id].name] as const,
);

/**
 * The tool left active when `chosen` is chosen, by its key or its button:
 * Select again puts it down; the editing tools wait on `editable`.
 */
export function toolAfter(current: Tool | null, chosen: Tool, editable: boolean): Tool | null {
	if (chosen === "select") return current === "select" ? null : "select";
	return editable ? chosen : current;
}

/** Whether `tool` shows handles round what is picked. */
export function showsHandles(tool: Tool | null): boolean {
	return tool === "move" || tool === "rotate" || tool === "scale";
}

/** Whether a click, a box or the hover outline picks anything: never with no tool. */
export function picks(tool: Tool | null): boolean {
	return tool !== null;
}

export type DragMode = "orbit" | "look" | "pan" | "zoom" | "box" | "none";

export interface ViewPress {
	button: number;
	pointerType: string;
	shiftKey: boolean;
	altKey: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
}

/**
 * What a press drags. Ctrl or Cmd zooms, for a hand with no wheel, whatever
 * else is held. A mouse's left-drag draws a box, or orbits with Alt,
 * and pans with Alt and Shift, for a trackpad whose two-finger press Windows
 * often takes for a left one; with no tool it draws none. Right-drag looks, as
 * does a drag with a pen's button held; middle-drag or Shift and a right-drag
 * pans, and Alt and one zooms too; and a finger or a pen orbits, or pans with
 * Shift. With `boxSelect` (the bar's Box, for a finger) those draw a box
 * instead, where a tool picks: a pen not with Alt, which turns the view.
 */
export function dragMode(press: ViewPress, tool: Tool | null, boxSelect = false): DragMode {
	if (press.button === 1) return "pan";
	if (press.button === 2) {
		const { ctrlKey = false, metaKey = false, shiftKey, altKey } = press;
		const does = heldMove({ ctrlKey, metaKey, shiftKey, altKey });
		if (does !== "turn") return does === "move" ? "pan" : "zoom";
		return "look";
	}
	const touch = press.pointerType === "touch";
	if (!touch && (press.ctrlKey || press.metaKey)) return "zoom";
	if (press.pointerType !== "mouse") {
		if (press.shiftKey) return "pan";
		if (press.altKey && !touch) return "orbit";
		return boxSelect && picks(tool) ? "box" : "orbit";
	}
	if (press.altKey) return press.shiftKey ? "pan" : "orbit";
	return picks(tool) ? "box" : "none";
}

/** Whether a click adds what it lands on, or takes it out: Ctrl, Cmd or Shift, and with Box a finger's. */
export function clickAdds(
	press: { pointerType: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
	boxSelect = false,
): boolean {
	return (
		press.ctrlKey || press.metaKey || press.shiftKey || (press.pointerType !== "mouse" && boxSelect)
	);
}

/** How far a click reaches: the outermost Model, one Model further in, or the part itself. */
export type Reach = "top" | "down" | "part";

/**
 * Alt reaches the part, or one Model further in where Settings says so
 * (`steps`). Ctrl (Cmd on a Mac) with Alt always reaches the part.
 */
export function clickReach(alt: boolean, ctrl: boolean, steps: boolean): Reach {
	if (alt) return steps && !ctrl ? "down" : "part";
	return "top";
}

/** The keys that fly, by their place on the keyboard, and which way: right, up, ahead. */
export const FLY_KEYS: Readonly<Record<string, readonly [number, number, number]>> = {
	KeyW: [0, 0, 1],
	KeyS: [0, 0, -1],
	KeyA: [-1, 0, 0],
	KeyD: [1, 0, 0],
	KeyE: [0, 1, 0],
	KeyQ: [0, -1, 0],
};

/** What one wheel event does to the camera: see `wheelScroll`. */
export type WheelScroll =
	| { kind: "zoom"; factor: number }
	| { kind: "orbit" | "pan"; dx: number; dy: number }
	| { kind: "speed"; d: number };

/** Settings' two trackpad flips: see `wheelScroll`. */
export interface ScrollWay {
	/** A trackpad's sideways orbit goes the other way. */
	flipX?: boolean;
	/** And its up and down. */
	flipY?: boolean;
	/**
	 * A Mac's trackpad: its sideways orbit is turned round, which is the way
	 * the author found right on a MacBook, where up and down already were.
	 */
	mac?: boolean;
	/** Known to be a trackpad's fingers (`TrackpadSense`): never a mouse wheel's notch. */
	fingers?: boolean;
}

/** The last scroll and how it was read, by which the next one is told: see `viewGestures.ts`. */
export interface ScrollRead {
	e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">;
	pans: boolean;
	way: ScrollWay;
}

/**
 * Which way Up and Down go, and E and Q: `vertical`, the world's up, whatever
 * the camera looks at, or `camera`, its own (the author, 24 Dec 2026).
 */
export type RiseBy = "vertical" | "camera";

/** The camera's own up, in the world: level it is the world's, and looking straight down it is ahead. */
export function cameraUp(yaw: number, pitch: number): [number, number, number] {
	return [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
}

/** The camera's least distance from the point it orbits: see `zoomThrough`. */
export const MIN_DIST = 2;

/**
 * A zoom by `factor` (under 1 nearer), as the camera's new distance from the
 * point it orbits and how far that point moves ahead along the view.
 *
 * Clamped at `min`, a camera zoomed fully in sat on its pivot: orbiting
 * swung it round a point just in front of it, so the view turned against
 * the same stroke made from further out, and zooming in did nothing. Past
 * `min` the pivot goes ahead instead, so the camera keeps moving forward by
 * what the zoom asked and never reaches it. A camera already nearer than
 * `min` (a Profiler pose) stays as near. Zooming out is as it was.
 */
export function zoomThrough(
	dist: number,
	factor: number,
	min = MIN_DIST,
): { dist: number; advance: number } {
	const want = dist * factor;
	if (want >= min || want >= dist || !Number.isFinite(want)) {
		return { dist: Number.isFinite(want) ? want : dist, advance: 0 };
	}
	const near = Math.min(dist, min);
	return { dist: near, advance: near - want };
}

/**
 * A zoom by `factor` from `eye` towards the place `to`, which keeps its place
 * in the picture: the camera goes along the way to it, as `zoomThrough` has it,
 * and looks the way it did. Answers what it is towards after that, which goes
 * ahead of a camera that reaches it, and what the camera is round and how far
 * from. `back`: the way from what is looked at to the camera, at length 1.
 */
export function zoomTowards(
	{ eye, back, dist }: { eye: readonly number[]; back: readonly number[]; dist: number },
	to: readonly number[],
	factor: number,
	min = MIN_DIST,
): { to: number[]; target: number[]; dist: number } {
	const way = to.map((v, a) => v - eye[a]);
	const far = Math.max(1e-6, Math.hypot(...way));
	const next = zoomThrough(far, factor, min);
	const along = (by: number) => to.map((v, a) => v + (way[a] / far) * by);
	const round = zoomThrough(dist, factor, min).dist;
	return {
		to: along(next.advance),
		target: along(next.advance - next.dist).map((v, a) => v - back[a] * round),
		dist: round,
	};
}

/**
 * What a wheel event does in the 3D view.
 *
 * A mouse wheel zooms, and Shift with it changes the flying speed, as before.
 * Where scrolling pans the graph (`pans`: Automatic on a Mac, an iPad or a
 * Chromebook, or Pan chosen), a trackpad's two fingers are how the camera
 * moves at all, as a trackpad has no middle button and a right-drag is a
 * two-finger click held: so scrolling orbits, Shift with it pans and Alt
 * with it changes the speed. A pinch, which browsers send as a scroll with
 * Ctrl held, zooms on any machine, and so does a mouse wheel's notch.
 * Safari's pinch is read from its gesture events instead: see `GesturePinch`.
 * On other machines Automatic orbits once the scrolling is known to be a
 * trackpad's: see `TrackpadSense`.
 * `way.flipX` and `way.flipY`, Settings' two flips, turn the orbit round, each
 * way on its own: which is right depends on the machine, its natural
 * scrolling and the hand.
 */
export function wheelScroll(
	e: Pick<
		WheelEvent,
		"deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
	>,
	pageHeight: number,
	pans: boolean,
	way: ScrollWay = {},
): WheelScroll {
	const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pageHeight : 1;
	const dx = e.deltaX * unit;
	const dy = e.deltaY * unit;
	// A notch: whole lines, or a whole 100 or 120 pixels straight down.
	const notch =
		!way.fingers &&
		(e.deltaMode !== 0 || (dx === 0 && dy !== 0 && (dy % 100 === 0 || dy % 120 === 0)));
	if (e.ctrlKey || e.metaKey) {
		// A pinch arrives as small steps and follows the fingers; a notch is one step.
		return { kind: "zoom", factor: notch ? Math.exp(Math.sign(dy) * 0.12) : Math.exp(dy * 0.01) };
	}
	if (!pans || notch) {
		// Shift turns a wheel's turn sideways in most browsers: either way, a notch.
		if (e.shiftKey) return { kind: "speed", d: dy || dx };
		return { kind: "zoom", factor: Math.exp(dy * 0.0012) };
	}
	if (e.altKey) return { kind: "speed", d: dy || dx };
	// The fingers' way, as a drag: content follows them.
	if (e.shiftKey) return { kind: "pan", dx: -dx, dy: -dy };
	const across = (way.mac ? 0.6 : -0.6) * (way.flipX ? -1 : 1);
	const up = way.flipY ? 0.6 : -0.6;
	return { kind: "orbit", dx: dx * across, dy: dy * up };
}

/**
 * Whether scrolling comes from a trackpad, on a machine that could have either
 * (a Windows laptop), where the browser does not say.
 *
 * A mouse wheel turns in notches of 120 in `wheelDelta`, and a finer one in
 * even parts of it: 15, 30, 60. Some send another number, a driver's or a
 * zoomed page's, but always straight, and always that number or whole times
 * it. Fingers move both ways at once, or by an amount that is new each time.
 * One event both ways tells, or a third such amount, and that holds for the run
 * it is in. A run that begins on a whole notch is a mouse's, and so is one that
 * keeps to a number of its own. A run that could be either is taken as the last
 * one was.
 */
export class TrackpadSense {
	private fingers = false;
	private last = Number.NEGATIVE_INFINITY;
	/** This run's amounts that are no part of a notch, each once, and how many events had one. */
	private readonly odd: number[] = [];
	private oddEvents = 0;

	read(
		e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "timeStamp"> & {
			wheelDeltaX?: number;
			wheelDeltaY?: number;
		},
	): boolean {
		const begins = e.timeStamp - this.last > RUN;
		this.last = e.timeStamp;
		if (begins) {
			this.odd.length = 0;
			this.oddEvents = 0;
		}
		// A pinch comes with Ctrl from a trackpad, and Ctrl and a wheel is a mouse's: neither tells.
		if (e.ctrlKey) return this.fingers;
		const x = Math.abs(e.wheelDeltaX ?? e.deltaX);
		const y = Math.abs(e.wheelDeltaY ?? e.deltaY);
		const by = x + y;
		if (e.deltaMode !== 0) this.fingers = false;
		else if (x !== 0 && y !== 0) this.fingers = true;
		else if (by % 15 !== 0) {
			this.oddEvents++;
			const { odd } = this;
			// Whole pixels round what a wheel sends: off by one for each time.
			const times = Math.round(by / odd[0]);
			const known =
				odd.includes(by) || (odd[0] >= OWN_NOTCH && Math.abs(by - times * odd[0]) <= times);
			if (!known) odd.push(by);
			if (odd.length > 2) this.fingers = true;
			else if (odd.length === 1 && odd[0] >= OWN_NOTCH && this.oddEvents > 2) this.fingers = false;
		} else if (begins && by !== 0 && by % 120 === 0) this.fingers = false;
		return this.fingers;
	}
}

/** Scrolls closer together than this, in milliseconds, are one run. */
const RUN = 200;
/** The least a wheel's notch is, where it is not 120 or an even part of it: less could be a finger's. */
const OWN_NOTCH = 40;

/**
 * A trackpad pinch in Safari on a Mac, read from its gesture events.
 *
 * Safari sends gesturestart, gesturechange and gestureend for a pinch, and
 * after each one that is not cancelled a Ctrl+wheel. The page cancels
 * gesturestart and gesturechange everywhere (pageZoom.ts), so the 3D view
 * saw one wheel a pinch, from gestureend: a step, not the fingers. `scale`
 * runs from 1 at the start; the camera's distance changes by its ratio to
 * the last, so a pinch stopped at the nearest distance turns back at once.
 */
export class GesturePinch {
	private last: number | null = null;

	/** Whether a pinch is under way: its wheels, if any come, are the same pinch. */
	get active(): boolean {
		return this.last !== null;
	}

	start(scale = 1): void {
		this.last = scale > 0 && Number.isFinite(scale) ? scale : 1;
	}

	/** The factor on the camera's distance for a gesturechange's `scale`: 1 outside a pinch. */
	change(scale: number): number {
		if (this.last === null || !(scale > 0) || !Number.isFinite(scale)) return 1;
		const factor = this.last / scale;
		this.last = scale;
		return factor;
	}

	end(): void {
		this.last = null;
	}
}
