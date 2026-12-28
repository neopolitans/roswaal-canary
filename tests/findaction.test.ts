/** Finding an action by what a person types (`src/app/actions/find.ts`). */

import { describe, expect, it } from "vitest";
import { findActions, lately, readAsked } from "../src/app/actions/find.js";
import { ACTIONS, actionOf } from "../src/app/actions/list.js";
import type { Offer } from "../src/app/actions/offers.js";

const offers = (where: readonly string[], more: Record<string, Partial<Offer>> = {}) => {
	const out = new Map<string, Offer>();
	for (const { id, where: at } of ACTIONS)
		if (at === "any" || where.includes(at)) out.set(id, { run: () => {} });
	for (const [id, one] of Object.entries(more)) out.set(id, { run: () => {}, ...one });
	return out;
};
const PLACE = offers(["place"], {
	"place.stats": { on: false },
	"panel.render": { on: true },
	"place.anchored": {},
	"place.redo": { why: "Nothing to redo" },
});
const names = (text: string, from = PLACE, most = 5) =>
	findActions(ACTIONS, from, text, most).map((row) => row.name);
const first = (text: string, from = PLACE) => findActions(ACTIONS, from, text, 1)[0];

describe("a person's own words", () => {
	it.each([
		["rename", "Rename"],
		["ren", "Rename"],
		["renmae", "Rename"],
		["call it", "Rename"],
		["clone", "Duplicate"],
		["copy it", "Duplicate"],
		["get rid of this", "Delete"],
		["make it bigger", "Scale"],
		["turn it", "Rotate"],
		["erase", "Rub Out"],
		["array", "Tile"],
		["Bring it near", "Focus"],
		["show everything", "Fit All"],
		["add an instance", "Insert"],
		["Insert", "Insert"],
		["pivot", "Edit Pivot"],
		["explorer", "DataModel"],
		["shortcuts", "Keys"],
	])("“%s” is %s", (text, name) => expect(names(text)).toContain(name));

	it.each(["edit s", "edit", "line", "edit line", "sketch", "move a point", "bend"])(
		"“%s” is Edit Line first of all while one sketches",
		(text) => expect(first(text, offers(["sketch"]))?.name).toBe("Edit Line"),
	);

	it("finds each by its name, first of all that can be done there", () => {
		for (const action of ACTIONS) {
			const row = first(action.name, offers([action.where]));
			expect(row?.name.toLowerCase(), action.id).toBe(action.name.toLowerCase());
		}
	});

	it("finds nothing for what is no action, and nothing for nothing", () => {
		expect(names("zzzz")).toEqual([]);
		expect(names("   ")).toEqual([]);
		expect(names("the")).toEqual([]);
	});

	it("keeps an old name as a word it is known by", () => {
		for (const [old, id] of [
			["Quick Connect Selection", "graph.connect"],
			["Preview the Luau", "graph.preview"],
			["Add a node", "graph.add"],
			["Build project", "any.compileAll"],
			["New map", "any.newMap"],
			["Tiled duplicates", "place.tile"],
			["Pivot", "place.pivot"],
			["Pick nothing", "place.clear"],
			["Add Child", "place.insert"],
			["Add Instance", "place.insert"],
			["Frame the selection", "place.focus"],
			["Show it alone", "place.isolate"],
		])
			expect(actionOf(id)?.words, id).toContain(old);
	});
});

describe("what comes with it", () => {
	it("is an on or an off, for what switches", () => {
		expect(first("stats on")).toMatchObject({ on: true, can: true });
		expect(first("hide rendering")).toMatchObject({ name: "Rendering", on: false, can: true });
		expect(first("show rendering")).toMatchObject({ note: "Already on", can: false });
		expect(first("stats")).toMatchObject({ on: true });
	});

	it("is a number, within what it can be", () => {
		expect(first("transparency 0.5")).toMatchObject({ name: "Transparency 0.5", value: 0.5 });
		expect(first("transparency 50%")).toMatchObject({ value: 0.5 });
		expect(first("make it 30 see-through")).toMatchObject({ value: 0.3 });
		expect(first("move snap 2")).toMatchObject({ name: "Move Snap 2", value: 2 });
		expect(first("rotate snap 900")).toMatchObject({ value: 180 });
		expect(first("transparency")?.value).toBeUndefined();
	});

	it("is read out of what is typed", () => {
		expect(readAsked("turn off the see-through")).toMatchObject({
			on: false,
			words: ["seethrough"],
		});
		expect(readAsked("half")).toMatchObject({ number: 0.5 });
	});
});

describe("what cannot be done", () => {
	it("says why, after what can", () => {
		const rows = findActions(ACTIONS, PLACE, "do", 7);
		const redo = findActions(ACTIONS, PLACE, "redo", 1)[0];
		expect(redo).toMatchObject({ can: false, note: "Nothing to redo" });
		const cannot = rows.findIndex((row) => !row.can);
		if (cannot !== -1) expect(rows.slice(cannot).every((row) => !row.can)).toBe(true);
	});

	it("says where it is, for what is somewhere else", () => {
		expect(first("wash")).toMatchObject({
			name: "Wash",
			offer: null,
			note: "in Sketch",
			can: false,
		});
		expect(first("quick connect")).toMatchObject({ note: "in a graph" });
	});

	it("shows what can be done by that word here, before what has it for a name elsewhere", () => {
		expect(names("draw").slice(0, 2).sort()).toEqual(["Sculpt", "Sketch"]);
		expect(names("draw")).toContain("Draw");
	});

	it("has one row for a name in several places: the one here", () => {
		const rows = findActions(ACTIONS, offers(["graph"]), "undo", 7).filter(
			(r) => r.name === "Undo",
		);
		expect(rows.map((row) => row.action.id)).toEqual(["graph.undo"]);
	});
});

describe("with nothing typed", () => {
	it("has what was done lately, then what is done most, of what can be done here", () => {
		const rows = lately(ACTIONS, PLACE, ["graph.align", "place.redo", "place.group"], 4);
		expect(rows.map((row) => row.action.id)).toEqual([
			"place.group",
			"place.rename",
			"place.duplicate",
			"place.focus",
		]);
	});
});
