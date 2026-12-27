/** A ray asked of the tree over a scene's rows meets what it meets where every row is asked. */

import { describe, expect, it } from "vitest";
import { rayHit } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import {
	growTree,
	RowTrees,
	TREE_LEAST,
	treeAfter,
	treeOf,
} from "../src/extensions/placeEditor/app/viewport/rowTree.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

function random(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

/** A row turned any way, or square to the world, or thin, or flat, or huge, or of no size at all. */
function row(rand: () => number, id: number): number[] {
	const [a, b, c] = [rand(), rand(), rand()].map((v) => (rand() < 0.4 ? 0 : v * Math.PI * 2));
	const [sa, ca, sb, cb, sc, cc] = [a, b, c].flatMap((v) => [Math.sin(v), Math.cos(v)]);
	const turn = [
		[cb * cc, cb * sc, -sb],
		[sa * sb * cc - ca * sc, sa * sb * sc + ca * cc, sa * cb],
		[ca * sb * cc + sa * sc, ca * sb * sc - sa * cc, ca * cb],
	];
	const what = rand();
	const size = [rand(), rand(), rand()].map((v) => 0.2 + v * 6);
	if (what < 0.2) size[Math.floor(rand() * 3)] = 0.01;
	else if (what < 0.22) size[Math.floor(rand() * 3)] = 0;
	else if (what < 0.23) size.fill(0);
	else if (what < 0.24) size.fill(200);
	// Some in the same place as others, faces level: which is met first is by the list.
	const at = [rand() * 300, rand() * 60, rand() * 300].map((v) =>
		rand() < 0.3 ? Math.round(v / 20) * 20 : v,
	);
	return [...turn.flatMap((axis, k) => axis.map((v) => v * size[k])), ...at, 0, id, 0];
}

function sceneOf(lists: Partial<Record<string, number[][]>>): PlaceScene {
	const set = (of: string) =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => {
				const rows = lists[`${of} ${kind}`] ?? [];
				const data = new Float32Array(rows.length * SCENE_STRIDE);
				const words = new Uint32Array(data.buffer);
				rows.forEach((r, i) => {
					data.set(r, i * SCENE_STRIDE);
					words[i * SCENE_STRIDE + 13] = r[13];
				});
				return [kind, { data, count: rows.length }];
			}),
		) as PlaceScene["kinds"];
	return { kinds: set("solid"), translucent: set("clear") } as PlaceScene;
}

/** The same rows in arrays of their own, which have no trees. */
const plain = (scene: PlaceScene): PlaceScene => {
	const set = (from: PlaceScene["kinds"]) =>
		Object.fromEntries(
			SCENE_KINDS.map((k) => [k, { data: from[k].data.slice(), count: from[k].count }]),
		) as PlaceScene["kinds"];
	return { ...scene, kinds: set(scene.kinds), translucent: set(scene.translucent) };
};

function same(scene: PlaceScene, rand: () => number, rays: number): number {
	const whole = plain(scene);
	let met = 0;
	for (let n = 0; n < rays; n++) {
		const o = [rand() * 500 - 100, rand() * 200 - 60, rand() * 500 - 100];
		const to = [rand() * 300, rand() * 60, rand() * 300];
		const k = n % 3 ? 1 : 0.01;
		const d = to.map((v, a) => (v - o[a]) * k);
		// Along an axis, now and then, and level with the faces of parts.
		if (n % 5 === 0) {
			o[0] = Math.round(o[0]);
			d.fill(0);
			d[n % 3] = n % 2 ? 1 : -1;
		}
		const skip = n % 4 ? undefined : (id: number) => id % 3 === 0;
		const hit = rayHit(scene, o, d, skip);
		expect(hit).toEqual(rayHit(whole, o, d, skip));
		if (hit) met++;
	}
	return met;
}

const many = (rand: () => number, count: number, from = 0) =>
	Array.from({ length: count }, (_, i) => row(rand, from + i));
const lists = (rand: () => number): Record<string, number[][]> => ({
	"solid block": many(rand, 5000),
	"solid wedge": many(rand, 2000, 5000),
	"solid cylinder": many(rand, 1500, 7000),
	"solid ball": many(rand, 1200, 8500),
	"solid mesh": many(rand, 40, 9700),
	"clear block": many(rand, 1100, 9740),
});
const hasTrees = (scene: PlaceScene) =>
	[scene.kinds, scene.translucent].every((set) =>
		SCENE_KINDS.every((k) => set[k].count < TREE_LEAST || treeOf(set[k].data)),
	);
/** Trees made at once, as far as they are asked for. */
const atOnce = () => {
	const waiting: (() => void)[] = [];
	const trees = new RowTrees((run) => waiting.push(run), 1);
	const settle = () => {
		let frames = 0;
		for (let run = waiting.shift(); run; run = waiting.shift(), frames++) run();
		return frames;
	};
	return { trees, settle };
};

describe("the tree over a scene's rows", () => {
	it("meets the same part, as far off, by the same face, over thousands of rays", () => {
		const rand = random(5);
		const scene = sceneOf(lists(rand));
		const { trees, settle } = atOnce();
		trees.follow(scene);
		expect(hasTrees(scene)).toBe(false);
		settle();
		expect(hasTrees(scene)).toBe(true);
		expect(treeOf(scene.kinds.mesh.data)).toBeUndefined();
		expect(same(scene, rand, 4000)).toBeGreaterThan(2500);
	}, 60_000);

	it("goes on meeting the same after parts are moved, made and deleted", () => {
		const rand = random(77);
		const of = lists(rand);
		const { trees, settle } = atOnce();
		trees.follow(sceneOf(of));
		settle();
		for (let edit = 0; edit < 24; edit++) {
			const list = of[["solid block", "solid wedge", "clear block"][edit % 3]];
			const at = Math.floor(rand() * (list.length - 40));
			const some = 1 + Math.floor(rand() * 30);
			if (edit % 4 === 0) list.splice(at, some);
			else if (edit % 4 === 1) list.splice(at, 0, ...many(rand, some, 20_000));
			else if (edit % 4 === 2) list.splice(at, some, ...many(rand, 3, 30_000));
			else
				for (let i = 0; i < some; i++)
					list[Math.floor(rand() * list.length)] = row(rand, 40_000 + i);
			const scene = sceneOf(of);
			trees.follow(scene);
			// From the one before it, at once.
			expect(hasTrees(scene)).toBe(true);
			same(scene, rand, 250);
		}
	}, 60_000);

	it("is made afresh once too much has changed, and is not needed for a short list", () => {
		const rand = random(3);
		const was = {
			data: sceneOf({ "solid block": many(rand, 3000) }).kinds.block.data,
			count: 3000,
		};
		const now = {
			data: sceneOf({ "solid block": many(rand, 3000) }).kinds.block.data,
			count: 3000,
		};
		let made = growTree(was.data, was.count).next();
		const steps = growTree(was.data, was.count);
		while (!made.done) made = steps.next();
		expect(treeAfter(made.value, was, now)).toBeNull();
		expect(treeAfter(made.value, was, was)?.loose.length).toBe(0);
		const short = sceneOf({ "solid block": many(rand, TREE_LEAST - 1) });
		const { trees, settle } = atOnce();
		trees.follow(short);
		expect(settle()).toBe(0);
		expect(hasTrees(short)).toBe(true);
	});

	it("takes its time over a large place, a little each frame", () => {
		const rand = random(8);
		const scene = sceneOf({ "solid block": many(rand, 60_000) });
		const { trees, settle } = atOnce();
		trees.follow(scene);
		expect(settle()).toBeGreaterThan(2);
		expect(hasTrees(scene)).toBe(true);
	}, 60_000);
});
