/**
 * What the view is told of the selection while a capture hides the editor's
 * marks (`ViewportController.setClean`): no outline, but the picked parts
 * and their boxes still, since a SketchbookEffect draws its page from them
 * (Selection, EdgeFadeShape Selection, FocusLines). Reported on 1.1.0-rc.7:
 * a capture dropped them with the outline.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

function row(id: number, at: number[]): Float32Array {
	const out = new Float32Array(SCENE_STRIDE);
	out.set([2, 0, 0, 0, 1, 0, 0, 0, 4, ...at]);
	const words = new Uint32Array(out.buffer);
	words[12] = 0xff336699;
	words[13] = id;
	words[14] = 3;
	return out;
}

interface Inside {
	place: unknown;
	host: unknown;
	view: unknown;
	words: Map<number, Float32Array>;
	selection: number[];
	hover: number | null;
	setClean(on: boolean): void;
}

type Told = [Float32Array, ReadonlySet<number> | undefined, Float32Array | undefined];

/** A controller over two blocks, 1 and 2, and a view that keeps what setSelection is given. */
function shown() {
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
	const place = {
		stamp: "v",
		outline: { nodes: [[0, "Part", -1, 0]], classes: ["Part"] },
		kinds: { ...none(), block: { data, count: 2 } },
		translucent: none(),
		pivots: {},
		lighting: { notes: [], post: { notDrawn: [] } },
	} as unknown as PlaceScene;
	const told: Told[] = [];
	const own: Record<string, unknown> = {
		setSelection: (...args: Told) => {
			told.push(args);
		},
	};
	for (const name of ["setHandles", "setOverlay", "setCamera", "draw"]) own[name] = () => undefined;
	const view = new Proxy(own, {
		get: (target, name) => (typeof name === "string" && name in target ? target[name] : undefined),
		has: () => true,
	});
	const inside = c as unknown as Inside;
	inside.place = place;
	inside.host = place;
	inside.view = view;
	inside.words = new Map([
		[1, data.slice(0, SCENE_STRIDE)],
		[2, data.slice(SCENE_STRIDE)],
	]);
	return { inside, told };
}

const rows = (boxes: Float32Array | undefined) => (boxes?.length ?? 0) / SCENE_STRIDE;

describe("the selection while a capture hides the editor's marks", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("gives the view no outline, but the picked parts and their boxes, and all of it again after", () => {
		const { inside, told } = shown();
		inside.selection = [1];
		inside.hover = 2;
		inside.setClean(true);
		const [outline, parts, picked] = told.at(-1) as Told;
		expect(rows(outline)).toBe(0);
		expect([...(parts ?? [])]).toEqual([1]);
		expect(rows(picked)).toBe(1);
		// The picked box solid, as focus lines go by.
		expect(new Uint8Array(picked?.buffer as ArrayBuffer)[12 * 4 + 3]).toBe(255);
		expect(picked?.slice(9, 12)).toEqual(new Float32Array([10, 5, 0]));

		inside.setClean(false);
		const [after, partsAfter, pickedAfter] = told.at(-1) as Told;
		// The picked one's outline and the hovered one's.
		expect(rows(after)).toBe(2);
		expect([...(partsAfter ?? [])]).toEqual([1]);
		// The outline's own boxes are where focus lines run to.
		expect(pickedAfter).toBeUndefined();
	});

	it("tells the view nothing is picked where nothing is", () => {
		const { inside, told } = shown();
		inside.selection = [];
		inside.hover = null;
		inside.setClean(true);
		const [outline, parts, picked] = told.at(-1) as Told;
		expect(rows(outline)).toBe(0);
		expect(parts?.size ?? 0).toBe(0);
		expect(rows(picked)).toBe(0);
	});
});
