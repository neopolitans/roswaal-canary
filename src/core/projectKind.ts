/** What sort of project one is, for the label on its picture and the tags under its name. */

import type { Target } from "./schema.js";

export type ProjectKind = "place" | "graphs" | "lune";

export const KIND_LABEL: Record<ProjectKind, string> = {
	place: "Place",
	graphs: "Graphs",
	lune: "Lune",
};

/** What is known of a project before it is opened. */
export interface ProjectFacts {
	target?: Target;
	graphs?: number;
	place?: boolean;
	/** The tags it was given: `projectTags.ts`. */
	tags?: readonly string[];
	/** And the note: `projectAbout.ts`. */
	note?: string;
}

/** Its kind, or none until the host has said what it compiles for. */
export function projectKind(facts: ProjectFacts): ProjectKind | undefined {
	if (facts.target === undefined) return undefined;
	if (facts.target === "lune") return "lune";
	return facts.place ? "place" : "graphs";
}

/** What is in it, counted, for after its tags. */
export function projectCounts(facts: ProjectFacts): string[] {
	const { graphs } = facts;
	return graphs ? [`${graphs} graph${graphs === 1 ? "" : "s"}`] : [];
}
