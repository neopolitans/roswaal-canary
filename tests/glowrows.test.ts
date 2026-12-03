/**
 * The glow's source draws the parts that can glow alone (1.1.0-canary.167):
 * Neon and CrackedLava, picked out of a draw's rows by material.
 */

import { describe, expect, it } from "vitest";
import {
	boxShaped,
	GLOW_BOX,
	glowRows,
	glowSpheres,
} from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

const index = (name: string) => MATERIALS.findIndex((m) => m.name === name);

/** Rows with these materials, each marked by its position in its first float. */
function rows(names: string[]): Float32Array {
	const data = new Float32Array(names.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	names.forEach((name, i) => {
		data[i * SCENE_STRIDE] = i + 1;
		words[i * SCENE_STRIDE + 14] = index(name);
	});
	return data;
}

describe("the parts that can glow", () => {
	it("keeps Neon and CrackedLava, whole and in order, and nothing else", () => {
		const data = rows(["Plastic", "Neon", "Metal", "CrackedLava", "Neon"]);
		const out = glowRows(data, 5);
		expect(out.count).toBe(3);
		expect(out.data.length).toBe(3 * SCENE_STRIDE);
		expect([0, 1, 2].map((i) => out.data[i * SCENE_STRIDE])).toEqual([2, 4, 5]);
		const words = new Uint32Array(out.data.buffer);
		expect([0, 1, 2].map((i) => MATERIALS[words[i * SCENE_STRIDE + 14] & 255].name)).toEqual([
			"Neon",
			"CrackedLava",
			"Neon",
		]);
	});

	it("gives none from a set with nothing that glows", () => {
		expect(glowRows(rows(["Plastic", "Wood"]), 2).count).toBe(0);
	});

	// A box's rows marked, for the glow to light its faces by where on them a
	// pixel is (canary.231); the mesh slot's bits, unread there, give way.
	it("marks a box's rows, and only a box's", () => {
		const data = rows(["Neon", "Neon"]);
		const words = new Uint32Array(data.buffer);
		words[14] |= (77 << 16) | 0x80000000;
		const marked = new Uint32Array(glowRows(data, 2, true).data.buffer);
		expect(marked[14]).toBe((index("Neon") | GLOW_BOX | 0x80000000) >>> 0);
		expect(marked[SCENE_STRIDE + 14]).toBe((index("Neon") | GLOW_BOX) >>> 0);
		const plain = new Uint32Array(glowRows(data, 2).data.buffer);
		expect(plain[14]).toBe(words[14]);
		expect(SCENE_KINDS.filter(boxShaped)).toEqual(["block", "mesh"]);
	});
});

/** Where they are, for leaving the glow out when none is in its reach (canary.195). */
describe("where the glowing parts are", () => {
	it("gives Neon and CrackedLava each a sphere round its box, apart", () => {
		const data = rows(["Plastic", "Neon", "CrackedLava"]);
		// The Neon a 2 by 4 by 4 block at (10, 20, 30): half its diagonal is 3.
		const o = SCENE_STRIDE;
		data.set([2, 0, 0, 0, 4, 0, 0, 0, 4, 10, 20, 30], o);
		const none = { data: new Float32Array(0), count: 0 };
		const set = (block: { data: Float32Array; count: number }) =>
			Object.fromEntries(SCENE_KINDS.map((k) => [k, k === "block" ? block : none]));
		const scene = {
			kinds: set({ data, count: 3 }),
			translucent: set(none),
		} as unknown as PlaceScene;
		const { neon, lava } = glowSpheres(scene);
		expect([...neon]).toEqual([10, 20, 30, 3]);
		expect(lava.length).toBe(4);
	});
});
