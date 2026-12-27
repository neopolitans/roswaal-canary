/**
 * The page's side of a session: its pointers, heard before the view's own,
 * and its keys, before anyone's. Nothing is heard but while one is out.
 */

import type { Actions } from "../../../../app/actions/action.js";
import { askedOf } from "../../../../app/actions/ask.js";
import { heard } from "../../../../app/actions/keys.js";
import { type Offer, offer, offersOf } from "../../../../app/actions/offers.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { isKeyed, isSpace, listenSpace } from "../../../../app/heldView.js";
import { whichKey } from "../../../../app/whichKey.js";
import { askHand } from "./handAsks.js";
import type { HandEvent, Hands } from "./hands.js";
import type { ShapesSession } from "./session.js";
import { isTyping } from "./typeAhead.js";

const POINTERS = [
	"pointerdown",
	"pointermove",
	"pointerup",
	"pointercancel",
	"lostpointercapture",
] as const;

/**
 * The pointers over `canvas`, heard on the way down to it: those that are
 * `hands`' never reach the view. `keep`: the page may be going, and what is
 * done is to be kept. Until the returned function.
 */
export function listenHands(hands: Hands, canvas: HTMLElement, keep: () => void): () => void {
	const around = canvas.parentElement ?? canvas;
	const heard = (e: PointerEvent) => {
		if (e.target !== canvas) return;
		const event = e as unknown as HandEvent;
		const mine =
			e.type === "pointerdown"
				? hands.down(event)
				: e.type === "pointermove"
					? hands.move(event)
					: hands.up(event);
		if (!mine) return;
		e.stopPropagation();
		if (e.type !== "pointerdown") return;
		// The press's own default goes, and with it a field's giving up the keyboard.
		e.preventDefault();
		const field = document.activeElement;
		if (field instanceof HTMLElement && field.matches(`input, textarea, :is(${CARDS}) *`))
			field.blur();
	};
	const left = (e: PointerEvent) => hands.leave(e as unknown as HandEvent);
	// A finger or a pen held down: Safari selects or zooms unless the touch itself is refused.
	const still = (e: Event) => e.preventDefault();
	const away = () => {
		if (document.visibilityState === "hidden") keep();
	};
	for (const type of POINTERS) around.addEventListener(type, heard, true);
	canvas.addEventListener("pointerleave", left);
	for (const type of ["touchstart", "touchmove"] as const)
		canvas.addEventListener(type, still, { passive: false });
	document.addEventListener("visibilitychange", away);
	addEventListener("pagehide", keep);
	return () => {
		for (const type of POINTERS) around.removeEventListener(type, heard, true);
		canvas.removeEventListener("pointerleave", left);
		for (const type of ["touchstart", "touchmove"] as const)
			canvas.removeEventListener(type, still);
		document.removeEventListener("visibilitychange", away);
		removeEventListener("pagehide", keep);
	};
}

/** A key's share of a width each time it is heard. */
const WIDER = 1.08;

/** The keys of Shapes, by `gestures.ts`. Until the returned function. */
export function listenShapeKeys(session: ShapesSession): () => void {
	return listenKeys(session, SCULPT, {
		pick: () => session.mode("pick"),
		draw: () => session.tool("draw"),
		move: () => session.mode("move"),
		turn: () => session.mode("turn"),
		size: () => session.mode("size"),
		pivot: () => session.mode("pivot"),
		look: (again) => !again && session.look(!session.getState().looking),
		rub: () => session.tool("rub"),
		brush: (again) => !again && session.openNext("brushes"),
		colour: (again) => !again && session.openNext("colour"),
		ring: (again) => !again && askHand({ what: "ring" }),
		// In Edit it brings near what is picked, as in Build: the view's own.
		width: (again) =>
			session.getState().tool === "edit" ? "on" : !again && askHand({ what: "size" }),
		thick: (again) => !again && askHand({ what: "second" }),
		bare: (again) => !again && session.setBare(!session.getState().bare),
		loop: (again) => !again && session.loop(!session.getState().looping),
		grid: (again) => !again && session.grid.hold(true),
		nextPlane: () => session.turnGrid() || session.grid.set(true),
		square: (again) => !again && session.squareGrid(),
		nextSketched: () => session.nextSketched(),
		followSketch: (again) => !again && session.followSketch(!session.sketched.on),
		clearSketched: (again) => !again && session.clearSketched(),
		narrower: () => session.wider(1 / WIDER),
		wider: () => session.wider(WIDER),
		thinner: () => session.wider(1, 1 / WIDER),
		thicker: () => session.wider(1, WIDER),
		undo: () => session.step("undo"),
		redo: () => session.step("redo"),
		duplicate: (again) => !again && session.duplicate(),
		delete: () => session.remove(),
		make: (again) => !again && session.enter(),
		back: (again) => !again && session.stepOut(),
	});
}

/** What of a mode the keys speak to, whatever each of them does. */
interface Keyed {
	hands: Hands;
	/** A key has been pressed. */
	keysOut(): void;
	/** Shift held or let go beside a clean shape; answers whether there is one. */
	evened(on: boolean): boolean;
	/** The key that changed a size step by step is let go. */
	settle(): void;
	/** What G is held for: a scroll meanwhile moves it. */
	grid: { readonly holds: boolean; hold(on: boolean): void; push(steps: number): void };
}

/** So many pixels of a trackpad's scroll are a step; and a scroll of so many is a mouse wheel's notch. */
const STEP = 36;
const NOTCH = 80;
/** What is scrolled in whole steps, away for more than none: a wheel's notch is one, and fingers' ways are added up. */
export class WheelSteps {
	private left = 0;
	read({ deltaX, deltaY, deltaMode }: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">): number {
		const by = -(deltaY || deltaX);
		if (deltaMode !== 0 || Math.abs(by) >= NOTCH) {
			this.left = 0;
			// Several come as one where the wheel is quick.
			const notches = deltaMode === 0 ? Math.max(1, Math.round(Math.abs(by) / 110)) : 1;
			return Math.sign(by) * notches;
		}
		if (Math.sign(by) !== Math.sign(this.left)) this.left = 0;
		this.left += by;
		const steps = Math.trunc(this.left / STEP);
		this.left -= steps * STEP;
		return steps;
	}
}

/** The cards round the view: Explorer, Properties and the rest. */
const CARDS = ".dock, .drawer, .float-layer, .foot-dock";
/** What is done to a thing picked: after a press in a card, to what is picked there. */
const ACTS = ["undo", "redo", "duplicate", "delete"];
/** What is held, for a scroll to move the grid; and what goes on while it is, and is one change. */
const HOLDS = ["grid", "on"];
const SIZES = [
	"narrower",
	"wider",
	"thinner",
	"thicker",
	"smaller",
	"larger",
	"lighter",
	"stronger",
];

/**
 * The keys of a mode, each an action of `table`, and doing what `run` does:
 * one that answers "on" leaves the key to the view.
 * The camera's go on to the view, and those that would change the place wait.
 * Until the returned function.
 */
export function listenKeys<K extends string>(
	session: Keyed,
	table: Actions<K>,
	run: Record<Exclude<K, "hold">, (again: boolean) => unknown>,
): () => void {
	/** The last press was in one of the cards, and what is picked there is what is meant. */
	let aside = false;
	const pressed = (e: Event) => {
		aside = e.target instanceof Element && e.target.closest(CARDS) !== null;
	};
	/** What each key that is down does, by its place: it is let go by that, whatever is typed there. */
	const held = new Map<string, K>();
	const done = (key: K) => {
		if (HOLDS.includes(key)) session.grid.hold(false);
		if (SIZES.includes(key)) session.settle();
	};
	const down = (e: KeyboardEvent) => {
		session.keysOut();
		// Space, with any other beside it, is `listenSpace`'s.
		if (isSpace(e)) return;
		if (e.key === "Shift" && session.evened(true)) return;
		const target = e.target instanceof Element ? e.target : null;
		if (document.querySelector('[role$="dialog"], [role="menu"], dialog[open], [data-own-keys]'))
			return;
		const field = target?.closest("input, textarea, select, [contenteditable]");
		// A slider and a tick take no letters: only their own keys are left to them.
		const typed = field && !field.matches("input[type=range], input[type=checkbox]");
		if (typed) return;
		if (isTyping(e)) return;
		const key = heard(e, table);
		const presses = isKeyed(target) || field;
		if (key && ["make", "done"].includes(key) && presses) return;
		if (key && ACTS.includes(key) && aside) return;
		// Group, Ungroup, Insert and Rename would change the place under the shapes.
		const waits =
			((e.ctrlKey || e.metaKey) && ["g", "u", "i"].includes(whichKey(e))) ||
			(e.key === "F2" && !e.shiftKey);
		if (!key && !waits) return;
		if (key) {
			if (run[key as Exclude<K, "hold">]?.(e.repeat) === "on") return;
			// Asked for by a button or the search, there is no key to let go.
			if (askedOf(e) === undefined) held.set(e.code, key);
			else done(key);
		}
		e.preventDefault();
		e.stopImmediatePropagation();
	};
	const up = (e: KeyboardEvent) => {
		if (e.key === "Shift") session.evened(false);
		const was = held.get(e.code);
		held.delete(e.code);
		if (was) done(was);
	};
	const lost = () => {
		held.clear();
		session.grid.hold(false);
	};
	const spaced = listenSpace(
		() => true,
		(on) => session.hands.holdSpace(on),
	);
	const unoffer = offer(() => {
		const rows: Partial<Record<K, Offer>> = {};
		for (const key of Object.keys(run) as Exclude<K, "hold">[])
			rows[key] = {
				run: () => {
					run[key](false);
					done(key);
				},
			};
		return offersOf(table, rows);
	});
	const steps = new WheelSteps();
	const wheel = (e: WheelEvent) => {
		if (!session.grid.holds) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		const by = steps.read(e);
		if (by !== 0) session.grid.push(by);
	};
	addEventListener("keydown", down, true);
	addEventListener("keyup", up, true);
	addEventListener("pointerdown", pressed, true);
	addEventListener("blur", lost);
	addEventListener("wheel", wheel, { capture: true, passive: false });
	return () => {
		spaced();
		unoffer();
		removeEventListener("keydown", down, true);
		removeEventListener("keyup", up, true);
		removeEventListener("pointerdown", pressed, true);
		removeEventListener("blur", lost);
		removeEventListener("wheel", wheel, true);
	};
}
