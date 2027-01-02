/**
 * Whose a press on a drawn touch stick is while something is drawn in the
 * view (Shape and Sketch). A pen draws through the sticks as if they were not
 * there, and so does a mouse. A finger has them; but the side of the hand that
 * holds a pen lies where the look stick is, and is not one that flies: what
 * lands while the pen is down, or just after it, waits until it goes somewhere.
 *
 * `StickHands` only judges, and is tested without a page; `sticksGiveWay` is
 * the page's side of it.
 */

import { PALM, PALM_FAR, PALM_MOVED } from "../shapes/hands.js";

interface Finger {
	x: number;
	y: number;
	since: number;
	/** It lies there, and the stick has not heard of it. */
	rests: boolean;
}

export class StickHands {
	private penDown = false;
	private penAt = Number.NEGATIVE_INFINITY;
	private readonly fingers = new Map<number, Finger>();

	/** A finger on a stick: false where it may be the hand that holds the pen. */
	down(id: number, x: number, y: number, now: number): boolean {
		const rests = this.penDown || now - this.penAt < PALM;
		this.fingers.set(id, { x, y, since: now, rests });
		return !rests;
	}

	/** It moved. "takes": it went far enough to be meant, and is the stick's from here on. */
	move(id: number, x: number, y: number): "stick" | "rests" | "takes" {
		const one = this.fingers.get(id);
		if (!one?.rests) return "stick";
		if (this.penDown || Math.hypot(x - one.x, y - one.y) < PALM_FAR) return "rests";
		one.rests = false;
		return "takes";
	}

	/** It lifted; whether the stick had it. */
	up(id: number): boolean {
		const one = this.fingers.get(id);
		this.fingers.delete(id);
		return !one?.rests;
	}

	/** The pen came down, anywhere: the fingers that only just had a stick were its hand, and are to let go. */
	penLands(now: number): number[] {
		this.penDown = true;
		this.penAt = now;
		const own: number[] = [];
		for (const [id, one] of this.fingers)
			if (!one.rests && now - one.since < PALM_MOVED) {
				one.rests = true;
				own.push(id);
			}
		return own;
	}

	penLifts(now: number): void {
		this.penDown = false;
		this.penAt = now;
	}
}

/** What a pointer does over the sticks, as the view hears it. */
const HEARD = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;

/**
 * Has the sticks in `touch` give way to what draws on the view: `canvas`, asked
 * for at each press. Until the returned function.
 */
export function sticksGiveWay(
	touch: HTMLElement,
	canvas: () => HTMLElement | null,
	now: () => number = () => performance.now(),
): () => void {
	const hands = new StickHands();
	/** The fingers on them, and what each landed on. */
	const on = new Map<number, Element>();
	/** An event of this one's own, for the stick to hear. */
	let own = false;
	const tell = (to: Element, type: string, e: PointerEvent) => {
		own = true;
		to.dispatchEvent(new PointerEvent(type, e));
		own = false;
	};
	const heard = (e: PointerEvent) => {
		if (own || e.target === touch) return;
		const { pointerId: id, clientX: x, clientY: y, type } = e;
		if (e.pointerType !== "touch") {
			// The canvas takes hold of it as it lands, and has all the rest of it by itself.
			e.stopPropagation();
			if (type === "pointerdown") e.preventDefault();
			canvas()?.dispatchEvent(new PointerEvent(type, e));
			return;
		}
		if (type === "pointerdown") {
			on.set(id, e.target as Element);
			if (!hands.down(id, x, y, now())) e.stopPropagation();
		} else if (type === "pointermove") {
			const whose = hands.move(id, x, y);
			if (whose === "stick") return;
			e.stopPropagation();
			const to = on.get(id);
			if (whose === "takes" && to) tell(to, "pointerdown", e);
		} else {
			on.delete(id);
			if (!hands.up(id)) e.stopPropagation();
		}
	};
	const pen = (e: PointerEvent) => {
		if (e.pointerType !== "pen") return;
		if (e.type !== "pointerdown") return hands.penLifts(now());
		for (const id of hands.penLands(now())) {
			const to = on.get(id);
			// Its own pointer, and not the pen's.
			if (to)
				tell(
					to,
					"pointercancel",
					new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", bubbles: true }),
				);
		}
	};
	for (const type of HEARD) touch.addEventListener(type, heard, true);
	const PEN = ["pointerdown", "pointerup", "pointercancel"] as const;
	for (const type of PEN) addEventListener(type, pen, true);
	return () => {
		for (const type of HEARD) touch.removeEventListener(type, heard, true);
		for (const type of PEN) removeEventListener(type, pen, true);
	};
}
