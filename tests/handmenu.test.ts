/** The menu round the pointer: a letter for each entry, and where a mode's tools stand in it. */

import { describe, expect, it } from "vitest";
import { ACTIONS } from "../src/app/actions/list.js";
import type { Offer } from "../src/app/actions/offers.js";
import { lettersOf } from "../src/app/letters.js";
import { buildTools } from "../src/extensions/placeEditor/app/rooms/buildTools.js";
import {
	buildMenu,
	type HandMenuParts,
	handKeys,
	modeMenu,
	modeTools,
} from "../src/extensions/placeEditor/app/rooms/handMenu.js";
import type { ModeParts } from "../src/extensions/placeEditor/app/rooms/parts.js";
import type { Tool } from "../src/extensions/placeEditor/app/rooms/Tool.jsx";

const tool = (id: string): Tool => ({ id, label: id, title: id, run: () => undefined });
const shown = (names: string[]) => lettersOf(names).map((at, i) => (at < 0 ? "" : names[i][at]));
const everything = ({ modes, over, under, view, own }: HandMenuParts) =>
	[modes, over, under, view, own].flatMap((some) => some.map(({ id }) => id));

describe("the letters of a menu", () => {
	it("are the first of a word where they can be, and nobody's twice", () => {
		expect(shown(["Move", "Rotate", "Scale"])).toEqual(["M", "R", "S"]);
		expect(shown(["Industry Animation", "Indie Games", "Open"])).toEqual(["I", "G", "O"]);
		expect(shown(["Undo", "Ungroup", "Go"])).toEqual(["U", "n", "G"]);
	});
	it("are made room for, by whoever has another", () => {
		expect(shown(["Ab", "A"])).toEqual(["b", "A"]);
		expect(shown(["Ab", "Bc", "A"])).toEqual(["b", "c", "A"]);
		expect(shown(["A", "A"])).toEqual(["A", ""]);
		expect(lettersOf(["Ab", "A"], 1)).toEqual([0, -1]);
	});
	it("are letters and numbers alone", () => {
		expect(shown(["… …", "3D", "-"])).toEqual(["", "3", ""]);
	});
});

describe("the menu", () => {
	const went: string[] = [];
	const controller = { goTo: async (mode: string) => void went.push(mode) };
	it("has the modes, and goes to another", () => {
		const modes = modeTools(controller, "build");
		expect(modes.map(({ on }) => on)).toEqual([true, false, false]);
		for (const one of modes) one.run();
		expect(went).toEqual(["sculpt", "sketch"]);
	});
	it("has all it names in Build, each once, with a letter each", () => {
		const offers = new Map<string, Offer>(ACTIONS.map(({ id }) => [id, { run: () => undefined }]));
		const all = buildTools(offers);
		const menu = buildMenu(all, modeTools(controller, "build"));
		const ids = everything(menu);
		expect(new Set(ids).size).toBe(ids.length);
		const { over, under, view, own } = menu;
		expect([over, under, view, own].map((some) => some.length)).toEqual([6, 6, 4, 6]);
		const { keys } = handKeys(menu);
		expect(keys.size).toBe(ids.length);
		expect(new Set(keys.values()).size).toBe(ids.length);
		const of = (...some: string[]) => some.map((id) => keys.get(id));
		expect(of("place.select", "place.move", "place.rotate")).toEqual(["s", "m", "r"]);
		expect(of("mode.build", "mode.sculpt", "mode.sketch")).toEqual(["1", "2", "3"]);
		// Nothing goes by a letter pressed in passing.
		expect(keys.get("place.delete")).toBe("del");
	});
	it("has every tool of a mode that draws, each once", () => {
		const some = (ids: string) => ids.split(" ").map(tool);
		const parts: ModeParts = {
			mode: "sculpt",
			tools: some("draw edit rub"),
			on: some("paper"),
			now: some("part all"),
			lies: some("lies details"),
			panels: some("pen"),
			sizes: [],
			steady: tool("steady"),
			brushes: { tool: tool("brush"), cards: [], liked: false },
			colours: { tool: tool("colour"), last: [] },
			layers: { tool: tool("layers"), rows: [] },
			steps: some("undo redo"),
			done: tool("done"),
			view: some("grid"),
			card: some("look"),
			ring: [],
			near: [],
		};
		const ids = everything(modeMenu(parts, []));
		expect([...ids].sort()).toEqual(
			"all brush colour details done draw edit grid layers lies look paper part pen redo rub steady undo".split(
				" ",
			),
		);
	});
});
