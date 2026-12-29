/**
 * The tags on a project: what was made in it, and words of one's own.
 *
 * Kept in `roswaal.json` as `tags`, so they go with a zip and a folder, and
 * put there by whoever has the project, never by Roswaal unasked. Beside them
 * stands what Roswaal can see for itself -- what the project compiles for, how
 * many graphs, whether it has a place -- which is `projectKind.ts`'s and is
 * written nowhere.
 */

import { KIND_LABEL, type ProjectFacts, type ProjectKind, projectKind } from "./projectKind.js";

/** Roswaal's own, in the order of the 3D view's modes. */
export const MADE_TAGS = ["Build", "Sculpt", "Sketch"] as const;
export type MadeTag = (typeof MADE_TAGS)[number];

/** Roswaal's golden one. It says nothing but itself, and is anybody's to give. */
export const LEGENDARY = "Legendary";
const ROSWAALS: readonly string[] = [...MADE_TAGS, LEGENDARY];

/** A tag: one of Roswaal's own, or any word. */
export type ProjectTag = MadeTag | typeof LEGENDARY | (string & {});

/** The most on one project, and the longest a tag may be. */
export const TAGS_MOST = 12;
export const TAG_LONGEST = 24;
/** How many of Roswaal's own fit on a tile's picture. */
export const ON_PICTURE = 3;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether `tags` has the tag, however it is written. */
export const hasTag = (tags: readonly string[], tag: string): boolean =>
	tags.some((one) => same(one, tag));

/**
 * A word as a tag: one line, single spaces, no longer than a tag may be, and
 * Roswaal's own as Roswaal writes them. Null where nothing is left.
 */
export function cleanTag(text: string): ProjectTag | null {
	const tidy = text
		.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const short = [...tidy].slice(0, TAG_LONGEST).join("").trim();
	if (short === "") return null;
	return ROSWAALS.find((one) => same(one, short)) ?? short;
}

/** Tags as `roswaal.json` may hold them: what is no word is left out, and so is one said twice. */
export function cleanTags(value: unknown): ProjectTag[] {
	if (!Array.isArray(value)) return [];
	const out: ProjectTag[] = [];
	for (const one of value) {
		const tag = typeof one === "string" ? cleanTag(one) : null;
		if (tag !== null && !hasTag(out, tag)) out.push(tag);
		if (out.length === TAGS_MOST) break;
	}
	// Roswaal's own come first, in one order, wherever they were added.
	return [...ROSWAALS.filter((one) => out.includes(one)), ...out.filter((one) => !isRoswaals(one))];
}

/** Whether a tag is one of Roswaal's own. */
export const isRoswaals = (tag: string): boolean => ROSWAALS.includes(tag);

/** What a tile shows on its picture, by the class its colour and icon go by. */
export interface PictureTag {
	id: ProjectKind | "build" | "sculpt" | "sketch";
	label: string;
}

/** Each one's sign, by its name in `icons.tsx`: the first three as the 3D view's modes have them. */
export const TAG_GLYPH = {
	build: "instance",
	sculpt: "shapes",
	sketch: "sketch",
	place: "instance",
	graphs: "graph",
	lune: "moon",
} as const satisfies Record<PictureTag["id"], string>;

/**
 * A project's tags as a tile shows them: what it is on the picture, and the
 * rest under its name. A place says "Place" only until it is said what was
 * made in it, which says more; Graphs and Lune stay beside that. Legendary has
 * a place of its own, and takes none of theirs.
 */
export function shownTags(
	kind: ProjectKind | undefined,
	tags: readonly string[],
): { picture: PictureTag[]; under: string[]; legendary: boolean } {
	const made = MADE_TAGS.filter((one) => hasTag(tags, one));
	const all: PictureTag[] = made.map((label) => ({
		id: label.toLowerCase() as PictureTag["id"],
		label,
	}));
	if (kind && !(kind === "place" && made.length > 0))
		all.push({ id: kind, label: KIND_LABEL[kind] });
	const over = all.slice(ON_PICTURE).map((one) => one.label);
	const said = [LEGENDARY, ...all.map((one) => one.label)];
	return {
		picture: all.slice(0, ON_PICTURE),
		// A word of one's own that the picture says already is not said twice.
		under: [...over, ...tags.filter((one) => !hasTag(said, one))],
		legendary: hasTag(tags, LEGENDARY),
	};
}

/** Every tag a project is found by: those it was given, and what Roswaal sees in it. */
export function findableTags(facts: ProjectFacts, tags: readonly string[]): string[] {
	const kind = projectKind(facts);
	const seen = [
		...(kind ? [KIND_LABEL[kind]] : []),
		...(kind === "place" && facts.graphs ? [KIND_LABEL.graphs] : []),
	];
	return [...tags, ...seen.filter((one) => !hasTag(tags, one))];
}
