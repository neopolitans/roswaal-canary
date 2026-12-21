/**
 * Finding an entry in the project tree the daemon sends.
 */

import type { TreeEntry } from "./api.js";

/** The entry at a project-relative path, anywhere in the tree. */
export function findTreeEntry(tree: readonly TreeEntry[], path: string): TreeEntry | undefined {
	for (const entry of tree) {
		if (entry.path === path) return entry;
		if (entry.children && path.startsWith(entry.path + "/")) {
			const found = findTreeEntry(entry.children, path);
			if (found) return found;
		}
	}
	return undefined;
}

/** How many graphs are in it. */
export function graphsIn(tree: readonly TreeEntry[]): number {
	return tree.reduce(
		(n, entry) =>
			n + (entry.kind === "nodescript" ? 1 : 0) + (entry.children ? graphsIn(entry.children) : 0),
		0,
	);
}

/** The Luau file a graph writes, as the tree marks it, if it has been written. */
export function generatedFileOf(tree: readonly TreeEntry[], graph: string): string | undefined {
	for (const entry of tree) {
		if (entry.kind === "luau" && entry.generatedFrom === graph) return entry.path;
		const found = entry.children && generatedFileOf(entry.children, graph);
		if (found) return found;
	}
	return undefined;
}
