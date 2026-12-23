/**
 * What a project opens on: its place in the 3D Place Editor, or its graphs.
 *
 * Settings › Workspace › Open a project on. Somebody who mostly builds wants
 * to start in the place and bring scripting in slowly; somebody who mostly
 * scripts wants the graphs, as Roswaal has always opened on.
 *
 * Decided from what opening the project answers (`ProjectInfo`), which both
 * hosts give in the same shape, so the daemon and the website agree.
 */

import type { TreeEntry } from "./api.js";
import type { OpenProjectOn } from "./preferences.js";

/**
 * Whether the project has a graph: a `.nodescript`, or a script folder whose
 * `init.nodescript` is one. Node maps do not count, as importing a place
 * and making a project write one themselves.
 */
export function hasGraphs(tree: readonly TreeEntry[]): boolean {
	for (const entry of tree) {
		if (entry.kind === "nodescript") return true;
		if (entry.kind === "directory" && entry.script) return true;
		if (entry.children && hasGraphs(entry.children)) return true;
	}
	return false;
}

/** Where a project opens: on its place, or on its graphs as before. */
export function firstView(
	on: OpenProjectOn,
	project: { place?: string | null; tree: readonly TreeEntry[] },
): "place" | "graphs" {
	if (!project.place || on === "graphs") return "graphs";
	if (on === "place") return "place";
	return hasGraphs(project.tree) ? "graphs" : "place";
}
