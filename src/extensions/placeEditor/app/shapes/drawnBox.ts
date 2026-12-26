/**
 * Where on the page the last line was drawn, for what opens over the view to
 * stand beside it: heard from the hand itself, which is on the picture then.
 */

import { useEffect } from "react";
import { type Box, keepClearOf } from "../../../../app/colourPlace.js";

let last: Box | null = null;

/** `own`: what is to be kept clear of instead, where there is something. */
export function useDrawnBox(own?: () => Box | null): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: it answers for as long as the mode is there.
	useEffect(() => {
		last = null;
		let id: number | null = null;
		const down = (e: PointerEvent) => {
			// A brush's panel has a canvas too, to try it on.
			const on = e.target instanceof HTMLCanvasElement && !e.target.closest(".card");
			if (e.button !== 0 || !on) return;
			id = e.pointerId;
			last = { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY };
		};
		const move = (e: PointerEvent) => {
			if (id !== e.pointerId || !last) return;
			last.left = Math.min(last.left, e.clientX);
			last.right = Math.max(last.right, e.clientX);
			last.top = Math.min(last.top, e.clientY);
			last.bottom = Math.max(last.bottom, e.clientY);
		};
		const up = (e: PointerEvent) => {
			if (id === e.pointerId) id = null;
		};
		const how = { capture: true, passive: true } as const;
		addEventListener("pointerdown", down, how);
		addEventListener("pointermove", move, how);
		addEventListener("pointerup", up, how);
		addEventListener("pointercancel", up, how);
		const done = keepClearOf(() => own?.() ?? last);
		return () => {
			done();
			removeEventListener("pointerdown", down, how);
			removeEventListener("pointermove", move, how);
			removeEventListener("pointerup", up, how);
			removeEventListener("pointercancel", up, how);
		};
	}, []);
}
