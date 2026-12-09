/**
 * What an open `.luau` file is, for the code editor: generated (the graph
 * that writes it), orphaned (Roswaal wrote it and no graph writes it now), or
 * neither, which is hand-written.
 *
 * The tree knows the first two for files under the output folder. A file
 * with Roswaal's header anywhere else -- a copy, or output left behind when
 * the output folder moved -- is orphaned too: no graph writes it, and a save
 * there is refused, so editing it as hand-written only ever failed.
 */

import type { TreeEntry } from "./api.js";

/** Roswaal's header, as the server reads it: within the first 512 characters. */
const HEADER = /^-- roswaal-graph: /m;

export interface LuauFacts {
	generatedFrom?: string;
	orphaned?: boolean;
}

export function luauFacts(
	entry: Pick<TreeEntry, "generatedFrom" | "orphaned"> | undefined,
	path: string,
	text: string,
	outDir: string,
): LuauFacts {
	if (entry?.generatedFrom) return { generatedFrom: entry.generatedFrom };
	if (entry?.orphaned) return { orphaned: true };
	const out = outDir.replace(/\\/g, "/").replace(/\/$/, "");
	const inOutput = path === out || path.startsWith(`${out}/`);
	// Under the output folder the tree has already decided: a header there
	// with neither mark is a file a graph that will not read may own.
	if (!inOutput && HEADER.test(text.slice(0, 512))) return { orphaned: true };
	return {};
}

/** Whether two sets of facts say the same. */
export function sameFacts(a: LuauFacts, b: LuauFacts): boolean {
	return a.generatedFrom === b.generatedFrom && (a.orphaned ?? false) === (b.orphaned ?? false);
}
