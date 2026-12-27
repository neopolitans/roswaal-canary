/**
 * The open 3D view's memory, for the memory bar, which Settings shows as well
 * as the view's own panels: read through here, so Settings never loads the
 * viewer to ask. The Profiler's figure (`gpuMemory.ts`).
 */

import type { MemoryUse } from "./app/viewport/gpuMemory.js";

type Read = () => MemoryUse | null;
let reader: Read | null = null;

/** Offers the view's figure while it is open; the answer takes it back. */
export function offerViewMemory(read: Read): () => void {
	reader = read;
	return () => {
		if (reader === read) reader = null;
	};
}

/** What the view holds, or null with no view open. */
export function viewMemory(): MemoryUse | null {
	return reader?.() ?? null;
}
