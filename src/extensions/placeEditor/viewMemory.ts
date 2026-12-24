/**
 * The open 3D view's memory, for the memory bar, which Settings shows as well
 * as the view's own panels: read through here, so Settings never loads the
 * viewer to ask. The Profiler's figure (`gpuMemory.ts`).
 */

let reader: (() => number | null) | null = null;

/** Offers the view's figure while it is open; the answer takes it back. */
export function offerViewMemory(read: () => number | null): () => void {
	reader = read;
	return () => {
		if (reader === read) reader = null;
	};
}

/** The view's estimate in bytes, or null with no view open. */
export function viewMemory(): number | null {
	return reader?.() ?? null;
}
