/**
 * The place editor's tools, by the bar's order and Studio's keys, and what
 * each leaves the pointer to do. Select can be put down, as in Studio: with
 * no tool the view only moves the camera.
 */

export const TOOLS = [
	["select", "Select", "1"],
	["move", "Move", "2"],
	["rotate", "Rotate", "3"],
	["scale", "Scale", "4"],
] as const;
export type Tool = (typeof TOOLS)[number][0];

/** The tool a key chooses, by the bar's order, or undefined. */
export function toolForKey(key: string): Tool | undefined {
	return TOOLS.find(([, , k]) => k === key)?.[0];
}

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

export type DragMode = "orbit" | "look" | "pan" | "box" | "none";

/**
 * What a press drags. A mouse's left-drag draws a box, or orbits with Alt;
 * with no tool it does nothing but Alt's orbit. Right-drag looks, middle-drag
 * or Shift and a right-drag pans, and a finger orbits, or pans with Shift.
 */
export function dragMode(
	press: { button: number; pointerType: string; shiftKey: boolean; altKey: boolean },
	tool: Tool | null,
): DragMode {
	if (press.button === 1) return "pan";
	if (press.button === 2) return press.shiftKey ? "pan" : "look";
	if (press.pointerType !== "mouse") return press.shiftKey ? "pan" : "orbit";
	if (press.altKey) return "orbit";
	return picks(tool) ? "box" : "none";
}

/** What one wheel event does to the camera: see `wheelScroll`. */
export type WheelScroll =
	| { kind: "zoom"; factor: number }
	| { kind: "orbit" | "pan"; dx: number; dy: number }
	| { kind: "speed"; d: number };

/**
 * Whether this wheel event's deltas run against the fingers: the system's
 * "natural" scrolling, which moves a page the fingers' way by reversing the
 * deltas a trackpad reports.
 *
 * Safari on a Mac says so exactly, in `webkitDirectionInvertedFromDevice`
 * (WebKit reads it from the NSEvent's isDirectionInvertedFromDevice). Safari
 * on an iPad always says false, as WebKit there never sets it, and Chrome has
 * no such field; on Apple's platforms either is taken to be natural
 * scrolling, which macOS and iPadOS start with. ChromeOS starts with
 * traditional scrolling (its touchpad's natural_scroll preference is off by
 * default), and so does Windows: their deltas are taken as the fingers'. An
 * iPad asking for the desktop site says it is a Mac, and has touch points.
 */
export function scrollInverted(e: object, platform: string, touchPoints: number): boolean {
	if (!/Mac|iPhone|iPad|iPod/i.test(platform)) return false;
	const told = (e as { webkitDirectionInvertedFromDevice?: unknown })
		.webkitDirectionInvertedFromDevice;
	const mac = /Mac/i.test(platform) && touchPoints === 0;
	return mac && typeof told === "boolean" ? told : true;
}

/** Which way a trackpad's scroll goes: see `scrollInverted`, and Settings' Invert orbit. */
export interface ScrollWay {
	/** The deltas run against the fingers. */
	inverted?: boolean;
	/** Orbit the other way. */
	invertOrbit?: boolean;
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
 *
 * The camera goes the fingers' way, whatever the system's scroll direction
 * (`way.inverted`), so the same stroke turns it the same way on a Mac as on
 * a Chromebook; `way.invertOrbit` turns the orbit round.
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
	const notch = e.deltaMode !== 0 || (dx === 0 && dy !== 0 && (dy % 100 === 0 || dy % 120 === 0));
	if (e.ctrlKey || e.metaKey) {
		// A pinch arrives as small steps and follows the fingers; a notch is one step.
		return { kind: "zoom", factor: notch ? Math.exp(Math.sign(dy) * 0.12) : Math.exp(dy * 0.01) };
	}
	if (!pans || notch) {
		// Shift turns a wheel's turn sideways in most browsers: either way, a notch.
		if (e.shiftKey) return { kind: "speed", d: dy || dx };
		return { kind: "zoom", factor: Math.exp(dy * 0.0012) };
	}
	// The fingers' own move, right and down, as traditional scrolling reports it.
	const s = way.inverted ? -1 : 1;
	const fx = dx * s;
	const fy = dy * s;
	if (e.altKey) return { kind: "speed", d: fy || fx };
	// The camera goes the fingers' way: the place moves against them.
	if (e.shiftKey) return { kind: "pan", dx: -fx, dy: -fy };
	const turn = way.invertOrbit ? 0.6 : -0.6;
	return { kind: "orbit", dx: fx * turn, dy: fy * turn };
}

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
