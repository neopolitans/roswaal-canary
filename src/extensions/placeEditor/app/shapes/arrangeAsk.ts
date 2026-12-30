/** The ring of a way of working asked to be arranged, from Settings: gone to first, where it is another. */

import type { RowMode } from "../rooms/menuRows.js";
import type { RingMode } from "../rooms/ownRing.js";

interface Here {
	mode: RingMode;
	go: (mode: RowMode) => void;
	arrange: () => void;
}
let here: Here | null = null;
/** The one gone to, that is not there yet; and until when it is waited for. */
let waits: { mode: RingMode; until: number } | null = null;
const WAITS = 8000;

/** The ring that is out, for as long as it is. One that was waited for is arranged. */
export function ringIsHere(now: Here): () => void {
	here = now;
	if (waits?.mode === now.mode) {
		const late = performance.now() > waits.until;
		waits = null;
		if (!late) now.arrange();
	}
	return () => {
		if (here === now) here = null;
	};
}
export const canArrange = (): boolean => here !== null;
export function askArrange(mode: RingMode): void {
	if (!here) return;
	if (here.mode === mode) return here.arrange();
	waits = { mode, until: performance.now() + WAITS };
	here.go(mode === "graph" || mode === "map" ? "script" : mode);
}
