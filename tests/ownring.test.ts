/** The ring of tools as somebody has it, in each mode, and what Build has to put in it. */

import { describe, expect, it } from "vitest";
import { ACTIONS } from "../src/app/actions/list.js";
import type { Offer } from "../src/app/actions/offers.js";
import {
	BUILD_RING,
	buildRings,
	buildTools,
} from "../src/extensions/placeEditor/app/rooms/buildTools.js";
import {
	PLACES,
	placed,
	putAt,
	readRings,
} from "../src/extensions/placeEditor/app/rooms/ownRing.js";
import type { Tool } from "../src/extensions/placeEditor/app/rooms/Tool.jsx";

const tools = (ids: string): Tool[] =>
	ids.split(" ").map((id) => ({ id, label: id, title: id, run: () => undefined }));
const ids = (all: readonly Tool[]) => all.map(({ id }) => id).join(" ");
const GIVEN = "a b c d e f g".split(" ");

describe("the first ring", () => {
	const all = tools("a b c d e f g h i j");
	it("is as it comes until somebody has it another way", () => {
		expect(ids(placed(all, GIVEN))).toBe("a b c d e f g");
		expect(ids(placed(all, GIVEN, "h b c i e f g".split(" ")))).toBe("h b c i e f g");
	});
	it("keeps each at its place where one is not there just now, and has another stand in", () => {
		expect(ids(placed(all, GIVEN, "h gone c d e f i".split(" ")))).toBe("h a c d e f i");
		// Never one twice.
		const some = placed(all, GIVEN, "gone a lost b h i j".split(" "));
		expect(ids(some)).toBe("c a d b h i j");
	});
	it("has a tool put at a place, and trades it with what was there", () => {
		expect(putAt(GIVEN, 0, "h").join(" ")).toBe("h b c d e f g");
		expect(putAt(GIVEN, 0, "c").join(" ")).toBe("c b a d e f g");
		expect(putAt(GIVEN, 2, "c")).toEqual(GIVEN);
	});
});

describe("what is kept", () => {
	it("is a ring for each mode by itself", () => {
		const kept = { build: GIVEN, sketch: [...GIVEN].reverse() };
		expect(readRings(JSON.stringify(kept))).toEqual(kept);
	});
	it("is left out where it is no ring, and never fails", () => {
		for (const text of [null, "", "{", "7", "[]", '{"build":7}', '{"build":["a"]}'])
			expect(readRings(text)).toEqual({});
		expect(readRings(JSON.stringify({ build: Array(PLACES).fill("a") }))).toEqual({});
		expect(readRings(JSON.stringify({ paint: GIVEN, sculpt: GIVEN }))).toEqual({ sculpt: GIVEN });
	});
});

describe("Build's", () => {
	const ran: string[] = [];
	const offers = new Map<string, Offer>(
		ACTIONS.map(({ id }) => [id, { run: () => void ran.push(id) }]),
	);
	it("has all that can be done in a place, and nothing of a graph's or that needs a number", () => {
		const all = buildTools(offers);
		expect(all.length).toBeGreaterThan(25);
		expect(new Set(ids(all).split(" ")).size).toBe(all.length);
		for (const { id, icon } of all) {
			const action = ACTIONS.find((one) => one.id === id);
			expect(action?.where).toBe("place");
			expect(action?.number).toBeUndefined();
			expect(icon).toBeTruthy();
		}
		expect(ids(all)).not.toContain("place.ring");
	});
	it("opens on seven, with every one there is and none twice", () => {
		const [first, more] = buildRings(buildTools(offers));
		expect(first.map(({ id }) => id)).toEqual(BUILD_RING);
		expect(first).toHaveLength(PLACES);
		const both = [...first, ...more].map(({ id }) => id);
		expect(new Set(both).size).toBe(both.length);
		expect(more).toHaveLength(14);
	});
	it("does what the search would, and says why where it cannot", () => {
		const some = new Map(offers).set("place.duplicate", {
			why: "Pick something first",
			run: () => undefined,
		});
		const all = buildTools(some);
		all.find(({ id }) => id === "place.move")?.run();
		expect(ran).toEqual(["place.move"]);
		expect(all.find(({ id }) => id === "place.duplicate")?.why).toBe("Pick something first");
	});
});
