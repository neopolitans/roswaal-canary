/**
 * Lighting's Ambient, OutdoorAmbient, GlobalShadows and ColorShift as
 * lighting.ts reads them, fitted to Studio's captures of a grey ball under
 * open sky and of a closed room (21 Dec 2026).
 */

import { describe, expect, it } from "vitest";

import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import {
	indoorAt,
	lightingBlock,
	packBack,
	readLighting,
	shiftTint,
} from "../src/extensions/placeEditor/core/lighting.js";

/** A place with a Lighting of these properties, at noon with a Brightness of 2. */
function lit(props: Record<string, unknown>) {
	const all = { TimeOfDay: "12:00:00", GeographicLatitude: 0, Brightness: 2, ...props };
	const lighting: RbxInstance = {
		className: "Lighting",
		name: "Lighting",
		parent: null,
		children: [],
		service: true,
		props: new Map(
			Object.entries(all).map(([k, value]) => [k, { type: "x", value } as unknown as Prop]),
		),
	} as unknown as RbxInstance;
	return readLighting({ roots: [lighting] } as unknown as RbxDocument);
}

const grey = (n: number) => [n / 255, n / 255, n / 255];
const lin = (n: number) => ((n / 255 + 0.055) / 1.055) ** 2.4;
/** The light on a face the whole sky reaches, and on one it does not. */
const outdoors = (l: ReturnType<typeof lit>) => [0, 1, 2].map((k) => l.ambient[k] + indoorAt(l, k));
const indoors = (l: ReturnType<typeof lit>) => [0, 1, 2].map((k) => indoorAt(l, k));

describe("Ambient and OutdoorAmbient", () => {
	it("light what the sky reaches by the brighter of the two in each channel", () => {
		const l = lit({
			Ambient: [0, 70 / 255, 128 / 255],
			OutdoorAmbient: [128 / 255, 128 / 255, 0],
			EnvironmentDiffuseScale: 0,
		});
		for (const v of outdoors(l)) expect(v).toBeCloseTo(2.63 * lin(128), 6);
		// Indoors, Ambient alone.
		expect(indoors(l)[0]).toBe(0);
		expect(indoors(l)[2]).toBeCloseTo(1.63 * lin(128), 6);
	});

	it("leave a new place as it was fitted, its Ambient and OutdoorAmbient both 70", () => {
		const l = lit({ Ambient: grey(70), OutdoorAmbient: grey(70), EnvironmentDiffuseScale: 1 });
		const none = lit({ Ambient: grey(0), OutdoorAmbient: grey(0), EnvironmentDiffuseScale: 1 });
		for (let k = 0; k < 3; k++)
			expect(outdoors(l)[k] - outdoors(none)[k]).toBeCloseTo(1.63 * lin(70), 6);
		expect(l.sunBack).toBeUndefined();
	});

	it("make no indoors with GlobalShadows off, OutdoorAmbient still in the light", () => {
		const props = { Ambient: grey(0), OutdoorAmbient: grey(128), EnvironmentDiffuseScale: 0.5 };
		const on = lit(props);
		const off = lit({ ...props, GlobalShadows: false });
		expect(off.ambient).toEqual([0, 0, 0]);
		expect(off.sunShadows).toBe(false);
		// Everywhere, what is under the sky with shadows on.
		for (let k = 0; k < 3; k++) expect(indoors(off)[k]).toBeGreaterThan(indoors(on)[k] + 0.2);
	});
});

describe("ColorShift", () => {
	it("gives the light its hue and keeps its strength: none for a grey, all of it for a bright one", () => {
		for (const v of [0, 0.2, 1]) for (const t of shiftTint([v, v, v])) expect(t).toBeCloseTo(1, 9);
		expect(shiftTint([1, 1, 0])).toEqual([1.5, 1.5, 0]);
		const red = shiftTint([1, 0, 0]);
		expect(red[0]).toBeCloseTo(1 + 4 / 3, 6);
		expect(red[1]).toBeCloseTo(1 / 3, 6);
		for (const s of [
			[1, 0, 0],
			[0.2, 0.05, 0],
			[0, 0.05, 0.2],
		]) {
			const t = shiftTint(s);
			expect((t[0] + t[1] + t[2]) / 3).toBeCloseTo(1, 6);
		}
	});

	it("tints the sun by its Top, and what faces from it, with GlobalShadows off, by its Bottom", () => {
		const plain = lit({ GlobalShadows: false });
		const l = lit({
			GlobalShadows: false,
			ColorShift_Top: [1, 0, 0],
			ColorShift_Bottom: [0, 0, 1],
		});
		expect(l.sunColour[0] / plain.sunColour[0]).toBeCloseTo(7 / 3, 6);
		expect(l.sunColour[2] / plain.sunColour[2]).toBeCloseTo(1 / 3, 6);
		expect(l.sunBack![2] / plain.sunBack![2]).toBeCloseTo(7 / 3, 6);
		expect(plain.sunBack![1] / plain.sunColour[1]).toBeCloseTo(0.26, 6);
	});
});

describe("the light from behind, packed in one number", () => {
	it("is none for none, and each channel within two hundredths of itself", () => {
		expect(packBack(undefined)).toBe(0);
		const back = [0.46, 1.07, 0.15];
		const block = lightingBlock({ ...lit({}), sunBack: back }, [0, 0, 0], [0, 0, 0], 1);
		const n = block[31];
		expect(Number.isInteger(n) && n < 2 ** 24).toBe(true);
		const read = [n & 255, (n >> 8) & 255, n >> 16].map((b) => (b / 255) ** 2 * 8);
		read.forEach((v, k) => {
			expect(Math.abs(v - back[k])).toBeLessThan(0.02);
		});
		expect(lightingBlock(lit({}), [0, 0, 0], [0, 0, 0], 1)[31]).toBe(0);
	});
});
