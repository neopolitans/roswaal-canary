/** The brush library: its sets and their parts, what is one's own first, how it is laid out, and what is typed over it. */

import { describe, expect, it, vi } from "vitest";
import type { AnyBrush } from "../src/core/flow/brushFile.js";
import { BrushHand, OWN_SETS } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	laidOut,
	shelfAt,
	shelvesOf,
	yours,
	yoursFirst,
} from "../src/extensions/placeEditor/app/shapes/shelves.js";
import {
	isLetter,
	isTyping,
	takeTyping,
} from "../src/extensions/placeEditor/app/shapes/typeAhead.js";

const named = (...ids: string[]) => ids.map((id) => ({ id, name: id }) as AnyBrush);
const ids = (all: readonly AnyBrush[]) => all.map(({ id }) => id).join(" ");

describe("the sets", () => {
	const shelves = shelvesOf([
		{ name: "Cloth", brushes: named("a") },
		{ name: "Waves", within: "Water", brushes: named("b", "c") },
		{ name: "Rope", brushes: named("d") },
		{ name: "Foam", within: "Water", brushes: named("e") },
	]);
	it("have those within another as its parts, where the first of them is", () => {
		expect(shelves.map(({ name, parts }) => [name, parts.length])).toEqual([
			["Cloth", 0],
			["Water", 2],
			["Rope", 0],
		]);
		expect(ids(shelves[1].brushes)).toBe("b c e");
	});
	it("open where they were, else at the brush in hand, whatever became of the set", () => {
		const at = (shelf: string, part = "", brush = "") => {
			const found = shelfAt(shelves, { shelf, part }, brush);
			return [found.at.name, found.part?.name];
		};
		expect(at("Water", "Foam", "a")).toEqual(["Water", "Foam"]);
		expect(at("", "", "e")).toEqual(["Water", undefined]);
		expect(at("Gone", "Gone", "d")).toEqual(["Rope", undefined]);
		expect(at("Gone")).toEqual(["Cloth", undefined]);
	});
	it("are Roswaal's own with every brush in one of them, and water's all under Water", () => {
		const own = shelvesOf(new BrushHand(null).sets);
		expect(own.flatMap(({ brushes }) => ids(brushes).split(" ")).sort()).toEqual(
			OWN_SETS.flatMap(({ brushes }) => brushes.map(({ id }) => id)).sort(),
		);
		const water = own.find(({ name }) => name === "Water");
		expect(water?.parts.map(({ name }) => name)).toEqual(["Waves", "Foam", "Flowing", "Stylised"]);
		// And found by that word too.
		const found = new BrushHand(null).find("water").map(({ id }) => id);
		expect(water?.brushes.filter(({ id }) => !found.includes(id))).toEqual([]);
	});
});

it("what was used last comes first, and a third of the room is the favourites'", () => {
	const hand = { recent: named("a", "b", "c", "d", "e", "f"), liked: named("b", "x", "y", "z") };
	expect(ids(yours(hand))).toBe("a b c d e f x y z");
	expect(ids(yoursFirst(hand, 6))).toBe("a b c d x y");
	expect(ids(yoursFirst({ ...hand, liked: [] }, 5))).toBe("a b c d e");
	expect(ids(yoursFirst({ recent: named("a"), liked: hand.liked }, 5))).toBe("a b x y z");
	expect(yoursFirst({ recent: [], liked: [] }, 5)).toEqual([]);
});

it("the sets are at the side where there is room, else in rows, and one line before the brushes have none", () => {
	const at = { wide: 440, room: 500, count: 14, row: 28, rows: 60 };
	expect(laidOut(at)).toBe("side");
	expect(laidOut({ ...at, wide: 280, rows: 140 })).toBe("rows");
	expect(laidOut({ ...at, room: 380 })).toBe("rows");
	expect(laidOut({ ...at, room: 240 })).toBe("line");
	// As large as a finger's rows are, they are never so many that they run off the side.
	expect(laidOut({ ...at, row: 52, rows: 104 })).toBe("rows");
});

describe("a letter typed over it", () => {
	const key = (key: string, more = {}) =>
		({
			key,
			ctrlKey: false,
			metaKey: false,
			altKey: false,
			repeat: false,
			...more,
		}) as KeyboardEvent;
	it("is a letter by itself, and what takes one back once there is one", () => {
		expect(["w", "W", "é", "3"].map((k) => isLetter(key(k), false))).toEqual([
			true,
			true,
			true,
			true,
		]);
		for (const one of [
			key("z", { ctrlKey: true }),
			key(" "),
			key("Shift"),
			key("Escape"),
			key("["),
		])
			expect(isLetter(one, true)).toBe(false);
		expect([false, true].map((there) => isLetter(key("Backspace"), there))).toEqual([false, true]);
	});
	it("is asked for only while the library is out", () => {
		expect(isTyping(key("w"))).toBe(false);
		const end = takeTyping(({ key }) => key === "w");
		expect([isTyping(key("w")), isTyping(key("x"))]).toEqual([true, false]);
		end();
		expect(isTyping(key("w"))).toBe(false);
	});
});

it("what was used and liked is kept as it was before the library had shelves", () => {
	const kept = new Map([
		[
			"roswaal.shapes.hand",
			JSON.stringify({ id: "silk", recent: ["braid", "silk"], liked: ["curls"] }),
		],
	]);
	const store = {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
	};
	const hand = new BrushHand(store);
	expect([ids(hand.recent), ids(hand.liked)]).toEqual(["braid silk", "curls"]);
	vi.useFakeTimers();
	hand.like("silk");
	vi.runAllTimers();
	vi.useRealTimers();
	const next = new BrushHand(store);
	expect([ids(next.recent), ids(next.liked)]).toEqual(["braid silk", "silk curls"]);
});
