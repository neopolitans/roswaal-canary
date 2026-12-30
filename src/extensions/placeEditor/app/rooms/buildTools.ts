/**
 * What the ring has in Build: what the search for an action can do there
 * (`placeOffers.ts`), so that an action is said once and is in both.
 */

import { keyFor } from "../../../../app/actions/keys.js";
import { ACTIONS } from "../../../../app/actions/list.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import type { Offer } from "../../../../app/actions/offers.js";
import { PLACE, TURNS, VIEW } from "../../../../app/actions/place.js";
import type { Tool } from "./Tool.jsx";

/** The first seven, the first straight up. */
export const BUILD_RING = [
	VIEW.select,
	VIEW.move,
	VIEW.rotate,
	VIEW.scale,
	PLACE.duplicate,
	VIEW.focus,
	PLACE.insert,
].map(({ id }) => id);
/** What More opens, in this order. All else there is can be put in the ring by hand. */
const MORE = [
	PLACE.undo,
	PLACE.redo,
	PLACE.delete,
	PLACE.group,
	PLACE.ungroup,
	PLACE.rename,
	VIEW.pivot,
	VIEW.space,
	PLACE_MORE.tile,
	VIEW.isolate,
	VIEW.fit,
	TURNS.ortho,
	VIEW.shapes,
	VIEW.sketches,
].map(({ id }) => id);

/** The view turned to a side: ten of them, each a key of the number pad's. */
const SIDES = new Set(
	Object.values(TURNS)
		.filter((one) => one !== TURNS.ortho)
		.map(({ id }) => id),
);

/** Every one of `where` that can be put in the ring: what is asked for with a number has no place there. */
export function buildTools(
	offers: ReadonlyMap<string, Offer>,
	where: "place" | "graph" | "map" = "place",
): Tool[] {
	return ACTIONS.flatMap((action): Tool[] => {
		const offer = offers.get(action.id);
		const left =
			action === PLACE_MORE.ring ||
			action === PLACE_MORE.hand ||
			action.number ||
			SIDES.has(action.id);
		if (action.where !== where || !offer || left) return [];
		return [
			{
				id: action.id,
				icon: action.icon,
				label: action.name.replace(/…$/, ""),
				title: action.name,
				keys: keyFor(action),
				on: offer.on,
				why: offer.why,
				run: () => offer.run({}),
			},
		];
	});
}

/** The rings of `all`: the first, and what More has. */
export function buildRings(all: readonly Tool[]): Tool[][] {
	const by = (ids: readonly string[]) =>
		ids.flatMap((id) => all.find((one) => one.id === id) ?? []);
	return [by(BUILD_RING), by(MORE)];
}
