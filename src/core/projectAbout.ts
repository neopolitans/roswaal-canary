/**
 * What somebody says of their own project: its tags (`projectTags.ts`) and a
 * note, a few words on what it is or where they stopped. Both are keys of
 * `roswaal.json`, so they go with a zip and a folder, and both are written by
 * `aboutPutIn` alone, which changes nothing else in the file.
 */

import { cleanTags, type ProjectTag } from "./projectTags.js";
import { settingsIn } from "./projectVersion.js";
import { formatLike } from "./rojoImport.js";

/** The longest a note may be: a paragraph or two. */
export const NOTE_LONGEST = 600;

export interface ProjectAbout {
	tags: ProjectTag[];
	/** Plain text, its lines as they were written. Empty for none. */
	note: string;
}

/** What changes of it: a key left out stays as it is. */
export type AboutChange = Partial<{ tags: readonly string[]; note: string }>;

/**
 * A note as it is kept: plain text, one kind of line end, no more than two in
 * a row, and nothing that hides or turns round what is written.
 */
export function cleanNote(value: unknown): string {
	if (typeof value !== "string") return "";
	const tidy = value
		.replace(/\r\n?|[\u2028\u2029]/g, "\n")
		.replace(/\t/g, " ")
		.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
		.replace(/[^\S\n]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return [...tidy].slice(0, NOTE_LONGEST).join("").trimEnd();
}

/** What a `roswaal.json` says of its project: nothing, where it does not read. */
export function aboutIn(text: string | null | undefined): ProjectAbout {
	const settings = text == null ? null : settingsIn(text);
	return { tags: cleanTags(settings?.tags), note: cleanNote(settings?.note) };
}

/**
 * A `roswaal.json`'s text with `change` made to it, or null where it is no
 * such file. Nothing else in it changes, not even the version it was saved
 * with: neither is anything another Roswaal has to be asked about.
 */
export function aboutPutIn(text: string, change: AboutChange): string | null {
	const settings = settingsIn(text);
	if (!settings) return null;
	const next = { ...settings };
	const put = (key: "tags" | "note", value: string | string[]) => {
		if (value.length > 0) next[key] = value;
		else delete next[key];
	};
	if (change.tags !== undefined) put("tags", cleanTags(change.tags));
	if (change.note !== undefined) put("note", cleanNote(change.note));
	return formatLike(`${JSON.stringify(next, null, 2)}\n`, text);
}
