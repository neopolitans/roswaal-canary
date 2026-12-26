/** A node map's undo and redo. */

import { describe, expect, it } from "vitest";
import { changed, type MapHistory, NO_HISTORY, step } from "../src/app/mapHistory.js";
import type { NodeMap } from "../src/core/nodemap.js";

const map = (name: string) => ({ name }) as unknown as NodeMap;
const [a, b, c, d] = ["a", "b", "c", "d"].map(map);

/** Steps from `now`, checked to be there. */
function go(history: MapHistory, now: NodeMap, way: "undo" | "redo") {
	const to = step(history, now, way);
	if (!to) throw new Error(`nothing to ${way}`);
	return to;
}

describe("a node map's history", () => {
	it("goes back a change at a time, and forward again to where it was", () => {
		const made = changed(changed(NO_HISTORY, a), b);
		const one = go(made, c, "undo");
		expect(one.map).toBe(b);
		const two = go(one.history, one.map, "undo");
		expect(two.map).toBe(a);
		expect(step(two.history, two.map, "undo")).toBeNull();
		const three = go(two.history, two.map, "redo");
		expect(three.map).toBe(b);
		const four = go(three.history, three.map, "redo");
		expect(four.map).toBe(c);
		expect(four.history).toEqual(made);
		expect(step(four.history, four.map, "redo")).toBeNull();
	});

	it("lets go of what was undone at the next change", () => {
		const back = go(changed(NO_HISTORY, a), b, "undo");
		const history = changed(back.history, back.map);
		expect(step(history, d, "redo")).toBeNull();
		expect(go(history, d, "undo").map).toBe(a);
	});

	it("keeps the last fifty", () => {
		let history = NO_HISTORY;
		const maps = Array.from({ length: 60 }, (_, i) => map(String(i)));
		for (const one of maps) history = changed(history, one);
		expect(history.past).toHaveLength(50);
		expect(history.past[0]).toBe(maps[10]);
	});
});
