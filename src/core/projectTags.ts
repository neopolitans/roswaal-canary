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
export const MADE_TAGS = ["Build", "Shape", "Sketch"] as const;
export type MadeTag = (typeof MADE_TAGS)[number];

/** Roswaal's golden one. It says nothing but itself, and is anybody's to give. */
export const LEGENDARY = "Legendary";
const ROSWAALS: readonly string[] = [...MADE_TAGS, LEGENDARY];

/** A tag: one of Roswaal's own, or any word. */
export type ProjectTag = MadeTag | typeof LEGENDARY | (string & {});

/** The most on one project, and the longest a tag may be. */
export const TAGS_MOST = 12;
export const TAG_LONGEST = 24;

/** What one of Roswaal's own was called before, which projects tagged then still say. */
const CALLED: ReadonlyMap<string, MadeTag> = new Map([["sculpt", "Shape"]]);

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
	const now = CALLED.get(short.toLowerCase());
	return now ?? ROSWAALS.find((one) => same(one, short)) ?? short;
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

/** The tags that have a sign and a colour, by the class those go by. */
export type TagId = ProjectKind | "build" | "shape" | "sketch" | "legendary";

/** A tag as a tile shows it. */
export interface TileTag {
	/** Absent for a word of somebody's own, which has no sign. */
	id?: TagId;
	label: string;
}

/** Each one's sign, by its name in `icons.tsx`: the three it was made with as the 3D view's modes have them. */
export const TAG_GLYPH = {
	legendary: "star",
	build: "instance",
	shape: "shapes",
	sketch: "sketch",
	place: "instance",
	graphs: "graph",
	lune: "moon",
} as const satisfies Record<TagId, string>;

/** "2 graphs", as `projectCounts` says it, or an example's tags do. */
const isCount = (tag: string): boolean => /^\d+ graphs?$/.test(tag);

/**
 * A project's tags in the order a tile has them: Legendary, what it was made
 * with, what Roswaal sees in it, words of one's own, and counts. A place says
 * "Place" only until it is said what was made in it, and graphs are said once,
 * by their number where that is known.
 */
export function tileTags(
	kind: ProjectKind | undefined,
	tags: readonly string[],
	counts: readonly string[] = [],
): TileTag[] {
	const numbers = [...new Set([...tags.filter(isCount), ...counts])];
	const own = (label: string): TileTag => ({ id: label.toLowerCase() as TagId, label });
	const first = [LEGENDARY, ...MADE_TAGS].filter((one) => hasTag(tags, one));
	const seen =
		!kind ||
		(kind === "place" && MADE_TAGS.some((one) => first.includes(one))) ||
		(kind === "graphs" && numbers.some(isCount))
			? []
			: [{ id: kind, label: KIND_LABEL[kind] }];
	const said = [...first, ...seen.map(({ label }) => label)];
	if (numbers.some(isCount)) said.push(KIND_LABEL.graphs);
	return [
		...first.map(own),
		...seen,
		...tags.filter((one) => !isCount(one) && !hasTag(said, one)).map((label) => ({ label })),
		...numbers.map((label) => (isCount(label) ? { id: "graphs" as const, label } : { label })),
	];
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
