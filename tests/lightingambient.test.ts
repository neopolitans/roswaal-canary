/**
 * Lighting's Ambient, OutdoorAmbient, GlobalShadows and ColorShift as
 * lighting.ts reads them, and the old places Studio opens in the Retro look,
 * fitted to Studio's captures of a grey ball and charts of colours in a copy
 * of a normal place (21 Dec 2026).
 */

import { describe, expect, it } from "vitest";

import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import {
	indoorAt,
	lightingBlock,
	overcastLight,
	packBack,
	readLighting,
	shiftTint,
} from "../src/extensions/placeEditor/core/lighting.js";

/** A Sky with these images, its top one named by itself: Studio's own for a new place, unless given. */
function skyOf(up = "6412503613"): RbxInstance {
	const ids = { Bk: "6444884337", Dn: "6444884785", Ft: "6444884337", Lf: "6444884337" };
	const all = Object.entries({ ...ids, Rt: "6444884337", Up: up });
	return {
		className: "Sky",
		name: "Sky",
		parent: null,
		children: [],
		props: new Map(
			all.map(([k, id]) => [
				`Skybox${k}`,
				{ type: "string", value: `rbxassetid://${id}` } as unknown as Prop,
			]),
		),
	} as unknown as RbxInstance;
}

/** A place with a Lighting of these properties, at noon with a Brightness of 2. */
function lit(props: Record<string, unknown>, children: RbxInstance[] = []) {
	const all = {
		TimeOfDay: "12:00:00",
		GeographicLatitude: 0,
		Brightness: 2,
		LightingStyle: 1,
		...props,
	};
	const lighting: RbxInstance = {
		className: "Lighting",
		name: "Lighting",
		parent: null,
		children,
		service: true,
		props: new Map(
			Object.entries(all)
				.filter(([, value]) => value !== undefined)
				.map(([k, value]) => [k, { type: "x", value } as unknown as Prop]),
		),
	} as unknown as RbxInstance;
	return readLighting({ roots: [lighting] } as unknown as RbxDocument);
}

const grey = (n: number) => [n / 255, n / 255, n / 255];
const lin = (n: number) => ((n / 255 + 0.055) / 1.055) ** 2.4;
/** The light on a face the whole sky reaches, and on one it does not. */
const outdoors = (l: ReturnType<typeof lit>) => [0, 1, 2].map((k) => l.ambient[k] + indoorAt(l, k));
const indoors = (l: ReturnType<typeof lit>) => [0, 1, 2].map((k) => indoorAt(l, k));

describe("the sky's fill by the way a face turns", () => {
	const strength = (l: ReturnType<typeof lit>) => lightingBlock(l, [0, 0, 0], 1)[11];

	it("differs under a new place's Sky, as EnvironmentDiffuseScale says", () => {
		expect(strength(lit({ EnvironmentDiffuseScale: 1 }, [skyOf()]))).toBeCloseTo(1, 6);
		expect(strength(lit({ EnvironmentDiffuseScale: 0.5 }, [skyOf()]))).toBeCloseTo(0.5, 6);
		expect(strength(lit({ EnvironmentDiffuseScale: 0 }, [skyOf()]))).toBe(0);
	});

	it("is even with no Sky, under a Sky of other images, and with GlobalShadows off", () => {
		expect(strength(lit({ EnvironmentDiffuseScale: 1 }))).toBe(0);
		expect(strength(lit({ EnvironmentDiffuseScale: 1 }, [skyOf("123")]))).toBe(0);
		const open = lit({ EnvironmentDiffuseScale: 1, GlobalShadows: false }, [skyOf()]);
		expect(strength(open)).toBe(0);
	});

	it("evens out under a CloudEffect's Overcast, as the sky greys", () => {
		const l = lit({ EnvironmentDiffuseScale: 1 }, [skyOf()]);
		expect(strength(overcastLight(l, 1))).toBeLessThan(strength(l));
		expect(strength(overcastLight(l, 0))).toBe(strength(l));
	});
});

describe("Ambient and OutdoorAmbient", () => {
	it("light what the sky reaches by the brighter of the two in each channel", () => {
		const l = lit({
			Ambient: [0, 70 / 255, 128 / 255],
			OutdoorAmbient: [128 / 255, 128 / 255, 0],
			EnvironmentDiffuseScale: 0,
		});
		for (const v of outdoors(l)) expect(v).toBeCloseTo(1.63 * lin(128), 6);
		// Indoors, Ambient alone.
		expect(indoors(l)[0]).toBe(0);
		expect(indoors(l)[2]).toBeCloseTo(1.63 * lin(128), 6);
	});

	it("are as strong whatever the sky's own fill, which is added", () => {
		for (const scale of [0, 0.5, 1]) {
			const l = lit({
				Ambient: grey(70),
				OutdoorAmbient: grey(128),
				EnvironmentDiffuseScale: scale,
			});
			const none = lit({
				Ambient: grey(0),
				OutdoorAmbient: grey(0),
				EnvironmentDiffuseScale: scale,
			});
			for (let k = 0; k < 3; k++)
				expect(outdoors(l)[k] - outdoors(none)[k]).toBeCloseTo(1.63 * lin(128), 6);
		}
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
		const yellow = shiftTint([1, 1, 0]);
		expect(yellow[0]).toBeCloseTo(1.5, 6);
		expect(yellow[2]).toBeCloseTo(0, 6);
		const red = shiftTint([1, 0, 0]);
		// Studio's ball: 2.15 and 0.45.
		expect(Math.abs(red[0] - 2.15)).toBeLessThan(0.11);
		expect(Math.abs(red[1] - 0.45)).toBeLessThan(0.05);
		for (const s of [
			[1, 0, 0],
			[0.2, 0.05, 0],
			[0, 0.05, 0.2],
		]) {
			const t = shiftTint(s);
			expect((t[0] + t[1] + t[2]) / 3).toBeCloseTo(1, 6);
		}
	});

	it("tints the sun by its Top, and in the Retro look what faces from it by its Bottom", () => {
		const shifts = { ColorShift_Top: [1, 0, 0], ColorShift_Bottom: [0, 0, 1] };
		const plain = lit({ GlobalShadows: false });
		const l = lit({ GlobalShadows: false, ...shifts });
		const [r, , b] = shiftTint([1, 0, 0]);
		expect(l.sunColour[0] / plain.sunColour[0]).toBeCloseTo(r, 6);
		expect(l.sunColour[2] / plain.sunColour[2]).toBeCloseTo(b, 6);
		// The Default look has no light from behind; Retro has, where nothing is in shadow.
		expect(l.sunBack).toBeUndefined();
		const old = { LightingStyle: undefined, Technology: 2 };
		expect(lit({ ...old }).sunBack).toBeUndefined();
		const retro = lit({ ...old, GlobalShadows: false });
		const tinted = lit({ ...old, GlobalShadows: false, ...shifts });
		expect(retro.sunBack![1] / retro.sunColour[1]).toBeCloseTo(0.32, 6);
		expect(tinted.sunBack![2] / retro.sunBack![2]).toBeCloseTo(r, 6);
	});
});

describe("a place saved before LightingStyle", () => {
	it("is drawn in the Retro look where Studio opens it so: Compatibility, or no Technology", () => {
		const as = (Technology: number | undefined, LightingStyle?: number) =>
			lit({ Technology, LightingStyle, Brightness: 3 });
		for (const technology of [2, undefined]) {
			expect(as(technology).post.tonemapper).toBe("Retro");
			expect(as(technology).sunColour[0] / as(3).sunColour[0]).toBeCloseTo(1.045, 6);
		}
		for (const technology of [0, 1, 3, 4])
			expect(as(technology).post.tonemapper ?? "Default").toBe("Default");
		// Saved since: as it says.
		expect(as(2, 1).post.tonemapper ?? "Default").toBe("Default");
	});
});

describe("the sky's light", () => {
	it("shows on a surface by EnvironmentSpecularScale, whatever its colour", () => {
		expect(lit({ EnvironmentSpecularScale: 0 }).sheen).toEqual([0, 0, 0]);
		const sheen = lit({ EnvironmentSpecularScale: 1 }).sheen!;
		// Blue as the sky is: Studio's board shows 0.0078, 0.0194 and 0.0275.
		[0.0078, 0.0194, 0.0275].forEach((v, k) => {
			expect(Math.abs(sheen[k] - v)).toBeLessThan(0.003);
		});
	});
});

describe("the light from behind, packed in one number", () => {
	it("is none for none, and each channel within two hundredths of itself", () => {
		expect(packBack(undefined)).toBe(0);
		const back = [0.46, 1.07, 0.15];
		const block = lightingBlock({ ...lit({}), sunBack: back }, [0, 0, 0], 1);
		const n = block[31];
		expect(Number.isInteger(n) && n < 2 ** 24).toBe(true);
		const read = [n & 255, (n >> 8) & 255, n >> 16].map((b) => (b / 255) ** 2 * 8);
		read.forEach((v, k) => {
			expect(Math.abs(v - back[k])).toBeLessThan(0.02);
		});
		expect(lightingBlock(lit({}), [0, 0, 0], 1)[31]).toBe(0);
	});
});
