/**
 * The page's side of a session: its pointers, heard before the view's own,
 * and its keys, before anyone's. Nothing is heard but while one is out.
 */

import type { HandEvent } from "./hands.js";
import type { SculptTool } from "./sculpture.js";
import { writeKept } from "./sculpture.js";
import type { ShapesSession } from "./session.js";

const POINTERS = [
	"pointerdown",
	"pointermove",
	"pointerup",
	"pointercancel",
	"lostpointercapture",
] as const;

/**
 * The pointers over `canvas`, heard on the way down to it: those that are the
 * session's never reach the view. Until the returned function.
 */
export function listenHands(session: ShapesSession, canvas: HTMLElement): () => void {
	const { hands } = session;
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
		if (document.visibilityState !== "hidden") return;
		session.sculpture.commit();
		writeKept();
	};
	for (const type of POINTERS) around.addEventListener(type, heard, true);
	canvas.addEventListener("pointerleave", left);
	for (const type of ["touchstart", "touchmove"] as const)
		canvas.addEventListener(type, still, { passive: false });
	document.addEventListener("visibilitychange", away);
	addEventListener("pagehide", writeKept);
	return () => {
		for (const type of POINTERS) around.removeEventListener(type, heard, true);
		canvas.removeEventListener("pointerleave", left);
		for (const type of ["touchstart", "touchmove"] as const)
			canvas.removeEventListener(type, still);
		document.removeEventListener("visibilitychange", away);
		removeEventListener("pagehide", writeKept);
	};
}

/** The dock's order, as the view's own tools have theirs. */
const TOOL_KEYS: Record<string, SculptTool> = { 1: "draw", 2: "shape", 3: "arrange", 4: "look" };

/**
 * The keys: 1 to 4 the tools, [ and ] narrower and wider, Space held turns
 * the view, L ties a loop, Delete, Undo and Redo, Enter makes, and Esc lets
 * go of what is in hand and then puts the tool away. The camera's keys go on
 * to the view, and the rest that would change the place wait. Until the
 * returned function.
 */
export function listenShapeKeys(session: ShapesSession): () => void {
	const down = (e: KeyboardEvent) => {
		const target = e.target instanceof Element ? e.target : null;
		if (document.querySelector('[role="dialog"], [role="menu"], dialog[open]')) return;
		if (
			target?.closest(
				"input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]",
			)
		)
			return;
		const key = e.key.toLowerCase();
		const button = target?.matches("button:focus-visible") ?? false;
		const taken = () => {
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		if (e.ctrlKey || e.metaKey) {
			if (key === "z" || key === "y") session.step(key === "y" || e.shiftKey ? "redo" : "undo");
			else if (key === "d") session.duplicate();
			else if (!["g", "u", "i"].includes(key)) return;
			return taken();
		}
		if (e.altKey) return;
		const inEditor = target?.closest(".seq-editor") != null;
		if (e.key === " ") {
			if (button || inEditor || target?.matches("input")) return;
			session.hands.holdSpace(true);
			return taken();
		}
		if (e.key === "Escape") {
			if (!session.letGo()) session.close();
			return taken();
		}
		if (e.key === "Enter") {
			if (button || inEditor) return;
			if (!e.repeat) void session.make();
			return taken();
		}
		if (inEditor) return;
		if (key === "[" || key === "]") session.wider(key === "]" ? 1.08 : 1 / 1.08);
		else if (TOOL_KEYS[key]) session.tool(TOOL_KEYS[key]);
		else if (key === "l" && !e.repeat) session.loop(!session.getState().looping);
		else if (key === "delete" || key === "backspace") session.remove();
		else return;
		taken();
	};
	const up = (e: KeyboardEvent) => {
		if (e.key === " ") session.hands.holdSpace(false);
		if (e.key === "[" || e.key === "]") session.settle();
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
