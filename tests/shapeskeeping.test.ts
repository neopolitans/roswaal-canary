/**
 * What is sculpted outlives its page: `shapes/keeping.ts`. A window is the
 * modules loaded anew over the same storage and the same locks, which are let
 * go of as it is closed, or crashes: that is the same here, as nothing is said
 * to a window that goes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShapeRead } from "../src/app/api.js";
import type { InstanceStep } from "../src/app/placeHistory.js";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { POINT } from "../src/core/sketches/line.js";
import { tidy } from "./flowshapes.js";

const PLACE = "/temple|place.rbxl";
const line = (x: number): PathShape =>
	tidy({
		type: "path",
		pts: Array.from({ length: 9 }, (_, i) => ({ p: [x, i * 1.25, Math.sin(i) * 2] as Vec })),
		face: [1, 0, 0],
		s: PATH_STYLE,
		seed: x,
		brush: "Silk",
	});

/** As much of IndexedDB as is asked of it: each request answers a moment later. */
const database = (held: Map<string, unknown>) => {
	const soon = <T>(result: T) => {
		const heard = null as null | (() => void);
		const request = { result, onsuccess: heard, onerror: heard, onupgradeneeded: null };
		queueMicrotask(() => request.onsuccess?.());
		return request;
	};
	const refused = () => {
		throw new Error("full");
	};
	const objectStore = () => ({
		put: (value: unknown, key: string) =>
			full ? refused() : soon(held.set(key, structuredClone(value))),
		get: (key: string) => soon(held.get(key)),
		delete: (key: string) => soon(held.delete(key)),
		getAllKeys: () => soon([...held.keys()]),
	});
	return { open: () => soon({ transaction: () => ({ objectStore }) }) };
};

let disk: Map<string, unknown>;
let stored: Map<string, string>;
let locked: Set<string>;
let full = false;
beforeEach(() => {
	stored = new Map();
	disk = new Map();
	vi.stubGlobal("indexedDB", database(disk));
	locked = new Set();
	full = false;
	vi.stubGlobal("localStorage", {
		get length() {
			return stored.size;
		},
		key: (i: number) => [...stored.keys()][i] ?? null,
		getItem: (key: string) => stored.get(key) ?? null,
		removeItem: (key: string) => stored.delete(key),
		setItem: (key: string, value: string) => {
			if (full) throw new Error("full");
			stored.set(key, value);
		},
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
});

/** A window of its own. `closed`: its page is gone, with no word of it. */
async function opened() {
	vi.resetModules();
	const mine = new Set<string>();
	const request = async (name: string, a: unknown, b?: unknown) => {
		const [how, take] = (b ? [a, b] : [{}, a]) as [
			{ ifAvailable?: boolean },
			(lock: unknown) => unknown,
		];
		if (locked.has(name)) return how.ifAvailable ? take(null) : new Promise(() => undefined);
		locked.add(name);
		mine.add(name);
		await take({ name });
		locked.delete(name);
		mine.delete(name);
		return undefined;
	};
	vi.stubGlobal("navigator", { locks: { request } });
	const keeping = await import("../src/extensions/placeEditor/app/shapes/keeping.js");
	const history = await import("../src/app/placeHistory.js");
	const saves = await import("../src/app/placeSave.js");
	const own = keeping.sculptureOf(PLACE);
	const step = (by: string): InstanceStep => ({
		kind: "instance",
		change: { kind: "delete", index: 1 },
		label: "Make",
		by,
	});
	return {
		own,
		/** The place holds `there`; `unsaved`: its file does not have all of that. */
		recover: (there: readonly PathShape[] = [], unsaved = false) => {
			// As they are read back: with no more digits than their pieces can tell apart.
			const read = there.map((f, index): ShapeRead => {
				return { index, shape: fitted(f), same: true, changes: [], collide: true };
			});
			return keeping.recover(
				PLACE,
				async () => read,
				() => unsaved,
			);
		},
		draws: (...shapes: PathShape[]) => {
			for (const f of shapes) {
				own.add(f);
				own.commit();
			}
		},
		/** Done: they are in the place, and a step of it. */
		done: (id: string) => {
			history.setHistory("/temple", history.recorded(history.historyOf("/temple"), step(id), id));
			own.empty(id);
		},
		steps: (which: "undo" | "redo") => {
			const next = history.taken(history.historyOf("/temple"), which);
			if (!next) throw new Error("no step");
			history.setHistory("/temple", history.applied(next.rest, which, next.step, "z"));
		},
		wrote: (saved: boolean) =>
			saves.notePlaceWritten({ root: "/temple", file: "place.rbxl", saved }),
		refused: (heard: () => void) => keeping.onKeepRefused(heard),
		closed: () => {
			for (const name of mine) locked.delete(name);
		},
	};
}

describe("shapes that are not in the place yet", () => {
	it("are stored with the step that made them, and here again once their window is gone", async () => {
		const one = await opened();
		one.draws(line(1), line(5));
		one.closed();
		const two = await opened();
		expect(await two.recover()).toBe(2);
		expect(two.own.shapes).toEqual([line(1), line(5)]);
		expect(two.own.waits).toBe(true);
		expect(stored.size).toBe(1);
		two.closed();
		const three = await opened();
		expect(await three.recover()).toBe(2);
		expect(await three.recover()).toBe(0);
	});
	it("are each window's own while it is there, and all of them come to the next once both are gone", async () => {
		const [one, two] = [await opened(), await opened()];
		one.draws(line(1));
		two.draws(line(2), line(3));
		expect(await two.recover()).toBe(0);
		expect(two.own.shapes).toHaveLength(2);
		one.draws(line(4));
		one.closed();
		two.closed();
		const three = await opened();
		expect(await three.recover()).toBe(4);
		expect(new Set(three.own.shapes.map((f) => (f as PathShape).seed))).toEqual(
			new Set([1, 2, 3, 4]),
		);
	});
	it("come beside what was drawn before they did", async () => {
		const one = await opened();
		one.draws(line(1));
		one.closed();
		const two = await opened();
		two.draws(line(8));
		expect(await two.recover()).toBe(1);
		expect(two.own.shapes).toEqual([line(8), line(1)]);
	});
	it("come from before windows had names of their own, too, and from no nonsense", async () => {
		stored.set(`roswaal.shapes:${PLACE}`, JSON.stringify({ v: 1, shapes: [line(6)] }));
		stored.set(`roswaal.shapes.of:abc:${PLACE}`, "{");
		stored.set("roswaal.shapes.of:abc:/other|place.rbxl", JSON.stringify({ shapes: [line(7)] }));
		const one = await opened();
		expect(await one.recover()).toBe(1);
		expect(one.own.shapes).toEqual([line(6)]);
		expect([...stored.keys()].filter((key) => key.endsWith(PLACE))).toHaveLength(1);
		expect(stored.size).toBe(2);
	});
	it("stay in the page where the storage has no room, and that is said once", async () => {
		const one = await opened();
		const said = vi.fn();
		one.refused(said);
		full = true;
		one.draws(line(1), line(2));
		expect(one.own.shapes).toHaveLength(2);
		await vi.waitFor(() => expect(said).toHaveBeenCalledTimes(1));
		one.draws(line(3));
		await new Promise((done) => setTimeout(done, 20));
		expect(said).toHaveBeenCalledTimes(1);
	});
	it("are not taken from another window before this one has them", async () => {
		const one = await opened();
		one.draws(line(1));
		one.closed();
		const before = [...stored];
		const two = await opened();
		full = true;
		await two.recover();
		expect([...stored]).toEqual(before);
	});
});

describe("a browser that is ended itself, and not only a page of it", () => {
	/** What the local storage had so long before is all it has. */
	const back = (was: Map<string, string>) => {
		stored.clear();
		for (const [key, value] of was) stored.set(key, value);
	};
	it("has what was on the disk, though the local storage never got there", async () => {
		const one = await opened();
		one.draws(line(1), line(2));
		await vi.waitFor(() => expect(disk.size).toBe(1));
		back(new Map());
		one.closed();
		const two = await opened();
		expect(await two.recover()).toBe(2);
		await vi.waitFor(() => expect(disk.size).toBe(1));
	});
	it("has the later of the two, and nothing where that was nothing", async () => {
		const one = await opened();
		one.draws(line(1));
		const was = new Map(stored);
		one.draws(line(2));
		await new Promise((done) => setTimeout(done, 5));
		back(was);
		one.closed();
		const two = await opened();
		expect(await two.recover()).toBe(2);
		two.done("a");
		const before = new Map(stored);
		two.wrote(false);
		await new Promise((done) => setTimeout(done, 5));
		back(before);
		two.closed();
		const three = await opened();
		expect(await three.recover()).toBe(0);
		expect(stored.size).toBe(0);
		expect(disk.size).toBe(0);
	});
	it("has what the local storage had no room for, and says nothing of it", async () => {
		const one = await opened();
		const said = vi.fn();
		one.refused(said);
		one.draws(line(1));
		vi.stubGlobal("localStorage", {
			...localStorage,
			length: 0,
			setItem: () => {
				throw new Error("full");
			},
		});
		one.draws(line(2));
		await new Promise((done) => setTimeout(done, 5));
		expect(said).not.toHaveBeenCalled();
		one.closed();
		expect(await (await opened()).recover()).toBe(2);
	});
	it("does with the local storage where there is no other", async () => {
		vi.stubGlobal("indexedDB", undefined);
		const one = await opened();
		one.draws(line(1));
		one.closed();
		expect(await (await opened()).recover()).toBe(1);
	});
});

describe("shapes that Done put in the place", () => {
	it("are here again where the place was not saved, and are not where it was", async () => {
		const one = await opened();
		one.draws(line(1));
		one.done("a");
		one.draws(line(2));
		one.closed();
		const two = await opened();
		// The file, as it was before either.
		expect(await two.recover()).toBe(2);
		two.done("b");
		two.wrote(true);
		expect(stored.size).toBe(0);
		two.closed();
		expect(await (await opened()).recover([line(1), line(2)])).toBe(0);
	});
	it("are never there twice: the host has them still, and they are kept on until it saves", async () => {
		const one = await opened();
		one.draws(line(1), line(2));
		one.done("a");
		one.closed();
		const two = await opened();
		expect(await two.recover([line(1), line(2), line(9)], true)).toBe(0);
		expect(two.own.shapes).toHaveLength(0);
		expect(stored.size).toBe(1);
		two.closed();
		// The host is gone as well.
		const three = await opened();
		expect(await three.recover([line(9)])).toBe(2);
		three.done("c");
		three.wrote(true);
		expect(stored.size).toBe(0);
	});
	it("are not brought back where the save was done and its window lost before it knew", async () => {
		const one = await opened();
		one.draws(line(1));
		one.done("a");
		one.closed();
		const two = await opened();
		expect(await two.recover([line(1)])).toBe(0);
		expect(stored.size).toBe(0);
	});
	it("go by what is undone and made again in the place", async () => {
		const one = await opened();
		one.draws(line(1));
		one.done("a");
		expect(stored.size).toBe(1);
		one.steps("undo");
		expect(stored.size).toBe(0);
		one.steps("redo");
		expect(stored.size).toBe(1);
		one.wrote(true);
		expect(stored.size).toBe(0);
		// Undone after the save, that saved, and made again: only here once more.
		one.steps("undo");
		one.wrote(true);
		one.steps("redo");
		expect(stored.size).toBe(1);
	});
	it("go with the place's other changes where those are let go of", async () => {
		const one = await opened();
		one.draws(line(1));
		one.done("a");
		one.wrote(false);
		expect(stored.size).toBe(0);
	});
	it("take the place of the Model they were taken up from, where that is as it was", async () => {
		const one = await opened();
		const was = JSON.stringify(fitted(line(1)));
		one.own.take(fitted(line(1)), { row: 3, stamp: "a", name: "Silk 1", was });
		one.own.commit();
		one.own.put(line(7));
		one.own.commit();
		one.done("a");
		one.closed();
		const two = await opened();
		expect(await two.recover([line(1)])).toBe(1);
		expect(two.own.opened).toMatchObject([{ name: "Silk 1", row: -1 }]);
		expect(two.own.from[0]).toBe(two.own.opened[0]);
		two.closed();
		// And beside what there is where that is gone.
		const three = await opened();
		expect(await three.recover([])).toBe(1);
		expect(three.own.opened).toEqual([]);
		expect(three.own.from).toEqual([null]);
	});
});

/** One deleted and a new one of its name: what was drawn in the old lay in the new, and kept it from being saved. */
describe("a project where another was that is gone", () => {
	it("starts with none of its shapes and none of its sketch, and leaves another project's", async () => {
		const gone = await opened();
		gone.draws(line(1));
		gone.closed();
		const now = await opened();
		now.draws(line(2));
		stored.set("roswaal.sketches.of:/temple|place.rbxl", '{"at":1}');
		stored.set("roswaal.sketches.of:/temple-2|place.rbxl", '{"at":1}');
		const { forgetDrawn } = await import("../src/extensions/placeEditor/app/forgetDrawn.js");
		const { toldName } = await import("../src/extensions/placeEditor/app/second/toldName.js");
		const told = [toldName(PLACE), toldName("/temple-2|place.rbxl")];
		await forgetDrawn("/temple");
		expect(toldName(PLACE)).not.toBe(told[0]);
		expect(toldName("/temple-2|place.rbxl")).toBe(told[1]);
		stored.delete("roswaal.sketchNames");
		expect([...stored.keys()]).toEqual(["roswaal.sketches.of:/temple-2|place.rbxl"]);
		const { sculptureOf } = await import("../src/extensions/placeEditor/app/shapes/keeping.js");
		expect(sculptureOf(PLACE).shapes).toEqual([]);
		expect(await now.recover()).toBe(0);
	});

	it("is not written over by a sketch that still waited", async () => {
		await opened();
		const { bookOf } = await import("../src/extensions/placeEditor/app/sketches/book.js");
		const { forgetDrawn } = await import("../src/extensions/placeEditor/app/forgetDrawn.js");
		const { EMPTY_SKETCH } = await import("../src/core/sketches/sketch.js");
		const wrote = vi.fn(async () => "mark");
		const keeping = () => ({ read: async () => null, write: wrote });
		const book = bookOf("/temple", "place.rbxl", keeping);
		await vi.waitFor(() => expect(book.ready).toBe(true));
		book.takeUp({
			pages: [
				{
					...{ id: 1, name: "Lines", hidden: false, paper: null },
					layers: [
						{
							...{ id: 2, name: "Lines", strong: 1, hidden: false, locked: false },
							lines: [
								{
									...{ kind: "ink" as const, colour: "#202020", wide: 1, strong: 1 },
									points: new Float64Array([...Array(POINT * 2).keys()]),
								},
							],
						},
					],
				},
			],
		});
		await forgetDrawn("/temple");
		await book.keep();
		expect(wrote).not.toHaveBeenCalled();
		expect(bookOf("/temple", "place.rbxl", keeping).sketch).toBe(EMPTY_SKETCH);
	});
});
