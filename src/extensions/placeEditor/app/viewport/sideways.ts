/**
 * The 3D view on a phone held sideways, in the New Layout: what its two rails
 * hold, where the touch sticks may start, and which touch is a stick's.
 *
 * The sticks float. A touch that begins in a zone is a stick once it moves;
 * until then it can still be a tap, a long press, or the first finger of a
 * pinch, so the controller asks here and keeps the rest (`attach`).
 *
 * Pure, so it is tested without a page.
 */

import type { Stick } from "./controller.js";
import type { Tool } from "./tools.js";
import type { Box } from "./touchPlace.js";
import { barGroups, type ViewActionId } from "./viewActions.js";

// -- the rails -----------------------------------------------------------------------

/** What a rail holds that is not one of the view's actions. */
export type RailOwn = "mark" | "more" | "hide" | "show" | "modes" | "save" | "view";
export type RailItem = RailOwn | ViewActionId;

/** A rail's two ends: at the head of the screen, and at the foot, under the thumb. */
export interface Rail {
	head: RailItem[];
	foot: RailItem[];
}

const TOOLS_AT_FOOT: Tool[] = ["select", "move", "rotate", "scale"];

/** The rails, whole or hidden: hidden leaves four at the left thumb, and Show. */
export function rails(hidden: boolean): Record<"left" | "right", Rail> {
	if (hidden)
		return {
			left: { head: [], foot: ["move", "rotate", "scale", "undo"] },
			right: { head: ["show"], foot: [] },
		};
	return {
		left: { head: ["mark", "more"], foot: TOOLS_AT_FOOT },
		right: { head: ["hide", "modes", "save", "view"], foot: ["undo", "redo"] },
	};
}

/**
 * The wide bar's tiles that More holds here: neither on a rail nor among the
 * panels, which More lists on their own.
 */
export function railMore(): ViewActionId[] {
	const { left, right } = rails(false);
	const there: RailItem[] = [...left.head, ...left.foot, ...right.head, ...right.foot];
	return barGroups(false, true)
		.flat()
		.filter((id) => !there.includes(id) && id !== "datamodel" && id !== "properties");
}

// -- the sticks' zones -----------------------------------------------------------------

/** A rail and its gap from the edge; the row and its own. As theme.css draws them. */
const RAIL = 6 + 52;
const ROW = 6 + 44;
/** Between a zone and the rail or the row: a touch there starts no stick. */
export const MARGIN = 16;
/** A touch this near the screen's edge starts none: it is the start of a swipe. */
export const EDGE = 8;
const ZONE = 170;
/** Kept clear between the zones, for Up and Down, and a drag that orbits. */
const MIDDLE = 176;
/** Up and Down: their side, and the gap between the two. */
export const RISE = 44;

export interface Rect {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** Where a touch may start a stick, in a view `width` by `height`. */
export function stickZones(width: number, height: number): Record<Stick, Rect> {
	const inset = RAIL + MARGIN;
	const wide = Math.max(0, Math.min(ZONE, (width - inset * 2 - MIDDLE) / 2));
	const [top, bottom] = [EDGE, height - ROW - MARGIN];
	return {
		move: { left: inset, top, right: inset + wide, bottom },
		look: { left: width - inset - wide, top, right: width - inset, bottom },
	};
}

/** The stick a touch that begins at `x`, `y` of the view would be, or null. */
export function stickAt(x: number, y: number, width: number, height: number): Stick | null {
	const zones = stickZones(width, height);
	for (const stick of ["move", "look"] as const) {
		const z = zones[stick];
		if (x >= z.left && x < z.right && y >= z.top && y < z.bottom) return stick;
	}
	return null;
}

/**
 * Where Up and Down stand: beside the look stick's zone, on its left, for the
 * right thumb to move across to. Sideways is the easier way for a thumb than
 * up (the author, 24 Dec 2026).
 */
export function riseLeft(width: number, height: number): number {
	return stickZones(width, height).look.left - MARGIN - RISE;
}

/** Up and Down as one box, with the 10 pixels between them: there unless the user put them elsewhere. */
export function riseBox(width: number, height: number): Box {
	const h = RISE * 2 + 10;
	return { x: riseLeft(width, height), y: height - ROW - MARGIN - h, w: RISE, h };
}

/**
 * Where the user may put Up and Down: between the rails and over the row. Over
 * a stick's zone too, which starts from all the rest of it.
 */
export function riseArea(width: number, height: number): Box {
	const x = RAIL + EDGE;
	return { x, y: EDGE, w: width - x * 2, h: height - ROW - MARGIN - EDGE };
}

/** What it keeps them off, for the arranging mode to shade: the two rails, and the row. */
export function railsKept(width: number, height: number): Box[] {
	const rail = { y: 6, w: RAIL - 6, h: height - 12 };
	const row = { x: RAIL + EDGE, y: height - ROW, w: width - (RAIL + EDGE) * 2, h: ROW - 6 };
	return [{ ...rail, x: 6 }, { ...rail, x: width - RAIL }, row];
}

// -- the sticks held -------------------------------------------------------------------

/** How far a stick's knob goes from where the thumb landed, in pixels. */
export const STICK_REACH = 44;
/** A little give, so a resting thumb does not drift; within it, a touch is still a tap. */
export const STICK_GIVE = 6;
/** How long after a thumb lands a second finger still makes the two a pinch, moved or not. */
export const PINCH_WITHIN = 200;
/** How long a rail stays asleep once the stick beside it is let go. */
export const RAIL_WAKES = 150;

/** A touch that began in a zone. */
export interface Thumb {
	id: number;
	stick: Stick;
	/** Where it landed, and where it is. */
	from: { x: number; y: number };
	at: { x: number; y: number };
	since: number;
	/** It has moved, or Up or Down was pressed beside it: a stick, and no tap. */
	flying: boolean;
}

/** Draws a stick where the thumb landed, its knob `dx`, `dy` from there; null once it lifts. */
export type ShowStick = (
	stick: Stick,
	thumb: { x: number; y: number; dx: number; dy: number } | null,
) => void;

/** The page's side of the floating sticks. */
export interface StickPad {
	/** The stick a touch that begins at this point of the page would be, or null. */
	at: (x: number, y: number) => Stick | null;
	show: ShowStick;
}

/** The knob's offset, within its reach, and the push it makes, each -1 to 1. */
export function stickPush(dx: number, dy: number) {
	const d = Math.hypot(dx, dy);
	const k = d > STICK_REACH ? STICK_REACH / d : 1;
	const [x, y] = [dx * k, dy * k];
	return d < STICK_GIVE
		? { x, y, push: [0, 0] as const }
		: { x, y, push: [x / STICK_REACH, y / STICK_REACH] as const };
}

/** The thumbs on the floating sticks, at most one to each. */
export class FloatingSticks {
	private held = new Map<number, Thumb>();

	constructor(
		private readonly push: (stick: Stick, x: number, y: number) => void,
		private readonly show: ShowStick,
	) {}

	get size(): number {
		return this.held.size;
	}

	has(id: number): boolean {
		return this.held.has(id);
	}

	/** A touch landed in `stick`'s zone; false where that stick is held already. */
	down(id: number, stick: Stick, x: number, y: number, since: number): boolean {
		for (const thumb of this.held.values()) if (thumb.stick === stick) return false;
		this.held.set(id, { id, stick, from: { x, y }, at: { x, y }, since, flying: false });
		this.show(stick, { x, y, dx: 0, dy: 0 });
		return true;
	}

	/** The thumb moved: answers it, or null where the touch is no stick's. */
	move(id: number, x: number, y: number): Thumb | null {
		const thumb = this.held.get(id);
		if (!thumb) return null;
		thumb.at = { x, y };
		const { from } = thumb;
		const to = stickPush(x - from.x, y - from.y);
		if (Math.hypot(x - from.x, y - from.y) >= STICK_GIVE) thumb.flying = true;
		this.show(thumb.stick, { ...from, dx: to.x, dy: to.y });
		if (thumb.flying) this.push(thumb.stick, ...to.push);
		return thumb;
	}

	/** The thumb lifted, or was taken for something else: the stick is let go. */
	up(id: number): Thumb | null {
		const thumb = this.held.get(id);
		if (!thumb) return null;
		this.held.delete(id);
		this.push(thumb.stick, 0, 0);
		this.show(thumb.stick, null);
		return thumb;
	}

	/**
	 * Another finger landed, on `stick`'s zone or on none. A thumb that has not
	 * flown, or only just landed, is then the first finger of a pinch: let go
	 * here and answered, for the view to take. The other stick's zone is the
	 * other thumb, and changes nothing.
	 */
	joined(stick: Stick | null, now: number): Thumb | null {
		for (const thumb of this.held.values()) {
			if (stick !== null && stick !== thumb.stick) continue;
			if (!thumb.flying || now - thumb.since < PINCH_WITHIN) return this.up(thumb.id);
		}
		return null;
	}

	/** Up or Down was pressed: the thumbs resting on the sticks are flying, not tapping. */
	fly(): void {
		for (const thumb of this.held.values()) thumb.flying = true;
	}

	/** Lets every stick go: the zones have gone, or the canvas has. */
	clear(): void {
		for (const id of [...this.held.keys()]) this.up(id);
	}
}
