/**
 * See-through Glass in the viewport: drawn as a set of its own, so that, as
 * in Studio, no see-through part shows behind it -- unless Settings says
 * otherwise, when every see-through part is drawn together.
 */

import { describe, expect, it } from "vitest";
import {
	glassBody,
	glassTint,
	seeThroughSets,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

const GLASS = MATERIALS.findIndex((m) => m.name === "Glass");
const PLASTIC = MATERIALS.findIndex((m) => m.name === "Plastic");

/** A scene whose see-through blocks have these materials, each id its index. */
function seeThrough(materials: number[]): PlaceScene {
	const empty = () =>
		Object.fromEntries(
			SCENE_KINDS.map((k) => [k, { data: new Float32Array(), count: 0 }]),
		) as PlaceScene["kinds"];
	const data = new Float32Array(materials.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	materials.forEach((material, i) => {
		words[i * SCENE_STRIDE + 13] = i;
		// Reflectance in the byte above the material, which the split must ignore.
		words[i * SCENE_STRIDE + 14] = material | (40 << 8);
	});
	const translucent = empty();
	translucent.block = { data, count: materials.length };
	return {
		kinds: empty(),
		translucent,
		centre: [0, 0, 0],
		radius: 50,
		transparent: 0,
	};
}

const ids = (set: { data: Float32Array; count: number }) => {
	const words = new Uint32Array(set.data.buffer, set.data.byteOffset, set.count * SCENE_STRIDE);
	return Array.from({ length: set.count }, (_, i) => words[i * SCENE_STRIDE + 13]);
};

describe("See-through Glass", () => {
	it("is drawn apart from the other see-through parts", () => {
		expect(GLASS).toBeGreaterThanOrEqual(0);
		const { clear, glass } = seeThroughSets(seeThrough([PLASTIC, GLASS, PLASTIC, GLASS]), true);
		expect(ids(glass.block)).toEqual([1, 3]);
		expect(ids(clear.block)).toEqual([0, 2]);
	});

	it("is drawn with the rest when Settings lets parts show through it", () => {
		const { clear, glass } = seeThroughSets(seeThrough([PLASTIC, GLASS]), false);
		expect(glass.block.count).toBe(0);
		expect(ids(clear.block)).toEqual([0, 1]);
	});

	it("leaves a shape with no see-through parts empty in both sets", () => {
		const { clear, glass } = seeThroughSets(seeThrough([GLASS]), true);
		expect(clear.ball.count).toBe(0);
		expect(glass.ball.count).toBe(0);
		expect(clear.block.count).toBe(0);
	});
});

describe("What see-through Glass does to what is behind it", () => {
	it("tints it by its own colour, as Studio's test plates did", () => {
		// Mid grey at Transparency 0.5 before a lit floor of 203, 50 degrees from
		// square on: 141, of which its mirror (view.ts's GLASS_MIRROR) took 0.14.
		const mirror = 0.07 + 0.93 * (1 - Math.cos((50 * Math.PI) / 180)) ** 2.5;
		expect(Math.abs(203 * glassTint(128 / 255, 0.5) * (1 - mirror) - 141)).toBeLessThan(2);
		// Over black, nothing of its own light: under one level of 205.
		expect(205 * glassBody(0.5)).toBeLessThan(1);
	});

	it("keeps each channel by the Glass's own, and white Glass clear", () => {
		// Whole up to a Transparency of about 0.3, fading from there.
		expect(glassTint(0.2, 0.3)).toBeCloseTo(0.2, 6);
		expect(glassTint(0.2, 0.6)).toBeGreaterThan(0.8);
		expect(glassTint(0.2, 1)).toBe(1);
		for (const t of [0, 0.3, 0.7]) expect(glassTint(1, t)).toBe(1);
	});

	it("comes to its own lit colour as its Transparency goes to 0", () => {
		// As Studio's captures of thin skins before dark parts had it, 0.10 to 0.18.
		expect(glassBody(0)).toBe(1);
		expect(glassBody(0.1)).toBeGreaterThan(0.85);
		expect(Math.abs(glassBody(0.16) - 0.28)).toBeLessThan(0.12);
		expect(Math.abs(glassBody(0.18) - 0.2)).toBeLessThan(0.05);
		expect(glassBody(0.3)).toBe(0);
	});
});
