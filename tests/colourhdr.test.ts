/**
 * A float Color3: edited to the last digit, past 1 where Studio was measured
 * to keep that and nowhere else, and never changed by only being looked at.
 */

import { describe, expect, it } from "vitest";
import { ownValue } from "../src/app/placeMany.js";
import type { Prop } from "../src/core/rbx/dom.js";
import { editFor, storedValue } from "../src/core/rbx/edit.js";
import { ENGINE } from "../src/core/robloxEngine.js";

const property = (of: string, name: string) =>
	ENGINE.classes[of]?.properties.find((p) => p.name === name);
const lightColor = property("Light", "Color");
const float = (...value: number[]): Prop => ({ type: "Color3", value });

describe("a float Color3", () => {
	it("is found in the catalogue as Light.Color, a Color3", () => {
		expect(lightColor?.type).toBe("Color3");
	});

	it("is edited in fractions of 0 to 255", () => {
		const edit = editFor("Color", float(1, 0.5, 0), lightColor);
		expect(edit).toMatchObject({ kind: "color", value: [255, 127.5, 0], keeps: "float" });
	});

	it("is whole numbers where that is what was meant", () => {
		const as32 = float(...[163, 162, 165].map((c) => Math.fround(c / 255)));
		expect(editFor("Color", as32, lightColor)?.value).toEqual([163, 162, 165]);
	});

	it("goes back into the file as the same 32 bits", () => {
		for (const value of [
			[0.5004, 0.1, 0.3333333],
			[2, 2.5, 0.75],
			[1 / 255, 0, 1],
		]) {
			const prop = float(...value.map(Math.fround));
			const edit = editFor("Color", prop, lightColor)!;
			const back = storedValue(edit, prop, edit.value) as number[];
			expect(back.map(Math.fround)).toEqual(prop.value);
		}
	});
});

describe("past 1", () => {
	it("is edited where Studio keeps it", () => {
		const edit = editFor("Color", float(2, 2, 2), lightColor)!;
		expect(edit).toMatchObject({ value: [510, 510, 510], keeps: "float" });
		expect(storedValue(edit, float(0, 0, 0), [1275, 0, 0])).toEqual([5, 0, 0]);
	});

	it("is shown and not changed where it is clamped or was not measured", () => {
		for (const [of, name] of [
			["SurfaceAppearance", "Color"],
			["Lighting", "Ambient"],
		]) {
			const engine = property(of, name);
			expect(engine, `${of}.${name}`).toBeDefined();
			expect(editFor(name, float(2, 0, 0), engine)).toBeUndefined();
			const edit = editFor(name, float(0.5, 0, 0), engine)!;
			expect(edit.keeps).toBe("unit");
			expect(() => storedValue(edit, float(0, 0, 0), [256, 0, 0])).toThrow("0 to 255");
		}
	});

	it("leaves what is below 0 alone, and takes nothing that is not a number", () => {
		expect(editFor("Color", float(-0.1, 0.5, 0.5), lightColor)).toBeUndefined();
		const edit = editFor("Color", float(0, 0, 0), lightColor)!;
		for (const bad of [
			[-1, 0, 0],
			[Number.NaN, 0, 0],
			[Number.POSITIVE_INFINITY, 0, 0],
			[1, 2],
			"x",
		])
			expect(() => storedValue(edit, float(0, 0, 0), bad)).toThrow();
	});
});

describe("a part's bytes", () => {
	const color = property("BasePart", "Color");
	const part: Prop = { type: "Color3uint8", value: [1, 2, 3] };

	it("take whole numbers alone", () => {
		const edit = editFor("Color3uint8", part, color)!;
		expect(edit.keeps).toBeUndefined();
		expect(storedValue(edit, part, [4, 5, 6])).toEqual([4, 5, 6]);
		for (const bad of [
			[1.5, 0, 0],
			[256, 0, 0],
		])
			expect(() => storedValue(edit, part, bad)).toThrow();
	});

	it("are given what they can keep of a colour set on a light with them", () => {
		const edit = editFor("Color3uint8", part, color)!;
		expect(ownValue([510, 127.6, 0], edit)).toEqual([255, 127, 0]);
		expect(ownValue([510, 127.6, 0], editFor("Color", float(1, 1, 1), lightColor)!)).toEqual([
			510, 127.6, 0,
		]);
	});
});
