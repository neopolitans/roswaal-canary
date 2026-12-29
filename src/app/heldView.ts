/**
 * A view moved by a pen or a mouse with the other hand on the keys, the same
 * wherever there is one: with Space held a drag turns it, with Shift as well
 * moves it, and with Ctrl, Cmd or Alt zooms. A pen's button held is as Space
 * is. For a pen display, which has no wheel, and a mouse without one.
 *
 * The keys are read with each move and not at the press: another held halfway
 * is another thing done from where the pointer is, and nothing leaps. Which
 * goes down first is left open, as the system keeps some for itself (Alt and
 * Space on Windows; Cmd or Ctrl and Space on a Mac): once Space is down, the
 * others can join it.
 *
 * With Space a pen need not touch: held just over the view, it moves it.
 */

export type HeldMove = "turn" | "move" | "zoom";

type Keys = Pick<PointerEvent, "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

/** What a drag does with those keys held, once Space or the pen's button is. */
export const heldMove = (e: Keys): HeldMove =>
	e.ctrlKey || e.metaKey || e.altKey ? "zoom" : e.shiftKey ? "move" : "turn";

/** How many times as far off a drag by so many pixels puts it: up and to the right is nearer. */
export const heldZoom = (dx: number, dy: number): number => Math.exp((dy - dx) * 0.006);

/** How many times a view has been moved with a key or a button held. */
let moves = 0;
export const viewMoves = (): number => moves;
export const viewMoved = (): void => {
	moves++;
};

export type HeldEvent = Keys &
	Pick<
		PointerEvent,
		"pointerId" | "pointerType" | "clientX" | "clientY" | "button" | "buttons" | "timeStamp"
	>;

export interface HeldHost {
	/** False while the view is another's to move. */
	on(): boolean;
	/** `button`: it is a pen's button that turns it, and not Space. */
	turn(dx: number, dy: number, button: boolean): void;
	move(dx: number, dy: number): void;
	/** So many times as far off, towards what was at `x`, `y` of the page as this zoom began: `begins` with each. */
	zoom(factor: number, x: number, y: number, begins: boolean): void;
	/**
	 * What a pen's button is with the pen down: held like Space, or, for a view
	 * that does something of its own with it, the view's.
	 */
	button: "held" | "own";
	/** Space tapped, or held still, is for something there: a pen in the air waits a little before it turns the view. */
	taps?: boolean;
}

/** How far a press with a pen's button goes before it is no press for a menu, in pixels. */
const SLOP = 5;
/**
 * How far a pen in the air goes with Shift and Space before the view goes with
 * it: those let go of open the search for an action (`actions/open.ts`), and a
 * hand that holds a pen over the view is never quite still.
 */
export const AIR_SLOP = 6;
/**
 * And how long they are held before it does, in milliseconds: pressing them
 * with one hand moves the pen in the other by more than that. Let go of
 * sooner they open the search, however far the pen went.
 */
export const AIR_WAIT = 250;
/**
 * Space by itself is tapped or held still for the menu at the hand, which a pen
 * over the view must not take for a turn of it. Gone this far, in pixels, it is
 * one, however soon.
 */
export const AIR_FAR = 24;
/** The button of a pen, in `buttons`. */
const BARREL = 2;

/** Whose each pointer is, and what it does: no page needed. */
export class HeldPointer {
	space = false;
	private now: {
		id: number;
		x: number;
		y: number;
		/** It is not down, but held over the view. */
		air: boolean;
		barrel: boolean;
		does: HeldMove | null;
		at: { x: number; y: number };
		way: number;
		/** It has not gone far enough yet to be meant, nor been held long enough. */
		still: boolean;
		since: number;
		/** It has been over the view for as long as a tap takes. */
		settled: boolean;
		/** Down, it is a press until it has gone as far as a drag. */
		waits: boolean;
	} | null = null;

	constructor(private readonly host: HeldHost) {}

	/** A pen or a mouse that is down for the view's own: it is not held over it. */
	private theirs: number | null = null;

	/** What it does now, for the pointer to show; null while nothing is held. */
	get does(): HeldMove | null {
		return this.now?.does ?? null;
	}

	/** A pointer that is down is this one's. */
	get pressed(): boolean {
		return this.now !== null && !this.now.air;
	}

	/** Answers whether the press is this one's, and nobody else's. */
	down(e: HeldEvent): boolean {
		const { now } = this;
		if (e.pointerType === "touch") return now !== null && !now.air;
		if (now && !now.air) return true;
		this.now = null;
		if (!this.host.on()) {
			this.theirs = e.pointerId;
			return false;
		}
		const barrel = e.pointerType === "pen" && (e.buttons & BARREL) > 0;
		const held = this.space ? e.button === 0 || barrel : barrel && this.host.button === "held";
		if (!held) {
			this.theirs = e.pointerId;
			return false;
		}
		this.begin(e, false, barrel && !this.space);
		return true;
	}

	/**
	 * A press the view has found to be this one's: with Ctrl, where nothing of
	 * its own is under it. One that stays where it is does nothing.
	 */
	take(e: HeldEvent): void {
		this.theirs = null;
		this.begin(e, false, false);
		if (this.now) this.now.waits = true;
	}

	private begin(
		{ pointerId: id, clientX: x, clientY: y, shiftKey, timeStamp: since }: HeldEvent,
		air: boolean,
		barrel: boolean,
	) {
		const still = air && !barrel && (shiftKey || !!this.host.taps);
		this.now = {
			id,
			x,
			y,
			air,
			barrel,
			does: null,
			at: { x, y },
			way: 0,
			still,
			since,
			settled: false,
			waits: barrel && !air,
		};
	}

	move(e: HeldEvent): boolean {
		const { now, host } = this;
		if (e.pointerType === "pen" && (!now || now.air)) {
			const barrel = (e.buttons & BARREL) > 0;
			const down = (e.buttons & 1) > 0 || this.theirs === e.pointerId;
			const held = (this.space || barrel) && !down && host.on();
			if (!held) this.now = null;
			else if (!now) this.begin(e, true, barrel && !this.space);
			if (!held || !now) return held;
		}
		if (!now || now.id !== e.pointerId) return false;
		const dx = e.clientX - now.x;
		const dy = e.clientY - now.y;
		now.way = Math.max(now.way, Math.hypot(e.clientX - now.at.x, e.clientY - now.at.y));
		if (now.still) {
			const young = e.timeStamp - now.since < AIR_WAIT;
			const does = heldMove(e);
			if (does === "turn" && (young ? now.way < AIR_FAR : !now.settled)) {
				// What it wandered so far was the other hand's: from here on it is meant.
				if (!young) {
					now.settled = true;
					now.at = { x: e.clientX, y: e.clientY };
					now.way = 0;
				}
				now.x = e.clientX;
				now.y = e.clientY;
				return true;
			}
			if (now.way < AIR_SLOP && does !== "zoom") return true;
			if (does === "move" && young) {
				// From where it is by then: the view does not jump to make up for it.
				now.x = e.clientX;
				now.y = e.clientY;
				return true;
			}
			now.still = false;
			now.at = { x: now.x, y: now.y };
		}
		// A press with the button that stays where it is, is one for the menu.
		if (now.waits && now.way < SLOP) return true;
		const does = heldMove(e);
		const begins = does !== now.does;
		if (begins && now.does !== null) now.at = { x: now.x, y: now.y };
		now.does = does;
		now.x = e.clientX;
		now.y = e.clientY;
		viewMoved();
		if (does === "zoom") host.zoom(heldZoom(dx, dy), now.at.x, now.at.y, begins);
		else if (does === "move") host.move(dx, dy);
		else host.turn(dx, dy, now.barrel);
		return true;
	}

	/** Let go. Null where it was not this one's; else whether it was a press of the pen's button, and no drag. */
	up(e: Pick<HeldEvent, "pointerId">): { pressed: boolean } | null {
		const { now } = this;
		if (this.theirs === e.pointerId) this.theirs = null;
		if (!now || now.air || now.id !== e.pointerId) return null;
		this.now = null;
		return { pressed: now.barrel && now.way < SLOP };
	}

	/** The pointer is off the view. */
	leave(): void {
		if (this.now?.air) this.now = null;
	}

	/** A drag of the pen's button is under way, or has been. */
	get barrel(): boolean {
		return this.now?.barrel ?? false;
	}
}

const ASKING = '[role$="dialog"], [role="menu"], dialog[open]';
export const TYPED =
	"input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]:not([contenteditable=false])";

const PRESSED = "button, a[href], input, summary, [role=slider]";
/** The hand has pressed something since Tab was: what has the keyboard was not brought it to be pressed by it. */
let pointed = true;
// None in a test with no page.
if (typeof window !== "undefined") {
	window.addEventListener("pointerdown", () => (pointed = true), true);
	window.addEventListener("keydown", (e) => e.key === "Tab" && (pointed = false), true);
}
/**
 * Whether Space and Enter are that control's: it was reached with Tab. After
 * a click a button keeps the keyboard, and `:focus-visible` is true of it as
 * soon as any key is down.
 */
export const isKeyed = (target: Element | null): boolean =>
	!pointed && (target?.matches(PRESSED) ?? false);

/** Where Alt means something: the views of a place, of a graph and of a project's map. */
const ALT_AREAS = ".viewport, .canvas, .curve-graph";
/**
 * Alt let go of by itself opens the browser's own menu, on Windows and Linux,
 * and the next key is that menu's. Where Alt turns a view or speeds a scroll it
 * is the page's: while the pointer is over such a place, or was pressed or
 * scrolled there meanwhile. Elsewhere it stays the browser's.
 */
export class AltKept {
	private over = false;
	private kept = false;
	/** A pointer moves, presses or scrolls; `there`: over such a place. */
	pointer(there: boolean, alt: boolean, acts: boolean): void {
		this.over = there;
		if (there && alt && acts) this.kept = true;
	}
	/** Alt goes down, again and again while it is held, or up: true where the page keeps it. */
	key(down: boolean): boolean {
		this.kept ||= down && this.over;
		const { kept } = this;
		if (!down) this.kept = false;
		return kept;
	}
}
if (typeof window !== "undefined") {
	const alt = new AltKept();
	const moved = (e: PointerEvent | WheelEvent) => {
		const there = e.target instanceof Element && e.target.closest(ALT_AREAS) !== null;
		alt.pointer(there, e.altKey, e.type !== "pointermove" || e.buttons !== 0);
	};
	for (const type of ["pointermove", "pointerdown", "wheel"] as const)
		window.addEventListener(type, moved, { capture: true, passive: true });
	for (const type of ["keydown", "keyup"] as const)
		window.addEventListener(
			type,
			(e) => {
				if (e.key !== "Alt" || (e.target instanceof Element && e.target.closest(TYPED))) return;
				if (alt.key(type === "keydown")) e.preventDefault();
			},
			true,
		);
}

export const isSpace = (e: Pick<KeyboardEvent, "code" | "key">): boolean =>
	e.code === "Space" || e.key === " ";

/**
 * Whether Space is held for the view: not while something is typed, nor on a
 * button that has the keyboard. Heard until the returned function; `claims`,
 * asked at each press, is whether it is the view's at all.
 */
export function listenSpace(claims: (e: KeyboardEvent) => boolean, set: (on: boolean) => void) {
	let held = false;
	const put = (on: boolean) => {
		if (on === held) return;
		held = on;
		set(on);
	};
	const down = (e: KeyboardEvent) => {
		// Alt by itself would open the browser's menu as it is let go.
		if (held && e.key === "Alt") return e.preventDefault();
		if (!isSpace(e)) return;
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest(TYPED) || isKeyed(target)) return;
		if (document.querySelector(ASKING) || !claims(e)) return;
		// Not the page's to scroll by, nor a press of the button used last.
		e.preventDefault();
		put(true);
	};
	const up = (e: KeyboardEvent) => {
		if (held && (e.key === "Alt" || isSpace(e))) e.preventDefault();
		// A Mac says nothing of a key let go while Cmd is down: with that up, only
		// a Space still held says so again.
		if (isSpace(e) || e.key === "Meta") put(false);
	};
	const lost = () => put(false);
	addEventListener("keydown", down, true);
	addEventListener("keyup", up, true);
	addEventListener("blur", lost);
	return () => {
		removeEventListener("keydown", down, true);
		removeEventListener("keyup", up, true);
		removeEventListener("blur", lost);
		lost();
	};
}

/** Stops the view being moved so. */
export type HeldView = (() => void) & { take(e: PointerEvent): void };

/** How long after its press a pen's button may still bring the browser's own menu, in milliseconds. */
const MENU_LATE = 400;

/**
 * Moves the view in `area` by `host`, heard before whatever is in it. `is`:
 * the target is the view, and not something laid over it. Until the returned
 * function, whose `take` gives it a press the view has heard (`HeldPointer`).
 */
export function attachHeldView(
	area: HTMLElement,
	host: HeldHost,
	is: (target: Element) => boolean = () => true,
): HeldView {
	const held = new HeldPointer(host);
	const show = () => {
		const does = held.does ?? (held.space ? "turn" : null);
		if (does) area.dataset.held = does;
		else delete area.dataset.held;
	};
	let over = false;
	/** The browser's own menus are kept back until then: one is asked for here, for a press that was no drag. */
	let quietUntil = 0;
	const mine = (e: Event) => {
		e.preventDefault();
		e.stopPropagation();
		show();
	};
	const down = (e: PointerEvent) => {
		if (!(e.target instanceof Element) || !is(e.target) || !held.down(e)) return;
		area.setPointerCapture(e.pointerId);
		if (held.barrel) quietUntil = Number.POSITIVE_INFINITY;
		const field = document.activeElement;
		if (field instanceof HTMLElement && field.matches(TYPED)) field.blur();
		mine(e);
	};
	const take = (e: PointerEvent) => {
		if (!host.on()) return;
		held.take(e);
		area.setPointerCapture(e.pointerId);
		show();
	};
	const move = (e: PointerEvent) => {
		over = true;
		if (e.target instanceof Element && (held.pressed || is(e.target)) && held.move(e)) {
			if (held.barrel && e.buttons !== 0) quietUntil = Number.POSITIVE_INFINITY;
			mine(e);
		} else {
			if (quietUntil === Number.POSITIVE_INFINITY) quietUntil = performance.now() + MENU_LATE;
			show();
		}
	};
	const up = (e: PointerEvent) => {
		const was = held.up(e);
		if (!was) return;
		mine(e);
		if (quietUntil !== Number.POSITIVE_INFINITY) return;
		quietUntil = performance.now() + MENU_LATE;
		if (!was.pressed || e.type !== "pointerup") return;
		const { clientX, clientY, ctrlKey, metaKey, shiftKey, altKey } = e;
		document.elementFromPoint(clientX, clientY)?.dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
				button: 2,
				...{ clientX, clientY, ctrlKey, metaKey, shiftKey, altKey },
			}),
		);
	};
	const menu = (e: Event) => {
		if (!e.isTrusted || performance.now() > quietUntil) return;
		e.preventDefault();
		e.stopPropagation();
	};
	const left = () => {
		over = false;
		held.leave();
		show();
	};
	const seen = () =>
		area.getClientRects().length > 0 && getComputedStyle(area).visibility !== "hidden";
	const deaf = listenSpace(
		({ target }) =>
			host.on() &&
			seen() &&
			(over || target === document.body || (target instanceof Node && area.contains(target))),
		(on) => {
			held.space = on;
			if (!on) held.leave();
			show();
		},
	);
	const heard = [
		["pointerdown", down],
		["pointermove", move],
		["pointerup", up],
		["pointercancel", up],
		["lostpointercapture", up],
		["contextmenu", menu],
	] as const;
	for (const [type, run] of heard) area.addEventListener(type, run as EventListener, true);
	area.addEventListener("pointerleave", left);
	const stop = () => {
		deaf();
		for (const [type, run] of heard) area.removeEventListener(type, run as EventListener, true);
		area.removeEventListener("pointerleave", left);
		delete area.dataset.held;
	};
	return Object.assign(stop, { take });
}
