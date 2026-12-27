/** What the code of this page, or of this worker, takes in memory: for the memory bar. */

import { RUNNING } from "../core/heldMemory.js";

let counted = { files: -1, bytes: 0 };
/** The scripts loaded so far, by the browser's own list of them, at what they take running. */
export function runningCode(): number {
	const list = globalThis.performance?.getEntriesByType?.("resource") ?? [];
	if (list.length !== counted.files) {
		const sent = new Map<string, number>();
		for (const one of list as PerformanceResourceTiming[])
			if (/\.m?js(\?|$)/.test(one.name)) sent.set(one.name, one.decodedBodySize ?? 0);
		counted = { files: list.length, bytes: [...sent.values()].reduce((n, b) => n + b, 0) };
	}
	return counted.bytes * RUNNING;
}
