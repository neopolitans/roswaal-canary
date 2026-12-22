/**
 * Preview GlobalWind and a CloudEffect (Roswaal's own, roswaalObjects.ts):
 * the preference, the class as Properties and the docs list it, why one is
 * not drawn, and what the view does with the place's Clouds (clouds.ts's
 * cloudsAsDrawn, cloudEvolve, cloudBlock): still by default, as rc.8 drew
 * them, GlobalWind's with the preview or Wind Always, none with Wind Off,
 * a drift of its own beside, another height, and shapes that change.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoswaalIcon } from "../src/app/roswaalObjectsOn.jsx";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import {
	CLOUDS_CLEAR_COVER,
	type EffectsView,
	effectNotDrawn,
	notDrawnText,
	objectNotDrawn,
	placeClouds,
} from "../src/core/rbx/roswaalDrawn.js";
import { settingGroups } from "../src/core/rbx/roswaalEdit.js";
import {
	explorerIconOf,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	roswaalObject,
} from "../src/core/rbx/roswaalObjects.js";
import {
	CLOUD_BLOCK,
	CLOUD_HEIGHT,
	CLOUD_WIND,
	cloudBlock,
	cloudDrift,
	cloudEvolve,
	cloudLayerGlsl,
	cloudNoise,
	cloudShadeBlock,
	cloudSpread,
	cloudsDrift,
	cloudsShade,
	coverShare,
} from "../src/extensions/placeEditor/app/viewport/clouds.js";
import {
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { mainSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";
import { ownShader, placeShaderText } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type CloudsParams,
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

/** A CloudEffect as Roswaal writes one, `attrs` beside its class. */
function cloudEffect(
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
	name = "CloudEffect",
): RbxInstance {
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
						Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("CloudEffect"), ...attrs }).map(
							([n, v]) => ({ name: n, ...v }),
						),
					),
				},
			],
		]),
	};
}

/** A blank place with Terrain, its Clouds (`clouds` their props, null none), GlobalWind and effects in Lighting. */
function place(
	clouds: Record<string, Prop> | null,
	wind: number[] | null,
	effects: RbxInstance[] = [],
) {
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
	for (const effect of effects) {
		effect.parent = lighting;
		lighting.children.push(effect);
	}
	return { doc, workspace, lighting };
}

const level21 = featuresAtLevel(21);
/** The clouds as the view is given them: Roswaal's objects on, the preview as said. */
const drawn = (doc: ReturnType<typeof place>["doc"], preview: boolean, own = true) =>
	litFor(readLighting(doc), level21, own, own, preview).clouds;

const VIEW: EffectsView = {
	backend: "WebGL2",
	level: 3,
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
const ON = { roswaalObjects: true, sketchbookEffect: true };

describe("Preview GlobalWind", () => {
	it("is off by default, and read as stored", async () => {
		const store = new Map<string, string>();
		(globalThis as { localStorage?: unknown }).localStorage = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => store.set(k, v),
		};
		const { DEFAULTS, readPreferences, PREFERENCES_KEY } = await import(
			"../src/app/preferences.js"
		);
		expect(DEFAULTS.previewGlobalWind).toBe(false);
		expect(readPreferences().previewGlobalWind).toBe(false);
		store.set(PREFERENCES_KEY, JSON.stringify({ previewGlobalWind: true }));
		expect(readPreferences().previewGlobalWind).toBe(true);
		store.set(PREFERENCES_KEY, JSON.stringify({ previewGlobalWind: "yes" }));
		expect(readPreferences().previewGlobalWind).toBe(false);
		delete (globalThis as { localStorage?: unknown }).localStorage;
	});

	it("leaves the clouds still with it off, as rc.8 drew them, and drifts them with GlobalWind on", () => {
		const { doc } = place({}, [4, 0, -2]);
		const off = drawn(doc, false);
		expect(off?.wind).toEqual([0, 0]);
		expect(off?.globalWind).toEqual([4, -2]);
		expect(off?.effect).toBeUndefined();
		expect(cloudsDrift(off)).toBe(false);
		const on = drawn(doc, true);
		expect(on?.wind).toEqual([4, -2]);
		expect(cloudsDrift(on)).toBe(true);
		expect(cloudDrift(on as CloudsParams, 2)).toEqual([-4 * CLOUD_WIND * 2, 2 * CLOUD_WIND * 2]);
		// Still with the preview on where GlobalWind is.
		expect(cloudsDrift(drawn(place({}, null).doc, true))).toBe(false);
	});

	it("keeps the layer's uniform as rc.8 wrote it with no CloudEffect", () => {
		const spread = cloudSpread(cloudNoise(new Uint8Array(512 * 512 * 4), 0, 4));
		const lit = readLighting(place({}, [4, 0, -2]).doc);
		const still = cloudBlock(drawn(place({}, [4, 0, -2]).doc, false)!, lit, spread, 30);
		expect(still.length).toBe(CLOUD_BLOCK);
		// The sheet at its own height, no drift, and Evolve's words none.
		expect(still[8]).toBe(-0);
		expect(still[10]).toBe(CLOUD_HEIGHT);
		expect([...still.slice(16)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
	});
});

describe("a CloudEffect", () => {
	it("is offered under Lighting, applies within it, and wears its own icon here and in Studio's Explorer", () => {
		const known = ROSWAAL_CLASSES.CloudEffect;
		expect(known.offeredUnder).toEqual(["Lighting"]);
		expect(known.appliesWithin).toBe("Lighting");
		expect(explorerIconOf(known)).toBe("rbxassetid://120044789498040");
		expect(known.settings.map((s) => [s.name, s.kind])).toEqual([
			["Enabled", "bool"],
			["Wind", "enum"],
			["Drift", "enum"],
			["Speed", "number"],
			["Direction", "number"],
			["Evolve", "number"],
			["Height", "number"],
			["Shadows", "number"],
			["Transparency", "number"],
			["IgnoreTerrainClouds", "bool"],
			["Overcast", "number"],
		]);
		// Every setting under one heading, once.
		const groups = settingGroups(known);
		expect(groups.map((g) => g.category)).toEqual(["Effect", "Motion", "Layer", "Sky"]);
		expect(groups.flatMap((g) => g.settings.map((s) => s.name)).sort()).toEqual(
			known.settings.map((s) => s.name).sort(),
		);
		const html = renderToStaticMarkup(createElement(RoswaalIcon, { of: "CloudEffect", size: 20 }));
		expect(html).toContain("roswaal-class-icon");
		expect(html).toContain('data-purpose="light"');
		expect(html).toContain('viewBox="0 0 512 512"');
		// Two clouds and the mark; a CloudLayer keeps the Clouds class's glyph.
		expect(html.match(/<path/g)).toHaveLength(3);
		const layer = renderToStaticMarkup(createElement(RoswaalIcon, { of: "CloudLayer", size: 20 }));
		expect(layer).toContain('viewBox="0 -960 960 960"');
	});

	it("reads its settings: defaults where none are stored, Speed and Direction only with Drift Custom", () => {
		const read = roswaalObject(cloudEffect());
		expect(read?.values).toEqual({
			Enabled: true,
			Wind: "Preview",
			Drift: "None",
			Speed: 10,
			Direction: 0,
			Evolve: 0,
			Height: 0,
			Shadows: 0,
			Transparency: 0,
			IgnoreTerrainClouds: false,
			Overcast: 0,
		});
		const { lighting } = place({}, null, [
			cloudEffect({ Drift: text("Custom"), Speed: double(20), Direction: double(90) }),
		]);
		const settings = readCloudEffect(lighting);
		expect(settings?.drift[0]).toBeCloseTo(0, 9);
		expect(settings?.drift[1]).toBeCloseTo(20, 9);
		// Drift None: no drift, whatever Speed says.
		expect(
			readCloudEffect(place({}, null, [cloudEffect({ Speed: double(50) })]).lighting)?.drift,
		).toEqual([0, 0]);
		// The first enabled one: a second, or one turned off, is passed over.
		const two = place({}, null, [
			cloudEffect({ Enabled: bool(false), Height: double(-5000) }, "Off"),
			cloudEffect({ Height: double(3000) }, "First"),
			cloudEffect({ Height: double(9000) }, "Second"),
		]);
		expect(readCloudEffect(two.lighting)?.height).toBe(3000);
	});

	it("follows GlobalWind by its Wind: Preview with the preview, Always without, Off never", () => {
		const wind = [6, 0, 8];
		const at = (mode: string, preview: boolean) =>
			drawn(place({}, wind, [cloudEffect({ Wind: text(mode) })]).doc, preview)?.wind;
		expect(at("Preview", false)).toEqual([0, 0]);
		expect(at("Preview", true)).toEqual([6, 8]);
		expect(at("Always", false)).toEqual([6, 8]);
		expect(at("Off", true)).toEqual([0, 0]);
		// Roswaal objects off: the effect is left out, and the preview alone says.
		const off = drawn(place({}, wind, [cloudEffect({ Wind: text("Off") })]).doc, true, false);
		expect(off?.wind).toEqual([6, 8]);
		expect(off?.effect).toBeUndefined();
	});

	it("drifts by Drift Custom beside the wind, and moves the sheet by Height", () => {
		const { doc } = place(
			{},
			[3, 0, 0],
			[
				cloudEffect({
					Wind: text("Always"),
					Drift: text("Custom"),
					Speed: double(4),
					Direction: double(90),
					Height: double(-8000),
				}),
			],
		);
		const clouds = drawn(doc, false)!;
		expect(clouds.wind[0]).toBeCloseTo(3, 9);
		expect(clouds.wind[1]).toBeCloseTo(4, 9);
		const spread = cloudSpread(cloudNoise(new Uint8Array(512 * 512 * 4), 0, 4));
		const block = cloudBlock(clouds, readLighting(doc), spread, 0);
		expect(block[10]).toBe(CLOUD_HEIGHT - 8000);
		// A drift with no wind moves them too.
		const alone = drawn(
			place({}, null, [cloudEffect({ Drift: text("Custom"), Speed: double(5) })]).doc,
			false,
		);
		expect(cloudsDrift(alone)).toBe(true);
	});

	it("changes shapes in place with Evolve: each place faded out before it moves, weighed to keep Cover", () => {
		expect([...cloudEvolve(0, 50)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
		// At first the second place alone, and it is none: the sky as without Evolve.
		const first = cloudEvolve(1, 0);
		expect([...first.slice(2, 6)]).toEqual([0, 0, 0, 1]);
		let was = cloudEvolve(1, 0);
		for (let t = 0.05; t < 40; t += 0.05) {
			const now = cloudEvolve(1, t);
			// The weights' squares sum to one: the mix spreads as either alone.
			expect(now[4] ** 2 + now[5] ** 2).toBeCloseTo(1, 5);
			// A place moves only while its weight is none (or all but).
			if (now[0] !== was[0] || now[1] !== was[1])
				expect(Math.min(now[4], was[4])).toBeLessThan(0.01);
			if (now[2] !== was[2] || now[3] !== was[3])
				expect(Math.min(now[5], was[5])).toBeLessThan(0.01);
			was = now;
		}
		// Evolve 0.5 is half as quick.
		expect([...cloudEvolve(0.5, 10)]).toEqual([...cloudEvolve(1, 5)]);
		const evolving = drawn(place({}, null, [cloudEffect({ Evolve: double(0.4) })]).doc, false);
		expect(cloudsDrift(evolving)).toBe(true);
	});

	it("reads its two places in the evolving layer alone", () => {
		const reads = (glsl: string) => glsl.split("texture(cloudNoise").length - 1;
		expect(reads(cloudLayerGlsl(true, true))).toBe(reads(cloudLayerGlsl(true)) + 1);
		expect(cloudLayerGlsl(false, true)).toContain("cloudU[5].x");
		expect(cloudLayerGlsl(false)).not.toContain("cloudU[5].x");
	});
});

describe("a CloudEffect's shadows", () => {
	it("are cast only with Shadows above none, as dark as Shadows and Density say, where the sheet is", () => {
		const spread = cloudSpread(cloudNoise(new Uint8Array(512 * 512 * 4), 0, 4));
		const none = drawn(place({}, null, [cloudEffect()]).doc, false);
		expect(cloudsShade(none)).toBe(false);
		const shaded = drawn(
			place({ Density: { type: "Float32", value: 1 } }, null, [
				cloudEffect({ Shadows: double(0.5), Height: double(-6000) }),
			]).doc,
			false,
		)!;
		expect(cloudsShade(shaded)).toBe(true);
		const block = cloudShadeBlock(shaded, spread, 0);
		expect(block[2]).toBe(CLOUD_HEIGHT - 6000);
		expect(block[6]).toBeCloseTo(0.5, 6);
		// Roswaal's objects off: none.
		expect(
			cloudsShade(drawn(place({}, null, [cloudEffect({ Shadows: double(1) })]).doc, false, false)),
		).toBe(false);
	});

	it("leave the place's shader as it is, and take one read more in the lit pipelines built for them", () => {
		const own = ownShader(false, false, false, true);
		expect(own.split("cloudShadeAt(i.world)").length - 1).toBe(2);
		// The Clouds' eight words, and a CloudLayer's sixteen (cloudlayer.test.ts).
		expect(own).toContain("cloudShade: array<vec4f, 6>");
		expect(placeShaderText(false)).not.toContain("cloudShade");
		// With an SSREffect's too.
		const both = ownShader(true, true, true, true);
		expect(both).toContain("cloudShadeAt(i.world)");
		expect(both).toContain("ssrSeen");
		const reads = (t: string) => t.split("textureSampleLevel(sunImage, lookSampler").length - 1;
		// One, and a CloudLayer's behind its darkness where one casts.
		expect(reads(own) - reads(placeShaderText(false))).toBe(2);
		expect(own).toContain("if (lk.z > 0.0)");
		// WebGL2's main program the same way.
		expect(mainSources(0x7fffffff).fs).not.toContain("cloudShadeAt");
		expect(mainSources(0x7fffffff, false, true).fs.split("cloudShadeAt(").length - 1).toBe(2);
		expect(mainSources(0x7fffffff, true, true).fs).toContain("#define TERRAIN");
	});
});

describe("why a CloudEffect is not drawn", () => {
	it("says the place's Clouds: none under Terrain, not Enabled, or too little Cover", () => {
		expect(placeClouds(place(null, null).workspace)).toBe("none");
		expect(placeClouds(place({ Enabled: { type: "Bool", value: false } }, null).workspace)).toBe(
			"off",
		);
		expect(placeClouds(place({ Cover: { type: "Float32", value: 0.2 } }, null).workspace)).toBe(
			"clear",
		);
		expect(placeClouds(place({}, null).workspace)).toBe("drawn");
		// The core's level is the view's: Cover past it draws some.
		expect(coverShare(CLOUDS_CLEAR_COVER)).toBe(0);
		expect(coverShare(CLOUDS_CLEAR_COVER + 0.01)).toBeGreaterThan(0);
		const values = roswaalObject(cloudEffect())!.values;
		const why = (clouds: "none" | "off" | "clear" | "drawn") =>
			objectNotDrawn("CloudEffect", values, ON, VIEW, { within: "Lighting", clouds });
		expect(notDrawnText("CloudEffect", why("none")!)).toBe(
			"Not drawn: no Clouds under Terrain. Add Clouds to Workspace's Terrain.",
		);
		expect(notDrawnText("CloudEffect", why("off")!)).toBe(
			"Not drawn: Terrain's Clouds are not Enabled.",
		);
		expect(notDrawnText("CloudEffect", why("clear")!)).toBe(
			"Not drawn: the Clouds' Cover is too low to draw any.",
		);
		// Drawn by WebGL2 at Level 3: wherever Clouds are.
		expect(why("drawn")).toBeNull();
	});

	it("says Settings, the object, where it is, then Rendering's Clouds", () => {
		const values = roswaalObject(cloudEffect())!.values;
		expect(effectNotDrawn("CloudEffect", { ...ON, roswaalObjects: false }, VIEW)?.why).toBe(
			"roswaalObjects",
		);
		// The Sketchbook effect's switch is not its.
		expect(effectNotDrawn("CloudEffect", { ...ON, sketchbookEffect: false }, VIEW)).toBeNull();
		expect(
			effectNotDrawn("CloudEffect", ON, VIEW, { values: { ...values, Enabled: false } })?.why,
		).toBe("enabled");
		expect(
			notDrawnText(
				"CloudEffect",
				effectNotDrawn("CloudEffect", ON, VIEW, { values, within: "Workspace" })!,
			),
		).toBe("Not drawn outside Lighting. Move it into Lighting.");
		const switched = effectNotDrawn("CloudEffect", ON, { ...VIEW, clouds: false }, { values });
		expect(notDrawnText("CloudEffect", switched!)).toBe("Not drawn: Clouds is off in Rendering.");
	});
});
