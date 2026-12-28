/**
 * That a tap of the pen's button opens every tool, said once ever: after the
 * first line somebody draws with a pen in Sculpt or in Sketch.
 */

import { useEffect } from "react";
import { hushAtHand, sayAtHand } from "./AtHand.jsx";
import { onHandAsk } from "./handAsks.js";

const KEPT = "roswaal.shapes.ringTold";
export const RING_TOLD = "Tap the pen's button for every tool, right at the tip.";
/** So far a pen has drawn, and not only tapped, in pixels. */
const DRAWN = 24;

function told(): boolean {
	try {
		return localStorage.getItem(KEPT) !== null;
	} catch {
		// Kept nowhere, it would be said each time.
		return true;
	}
}
function tell(): void {
	try {
		localStorage.setItem(KEPT, "1");
	} catch {
		// Not said again until the page is loaded anew.
	}
}

export function useRingTold(): void {
	useEffect(() => {
		let from: { x: number; y: number } | null = null;
		const down = (e: PointerEvent) => {
			const draws =
				e.pointerType === "pen" && e.button === 0 && e.target instanceof HTMLCanvasElement;
			from = draws ? { x: e.clientX, y: e.clientY } : null;
		};
		const up = (e: PointerEvent) => {
			const far = from && Math.hypot(e.clientX - from.x, e.clientY - from.y) >= DRAWN;
			from = null;
			if (!far || told()) return;
			tell();
			sayAtHand({ words: RING_TOLD, stays: true, ms: 6500 });
		};
		addEventListener("pointerdown", down, true);
		addEventListener("pointerup", up, true);
		// Whoever has opened it knows.
		const unhear = onHandAsk(({ what }) => {
			if (what !== "ring") return;
			tell();
			hushAtHand(RING_TOLD);
		});
		return () => {
			removeEventListener("pointerdown", down, true);
			removeEventListener("pointerup", up, true);
			unhear();
		};
	}, []);
}
