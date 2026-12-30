/** The menu at the hand: every possible action, each in one place that never moves. */

import { describe, expect, it } from "vitest";
import { GRAPH } from "../src/app/actions/graph.js";
import { ACTIONS } from "../src/app/actions/list.js";
import { APP, PLACE_MORE } from "../src/app/actions/more.js";
import { HOLD, TILE, VIEW } from "../src/app/actions/place.js";
import { SAYS } from "../src/app/actions/says.js";
import { SCENE, SCENE_CLASS } from "../src/app/actions/scene.js";
import { SCULPT, SKETCH } from "../src/app/actions/sculpt.js";
import { CATEGORIES } from "../src/app/settingsSorting.js";
import { SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import {
	type Entry,
	EVERYWHERE,
	MODE_ROWS,
	ROW_MODES,
} from "../src/extensions/placeEditor/app/rooms/menuRows.js";
import { OWN_SETS } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { RENDER_MODES } from "../src/extensions/placeEditor/app/viewport/view.js";

const ROWS = [...EVERYWHERE, ...MODE_ROWS];
const words = ROWS.flatMap((row) => row.words.map((word) => ({ ...word, row: row.name })));
const entries: Entry[] = words.flatMap((word) => [...word.entries]);
const there2 = (id: string) => entries.some((one) => one.id === id);
const there = new Set(entries.flatMap(({ id }) => id.split(" ")));

describe("the rows", () => {
	it("hold every possible action there is", () => {
		// What is not chosen from a menu: the keys held to fly and to turn a drag, the menu, the ring and the
		// search, which are in its middle, the modes, which lead the rows, and what has a window or a dock of its own.
		const elsewhere = new Set(
			[
				...Object.values(HOLD),
				...Object.values(TILE),
				...[PLACE_MORE.hand, PLACE_MORE.ring, SCULPT.ring, SKETCH.ring, APP.find],
				...[VIEW.shapes, VIEW.sketches, APP.script, APP.editor],
			].map(({ id }) => id),
		);
		const missing = ACTIONS.filter(
			({ id, where }) => !there.has(id) && !elsewhere.has(id) && where !== "design",
		);
		expect(missing.map(({ id, name }) => `${id}: ${name}`)).toEqual([]);
	});
	it("hold every brush, by its own name", () => {
		const all = OWN_SETS.flatMap(({ brushes }) => brushes);
		expect(all.length).toBeGreaterThan(120);
		for (const { id, name } of all)
			expect(entries.find((one) => one.id === `brush.${id}`)?.label).toBe(name);
	});
	it("have each thing once, so that there is one place to learn", () => {
		const ids = entries.flatMap(({ id }) => id.split(" "));
		const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
		// Adding a node and a card is what the Script row begins with, and is in Insert as well.
		expect([...new Set(twice)].sort()).toEqual(["graph.add", "map.add"]);
		for (const { words } of ROWS)
			expect(new Set(words.map(({ name }) => name)).size).toBe(words.length);
	});
	it("are one for each way of working, in the order of its number", () => {
		expect(MODE_ROWS.map(({ mode }) => mode)).toEqual(ROW_MODES);
		for (const { mode, words } of MODE_ROWS)
			for (const { in: of } of words.flatMap((word) => [...word.entries]))
				expect([mode, undefined]).toContain(of);
	});
	it("say the same whatever goes on, and name nothing as another's menu is named", () => {
		const said = words.flatMap(({ name, row, entries }) => [
			name,
			row,
			...entries.map((one) => one.label),
		]);
		expect(said.join(" ")).not.toMatch(/hotbox|maya|blender|unreal/i);
		expect(entries.find(({ id }) => id === GRAPH.connect.id)?.in).toBe("script");
	});
	it("have every look, every view and every page of Settings", () => {
		for (const { name } of SKETCHBOOK_PRESETS) expect(there2(`look.${name}`), name).toBe(true);
		for (const [mode] of RENDER_MODES) expect(there2(`show.${mode}`), mode).toBe(true);
		for (const { pages } of CATEGORIES)
			for (const { id } of pages) expect(there2(`settings.${id}`), id).toBe(true);
	});
	it("have every node that is not made where it belongs, and say what most do", () => {
		const ids = entries.filter(({ id }) => id.startsWith("node."));
		expect(ids.length).toBeGreaterThan(120);
		expect(ids.filter(({ says }) => says).length).toBeGreaterThan(75);
	});
	it("say what a thing does where its name does not", () => {
		const known = new Set(ACTIONS.map(({ id }) => id));
		expect(Object.keys(SAYS).filter((id) => !known.has(id))).toEqual([]);
		for (const says of Object.values(SAYS)) expect(says.length).toBeLessThan(75);
	});
	it("give the place its mood by what it is called", () => {
		for (const { id } of Object.values(SCENE)) expect(there.has(id), id).toBe(true);
		expect(Object.keys(SCENE_CLASS).sort()).toEqual(Object.keys(SCENE).sort());
	});
});
