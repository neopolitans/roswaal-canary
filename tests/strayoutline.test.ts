/**
 * An outline on a part that is not picked, after several beside it are
 * deleted, or undone and redone fast (the author, on an M2 iPad, 23 Dec
 * 2026). What is picked is held by number, and a deletion numbers what is
 * after it anew. DataModel found what was picked by its name, so of five
 * parts called Part with two deleted, two of the others were picked; and
 * the 3D view outlined a version's numbers on the parts of the one before.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { renumber } from "../src/app/PlaceBrowser.jsx";
import {
	followTree,
	followTrees,
	madeAfterAll,
	sameNumbers,
	type TreeChangeMade,
} from "../src/app/placeFollow.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

type Node = [number, string, number, number];
const part = (name: string, parent = 0): Node => [1, name, parent, 0];
/** Workspace holding `n` parts, all called Part. */
const parts = (n: number): Node[] => [
	[0, "Workspace", -1, 0],
	...Array.from({ length: n }, () => part("Part")),
];

describe("what is picked, followed through a change to the tree", () => {
	/** Parts 2 and 3 of five deleted as one, the highest first, as DataModel sends them. */
	const deleted: TreeChangeMade[] = [
		{ change: { kind: "delete", index: 3 }, nodes: parts(4), made: undefined },
		{ change: { kind: "delete", index: 2 }, nodes: parts(3), made: undefined },
	];

	it("is gone with what is deleted, not handed to those of its name", () => {
		// By name alone, the parts beside them answer.
		expect([2, 3].map(renumber(parts(5), parts(3), undefined))).toEqual([2, 3]);
		const follow = followTrees(parts(5), deleted)!;
		expect([2, 3].map(follow)).toEqual([undefined, undefined]);
		expect([0, 1, 4, 5].map(follow)).toEqual([0, 1, 2, 3]);
	});

	it("goes with a Model and what is in it, and those after close up", () => {
		const before: Node[] = [
			parts(0)[0],
			part("Car"),
			part("Body", 1),
			part("Pin", 2),
			part("Rock"),
		];
		const follow = followTree(
			before,
			{ kind: "delete", index: 1 },
			[before[0], part("Rock")],
			undefined,
		)!;
		expect([0, 1, 2, 3, 4].map(follow)).toEqual([0, undefined, undefined, undefined, 1]);
		expect(follow(9)).toBeUndefined();
	});

	it("moves along for what is made before it, and says where each made is at the end", () => {
		// Part 1 copied to 2, then what was 3 and is 4 copied to 5.
		const made: TreeChangeMade[] = [
			{ change: { kind: "duplicate", index: 1 }, nodes: parts(6), made: 2 },
			{ change: { kind: "duplicate", index: 4 }, nodes: parts(7), made: 5 },
		];
		expect([1, 2, 3, 4, 5].map(followTrees(parts(5), made)!)).toEqual([1, 3, 4, 6, 7]);
		expect(madeAfterAll(made)).toEqual([2, 5]);
		// Made the other way about, the first is moved along by the second.
		const back: TreeChangeMade[] = [
			{ change: { kind: "restore", index: 0 }, nodes: parts(6), made: 5 },
			{ change: { kind: "restore", index: 0 }, nodes: parts(7), made: 2 },
		];
		expect(madeAfterAll(back)).toEqual([6, 2]);
	});

	it("says nothing where the place differs by more than the change", () => {
		expect(followTree(parts(5), { kind: "delete", index: 2 }, parts(3), undefined)).toBeNull();
		expect(followTree(parts(5), { kind: "duplicate", index: 2 }, parts(7), 3)).toBeNull();
		expect(followTree(parts(5), { kind: "move", index: 2 }, parts(5), 3)).toBeNull();
	});

	it("tells a rename in place from one that sorts elsewhere", () => {
		const [a, b, c] = [part("A"), part("B"), part("C")];
		const top = parts(0)[0];
		expect(sameNumbers([top, a, b, c], [top, a, part("Bb"), c])).toBe(true);
		expect(sameNumbers([top, a, b, c], [top, a, c, part("D")])).toBe(false);
		expect(sameNumbers(parts(3), parts(4))).toBe(false);
	});
});

/** A place of `n` parts called Part, numbered from 1, each a block at X of 10 times its number. */
function place(stamp: string, n: number): PlaceScene & { stamp: string; outline: PlaceOutline } {
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]));
	const data = new Float32Array(SCENE_STRIDE * n);
	const words = new Uint32Array(data.buffer);
	for (let i = 0; i < n; i++) {
		data.set([2, 0, 0, 0, 2, 0, 0, 0, 2, (i + 1) * 10, 0, 0], i * SCENE_STRIDE);
		words[i * SCENE_STRIDE + 12] = 0xff336699;
		words[i * SCENE_STRIDE + 13] = i + 1;
	}
	return {
		stamp,
		outline: { nodes: parts(n), classes: ["Workspace", "Part"] },
		kinds: { ...none(), block: { data, count: n } },
		translucent: none(),
		pivots: {},
		transparent: 0,
		lighting: { notes: [], post: { notDrawn: [] } },
	} as unknown as PlaceScene & { stamp: string; outline: PlaceOutline };
}

/** A controller that has drawn five parts, and the numbers of the parts whose boxes it outlines. */
function drawn() {
	vi.stubGlobal("requestAnimationFrame", () => 0);
	vi.stubGlobal("document", {
		hidden: false,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	const told: (readonly number[])[] = [];
	const c = new ViewportController((indices) => told.push(indices));
	let outlined: number[] = [];
	const own: Record<string, unknown> = {
		setSelection: (boxes: Float32Array) => {
			outlined = Array.from(
				{ length: boxes.length / SCENE_STRIDE },
				(_, i) => boxes[i * SCENE_STRIDE + 9] / 10,
			);
		},
	};
	const view = new Proxy(own, {
		get: (target, name) =>
			typeof name !== "string" ? undefined : name in target ? target[name] : () => undefined,
		has: () => true,
	});
	const inside = c as unknown as {
		view: unknown;
		host: unknown;
		place: unknown;
		drawHandles(): void;
		loadUnions(): void;
		loadSky(): void;
		loadSunImage(): void;
		loadMeshes(): void;
		loadLooks(): void;
		loadImages(): void;
		showTerrain(): void;
		unionsNow(p: unknown): unknown;
		unionsBoxed(): void;
		overlayLines(): Float32Array;
		lit(l: unknown): unknown;
		redraw(): void;
		setHover(index: number | null): void;
		pickHere(indices: readonly number[]): void;
		updatePlace(place: unknown): void;
	};
	// What a place's scene brings besides its parts is not what is asked about here.
	for (const name of [
		"drawHandles",
		"loadUnions",
		"loadSky",
		"loadSunImage",
		"loadMeshes",
		"loadLooks",
		"loadImages",
		"showTerrain",
		"unionsBoxed",
		"redraw",
	] as const)
		inside[name] = () => undefined;
	inside.unionsNow = (p) => p;
	inside.overlayLines = () => new Float32Array(0);
	const first = place("v1", 5);
	inside.view = view;
	inside.host = first;
	inside.place = first;
	inside.updatePlace(first);
	return { c, inside, told, outlined: () => outlined };
}

describe("the 3D view's outline", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("waits for the version what is picked is numbered in", () => {
		const { c, inside, outlined } = drawn();
		c.select([2, 3], place("v1", 5).outline);
		expect(outlined()).toEqual([2, 3]);
		// Both deleted: nothing picked, and the three left drawn.
		c.select([], place("v2", 3).outline);
		inside.updatePlace(place("v2", 3));
		expect(outlined()).toEqual([]);
		// Undone: DataModel picks them before the scene that has them comes.
		c.select([2, 3], place("v3", 5).outline);
		expect(outlined()).toEqual([]);
		expect(c.getState().pick).toMatchObject({ count: 2, name: "Part" });
		// Redone before it did.
		c.select([], place("v4", 3).outline);
		expect(outlined()).toEqual([]);
		expect(c.getState().pick).toBeNull();
		inside.updatePlace(place("v4", 3));
		expect(outlined()).toEqual([]);
		// Undone and left: outlined as its scene comes.
		c.select([2, 3], place("v5", 5).outline);
		inside.updatePlace(place("v5", 5));
		expect(outlined()).toEqual([2, 3]);
		expect(c.pickedIn()).toEqual({ stamp: "v5", items: [2, 3] });
	});

	it("lets go of what the pointer was over as the place is numbered anew", () => {
		const { c, inside, outlined } = drawn();
		inside.setHover(3);
		expect(outlined()).toEqual([3]);
		c.select([3], place("v1", 5).outline);
		// Deleted under the pointer, which has not moved: number 3 is the next part's.
		c.select([], place("v2", 4).outline);
		inside.updatePlace(place("v2", 4));
		expect(outlined()).toEqual([]);
	});

	it("keeps what is picked through an edit that numbers nothing anew", () => {
		const { c, inside, outlined } = drawn();
		c.select([4], place("v1", 5).outline);
		inside.updatePlace(place("v2", 5));
		expect(outlined()).toEqual([4]);
	});

	it("tells DataModel no number of a place it has moved on from", () => {
		const { c, inside, told } = drawn();
		c.select([2], place("v2", 6).outline);
		inside.pickHere([3]);
		expect(told).toEqual([]);
		c.clear();
		expect(told).toEqual([[]]);
	});
});
