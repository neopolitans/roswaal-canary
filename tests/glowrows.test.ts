/**
 * The glow's source draws the parts that can glow alone (1.1.0-canary.167):
 * Neon and CrackedLava, picked out of a draw's rows by material.
 */

import { describe, expect, it } from "vitest";
import { glowRows } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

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
});
