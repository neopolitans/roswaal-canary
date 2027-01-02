/**
 * Whose each pointer over the view is while shapes are worked on: a line, a
 * grip, the camera's, or a palm's.
 *
 * It hears every pointer before the view does (`session.ts`). What it answers
 * true for is its own, and the view and its touch sticks never see it; the
 * rest are theirs as ever, so two fingers pinch, a stick flies and a right
 * drag looks as they always do.
 *
 * A mouse, a pen and fingers are used side by side, each by what it says it
 * is and with no switch between: a mouse draws and picks as a mouse, its wheel
 * and its other buttons the view's, whether or not a pen has been seen. Only a
 * finger's part goes by that. A pen draws, and once one has been seen fingers
 * move the view alone, unless they are set to draw too. Of a pen and a mouse
 * the one that is down goes on; either comes before the fingers, which let go
 * of the view as it lands. A palm down just before a pen has the view go back
 * to where it was, and one that lands while the pen is down is nobody's, as is
 * one just after it lifts until it goes somewhere. Without a pen one finger
 * draws; a second makes the two a pinch and the line is dropped, until the
 * line is well under way, when a finger more changes nothing. A touch the
 * device takes away (a palm it knew, a swipe between apps) never was; a pen's
 * line taken away is kept.
 *
 * No page is needed to test it: an event is what `HandEvent` asks of one.
 */

import {
	AIR_FAR,
	AIR_SLOP,
	AIR_WAIT,
	type HeldMove,
	heldMove,
	heldZoom,
	viewMoved,
} from "../../../../app/heldView.js";
import type { SculptTool } from "./sculpture.js";

export type HandEvent = Pick<
	PointerEvent,
	| "type"
	| "pointerId"
	| "pointerType"
	| "clientX"
	| "clientY"
	| "button"
	| "buttons"
	| "ctrlKey"
	| "metaKey"
	| "shiftKey"
	| "altKey"
	| "pressure"
	| "tiltX"
	| "tiltY"
	| "timeStamp"
> & { altitudeAngle?: number; getCoalescedEvents?: () => HandEvent[] };

export interface Hover {
	x: number;
	y: number;
	pen: boolean;
	/** As it was heard: how a pen leans over the view. */
	by?: HandEvent;
}

/** What the hands do, and what they ask of the view. Places are in CSS pixels of the page. */
export interface HandsHost {
	tool(): SculptTool;
	/** The next tap ties a loop. */
	looping(): boolean;
	/** Fingers draw though a pen has been seen. */
	/** There is something there that a finger takes hold of, whoever draws. */
	grips?(x: number, y: number): boolean;
	fingersDraw(): boolean;
	/** Takes hold of the grip at the press, where there is one. */
	take(e: HandEvent): boolean;
	/** The grip held follows the hand, once it has moved enough to mean it. `first`: the first such move. */
	drag(e: HandEvent, first: boolean): void;
	/** How far what was just taken hold of may go and still be tapped, in pixels; undefined for as far as any. */
	slop?(e: HandEvent): number | undefined;
	/** A line begins; false where one cannot. */
	begin(e: HandEvent): boolean;
	/** The line goes on through `samples`. */
	draw(samples: readonly HandEvent[]): void;
	/** The line or the grip let go, and kept. `moved`: it was more than a tap. */
	release(e: HandEvent, moved: boolean): void;
	/** Another finger put down beside a line, or lifted again: whether the line has a use for it. */
	beside(on: boolean): boolean;
	/** The line or the grip let go of, and all as it was. */
	drop(): void;
	/** So many fingers tapped the view together. */
	fingers(count: number): void;
	/** A press let go where it was; `more`: with Shift or Ctrl, which adds. */
	tap(x: number, y: number, more: boolean): void;
	/** A finger held where it was: the menu of what is there. False where there is none. */
	menu?(x: number, y: number, touch: boolean): boolean;
	/** A pen's button, or a mouse's right one, pressed and let go where it was. */
	button?(x: number, y: number, touch: boolean): void;
	/** A pen or a mouse over the view with nothing pressed, or null once it is not. */
	hover(at: Hover | null): void;
	penSeen(): void;
	capture(id: number): void;
	turn(dx: number, dy: number): void;
	pan(dx: number, dy: number): void;
	/** So many times as far off, towards what was at `x`, `y` as this zoom began: `begins` with each. */
	zoom(factor: number, x: number, y: number, begins: boolean): void;
	/** Where the camera is: called to put it back. */
	pose(): () => void;
	/** The view lets go of every pointer it has. */
	letGo(): void;
	/** A touch of this one's is the view's from here on: the first finger of a pinch. */
	give(id: number, type: string, at: { t: number; x: number; y: number }): void;
	/** The touch is on one of the view's sticks. */
	onStick(id: number): boolean;
}

/** How far a press goes before it is a drag, in pixels. */
const SLOP: Record<string, number> = { touch: 7, pen: 5 };
const MOUSE_SLOP = 3;
/** And a click with a key held, which picks several: a quick hand slips by more than a still one. */
const ADDS_SLOP = 8;
/** How long after a pen's last word a touch is taken for the hand that holds it, in milliseconds, until it goes this far, in pixels. */
export const PALM = 350;
export const PALM_FAR = 22;
const PEN_LOST = 3000;
/** A camera moved by a palm for less than this goes back as the pen lands. */
export const PALM_MOVED = 500;
/** A finger held where it landed for so long asks for a menu, in milliseconds. */
const HELD = 500;
/** The pen's button let go again within so long, in milliseconds, and so near, in pixels, was tapped: more turns the view. */
const TAPPED = { ms: 300, far: 6 };
/** A line this far and this old is not dropped for a second finger. */
const UNDER_WAY = { far: 40, ms: 350 };
/** Fingers down and up again within so long, none moving further than so many pixels, are a tap of them all. */
const TOGETHER = { ms: 320, far: 14 };

interface Pointer {
	x: number;
	y: number;
	kind: string;
	/** The view's, and not this one's. */
	view: boolean;
	/** A pen held over the view that turns it: it is not down. */
	air: boolean;
	/** Where one landed that may be a palm. */
	palm?: { x: number; y: number };
}

interface Press {
	id: number;
	x: number;
	y: number;
	since: number;
	way: number;
	/** Past its slop: a drag, and no tap. */
	far: boolean;
	slop: number;
	/** Space alone, by a pen in the air: it may be only tapped, or held still for the menu (`handKey.ts`). */
	settles?: boolean;
	/** What it does as it moves. */
	does: "line" | "grip" | "turn" | "view";
	/** Turning the view, with other keys it moves it or zooms: which was last, and where it was as that began. */
	by: HeldMove | null;
	at: { x: number; y: number };
	/** Space, the pen's button or the View button is what turns it: Alt zooms then. */
	held: boolean;
	/** Let go where it was, it picks. */
	taps: boolean;
	/** It does nothing else, however far it goes: a mouse's, with Shift. */
	picks: boolean;
	/** By a pen's button, or a mouse's right one. */
	button: boolean;
}

export class Hands {
	private readonly pointers = new Map<number, Pointer>();
	private press: Press | null = null;
	/** The finger beside a line that the line has a use for. */
	private besides: number | null = null;
	private penAt = Number.NEGATIVE_INFINITY;
	/** A pen has been seen: from then on a finger is not taken to be one that draws. */
	pen = false;
	/** Space is held: the view turns. */
	private space = false;
	/** Every drag turns the view, and nothing is picked. */
	look = false;
	/** The fingers down now, or just up: how many at most, since when, and how far one has gone. */
	private together: { most: number; since: number; far: number } | null = null;
	/** Since when the view has had fingers, and the camera before them. */
	private viewed: { since: number; back: () => void } | null = null;

	constructor(
		private readonly host: HandsHost,
		private readonly now: () => number = () => performance.now(),
	) {}

	/** A line is being drawn, or a grip held. */
	get busy(): boolean {
		return this.press?.does === "line" || this.press?.does === "grip";
	}

	/** Space is held. */
	get holds(): boolean {
		return this.space;
	}

	holdSpace(on: boolean): void {
		this.space = on;
		if (on) this.host.hover(null);
	}

	/** Whatever is in hand is let go of, and put back as it was. */
	cancel(): boolean {
		const { busy } = this;
		if (busy) this.host.drop();
		if (this.press && this.press.does !== "view") this.press = null;
		return busy;
	}

	private sawPen(): void {
		if (this.pen) return;
		this.pen = true;
		this.host.penSeen();
	}

	down(e: HandEvent): boolean {
		const { host, pointers } = this;
		const pen = e.pointerType === "pen";
		const touch = e.pointerType === "touch";
		const now = this.now();
		if (touch && this.press?.does === "line" && this.besides === null && host.beside(true)) {
			this.besides = e.pointerId;
			return true;
		}
		if (!touch) {
			for (const [id, p] of pointers) {
				if (p.air) pointers.delete(id);
				// A second pen, or the mouse beside it: the one that is down goes on.
				else if (p.kind !== "touch") return true;
			}
			if (pen) {
				this.penAt = now;
				host.hover(null);
			}
			// Before the fingers: a palm already down is let go, and its camera goes back.
			const palm = pen && this.viewed && now - this.viewed.since < PALM_MOVED;
			if (palm) this.viewed?.back();
			this.cancel();
			this.press = null;
			const had = pointers.size;
			for (const [id, p] of pointers) if (!p.view || !host.onStick(id) || palm) pointers.delete(id);
			if (!this.some((p) => p.view)) this.viewed = null;
			if (pen || pointers.size < had) host.letGo();
			if (pen) this.sawPen();
		} else {
			if (this.some((p) => p.kind !== "touch" && !p.air)) return true;
			if (now - this.penAt < PALM) {
				// The hand that holds the pen, unless it goes on to move the view.
				const { clientX: x, clientY: y } = e;
				pointers.set(e.pointerId, { x, y, kind: "touch", view: false, air: false, palm: { x, y } });
				return true;
			}
		}

		const others = [...pointers].filter(([id, p]) => !p.palm && !host.onStick(id));
		if (touch) {
			if (others.length === 0) this.together = { most: 0, since: now, far: 0 };
			if (this.together) this.together.most = Math.max(this.together.most, others.length + 1);
		}
		const me: Pointer = {
			x: e.clientX,
			y: e.clientY,
			kind: e.pointerType,
			view: false,
			air: false,
		};
		if (others.length > 0) {
			const { press } = this;
			if (this.busy && press) {
				if (press.way > UNDER_WAY.far && now - press.since > UNDER_WAY.ms) return true;
				host.drop();
			}
			this.press = null;
			this.watch();
			for (const [id, p] of others) {
				if (p.view) continue;
				p.view = true;
				host.give(id, p.kind, { t: e.timeStamp, x: p.x, y: p.y });
			}
			pointers.set(e.pointerId, { ...me, view: true });
			return false;
		}

		const tool = host.tool();
		const side =
			e.button === 1 ||
			e.button === 2 ||
			(e.buttons & 2) > 0 ||
			this.space ||
			this.look ||
			((e.ctrlKey || e.metaKey) && !touch) ||
			// A pen's moves the view with Shift while drawing; with something to pick, it adds.
			(e.shiftKey && !touch && tool !== "edit");
		// The camera's, as it is in the place.
		const alt = e.altKey;
		const looks =
			side ||
			alt ||
			(tool !== "edit" &&
				(host.looping() ||
					(touch && this.pen && !host.fingersDraw() && !host.grips?.(e.clientX, e.clientY))));
		// A mouse has other buttons for the view: with Shift its left one only picks,
		// or a click that slipped took the view along. A pen has no such buttons.
		const adds = e.shiftKey || e.ctrlKey || e.metaKey;
		const alone = e.shiftKey && !e.ctrlKey && !e.metaKey && !alt && !this.space && !this.look;
		const slop = SLOP[e.pointerType] ?? MOUSE_SLOP;
		const press: Press = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			since: now,
			way: 0,
			far: false,
			slop: adds ? Math.max(slop, ADDS_SLOP) : slop,
			picks: e.pointerType === "mouse" && e.button === 0 && alone,
			does: "turn",
			by: null,
			at: { x: e.clientX, y: e.clientY },
			held: this.space || this.look || (e.buttons & 2) > 0,
			button: !touch && !this.space && (e.button === 2 || (e.buttons & 2) > 0),
			// A click with Ctrl adds, as in the place, and one with Shift where lines are drawn takes more: only a drag of it moves the view.
			taps:
				!alt &&
				(!side ||
					(e.button === 0 &&
						!this.space &&
						!this.look &&
						(tool === "edit" || (tool === "draw" && e.shiftKey && !e.ctrlKey && !e.metaKey)))),
		};
		this.press = press;
		pointers.set(e.pointerId, me);
		if (!looks) {
			if (tool !== "edit") {
				if (host.begin(e)) press.does = "line";
			} else if (host.take(e)) {
				press.does = "grip";
				press.slop = Math.max(slop, host.slop?.(e) ?? 0);
			}
		}
		// The camera's: a finger's drag and a mouse's other buttons are the view's own.
		const viewHas = touch || (!pen && !this.space && (e.button !== 0 || alt));
		if (press.does === "turn" && viewHas) {
			press.does = "view";
			me.view = true;
			this.watch();
			return false;
		}
		host.capture(e.pointerId);
		return true;
	}

	move(e: HandEvent): boolean {
		const { host, pointers } = this;
		let me = pointers.get(e.pointerId);
		if (e.pointerType === "pen" && (!me || me.air)) {
			const turns = (e.buttons & 2) > 0 || this.space;
			if (!turns || (!me && pointers.size > 0)) {
				const { press } = this;
				if (me) {
					pointers.delete(e.pointerId);
					this.press = null;
				}
				this.sawPen();
				if (me && press && this.wasTapped(press)) host.button?.(press.x, press.y, true);
				this.air = { x: e.clientX, y: e.clientY, pen: true, by: e };
				host.hover(this.air);
				this.lostSoon();
				return true;
			}
			// Held over the view with its button down, or Space: it turns the view.
			if (!me) {
				host.hover(null);
				const button = !this.space;
				me = { x: e.clientX, y: e.clientY, kind: "pen", view: false, air: true };
				pointers.set(e.pointerId, me);
				this.press = {
					id: e.pointerId,
					x: e.clientX,
					y: e.clientY,
					since: this.now(),
					way: 0,
					// With Shift as well, a hand that is not quite still is not moving it: see AIR_SLOP.
					// And its button alone may be only tapped.
					far: false,
					slop: button && !e.shiftKey ? TAPPED.far : AIR_SLOP,
					settles: !e.shiftKey && !button,
					does: "turn",
					by: null,
					at: { x: e.clientX, y: e.clientY },
					held: true,
					taps: false,
					picks: false,
					button,
				};
			}
		}
		if (!me) {
			// A finger on the view, or resting, is not in a mouse's way.
			if (e.pointerType === "mouse" && !this.some((p) => p.kind !== "touch") && !this.busy)
				host.hover({ x: e.clientX, y: e.clientY, pen: false });
			return false;
		}
		if (me.kind === "pen") this.penAt = this.now();
		const dx = e.clientX - me.x;
		const dy = e.clientY - me.y;
		me.x = e.clientX;
		me.y = e.clientY;
		if (me.palm) {
			if (Math.hypot(me.x - me.palm.x, me.y - me.palm.y) < PALM_FAR) return true;
			if (this.some((p) => p.kind !== "touch" && !p.air) || this.busy) return true;
			me.palm = undefined;
			me.view = true;
			this.watch();
			host.give(e.pointerId, me.kind, { t: e.timeStamp, x: me.x, y: me.y });
			return false;
		}
		if (this.together) this.together.far += Math.hypot(dx, dy);
		const { press } = this;
		if (!press || press.id !== e.pointerId) return !me.view;
		press.way = Math.max(press.way, Math.hypot(me.x - press.x, me.y - press.y));
		if (press.settles) {
			const does = heldMove(e);
			const young = this.now() - press.since < AIR_WAIT;
			if (does === "turn" && young && press.way < AIR_FAR) return true;
			press.settles = false;
			if (does === "zoom") press.way = press.slop;
			// What it wandered so far was the other hand's: from here on it is meant.
			else if (does === "turn" && !young) {
				press.x = press.at.x = me.x;
				press.y = press.at.y = me.y;
				press.way = 0;
				return true;
			}
		}
		const first = !press.far && press.way >= press.slop;
		if (first) press.far = true;
		switch (press.does) {
			case "view":
				return false;
			case "line": {
				const some = e.getCoalescedEvents?.() ?? [];
				host.draw(some.length > 0 ? some : [e]);
				return true;
			}
			case "grip":
				if (press.far) host.drag(e, first);
				return true;
			default:
				if (!press.far || press.picks) return true;
				this.moveView(press, e, dx, dy);
				return true;
		}
	}

	/** The keys are read as it goes on: another held is another thing done, from where the pointer is. */
	private moveView(press: Press, e: HandEvent, dx: number, dy: number): void {
		const { host } = this;
		const { shiftKey, ctrlKey, metaKey } = e;
		const by =
			e.buttons === 4
				? "move"
				: heldMove({ shiftKey, ctrlKey, metaKey, altKey: e.altKey && press.held });
		const begins = by !== press.by;
		if (begins && press.by) press.at = { x: e.clientX - dx, y: e.clientY - dy };
		press.by = by;
		viewMoved();
		if (by === "zoom") host.zoom(heldZoom(dx, dy), press.at.x, press.at.y, begins);
		else if (by === "move") host.pan(dx, dy);
		else host.turn(dx, dy);
	}

	/** A pointer lifted, was taken away, or lost: `pointerup`, `pointercancel` or `lostpointercapture`. */
	up(e: HandEvent): boolean {
		const { host, pointers } = this;
		if (e.pointerId === this.besides) {
			this.besides = null;
			host.beside(false);
			return true;
		}
		const me = pointers.get(e.pointerId);
		if (!me || me.air) return false;
		const { type } = e;
		// The view's own touch loses its capture as the view is done with it.
		if (type === "lostpointercapture" && me.view) return false;
		pointers.delete(e.pointerId);
		if (me.kind === "pen") this.penAt = this.now();
		if (!this.some((p) => p.view)) this.viewed = null;
		if (me.kind === "touch" && pointers.size === 0) this.tapped(type !== "pointerup");
		const { press } = this;
		if (!press || press.id !== e.pointerId) return !me.view;
		this.press = null;
		const gone = type !== "pointerup";
		if (press.does === "line" || press.does === "grip") {
			// As if it never happened: the device took a finger away. A pen's line is kept.
			if (gone && me.kind === "touch") {
				host.drop();
				return true;
			}
			const held = me.kind === "touch" && !press.far && this.now() - press.since >= HELD;
			if (held && press.does === "line" && host.menu?.(e.clientX, e.clientY, true)) {
				host.drop();
				return true;
			}
			host.release(e, press.far);
		} else if (!gone && this.wasTapped(press))
			host.button?.(e.clientX, e.clientY, me.kind === "pen");
		if (!gone && !press.far && press.taps)
			host.tap(e.clientX, e.clientY, e.shiftKey || e.ctrlKey || e.metaKey);
		return !me.view;
	}

	private wasTapped({ button, far, since }: Press): boolean {
		return button && !far && this.now() - since < TAPPED.ms;
	}

	/** The last finger is up: two or more that did nothing else tapped. */
	private tapped(gone: boolean): void {
		const { together } = this;
		this.together = null;
		if (gone || !together || together.most < 2) return;
		if (this.now() - together.since < TOGETHER.ms && together.far < TOGETHER.far * together.most)
			this.host.fingers(together.most);
	}

	/** A pen lifted out of the screen's reach may go without a word: so long after its last one it is not there, in milliseconds. */
	private lostSoon(): void {
		clearTimeout(this.lost);
		this.lost = setTimeout(() => this.host.hover(null), PEN_LOST);
	}
	private lost: ReturnType<typeof setTimeout> | undefined;
	/** Where the pen was over the view last. */
	private air: Parameters<HandsHost["hover"]>[0] = null;
	/** Its size is being pulled, and something else has the pen meanwhile: the ring it draws with stays, to be seen. */
	stays(): void {
		if (!this.air) return;
		this.host.hover(this.air);
		this.lostSoon();
	}

	/** The pointer has gone off the view. */
	leave(e: HandEvent): void {
		this.air = null;
		if (this.pointers.get(e.pointerId)?.air) {
			this.pointers.delete(e.pointerId);
			this.press = null;
		}
		this.host.hover(null);
	}

	private some(is: (p: Pointer) => boolean): boolean {
		for (const p of this.pointers.values()) if (is(p)) return true;
		return false;
	}

	/** The view has a finger from now, if it had none. */
	private watch(): void {
		this.viewed ??= { since: this.now(), back: this.host.pose() };
	}
}
