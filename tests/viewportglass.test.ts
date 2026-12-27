/**
 * See-through Glass in the viewport: drawn as a set of its own, so that, as
 * in Studio, no see-through part shows behind it -- unless Settings says
 * otherwise, when every see-through part is drawn together.
 */

import { describe, expect, it } from "vitest";
import { shownLight } from "../src/extensions/placeEditor/app/viewport/colorGrading.js";
import {
	GLASS_LIT,
	GLASS_TINT,
	glassBody,
	glassShown,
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

/**
 * Studio's screen captures of see-through Glass (27 Dec 2026), 0 to 255: five
 * colours over a white strip and a black one, 36 studs off. `own`: the same
 * part at Transparency 0; `black`: the black strip bare; `over`: what shows
 * over the white and the black, by Transparency.
 */
const WHITE_STRIP = [217, 224, 232];
const CHART: {
	colour: number[];
	own: number[];
	black: number[];
	over: Record<number, [number[], number[]]>;
}[] = [
	{
		colour: [255, 255, 255],
		own: [213, 221, 231],
		black: [16, 25, 38],
		over: {
			0.1: [
				[203, 211, 221],
				[186, 194, 208],
			],
			0.2: [
				[198, 206, 216],
				[143, 153, 167],
			],
			0.3: [
				[199, 207, 218],
				[86, 96, 111],
			],
			0.4: [
				[206, 215, 224],
				[39, 48, 64],
			],
			0.5: [
				[216, 223, 231],
				[21, 32, 49],
			],
			0.7: [
				[216, 223, 231],
				[22, 35, 52],
			],
			0.9: [
				[216, 223, 231],
				[23, 36, 54],
			],
		},
	},
	{
		colour: [190, 226, 236],
		own: [178, 210, 224],
		black: [18, 26, 37],
		over: {
			0.1: [
				[171, 200, 215],
				[145, 180, 199],
			],
			0.2: [
				[169, 195, 210],
				[103, 135, 156],
			],
			0.3: [
				[177, 199, 213],
				[61, 84, 102],
			],
			0.4: [
				[189, 208, 222],
				[28, 43, 56],
			],
			0.5: [
				[200, 218, 230],
				[18, 30, 44],
			],
			0.7: [
				[207, 220, 229],
				[21, 34, 50],
			],
			0.9: [
				[213, 222, 231],
				[24, 37, 52],
			],
		},
	},
	{
		colour: [128, 128, 128],
		own: [128, 141, 157],
		black: [20, 27, 35],
		over: {
			0.1: [
				[126, 138, 154],
				[98, 107, 122],
			],
			0.2: [
				[134, 143, 160],
				[64, 73, 83],
			],
			0.3: [
				[144, 156, 170],
				[38, 45, 53],
			],
			0.4: [
				[159, 170, 184],
				[21, 28, 36],
			],
			0.5: [
				[174, 184, 196],
				[15, 22, 30],
			],
			0.7: [
				[197, 205, 216],
				[21, 30, 39],
			],
			0.9: [
				[211, 218, 228],
				[27, 35, 46],
			],
		},
	},
	{
		colour: [200, 40, 40],
		own: [189, 58, 65],
		black: [21, 27, 33],
		over: {
			0.1: [
				[179, 58, 67],
				[156, 39, 45],
			],
			0.2: [
				[177, 67, 76],
				[114, 29, 34],
			],
			0.3: [
				[182, 78, 89],
				[67, 21, 24],
			],
			0.4: [
				[191, 89, 102],
				[35, 16, 20],
			],
			0.5: [
				[205, 100, 115],
				[23, 14, 18],
			],
			0.7: [
				[210, 182, 196],
				[27, 25, 30],
			],
			0.9: [
				[214, 214, 224],
				[29, 33, 42],
			],
		},
	},
	{
		colour: [40, 40, 40],
		own: [51, 56, 62],
		black: [20, 24, 30],
		over: {
			0.1: [
				[49, 57, 65],
				[32, 35, 40],
			],
			0.2: [
				[58, 65, 75],
				[22, 25, 30],
			],
			0.3: [
				[68, 76, 88],
				[15, 19, 23],
			],
			0.4: [
				[79, 88, 102],
				[12, 15, 20],
			],
			0.5: [
				[91, 100, 115],
				[11, 14, 19],
			],
			0.7: [
				[172, 182, 194],
				[19, 22, 29],
			],
			0.9: [
				[206, 215, 224],
				[25, 32, 40],
			],
		},
	},
];
/** A display value back to light, by halving. */
const lightOf = (shown: number) => {
	let [lo, hi] = [0, 50];
	for (let i = 0; i < 50; i++) {
		const mid = (lo + hi) / 2;
		if (shownLight(mid) < shown / 255) lo = mid;
		else hi = mid;
	}
	return lo;
};

describe("What see-through Glass does to what is behind it", () => {
	it("comes to Studio's captures of five colours, over white and over black", () => {
		const off: number[] = [];
		for (const { colour, own, black, over } of CHART)
			for (const [transparency, seen] of Object.entries(over)) {
				const t = Number(transparency);
				// Its own light as a see-through part shows it, and the little haze between.
				const light = own.map(
					(v, k) => lightOf(v) * glassBody(t) ** GLASS_LIT + [0.008, 0.013, 0.022][k],
				);
				[WHITE_STRIP, black].forEach((strip, which) => {
					const shown = glassShown(
						strip.map((v) => v / 255),
						light,
						colour.map((v) => v / 255),
						t,
					);
					shown.forEach((v, k) => {
						off.push(Math.abs(v * 255 - seen[which][k]));
					});
				});
			}
		expect(off.reduce((sum, v) => sum + v, 0) / off.length).toBeLessThan(5);
		expect(Math.max(...off)).toBeLessThan(26);
	});

	it("tints by its own colour, whole down from a Transparency of 0.5", () => {
		expect(glassTint(0.5, 0.5)).toBeCloseTo(0.5 ** GLASS_TINT, 6);
		expect(glassTint(0.5, 0.2)).toBeCloseTo(0.5 ** GLASS_TINT, 6);
		expect(glassTint(0.2, 0.75)).toBeCloseTo((1 + 0.2 ** GLASS_TINT) / 2, 6);
		expect(glassTint(0.2, 1)).toBe(1);
		for (const t of [0, 0.3, 0.7]) expect(glassTint(1, t)).toBe(1);
	});

	it("covers what is behind it only under a Transparency of 0.5", () => {
		expect(glassBody(0)).toBe(1);
		expect(glassBody(0.25)).toBe(0.5);
		for (const t of [0.5, 0.7, 1]) expect(glassBody(t)).toBe(0);
		// Of white Glass at 0.5 and more, nothing shows but what is behind it.
		for (const t of [0.5, 0.9])
			glassShown([0.3, 0.6, 0.9], [0, 0, 0], [1, 1, 1], t).forEach((v, k) => {
				expect(v).toBeCloseTo([0.3, 0.6, 0.9][k], 6);
			});
	});
});
