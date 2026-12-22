/**
 * CloudLayers (Roswaal's own, roswaalObjects.ts): the class as Properties
 * and the docs list it, how a CloudEffect's are read and drawn (clouds.ts's
 * cloudsAsDrawn, cloudSheetBlock, cloudStack), the cap on how many a view
 * draws, and why one is not drawn.
 */

import { describe, expect, it } from "vitest";
import { DOCS_CLOUD_TYPES } from "../src/core/docs/pages/roswaalObjects.js";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { describeInstance } from "../src/core/rbx/browse.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import {
	CLOUDS_CLEAR_COVER,
	drawnCloudLayers,
	drawnInstead,
	type EffectsView,
	notDrawnText,
	objectNotDrawn,
	usedMaterials,
} from "../src/core/rbx/roswaalDrawn.js";
import { roswaalSection, settingGroups, standInsFor } from "../src/core/rbx/roswaalEdit.js";
import {
	CLOUD_TYPES,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalValue,
	roswaalObject,
} from "../src/core/rbx/roswaalObjects.js";
import {
	CLOUD_HEIGHT,
	CLOUD_LAYER_LOWEST,
	CLOUD_LAYERS_MOST,
	CLOUD_LAYERS_SMALL,
	CLOUD_LOOKS,
	CLOUD_SHADE_BLOCK,
	CLOUD_SHEET_BLOCK,
	CLOUD_SHEET_WGSL,
	CLOUD_WIND,
	cloudBaseOpacity,
	cloudLayerAxis,
	cloudLayerCap,
	cloudLayerFade,
	cloudLayerHeight,
	cloudLayerShare,
	cloudLookSpread,
	cloudNoise,
	cloudShadeBlock,
	cloudShadeCaster,
	cloudSheetBlock,
	cloudSheetGlsl,
	cloudStack,
	cloudsDrift,
	cloudsShown,
	cloudySky,
	coverShare,
} from "../src/extensions/placeEditor/app/viewport/clouds.js";
import {
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { cloudSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";
import { cloudShader } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type CloudLayerDrawn,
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
const colour = (r: number, g: number, b: number) => {
	const out = new Uint8Array(12);
	const view = new DataView(out.buffer);
	[r, g, b].forEach((c, k) => {
		view.setFloat32(k * 4, c / 255, true);
	});
	return { type: 0x0f, value: out };
};

type Attrs = Record<string, { type: number; value: Uint8Array }>;

/** A Roswaal object of `className` as Roswaal writes one, `attrs` beside its class. */
function own(className: string, attrs: Attrs = {}, name = className): RbxInstance {
	return {
		className: "Folder",
		name,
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
}

/** `child` put into `parent`. */
function into(parent: RbxInstance, ...children: RbxInstance[]): RbxInstance {
	for (const child of children) {
		child.parent = parent;
		parent.children.push(child);
	}
	return parent;
}

/** A blank place with Terrain's Clouds (null none), GlobalWind, and `effects` in Lighting. */
function place(clouds: Record<string, Prop> | null, wind: number[] | null, effects: RbxInstance[]) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	if (wind) workspace.props.set("GlobalWind", { type: "Vector3", value: wind });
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
	into(lighting, ...effects);
	return { doc, workspace, lighting };
}

const level21 = featuresAtLevel(21);
const drawn = (doc: ReturnType<typeof place>["doc"], preview: boolean, roswaal = true) =>
	litFor(readLighting(doc), level21, roswaal, roswaal, preview).clouds;

const VIEW: EffectsView = {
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
	cloudLayers: 3,
};
const ON = { roswaalObjects: true, sketchbookEffect: true };
const noise = cloudNoise(new Uint8Array(512 * 512 * 4), 0, 512);

describe("a CloudLayer", () => {
	it("is offered under a CloudEffect, applies directly inside one, and lists every setting once", () => {
		const known = ROSWAAL_CLASSES.CloudLayer;
		expect(known.offeredUnder).toEqual(["CloudEffect"]);
		expect(known.appliesUnder).toBe("CloudEffect");
		expect(known.appliesWithin).toBe("Lighting");
		expect(known.layer).toBe(true);
		expect(known.icon).toBe("cloud");
		expect(known.settings.map((s) => s.name)).toEqual([
			"Enabled",
			"CloudType",
			"Cover",
			"Density",
			"Transparency",
			"OverrideHeight",
			"Height",
			"OverrideColor",
			"Color",
			"OverrideShadeColor",
			"ShadeColor",
			"Wind",
			"Drift",
			"Speed",
			"Direction",
		]);
		const type = known.settings.find((s) => s.name === "CloudType");
		expect(type?.kind === "enum" && type.items).toEqual([...CLOUD_TYPES]);
		const groups = settingGroups(known);
		expect(groups.map((g) => g.category)).toEqual(["Layer", "Height", "Colour", "Motion"]);
		expect(groups.flatMap((g) => g.settings.map((s) => s.name)).sort()).toEqual(
			known.settings.map((s) => s.name).sort(),
		);
		// Its settings never stand in for the CloudEffect's.
		expect([...standInsFor(ROSWAAL_CLASSES.CloudEffect, ["CloudLayer"])]).toEqual([]);
	});

	it("has a look for every type, lowest to highest as the sky has them about the Clouds' sheet", () => {
		expect(Object.keys(CLOUD_LOOKS).sort()).toEqual([...CLOUD_TYPES].sort());
		// The docs page's table, as the looks have them.
		expect(DOCS_CLOUD_TYPES.map(([type, , height]) => [type, height])).toEqual(
			CLOUD_TYPES.map((type) => [type, CLOUD_LOOKS[type].height]),
		);
		const h = (t: keyof typeof CLOUD_LOOKS) => CLOUD_LOOKS[t].height;
		expect(h("Stratus")).toBeLessThan(h("Stratocumulus"));
		expect(h("Stratocumulus")).toBeLessThan(h("Cumulus"));
		expect(h("Cumulus")).toBeLessThan(CLOUD_HEIGHT);
		expect(h("Altocumulus")).toBeGreaterThan(CLOUD_HEIGHT);
		expect(h("Cirrus")).toBeGreaterThan(h("Altocumulus"));
		expect(h("Cirrostratus")).toBeGreaterThanOrEqual(h("Cirrus"));
		// The Clouds' own fade is where their shell meets the horizon.
		expect(cloudLayerFade(CLOUD_HEIGHT)).toBeGreaterThan(120000);
		expect(cloudLayerFade(CLOUD_HEIGHT)).toBeLessThan(130000);
	});

	it("is read from its CloudEffect: each enabled one with Cover enough, in the file's order", () => {
		const effect = into(
			own("CloudEffect"),
			own("CloudLayer", { CloudType: text("Stratus"), Cover: double(0.8) }, "Low"),
			own("CloudLayer", { Enabled: bool(false) }, "Off"),
			own("CloudLayer", { Cover: double(CLOUDS_CLEAR_COVER) }, "Clear"),
			own(
				"CloudLayer",
				{
					CloudType: text("Cirrus"),
					OverrideHeight: bool(true),
					Height: double(40000),
					OverrideColor: bool(true),
					Color: colour(255, 128, 0),
					Drift: text("Custom"),
					Speed: double(8),
					Direction: double(90),
				},
				"High",
			),
		);
		const { lighting, doc } = place({}, [5, 0, 0], [effect]);
		const read = readCloudEffect(lighting);
		expect(read?.layers?.map((l) => l.type)).toEqual(["Stratus", "Cirrus"]);
		const [low, high] = read!.layers!;
		expect(low.height).toBeNull();
		expect(low.colour).toBeNull();
		expect(high.height).toBe(40000);
		expect(high.colour?.[0]).toBeCloseTo(1, 6);
		expect(high.colour?.[2]).toBe(0);
		expect(high.drift[0]).toBeCloseTo(0, 9);
		expect(high.drift[1]).toBeCloseTo(8, 9);
		// None of them is passed over for another, nor taken for a material.
		const effectObj = roswaalObject(effect)!;
		expect(drawnCloudLayers(effectObj).map((l) => l.inst.name)).toEqual(["Low", "High"]);
		expect(usedMaterials(effectObj).size).toBe(0);
		for (const child of effect.children) expect(drawnInstead(child)).toBeUndefined();
		// Where each is among those drawn, for Properties.
		const at = (k: number) =>
			roswaalSection(describeInstance(effect.children[k], 1, () => undefined, doc));
		expect(at(0)?.cloudLayer).toBe(1);
		expect(at(1)?.cloudLayer).toBeUndefined();
		expect(at(3)?.cloudLayer).toBe(2);
		expect(at(3)?.clouds).toBe("drawn");
		// A CloudEffect with none says nothing of layers: rc.9's.
		expect(readCloudEffect(place({}, null, [own("CloudEffect")]).lighting)).not.toHaveProperty(
			"layers",
		);
	});

	it("moves with its CloudEffect's Height where it keeps its type's own, with IgnoreTerrainClouds too", () => {
		const effect = into(
			own("CloudEffect", { Height: double(-3000), IgnoreTerrainClouds: bool(true) }),
			own("CloudLayer", { CloudType: text("Cumulus"), Cover: double(0.8) }, "Kept"),
			own(
				"CloudLayer",
				{
					CloudType: text("Cirrus"),
					Cover: double(0.8),
					OverrideHeight: bool(true),
					Height: double(40000),
				},
				"Own",
			),
		);
		const [kept, ownHeight] = readCloudEffect(place({}, [5, 0, 0], [effect]).lighting)!.layers!;
		expect(cloudLayerHeight(kept)).toBe(cloudLayerHeight({ type: "Cumulus", height: null }) - 3000);
		// Its own Height stands.
		expect(cloudLayerHeight(ownHeight)).toBe(40000);
		// Never under the ground, however far down.
		expect(cloudLayerHeight({ type: "Stratus", height: null, raise: -15000 })).toBe(
			CLOUD_LAYER_LOWEST,
		);
	});

	it("drifts by its own Wind and Drift, and is left out with Roswaal's objects off", () => {
		const effect = into(
			own("CloudEffect", { Wind: text("Off") }),
			own("CloudLayer", {}, "Preview"),
			own("CloudLayer", { Wind: text("Always") }, "Always"),
			own("CloudLayer", { Wind: text("Off"), Drift: text("Custom"), Speed: double(3) }, "Own"),
		);
		const { doc } = place({}, [6, 0, 8], [effect]);
		const off = drawn(doc, false)!;
		expect(off.wind).toEqual([0, 0]);
		expect(off.layers?.map((l) => l.motion)).toEqual([
			[0, 0],
			[6, 8],
			[3, 0],
		]);
		expect(cloudsDrift(off)).toBe(true);
		const on = drawn(doc, true)!;
		expect(on.layers?.[0].motion).toEqual([6, 8]);
		expect(drawn(doc, true, false)?.layers).toBeUndefined();
		// One still layer alone: nothing moves.
		const still = place({}, null, [into(own("CloudEffect"), own("CloudLayer"))]);
		expect(cloudsDrift(drawn(still.doc, true))).toBe(false);
	});

	it("draws without Clouds under Terrain, with them off, and with them clear, and no sheet of Terrain's own then", () => {
		const effect = () =>
			into(
				own("CloudEffect", { Overcast: double(1) }),
				own("CloudLayer", { CloudType: text("Cumulus") }, "Puffs"),
			);
		// No Clouds under Terrain; Clouds turned off; Clouds with no cover.
		const cases = [
			place(null, null, [effect()]),
			place({ Enabled: { type: "Bool", value: false } }, null, [effect()]),
			place({ Cover: { type: "Float32", value: 0 } }, null, [effect()]),
		];
		for (const { doc } of cases) {
			const clouds = drawn(doc, false);
			expect(clouds?.layers?.map((l) => l.type)).toEqual(["Cumulus"]);
			expect(cloudsShown(clouds)).toBe(true);
		}
		// Without Clouds, or with them off, Overcast raises no sheet of their own.
		for (const { doc } of cases.slice(0, 2)) expect(cloudBaseOpacity(drawn(doc, false)!)).toBe(0);
		// With no CloudEffect and no Clouds, nothing at all, as before.
		expect(drawn(place(null, null, []).doc, false)).toBeUndefined();
	});
});

describe("a CloudLayer drawn", () => {
	const layer = (over: Partial<CloudLayerDrawn> = {}): CloudLayerDrawn => ({
		type: "Cumulus",
		height: null,
		cover: 0.6,
		density: 0.7,
		colour: null,
		shade: null,
		wind: "Preview",
		drift: [0, 0],
		motion: [0, 0],
		...over,
	});
	const lighting = { sun: [0.3, 0.8, 0.5] };

	it("fills the share of the sky its Cover asks, from its type's own spread", () => {
		for (const type of CLOUD_TYPES) {
			const look = CLOUD_LOOKS[type];
			const spread = cloudLookSpread(noise, look);
			const block = cloudSheetBlock(layer({ type, cover: 0.7 }), {}, lighting, spread, 0);
			expect(block.length).toBe(CLOUD_SHEET_BLOCK);
			const above = spread.filter((v) => v > block[0]).length / spread.length;
			expect(Math.abs(above - cloudLayerShare({ type, cover: 0.7 })), type).toBeLessThan(0.02);
			// Its type's height and colours, unless overridden.
			expect(block[32]).toBe(look.height);
			expect(block[34]).toBeCloseTo(look.veil, 6);
		}
		// A sheet fills more than heaps at the same Cover; none where the Clouds would draw none.
		expect(cloudLayerShare({ type: "Cumulus", cover: 0.6 })).toBe(coverShare(0.6));
		expect(cloudLayerShare({ type: "Stratus", cover: 0.6 })).toBeGreaterThan(coverShare(0.6));
		expect(cloudLayerShare({ type: "Stratus", cover: 0.25 })).toBe(0);
		const spread = cloudLookSpread(noise, CLOUD_LOOKS.Cumulus);
		const own = cloudSheetBlock(
			layer({ height: 30000, colour: [1, 0.5, 0], shade: [0.1, 0.2, 0.3] }),
			{},
			lighting,
			spread,
			0,
		);
		expect(own[32]).toBe(30000);
		expect([...own.slice(4, 7)]).toEqual([...Float32Array.of(1, 0.5, 0)]);
		expect([...own.slice(8, 11)]).toEqual([...Float32Array.of(0.1, 0.2, 0.3)]);
	});

	it("lies along its drift, else GlobalWind's, else +X, and drifts within a tile", () => {
		expect(cloudLayerAxis({ drift: [0, 4] }, [3, 0])).toEqual([0, 1]);
		expect(cloudLayerAxis({ drift: [0, 0] }, [3, 0])).toEqual([1, 0]);
		expect(cloudLayerAxis({ drift: [0, 0] }, undefined)).toEqual([1, 0]);
		const spread = cloudLookSpread(noise, CLOUD_LOOKS.Cirrus);
		const moving = layer({ type: "Cirrus", drift: [0, 5], motion: [0, 5] });
		const block = cloudSheetBlock(moving, {}, lighting, spread, 1e5);
		for (const k of [20, 21, 22, 23]) {
			expect(block[k]).toBeGreaterThanOrEqual(0);
			expect(block[k]).toBeLessThan(1);
		}
		// Stretched along +Z: the shapes' read changes slowly along it.
		expect(Math.abs(block[13])).toBeLessThan(Math.abs(block[14]));
		expect(CLOUD_WIND).toBeGreaterThan(0);
	});

	it("is drawn farthest from the eye first, the first so many alone", () => {
		const clouds = {
			cover: 0.7,
			density: 0.7,
			colour: [1, 1, 1],
			wind: [0, 0] as [number, number],
			layers: [
				layer({ type: "Stratus" }),
				layer({ type: "Cirrus" }),
				layer({ type: "Altocumulus" }),
				layer({ type: "Cumulus" }),
			],
		};
		const names = (cap: number, eye = 0) =>
			cloudStack(clouds, eye, cap).map((e) => (e.base ? "Clouds" : clouds.layers[e.layer].type));
		expect(names(5)).toEqual(["Cirrus", "Altocumulus", "Clouds", "Cumulus", "Stratus"]);
		expect(names(2)).toEqual(["Cirrus", "Clouds", "Stratus"]);
		expect(names(0)).toEqual(["Clouds"]);
		// Above the stratus, it is nearer than the clouds over the eye.
		expect(names(5, 10000)[4]).toBe("Stratus");
		expect(cloudLayerCap(false)).toBe(CLOUD_LAYERS_MOST);
		expect(cloudLayerCap(true)).toBe(CLOUD_LAYERS_SMALL);
		expect(CLOUD_LAYERS_SMALL).toBe(3);
		expect(CLOUD_LAYERS_MOST).toBe(5);
	});

	it("casts shadows beside the Clouds' where it is the densest low one that is no veil", () => {
		const base = {
			cover: 0.7,
			density: 0.7,
			colour: [1, 1, 1],
			wind: [0, 0] as [number, number],
			effect: {
				wind: "Preview" as const,
				drift: [0, 0] as [number, number],
				evolve: 0,
				height: 0,
				shadows: 1,
			},
		};
		const layers = [
			layer({ type: "Cirrus", cover: 0.9 }),
			layer({ type: "Cumulus", cover: 0.5 }),
			layer({ type: "Stratocumulus", cover: 0.7 }),
			layer({ type: "Altocumulus", cover: 0.9 }),
		];
		expect(cloudShadeCaster({ ...base, layers }, 5)).toBe(2);
		expect(cloudShadeCaster({ ...base, layers }, 2)).toBe(1);
		expect(cloudShadeCaster({ ...base, layers: [layers[0], layers[3]] }, 5)).toBe(-1);
		// Above the Clouds' sheet: none.
		expect(cloudShadeCaster({ ...base, layers: [layer({ height: 25000 })] }, 5)).toBe(-1);
		const spread = cloudLookSpread(noise, CLOUD_LOOKS.Stratocumulus);
		const sheet = cloudSheetBlock(layers[2], {}, lighting, spread, 0);
		const clouds = cloudLookSpread(noise, CLOUD_LOOKS.Cumulus);
		const without = cloudShadeBlock({ ...base, layers }, clouds, 0);
		const withOne = cloudShadeBlock({ ...base, layers }, clouds, 0, { layer: layers[2], sheet });
		expect(without.length).toBe(CLOUD_SHADE_BLOCK);
		expect([...without.slice(0, 8)]).toEqual([...withOne.slice(0, 8)]);
		// None cast without one: its darkness 0.
		expect(without[22]).toBe(0);
		expect(withOne[22]).toBeGreaterThan(0.5);
		expect(withOne[14]).toBe(CLOUD_LOOKS.Stratocumulus.height);
	});

	it("tints the sky's tone, which is as rc.9's without one", () => {
		const lit = { sunColour: [1, 1, 1], zenith: [0.2, 0.4, 0.8], horizon: [0.6, 0.7, 0.9] };
		const base = { cover: 0.7, density: 0.7, colour: [1, 1, 1], wind: [0, 0] as [number, number] };
		const sky = [0.2, 0.4, 0.8];
		const plain = cloudySky(sky, base, lit);
		const withOne = cloudySky(
			sky,
			{ ...base, layers: [layer({ type: "Stratus", cover: 0.9 })] },
			lit,
		);
		expect(withOne[2]).not.toBe(plain[2]);
		expect(cloudySky(sky, { ...base, layers: [] }, lit)).toEqual(plain);
	});

	it("is its own entry point in the clouds' module, and its own program on WebGL2", () => {
		expect(cloudShader(false)).toContain(CLOUD_SHEET_WGSL);
		expect(CLOUD_SHEET_WGSL).toContain("@fragment fn fsCloudSheet");
		const reads = (glsl: string) => glsl.split("texture(cloudNoise").length - 1;
		expect(reads(cloudSheetGlsl(false))).toBe(2);
		expect(reads(cloudSheetGlsl(true))).toBe(3);
		const sources = cloudSources();
		expect(sources.sheetSide).toContain(`uniform vec4 sheetU[${CLOUD_SHEET_BLOCK / 4}]`);
		expect(sources.side).not.toContain("sheetU");
	});
});

describe("why a CloudLayer is not drawn", () => {
	const values = (over: Record<string, RoswaalValue> = {}) => ({
		...roswaalObject(own("CloudLayer"))!.values,
		...over,
	});
	const effectValues = roswaalObject(own("CloudEffect"))!.values;
	const why = (
		over: Record<string, RoswaalValue> = {},
		where: Parameters<typeof objectNotDrawn>[4] = {},
		view: EffectsView | null = VIEW,
		switches = ON,
	) =>
		objectNotDrawn("CloudLayer", values(over), switches, view, {
			within: "Lighting",
			parentClass: "CloudEffect",
			parentValues: effectValues,
			clouds: "drawn",
			...where,
		});
	const say = (reason: ReturnType<typeof why>) => reason && notDrawnText("CloudLayer", reason);

	it("is drawn directly in a drawn CloudEffect, within the cap", () => {
		expect(why({}, { cloudLayer: 3 })).toBeNull();
		expect(why({}, { cloudLayer: 9 }, null)).toBeNull();
	});

	it("says each reason, first to act on first", () => {
		expect(say(why({}, {}, VIEW, { roswaalObjects: false, sketchbookEffect: true }))).toBe(
			"Not drawn: Roswaal objects is off in Settings.",
		);
		expect(say(why({ Enabled: false }))).toBe("Not drawn: Enabled is off.");
		expect(say(why({}, { parentClass: "" }))).toBe(
			"Not drawn outside a CloudEffect. Move it directly into one.",
		);
		expect(say(why({ Cover: 0.2 }))).toBe("Not drawn: Cover is too low to draw any.");
		// No Clouds under Terrain asks nothing of a CloudLayer (rc.23).
		expect(why({}, { clouds: "none" })).toBeNull();
		expect(say(why({}, {}, { ...VIEW, clouds: false }))).toBe(
			"Not drawn: Clouds is off in Rendering.",
		);
		expect(say(why({}, { parentValues: { ...effectValues, Enabled: false } }))).toBe(
			"Not drawn: its CloudEffect is not drawn.",
		);
		expect(say(why({}, { cloudLayer: 4 }))).toBe(
			"Not drawn: this device draws 3 CloudLayers at most, and this is the 4th.",
		);
		expect(say(why({}, { cloudLayer: 6 }, { ...VIEW, cloudLayers: 5 }))).toBe(
			"Not drawn: this device draws 5 CloudLayers at most, and this is the 6th.",
		);
	});

	it("leaves a material's object's words as they were", () => {
		expect(notDrawnText("SSRMaterialProperties", { why: "notUnder", under: "SSREffect" })).toBe(
			"Not used outside a SSREffect. Move it directly into one.",
		);
	});
});
