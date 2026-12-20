/**
 * Links from Roswaal Technical's articles to the files they describe, on
 * GitHub, so a reader can check a claim against the code it is about.
 */

import type { Block } from "../site.js";

/** Where a file of Roswaal's source is read on GitHub. */
export const SOURCE_BASE = "https://github.com/neopolitans/Roswaal/blob/main/";

/** A file of Roswaal's source as a link: `src/core/schema.ts`. */
export function sourceLink(path: string): string {
	return `[${path}](${SOURCE_BASE}${path})`;
}

/** The files an article describes, a row each: the file, and what it holds. */
export function sourceTable(rows: readonly (readonly [path: string, what: string])[]): Block {
	return {
		t: "table",
		head: ["File", "What it holds"],
		rows: rows.map(([path, what]) => [sourceLink(path), what]),
	};
}

/** Every file of Roswaal's source an article links to, for a test to find on disk. */
export function linkedSources(text: string): string[] {
	const escaped = SOURCE_BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return [...text.matchAll(new RegExp(`${escaped}([^)\\s"#]+)`, "g"))].map((m) => m[1]);
}
