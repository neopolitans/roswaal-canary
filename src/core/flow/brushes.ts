/** Roswaal's own brushes, a set for each thing they are for. */

import type { Brush } from "./brush.js";
import { BUILDING } from "./brushes/building.js";
import { CLOTH, FESTIVAL } from "./brushes/cloth.js";
import { FUR, HAIR } from "./brushes/hair.js";
import { INK_LINES } from "./brushes/ink.js";
import { ORNAMENT } from "./brushes/ornament.js";
import { LEAVES, SEA, TREES } from "./brushes/plants.js";
import { ROPE } from "./brushes/rope.js";
import { SKY } from "./brushes/sky.js";
import { STONE } from "./brushes/stone.js";
import { DABS, FOLDS, FOUND_BY, ON_THE_GROUND } from "./brushes/tags.js";
import { WATER } from "./brushes/water.js";
import type { BrushSet } from "./brushFile.js";

/** A set of brushes, each with the words it is found by. */
const set = (name: string, brushes: readonly Brush[]) => ({
	name,
	brushes: brushes.map(({ id, name, s, ...brush }): Brush => {
		const [tags, note] = FOUND_BY[id] ?? [];
		return {
			id,
			name,
			...(note ? { note } : {}),
			...(tags ? { tags: tags.split(" ") } : {}),
			...(ON_THE_GROUND.has(id) ? { ground: true } : {}),
			...(FOLDS.has(id) ? { folds: true } : {}),
			...(DABS.has(id) ? { dabs: true } : {}),
			s,
			...brush,
		};
	}),
});

export const OWN_BRUSHES: readonly (BrushSet & { brushes: Brush[] })[] = [
	set("Cloth", CLOTH),
	set("Festival", FESTIVAL),
	set("Hair", HAIR),
	set("Fur and Feathers", FUR),
	set("Rope", ROPE),
	set("Water", WATER),
	set("Leaves", LEAVES),
	set("Trees", TREES),
	set("Sea", SEA),
	set("Weather and Fire", SKY),
	set("Stone", STONE),
	set("Building", BUILDING),
	set("Ornament", ORNAMENT),
	set("Ink", INK_LINES),
];
