/**
 * The page's side of a session: its pointers, heard before the view's own,
 * and its keys, before anyone's. Nothing is heard but while one is out.
 */

import { shapeKey } from "./gestures.js";
import type { HandEvent, Hands } from "./hands.js";
import type { ShapesSession } from "./session.js";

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
		if (field instanceof HTMLElement && field.matches("input, textarea")) field.blur();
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
	return listenKeys(session, shapeKey, {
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
		bare: (again) => !again && session.setBare(!session.getState().bare),
		loop: (again) => !again && session.loop(!session.getState().looping),
		narrower: () => session.wider(1 / WIDER),
		wider: () => session.wider(WIDER),
		thinner: () => session.wider(1, 1 / WIDER),
		thicker: () => session.wider(1, WIDER),
		undo: () => session.step("undo"),
		redo: () => session.step("redo"),
		duplicate: (again) => !again && session.duplicate(),
		delete: () => session.remove(),
		make: (again) => !again && void session.make(),
		back: () => session.letGo() || session.close(),
		hold: () => session.hands.holdSpace(true),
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
}

/**
 * The keys of a mode, each what `keyOf` says it is and doing what `run` does.
 * The camera's go on to the view, and those that would change the place wait.
 * Until the returned function.
 */
export function listenKeys<K extends string>(
	session: Keyed,
	keyOf: (e: KeyboardEvent) => K | null,
	run: Record<K, (again: boolean) => void>,
): () => void {
	const down = (e: KeyboardEvent) => {
		session.keysOut();
		if (e.key === "Shift" && session.evened(true)) return;
		const target = e.target instanceof Element ? e.target : null;
		if (document.querySelector('[role$="dialog"], [role="menu"], dialog[open]')) return;
		const field = target?.closest("input, textarea, select, [contenteditable]");
		// A slider and a tick take no letters: only their own keys are left to them.
		const typed = field && !field.matches("input[type=range], input[type=checkbox]");
		if (typed) return;
		const key = keyOf(e);
		const presses = target?.matches("button:focus-visible") || field;
		if (key && ["hold", "make", "done"].includes(key) && presses) return;
		// Group, Ungroup, Insert and Rename would change the place under the shapes.
		const waits =
			((e.ctrlKey || e.metaKey) && ["g", "u", "i"].includes(e.key.toLowerCase())) ||
			(e.key === "F2" && !e.shiftKey);
		if (!key && !waits) return;
		if (key) run[key](e.repeat);
		e.preventDefault();
		e.stopImmediatePropagation();
	};
	const up = (e: KeyboardEvent) => {
		if (e.key === " ") session.hands.holdSpace(false);
		if (e.key === "Shift") session.evened(false);
		if ("[]{}".includes(e.key)) session.settle();
	};
	const lost = () => session.hands.holdSpace(false);
	addEventListener("keydown", down, true);
	addEventListener("keyup", up, true);
	addEventListener("blur", lost);
	return () => {
		removeEventListener("keydown", down, true);
		removeEventListener("keyup", up, true);
		removeEventListener("blur", lost);
	};
}
