/** One desk: the ring and the menu at the hand in a graph and in a node map, as in the place. */

import { describe, expect, it } from "vitest";
import { asks } from "../src/app/actions/keys.js";
import { ACTIONS } from "../src/app/actions/list.js";
import { PLACE_MORE } from "../src/app/actions/more.js";
import type { Offer } from "../src/app/actions/offers.js";
import { buildTools } from "../src/extensions/placeEditor/app/rooms/buildTools.js";
import {
	DESKS,
	type DeskMode,
	deskMenu,
	deskRings,
} from "../src/extensions/placeEditor/app/rooms/deskTools.js";
import { handKeys } from "../src/extensions/placeEditor/app/rooms/handMenu.js";
import { PLACES, readRings } from "../src/extensions/placeEditor/app/rooms/ownRing.js";

const offers = new Map<string, Offer>(ACTIONS.map(({ id }) => [id, { run: () => undefined }]));

describe.each(["graph", "map"] as const satisfies readonly DeskMode[])(
	"the desk of a %s",
	(mode) => {
		const all = buildTools(offers, mode);
		it("has a full ring, and nothing twice or of anywhere else", () => {
			const [first, more] = deskRings(mode, all);
			expect(first).toHaveLength(PLACES);
			expect(first[0].label).toMatch(/^Add/);
			const ids = [...first, ...more].map(({ id }) => id);
			expect(new Set(ids).size).toBe(ids.length);
			expect(ids).toHaveLength(DESKS[mode].ring.length + DESKS[mode].more.length);
			for (const id of ids) expect(id.startsWith(`${mode}.`)).toBe(true);
		});
		it("has a letter for each entry of its menu, and no two the same", () => {
			const parts = deskMenu(mode, all, []);
			const { keys } = handKeys(parts);
			const entries = [...parts.over, ...parts.under, ...parts.view, ...parts.own];
			const said = entries.map(({ id }) => keys.get(id));
			expect(said).not.toContain(undefined);
			expect(new Set(said).size).toBe(entries.length);
		});
		it("has a ring of one's own, kept beside the others", () => {
			const own = DESKS[mode].ring.map(({ id }) => id).reverse();
			expect(readRings(JSON.stringify({ [mode]: own }))).toEqual({ [mode]: own });
		});
		it("opens with the same keys as in the place, which nothing else there has", () => {
			const press = (key: string, code: string) =>
				({ key, code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }) as never;
			for (const [e, one] of [
				[press("v", "KeyV"), PLACE_MORE.ring],
				[press(" ", "Space"), PLACE_MORE.hand],
			] as const) {
				expect(one.also).toContain(mode);
				expect(asks(e, one)).toBe(true);
				expect(ACTIONS.filter((other) => other.where === mode && asks(e, other))).toEqual([]);
			}
		});
	},
);
