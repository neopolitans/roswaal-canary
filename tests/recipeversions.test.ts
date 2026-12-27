/** How recipes are written, one way after another, and which reader a text goes to (`core/flow/recipePack.ts`). */

import { describe, expect, it } from "vitest";
import { type FlowShape, readRecipe, SHAPE_TYPES, WAYS } from "../src/core/flow/recipe.js";
import {
	type Encoding,
	type Held,
	markOf,
	NEWER,
	NOT_WHOLE,
	packRecipe,
	readText,
	unpackRecipe,
} from "../src/core/flow/recipePack.js";
import { MAKERS } from "../src/core/flow/shape.js";
import { someRings, tidy } from "./flowshapes.js";

/** One made up: `sum.` and JSON, the sum how many letters that has. */
const madeUp = (mark: number, up: Encoding["up"]): Encoding => ({
	mark,
	read: (letters) => {
		const [, sum, rest] = /^(\d+)\.(.*)$/.exec(letters) ?? [];
		return Number(sum) === rest?.length ? { ...JSON.parse(rest), read: mark } : null;
	},
	write: (held) => {
		const text = JSON.stringify(held);
		return `${text.length}.${text}`;
	},
	up,
});
/** The first said `size`, the second `high`, and the third has that in halves. */
const THREE = [
	madeUp(1, (held) => ({ ...held, json: true })),
	madeUp(2, ({ size, ...held }) => ({ ...held, high: size })),
	madeUp(3, ({ high, ...held }) => ({ ...held, halves: (high as number) * 2 })),
];
const said = (one: Encoding, held: Held) => `r${one.mark}:${one.write(held)}`;
const yes = () => true;

describe("a recipe's text", () => {
	it("is read by the reader its mark names, and brought up a step at a time", () => {
		expect(readText(said(THREE[2], { halves: 8 }), yes, THREE).held).toEqual({
			halves: 8,
			read: 3,
		});
		expect(readText(said(THREE[1], { high: 4 }), yes, THREE).held).toEqual({ halves: 8, read: 2 });
		expect(readText(said(THREE[0], { size: 4 }), yes, THREE).held).toEqual({ halves: 8, read: 1 });
		expect(readText('{"size":4}', yes, THREE).held).toEqual({ halves: 8, json: true });
	});

	it("is by a newer Roswaal where its number is higher, however many figures that has", () => {
		for (const mark of ["r4:", "r9:", "r12:", "r100:", "r99999999999999999999999:"]) {
			expect(readText(`${mark}2.{}`, yes, THREE)).toEqual({ problem: NEWER });
			expect(readRecipe(`${mark}AAAA`)).toEqual({ problem: NEWER });
			expect(unpackRecipe(`${mark}AAAA`)).toBeNull();
		}
		expect(markOf("r12:AA")).toBe(12);
		for (const text of ["r0:AA", "r01:AA", "r1.5:AA", "R1:AA", " r1:AA", "r:AA", "r1", "{}"])
			expect(markOf(text)).toBeNull();
	});

	it("is not guessed at where its mark is there and its sum is wrong", () => {
		// Whole for the first, and marked as the second.
		const wrong = said(THREE[0], { size: 4 }).replace("r1:", "r2:3");
		expect(readText(wrong, yes, THREE)).toEqual({ problem: NOT_WHOLE });
	});

	it("is found by its sum where its mark is lost or damaged, and only where the recipe is valid too", () => {
		const f = tidy(someRings(2));
		const text = packRecipe({ v: 1, ...f }) ?? "";
		const letters = text.slice(3);
		for (const lost of [letters, `1:${letters}`, `r:${letters}`, `R1:${letters}`, `r1${letters}`])
			expect(readRecipe(lost).shape, lost.slice(0, 6)).toEqual(f);
		expect(readText(letters, () => false)).toEqual({ problem: NOT_WHOLE });
		expect(readRecipe(`x:${letters.slice(0, -4)}`)).toEqual({ problem: NOT_WHOLE });
		// The newest that can read it is asked first.
		const both = madeUp(2, (held) => held);
		expect(readText("2.{}", yes, [THREE[0], both]).held).toEqual({ read: 2 });
	});
});

describe("the way a shape is made", () => {
	it("has a maker for each there has been, and says nothing where it is the first", () => {
		for (const type of SHAPE_TYPES) expect(MAKERS[type], type).toHaveLength(WAYS[type]);
		const f = tidy(someRings(2));
		expect(readRecipe({ ...f, made: 1 }).shape).toEqual(f);
	});

	it("is a newer Roswaal's where there are not so many yet, and is no fraction", () => {
		const f: FlowShape = tidy(someRings(2));
		expect(readRecipe({ ...f, made: WAYS.rings + 1 }).problem).toBe(NEWER);
		expect(readRecipe(packRecipe({ v: 1, ...f, made: 40 }) ?? "").problem).toBe(NEWER);
		for (const made of [0, 1.5, -1, "2", Number.NaN])
			expect(readRecipe({ ...f, made }).problem).toMatch(/whole number/);
	});
});
