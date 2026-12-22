/**
 * A CloudEffect's Overcast and IgnoreTerrainClouds (roswaalObjects.ts,
 * lighting.ts's overcastLight, clouds.ts's overcastCover and
 * cloudBaseOpacity): read from the place, the light litFor gives the view
 * (none changed at Overcast 0, the sun's direct share down and the sky's up
 * at 1), the clouds' Cover, Terrain's Clouds left out, and what Properties
 * says. The frames are tests/overcastcapture.test.ts's.
 */

import { describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { type EffectsView, objectNotDrawn } from "../src/core/rbx/roswaalDrawn.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_TAG,
	roswaalObject,
} from "../src/core/rbx/roswaalObjects.js";
import {
	CLOUD_BLOCK,
	cloudBaseShown,
	cloudBlock,
	cloudNoise,
	cloudShadeBlock,
	cloudSpread,
	cloudStack,
	cloudsShade,
	cloudsShown,
	OVERCAST_COVER,
	overcastCover,
} from "../src/extensions/placeEditor/app/viewport/clouds.js";
import {
	featuresAtLevel,
	litFor,
	type RenderFeatures,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type LightingParams,
	OVERCAST_SUN,
	overcastLight,
	readCloudEffect,
	readLighting,
} from "../src/extensions/placeEditor/core/lighting.js";

const utf8 = new TextEncoder();
const text = (s: string) => {
	const bytes = utf8.encode(s);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return { type: 0x02, value: out };
};
const double = (n: number) => {
	const out = new Uint8Array(8);
	new DataView(out.buffer).setFloat64(0, n, true);
	return { type: 0x06, value: out };
};
const bool = (b: boolean) => ({ type: 0x03, value: Uint8Array.of(b ? 1 : 0) });

type Attrs = Record<string, { type: number; value: Uint8Array }>;

/** A Roswaal object of `className` as Roswaal writes one, `attrs` beside its class. */
function own(className: string, attrs: Attrs = {}, ...children: RbxInstance[]): RbxInstance {
	const inst: RbxInstance = {
		className: "Folder",
		name: className,
		parent: null,
		children: [],
		service: false,
		props: new Map<string, Prop>([
			["Tags", { type: "String", value: encodeTags([ROSWAAL_TAG]) }],
			[
				"AttributesSerialize",
				{
					type: "String",
					value: encodeAttributes(
						Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(className), ...attrs }).map(
							([n, v]) => ({ name: n, ...v }),
						),
					),
				},
			],
		]),
	};
	for (const child of children) {
		child.parent = inst;
		inst.children.push(child);
	}
	return inst;
}

/** A blank place with Terrain's Clouds (`clouds` their props, null none) and `effects` in Lighting. */
function place(clouds: Record<string, Prop> | null, effects: RbxInstance[] = []) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	const terrain: RbxInstance = {
		className: "Terrain",
		name: "Terrain",
		parent: workspace,
		children: [],
		props: new Map(),
		service: false,
	};
	workspace.children.push(terrain);
	if (clouds)
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props: new Map(Object.entries(clouds)),
			service: false,
		});
	for (const effect of effects) {
		effect.parent = lighting;
		lighting.children.push(effect);
	}
	return { doc, workspace, lighting };
}

const level21 = featuresAtLevel(21);
const lit = (
	doc: ReturnType<typeof place>["doc"],
	roswaal = true,
	features: RenderFeatures = level21,
): LightingParams => litFor(readLighting(doc), features, roswaal, roswaal, false);
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** How far a colour is from grey: its largest channel less its smallest. */
const tint = (c: readonly number[]) => Math.max(...c) - Math.min(...c);
/** Open ground at the place's sun: the sun on it, the sky's fill and Ambient. */
const ground = (l: LightingParams) =>
	lum(l.sunColour) * Math.max(0, l.sun[1]) + lum(l.ambient) + lum(l.indoor ?? [0, 0, 0]);
const noise = cloudNoise(new Uint8Array(512 * 512 * 4), 0, 512);
const spread = cloudSpread(noise);

describe("Overcast and IgnoreTerrainClouds on a CloudEffect", () => {
	it("default to 0 and off, and are read as set", () => {
		const values = roswaalObject(own("CloudEffect"))!.values;
		expect(values.Overcast).toBe(0);
		expect(values.IgnoreTerrainClouds).toBe(false);
		const plain = readCloudEffect(place({}, [own("CloudEffect")]).lighting)!;
		expect(plain.overcast).toBeUndefined();
		expect(plain.ignoreTerrainClouds).toBeUndefined();
		const set = readCloudEffect(
			place({}, [own("CloudEffect", { Overcast: double(0.6), IgnoreTerrainClouds: bool(true) })])
				.lighting,
		)!;
		expect(set.overcast).toBe(0.6);
		expect(set.ignoreTerrainClouds).toBe(true);
	});
});

describe("Overcast", () => {
	it("at 0 gives the view the light it had: the same object, and the same as with none set", () => {
		const read = readLighting(place({}, [own("CloudEffect")]).doc);
		expect(overcastLight(read, 0)).toBe(read);
		const zero = lit(place({}, [own("CloudEffect", { Overcast: double(0) })]).doc);
		const unset = lit(place({}, [own("CloudEffect")]).doc);
		expect(zero).toEqual(unset);
		// And the light is a CloudEffect-less place's: the effect changes no light.
		const { clouds: _a, ...withEffect } = unset;
		const { clouds: _b, ...without } = lit(place({}).doc);
		expect(withEffect).toEqual(without);
	});

	it("at 1 takes most of the sun's direct light, gives some back from the sky, and greys the sky", () => {
		const clear = lit(place({}, [own("CloudEffect")]).doc);
		const dull = lit(place({}, [own("CloudEffect", { Overcast: double(1) })]).doc);
		expect(lum(dull.sunColour) / lum(clear.sunColour)).toBeCloseTo(1 - OVERCAST_SUN, 6);
		expect(lum(dull.ambient)).toBeGreaterThan(lum(clear.ambient));
		expect(dull.shadowSoftness!).toBeGreaterThan(clear.shadowSoftness!);
		expect(tint(dull.zenith)).toBeLessThan(tint(clear.zenith) * 0.3);
		expect(tint(dull.horizon)).toBeLessThan(tint(clear.horizon) * 0.3);
		// Open ground three to five tenths as bright: darker, not black.
		const share = ground(dull) / ground(clear);
		expect(share).toBeGreaterThan(0.3);
		expect(share).toBeLessThan(0.5);
		// Halfway, between.
		const half = lit(place({}, [own("CloudEffect", { Overcast: double(0.5) })]).doc);
		expect(lum(half.sunColour)).toBeLessThan(lum(clear.sunColour));
		expect(lum(half.sunColour)).toBeGreaterThan(lum(dull.sunColour));
	});

	it("raises the clouds' Cover and each CloudLayer's towards an even sheet, never lowers it", () => {
		expect(overcastCover(0.3, 0)).toBe(0.3);
		expect(overcastCover(0.3, 1)).toBeCloseTo(OVERCAST_COVER, 9);
		expect(overcastCover(0.3, 0.5)).toBeCloseTo((0.3 + OVERCAST_COVER) / 2, 9);
		expect(overcastCover(0.95, 1)).toBe(0.95);
		const { doc } = place({ Cover: { type: "Float32", value: 0.4 } }, [
			own(
				"CloudEffect",
				{ Overcast: double(1) },
				own("CloudLayer", { CloudType: text("Stratus"), Cover: double(0.3) }),
			),
		]);
		const clouds = lit(doc).clouds!;
		expect(clouds.cover).toBeCloseTo(OVERCAST_COVER, 9);
		expect(clouds.layers?.[0]?.cover).toBeCloseTo(OVERCAST_COVER, 9);
		// Clouds too clear to draw any are drawn under it.
		const clear = lit(
			place({ Cover: { type: "Float32", value: 0.2 } }, [
				own("CloudEffect", { Overcast: double(0.5) }),
			]).doc,
		).clouds;
		expect(cloudsShown(clear)).toBe(true);
	});

	it("is left out with Roswaal's objects off, or Rendering's Clouds off, as the effect is", () => {
		const { doc } = place({}, [own("CloudEffect", { Overcast: double(1) })]);
		const plain = place({}).doc;
		expect(lit(doc, false).sunColour).toEqual(lit(plain, false).sunColour);
		const noClouds = { ...level21, clouds: false } as RenderFeatures;
		expect(lit(doc, true, noClouds).sunColour).toEqual(lit(plain, true, noClouds).sunColour);
		// Without Terrain's Clouds it still dims the sun: it needs none of them (rc.23).
		expect(
			lit(place(null, [own("CloudEffect", { Overcast: double(1) })]).doc).sunColour[0],
		).toBeLessThan(lit(place(null).doc).sunColour[0]);
	});

	it("is drawn where the Clouds' own Cover is too low, as Properties says", () => {
		const view: EffectsView = {
			backend: "WebGPU",
			level: 21,
			auto: false,
			skyReflections: true,
			postEffects: true,
			clouds: true,
			fromLevel: {
				SSREffect: 19,
				SketchbookEffect: 19,
				CloudEffect: 1,
				LensEffect: 1,
				WeatherEffect: 1,
				WaterEffect: 1,
			},
		};
		const on = { roswaalObjects: true, sketchbookEffect: true };
		const why = (attrs: Attrs) =>
			objectNotDrawn("CloudEffect", roswaalObject(own("CloudEffect", attrs))!.values, on, view, {
				within: "Lighting",
				clouds: "clear",
			});
		// Clouds too clear ask nothing of it now (rc.23), Overcast or not.
		expect(why({})).toBeNull();
		expect(why({ Overcast: double(0.4) })).toBeNull();
		expect(why({ IgnoreTerrainClouds: bool(true) })).toBeNull();
	});
});

describe("IgnoreTerrainClouds", () => {
	const layer = () => own("CloudLayer", { CloudType: text("Cumulus"), Cover: double(0.7) });

	it("leaves Terrain's Clouds' sheet out, and its shadows, and draws the CloudLayers alone", () => {
		const { doc } = place({}, [
			own("CloudEffect", { IgnoreTerrainClouds: bool(true), Shadows: double(1) }, layer()),
		]);
		const clouds = lit(doc).clouds!;
		expect(cloudBaseShown(clouds)).toBe(false);
		expect(cloudsShown(clouds)).toBe(true);
		expect(cloudStack(clouds, 0, 3)).toEqual([{ base: false, layer: 0 }]);
		// The sheet laid over nothing, and casting nothing.
		const block = cloudBlock(clouds, readLighting(doc), spread, 0);
		expect(block.length).toBe(CLOUD_BLOCK);
		expect(block[22]).toBe(1);
		expect(cloudsShade(clouds)).toBe(true);
		expect(cloudShadeBlock(clouds, spread, 0)[6]).toBe(0);
		// Off, the sheet is back.
		const kept = lit(place({}, [own("CloudEffect", { Shadows: double(1) }, layer())]).doc).clouds!;
		expect(cloudBaseShown(kept)).toBe(true);
		expect(cloudStack(kept, 0, 3)).toContainEqual({ base: true });
		expect(cloudBlock(kept, readLighting(doc), spread, 0)[22]).toBe(0);
	});

	it("draws nothing without a CloudLayer, and CloudLayers whatever the Clouds' Cover", () => {
		const alone = lit(place({}, [own("CloudEffect", { IgnoreTerrainClouds: bool(true) })]).doc);
		expect(cloudsShown(alone.clouds)).toBe(false);
		const clear = lit(
			place({ Cover: { type: "Float32", value: 0.1 } }, [
				own("CloudEffect", { IgnoreTerrainClouds: bool(true) }, layer()),
			]).doc,
		);
		expect(cloudsShown(clear.clouds)).toBe(true);
		// Roswaal's objects off: the effect is left out, the Clouds drawn as they are.
		const off = lit(
			place({}, [own("CloudEffect", { IgnoreTerrainClouds: bool(true) }, layer())]).doc,
			false,
		).clouds!;
		expect(cloudBaseShown(off)).toBe(true);
	});
});
