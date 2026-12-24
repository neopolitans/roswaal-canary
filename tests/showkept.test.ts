/**
 * A step shown in the 3D view before the place answers, and the host's place
 * put back after (`ViewportController.showKept`, `showHost`, `isAhead`): what
 * the controller holds of the parts, what it gives the view, and what it
 * answers as the way back. Only a browser check covered them (the review of
 * 18 Dec 2026).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	moveRow,
	type Rigid,
	rowMoved,
	undone,
} from "../src/extensions/placeEditor/app/viewport/drag.js";
import { keepRows, type ViewKept } from "../src/extensions/placeEditor/app/viewport/rowsKept.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

/** A turn about Y and a slide that no float sum undoes to the bit. */
const BY: Rigid = {
	r: [Math.cos(1), 0, Math.sin(1), 0, 1, 0, -Math.sin(1), 0, Math.cos(1)],
	t: [4.1, 0.3, -7.7],
};

/** One block row: axes, a middle, a colour, its id and a look. */
function row(id: number, at: number[]): Float32Array {
	const out = new Float32Array(SCENE_STRIDE);
	out.set([2, 0, 0, 0, 1, 0, 0, 0, 4, ...at]);
	const words = new Uint32Array(out.buffer);
	words[12] = 0xff336699;
	words[13] = id;
	words[14] = 3;
	return out;
}

const bits = (data: Float32Array) => [
	...new Uint32Array(data.buffer, data.byteOffset, data.length),
];

interface Inside {
	place: (PlaceScene & { stamp: string }) | null;
	host: unknown;
	view: unknown;
	drag: unknown;
	words: Map<number, Float32Array>;
	pivots: Record<number, number[]>;
	keptIds: ReadonlySet<number> | null;
}

/**
 * A controller over a place of two blocks, 1 and 2, the first with a pivot,
 * and a view that says what it was given. `rows`: what the view's `moveRows`
 * answers, or null for a view with none.
 */
function shown(rows: boolean | null = true) {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	const c = new ViewportController(() => undefined);
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
	const data = new Float32Array(SCENE_STRIDE * 2);
	data.set(row(1, [10, 5, 0]), 0);
	data.set(row(2, [-3, 5, 8]), SCENE_STRIDE);
	const pivot = [1, 0, 0, 0, 1, 0, 0, 0, 1, 10, 4, 0];
	const place = {
		stamp: "v",
		outline: { nodes: [[0, "Part", -1, 0]], classes: ["Part"] },
		kinds: { ...none(), block: { data, count: 2 } },
		translucent: none(),
		pivots: { 1: pivot },
		lighting: { notes: [], post: { notDrawn: [] } },
	} as unknown as PlaceScene & { stamp: string };
	const moveRows = vi.fn((_scene: PlaceScene, _ids: ReadonlySet<number>) => rows === true);
	const setScene = vi.fn((_scene: PlaceScene, _moving?: boolean) => undefined);
	const own: Record<string, unknown> = rows === null ? { setScene } : { setScene, moveRows };
	// Everything else the controller asks of a view is taken and nothing done.
	const view = new Proxy(own, {
		get: (target, name) => (typeof name === "string" && name in target ? target[name] : undefined),
		has: () => true,
	});
	for (const name of ["setSelection", "setHandles", "setOverlay", "setCamera", "draw"])
		own[name] = () => undefined;
	const inside = c as unknown as Inside;
	inside.place = place;
	inside.host = place;
	inside.view = view;
	const words = new Map([
		[1, data.slice(0, SCENE_STRIDE)],
		[2, data.slice(SCENE_STRIDE)],
	]);
	inside.words = new Map(words);
	inside.pivots = place.pivots as Record<number, number[]>;
	return { c, inside, place, data, pivot, words, moveRows, setScene };
}

const step = (ids: number[], held: ViewKept["held"] = null): ViewKept => ({
	ids: new Set(ids),
	by: BY,
	held,
});

describe("a step shown before the place answers", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is not shown, and nothing changes, with no place, no view or a drag under way", () => {
		for (const without of ["place", "view", "drag"] as const) {
			const { c, inside, place, words, moveRows, setScene } = shown();
			if (without === "drag") inside.drag = {};
			else inside[without] = null;
			expect(c.showKept(step([1]))).toBeNull();
			expect(c.isAhead()).toBe(false);
			expect(inside.keptIds).toBeNull();
			if (without !== "place") expect(inside.place).toBe(place);
			expect(inside.words.get(1)).toBe(words.get(1));
			expect(inside.pivots).toBe(place.pivots);
			expect(moveRows).not.toHaveBeenCalled();
			expect(setScene).not.toHaveBeenCalled();
		}
	});

	it("moves the parts by the step's own move where nothing was held", () => {
		const { c, inside, place, data, pivot, words, moveRows, setScene } = shown();
		const kept = step([1]);
		expect(c.isAhead()).toBe(false);
		const back = c.showKept(kept);
		expect(c.isAhead()).toBe(true);

		// Its own row and its pivot, moved as a drag moves them; the other part's left.
		const moved = (words.get(1) as Float32Array).slice();
		rowMoved(words.get(1) as Float32Array, 0, moved, 0, BY);
		expect(bits(inside.words.get(1) as Float32Array)).toEqual(bits(moved));
		expect(inside.words.get(1)).not.toBe(words.get(1));
		expect(inside.words.get(2)).toBe(words.get(2));
		const pivotMoved = [...pivot];
		moveRow(pivotMoved, BY, true);
		expect(inside.pivots[1]).toEqual(pivotMoved);
		// The host's pivots and rows are left as it gave them.
		expect(place.pivots).toEqual({ 1: pivot });
		expect(inside.pivots).not.toBe(place.pivots);
		expect(bits(place.kinds.block.data)).toEqual(bits(data));

		// The scene's rows: the first moved, the second where it was, the version the same.
		const now = inside.place as PlaceScene & { stamp: string };
		expect(now).not.toBe(place);
		expect(now.stamp).toBe("v");
		expect(bits(now.kinds.block.data.slice(0, SCENE_STRIDE))).toEqual(bits(moved));
		expect(bits(now.kinds.block.data.slice(SCENE_STRIDE))).toEqual(bits(data.slice(SCENE_STRIDE)));

		// Just the rows, where the view can.
		expect(moveRows).toHaveBeenCalledTimes(1);
		expect(moveRows.mock.calls[0][0]).toBe(now);
		expect(moveRows.mock.calls[0][1]).toBe(kept.ids);
		expect(setScene).not.toHaveBeenCalled();

		// The way back: the move turned round, and what the view held before.
		expect(back?.ids).toBe(kept.ids);
		expect(back?.by).toEqual(undone(BY));
		expect(back?.held?.words.get(1)).toBe(words.get(1));
		expect(back?.held?.words.has(2)).toBe(false);
		expect(back?.held?.pivots.get(1)).toBe(pivot);
		expect(back?.held?.rows).toEqual(keepRows(place, kept.ids));
	});

	it("puts the parts where the view held them, to the bit, where it holds the same parts", () => {
		const { c, inside, data, pivot, words, moveRows } = shown();
		const back = c.showKept(step([1])) as ViewKept;
		const forth = c.showKept(back) as ViewKept;
		// The very words and pivot held, not ones worked out by the move turned round.
		expect(inside.words.get(1)).toBe(words.get(1));
		expect(inside.pivots[1]).toBe(pivot);
		const now = inside.place as PlaceScene;
		expect(bits(now.kinds.block.data)).toEqual(bits(data));
		expect(moveRows.mock.calls[1][0]).toBe(now);
		expect(c.isAhead()).toBe(true);
		// And forth again the same way: what was shown before the undo, held in turn.
		expect(forth.by).toEqual(undone(undone(BY)));
		expect(forth.held?.rows.kinds.block.count).toBe(1);
		c.showKept(forth);
		const again = (words.get(1) as Float32Array).slice();
		rowMoved(words.get(1) as Float32Array, 0, again, 0, BY);
		expect(bits(inside.words.get(1) as Float32Array)).toEqual(bits(again));
	});

	it("moves them by the step's move where the view no longer holds the parts held", () => {
		const { c, inside, words } = shown();
		const back = c.showKept(step([1])) as ViewKept;
		// Another colour since: the rows held are not this part's any more.
		const at = inside.place as PlaceScene;
		const recoloured = at.kinds.block.data.slice();
		new Uint32Array(recoloured.buffer)[12] = 0xff000000;
		inside.place = {
			...at,
			kinds: { ...at.kinds, block: { data: recoloured, count: 2 } },
		} as Inside["place"];
		const before = inside.words.get(1) as Float32Array;
		c.showKept(back);
		const moved = before.slice();
		rowMoved(before, 0, moved, 0, back.by);
		expect(inside.words.get(1)).not.toBe(words.get(1));
		expect(bits(inside.words.get(1) as Float32Array)).toEqual(bits(moved));
		const now = inside.place as PlaceScene;
		expect(new Uint32Array(now.kinds.block.data.buffer)[12]).toBe(0xff000000);
		expect(bits(now.kinds.block.data.slice(0, 12))).toEqual(bits(moved.slice(0, 12)));
	});

	it("answers nothing held as the way back where it is not sure of what it shows", () => {
		const { c } = shown();
		const kept = step([1]);
		const back = c.showKept(kept, false);
		expect(back).toEqual({ ids: kept.ids, by: undone(BY), held: null });
		expect(c.isAhead()).toBe(true);
	});

	it("gives the scene whole, its rows only, where the view cannot move just the rows", () => {
		for (const rows of [false, null]) {
			const { c, inside, moveRows, setScene } = shown(rows);
			c.showKept(step([1]));
			if (rows === false) expect(moveRows).toHaveBeenCalledTimes(1);
			expect(setScene).toHaveBeenCalledTimes(1);
			expect(setScene.mock.calls[0]).toEqual([inside.place, true]);
		}
	});

	it("names the same ids by the same set again, as the view follows a move by its set", () => {
		const { c, inside, moveRows } = shown();
		const first = step([1, 2]);
		const back = c.showKept(first);
		const second = c.showKept(step([2, 1]));
		expect(back?.ids).toBe(first.ids);
		expect(second?.ids).toBe(first.ids);
		expect(moveRows.mock.calls[1][1]).toBe(first.ids);
		expect(inside.keptIds).toBe(first.ids);
		// Other ids: their own set.
		const other = step([2]);
		expect(c.showKept(other)?.ids).toBe(other.ids);
		expect(moveRows.mock.calls[2][1]).toBe(other.ids);
		expect(inside.keptIds).toBe(other.ids);
	});
});

describe("the host's place put back", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is only where the view shows something ahead of it, and there is a view", () => {
		const { c, inside } = shown();
		const update = vi.spyOn(c, "updatePlace").mockImplementation(() => undefined);
		c.showHost();
		expect(update).not.toHaveBeenCalled();

		c.showKept(step([1]));
		inside.view = null;
		c.showHost();
		expect(update).not.toHaveBeenCalled();
	});

	it("is the place as the host last gave it, and the view is no longer ahead", () => {
		const { c, inside, place, data, pivot, setScene } = shown();
		c.showKept(step([1]));
		expect(inside.place).not.toBe(place);
		const update = vi.spyOn(c, "updatePlace");
		c.showHost();
		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith(place, true);
		expect(c.isAhead()).toBe(false);
		expect(inside.place).toBe(place);
		expect(setScene).toHaveBeenCalledWith(place);
		expect(bits(inside.words.get(1) as Float32Array)).toEqual(bits(data.slice(0, SCENE_STRIDE)));
		expect(inside.pivots[1]).toBe(pivot);
		// Nothing ahead any more: nothing to put back.
		c.showHost();
		expect(update).toHaveBeenCalledTimes(1);
	});
});
