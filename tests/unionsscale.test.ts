/**
 * Unions at scale: a place of thousands of unions over a few hundred
 * SolidModel assets. Each asset is drawn once for every union of its paint
 * and size and placed for each, its surfaces shared; past a budget the rest
 * are drawn as their boxes. Every union is drawn as it would be on its own.
 */

import { describe, expect, it } from "vitest";

import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import {
	addUnions,
	addUnionsInSteps,
	type SceneUnion,
	UnionCache,
	unionsBuilt,
} from "../src/extensions/placeEditor/core/unions.js";
import { syntheticPlace } from "./unionsSynthetic.js";

/** A scene's rows by union, each word as it is, a look's mesh as what the mesh is. */
function byUnion(scene: PlaceScene): Map<number, string[]> {
	const out = new Map<number, string[]>();
	const meshes = scene.meshes ?? [];
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS) {
			const { data, count } = scene[set][kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			for (let r = 0; r < count; r++) {
				const o = r * SCENE_STRIDE;
				const slot = (words[o + 14] >>> 16) & 0x7fff;
				const mesh = slot > 0 ? JSON.stringify(meshes[slot - 1]) : "";
				const row = `${set} ${kind} ${Array.from(words.subarray(o, o + 14)).join()} ${words[o + 14] & 0x8000ffff} ${mesh}`;
				const id = words[o + 13];
				out.set(id, [...(out.get(id) ?? []), row]);
			}
		}
	return out;
}

/** `scene` with only `use` among its unions. */
const alone = (scene: PlaceScene, use: SceneUnion): PlaceScene => ({ ...scene, unions: [use] });

describe("many unions over a few assets", () => {
	const { scene, models } = syntheticPlace(240, 24, 3);

	it("draws each union as it is drawn on its own", () => {
		const all = byUnion(addUnions(scene, models));
		const drawn = addUnions(scene, models);
		for (const use of scene.unions ?? []) {
			const one = addUnions(alone(scene, use), models);
			expect(all.get(use.id) ?? [], `union ${use.id}`).toEqual(byUnion(one).get(use.id) ?? []);
			expect(drawn.unionCuts?.includes(use.id)).toBe(one.unionCuts?.includes(use.id));
		}
		expect(drawn.unionsDrawn).toHaveLength(scene.unions?.length ?? 0);
		expect(drawn.unionBoxes).toBeUndefined();
	}, 60_000);

	it("draws the same again from a cache kept between scenes", () => {
		const cache = new UnionCache();
		const first = addUnions(scene, models, undefined, cache);
		const again = addUnions(scene, models, undefined, cache);
		expect(byUnion(again)).toEqual(byUnion(first));
		expect(again.unionCuts).toEqual(first.unionCuts);
	});

	it("says when drawing again would build nothing, the budget's boxes counted", () => {
		const cache = new UnionCache();
		expect(unionsBuilt(scene, models, cache)).toBe(false);
		addUnions(scene, models, undefined, cache);
		expect(unionsBuilt(scene, models, cache)).toBe(true);
		const tight = new UnionCache();
		addUnions(scene, models, { rows: 50, numbers: 1e9 }, tight);
		expect(tight.unbuilt.size).toBeGreaterThan(0);
		expect(unionsBuilt(scene, models, tight)).toBe(true);
	});

	it("adds a surface once for all the copies of one union", () => {
		const uses = scene.unions ?? [];
		const firsts = uses.filter((u, i) => uses.findIndex((v) => v.asset === u.asset) === i);
		// Every union the same paint and size as the first of its asset.
		const copies = uses.map(
			(u) =>
				({
					...firsts.find((f) => f.asset === u.asset),
					id: u.id,
					frame: u.frame,
					box: u.box,
				}) as SceneUnion,
		);
		const few = addUnions({ ...scene, unions: firsts }, models);
		const many = addUnions({ ...scene, unions: copies }, models);
		expect(many.meshes?.length).toBe(few.meshes?.length);
	});

	it("draws the rest as their boxes past its budget, in their paint, and says which", () => {
		const budget = { rows: 100, numbers: 1e9 };
		const drawn = addUnions(scene, models, budget);
		const boxes = drawn.unionBoxes ?? [];
		expect(boxes.length).toBeGreaterThan(0);
		expect(drawn.unionsDrawn).toHaveLength(scene.unions?.length ?? 0);
		const rows = byUnion(drawn);
		let count = 0;
		for (const [, list] of rows) count += list.length;
		expect(count).toBeLessThanOrEqual(budget.rows + boxes.length);
		for (const id of boxes) {
			const use = scene.unions?.find((u) => u.id === id) as SceneUnion;
			const [row] = rows.get(id) ?? [];
			expect(rows.get(id)).toHaveLength(1);
			const [set, kind, words] = row.split(" ");
			expect(kind).toBe("block");
			const colour = Number(words.split(",")[12]);
			expect([colour & 255, (colour >> 8) & 255, (colour >> 16) & 255]).toEqual(use.paint.rgb);
			expect(set).toBe(use.paint.transparency > 0 ? "translucent" : "kinds");
		}
		// Nothing made past the surfaces' budget either.
		const lean = addUnions(scene, models, { rows: 1e9, numbers: 20_000 });
		const numbers = (lean.meshes ?? []).reduce(
			(n, m) => n + (m.made ? m.made.vertices.length + m.made.indices.length : 0),
			0,
		);
		expect(numbers).toBeLessThanOrEqual(20_000);
		expect(lean.unionBoxes?.length).toBeGreaterThan(0);
	});

	it("draws in slices that let the page answer, the same as at once", async () => {
		let pauses = 0;
		const stepped = await addUnionsInSteps(scene, models, {
			sliceMs: 0,
			pause: async () => {
				pauses++;
			},
		});
		expect(pauses).toBeGreaterThan(10);
		expect(stepped && byUnion(stepped)).toEqual(byUnion(addUnions(scene, models)));
		const stopped = await addUnionsInSteps(scene, models, { sliceMs: 0, stale: () => true });
		expect(stopped).toBeUndefined();
	});
});
